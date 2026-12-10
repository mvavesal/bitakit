/** A module of the build that may bring model files: the app, a plugin folder or a plugin package. */
export interface ModelModule {
  /** The plugin ID, or the app's ID. */
  id: string;
  /** The folder that holds `server/models/`. */
  directory: string;
  /** The package name, for a plugin package. */
  package?: string;
}
/** One model file and the module it belongs to. */
export interface ModelSource {
  owner: string;
  package?: string;
  file: string;
  /** The module's `server/models` folder, which the file's imports stay inside. */
  folder?: string;
}
/** The field (and its column) that holds the id of a row's owner or person. */
export interface RowField {
  field: string;
  column: string;
}
/**
 * The tables as the database holds them, by table name; a relation field has no column. `owner` is
 * the module that brings the table. `rowOwner` / `rowPerson` are there when the model says whose
 * rows it holds (`@@owner(<field>)`, `@@person(<field>)`); without both the table is shared by the
 * whole app.
 */
export type Tables = Record<
  string,
  {
    model: string;
    owner: string;
    columns: Record<string, string>;
    rowOwner?: RowField;
    rowPerson?: RowField;
    /** The model has the `@@server` line: no request reaches the table. */
    server?: true;
  }
>;
/** A model file as read: its text and what `ruledModels` needs to write its rules. */
export type ModelFile = ModelSource & { text: string; imports: string[] };
/** A model file with its access rules written in, ready for the database tool. */
export type RuledModel = ModelSource & { text: string };
/** How an app's auth type names a request's owner and person, as ZModel expressions. */
export interface RequestRule {
  owner?: string;
  person?: string;
}

export const generatedFolder: string;
export const providers: readonly ['sqlite', 'postgresql', 'mysql'];
/** The model files of the modules: `<module>/server/models/**.zmodel`. */
export function collectModels(modules: readonly ModelModule[]): Promise<ModelSource[]>;
/**
 * Reads and checks the model files (names unique in the app, no `datasource` or `plugin`, imports
 * and relations only inside the own module, no access rule besides `@@owner` and `@@person`).
 * Throws an error that names the file.
 */
export function readModels(
  sources: readonly ModelSource[],
  shown?: (file: string) => string,
): Promise<{ tables: Tables; files: ModelFile[] }>;
/** The name of the auth type in BitaKit's own joined schema; no model file may declare it. */
export const requestType: string;
/** The `@@meta` names under which a ruled model keeps its owner and person field. */
export const rowNotes: { readonly owner: string; readonly person: string };
/** How the joined schema notes a table that no request reaches (`@@meta(<note>, 'true')`). */
export const serverNote: string;
/**
 * The model files with the access rules their `@@owner` / `@@person` lines stand for. `rule` says
 * how the app's auth type names the two ids for a table; by default `auth().ownerId` and
 * `auth().userId`, the fields of BitaKit's own auth type.
 */
export function ruledModels(
  files: readonly ModelFile[],
  rule?: (table: string) => RequestRule,
): RuledModel[];
/**
 * Writes the ruled model files to `<folder>/models/<module>/…` (the folder is written anew) and
 * answers them as sources for `modelImports`; `from` is the model file each came from.
 */
export function writeModels(
  folder: string,
  ruled: readonly RuledModel[],
): Promise<(ModelSource & { from: string })[]>;
/** One `import "…"` line per model file, as seen from `folder`. */
export function modelImports(sources: readonly ModelSource[], folder: string): string[];
/** What would be lost between two table records; empty when the tables only grew. */
export function removals(previous?: Tables, next?: Tables): string[];
/** The database an app's `DATABASE_PROVIDER` and `DATABASE_URL` name; SQLite at `.data/app.db` otherwise. */
export function databaseTarget(
  root: string,
  env?: NodeJS.ProcessEnv,
): Promise<{ provider: 'sqlite' | 'postgresql' | 'mysql'; url: string }>;
/** The generation step: joins the models of `modules` into `<directory>/bitakit.gen.data`. */
export function generateData(context: {
  root: string;
  directory: string;
  modules: readonly ModelModule[];
}): Promise<{ sources: ModelSource[]; tables: Tables }>;
