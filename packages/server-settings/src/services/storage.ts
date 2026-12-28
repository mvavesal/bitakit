import {
  createLocalSettingsStorage,
  defineService,
  settingsStorage,
  type SettingsContext,
  type StoredSetting,
} from '@bitakit/core';

/**
 * `settings.storage` in the browser: a person's own (`user`) and the organization's
 * (`organization`) values live in the app's database, through this plugin's operations, so the
 * server can read them too and they follow the person to every browser. `device` values and
 * anything before sign-in stay in this browser. A value this browser already had is taken over
 * once when the server has none, so nobody's choices reset. `settings.ts` files stay unchanged.
 *
 * `startingValues` in this plugin's config (`configOverrides['server-settings']` in
 * `bitakit.config.ts`) is what a setting starts with in this app where its package's own default
 * does not fit, by setting key: it applies while nothing is stored, and a person's own choice
 * always wins.
 */
export default defineService(
  ({ remote, config }) => {
    const base = createLocalSettingsStorage();
    const started = (key: string, stored: StoredSetting): StoredSetting => {
      if (stored.value !== undefined) return stored;
      const value = config.plugin.get<unknown>(['startingValues', key], undefined);
      return value === undefined ? stored : { ...stored, value };
    };
    /** This browser's storage, read through the app's starting values. */
    const local = {
      load: async (key: string, context: SettingsContext) =>
        started(key, await base.load(key, context)),
      save: (key: string, value: unknown, context: SettingsContext) =>
        base.save(key, value, context),
      reset: async (key: string, context: SettingsContext): Promise<StoredSetting> =>
        started(
          key,
          base.reset ? await base.reset(key, context) : { value: undefined, writable: true },
        ),
    };
    const operations = () => remote['server-settings'];
    // `remote` holds only the operations the app publishes. Without them every value stays in
    // this browser, as if the plugin were not installed, and the developer is told once why.
    const served = Object.hasOwn(remote, 'server-settings');
    if (!served)
      console.warn(
        '[server-settings] Settings stay in this browser: add "server-settings.*" to server.publish in bitakit.config.ts to keep them in the database.',
      );
    const kept = (context: SettingsContext) =>
      served &&
      (context.scope === 'user'
        ? !!context.userId
        : context.scope === 'organization' && !!context.organizationId);
    const nothing: StoredSetting = { value: undefined, writable: false };
    const loadKept = async (scope: SettingsContext['scope'], keys: string[]) =>
      scope === 'user' ? operations().load({ keys }) : operations().organization.load({ keys });
    /** Takes over this browser's earlier value of a person's setting the server does not have yet. */
    const adopt = async (key: string, context: SettingsContext, stored: StoredSetting) => {
      if (stored.value !== undefined || context.scope !== 'user') return stored;
      const before = await base.load(key, context);
      if (before.value === undefined) return stored;
      void operations()
        .save({ key, value: before.value })
        .catch(() => undefined);
      return { value: before.value, writable: stored.writable };
    };
    return {
      async load(key: string, context: SettingsContext): Promise<StoredSetting> {
        if (!kept(context)) return local.load(key, context);
        try {
          const result = await loadKept(context.scope, [key]);
          return started(key, await adopt(key, context, result[key] ?? nothing));
        } catch {
          return local.load(key, context);
        }
      },
      async loadMany(requests: readonly { key: string; context: SettingsContext }[]) {
        const answers: Record<string, StoredSetting> = {};
        // The person's and the organization's values are two requests, sent together: one after
        // the other, every app start waited one round trip longer for its settings.
        await Promise.all(
          (['user', 'organization'] as const).map(async (scope) => {
            const wanted = requests.filter(
              (request) => request.context.scope === scope && kept(request.context),
            );
            if (!wanted.length) return;
            try {
              const result = await loadKept(
                scope,
                wanted.map((request) => request.key),
              );
              for (const request of wanted)
                answers[request.key] = started(
                  request.key,
                  await adopt(request.key, request.context, result[request.key] ?? nothing),
                );
            } catch {
              // The server refused or failed once (a signed-in person without an organization
              // yet, say): these keys come from this browser now. Left out, each would be asked
              // again one by one – one more refused request per setting.
              for (const request of wanted)
                answers[request.key] = await local.load(request.key, request.context);
            }
          }),
        );
        return answers;
      },
      async save(key: string, value: unknown, context: SettingsContext): Promise<void> {
        if (!kept(context)) return local.save(key, value, context);
        if (context.scope === 'user') await operations().save({ key, value });
        else await operations().organization.save({ key, value });
      },
      async reset(key: string, context: SettingsContext): Promise<StoredSetting> {
        if (!kept(context)) return local.reset(key, context);
        return started(
          key,
          context.scope === 'user'
            ? await operations().reset({ key })
            : await operations().organization.reset({ key }),
        );
      },
    };
  },
  { provides: settingsStorage },
);
