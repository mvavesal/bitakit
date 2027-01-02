// How an item gets into an app, as data: the commands and steps the item page's Install dialog
// shows, for tools without a page (a marketplace's API, an MCP server, a CLI). No React here.
import { installWays, starterCommand, type InstallWay } from './install-ways.js';
import { chooseCommand, isPluginPart } from './listing-contains.js';
import type { ListingPermissions } from './listing-permissions.js';

/** What the install steps read of an item version (`ItemDetail` has it all). */
export type InstallStepsItem = {
  readonly id: string;
  readonly version: string;
  readonly latest: string;
  readonly title: string;
  readonly product: { readonly id: string; readonly name: string };
  readonly kind: { readonly installWay: InstallWay };
  readonly artifact: { readonly type: string; readonly name?: string; readonly version?: string };
  readonly contains: readonly { readonly id: string; readonly count: number }[];
  readonly permissions?: ListingPermissions;
  readonly needs: {
    readonly plugins: readonly { readonly id: string; readonly name?: string }[];
    readonly setup: readonly string[];
  };
};

/** How one item version gets into an app; `commands` run in this order. */
export type InstallSteps = {
  readonly id: string;
  readonly version: string;
  readonly title: string;
  /** The item's type: `build` (a package), `in-app` (an Instant item) or `create` (a starter). */
  readonly type: { readonly id: InstallWay; readonly label: string; readonly description: string };
  readonly commands: readonly string[];
  /** Every step in words, the commands included. */
  readonly steps: readonly string[];
  /** The permissions a package adds (`resource: operation, …`), which `roles.ts` grants. */
  readonly permissions: readonly string[];
  readonly needs: InstallStepsItem['needs'];
};

/**
 * The command that copies the agent skills of an app's installed packages into its
 * `.agents/skills/` and `.claude/skills/` folders, keeping a copy someone edited.
 */
export const copySkillsCommand = 'npx bitakit init --update-agent-files';

/**
 * The command that writes what a package needs from an app into it (`bitakit setup`, from
 * `@bitakit/cli`): its published operations, the owner's and admin's permissions and its files.
 * It runs the newest CLI: the app's own may be older than `setup`, and stays as it is.
 * Undefined when the item is no package, or a look, a theme or agent skills that add no permission.
 */
export function setupCommand(
  item: Pick<InstallStepsItem, 'artifact' | 'contains' | 'permissions'>,
): string | undefined {
  if (item.artifact.type !== 'npm' || !item.artifact.name) return undefined;
  return item.contains.length && !addedPermissions(item).length
    ? undefined
    : `npx @bitakit/cli@latest setup ${item.artifact.name}`;
}

/** The npm command that adds a package at one version. */
export const npmInstallCommand = ({ name, version }: { name: string; version: string }) =>
  `npm install ${name}@${version}`;

/** The permissions a package adds, as `resource: operation, …` texts. */
export const addedPermissions = (item: Pick<InstallStepsItem, 'permissions'>) =>
  Object.entries(item.permissions?.adds ?? {}).map(
    ([resource, operations]) => `${resource}: ${operations.join(', ')}`,
  );

/** The app an Instant item installs in, for a sentence: "your BitaKit app" or "your <name> app". */
export const productApp = (item: Pick<InstallStepsItem, 'product'>) =>
  item.product.id === '*' ? 'your BitaKit app' : `your ${item.product.name} app`;

/**
 * The install steps of one item version. A package is added with npm and set up with
 * `setupCommand`; then come the steps only a person can do (`needs.setup`, who may use what it
 * adds). One that fills replaceable parts (a frame, a sign-in frame, screens) is chosen with
 * `chooseCommand`, and the app is built; the plugins it needs come first. A starter is created
 * with `starterCommand`. Anything else installs from the Marketplace page of the product's app.
 */
export function installSteps(item: InstallStepsItem): InstallSteps {
  const way = item.kind.installWay;
  const permissions = addedPermissions(item);
  const base = {
    id: item.id,
    version: item.version,
    title: item.title,
    type: { id: way, ...installWays[way] },
    permissions,
    needs: item.needs,
  };
  if (way === 'create') {
    const create = starterCommand(item);
    return {
      ...base,
      commands: [create],
      steps: [
        `Create your app in a terminal: ${create}`,
        'Answer its questions: they fill in the settings the app needs.',
        'Start the app with the command it prints.',
      ],
    };
  }
  const { artifact } = item;
  if (artifact.type === 'npm' && artifact.name && artifact.version) {
    const add = npmInstallCommand({ name: artifact.name, version: artifact.version });
    const setUp = setupCommand(item);
    const choose = chooseCommand(item);
    // Several candidates for one part; several themes are no variants to choose.
    const variants =
      choose !== undefined &&
      item.contains.some((entry) => isPluginPart(entry.id) && entry.count > 1);
    const themes = item.contains.find((entry) => entry.id === 'themes')?.count ?? 0;
    const skills = item.contains.find((entry) => entry.id === 'skills')?.count ?? 0;
    // Agent skills reach an app's agent folders only through this command, never by installing.
    const copySkills = skills ? [copySkillsCommand] : [];
    const plugins = item.needs.plugins.map((plugin) =>
      plugin.name ? `${plugin.name} (${plugin.id})` : plugin.id,
    );
    return {
      ...base,
      commands: [add, ...(setUp ? [setUp] : []), ...(choose ? [choose] : []), ...copySkills],
      steps: [
        ...(plugins.length ? [`It needs these plugins in the app: ${plugins.join(', ')}.`] : []),
        `Add it to your app: ${add}`,
        ...(setUp
          ? [
              `Write what it needs into your app: ${setUp} (it publishes its operations, lets owner and admin use it and adds its files; it changes nothing you have).`,
            ]
          : []),
        ...item.needs.setup.map((step) => `Set it up: ${step}`),
        ...(permissions.length
          ? [`Check in your app's roles.ts who may use it: ${permissions.join('; ')}.`]
          : []),
        ...(choose
          ? [
              `Choose it for your app: ${choose}${
                variants ? ' (where it offers several variants, the command names them)' : ''
              }`,
            ]
          : []),
        ...(skills
          ? [
              `Copy ${skills === 1 ? 'its agent skill' : 'its agent skills'} for coding agents: ${copySkillsCommand} (into .agents/skills and .claude/skills; a copy you edited is kept).`,
            ]
          : []),
        'Build and deploy your app.',
        // A theme is offered, never applied: each person picks it under Settings → Themes.
        ...(themes
          ? [
              `Choose ${themes === 1 ? 'its theme' : 'one of its themes'} under Settings → Themes; it is offered there, not applied by itself.`,
            ]
          : []),
      ],
    };
  }
  return {
    ...base,
    commands: [],
    steps: [
      `Open Marketplace in ${productApp(item)}.`,
      ...item.needs.plugins.map(
        (plugin) => `Check that ${plugin.name ?? plugin.id} is installed first.`,
      ),
      `Open ${item.title} (${item.id}) and check availability for this version and organization. Choose Install only if available.`,
      ...item.needs.setup,
    ],
  };
}
