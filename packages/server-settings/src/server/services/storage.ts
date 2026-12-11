import {
  settingsOwner,
  settingsStorage,
  type SettingsContext,
  type SettingsStorage,
} from '@bitakit/core';
import { defineService } from '@bitakit/core/server';

/**
 * `settings.storage` on the server: `await settings.<plugin>.<name>.load()` in an operation reads
 * the person's or the organization's stored value from the database. The server never writes a
 * setting this way; values change through this plugin's operations.
 */
export default defineService(
  ({ services }): SettingsStorage => {
    const owner = (context: SettingsContext) =>
      context.scope === 'user'
        ? context.userId
        : context.scope === 'organization'
          ? context.organizationId
          : undefined;
    return {
      async load(key: string, context: SettingsContext) {
        const ownerId = owner(context);
        if (!ownerId || context.scope === 'device' || !settingsOwner(context))
          return { value: undefined, writable: false };
        // The holder comes from the verified request (`settingsOwner`), so the trusted read is right.
        const stored = await services['server-settings'].store.values(
          context.scope,
          [ownerId],
          [key],
        );
        return { value: stored.get(ownerId)?.[key], writable: false };
      },
      save() {
        throw new Error(
          'Settings are changed through the server-settings operations, not written by server code.',
        );
      },
    };
  },
  { provides: settingsStorage },
);
