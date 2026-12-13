import { z } from 'zod';
import { permissionRecordSchema } from './listing-permissions.js';
import { skillNameSchema } from './skills.js';

// What a package offers, as its build records it (`dist/plugin.provides.json`, version 1) next to
// `plugin.slots.json` and `plugin.permissions.json`: pages, Actions, services, settings, configs,
// slots, events, server operations, themes and agent skills. Read statically from the source, never by running it, so
// a tool can show what an item brings without installing it. Lenient on purpose (plain objects):
// a newer build may add fields an older reader ignores.

const id = z.string().min(1);

export const providesSchema = z.object({
  version: z.literal(1),
  pluginId: id,
  /** Its own pages, by their path in an app (`/notes`). */
  pages: z.array(z.object({ path: z.string().min(1) })).default([]),
  /** Whether it has a page under `/settings` (settings or a custom settings page). */
  settingsPage: z.boolean().default(false),
  /**
   * The URL segment of that page when the package sets one (the literal `path` of
   * `defineSettings`' second argument). Absent when unset: the page is then `/settings/<pluginId>`.
   */
  settingsPath: z.string().min(1).optional(),
  actions: z.array(z.object({ id, title: z.string().optional() })).default([]),
  /** Services by the name apps reach them under (`services.<id>`). */
  services: z.array(z.object({ id })).default([]),
  settings: z
    .array(
      z.object({
        key: id,
        /** The default as JSON text, when it is a literal. */
        default: z.string().optional(),
        scope: z.string().optional(),
        control: z.string().optional(),
      }),
    )
    .default([]),
  configs: z.array(z.object({ id })).default([]),
  slots: z
    .object({
      /** Slots it declares for others to fill. */
      defines: z
        .array(z.object({ id, accepts: z.string().optional(), policy: z.string().optional() }))
        .default([]),
      /** Slots its components go into; a layout fills `layout.<family>` with its variant as key. */
      fills: z.array(z.object({ slot: id, key: z.string().optional() })).default([]),
    })
    .default({ defines: [], fills: [] }),
  events: z.array(z.object({ id })).default([]),
  /** Server operations with the access each asks of the caller and whether apps can publish it. */
  operations: z
    .array(
      z.object({
        id,
        access: z
          .union([
            z.enum(['public', 'user', 'organization']),
            z.object({ permission: permissionRecordSchema }),
          ])
          .optional(),
        exposed: z.boolean().optional(),
      }),
    )
    .default([]),
  /**
   * The themes it ships (`themes/<id>.json`), which apps with `@bitakit/shell` offer under
   * Settings → Themes; `name` is what people choose.
   */
  themes: z.array(z.object({ id, name: z.string().min(1) })).default([]),
  /**
   * The agent skills it ships (`skills/<name>/SKILL.md`), which `bitakit init
   * --update-agent-files` copies into an app for coding agents: the frontmatter's `name` and
   * `description`.
   */
  skills: z.array(z.object({ name: skillNameSchema, description: z.string().min(1) })).default([]),
  /** Integration kinds supplied or consumed. Count source files, not entries inside records. */
  extensions: z
    .array(
      z.object({
        kind: id,
        runtime: z.enum(['client', 'server', 'both']),
        files: z.int().nonnegative(),
        provider: id,
        generator: z
          .object({ command: z.string().regex(/^[a-z][a-z0-9-]*$/), description: id })
          .optional(),
      }),
    )
    .optional(),
  /** Source files whose content the build could not read statically; the record lacks them. */
  unresolved: z.array(z.string()).default([]),
});
export type ProvidesRecord = z.output<typeof providesSchema>;

/** The record of a package, or an error when the file is not one. */
export function packageProvides(
  manifest: unknown,
): { provides: ProvidesRecord } | { error: string } {
  const parsed = providesSchema.safeParse(manifest);
  return parsed.success
    ? { provides: parsed.data }
    : { error: 'dist/plugin.provides.json is not a provides record.' };
}

/** The markers of the generated parts of a page text, as in `AGENTS.md`'s rule blocks. */
export const generatedBlocks = Object.freeze({
  provides: Object.freeze({
    begin: '<!-- BEGIN:bitakit-provides -->',
    end: '<!-- END:bitakit-provides -->',
  }),
  configuration: Object.freeze({
    begin: '<!-- BEGIN:bitakit-configuration -->',
    end: '<!-- END:bitakit-configuration -->',
  }),
});
export type GeneratedBlock = keyof typeof generatedBlocks;

const code = (value: string) => `\`${value.replaceAll('`', "'")}\``;
const cell = (value: string) => value.replaceAll('|', '\\|').replaceAll('\n', ' ');
const table = (head: readonly string[], rows: readonly (readonly string[])[]) =>
  [
    `| ${head.join(' | ')} |`,
    `| ${head.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`),
  ].join('\n');

const accessText = (access: ProvidesRecord['operations'][number]['access']) =>
  access === undefined
    ? ''
    : typeof access === 'string'
      ? access
      : Object.entries(access.permission)
          .map(([resource, operations]) => `${resource}: ${operations.join(', ')}`)
          .join('; ');

/**
 * The "What you get" table of a page text: one row per kind of thing the package offers, only
 * the kinds it has. The settings page is named by its own URL segment (`settingsPath`), else by
 * the plugin ID, as Core serves it. Undefined when the record is empty.
 */
export function whatYouGetTable(record: ProvidesRecord): string | undefined {
  const rows: string[][] = [];
  const row = (label: string, values: readonly string[]) => {
    if (values.length) rows.push([label, values.join(', ')]);
  };
  row('Pages', [
    ...record.pages.map((page) => code(page.path)),
    ...(record.settingsPage ? [code(`/settings/${record.settingsPath ?? record.pluginId}`)] : []),
  ]);
  row(
    'Actions',
    record.actions.map((action) =>
      action.title ? `${code(action.id)} (${action.title})` : code(action.id),
    ),
  );
  row(
    'Settings',
    record.settings.map((setting) => code(setting.key)),
  );
  row(
    'Services',
    record.services.map((service) => code(service.id)),
  );
  row(
    'Slots it offers',
    record.slots.defines.map((slot) => code(slot.id)),
  );
  row('Slots it fills', [...new Set(record.slots.fills.map((entry) => entry.slot))].map(code));
  row(
    'Events',
    record.events.map((event) => code(event.id)),
  );
  row(
    'Themes',
    record.themes.map((theme) => `${theme.name} (${code(theme.id)})`),
  );
  row(
    'Agent skills',
    record.skills.map((skill) => `${code(skill.name)} — ${skill.description}`),
  );
  row(
    'Server operations',
    record.operations.map((operation) => {
      const access = accessText(operation.access);
      return access ? `${code(operation.id)} (${access})` : code(operation.id);
    }),
  );
  return rows.length ? table(['What', 'Details'], rows) : undefined;
}

/** The "Configuration" table: every setting with its default and scope. Undefined without settings. */
export function configurationTable(record: ProvidesRecord): string | undefined {
  if (!record.settings.length) return undefined;
  return table(
    ['Setting', 'Default', 'Scope'],
    record.settings.map((setting) => [
      code(setting.key),
      setting.default === undefined ? '' : code(setting.default),
      setting.scope ?? '',
    ]),
  );
}

/**
 * A page text with its generated blocks filled from the record: the text between a block's
 * markers is replaced, everything else stays as written. A block is filled only when the text
 * holds exactly one BEGIN and one END of it, in that order; a text without the markers, with one
 * of them missing, doubled or out of order is left alone for that block. `changed` says whether
 * anything differs.
 */
export function fillGeneratedBlocks(
  text: string,
  record: ProvidesRecord,
): { text: string; changed: boolean } {
  const tables: Record<GeneratedBlock, string | undefined> = {
    provides: whatYouGetTable(record),
    configuration: configurationTable(record),
  };
  let result = text;
  for (const name of Object.keys(generatedBlocks) as GeneratedBlock[]) {
    const { begin, end } = generatedBlocks[name];
    const from = result.indexOf(begin);
    const to = result.indexOf(end);
    // With a doubled or stray marker nobody can say which part is the generated one: taking the
    // first BEGIN and the next END would remove whatever an author wrote between them.
    if (
      from < 0 ||
      to < from ||
      from !== result.lastIndexOf(begin) ||
      to !== result.lastIndexOf(end)
    )
      continue;
    const content = tables[name];
    // Blank lines around the table, so every Markdown reader sees it as a block of its own.
    result = `${result.slice(0, from + begin.length)}\n${content ? `\n${content}\n\n` : ''}${result.slice(to)}`;
  }
  return { text: result, changed: result !== text };
}
