import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { x } from 'tar';
import { readThemeFiles } from '@bitakit/discovery';
import { buildPlugin } from './build.mjs';
import { doctor } from './doctor.mjs';
import { exists, findProject } from './project.mjs';
import { writePackageSkills } from './package-skills.mjs';
import { checkMarketplacePage } from './marketplace-check.mjs';

const run = promisify(execFile);
const json = (file) => readFile(file, 'utf8').then(JSON.parse);

// A separate Node process imports the actual public exports. Never evaluate them in discovery,
// the marketplace or an agent's inventory command. The package under test is trusted local code.
const smoke = `
import {readFile} from 'node:fs/promises';
const {name,bitakit,foundation} = JSON.parse(await readFile('./node_modules/subject/package.json','utf8'));
const metadata=bitakit??foundation;
const record=JSON.parse(await readFile('./node_modules/subject/dist/plugin.provides.json','utf8'));
for(const [side,entry] of [['client',metadata.plugin],['server',metadata.server]]){
  const kinds=(record.extensions??[]).filter(item=>item.files && (item.runtime===side || item.runtime==='both'));
  if(!entry) {
    if(kinds.length) throw new Error('Declare the '+side+' entry and export it in package.json.');
    continue;
  }
  const factory=(await import('subject/'+entry.replace(/^\\.\\//,''))).default;
  const plugin=factory();
  if(plugin.id!==record.pluginId) throw new Error(name+' has an inconsistent '+side+' id.');
  for(const item of kinds) if(!plugin.contributions?.[item.kind]?.length)
    throw new Error('No '+item.kind+' registered by the packed '+side+' entry.');
}
`;

/** Exercise the npm file set with the project's installed peers and no network or install scripts. */
async function checkPack(project) {
  const { root } = project;
  await mkdir(path.join(root, '.bitakit'), { recursive: true });
  const temp = await mkdtemp(path.join(tmpdir(), 'bitakit-pack-'));
  const host = await mkdtemp(path.join(root, '.bitakit', 'consumer-'));
  try {
    const { stdout } = await run(
      'npm',
      ['pack', '--json', '--ignore-scripts', '--pack-destination', temp],
      { cwd: root, maxBuffer: 16 * 1024 * 1024 },
    );
    const [pack] = JSON.parse(stdout);
    const target = path.join(host, 'node_modules', 'subject');
    await mkdir(target, { recursive: true });
    await x({ file: path.join(temp, path.basename(pack.filename)), cwd: target, strip: 1 });
    await writeFile(
      path.join(host, 'package.json'),
      JSON.stringify({
        name: 'local-consumer',
        private: true,
        dependencies: { subject: 'npm:' + pack.name + '@' + pack.version },
      }),
    );
    const record = await json(path.join(target, 'dist/plugin.provides.json'));
    if ((await exists(path.join(target, 'dist/server.js'))) && !project.metadata.server)
      throw new Error(
        'The server entry is missing from package.json. Add bitakit.server and its export.',
      );
    await run(process.execPath, ['--input-type=module', '-e', smoke], { cwd: host });
    if (record.themes?.length) {
      const folder = path.join(target, 'dist/themes');
      const themes = await readThemeFiles(
        (await readdir(folder)).map((file) => path.join(folder, file)),
      );
      for (const theme of record.themes)
        if (!themes.some((t) => t.id === theme.id)) throw new Error('Missing theme ' + theme.id);
    }
    if (record.skills?.length) {
      const copied = await writePackageSkills(host);
      if (copied.problems.length) throw new Error(copied.problems.map((p) => p.reason).join('\n'));
      for (const { name } of record.skills)
        if (copied.skills.filter((entry) => entry.skill === name).length !== 2)
          throw new Error('Could not install skill ' + name + ' for both agents.');
    }
    return {
      package: pack.name,
      version: pack.version,
      files: pack.entryCount,
      extensions: record.extensions ?? [],
      themes: record.themes,
      skills: record.skills?.map((s) => s.name),
    };
  } finally {
    await Promise.all([temp, host].map((folder) => rm(folder, { recursive: true, force: true })));
  }
}

/** Run local checks in order. Only an explicit Marketplace check refreshes listing tables. */
export async function testProject({ cwd, shots = false, marketplace = shots } = {}) {
  const project = await findProject(cwd);
  const { root, manifest } = project;
  if (process.env.BITAKIT_TEST_ROOT === root)
    throw new Error('A project test script calls bitakit test recursively.');
  const checks = [];
  const script = async (name) => {
    const command = manifest.scripts?.[name];
    if (!command || /\bbitakit\s+test\b/.test(command))
      return { skipped: 'No independent ' + name + ' script' };
    const { stdout } = await run('npm', ['run', name], {
      cwd: root,
      env: { ...process.env, BITAKIT_TEST_ROOT: root },
      maxBuffer: 16 * 1024 * 1024,
    });
    return { summary: stdout.trim().split('\n').slice(-10).join('\n') };
  };
  const check = async (name, work) => {
    try {
      const data = await work();
      checks.push({ name, ok: true, ...data });
    } catch (error) {
      checks.push({
        name,
        ok: false,
        error: (error.stdout || error.stderr || error.message).trim().slice(-3000),
      });
    }
  };
  if (project.kind === 'plugin') {
    await check('build', async () => {
      if (manifest.scripts?.build) return script('build');
      await buildPlugin({ cwd: root });
    });
    if (checks[0].ok) await check('packed consumer', () => checkPack(project));
  } else {
    await check('typecheck', () => script('typecheck'));
    await check('doctor', async () => {
      const { results } = await doctor({ cwd: root });
      return {
        ok: !results.some((item) => item.status === 'error'),
        findings: results.filter((item) => item.status !== 'ok'),
      };
    });
  }
  await check('test', () => script('test'));
  if (shots && checks.every((item) => item.ok)) {
    await check('screenshots', async () => {
      const { takeShots } = await import('./marketplace-shots.mjs');
      const result = await takeShots({ cwd: root });
      return {
        ...result,
        findings: [...result.problems, ...result.shots.flatMap((shot) => shot.problems)].map(
          (message) => ({ message }),
        ),
      };
    });
  }
  if (marketplace)
    await check('marketplace', async () => {
      const page = await checkMarketplacePage({ cwd: root, offline: true });
      return { ok: page.ready, findings: page.findings, wrote: page.wrote };
    });
  const failed = checks.find((item) => !item.ok);
  return {
    version: 1,
    project: manifest.name,
    ok: !failed,
    checks,
    next: failed
      ? 'Fix ' +
        failed.name +
        ' and rerun npx bitakit test' +
        (shots ? ' --shots' : marketplace ? ' --marketplace' : '')
      : marketplace
        ? 'npx bitakit publish --dry-run'
        : 'npx bitakit test --marketplace',
  };
}

export function formatTest(report) {
  return [
    ...report.checks.flatMap((check) => [
      (check.skipped ? 'SKIP' : check.ok ? 'PASS' : 'FAIL') +
        ' ' +
        check.name +
        (check.skipped ? ' — ' + check.skipped : ''),
      ...(check.error ? [check.error] : []),
      ...(check.findings ?? []).map(
        (item) => (item.title ?? item.message) + (item.fix ? ' — ' + item.fix : ''),
      ),
      ...(check.wrote ?? []).map((file) => 'Updated ' + file),
    ]),
    'Next: ' + report.next,
  ];
}
