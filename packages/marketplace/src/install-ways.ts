// The item types: how an item gets into an app. Every kind has one install way (`kindSchema`), and
// people see it as the item's type. No zod here: `filters.ts` and the components read these too.

/** A kind's install way: `in-app` for a file the app installs itself, `build` for code. */
export const installWayIds = ['in-app', 'build'] as const;
export type InstallWay = (typeof installWayIds)[number];

/**
 * What people see for each install way: the item's type and what it means. A Package needs
 * installation (code added to the app and built); an Instant item installs while the app runs.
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
  });
