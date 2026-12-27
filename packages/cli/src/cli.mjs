#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { styleText } from 'node:util';
import { Command, Option } from 'commander';
import { describeBitaKit, generateBitaKit, migrateProject, watchBitaKit } from '@bitakit/discovery';
import { addContribution, addPlugin, contributionKinds, serverKinds } from './add.mjs';
import { inspectionFromDescription } from './inventory.mjs';
import { buildPlugin } from './build.mjs';
import { CheckPageSetupError, checkPage, formatPageReport } from './check-page.mjs';
import { doctor } from './doctor.mjs';
import { initProject } from './init.mjs';
import { findProject, findProjectRoot } from './project.mjs';
import { setUpPackages } from './setup.mjs';
import { describeSlots, formatSlots } from './slots.mjs';
import {
  candidateName,
  chooseCandidate,
  describeShell,
  formatShell,
  framePart,
  otherVariants,
  plannedParts,
  resolveCandidate,
} from './shell.mjs';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const relative = (file) => path.relative(process.cwd(), file) || '.';
const created = (files) =>
  files.forEach((file) => console.log(`  ${styleText('green', '+')} ${relative(file)}`));
/** What a command wrote: `+` a new file, `~` a changed one, with a note about the change. */
const printWritten = (entries) => {
  console.log('\nWritten:');
  for (const { file, created: isNew, note } of entries)
    console.log(
      `  ${styleText('green', isNew ? '+' : '~')} ${relative(file)}${note ? ` ${styleText('dim', `(${note})`)}` : ''}`,
    );
};

const program = new Command()
  .name('bitakit')
  .description(
    'Wire an app, add plugins and contributions, generate the wiring, and check a project for problems.',
  )
  .version(manifest.version);

const add = program
  .command('add')
  .description(
    'Create a plugin or contribution. Run bitakit add --list for this project’s templates.',
  )
  .option('--list', 'show the installed contribution kinds and examples')
  .option('--json', 'machine-readable inventory or generated paths')
  .option('--dry-run', 'preview a provider generator without writing files');

async function providerCommand(kind, target, exact) {
  const options = add.opts();
  const { addExtension, listExtensions, formatExtensions } = await import('./extensions.mjs');
  if (options.list || !kind) return answered(options, () => listExtensions(), formatExtensions);
  if (!target) throw new Error('Name the target. Run npx bitakit add --list for examples.');
  await answered(
    options,
    () => addExtension(kind, target, { dryRun: options.dryRun, exact }),
    (result) => [
      (result.dryRun ? 'Would write' : 'Wrote') +
        ' for ' +
        result.kind +
        ' from ' +
        result.provider,
      ...result.files,
      'Next: ' + result.next,
    ],
  );
}
add
  .command('extension <kind> <target>')
  .description('Use a provider by its exact kind name.')
  .action((kind, target) => providerCommand(kind, target, true));
add
  .command('installed [generator] [target]', { isDefault: true, hidden: true })
  .action((kind, target) => providerCommand(kind, target, false));
// Preview is supported by provider recipes only. Never let a built-in silently write on preview.
add.hook('preAction', (_parent, cmd) => {
  if (
    (add.opts().dryRun || add.opts().list || add.opts().json) &&
    !['extension', 'installed'].includes(cmd.name())
  )
    throw new Error(
      'Use --list on bitakit add. --dry-run and --json on generators apply to provider templates only.',
    );
});
add
  .command('plugin')
  .argument('<name>', 'plugin name, for example "notes"')
  .option('--example', 'a complete example feature: a service, events, actions and a list page')
  .option(
    '--minimal',
    'only a service, its events and one action, without a page or navigation link',
  )
  .description(
    'Create src/plugins/<name> with one page and, when the app has Shell, its navigation link.',
  )
  .action(async (name, options) => {
    const result = await addPlugin(name, { minimal: options.minimal, example: options.example });
    console.log(`\nCreated plugin "${name}":`);
    created(result.created);
    console.log(
      result.navigation
        ? `\n"${result.title}" now appears in the navigation and opens ${result.path}.\nThe dev server picks it up automatically; no registration needed.\nNext: shared state with npx bitakit add service ${name}/<name>, a button with npx bitakit add action ${name}/<name>.\n`
        : result.path
          ? `\n"${result.title}" opens ${result.path}.\nThe dev server picks it up automatically; no registration needed.\n`
          : `\nThe dev server picks it up automatically; no registration needed.\n`,
    );
  });
for (const kind of contributionKinds) {
  const command = add.command(kind);
  if (kind === 'layout')
    command.option(
      '--plugin <id>',
      "write the layout into an app plugin's ui/layouts instead of src/layouts",
    );
  if (kind === 'theme')
    command.option(
      '--plugin <id>',
      "write the theme into an app plugin's themes/ instead of src/themes",
    );
  if (kind === 'skill')
    command.option('--plugin <id>', "in an app: write the skill into this plugin's skills/");
  if (serverKinds.includes(kind))
    command.option(
      '--server',
      kind === 'action'
        ? 'write the operation into server/actions/ (runs only on the server), with its test, a button that calls it through remote, and the RPC route when the app has none'
        : `write the ${kind} into the plugin's server/ folder (runs only on the server)`,
    );
  command
    .argument(
      kind === 'events' || kind === 'settings' || kind === 'settings-page'
        ? '[plugin]'
        : kind === 'layout'
          ? '<family>'
          : kind === 'theme'
            ? '<id>'
            : kind === 'skill'
              ? '<name>'
              : kind === 'test'
                ? '<plugin>'
                : '<target>',
      kind === 'events' || kind === 'settings' || kind === 'settings-page'
        ? `the plugin that owns the ${kind}; omit it inside a plugin package`
        : kind === 'layout'
          ? '"<family>" or "<family>/<variant>": a candidate for the layout.<family> slot; pages choose the family with export const layout'
          : kind === 'theme'
            ? 'the theme id, for example "ocean": names the file themes/<id>.json and the theme'
            : kind === 'skill'
              ? 'the skill name, for example "acme-billing": lowercase words joined by "-", the folder skills/<name>/'
              : kind === 'test'
                ? 'an existing plugin of the app, for example "notes"'
                : kind === 'slot'
                  ? '"<plugin>/<slot path>": "activity/todos.footer" adds a component of plugin "activity" to slot "todos.footer"'
                  : `"<plugin>/<name>" in an app (nested names allowed), or "<name>" inside a plugin package`,
    )
    .description(
      kind === 'events' || kind === 'settings'
        ? `Create the ${kind}.ts of a plugin.`
        : kind === 'settings-page'
          ? "Create ui/settings/page.tsx, which replaces the plugin's generated settings page."
          : kind === 'layout'
            ? 'Create a layout: src/layouts/<family>[/<variant>].tsx, or ui/layouts/... of a plugin.'
            : kind === 'theme'
              ? "Create a theme for Settings → Themes: src/themes/<id>.json, a plugin's themes/<id>.json, or a plugin package's src/themes/<id>.json."
              : kind === 'skill'
                ? "Create an agent skill for coding agents: a plugin package's src/skills/<name>/SKILL.md, or an app plugin's skills/<name>/SKILL.md (--plugin)."
                : kind === 'test'
                  ? 'Create tests/<plugin>.test.ts, a headless test that mounts the plugin, and list what running it still needs.'
                  : `Create ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} file. Its ID comes from the file path.`,
    )
    .action(async (target, options) => {
      const result = await addContribution(kind, target, {
        plugin: options?.plugin,
        server: options?.server,
      });
      if (result.createdPlugin) console.log(`\nCreated plugin "${result.plugin}".`);
      console.log(
        kind === 'slot'
          ? `\nCreated a component of plugin "${result.plugin}" for slot "${result.id}":`
          : kind === 'test'
            ? `\nCreated a test for plugin "${result.plugin}":`
            : result.server
              ? `\nCreated server ${kind} "server:${result.id}":`
              : `\nCreated ${kind} ${kind === 'page' ? result.path : `"${result.id}"`}:`,
      );
      created(result.created);
      if (kind === 'theme')
        console.log(
          result.project.kind === 'plugin'
            ? `\n"${result.name}" ships in dist/themes/ with the next npx bitakit build. Apps with @bitakit/shell that install the package list it under Settings → Themes (${result.id}).`
            : `\n"${result.name}" appears under Settings → Themes (${result.id}) once the dev server or the next build picks it up. Change its colors in pairs, in light and dark.`,
        );
      if (kind === 'skill')
        console.log(
          result.project.kind === 'plugin'
            ? `\nWrite its description and steps. It ships in dist/skills/ with the next npx bitakit build; apps that install the package copy it for their agents with npx bitakit init --update-agent-files.`
            : `\nWrite its description and steps. npx bitakit init --update-agent-files copies it into .agents/skills/${result.name}/ and .claude/skills/${result.name}/.`,
        );
      for (const file of result.kept ?? [])
        console.log(
          `\nKept the existing button ${relative(file)}; call ${result.remote}(input) from its execute.`,
        );
      if (result.route && !result.route.created)
        console.log(
          `\n${relative(path.join(result.project.root, result.route.file))} already answers ${result.project.serverEndpoint}/<operation id>.`,
        );
      if (result.noHost)
        console.log(`\nThis app's framework has no server route BitaKit writes. ${result.noHost}`);
      if (result.remote)
        console.log(
          `\nThe operation runs only on the server; the browser calls it with ${result.remote}(input).\nRun npx bitakit generate (the dev server does it on save) so remote knows it.`,
        );
      if (result.needsProvider) {
        const file = path.join(
          path.relative(result.project.root, result.project.appDirectory),
          'server/services/request-context.ts',
        );
        console.log(
          `\nBefore the browser can call it: add ${file.split(path.sep).join('/')} with defineService(() => ({ resolve: (request) => ({ user, organization }) }), { provides: requestContext }) from '@bitakit/core/server', reading your auth session. Until then the server refuses to start (npx bitakit doctor shows it). The test passes without it because mountServer brings its own.`,
        );
      }
      if (result.setup?.length)
        console.log(
          `\nBefore the first run:\n${result.setup.map((line) => `  ${line}`).join('\n')}`,
        );
      if (result.run)
        console.log(`\nRun it from the app root with ${result.run} (Node.js 24 or newer).`);
      console.log('');
    });
}

program
  .command('init')
  .description(
    'Wire an existing Next.js or TanStack Start app: bitakit.config.ts, the config wrapper or Vite plugin, the provider, the catch-all route, .gitignore, and the agent files (AGENTS.md, CLAUDE.md, the bitakit-app-development skill and the agent skills of installed plugin packages and app plugins).',
  )
  .option(
    '--update-agent-files',
    "also refresh the BitaKit block in AGENTS.md and replace unedited skill copies with this CLI's and the installed packages' versions; edited copies and copies from another source are kept",
  )
  .action(async (options) => {
    const { written, skipped, install, installDev } = await initProject({
      updateAgentFiles: options.updateAgentFiles,
    });
    if (written.length) printWritten(written);
    if (skipped.length) {
      console.log('\nSkipped:');
      for (const { file, reason } of skipped)
        console.log(
          `  ${styleText('yellow', '-')} ${relative(file)} ${styleText('dim', `(${reason})`)}`,
        );
    }
    if (!written.length) console.log('\nNothing to write: the app is already wired.');
    if (install.length)
      console.log(`\nInstall the packages the wiring imports:\n  npm install ${install.join(' ')}`);
    if (installDev.length)
      console.log(
        `\nInstall the bitakit command for this app:\n  npm install --save-dev ${installDev.join(' ')}`,
      );
    console.log('\nThen run "npx bitakit generate" and "npx bitakit doctor".\n');
  });

program
  .command('setup')
  .argument('<package...>', 'installed plugin packages by name, such as @acme/notes')
  .description(
    'Write what installed plugin packages need from the app: their operations in bitakit.config.ts, the owner and admin permissions in roles.ts, and the files they bring (a route, a service, a link). Only adds; nothing the app has is changed.',
  )
  .action(async (names) => {
    const project = await findProject();
    if (project.kind !== 'app') throw new Error('Run "bitakit setup" inside an app.');
    if (project.configError) throw project.configError;
    const { written, install, open } = await setUpPackages(project.root, names);
    if (written.length)
      printWritten(written.map((item) => ({ ...item, file: path.join(project.root, item.file) })));
    else if (!open.length) console.log('\nNothing to write: the app has it all already.');
    if (install.length) console.log('\nInstall the packages it added:\n  npm install');
    if (open.length) console.log(`\nLeft to you:\n${open.map((line) => `  - ${line}`).join('\n')}`);
    console.log('');
    if (written.length) await regenerate(project.root);
  });

program
  .command('generate')
  .option('--watch', 'keep regenerating while files change')
  .description('Write src/bitakit.gen.* from the plugin folders and installed packages.')
  .action(async (options) => {
    const project = await findProject();
    if (project.kind !== 'app') throw new Error('Run "bitakit generate" inside an app.');
    if (options.watch) {
      watchBitaKit(project.root, (error) =>
        console.error(styleText('red', String(error?.message ?? error))),
      );
      console.log(`Watching ${relative(project.root)} for changes…`);
      await new Promise(() => {});
    }
    const result = await generateBitaKit(project.root);
    console.log(
      `\nGenerated ${relative(result.generated)}${result.server ? ` and ${relative(result.server)}` : ''} (${result.framework === 'none' ? 'no framework provider' : result.framework}).${result.warnings.length ? ` ${result.warnings.length} warning${result.warnings.length === 1 ? '' : 's'} above.` : ''}\n`,
    );
  });

program
  .command('migrate')
  .option('--navigation-slot <name>', 'explicit target for legacy navigation group Actions')
  .option('--dry-run', 'only list the changes')
  .description(
    'Rewrite a 0.1 project to the current layout: bitakit.config.ts, folder-only files, ui/ folders, generated imports.',
  )
  .action(async (options) => {
    // Only the root is needed: a 0.1 configuration may not even load before it is migrated.
    const { root } = await findProjectRoot();
    const { changes } = await migrateProject(root, {
      dryRun: options.dryRun,
      navigationSlot: options.navigationSlot,
    });
    if (!changes.length) {
      console.log('\nNothing to migrate.\n');
      return;
    }
    console.log(options.dryRun ? '\nWould change:' : '\nChanged:');
    for (const change of changes)
      console.log(
        `  ${styleText(change.kind === 'skip' ? 'yellow' : 'green', change.kind.padEnd(7))} ${change.from}${change.to ? ` → ${change.to}` : ''}${change.detail ? styleText('dim', `  (${change.detail})`) : ''}`,
      );
    console.log(
      options.dryRun
        ? '\nRun without --dry-run to apply.\n'
        : '\nReview the diff, then run "bitakit generate" and "bitakit doctor".\n',
    );
  });

program
  .command('test')
  .description(
    'Check trusted local code. Run project tests and check the packed plugin or application wiring.',
  )
  .option('--marketplace', 'also check the page offline and refresh generated tables')
  .option('--shots', 'capture the configured Marketplace scenes before checking the page')
  .option('--json', 'machine-readable checks and next step')
  .action(async (options) => {
    const { testProject, formatTest } = await import('./test-project.mjs');
    await answered(
      options,
      async () => {
        const report = await testProject(options);
        if (!report.ok) process.exitCode = 1;
        return report;
      },
      formatTest,
    );
  });

program
  .command('build')
  .option('--check', 'only generate types and type-check, without writing dist')
  .description('Build a plugin package: types, compiled sources and the dist/plugin.js entry.')
  .action(async (options) => {
    const result = await buildPlugin({ check: options.check });
    const count = ['services', 'actions', 'pages']
      .map((kind) => `${result.module[kind].length} ${kind}`)
      .join(', ');
    console.log(
      options.check
        ? `\nPlugin "${result.id}" type-checks (${count}).\n`
        : `\nBuilt plugin "${result.id}" (${count}) into ${relative(result.dist)}.\nCheck the packed plugin with npx bitakit test.\nPreview the listing with npx bitakit publish --dry-run.\n`,
    );
  });

/** Questions for a terminal; each one opens the terminal only while it is asked. */
async function terminalPrompt() {
  const { createInterface } = await import('node:readline/promises');
  const ask = async (question) => {
    const terminal = createInterface({ input: process.stdin, output: process.stdout });
    try {
      return (await terminal.question(question)).trim();
    } finally {
      terminal.close();
    }
  };
  return {
    text: async (question, fallback) => (await ask(`${question} (${fallback}): `)) || fallback,
    confirm: async (question) => /^y(es)?$/i.test(await ask(`${question} (y/N) `)),
  };
}

program
  .command('publish')
  .argument(
    '[folder]',
    'a plugin package, an app (a starter), or a folder that holds one version with its complete listing.json',
  )
  .option('--submit', 'hand the draft in for review at once')
  .option(
    '--starter',
    'hand an app in as a Starter: its Git-tracked files, packed (marketplace/listing.json then remembers it)',
  )
  .option('--dry-run', 'print the listing and the files; send nothing to the marketplace')
  .option('--json', 'machine-readable output; asks nothing')
  .option('-y, --yes', 'ask nothing: take the proposed item id, submit only with --submit')
  .option(
    '--page <folder|site>',
    "when the item's page was edited on the website and the folder's changed too: which one stays",
  )
  .option(
    '--marketplace <url>',
    'another marketplace (default: BITAKIT_MARKETPLACE_URL, else marketplace.bitakit.app)',
  )
  .description(
    "Hand a plugin package in to the BitaKit marketplace as a draft: its marketplace/ folder, package.json and npm say what it is. An app is handed in as a Starter, a complete app people create with create-app --starter. A version that is published already hands in only the item's changed page. Uses the key from bitakit login, or BITAKIT_MARKETPLACE_TOKEN.",
  )
  .action(async (folder, options) => {
    const { formatPublish, publish } = await import('./publish.mjs');
    const interactive =
      !options.yes && !options.json && process.stdin.isTTY && process.stdout.isTTY;
    let result;
    try {
      result = await publish({
        folder,
        submit: options.submit,
        dryRun: options.dryRun,
        starter: options.starter,
        page: options.page,
        marketplace: options.marketplace,
        prompt: interactive ? await terminalPrompt() : undefined,
        log: options.json ? undefined : (line) => console.log(styleText('dim', line)),
      });
    } catch (error) {
      if (!options.json) throw error;
      // Setup problems (no key, no package, the marketplace unreachable) in the same shape.
      console.log(
        JSON.stringify({ version: 1, ok: false, error: { message: error.message } }, null, 2),
      );
      process.exitCode = 1;
      return;
    }
    if (options.json) console.log(JSON.stringify(result, null, 2));
    else console.log(`\n${formatPublish(result).join('\n')}\n`);
    if (!result.ok) process.exitCode = 1;
  });

const marketplaceOption = [
  '--marketplace <url>',
  'another marketplace (default: BITAKIT_MARKETPLACE_URL, else marketplace.bitakit.app)',
];

/** Runs a marketplace command; with `--json` a failure is printed in the result's shape. */
async function answered(options, run, format) {
  let result;
  try {
    result = await run();
  } catch (error) {
    if (!options.json) throw error;
    console.log(
      JSON.stringify({ version: 1, ok: false, error: { message: error.message } }, null, 2),
    );
    process.exitCode = 1;
    return;
  }
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else console.log(`\n${format(result).join('\n')}\n`);
}

program
  .command('login')
  .option(...marketplaceOption)
  .option('--no-browser', 'only print the address; do not open the browser')
  .description(
    'Sign this computer in to the BitaKit marketplace: confirm a code in the browser and it receives a publisher key of its own. CI jobs and servers use BITAKIT_MARKETPLACE_TOKEN instead.',
  )
  .action(async (options) => {
    const { formatLogin, login } = await import('./login.mjs');
    const opens = options.browser && process.stdout.isTTY;
    const result = await login({
      marketplace: options.marketplace,
      log: (line) => console.log(line),
      open: opens
        ? async (address) => void (await (await import('open')).default(address))
        : undefined,
    });
    console.log(`\n${formatLogin(result).join('\n')}\n`);
  });

program
  .command('logout')
  .option(...marketplaceOption)
  .option('--publisher <slug>', 'only the key of this publisher')
  .option('--json', 'machine-readable output')
  .description(
    'Sign this computer out of the BitaKit marketplace: its keys are deleted here and revoked there.',
  )
  .action(async (options) => {
    const { formatLogout, logout } = await import('./login.mjs');
    await answered(
      options,
      () => logout({ marketplace: options.marketplace, publisher: options.publisher }),
      formatLogout,
    );
  });

program
  .command('whoami')
  .option(...marketplaceOption)
  .option('--json', 'machine-readable output; never contains a key')
  .description(
    'The publishers this computer can publish for on the BitaKit marketplace, and when each key ends.',
  )
  .action(async (options) => {
    const { formatWhoami, whoami } = await import('./login.mjs');
    await answered(options, () => whoami({ marketplace: options.marketplace }), formatWhoami);
  });

const marketplace = program
  .command('marketplace')
  .description(
    "Your item's page for the BitaKit marketplace (pictures, text, check) and what you have handed in.",
  );

for (const mode of ['search', 'plan']) {
  marketplace
    .command(mode)
    .argument(
      mode === 'search' ? '<query...>' : '<items...>',
      mode === 'search' ? 'words to find' : 'ordered publisher/slug identifiers',
    )
    .option(...marketplaceOption)
    .option('--json', 'machine-readable catalog response')
    .description(
      mode === 'search'
        ? 'Find installable packages, starters, skills and extensions.'
        : 'Preview an app with its dependencies and setup. No command is executed.',
    )
    .action(async (terms, options) => {
      const { defaultMarketplaceUrl, marketplaceAddress, urlVariable } = await import(
        './marketplace-client.mjs'
      );
      await answered(
        options,
        async () => {
          const base = marketplaceAddress(
            options.marketplace ?? process.env[urlVariable] ?? defaultMarketplaceUrl,
          );
          const url = new URL(base + (mode === 'search' ? '/v1/items' : '/v1/plan'));
          if (mode === 'search') {
            url.searchParams.set('q', terms.join(' '));
            url.searchParams.set('starters', 'true');
          } else url.searchParams.set('with', terms.join(','));
          const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
          if (!response.ok)
            throw new Error('Marketplace ' + mode + ' failed (HTTP ' + response.status + ').');
          const result = await response.json();
          if (mode === 'plan' && !result.commands) process.exitCode = 1;
          return result;
        },
        (result) =>
          mode === 'search'
            ? [
                ...result.items.map(
                  (item) =>
                    item.id + '@' + item.version + ' — ' + item.title + ' · ' + item.summary,
                ),
                result.items.length
                  ? 'Use npx bitakit marketplace plan <publisher/slug> for an app preview.'
                  : 'No items found.',
              ]
            : [
                ...result.entries.flatMap((entry) => [
                  entry.id + '@' + entry.version + (entry.required ? ' (required)' : ''),
                  ...(entry.needs?.setup ?? []),
                ]),
                ...result.unavailable.map((item) => 'Unavailable: ' + item),
                ...result.missing.map((item) => 'Missing ' + item.plugin + ' for ' + item.item),
                ...(result.commands ? [result.commands.preview, result.commands.create] : []),
              ],
      );
    });
}

marketplace
  .command('init')
  .option('--update', 'also replace unedited copies of the agent skills with the current ones')
  .option('--json', 'machine-readable output')
  .description(
    "Start this package's marketplace page: marketplace/listing.json, the page text's outline (README.md) and the scene list for pictures (shots.json), plus the publishing skill and the marketplace's MCP address for coding agents. Files that exist stay as they are; the generated tables of an existing page text are refreshed.",
  )
  .action(async (options) => {
    const { formatInit, initMarketplacePage } = await import('./marketplace-init.mjs');
    let ok = false;
    await answered(
      options,
      async () => {
        const result = await initMarketplacePage({ update: options.update });
        ({ ok } = result);
        return result;
      },
      formatInit,
    );
    // Something could not be added (a .mcp.json or "scripts" that is no JSON object).
    if (!ok) process.exitCode = 1;
  });

marketplace
  .command('shots')
  .option(
    '--url <url>',
    'an app that runs already; without it the playground (or the app) is started',
  )
  .option('--scene <names>', 'only these scenes of marketplace/shots.json, comma-separated')
  .option('--only <shots>', 'only these shots, comma-separated, such as phone,laptop-dark')
  .option('--scale <1|2>', 'the device scale of the files (default: the standard, 2)')
  .option('--sheet', 'also write one overview picture of all of them, to look at')
  .option('--timeout <ms>', 'time budget for one picture', '60000')
  .option('--json', 'machine-readable output')
  .description(
    "Take the item's pictures the standard way: every scene of marketplace/shots.json at the standard sizes (phone, tablet, laptop, large) in light and dark, written to marketplace/screenshots/. Needs Playwright in the project.",
  )
  .action(async (options) => {
    const { formatShots, takeShots } = await import('./marketplace-shots.mjs');
    const { CheckPageSetupError: SetupError } = await import('./check-page.mjs');
    let result;
    try {
      result = await takeShots({
        url: options.url,
        scenes: options.scene
          ?.split(',')
          .map((name) => name.trim())
          .filter(Boolean),
        only: options.only
          ?.split(',')
          .map((name) => name.trim())
          .filter(Boolean),
        scale: options.scale === undefined ? undefined : Number(options.scale),
        sheet: options.sheet,
        timeout: Number(options.timeout),
        log: options.json ? undefined : (line) => console.log(styleText('dim', line)),
      });
    } catch (error) {
      // The pictures could not be taken here (no Playwright, no browser): exit 2 with the fix.
      const setup = error instanceof SetupError;
      if (options.json)
        console.log(
          JSON.stringify(
            {
              version: 1,
              ok: false,
              error: { message: error.message, ...(setup ? { commands: error.commands } : {}) },
            },
            null,
            2,
          ),
        );
      else if (setup)
        console.error(
          `\n${styleText('red', '✖')} ${error.message}\n\n  ${error.commands.join('\n  ')}\n`,
        );
      else throw error;
      process.exitCode = setup ? 2 : 1;
      return;
    }
    if (options.json) console.log(JSON.stringify(result, null, 2));
    else console.log(`\n${formatShots(result).join('\n')}\n`);
    if (!result.ok) process.exitCode = 1;
  });

marketplace
  .command('check')
  .option('--offline', 'do not ask npm whether this version is published')
  .option('--json', 'machine-readable output')
  .description(
    "Check this package's marketplace page against the page standard: icon, cover, pictures, summary, the text's sections. Lists every finding by name with its fix and refreshes the generated tables of the page text. Exits 0 when the page is ready; sends nothing to the marketplace.",
  )
  .action(async (options) => {
    const { checkMarketplacePage, formatCheck } = await import('./marketplace-check.mjs');
    let ready = false;
    await answered(
      options,
      async () => {
        const result = await checkMarketplacePage({
          offline: options.offline,
          log: options.json ? undefined : (line) => console.log(styleText('dim', line)),
        });
        ready = result.ready;
        return result;
      },
      formatCheck,
    );
    if (!ready) process.exitCode = 1;
  });

marketplace
  .command('status')
  .option(...marketplaceOption)
  .option('--publisher <slug>', 'the publisher to ask about, when this computer has several keys')
  .option('--json', 'machine-readable output')
  .description(
    "Your publisher's versions handed in (draft, submitted, approved, rejected with the reviewer's note) and its items in the marketplace.",
  )
  .action(async (options) => {
    const { formatStatus, marketplaceStatus } = await import('./login.mjs');
    await answered(
      options,
      () => marketplaceStatus({ marketplace: options.marketplace, publisher: options.publisher }),
      formatStatus,
    );
  });

marketplace
  .command('open')
  .option(...marketplaceOption)
  .option('--no-browser', 'only print the address; do not open the browser')
  .option('--json', 'machine-readable output; opens nothing')
  .description(
    "Open this folder's item on your desk on the marketplace's website: its page editor and its versions. Without an item id in marketplace/listing.json it opens the desk itself.",
  )
  .action(async (options) => {
    const { formatOpen, openDesk } = await import('./login.mjs');
    const opens = options.browser && !options.json && process.stdout.isTTY;
    await answered(
      options,
      () =>
        openDesk({
          marketplace: options.marketplace,
          open: opens
            ? async (address) => void (await (await import('open')).default(address))
            : undefined,
        }),
      formatOpen,
    );
  });

marketplace
  .command('pull')
  .option(...marketplaceOption)
  .option('--dry-run', 'print what would be written and removed; change nothing')
  .option('-y, --yes', 'ask nothing: also remove files that are no longer on the page')
  .option('--json', 'machine-readable output; asks nothing')
  .description(
    "Write the item's page as the marketplace shows it into this package's marketplace/ folder: the text, pictures, videos, title and summary, for example after the page was edited on the website.",
  )
  .action(async (options) => {
    const { formatPull, pullPage } = await import('./marketplace-pull.mjs');
    const interactive =
      !options.yes && !options.json && process.stdin.isTTY && process.stdout.isTTY;
    let failed = false;
    await answered(
      options,
      async () => {
        const result = await pullPage({
          marketplace: options.marketplace,
          yes: options.yes,
          dryRun: options.dryRun,
          prompt: interactive ? await terminalPrompt() : undefined,
          log: options.json ? undefined : (line) => console.log(styleText('dim', line)),
        });
        failed = !result.ok;
        return result;
      },
      formatPull,
    );
    if (failed) process.exitCode = 1;
  });

program
  .command('doctor')
  .addOption(
    new Option('--offline', 'check local health without registry lookups').conflicts([
      'checkUpdates',
      'update',
    ]),
  )
  .option('--json', 'machine-readable output')
  .option('--check-updates', 'check published BitaKit updates (read-only, uses the registry)')
  .option('--update', 'update compatible project BitaKit packages and refresh unedited agent files')
  .description(
    'Check local project health and available BitaKit updates; never installs without --update.',
  )
  .action(async (options) => {
    if (options.checkUpdates && options.update)
      throw new Error('Use either --check-updates (read-only) or --update.');
    if (options.checkUpdates || options.update) {
      const { checkUpdates, updatePackages, formatUpdates } = await import('./doctor-updates.mjs');
      const report = await (options.update ? updatePackages() : checkUpdates());
      console.log(options.json ? JSON.stringify(report, null, 2) : formatUpdates(report));
      if (!report.supportedManager || report.packages.some((item) => item.status === 'unknown'))
        process.exitCode = 1;
      return;
    }
    const { checkUpdates, formatUpdates } = await import('./doctor-updates.mjs');
    const [{ project, results }, updates] = await Promise.all([
      doctor(),
      options.offline ? null : checkUpdates().catch(() => null),
    ]);
    const errors = results.filter((result) => result.status === 'error').length;
    const warnings = results.filter((result) => result.status === 'warn').length;
    if (options.json) {
      console.log(
        JSON.stringify(
          {
            project: project.manifest.name,
            results,
            errors,
            warnings,
            updates,
            updateStatus: options.offline
              ? 'skipped'
              : !updates ||
                  !updates.supportedManager ||
                  updates.packages.some((item) => item.status === 'unknown')
                ? 'unavailable'
                : 'checked',
          },
          null,
          2,
        ),
      );
      if (errors) process.exitCode = 1;
      return;
    }
    console.log(`\nBitaKit doctor · ${project.manifest.name ?? relative(project.root)}\n`);
    const symbols = {
      ok: styleText('green', '✔'),
      warn: styleText('yellow', '⚠'),
      error: styleText('red', '✖'),
    };
    for (const result of results) {
      console.log(`${symbols[result.status]} ${result.title}`);
      for (const detail of result.details ?? []) console.log(`    ${detail}`);
      if (result.fix)
        console.log(`    ${styleText('cyan', 'Fix:')} ${result.fix.replaceAll('\n', '\n    ')}`);
    }
    console.log(
      `\n${errors ? `${errors} problem${errors === 1 ? '' : 's'}` : 'No problems'}${warnings ? `, ${warnings} warning${warnings === 1 ? '' : 's'}` : ''}.\n`,
    );
    if (!options.offline)
      console.log(
        updates
          ? formatUpdates(updates)
          : 'Update status unavailable; local health checks above are unaffected.',
      );
    if (errors) process.exitCode = 1;
  });

program
  .command('check-page')
  .argument('<target>', 'a path such as /todos, or a full http:// URL')
  .option('--base-url <url>', 'where a path is resolved', 'http://localhost:3000')
  .option('--json', 'machine-readable output')
  .option('--screenshot <file>', 'also save a full-page PNG')
  .option('--timeout <ms>', 'time budget for loading the page and runtime startup', '30000')
  .description(
    'Open a page of the running app in headless Chromium and report what rendered and every error. Needs Playwright in the project.',
  )
  .action(async (target, options) => {
    const timeout = Number(options.timeout);
    if (!Number.isInteger(timeout) || timeout <= 0)
      throw new Error(
        `--timeout takes milliseconds, for example 30000 (got "${options.timeout}").`,
      );
    let report;
    try {
      report = await checkPage(target, {
        baseUrl: options.baseUrl,
        timeout,
        screenshot: options.screenshot,
      });
    } catch (error) {
      if (!(error instanceof CheckPageSetupError)) throw error;
      // Exit code 2: the check could not run; nothing about the page is known.
      process.exitCode = 2;
      if (options.json)
        console.log(
          JSON.stringify(
            {
              version: 1,
              ok: false,
              setupError: { message: error.message, commands: error.commands },
            },
            null,
            2,
          ),
        );
      else
        console.error(
          `${styleText('red', error.message)}\nRun in the project, then check again:\n${error.commands.map((command) => `  ${command}`).join('\n')}`,
        );
      return;
    }
    console.log(options.json ? JSON.stringify(report, null, 2) : formatPageReport(report));
    if (!report.ok) process.exitCode = 1;
  });

program
  .command('info')
  .option('--json', 'machine-readable output')
  .description('List the plugins, services, actions, events and pages discovery finds.')
  .action(async (options) => {
    const project = await findProject();
    if (project.kind !== 'app') throw new Error('Run "bitakit info" inside an app.');
    const description = await describeBitaKit(project.root, { packageMetadataOnly: true });
    const inventory = await inspectionFromDescription(description);
    if (options.json) {
      console.log(JSON.stringify(inventory, null, 2));
      return;
    }
    for (const plugin of inventory.static.plugins) {
      const title =
        plugin.source.kind === 'package' ? `Package "${plugin.id}"` : `Plugin "${plugin.id}"`;
      console.log(
        `\n${styleText('bold', title)}${plugin.selected === false ? ' (not selected)' : plugin.enabled === false ? ' (disabled)' : ''} ${styleText('dim', plugin.source.path ?? '')}`,
      );
      console.log(`  origin: ${plugin.origin ?? 'unknown'}`);
      console.log(`  plugin ID: ${plugin.pluginId ?? 'unavailable'}`);
      if (plugin.package)
        console.log(
          `  package: ${plugin.package.name}${plugin.package.version ? `@${plugin.package.version}` : ''}`,
        );
      if (plugin.parent) console.log(`  parent: ${plugin.parent}`);
      if (plugin.membership)
        console.log(
          `  membership: ${plugin.membership.state}${plugin.membership.bundles.length ? ` (${plugin.membership.bundles.map((entry) => `${entry.id}${entry.resolved ? '' : ' [unresolved]'}`).join(', ')})` : ''}`,
        );
      if (plugin.declarations === null)
        console.log('  declarations: unavailable (static package entry)');
      else
        for (const kind of new Set(plugin.declarations.map((entry) => entry.kind)))
          console.log(
            `  ${kind}: ${plugin.declarations
              .filter((entry) => entry.kind === kind)
              // Server declarations print as server:<id>, apart from the client's.
              .map((entry) =>
                entry.id === null
                  ? entry.source
                  : kind.startsWith('server-')
                    ? `server:${entry.id}`
                    : entry.id,
              )
              .join(', ')}`,
          );
    }
    if (inventory.diagnostics.identityConflicts.length)
      console.log(`\n${styleText('yellow', 'Static plugin ID conflicts:')}`);
    for (const conflict of inventory.diagnostics.identityConflicts)
      console.log(`  ${styleText('yellow', conflict)}`);
    console.log('\nLive state: unavailable (static discovery).');
    if (description.warnings.length) {
      console.log(
        `\n${styleText('yellow', `${description.warnings.length} warning${description.warnings.length === 1 ? '' : 's'}`)}`,
      );
      for (const warning of description.warnings) console.log(`  ${warning}`);
    }
    console.log('');
  });

program
  .command('slots')
  .option('--json', 'machine-readable output')
  .description(
    'List the slots you can fill: owner, what each accepts and what this app already puts there.',
  )
  .action(async (options) => {
    const project = await findProject();
    if (project.kind !== 'app') throw new Error('Run "bitakit slots" inside an app.');
    const result = await describeSlots(await describeBitaKit(project.root));
    if (options.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    for (const line of formatSlots(result, { dim: (text) => styleText('dim', text) }))
      console.log(line);
    console.log('');
  });

// The app's frame is the replaceable part `layout.app`; a shell is a candidate for it.
const shell = program
  .command('shell')
  .description(
    "The app's frame (the replaceable part layout.app): see the shells this app can use and pick one.",
  );
const partOption = ['--part <id>', 'another replaceable part, for example layout.auth', framePart];
const shellState = async (part) => {
  const project = await findProject();
  if (project.kind !== 'app') throw new Error('Run "bitakit shell" inside an app.');
  const description = await describeBitaKit(project.root);
  const slots = await describeSlots(description);
  return { project, description, slots, state: describeShell(slots, part) };
};
/** The further variants a plugin offers in a part, with the command that picks one. */
const variantsLine = (part, others) =>
  `  Its other variants: ${others.join(', ')}. Pick one with: npx bitakit shell use <name>${part === framePart ? '' : ` --part ${part}`}`;
/** The generated wiring follows what was written at once; a failure there leaves it in place. */
const regenerate = async (root) => {
  try {
    await generateBitaKit(root);
    console.log('Generated the wiring again. A running dev server may need a restart.\n');
  } catch (error) {
    console.log(`Written, but generating the wiring failed: ${error.message}\n`);
  }
};

shell
  .command('list', { isDefault: true })
  .description('Show the frame that renders, the candidates and the choice in bitakit.config.ts.')
  .option(...partOption)
  .option('--json', 'machine-readable output')
  .action(async (options) => {
    const { state } = await shellState(options.part);
    if (options.json) {
      console.log(JSON.stringify(state, null, 2));
      return;
    }
    console.log('');
    for (const line of formatShell(state)) console.log(line);
    console.log('');
  });

shell
  .command('use')
  .argument(
    '<name>',
    'a candidate ("plugin:variant", a plugin or a variant) or an installed package\'s name',
  )
  .description(
    "Choose the frame: writes choose: { 'layout.app': '<name>' } into bitakit.config.ts.",
  )
  .option(...partOption)
  .option(
    '--all',
    'every replaceable part the named plugin or package fills (a set: frame, sign-in, screens)',
  )
  .action(async (given, options, command) => {
    const { project, description, slots, state } = await shellState(options.part);
    const name = candidateName(description, given);
    if (options.all) {
      if (command.getOptionValueSource('part') === 'cli')
        throw new Error('Use --all or --part, not both.');
      const parts = plannedParts(slots, name);
      if (!parts.length)
        throw new Error(
          `"${given}" fills no replaceable part of this app. npx bitakit slots lists the parts and their candidates.`,
        );
      let written = false;
      console.log('');
      for (const { part, candidate, others } of parts.filter((entry) => entry.candidate)) {
        const { changed } = await chooseCandidate(project.root, part, candidate);
        written ||= changed;
        console.log(
          changed
            ? `${part} now uses ${candidate} (bitakit.config.ts).`
            : `${part} already uses ${candidate}.`,
        );
        if (others) console.log(variantsLine(part, others));
      }
      const open = parts.filter((entry) => entry.candidates);
      if (open.length) {
        console.log('\nStill to choose, because it offers several there:');
        for (const { part, candidates } of open)
          console.log(
            `  ${part}: ${candidates.join(', ')}\n    npx bitakit shell use <name>${part === framePart ? '' : ` --part ${part}`}`,
          );
      }
      console.log('');
      if (written) await regenerate(project.root);
      return;
    }
    if (!state.exists) throw new Error(formatShell(state).join(' '));
    // A package's name can only mean its own plugin, never another plugin's variant.
    const candidate = resolveCandidate(state.candidates, name, {
      plugin: name !== given && !name.includes(':'),
    });
    const { changed } = await chooseCandidate(project.root, options.part, candidate);
    // A plugin's name chose its default variant: say which others it offers.
    const others = candidate === name ? [] : otherVariants(state.candidates, candidate);
    console.log(
      (changed
        ? `\n${options.part} now uses ${candidate} (bitakit.config.ts).`
        : `\n${options.part} already uses ${candidate}.`) +
        (others.length ? `\n${variantsLine(options.part, others)}` : '') +
        (changed ? '' : '\n'),
    );
    if (changed) await regenerate(project.root);
  });

shell
  .command('reset')
  .description('Remove the choice, so the default frame (or the only candidate) renders again.')
  .option(...partOption)
  .action(async (options) => {
    const project = await findProject();
    if (project.kind !== 'app') throw new Error('Run "bitakit shell" inside an app.');
    const { changed } = await chooseCandidate(project.root, options.part, undefined);
    console.log(
      changed
        ? `\n${options.part} has no choice any more (bitakit.config.ts).`
        : `\n${options.part} had no choice.\n`,
    );
    if (changed) await regenerate(project.root);
  });

try {
  await program.parseAsync();
} catch (error) {
  console.error(styleText('red', error.message));
  process.exitCode = 1;
}
