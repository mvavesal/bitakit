import { z } from 'zod';

/** A value is JSON of at most `bytes`; one call loads at most `batch` settings. */
export const settingLimits = { bytes: 16_384, batch: 100 } as const;
/** The two scopes kept on the server; `device` values stay in the browser. */
export type ServerSettingScope = 'user' | 'organization';
/** What the browser gets back; `value` undefined = nothing stored, the declared default applies. */
export type StoredSettingView = { value: unknown; writable: boolean };

/** A setting key is `<plugin>.<name>`, as `defineSettings` builds it. */
export const settingKey = z
  .string()
  .max(120)
  .regex(/^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/, 'A setting key is `<plugin>.<name>`.');
export const loadInput = z.strictObject({
  keys: z.array(settingKey).min(1).max(settingLimits.batch),
});
export const saveInput = z.strictObject({ key: settingKey, value: z.unknown() });
export const resetInput = z.strictObject({ key: settingKey });

/** The permission an organization's settings need to be changed. */
export const manageOrganization = { organizationSettings: ['manage'] } as const;
