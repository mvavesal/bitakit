import { parseEmailBrand, type EmailBrandStyle } from './brands.js';
import { allBlocks } from './tree.js';
import { repeatSample } from './repeat.js';
import type { ReactNode } from 'react';
import { expandContributions, type DiscoveredFile } from '@bitakit/core';
import type { JsonObject, ObjectSchema, InspectorDescriptor } from '@bitakit/property-inspector';
/** `zone` (2026-11-11): the area of a top-level block – the email's header or footer; absent = its body (tree.ts). */
/** `role: 'component'` (2026-11-11, user: „we should use the reference of them, not copying them“): a top-level block that is only a
 *  LINK to a saved component – `values.component` is its id, `values.name` its name when it was linked (shown if it is gone). It has
 *  no content of its own: whoever previews, captures or sends the email puts the component's current blocks in its place
 *  (`composeEmail`); „Detach“ replaces it by a copy of them. */
export type EmailBlock = {
  id: string;
  role?: 'logo' | 'repeat' | 'component';
  zone?: 'header' | 'footer';
  type: string;
  values: JsonObject;
  children?: EmailBlock[][];
};
/** The type every linked component block carries (no block definition has it). */
export const emailComponentType = 'email-designer.component';
/** `shared` (2026-11-11): the email's header / footer is LINKED to a component – `true` = the workspace's default one, a string =
 *  that component's id (shared.ts). */
export type EmailDocument = {
  version: 1;
  brandStyle?: EmailBrandStyle;
  subject: string;
  preheader: string;
  direction: 'ltr' | 'rtl';
  backgroundColor?: string;
  paperColor?: string;
  paperRadius?: number;
  paperShadow?: 'soft' | 'strong';
  shared?: { header?: boolean | string; footer?: boolean | string };
  blocks: EmailBlock[];
};
/** `areas` (2026-11-11): where the block can be added – absent = header, body and footer (a „Footer“ block belongs in the footer). */
export type EmailBlockDefinition = {
  id: string;
  title: string;
  description?: string;
  icon?: string;
  group?: string;
  areas?: readonly ('header' | 'body' | 'footer')[];
  /** A container that holds ONE list of blocks and repeats it per item of a list (repeat.ts). */ repeat?: boolean;
  defaults: JsonObject;
  schema: ObjectSchema;
  inspector: InspectorDescriptor;
  container?: boolean;
  renderColumns?(values: JsonObject, columns: string[]): string;
  canvas?(values: JsonObject, children?: ReactNode): ReactNode;
  render(values: JsonObject, context?: { column: boolean }): string;
};
export type EmailTemplateDefinition = {
  id: string;
  title: string;
  description?: string;
  tags?: readonly string[];
  source?: 'builtin' | 'plugin' | 'custom';
  document: EmailDocument;
};
export const defineEmailBlock = (definition: EmailBlockDefinition) => definition;
/** A portable style offered to new drafts. Existing drafts retain their own snapshot. */
export const defineEmailStyle = (style: EmailBrandStyle) => parseEmailBrand(style);
export const discoverEmailStyles = (files: readonly DiscoveredFile[], module = '') =>
  named(
    files,
    module,
    (v): v is EmailBrandStyle => !!v && typeof v === 'object' && 'id' in v && 'accent' in v,
  ).map(parseEmailBrand);
export const defineEmailTemplate = (definition: EmailTemplateDefinition) => definition;
export const escapeEmail = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function safeEmailUrl(value: unknown): string {
  try {
    const url = new URL(String(value));
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
      ? escapeEmail(url.href)
      : '';
  } catch {
    return '';
  }
}
function named<T extends { id: string }>(
  files: readonly DiscoveredFile[],
  module: string,
  guard: (value: unknown) => value is T,
): T[] {
  return expandContributions(files, guard).map(({ value, path }) => {
    const id = `${module}.${path.join('-')}`;
    if (value.id !== id) throw new Error(`Email contribution must be named ${id}`);
    return value;
  });
}
export const discoverEmailBlocks = (files: readonly DiscoveredFile[], module = '') =>
  named(
    files,
    module,
    (v): v is EmailBlockDefinition =>
      !!v && typeof v === 'object' && 'render' in v && typeof v.render === 'function',
  );
export const discoverEmailTemplates = (files: readonly DiscoveredFile[], module = '') =>
  named(
    files,
    module,
    (v): v is EmailTemplateDefinition =>
      !!v && typeof v === 'object' && 'document' in v && 'title' in v,
  );
export function toMjml(doc: EmailDocument, definitions: readonly EmailBlockDefinition[]): string {
  // The limit counts what was designed: a repeat block drawn out for data counts once, not per item.
  const designed = (blocks: readonly EmailBlock[]): number =>
    blocks.reduce(
      (sum, block) =>
        sum +
        1 +
        (block.children
          ? block.values.__expanded === true
            ? designed(block.children[0] ?? [])
            : block.children.reduce((inner, column) => inner + designed(column), 0)
          : 0),
      0,
    );
  if (doc.version !== 1 || designed(doc.blocks) > 100)
    throw new Error('Unsupported email document');
  const render = (blocks: EmailBlock[], column = false): string =>
    blocks
      .map((block) => {
        // A link to a component that was not put in place (the component is gone): nothing to draw.
        if (block.role === 'component') return '';
        const definition = definitions.find((item) => item.id === block.type);
        if (!definition) throw new Error(`Unavailable block: ${block.type}`);
        if (block.children && definition.renderColumns && definition.repeat) {
          // Repeat: its item once per entry (drawn out by expandRepeats) or, without data, a few sample copies with the placeholders.
          if (column) throw new Error('Unsupported repeat');
          const items =
            block.values.__expanded === true
              ? block.children
              : Array.from({ length: repeatSample(block) }, () => block.children![0] ?? []);
          return definition.renderColumns(
            block.values,
            items.map((children) => render(children, true)),
          );
        }
        if (block.children && definition.renderColumns) {
          if (column || block.children.length < 2 || block.children.length > 3)
            throw new Error('Unsupported column layout');
          return definition.renderColumns(
            block.values,
            block.children.map((children) => render(children, true)),
          );
        }
        return definition.render(block.values, { column });
      })
      .join('');
  const body = render(doc.blocks);
  const background = /^#[0-9a-f]{6}$/i.test(doc.backgroundColor ?? '')
    ? doc.backgroundColor
    : '#f4f4f5';
  const paper = /^#[0-9a-f]{6}$/i.test(doc.paperColor ?? '') ? doc.paperColor : '#ffffff';
  const radius = Math.min(96, Math.max(0, Number(doc.paperRadius) || 0));
  // 2026-12-01: the paper's shadow as a class in the head's style – mail apps that read <style> show it, Outlook on Windows does not.
  const shadow =
    doc.paperShadow === 'strong'
      ? '0 12px 32px rgba(15,23,42,0.18)'
      : doc.paperShadow === 'soft'
        ? '0 4px 16px rgba(15,23,42,0.08)'
        : '';
  return `<mjml dir="${doc.direction === 'rtl' ? 'rtl' : 'ltr'}"><mj-head><mj-title>${escapeEmail(doc.subject)}</mj-title><mj-preview>${escapeEmail(doc.preheader)}</mj-preview><mj-attributes><mj-all font-family="Arial, sans-serif"/><mj-text font-size="16px" line-height="1.65"/></mj-attributes>${shadow ? `<mj-style>.paper-shadow{box-shadow:${shadow};}</mj-style>` : ''}</mj-head><mj-body width="640px" background-color="${background}"><mj-wrapper padding="0" background-color="${paper}" border-radius="${radius}px"${shadow ? ' css-class="paper-shadow"' : ''}>${body}</mj-wrapper></mj-body></mjml>`;
}
/** Literal paths only in this preview. A future expression provider owns condition/loop parsing. */
export function variableReferences(doc: EmailDocument): string[] {
  const found = new Set<string>();
  const visit = (value: unknown, inItem = false) => {
    if (typeof value === 'string') {
      for (const match of value.matchAll(/\{\{\s*([a-zA-Z_][\w]*(?:\.[a-zA-Z_][\w]*)*)\s*\}\}/g))
        if (!(inItem && (match[1] === 'item' || match[1].startsWith('item.')))) found.add(match[1]);
    } else if (Array.isArray(value)) value.forEach((entry) => visit(entry, inItem));
    else if (value && typeof value === 'object') {
      // A repeat block needs its list from the sender; `{{item…}}` inside it is filled per entry, not by the sender.
      const block = value as { role?: unknown; values?: { list?: unknown }; children?: unknown };
      if (block.role === 'repeat' && Array.isArray(block.children)) {
        const list = String(block.values?.list ?? '').trim();
        if (/^[a-zA-Z_][\w]*(?:\.[a-zA-Z_][\w]*)*$/.test(list)) found.add(list);
        for (const [key, entry] of Object.entries(value))
          visit(entry, inItem || key === 'children');
      } else Object.values(value).forEach((entry) => visit(entry, inItem));
    }
  };
  visit(doc);
  return [...found].sort();
}

export { parseEmailDocument, parseEmailBundle, type EmailTemplateBundle } from './import.js';
export { expandRepeats, repeatLimits, repeatSample } from './repeat.js';
export {
  emailZones,
  zoneOf,
  zonesOf,
  joinZones,
  normalizeZones,
  moveToZone,
  type EmailZone,
} from './tree.js';

/** `areas`: where the component can be used (absent = everywhere). */
export type SavedEmailComponent = EmailBlock & {
  libraryName: string;
  description: string;
  icon: string;
  blocks?: EmailBlock[];
  areas?: import('./tree.js').EmailZone[];
};
export {
  emailComponentFlags,
  emailComponentCategory,
  isEmailComponentCategory,
  sharedEmailParts,
  sharedEmailPartsIn,
  emailComponentVersion,
  composeEmail,
  usesShared,
  linkedPart,
  hasLinks,
  linkedComponents,
  linkBlock,
  type EmailComponentFlags,
  type SharedEmailPart,
  type SharedEmailParts,
} from './shared.js';

export {
  parseEmailBrand,
  styleEmailBlock,
  applyEmailBrand,
  type EmailBrandStyle,
  type EmailLogoVariant,
  type EmailPaperShadow,
} from './brands.js';

export { emailCatalog, type EmailCatalog } from './catalog.js';
export { emailDesignerSay, emailDesignerTexts } from './texts.js';
export {
  EmailError,
  emailDocumentKinds,
  type EmailData,
  type EmailDocumentKind,
  type EmailDocumentQuery,
  type EmailDocumentStore,
  type EmailRecord,
  type EmailVersion,
} from './store.js';
export { emailDocuments, readEmails, editEmails, publishEmails, sendEmails } from './access.js';
