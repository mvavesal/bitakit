import mjml from 'mjml';
import { z } from 'zod';
import {
  composeEmail,
  emailComponentVersion,
  expandRepeats,
  hasLinks,
  parseEmailDocument,
  sharedEmailPartsIn,
  toMjml,
  variableReferences,
  escapeEmail,
  type EmailBlockDefinition,
  type EmailDocument,
} from './index.js';
import { EmailError, type EmailDocumentStore, type EmailRecord } from './store.js';

// How a designed email becomes HTML, and how a published template becomes the email that is sent.
// Server code (MJML runs here); the same rules for an app's own route, a key's API call and a
// workflow step, whatever keeps the documents (`EmailDocumentStore`).

/** A designed email as HTML with the sender's values: blocks → MJML → HTML. */
export async function renderEmail(
  document: EmailDocument,
  values: Record<string, unknown>,
  blocks: readonly EmailBlockDefinition[],
): Promise<string> {
  const replace = (text: string, escape: boolean) =>
    text.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, name: string) =>
      escape ? escapeEmail(values[name] ?? '') : String(values[name] ?? ''),
    );
  // A value put into a block's `html` is escaped here (the block keeps that HTML as written); every
  // other text goes in as it is, because each block escapes its own values, exactly as on the canvas.
  const visit = (value: unknown, key = ''): unknown =>
    typeof value === 'string'
      ? replace(value, key === 'html')
      : Array.isArray(value)
        ? value.map((item) => visit(item))
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value).map(([name, item]) => [name, visit(item, name)]),
            )
          : value;
  // Repeat blocks are drawn out for the sender's lists first, then every other placeholder.
  const result = await mjml(
    toMjml(visit(expandRepeats(document, values)) as EmailDocument, blocks),
    { validationLevel: 'strict', filePath: undefined },
  );
  if (result.errors.length) throw new Error('The email template could not be rendered.');
  return result.html;
}

type ComponentPage = { items: Pick<EmailRecord, 'documentId' | 'locale' | 'data'>[] };
/**
 * The shared pieces for an email in `locale`: each in that language, else in the default one
 * (the first hundred per language). The list without a language is the default language's.
 */
export async function componentsIn(
  list: (query: { page: number; pageSize: number; locale?: string }) => Promise<ComponentPage>,
  locale: string,
) {
  const standard = await list({ page: 1, pageSize: 100 });
  const fallback = standard.items[0]?.locale ?? locale;
  const own =
    fallback === locale
      ? { items: [] }
      : await list({ page: 1, pageSize: 100, locale }).catch(() => ({
          items: [] as ComponentPage['items'],
        }));
  return sharedEmailPartsIn(
    locale,
    [...standard.items, ...own.items].map(emailComponentVersion),
    fallback,
  );
}

const filled = {
  template: z.string().min(1).max(100),
  locale: z.string().min(2).max(35),
  values: z.record(z.string(), z.json()).default({}),
};
/** Fill a template without sending it. */
export const renderInput = z.strictObject(filled);
/** Send a template: at most 10 addresses each in to, cc and bcc. */
export const sendInput = z.strictObject({
  ...filled,
  to: z.array(z.email().max(254)).min(1).max(10),
  cc: z.array(z.email().max(254)).max(10).default([]),
  bcc: z.array(z.email().max(254)).max(10).default([]),
});

/**
 * The published version of a template in one language as it is sent: with the shared header and
 * footer where the email links them (their current blocks). NOT_PUBLISHED when that language is
 * not published.
 */
export async function publishedEmail<Who, R extends EmailRecord = EmailRecord>(
  store: Pick<EmailDocumentStore<Who>, 'get' | 'history' | 'list'>,
  who: Who,
  template: string,
  locale: string,
): Promise<{ entry: R; publishedAt: string; document: EmailDocument }> {
  const entry = (await store.get(who, 'email-templates', template, locale)) as R;
  const published =
    entry.publishedRevision === null
      ? undefined
      : (await store.history(who, 'email-templates', entry.documentId, entry.locale)).find(
          (version) => version.revision === entry.publishedRevision,
        );
  if (!published)
    throw new EmailError('NOT_PUBLISHED', 'The email template is not published in this language.');
  const own = parseEmailDocument(String(published.data.payload));
  const document = hasLinks(own)
    ? composeEmail(
        own,
        await componentsIn((query) => store.list(who, 'email-components', query), entry.locale),
      )
    : own;
  return { entry, publishedAt: entry.publishedAt ?? published.createdAt, document };
}

/**
 * The email a template makes with `values`: its subject and HTML. Every placeholder of the
 * template must be given (VALIDATION names the missing ones); the subject may not come out empty.
 */
export async function filledEmail<Who, R extends EmailRecord = EmailRecord>(
  store: Pick<EmailDocumentStore<Who>, 'get' | 'history' | 'list'>,
  who: Who,
  input: z.infer<typeof renderInput>,
  render: (document: EmailDocument, values: Record<string, unknown>) => Promise<string>,
): Promise<{ entry: R; subject: string; html: string }> {
  if (JSON.stringify(input.values).length > 100_000)
    throw new EmailError('VALIDATION', 'The values are too large.');
  const { entry, document } = await publishedEmail<Who, R>(
    store,
    who,
    input.template,
    input.locale,
  );
  const missing = variableReferences(document).filter(
    (name) => input.values[name] === undefined || input.values[name] === null,
  );
  if (missing.length)
    throw new EmailError('VALIDATION', `Missing template values: ${missing.join(', ')}.`);
  const subject = document.subject.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, name: string) =>
    String(input.values[name] ?? ''),
  );
  if (!subject.trim() || /[\r\n]/.test(subject) || subject.length > 998)
    throw new EmailError('VALIDATION', 'The rendered subject is empty or invalid.');
  return { entry, subject, html: await render(document, input.values) };
}
