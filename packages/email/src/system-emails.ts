import { z } from 'zod';
import type { MailBlock, SystemMail } from './layout.js';

// System emails: what an app sends by itself (a sign-in link, an invitation, a reminder). Plain
// data, read at run time by a SOURCE; never compiled in, never code:
//
//   <plugin>/contributions/system-emails/<name>/email.json     what it is: level, title, the values a text may use
//   <plugin>/contributions/system-emails/<name>/<locale>.json  what it says in one language; `en` is required
//
// The id is the path, `<plugin>.<name>` (e.g. `better-auth.reset`). A text holds content only: a
// subject and a few blocks with {{values}}. No colours, no logo, no header or footer: the look
// comes from whoever sends it (`./layout`). Sources are asked in order: the folders are the base;
// a later source (a database behind a settings page, a workspace's own version) returns the same
// shape and wins language by language. Pure and browser-safe, so previews and checks use the same
// functions. Not a scripting engine: values are filled in, a block can be left out while a value
// is missing (`when`) or given (`unless`), nothing else.

/** `organization`: about the organization or a person's account (invitations, sign-in) –
 *  `workspace`: about one smaller place inside it (a workspace, a project), for apps that have one. Neither chooses the look:
 *  the send does. */
export type SystemEmailLevel = 'organization' | 'workspace';
/** What a value is. text: a name or title (one line); link: an absolute http(s) address the server built; code: a one-time
 *  code; hours: a lifetime, written out in the email's language („1 hour“, „15 minutes“, „7 days“); date: a day as
 *  YYYY-MM-DD, written out in the email's language („12 November 2026“, „12. November 2026“). */
/** A system email asked for by name, with the values of this send. */
export type SystemEmailRequest = { id: string; values: SystemEmailValues };
export type SystemEmailValueKind = 'text' | 'link' | 'code' | 'hours' | 'date';
export type SystemEmailValues = Readonly<Record<string, string | number | null | undefined>>;

type Block<T extends string> = {
  type: T;
  text: string;
  /** The name of a value: the block is left out while that value is empty. */
  when?: string;
  /** the name of a value: the block is left out while that value is given (the other side of `when`). */
  unless?: string;
};
/** One part of an email's body. A button's `href` is exactly one link value (`{{link}}`) or a fixed https address.
 *  `list` – one item per line, numbered when `ordered`; `image` – a fixed picture (`text` is
 *  its description for people who cannot see it), `src` a fixed https address or a path on the app's own address
 *  (`/brand/…`), shown `width` pixels wide (default 240). In text, list and note blocks `**words**` are bold – only the
 *  words of the text file: a value filled in never becomes bold. */
export type SystemEmailBlock =
  | Block<'heading'>
  | Block<'text'>
  | Block<'code'>
  | Block<'note'>
  | (Block<'button'> & { href: string })
  | (Block<'list'> & { ordered?: boolean })
  | (Block<'image'> & { src: string; width?: number });
/** What an email says in one language (`<locale>.json`). */
export type SystemEmailText = { subject: string; blocks: readonly SystemEmailBlock[] };

/** What an email is (`email.json`, with the id its path gives it). */
export type SystemEmailDefinition = {
  /** `<plugin>.<name>`, e.g. `end-users.reset`: what the sender names. */
  id: string;
  level: SystemEmailLevel;
  /** All languages share the opening. Omit for the branding layer's standard header. */
  opening?: SystemMail['opening'];
  /** English, for lists of the system emails. */
  title: string;
  description?: string;
  /** Every value a text may use, by name. */
  values: Readonly<Record<string, SystemEmailValueKind>>;
  /** Values every send must give and every language must use. */
  required?: readonly string[];
  /** Values of which a send gives at least one (a link or a code); every language must use all of them. */
  oneOf?: readonly string[];
};
/** An email with the languages a source has for it. */
export type SystemEmail = SystemEmailDefinition & {
  texts: Readonly<Record<string, SystemEmailText>>;
};

/** Whose email it is: a workspace of an organization, an organization, or nobody yet (null: the platform). */
export type SystemEmailScope = { organizationId: string; workspaceId?: string | null } | null;
/** A place system emails come from. Every source returns the same shape, so senders and files never change with it. */
export type SystemEmailSource = {
  /** A short name for messages, e.g. `folder`. */
  id: string;
  /** Every email this source has, with the languages it has them in (lists, the check at the start). */
  list(): Promise<readonly SystemEmail[]>;
  /** One email for a scope, with the languages this source has for it there; null = not from this source. */
  find(id: string, scope: SystemEmailScope): Promise<SystemEmail | null>;
};
/** What several sources say about one email, in the order they are asked: the base (the last one that has it) says what the
 *  email is, and each language comes from the first source that has it. Null when none has it. */
export function mergeSystemEmails(found: readonly (SystemEmail | null)[]): SystemEmail | null {
  const present = found.filter((item): item is SystemEmail => !!item);
  const base = present.at(-1);
  if (!base) return null;
  return {
    ...base,
    texts: Object.assign(
      {},
      ...[...present].reverse().map((item) => item.texts),
    ) as SystemEmail['texts'],
  };
}

const name = z.string().regex(/^[A-Za-z]\w{0,59}$/, 'A value name: letters, digits and _.');
const block = z
  .strictObject({
    type: z.enum(['heading', 'text', 'button', 'code', 'note', 'list', 'image']),
    text: z.string().min(1).max(5000),
    href: z.string().min(1).max(2000).optional(),
    when: name.optional(),
    unless: name.optional(),
    ordered: z.boolean().optional(),
    src: z.string().min(1).max(2000).optional(),
    width: z.number().int().min(16).max(560).optional(),
  })
  .refine(
    (value) => (value.type === 'button') === (value.href !== undefined),
    'A button needs "href"; no other block has one.',
  )
  .refine(
    (value) => (value.type === 'image') === (value.src !== undefined),
    'An image needs "src"; no other block has one.',
  )
  .refine(
    (value) => value.width === undefined || value.type === 'image',
    'Only an image has "width".',
  )
  .refine(
    (value) => value.ordered === undefined || value.type === 'list',
    'Only a list has "ordered".',
  );
/** `<locale>.json`. `$schema` (editor help) is allowed and dropped. */
export const systemEmailTextSchema = z
  .strictObject({
    $schema: z.string().optional(),
    subject: z.string().min(1).max(250),
    blocks: z.array(block).min(1).max(40),
  })
  .transform(
    ({ subject, blocks }): SystemEmailText => ({ subject, blocks: blocks as SystemEmailBlock[] }),
  );
/** `email.json` (the id comes from the path). `$schema` (editor help) is allowed and dropped. */
export const systemEmailFileSchema = z
  .strictObject({
    $schema: z.string().optional(),
    level: z.enum(['organization', 'workspace']),
    opening: z.literal('centered').optional(),
    title: z.string().min(1).max(120),
    description: z.string().max(300).optional(),
    values: z.record(name, z.enum(['text', 'link', 'code', 'hours', 'date'])),
    required: z.array(name).max(20).optional(),
    oneOf: z.array(name).max(20).optional(),
  })
  .transform(({ $schema: _schema, ...rest }): Omit<SystemEmailDefinition, 'id'> => rest);

const placeholder = /\{\{\s*([\w.]+)\s*\}\}/g;
const names = (value: string) => [...value.matchAll(placeholder)].map((match) => match[1]!);
const onlyPlaceholder = /^\{\{\s*([\w.]+)\s*\}\}$/;
const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*\.[a-z0-9]+(?:-[a-z0-9]+)*$/;
const localePattern = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;
const fixedLink = (value: string) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};
/** An image's `src`: a fixed https address, or a path on the app's own address (`/brand/signature.png`). Never a value. */
const fixedImage = (value: string) => fixedLink(value) || /^\/(?!\/)[\w./-]+$/.test(value);

/** The values a text uses: in its subject, its blocks, a button's address and every `when`. */
export function systemEmailPlaceholders(value: SystemEmailText): string[] {
  const found = new Set(names(value.subject));
  for (const block of value.blocks) {
    for (const name of names(block.text)) found.add(name);
    if (block.type === 'button') for (const name of names(block.href)) found.add(name);
    if (block.when) found.add(block.when);
    if (block.unless) found.add(block.unless);
  }
  return [...found];
}

/** What is wrong with an email and its languages, as sentences for the developer ([] = fine). Checked when a source loads
 *  it (the folder source: at the server's start) and by the tests, so a mistake never reaches someone's inbox. */
export function checkSystemEmail(email: SystemEmail, pluginId = ''): string[] {
  const problems: string[] = [];
  if (!idPattern.test(email.id))
    problems.push(
      `The id "${email.id}" must look like "<plugin>.<name>" (lower-case letters, digits, hyphens).`,
    );
  else if (pluginId && !email.id.startsWith(`${pluginId}.`))
    problems.push(`The id "${email.id}" must start with its plugin, "${pluginId}.".`);
  const known = new Set(Object.keys(email.values));
  for (const name of [...(email.required ?? []), ...(email.oneOf ?? [])])
    if (!known.has(name)) problems.push(`"${name}" is required but not one of the values.`);
  if (!email.texts.en)
    problems.push(
      'The English text (en.json) is missing: it is what goes out when a language has no text.',
    );
  for (const [locale, value] of Object.entries(email.texts)) {
    const at = `${locale}:`;
    if (!localePattern.test(locale)) problems.push(`${at} the file name is not a language code.`);
    if (!value.subject.trim()) problems.push(`${at} the subject is empty.`);
    if (/[\r\n]/.test(value.subject)) problems.push(`${at} the subject must be one line.`);
    if (!value.blocks.length) problems.push(`${at} there are no blocks.`);
    const used = systemEmailPlaceholders(value);
    for (const name of used)
      if (!known.has(name))
        problems.push(`${at} {{${name}}} is not one of the values (${[...known].join(', ')}).`);
    for (const name of [...(email.required ?? []), ...(email.oneOf ?? [])])
      if (known.has(name) && !used.includes(name))
        problems.push(`${at} {{${name}}} is required but not used.`);
    for (const block of value.blocks) {
      if (block.type === 'image' && !fixedImage(block.src))
        problems.push(
          `${at} the image “${block.text}” needs a fixed https address or a path on this app's address (like /brand/picture.png).`,
        );
      if (block.type !== 'button') continue;
      const name = onlyPlaceholder.exec(block.href.trim())?.[1];
      if (name ? email.values[name] !== 'link' : !fixedLink(block.href))
        problems.push(
          `${at} the button “${block.text}” needs one link value (like {{link}}) or a fixed https address.`,
        );
    }
  }
  return problems;
}

/** The language an email goes out in: the first wanted one it has a text for (a regional code falls back to its language,
 *  `de-AT` → `de`), else English. */
export function pickSystemEmailLanguage(
  available: readonly string[],
  wanted: readonly (string | null | undefined)[],
): string {
  const lower = new Map(available.map((locale) => [locale.toLowerCase(), locale]));
  for (const want of wanted) {
    if (!want) continue;
    const exact = lower.get(want.toLowerCase()) ?? lower.get(want.toLowerCase().split('-')[0]!);
    if (exact) return exact;
  }
  return 'en';
}

/** A lifetime in the email's language: minutes under an hour, days for whole days from two on, hours otherwise. */
export function systemEmailLifetime(hours: number, locale: string): string {
  const [unit, amount] =
    hours < 1
      ? (['minute', Math.max(1, Math.round(hours * 60))] as const)
      : hours > 24 && hours % 24 === 0
        ? (['day', hours / 24] as const)
        : (['hour', hours] as const);
  try {
    return new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' }).format(
      amount,
    );
  } catch {
    return new Intl.NumberFormat('en', { style: 'unit', unit, unitDisplay: 'long' }).format(amount);
  }
}

/** A value as it is shown: one line without control characters; '' = not given. Throws for a link that is not http(s). */
function shown(
  kind: SystemEmailValueKind,
  name: string,
  value: string | number | null | undefined,
  locale: string,
): string {
  if (value === null || value === undefined || value === '') return '';
  if (kind === 'hours') {
    const hours = Number(value);
    if (!Number.isFinite(hours) || hours <= 0)
      throw new Error(`The value "${name}" must be a number of hours.`);
    return systemEmailLifetime(hours, locale);
  }
  if (kind === 'date') {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? new Date(`${value}T12:00:00Z`) : null;
    if (!day || Number.isNaN(day.getTime()))
      throw new Error(`The value "${name}" must be a day (YYYY-MM-DD).`);
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(day);
    } catch {
      return new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(day);
    }
  }
  const line = String(value)
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim();
  if (kind === 'link') {
    let url: URL | null = null;
    try {
      url = new URL(line);
    } catch {
      url = null;
    }
    if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password)
      throw new Error(`The value "${name}" must be an http(s) address.`);
    return url.toString();
  }
  return line.slice(0, kind === 'code' ? 200 : 160);
}

/** Drops the bold marks (the text part, a subject, a heading, a button). */
const unmarked = (value: string) => value.replace(/[\uE000\uE001]/g, '');

/** Fills one language of an email with a send's values: the subject, the body as blocks (for the HTML part) and the same
 *  as plain text. Throws – with the names only, never a value – when a required value is missing or a link is not one.
 *  An empty value leaves no gap („Hello {{name}},“ without a name reads „Hello,“); a block whose `when` value is empty, a
 *  button without an address and an empty code are left out. Nothing is escaped here: the layout escapes all of it. */
export function fillSystemEmail(
  email: SystemEmailDefinition,
  value: SystemEmailText,
  values: SystemEmailValues,
  locale: string,
): SystemMail & { blocks: readonly MailBlock[] } {
  const given: Record<string, string> = {};
  for (const [name, kind] of Object.entries(email.values))
    given[name] = shown(kind, name, values[name], locale);
  const missing = (email.required ?? []).filter((name) => !given[name]);
  if (missing.length) throw new Error(`Missing values: ${missing.join(', ')}.`);
  if (email.oneOf?.length && !email.oneOf.some((name) => given[name]))
    throw new Error(`One of these values is needed: ${email.oneOf.join(', ')}.`);
  // Bold words of the text file become marks before the values go in, and a value loses any mark: so only the file's own
  // words can be bold (the layout draws the marks, the text part drops them).
  for (const name of Object.keys(given)) given[name] = given[name]!.replace(/[\uE000\uE001]/g, '');
  const bold = (source: string) => source.replace(/\*\*([^*\n]+?)\*\*/g, '\uE000$1\uE001');
  const fill = (source: string) =>
    bold(source).replace(
      /([ \t]*)\{\{\s*([\w.]+)\s*\}\}/g,
      (match, space: string, name: string, offset: number, whole: string) => {
        const result = given[name] ?? '';
        if (result) return space + result;
        const next = whole[offset + match.length];
        return next === undefined || /[\s,.;:!?)]/.test(next) ? '' : space;
      },
    );
  const blocks: MailBlock[] = [];
  for (const block of value.blocks) {
    if (block.when && !given[block.when]) continue;
    if (block.unless && given[block.unless]) continue;
    const filled = fill(block.text).trim();
    if (block.type === 'button') {
      const href = fill(block.href).trim();
      if (href && filled) blocks.push({ type: 'button', text: unmarked(filled), href });
      continue;
    }
    if (block.type === 'image') {
      blocks.push({
        type: 'image',
        text: unmarked(filled),
        src: block.src,
        ...(block.width ? { width: block.width } : {}),
      });
      continue;
    }
    if (block.type === 'list') {
      const items = filled
        .split('\n')
        .map((item) => item.trim())
        .filter(Boolean);
      if (items.length)
        blocks.push({
          type: 'list',
          text: items.join('\n'),
          ...(block.ordered ? { ordered: true } : {}),
        });
      continue;
    }
    if (filled)
      blocks.push({
        type: block.type,
        text: block.type === 'heading' || block.type === 'code' ? unmarked(filled) : filled,
      });
  }
  // The text part: a list as lines („– “ or „1. “), no picture, no bold marks.
  const plain = blocks
    .flatMap((block) =>
      block.type === 'button'
        ? [`${block.text}:\n${block.href}`]
        : block.type === 'image'
          ? []
          : block.type === 'list'
            ? [
                block.text
                  .split('\n')
                  .map((item, index) => `${block.ordered ? `${index + 1}.` : '–'} ${item}`)
                  .join('\n'),
              ]
            : [block.text],
    )
    .map(unmarked)
    .join('\n\n');
  return {
    subject: unmarked(fill(value.subject)).replace(/\s+/g, ' ').trim(),
    ...(email.opening ? { opening: email.opening } : {}),
    text: `${plain}\n`,
    blocks,
  };
}
