import { z } from 'zod';

/** A permission resource or operation name, as `definePermissions` takes it. */
const permissionName = z
  .string()
  .regex(/^[a-z][a-zA-Z0-9-]*$/, 'Start with a lowercase letter; use letters, digits and "-".');

/** `{ resource: ['operation'] }`, as `definePermissions` and an operation's `access` write it. */
export const permissionRecordSchema = z.record(
  permissionName,
  z.array(permissionName).min(1, 'List at least one operation.'),
);
export type PermissionRecord = z.output<typeof permissionRecordSchema>;

/**
 * What a package's code does with permissions, as its build records it: `adds`, the resources and
 * operations it declares (an app grants them to roles in `roles.ts`); `checks`, those its server
 * operations ask of the caller, its own and other plugins'. Never written by hand: the marketplace
 * reads it from the package (`packagePermissions`).
 */
export const listingPermissionsSchema = z.strictObject({
  adds: permissionRecordSchema.default({}),
  checks: permissionRecordSchema.default({}),
});
export type ListingPermissions = z.output<typeof listingPermissionsSchema>;

/**
 * The record `bitakit build` writes as `dist/plugin.permissions.json` (version 1): `declares` from
 * its `permissions.ts`, each server operation's literal `access`, and the files it could not read.
 */
export const permissionManifestSchema = z.object({
  version: z.literal(1),
  pluginId: z.string().min(1),
  declares: permissionRecordSchema,
  operations: z.array(
    z.object({
      id: z.string().min(1),
      access: z.union([
        z.enum(['public', 'user', 'organization']),
        z.object({ permission: permissionRecordSchema }),
      ]),
    }),
  ),
  unresolved: z.array(z.string()),
});
export type PermissionManifest = z.output<typeof permissionManifestSchema>;

/** A record with its resources and operations sorted and each once, so two compare as text. */
function sorted(record: PermissionRecord): PermissionRecord {
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((resource) => [resource, [...new Set(record[resource])].sort()]),
  );
}

/**
 * A listing's `permissions` from a package's `dist/plugin.permissions.json`: what it declares, and
 * the union of what its operations check. An error when the file is not such a record or names
 * files whose permissions or access the build could not read (they would be missing).
 */
export function packagePermissions(
  manifest: unknown,
): { permissions: ListingPermissions } | { error: string } {
  const parsed = permissionManifestSchema.safeParse(manifest);
  if (!parsed.success) return { error: 'dist/plugin.permissions.json is not a permission record.' };
  const { declares, operations, unresolved } = parsed.data;
  if (unresolved.length)
    return {
      error: `The build could not read the permissions of ${unresolved.join(', ')}; write them as literals and publish again.`,
    };
  const checks: Record<string, string[]> = {};
  for (const { access } of operations)
    if (typeof access === 'object')
      for (const [resource, list] of Object.entries(access.permission))
        checks[resource] = [...(checks[resource] ?? []), ...list];
  return { permissions: { adds: sorted(declares), checks: sorted(checks) } };
}

/** Whether two listings' permissions say the same, whatever their order. */
export const samePermissions = (a: ListingPermissions, b: ListingPermissions) =>
  JSON.stringify([sorted(a.adds), sorted(a.checks)]) ===
  JSON.stringify([sorted(b.adds), sorted(b.checks)]);
