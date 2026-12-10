import { defineContract, type RequestContext } from '@bitakit/core';
import type { ClientContract } from '@zenstackhq/orm';
import type { SchemaDef } from '@zenstackhq/schema';

/**
 * Filled in by the generated `src/bitakit.gen.data/index.ts` with the app's joined schema, so
 * `Database` knows every model of every plugin in the build.
 */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DataRegister {}

/** The joined schema of this app (or package): every model file in the build. */
export type DataSchema = DataRegister extends { schema: infer Schema extends SchemaDef }
  ? Schema
  : SchemaDef;

/** The database client: one typed model per model in the build (`db.note.findMany(...)`). */
export type Database = ClientContract<DataSchema>;

/**
 * The app's database, as a plugin gets it (`getService(services, database)`).
 *
 * - `as(ctx)` is the database for one request: of a table with `@@owner` it holds only the rows
 *   of the request's owner (its active organization, unless the app says otherwise), of a table
 *   with `@@person` only the rows of its signed-in person. A new row gets them by itself; a row of
 *   somebody else is not found and cannot be changed. A table without a line is shared by the
 *   whole app. Raw SQL is refused here.
 * - `trusted` holds every row of every table. Only server code that acts on its own uses it (a
 *   job, a report over all owners), and it names the owner itself.
 * - `removeOwner` / `removePerson` remove every row of one owner or person, in every table that
 *   has the line, in one transaction; they answer how many rows went per model.
 */
export type DataAccess = {
  as(ctx: RequestContext): Database;
  readonly trusted: Database;
  removeOwner(ownerId: string): Promise<Record<string, number>>;
  removePerson(userId: string): Promise<Record<string, number>>;
};

/**
 * The app's database. The app provides it with one server service
 * (`src/server/services/database.ts`: `export default defineDatabase(schema, sqlite())`); a plugin
 * reads its own tables through it: `getService(services, database).as(ctx)`.
 */
export const database = defineContract('data.database').of<DataAccess>();
