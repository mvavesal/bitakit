#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Command, Option } from 'commander';
import * as prompts from '@clack/prompts';
import { createProject, planProject, adapters } from './create-app.mjs';
import { features, defaultFeatures } from './features.mjs';
import { packageManagers, runScript } from './package-manager.mjs';
import { downloadStarter, readStarterItem } from './starter.mjs';
import { communityWarning, itemNextSteps, itemSummary, missingNeeds, readItems } from './items.mjs';
import { bitakitIdentity } from '@bitakit/cli';

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const program = new Command()
  .name('create-bitakit-app')
  .description(
    `${bitakitIdentity}\nCreate an app (Next.js, or TanStack Start experimental) or a standalone plugin package.`,
  )
  .version(manifest.version)
  .argument(
    '[directory]',
    'new project directory, or . for the current folder when it holds only .git and agent files',
  )
  .option('--plugin', 'create a standalone plugin package with a playground app')
  .option(
    '--name <name>',
    'with --plugin: the npm package name, such as @acme/price-badge (default: the folder name)',
  )
  .option(
    '--summary <text>',
    'with --plugin: one sentence that says what a person can do with it (the package description and the marketplace summary)',
  )
  .option('--repository <url>', 'with --plugin: "repository" in package.json')
  .option(
    '--homepage <url>',
    'with --plugin: "homepage" in package.json, the documentation link of the marketplace page',
  )
  .addOption(new Option('--framework <name>', 'framework').choices(Object.keys(adapters)))
  .option(
    '--features <names>',
    `comma-separated ${Object.keys(features).join(', ')}, or none (default: ${defaultFeatures.join(',')})`,
  )
  .option(
    '--template <directory>',
    'start from a template: a folder with bitakit.template.json and the files it adds',
  )
  .option(
    '--starter <id>',
    'start from a complete app of the BitaKit marketplace, such as acme/storefront (or acme/storefront@1.2.0)',
  )
  .option(
    '--with <items>',
    'add items of the BitaKit marketplace to the app: comma-separated item ids such as acme/rail,acme/notes@1.2.0; the option may be repeated',
    (value, previous = []) => [...previous, value],
  )
  .option(
    '--marketplace <url>',
    'another marketplace for --starter and --with (default: BITAKIT_MARKETPLACE_URL, else marketplace.bitakit.app)',
  )
  .option('--sample', 'add the Todo sample (two plugins that work together)')
  .option('--no-sample', 'do not add the Todo sample')
  .option('-y, --yes', 'use defaults without prompts')
  .option('--no-install', 'generate files without installing dependencies')
  .addOption(
    new Option(
      '--package-manager <name>',
      'install with this package manager (default: the one that started the generator)',
    ).choices(packageManagers),
  )
  .option('--packages-dir <directory>', 'install BitaKit from local npm-packed tarballs')
  .option('--dry-run', 'show the resolved plan without writing or installing')
  .addHelpText(
    'after',
    `
Examples:
  npx @bitakit/create-app my-app
  npx @bitakit/create-app . --yes
  npx @bitakit/create-app my-app --framework tanstack --sample --yes
  npx @bitakit/create-app my-app --template ./my-template --yes
  npx @bitakit/create-app my-shop --starter acme/storefront
  npx @bitakit/create-app my-app --with bitakit/layout-01,bitakit/scheduler
  npx @bitakit/create-app my-plugin --plugin
  npx @bitakit/create-app price-badge --plugin --name @acme/price-badge --summary "Show a price in the visitor's currency."`,
  )
  .action(async (directory, options) => {
    const interactive = !options.yes && process.stdin.isTTY && process.stdout.isTTY;
    const answer = async (prompt) => {
      const value = await prompt;
      if (prompts.isCancel(value)) {
        prompts.cancel('Cancelled. Nothing was created.');
        process.exit(0);
      }
      return value;
    };
    if (interactive) prompts.intro(`BitaKit ${manifest.version}`);
    if (options.starter) return fromStarter(directory, options, { interactive, answer });
    const type = options.plugin
      ? 'plugin'
      : interactive && !directory
        ? await answer(
            prompts.select({
              message: 'What do you want to create?',
              options: [
                {
                  value: 'app',
                  label: 'An app',
                  hint: 'Next.js, or TanStack Start (experimental)',
                },
                {
                  value: 'plugin',
                  label: 'A standalone plugin',
                  hint: 'an npm package with a playground',
                },
              ],
            }),
          )
        : 'app';
    if (options.with && type === 'plugin')
      throw new Error(
        '--with adds marketplace items to an app; it cannot be combined with --plugin.',
      );
    // Every item is read and checked first: a wrong id stops the run before a question is asked.
    const items = options.with
      ? await readItems(options.with, { marketplace: options.marketplace })
      : [];
    if (!directory) {
      if (!interactive) throw new Error('Provide a project directory. Use --help for examples.');
      const fallback = type === 'plugin' ? 'my-plugin' : 'my-app';
      directory = await answer(
        prompts.text({
          message: 'Project directory',
          placeholder: fallback,
          defaultValue: fallback,
        }),
      );
    }
    options.framework ??= interactive
      ? await answer(
          prompts.select({
            message: type === 'plugin' ? 'Playground framework' : 'Framework',
            options: Object.entries(adapters).map(([value, adapter]) => ({
              value,
              label: adapter.label,
            })),
          }),
        )
      : 'next';
    let selected =
      options.features === 'none'
        ? []
        : options.features
            ?.split(',')
            .map((name) => name.trim())
            .filter(Boolean);
    if (type === 'app' && !selected)
      selected = interactive
        ? await answer(
            prompts.multiselect({
              message: 'Features',
              required: false,
              initialValues: defaultFeatures,
              options: Object.entries(features).map(([value, feature]) => ({
                value,
                label: feature.label,
              })),
            }),
          )
        : defaultFeatures;
    // The one sentence a marketplace card shows; without it the page check asks for one later.
    if (type === 'plugin' && options.summary === undefined && interactive)
      options.summary =
        (await answer(
          prompts.text({
            message: 'What can a person do with it? One sentence, or Enter to write it later',
            placeholder: 'the package description and the marketplace summary',
            defaultValue: '',
          }),
        )) || undefined;
    let sample = options.sample;
    // A template is its own starting point: the sample is added only when asked for explicitly.
    if (options.template && sample === undefined) sample = false;
    if (type === 'app' && sample === undefined)
      sample = interactive
        ? await answer(
            prompts.confirm({
              message: 'Add the Todo sample (two plugins) to learn from?',
              initialValue: true,
            }),
          )
        : false;
    const plan = await planProject(directory, {
      ...options,
      type,
      features: selected,
      sample,
      items,
    });
    // A needed plugin that no feature, item or template package brings; its page says more.
    const missing = missingNeeds(items, {
      features: plan.features,
      packages: Object.keys(plan.template?.dependencies ?? {}),
    });
    const kind = plan.type === 'plugin' ? 'package' : 'app';
    const nextTo = plan.existing?.length ? `, next to ${plan.existing.join(', ')}` : '';
    const summary = [
      `Project:   ${plan.target}`,
      ...(plan.existing ? [`Folder:    existing; the ${kind} is created in it${nextTo}`] : []),
      `Type:      ${plan.type === 'plugin' ? `plugin package with a ${adapters[plan.framework].label} playground` : `${adapters[plan.framework].label} app`}`,
      ...(plan.type === 'plugin'
        ? [
            `Package:   ${plan.name} (plugin ID "${plan.pluginId}")`,
            ...(plan.summary ? [`Summary:   ${plan.summary}`] : []),
          ]
        : []),
      ...(plan.type === 'app'
        ? [
            `Features:  ${plan.features.join(', ') || 'none'}`,
            `Sample:    ${plan.sample ? 'Todo (todos + activity plugins)' : 'no'}`,
            ...(plan.template
              ? [`Template:  ${plan.template.name} (${plan.template.files.length} files)`]
              : []),
            ...itemSummary(items, { missing }),
          ]
        : []),
      `Install:   ${plan.install ? `yes, with ${plan.packageManager}` : 'no'}`,
    ].join('\n');
    if (interactive) prompts.note(summary, 'Creating');
    else console.log(`\n${summary}\n`);
    if (options.dryRun) return;
    // Installing runs the items' packages: a person agrees to that for a community publisher.
    const community = communityWarning(items);
    if (community) {
      if (interactive) {
        if (
          !(await answer(
            prompts.confirm({ message: `${community.warning} Create it?`, initialValue: false }),
          ))
        ) {
          prompts.cancel('Cancelled. Nothing was created.');
          return;
        }
      } else if (!options.yes)
        throw new Error(
          `${community.warning} Look at ${community.pages.join(', ')}, then run again with --yes.\nNothing was created.`,
        );
    }
    if (plan.existing) {
      // Scaffolder output names the temporary folder; this says where the project ends up.
      const staging = `Generating in a temporary folder, then moving it into ${plan.target}.`;
      if (interactive) prompts.log.info(staging);
      else console.log(staging);
    }
    let kept;
    let selection;
    try {
      ({ kept, selection } = await createProject(plan, { packagesDir: options.packagesDir }));
    } catch (error) {
      throw new Error(
        error.targetUnchanged
          ? `${error.message}\nNothing in ${plan.target} was changed.`
          : plan.existing
            ? `${error.message}\nYour existing files were kept. Generated files that were already moved into ${plan.target} remain there for inspection.`
            : `${error.message}\nNo existing project was overwritten. Any generated files remain at ${plan.target} for inspection.`,
        { cause: error },
      );
    }
    const where = path.relative(process.cwd(), plan.target) || '.';
    const notes = [
      ...(plan.existing ? [`The ${kind} is in ${plan.target}.`] : []),
      ...(kept.length
        ? [`Kept your own ${kept.join(', ')}; the generated versions were not applied.`]
        : []),
    ];
    const steps = [
      ...(where === '.' ? [] : [`cd ${where}`]),
      ...(plan.install ? [] : [`${plan.packageManager} install`]),
      runScript(plan.packageManager, 'dev'),
      '',
      ...(plan.type === 'plugin'
        ? [
            'Edit src/ — the playground reloads.',
            'npm test        run the plugin tests',
            'npm run build   build the package for npm',
            '',
            'Its marketplace page is started in marketplace/. When the feature works:',
            'npx bitakit marketplace shots   take the pictures at the standard sizes',
            'npx bitakit marketplace check   see what the page still lacks',
            'npx bitakit publish --dry-run   see the listing; sends nothing',
          ]
        : [
            'npx bitakit add plugin notes   add a feature',
            'npx bitakit doctor             check the project',
          ]),
      // What the template itself says comes next (for example the environment values to fill in).
      ...(plan.template?.next.length ? ['', ...plan.template.next] : []),
      // What each marketplace item was chosen for, and the steps only a person can do.
      ...(items.length ? ['', ...itemNextSteps(items, { selection, missing })] : []),
      // A running agent session lists only the rules and skills that existed when it started.
      ...(plan.existing
        ? [
            '',
            `Coding agent open here? Start a new session so it loads the new ${kind === 'app' ? 'AGENTS.md and skill' : 'AGENTS.md, skills and MCP server'}.`,
          ]
        : []),
    ].join('\n');
    const done = ['Done!', ...notes, 'Next steps:'].join(' ');
    if (interactive) prompts.outro(`${done}\n\n${steps}`);
    else console.log(`\n${done}\n\n${steps}\n`);
  });

/**
 * `--starter <id>`: the project is a complete app from the marketplace. Shows what it is and who
 * published it before anything is written, asks before a community publisher's app is created
 * (its packages run code on this computer when they install), then asks the questions of the
 * app's `.env.example` and writes the answers to `.env.local`.
 */
async function fromStarter(directory, options, { interactive, answer }) {
  for (const [flag, set] of [
    ['--plugin', options.plugin],
    ['--name', options.name],
    ['--summary', options.summary],
    ['--repository', options.repository],
    ['--homepage', options.homepage],
    ['--template', options.template],
    ['--framework', options.framework],
    ['--features', options.features],
    ['--sample', options.sample === true],
    ['--with', options.with],
  ])
    if (set) throw new Error(`A starter is a complete app; it cannot be combined with ${flag}.`);
  const starter = await readStarterItem(options.starter, { marketplace: options.marketplace });
  if (!directory) {
    if (!interactive) throw new Error('Provide a project directory. Use --help for examples.');
    const fallback = starter.id.split('/')[1];
    directory = await answer(
      prompts.text({ message: 'Project directory', placeholder: fallback, defaultValue: fallback }),
    );
  }
  const plan = await planProject(directory, { ...options, type: 'app', starter });
  const trust = starter.official ? 'Official' : 'Community';
  const nextTo = plan.existing?.length ? `, next to ${plan.existing.join(', ')}` : '';
  const summary = [
    `Project:    ${plan.target}`,
    ...(plan.existing ? [`Folder:     existing; the app is created in it${nextTo}`] : []),
    `Starter:    ${starter.title} ${starter.version} (${starter.id})`,
    `Publisher:  ${starter.publisher} · ${trust}`,
    ...(starter.product
      ? [
          `Works with: ${starter.product.name}${starter.product.range === '*' ? '' : ` ${starter.product.range}`}`,
        ]
      : []),
    `From:       ${starter.page}`,
    `Install:    ${plan.install ? `yes, with ${plan.packageManager}` : 'no'}`,
  ].join('\n');
  if (interactive) prompts.note(summary, 'Creating');
  else console.log(`\n${summary}\n`);
  if (options.dryRun) return;

  // Installing an app runs its packages' scripts: a person agrees to that for a community one.
  if (!starter.official) {
    const warning = `${starter.publisher} is a community publisher. Creating this app runs its code and its packages' install scripts on your computer.`;
    if (interactive) {
      if (
        !(await answer(prompts.confirm({ message: `${warning} Create it?`, initialValue: false })))
      ) {
        prompts.cancel('Cancelled. Nothing was created.');
        return;
      }
    } else if (!options.yes)
      throw new Error(
        `${warning} Look at ${starter.page}, then run again with --yes.\nNothing was created.`,
      );
  }

  const download = await downloadStarter(starter);
  let kept;
  const answers = {};
  try {
    if (interactive && download.questions.length) {
      prompts.log.info(
        "The app's settings, from its .env.example. They are written to .env.local on this computer; Enter keeps the example.",
      );
      for (const { name, question, example, secret } of download.questions) {
        const message = question === name ? name : `${question} (${name})`;
        answers[name] = await answer(
          secret
            ? prompts.password({ message })
            : prompts.text({ message, placeholder: example, defaultValue: example }),
        );
      }
    }
    try {
      ({ kept } = await createProject({ ...plan, starter: { ...starter, download, answers } }));
    } catch (error) {
      throw new Error(
        error.targetUnchanged
          ? `${error.message}\nNothing in ${plan.target} was changed.`
          : plan.existing
            ? `${error.message}\nYour existing files were kept. Files that were already moved into ${plan.target} remain there for inspection.`
            : `${error.message}\nNo existing project was overwritten. Any created files remain at ${plan.target} for inspection.`,
        { cause: error },
      );
    }
  } finally {
    await download.remove();
  }

  const scripts = JSON.parse(
    await readFile(path.join(plan.target, 'package.json'), 'utf8'),
  ).scripts;
  const where = path.relative(process.cwd(), plan.target) || '.';
  const open = download.questions.filter(({ name, example }) => !answers[name] && !example);
  const steps = [
    ...(where === '.' ? [] : [`cd ${where}`]),
    ...(plan.install ? [] : [`${plan.packageManager} install`]),
    ...(scripts?.dev ? [runScript(plan.packageManager, 'dev')] : []),
    // Asked, a person left these empty on purpose (a setting may be optional); unasked, nobody
    // has seen them yet.
    ...(open.length
      ? [
          '',
          `${interactive ? 'Left empty in .env.local' : 'Fill in .env.local first'}: ${open.map(({ name }) => name).join(', ')}.`,
        ]
      : []),
    // What the starter's page says must be there before it works.
    ...(starter.setup.length
      ? ['', 'Before it works:', ...starter.setup.map((step) => `- ${step}`)]
      : []),
    ...(plan.existing
      ? ['', 'Coding agent open here? Start a new session so it loads the new AGENTS.md and skill.']
      : []),
  ].join('\n');
  const notes = [
    `Created ${starter.title} ${starter.version}.`,
    ...(plan.existing ? [`The app is in ${plan.target}.`] : []),
    ...(kept.length
      ? [`Kept your own ${kept.join(', ')}; the starter's versions were not applied.`]
      : []),
  ];
  const done = ['Done!', ...notes, 'Next steps:'].join(' ');
  if (interactive) prompts.outro(`${done}\n\n${steps}`);
  else console.log(`\n${done}\n\n${steps}\n`);
}

try {
  await program.parseAsync();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
