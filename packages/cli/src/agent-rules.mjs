import path from 'node:path';
import { exists } from './project.mjs';

/**
 * The one identity sentence. The root README, the docs introduction, generated READMEs and agent
 * rules repeat it verbatim; a test keeps those surfaces from drifting apart.
 */
export const bitakitIdentity = 'BitaKit is a composition layer for building apps with AI agents.';

/**
 * Markers around the BitaKit block. The block between them is BitaKit-owned: `bitakit init
 * --update-agent-files` replaces it, so app rules belong above or below it.
 */
export const agentRulesBegin = '<!-- BEGIN:bitakit-agent-rules -->';
export const agentRulesEnd = '<!-- END:bitakit-agent-rules -->';

/**
 * An AGENTS.md text with its BitaKit block replaced by `rules`. Returns `text` itself when the
 * block already matches (line endings aside) and undefined when it has no complete block.
 */
export function refreshAgentRules(text, rules) {
  const start = text?.indexOf(agentRulesBegin) ?? -1;
  const end = start < 0 ? -1 : text.indexOf(agentRulesEnd, start);
  if (end < 0) return undefined;
  const next = text.slice(0, start) + rules.trimEnd() + text.slice(end + agentRulesEnd.length);
  const lf = (value) => value.replaceAll('\r\n', '\n');
  return lf(next) === lf(text) ? text : next;
}

/**
 * The rules `bitakit init` writes for an app: its framework's route folder and the Shell line when
 * `@bitakit/shell` is installed. Undefined for an app without a supported framework.
 */
export async function projectAgentRules(project) {
  if (!project.framework) return undefined;
  const dependencies = { ...project.manifest.dependencies, ...project.manifest.devDependencies };
  // The framework's own route folder: src/app or app for Next.js, src/routes for TanStack Start.
  const routes =
    project.framework === 'next'
      ? (await exists(path.join(project.root, 'src/app')))
        ? 'src/app'
        : 'app'
      : 'src/routes';
  return agentRules({ routes, shell: Boolean(dependencies['@bitakit/shell']) });
}

/**
 * Import the shared rules for Claude Code sessions that do not load `AGENTS.md` directly.
 * Returns the file to write: a new one, or `existing` with the import appended;
 * `existing` is returned unchanged when it already imports AGENTS.md.
 */
export function claudeFileFor(existing) {
  const text = existing?.trim() ? existing : undefined;
  if (!text) return '@AGENTS.md\n';
  return /^@AGENTS\.md\s*$/m.test(text) ? existing : `${text.trimEnd()}\n\n@AGENTS.md\n`;
}

/** A new app plugin's editable guide; file paths come from its actual scaffold. */
export function appPluginAgentRules(id, files, { navigationSlot } = {}) {
  const details = {
    'services/list.ts': `Service \`${id}.list\` owns in-memory \`entries\` (\`id\`, \`title\`) and the \`add\`/\`remove\` methods.`,
    'events.ts': `Declares \`${id}.changed\` with \`{ kind: 'added' | 'removed' }\`.`,
    'actions/add.ts': `Action \`${id}.add\` takes a title string and adds an entry.`,
    'actions/remove.ts': `Action \`${id}.remove\` takes an entry ID and removes it.`,
    'actions/clear.ts': `Action \`${id}.clear\` confirms before removing all entries.`,
    'actions/open.ts': `Action \`${id}.open\` links to \`/${id}\`${navigationSlot ? ` through \`${navigationSlot}\`` : ''}.`,
    'ui/pages/index.tsx': `Page at \`/${id}\`.`,
  };
  return `# ${id} plugin

This folder owns the \`${id}\` feature. ${Object.hasOwn(files, 'services/list.ts') ? 'The starter manages an in-memory entry list; data is lost on reload.' : Object.hasOwn(files, 'ui/pages/index.tsx') ? 'The starter provides a page to build the feature on.' : 'It contributes files through the installed plugin contracts.'}
Follow the app's root \`AGENTS.md\` and \`bitakit-app-development\` skill for shared conventions.

## Files and contracts

Paths are relative to this folder; discovery connects these files automatically.

${Object.keys(files)
  .sort()
  .map(
    (file) =>
      `- \`${file}\`: ${details[file] ?? 'Use the provider’s contract and run npm run typecheck after edits.'}`,
  )
  .join('\n')}

## Maintenance

Replace the starter description as the feature develops. Keep this plugin's purpose, public
contracts, extension points, constraints and test instructions here, alongside its code.
Update this guide when they change; document other plugins in their own folders.
\`CLAUDE.md\` imports this file, so maintain the instructions only here.

## Checks

From the app root, run \`npx bitakit generate\`, \`npx bitakit doctor\`, and the app's existing
typecheck and test scripts from \`package.json\`.
To add a headless test, run \`npx bitakit add test ${id}\` and follow its printed setup and test
commands.${Object.hasOwn(files, 'ui/pages/index.tsx') ? ' Exercise changed UI in the running app.' : ''}
`;
}

/**
 * The guidance block for coding assistants in an app's AGENTS.md, shared by create-app and
 * `bitakit init`. Ordered by learning level: where each task goes first, then the rules, then
 * the advanced kinds by name only. `routes` is the framework's own route folder; `shell` adds
 * the Shell placement line. Tests hold it to one screen.
 */
export function agentRules({ routes, shell = false }) {
  return `${agentRulesBegin}

# BitaKit

${bitakitIdentity} One feature = one folder in \`src/plugins/<name>/\`;
the file path is the ID. Discovery generates \`src/bitakit.gen.*\`; there is no registry to edit.

| Task | Where it goes |
| --- | --- |
| A page | \`ui/pages/<path>.tsx\`, served at \`/<name>/<path>\` |
| A button, link or menu entry | \`actions/<file>.ts\`: \`defineAction({ title, execute })\`, ID \`<name>.<file>\` |
| Shared state or logic | \`services/<file>.ts\`: \`defineService(({ store }) => ({ ... }))\`, \`services.<name>.<file>\` |
| Server data or secrets | \`server/actions/<file>.ts\` (\`access\`, \`expose: true\`); buttons call \`remote.<name>.<file>()\` |
| A user setting | \`settings.ts\`: \`defineSettings({ size: setting({ default: 20 }) })\`, \`settings.<name>.size\` |
| Publish an event | \`events.ts\`: \`defineEvents({ changed: event<T>() })\`, \`<name>.changed\` |
| Offer a UI slot | \`slots/<file>.ts\`: \`defineSlot(...)\`; others fill it from \`ui/slots/<slot>.tsx\` |
| Extend another feature | Listen to its events, fill its slots or read its settings from your own plugin |

- Add files as needed. A small plugin may keep one record file per kind (\`actions.ts\` exporting \`{ add, remove }\`, same IDs).
- Bind controls to Actions: \`<Action id="<name>.<file>" input={...}><Button /></Action>\`,
  \`ActionButton\` or \`ActionLink\`. Label, disabled, pending and confirmation come from the Action, not from
  hand-written \`disabled\`/\`onClick\` state.
- In React: \`useServiceState('<name>.<file>', (state) => ...)\`, \`useSetting('<name>.<key>')\`, \`useEvent('<name>.changed', fn)\`.
  React only under \`ui/\`. Use \`@bitakit/ui/components\` and the app theme; do not restyle locally or
  import package CSS from JavaScript (discovery writes \`src/bitakit.gen.css\`).
- Do not rebuild BitaKit: no own registries, event buses, settings stores or button state.
${shell ? "- Shell: place an Action with `slots: ['shell.navigation']` or `['shell.toolbar']`; header content in `ui/slots/shell.header.end.tsx`.\n" : ''}- App-owned routes stay native framework routes in \`${routes}\`; layouts live in \`src/layouts/<family>.tsx\` (pages pick one with \`export const layout\`).
- Each \`@bitakit/*\` package explains itself in \`node_modules/@bitakit/<name>/AGENTS.md\`; read it first.
- Generators: \`npx bitakit add --list --json\`. Preview with \`--dry-run\`.
- Create files with \`npx bitakit add plugin <name>\` and \`npx bitakit add <kind> <name>/<file>\` (\`--server\` for
  \`server/\`; \`events\` and \`settings\` take only \`<name>\`); list IDs with \`npx bitakit info --json\` and slots with \`npx bitakit slots\`; check with \`npx bitakit doctor\` and \`npm run typecheck\`.
- For feature work, use the project-local \`bitakit-app-development\` skill (\`$bitakit-app-development\` in Codex,
  \`/bitakit-app-development\` in Claude Code, otherwise read \`.agents/skills/bitakit-app-development/SKILL.md\`):
  recipes for each task above and checks in the browser.
- Advanced, only when needed: interceptors, configs, providers, dialogs, \`setup.ts\`, \`plugin.config.ts\`.
- Never edit generated files: \`src/bitakit.gen.*\`.

${agentRulesEnd}
`;
}
