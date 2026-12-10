import { defineDatabase } from '@bitakit/data/server';
import { sqlite } from '@bitakit/data/sqlite';
import { schema } from '@/bitakit.gen.data';

/**
 * This app's database: every plugin's own tables, joined by `bitakit generate` from the
 * `server/models/*.zmodel` files in the build. `npm run migrate` creates the tables.
 */
export default defineDatabase(schema, sqlite());
