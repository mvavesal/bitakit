import { parseEmailBrand } from './brands.js';
import { validate, type JsonObject } from '@bitakit/property-inspector';
import type { EmailBlock, EmailBlockDefinition, EmailDocument } from './index.js';
import { normalizeZones } from './tree.js';
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
/** Parse portable data only; executable templates and missing plugins are never silently accepted. */
export function parseEmailDocument(
  text: string,
  definitions?: readonly EmailBlockDefinition[],
): EmailDocument {
  if (new TextEncoder().encode(text).length > 2_000_000) throw new Error('size');
  const data: unknown = JSON.parse(text);
  let nodes = 0;
  const inspect = (value: unknown, depth = 0): void => {
    if (depth > 20 || ++nodes > 50000) throw new Error('complexity');
    if (object(value)) {
      for (const [key, child] of Object.entries(value)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('key');
        inspect(child, depth + 1);
      }
    } else if (Array.isArray(value)) value.forEach((child) => inspect(child, depth + 1));
  };
  inspect(data);
  if (
    !object(data) ||
    data.version !== 1 ||
    typeof data.subject !== 'string' ||
    typeof data.preheader !== 'string' ||
    !['ltr', 'rtl'].includes(String(data.direction)) ||
    !Array.isArray(data.blocks)
  )
    throw new Error('document');
  for (const key of ['backgroundColor', 'paperColor'])
    if (
      data[key] !== undefined &&
      (typeof data[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(data[key] as string))
    )
      throw new Error('color');
  if (
    data.paperRadius !== undefined &&
    (typeof data.paperRadius !== 'number' ||
      !Number.isFinite(data.paperRadius) ||
      data.paperRadius < 0 ||
      data.paperRadius > 96)
  )
    throw new Error('radius');
  if (
    data.paperShadow !== undefined &&
    data.paperShadow !== 'soft' &&
    data.paperShadow !== 'strong'
  )
    throw new Error('shadow');
  const ids = new Set<string>();
  let count = 0;
  const blocks = (items: unknown[], nested = false): EmailBlock[] =>
    items.map((item) => {
      if (
        !object(item) ||
        typeof item.id !== 'string' ||
        !item.id ||
        ids.has(item.id) ||
        ++count > 100 ||
        typeof item.type !== 'string' ||
        !object(item.values)
      )
        throw new Error('block');
      ids.add(item.id);
      // A link to a saved component (role `component`): top level only, no content of its own, the component's id in its values.
      if (item.role === 'component') {
        const component = item.values.component;
        if (
          nested ||
          item.children !== undefined ||
          typeof component !== 'string' ||
          !component ||
          component.length > 100
        )
          throw new Error('component');
        return {
          id: item.id,
          role: 'component' as const,
          ...(item.zone === 'header' || item.zone === 'footer' ? { zone: item.zone } : {}),
          type: 'email-designer.component',
          values: {
            component,
            ...(typeof item.values.name === 'string'
              ? { name: item.values.name.slice(0, 200) }
              : {}),
          },
        };
      }
      const definition = definitions?.find((entry) => entry.id === item.type);
      if (definitions && !definition) throw new Error('plugin');
      const values = item.values as JsonObject;
      if (
        definition &&
        validate(definition.schema, values, () => undefined).issues.some(
          (issue) => issue.severity === 'error',
        )
      )
        throw new Error('values');
      let children: EmailBlock[][] | undefined;
      const repeat = item.role === 'repeat' || !!definition?.repeat;
      if (item.children !== undefined) {
        if (
          nested ||
          (definition && !definition.container) ||
          !Array.isArray(item.children) ||
          (repeat
            ? item.children.length !== 1
            : item.children.length < 2 || item.children.length > 3) ||
          !item.children.every(Array.isArray)
        )
          throw new Error('columns');
        children = item.children.map((column) => blocks(column, true));
      }
      return {
        id: item.id,
        ...(item.role === 'logo'
          ? { role: 'logo' as const }
          : repeat && children
            ? { role: 'repeat' as const }
            : {}),
        ...(!nested && (item.zone === 'header' || item.zone === 'footer')
          ? { zone: item.zone }
          : {}),
        type: item.type,
        values,
        ...(children ? { children } : {}),
      };
    });
  return {
    version: 1,
    ...(data.brandStyle !== undefined ? { brandStyle: parseEmailBrand(data.brandStyle) } : {}),
    subject: data.subject,
    preheader: data.preheader,
    direction: data.direction as 'ltr' | 'rtl',
    ...(() => {
      const link = (value: unknown) =>
        value === true || (typeof value === 'string' && value.length > 0 && value.length <= 100)
          ? (value as true | string)
          : undefined;
      if (!object(data.shared)) return {};
      const header = link(data.shared.header),
        footer = link(data.shared.footer);
      return header || footer
        ? { shared: { ...(header ? { header } : {}), ...(footer ? { footer } : {}) } }
        : {};
    })(),
    blocks: normalizeZones(blocks(data.blocks)),
    ...(data.backgroundColor !== undefined
      ? { backgroundColor: data.backgroundColor as string }
      : {}),
    ...(data.paperColor !== undefined ? { paperColor: data.paperColor as string } : {}),
    ...(data.paperRadius !== undefined ? { paperRadius: data.paperRadius as number } : {}),
    ...(data.paperShadow !== undefined
      ? { paperShadow: data.paperShadow as 'soft' | 'strong' }
      : {}),
  };
}

export type EmailTemplateBundle = {
  format: 'knight-email-template';
  version: 1;
  defaultLanguage: string;
  languages: Record<string, EmailDocument>;
};
export function parseEmailBundle(
  text: string,
  definitions: readonly EmailBlockDefinition[],
): EmailTemplateBundle | null {
  if (new TextEncoder().encode(text).length > 10_000_000) throw new Error('size');
  const value: unknown = JSON.parse(text);
  if (!object(value) || value.format !== 'knight-email-template') return null;
  if (
    value.version !== 1 ||
    typeof value.defaultLanguage !== 'string' ||
    !object(value.languages) ||
    !Object.hasOwn(value.languages, value.defaultLanguage) ||
    Object.keys(value.languages).length > 20
  )
    throw new Error('bundle');
  const languages: Record<string, EmailDocument> = {};
  for (const [locale, document] of Object.entries(value.languages)) {
    if (!/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,2}$/.test(locale)) throw new Error('locale');
    languages[locale] = parseEmailDocument(JSON.stringify(document), definitions);
  }
  return {
    format: 'knight-email-template',
    version: 1,
    defaultLanguage: value.defaultLanguage,
    languages,
  };
}
