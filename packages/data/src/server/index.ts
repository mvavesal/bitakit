import type { RequestContext } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { ZenStackClient, type ClientOptions } from '@zenstackhq/orm';
import { PolicyPlugin } from '@zenstackhq/plugin-policy';
import type { SchemaDef } from '@zenstackhq/schema';
import { database, type DataAccess, type Database } from '../index.js';

export {
  database,
  type DataAccess,
  type Database,
  type DataRegister,
  type DataSchema,
} from '../index.js';

/** A model that holds the rows of an owner, of a person, or of both; `owner` / `person` are fields. */
export type RowTable = { model: string; owner?: string; person?: string };

const notes = { owner: 'bitakit.owner', person: 'bitakit.person' } as const;

/**
 * The models of a joined schema that say whose rows they hold (`@@owner`, `@@person` in the model
 * file), ordered so that a model which points at another comes before it.
 */
export function rowTables(schema: SchemaDef): RowTable[] {
  const tables: (RowTable & { before: string[] })[] = [];
  for (const model of Object.values(schema.models)) {
    const found: Partial<Record<keyof typeof notes, string>> = {};
    for (const attribute of model.attributes ?? []) {
      if (attribute.name !== '@@meta') continue;
      const [name, value] = (attribute.args ?? []).map((arg) =>
        arg.value.kind === 'literal' ? arg.value.value : undefined,
      );
      for (const kind of ['owner', 'person'] as const)
        if (name === notes[kind] && typeof value === 'string') found[kind] = value;
    }
    if (!found.owner && !found.person) continue;
    // The models this one holds a foreign key to: their rows can only go after this one's.
    const before = Object.values(model.fields).flatMap((field) =>
      field.relation?.fields?.length && field.type !== model.name ? [field.type] : [],
    );
    tables.push({ model: model.name, ...found, before });
  }
  const ordered: RowTable[] = [];
  const placed = new Set<string>();
  const place = (table: (typeof tables)[number], path: string[] = []) => {
    if (placed.has(table.model) || path.includes(table.model)) return;
    // Everything that points at this model goes first.
    for (const other of tables)
      if (other.before.includes(table.model)) place(other, [...path, table.model]);
    placed.add(table.model);
    const { before: _, ...row } = table;
    ordered.push(row);
  };
  for (const table of tables) place(table);
  return ordered;
}

/**
 * The `database` service of an app that builds its own clients: `trusted` holds every row, and
 * `as(ctx)` answers a client bound to the request (the app's own policy client and auth object).
 * `removeOwner` and `removePerson` are added from the schema's `@@owner` / `@@person` notes.
 */
export function dataAccess(
  schema: SchemaDef,
  clients: { trusted: Database; as(ctx: RequestContext): Database },
): DataAccess {
  const tables = rowTables(schema);
  const remove = (kind: 'owner' | 'person') => async (id: string) => {
    if (typeof id !== 'string' || !id)
      throw new Error(
        `Removing the rows of ${kind === 'owner' ? 'an owner' : 'a person'} needs their id.`,
      );
    return clients.trusted.$transaction(async (tx) => {
      const removed: Record<string, number> = {};
      for (const table of tables) {
        const field = table[kind];
        if (!field) continue;
        const rows = (tx as unknown as Record<string, RowRemoval>)[
          table.model.charAt(0).toLowerCase() + table.model.slice(1)
        ]!;
        removed[table.model] = (await rows.deleteMany({ where: { [field]: id } })).count;
      }
      return removed;
    });
  };
  return {
    as: (ctx) => clients.as(ctx),
    trusted: clients.trusted,
    removeOwner: remove('owner'),
    removePerson: remove('person'),
  };
}
type RowRemoval = {
  deleteMany(args: { where: Record<string, string> }): Promise<{ count: number }>;
};

/** The client's own settings, and how this app finds the owner a request acts for. */
export type DatabaseOptions<Schema extends SchemaDef> = Omit<ClientOptions<Schema>, 'dialect'> & {
  /**
   * The owner a request acts for: whose `@@owner` rows it sees and gives its new rows to. By
   * default the request's active organization. An app with another grouping answers its id here.
   */
  owner?: (ctx: RequestContext) => string | undefined;
};

/**
 * The app's database service: put it in `src/server/services/database.ts`.
 *
 * ```ts
 * import { defineDatabase } from '@bitakit/data/server';
 * import { sqlite } from '@bitakit/data/sqlite';
 * import { schema } from '@/bitakit.gen.data';
 *
 * export default defineDatabase(schema, sqlite());
 * ```
 *
 * `schema` is the joined schema `bitakit generate` writes from every `server/models/*.zmodel` in
 * the build. `dialect` is the connection: `sqlite()` or `postgres()` of this package, or any
 * dialect the app builds itself (an own pool, a serverless driver). `options` are the client's
 * other settings (client plugins, computed fields) and `owner`. The connection opens on the first
 * query and closes when the server stops.
 */
export function defineDatabase<Schema extends SchemaDef>(
  schema: Schema,
  dialect: ClientOptions<Schema>['dialect'],
  options: DatabaseOptions<Schema> = {} as DatabaseOptions<Schema>,
) {
  const { owner = (ctx: RequestContext) => ctx.organization?.id, ...settings } = options;
  return defineService(
    (context) => {
      const client = new ZenStackClient(schema, {
        ...settings,
        dialect,
      } as unknown as ClientOptions<Schema>);
      context.onStop(() => client.$disconnect());
      // The rules the model files' @@owner and @@person lines became; raw SQL is refused there.
      const guarded = client.$use(new PolicyPlugin()) as unknown as {
        $setAuth(request: { userId?: string; ownerId?: string }): Database;
      };
      return dataAccess(schema, {
        trusted: client as unknown as Database,
        as: (ctx) => guarded.$setAuth({ userId: ctx.user?.id, ownerId: owner(ctx) }),
      });
    },
    { provides: database },
  );
}
