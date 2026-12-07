// The item types: how an item gets into an app. Every kind has one install way (`kindSchema`), and
// people see it as the item's type. No zod here: `filters.ts` and the components read these too.

/**
 * A kind's install way: `in-app` for a file the app installs itself, `build` for code added to an
 * app, `create` for a whole app to start from.
 */
export const installWayIds = ['in-app', 'build', 'create'] as const;
export type InstallWay = (typeof installWayIds)[number];

/**
 * What people see for each install way: the item's type and what it means. A Package needs
 * installation (code added to the app and built); an Instant item installs while the app runs; a
 * Starter is a complete app, created on a developer's computer with one command.
 */
export const installWays: Readonly<Record<InstallWay, { label: string; description: string }>> =
  Object.freeze({
    build: {
      label: 'Package',
      description: "Needs installation: add it to the app's code and build the app.",
    },
    'in-app': {
      label: 'Instant',
      description: 'Installs while the app runs, without a build.',
    },
    create: {
      label: 'Starter',
      description: 'A complete app: create it with one command and continue in your own code.',
    },
  });

/**
 * The command that creates an app from a starter, in a folder named after the item. It names the
 * version only when it is not the newest one; without it `create-app` takes the newest.
 */
export const starterCommand = (item: { id: string; version: string; latest: string }) =>
  `npm create @bitakit/app@latest ${item.id.split('/')[1]} -- --starter ${item.id}${
    item.version === item.latest ? '' : `@${item.version}`
  }`;
