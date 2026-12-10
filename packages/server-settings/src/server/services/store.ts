import { getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError } from '@bitakit/core/server';
import { database, type Database } from '@bitakit/data';
import { ORMError } from '@zenstackhq/orm';
import { settingLimits, type ServerSettingScope } from '../rules.js';

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};
const uniqueCodes: unknown[] = [
  'SQLITE_CONSTRAINT_UNIQUE',
  'SQLITE_CONSTRAINT_PRIMARYKEY',
  '23505',
  'ER_DUP_ENTRY',
  1062,
];
const isUniqueError = (error: unknown) =>
  error instanceof ORMError && uniqueCodes.includes(error.dbErrorCode);

type Row = { id: string; key: string; value: string };
/**
 * What the store asks of either table. Whose rows a request reaches is not in here: the database
 * keeps them apart (`@@person`, `@@owner` in the model file) and gives a new row its holder.
 */
type SettingRows = {
  findMany(args: { where: { key: { in: string[] } } }): Promise<Row[]>;
  findFirst(args: { where: { key: string } }): Promise<Row | null>;
  create(args: { data: { key: string; value: string; updatedBy?: string } }): Promise<unknown>;
  update(args: {
    where: { id: string };
    data: { value: string; updatedBy?: string };
  }): Promise<unknown>;
  deleteMany(args: { where: { key: string } }): Promise<{ count: number }>;
};
const rows = (
  db: Pick<Database, 'userSetting' | 'organizationSetting'>,
  scope: ServerSettingScope,
) => (scope === 'user' ? db.userSetting : db.organizationSetting) as unknown as SettingRows;

/**
 * The stored setting values of people and organizations.
 *
 * `load`, `save` and `reset` work for one request (`ctx`): its signed-in person for scope "user",
 * its organization for scope "organization". The database shows the request only those rows, so
 * no method takes an owner. `save` and `reset` answer whether anything changed, so an app that
 * records changes (a service interceptor on this service) skips the calls that changed nothing.
 *
 * `values` is for trusted server code that needs the choices of several people or organizations
 * at once, for example who wants an email: it names the holders itself.
 */
export default defineService(({ services }) => {
  const data = () => getService(services, database);
  return {
    /** The request's stored values of `keys`; a key without a stored value is absent. */
    async load(ctx: RequestContext, scope: ServerSettingScope, keys: readonly string[]) {
      const found = await rows(data().as(ctx), scope).findMany({
        where: { key: { in: [...keys] } },
      });
      const stored: Record<string, unknown> = {};
      for (const row of found) {
        const value = parse(row.value);
        if (value !== undefined) stored[row.key] = value;
      }
      return stored;
    },

    /** Stores `value` for the request; true when the stored value is new or different. */
    async save(
      ctx: RequestContext,
      scope: ServerSettingScope,
      key: string,
      value: unknown,
    ): Promise<boolean> {
      if (value === undefined)
        throw new OperationError(
          'BAD_REQUEST',
          'A value is required; reset a setting to remove it.',
        );
      const text = JSON.stringify(value);
      if (Buffer.byteLength(text) > settingLimits.bytes)
        throw new OperationError(
          'PAYLOAD_TOO_LARGE',
          `A setting holds at most ${settingLimits.bytes} bytes.`,
        );
      // Who changed an organization's value last; a person's own value is always their own change.
      const updatedBy = scope === 'organization' ? ctx.user?.id : undefined;
      const write = (): Promise<boolean> =>
        data()
          .as(ctx)
          .$transaction(async (tx) => {
            const table = rows(tx, scope);
            // Compared here, not in the database: a collation may call two different texts equal.
            const row = await table.findFirst({ where: { key } });
            if (!row) {
              await table.create({ data: { key, value: text, updatedBy } });
              return true;
            }
            if (row.value === text) return false;
            await table.update({ where: { id: row.id }, data: { value: text, updatedBy } });
            return true;
          });
      // A competing first save can win the unique key. Retry outside the failed transaction.
      try {
        return await write();
      } catch (error) {
        if (!isUniqueError(error)) throw error;
        return await write();
      }
    },

    /**
     * Removes the request's stored value, so the declared default applies again; true when there
     * was one. The store keeps no trace of a removal: an app that records changes reads who asked
     * from `ctx`.
     */
    async reset(ctx: RequestContext, scope: ServerSettingScope, key: string): Promise<boolean> {
      const removed = await rows(data().as(ctx), scope).deleteMany({ where: { key } });
      return removed.count > 0;
    },

    /**
     * Trusted: the stored values of `keys` for each holder (user ids for scope "user", organization
     * ids for "organization"); absent = default. Never call it with ids taken from input.
     */
    async values(scope: ServerSettingScope, ownerIds: readonly string[], keys: readonly string[]) {
      const result = new Map<string, Record<string, unknown>>();
      if (!ownerIds.length || !keys.length) return result;
      const ids = [...new Set(ownerIds)];
      const key = { in: [...keys] };
      const all = data().trusted;
      const found =
        scope === 'user'
          ? (await all.userSetting.findMany({ where: { userId: { in: ids }, key } })).map(
              (row) => ({ holder: row.userId, key: row.key, value: row.value }),
            )
          : (await all.organizationSetting.findMany({ where: { ownerId: { in: ids }, key } })).map(
              (row) => ({ holder: row.ownerId, key: row.key, value: row.value }),
            );
      for (const row of found) {
        const value = parse(row.value);
        if (value === undefined) continue;
        result.set(row.holder, { ...(result.get(row.holder) ?? {}), [row.key]: value });
      }
      return result;
    },
  };
});
