import type { EmailBlock, EmailBlockDefinition, EmailDocument } from './index.js';
import { parseEmailDocument } from './import.js';
import { emailZones, inZone, joinZones, zoneOf, zonesOf, type EmailZone } from './tree.js';

// Header and footer are ordinary components (user 2026-11-11: „they should also be saved as a normal custom component … some
// flags … usable for header, for footer, or for body“ – no second concept). A component says where it can be used, and one
// component per workspace may be its default header and one its default footer. An email that uses the workspace's header or
// footer (`EmailDocument.shared`) is LINKED to that component: whoever previews, captures or sends it puts the component's
// current blocks into that area (`composeEmail`) – change the component once and every such email follows.

/** What a component's stored category says: the areas it can be used in and whether it is the workspace's default header or
 *  footer. The category is a comma list of `header`, `body`, `footer`, `default-header`, `default-footer`; anything else
 *  (the earlier „component“) means usable everywhere. */
export type EmailComponentFlags = {
  areas: EmailZone[];
  defaultHeader: boolean;
  defaultFooter: boolean;
};
export function emailComponentFlags(category: unknown): EmailComponentFlags {
  const tokens = String(category ?? '')
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);
  const areas = emailZones.filter((zone) => tokens.includes(zone));
  return {
    areas: areas.length ? areas : [...emailZones],
    defaultHeader: tokens.includes('default-header'),
    defaultFooter: tokens.includes('default-footer'),
  };
}
/** The category for these flags: its areas are always named (so lists can filter by them), then the defaults. A default header
 *  must be usable in the header, a default footer in the footer. (The earlier `component` is still read as „everywhere“.) */
export function emailComponentCategory(flags: {
  areas: readonly EmailZone[];
  defaultHeader?: boolean;
  defaultFooter?: boolean;
}): string {
  const wanted = new Set<EmailZone>(flags.areas.length ? flags.areas : emailZones);
  if (flags.defaultHeader) wanted.add('header');
  if (flags.defaultFooter) wanted.add('footer');
  return [
    ...emailZones.filter((zone) => wanted.has(zone)),
    ...(flags.defaultHeader ? ['default-header'] : []),
    ...(flags.defaultFooter ? ['default-footer'] : []),
  ].join(',');
}
/** Whether a stored category is one a component may carry: `component`, or a comma list of the known tokens. */
export const isEmailComponentCategory = (value: string): boolean =>
  value === 'component' ||
  (value.length > 0 &&
    value
      .split(',')
      .every((token) =>
        ['header', 'body', 'footer', 'default-header', 'default-footer'].includes(token),
      ));

/** A component an email can be linked to: its id, name and current blocks. `language`: the content language these blocks are
 *  in; `missing` (2026-11-11, user: „if there is no French version … let the user know“): the email's language has no
 *  version of this component, so these blocks are another language's (its default). */
export type SharedEmailPart = {
  id: string;
  name: string;
  blocks: EmailBlock[];
  language?: string;
  missing?: boolean;
  /** Where it may be used (2026-12-01: the designer's header / footer picker lists only those for its area). */
  areas?: EmailZone[];
};
/** `header` / `footer`: the workspace's default components; `byId`: every readable, non-empty component (an email may be linked
 *  to any of them in its header or footer). */
export type SharedEmailParts = {
  header?: SharedEmailPart;
  footer?: SharedEmailPart;
  byId?: Record<string, SharedEmailPart>;
};
/** A workspace's components (id, name, category, payload as stored) as linkable parts; one that cannot be read or is empty is
 *  left out. */
export function sharedEmailParts(
  components: readonly { id: string; name: string; category: unknown; payload: unknown }[],
  definitions?: readonly EmailBlockDefinition[],
): SharedEmailParts {
  const byId: Record<string, SharedEmailPart> = {};
  let header: SharedEmailPart | undefined;
  let footer: SharedEmailPart | undefined;
  for (const component of components) {
    let blocks: EmailBlock[];
    try {
      blocks = parseEmailDocument(String(component.payload), definitions).blocks;
    } catch {
      continue;
    }
    if (!blocks.length) continue;
    const flags = emailComponentFlags(component.category);
    const part = { id: component.id, name: component.name, blocks, areas: flags.areas };
    byId[component.id] = part;
    if (flags.defaultHeader && !header) header = part;
    if (flags.defaultFooter && !footer) footer = part;
  }
  return { ...(header ? { header } : {}), ...(footer ? { footer } : {}), byId };
}

/** The linkable parts for ONE content language (2026-11-11, user: „when user changes the email language, for example French, the
 *  component also should be shown in French“): from every stored language version of the workspace's components, each
 *  component in `locale` – or, where it has no such version, in the default language (else any), marked `missing`. Where a
 *  component can be used and whether it is a default header / footer is what its default-language version says. */
export function sharedEmailPartsIn(
  locale: string,
  versions: readonly {
    id: string;
    locale: string;
    name: string;
    category: unknown;
    payload: unknown;
  }[],
  defaultLocale: string,
  definitions?: readonly EmailBlockDefinition[],
): SharedEmailParts {
  const byComponent = new Map<string, (typeof versions)[number][]>();
  for (const version of versions)
    byComponent.set(version.id, [...(byComponent.get(version.id) ?? []), version]);
  const chosen: { id: string; name: string; category: unknown; payload: unknown }[] = [];
  const language = new Map<string, string>();
  for (const [id, all] of byComponent) {
    const standard = all.find((item) => item.locale === defaultLocale);
    // The first version that can be read and holds something: the asked language, then the default, then any.
    const readable = (item: (typeof versions)[number] | undefined) => {
      if (!item) return false;
      try {
        return parseEmailDocument(String(item.payload), definitions).blocks.length > 0;
      } catch {
        return false;
      }
    };
    const pick = [all.find((item) => item.locale === locale), standard, ...all].find(readable);
    if (!pick) continue;
    chosen.push({
      id,
      name: pick.name,
      category: (standard ?? pick).category,
      payload: pick.payload,
    });
    language.set(id, pick.locale);
  }
  const parts = sharedEmailParts(chosen, definitions);
  const mark = (part: SharedEmailPart | undefined) =>
    part && {
      ...part,
      language: language.get(part.id),
      ...(language.get(part.id) !== locale ? { missing: true } : {}),
    };
  const byId = Object.fromEntries(
    Object.entries(parts.byId ?? {}).map(([id, part]) => [id, mark(part)!]),
  );
  return {
    ...(parts.header ? { header: byId[parts.header.id] } : {}),
    ...(parts.footer ? { footer: byId[parts.footer.id] } : {}),
    byId,
  };
}

/** A stored component entry (one language version) in the shape `sharedEmailPartsIn` takes. */
export const emailComponentVersion = (entry: {
  documentId: string;
  locale: string;
  data: Record<string, unknown>;
}) => ({
  id: entry.documentId,
  locale: entry.locale,
  name: String(entry.data.name ?? ''),
  category: entry.data.category,
  payload: entry.data.payload,
});

const linkedBlock = (block: EmailBlock, prefix: string): EmailBlock => {
  const { zone: _zone, ...rest } = block;
  return {
    ...rest,
    id: `${prefix}:${block.id}`,
    ...(block.children
      ? {
          children: block.children.map((column) =>
            column.map((child) => linkedBlock(child, prefix)),
          ),
        }
      : {}),
  };
};
/** The component an email's header or footer is linked to right now (user 2026-11-11: „every email that using that … should get
 *  updated“): `shared.<area>` is `true` (the workspace's default) or a component's id. Undefined when the area is not linked
 *  or the component is gone or empty – then the email's own blocks show. */
export function linkedPart(
  doc: EmailDocument,
  parts: SharedEmailParts | undefined,
  zone: EmailZone,
): SharedEmailPart | undefined {
  if (zone === 'body') return undefined;
  const link = doc.shared?.[zone];
  const part =
    link === true ? parts?.[zone] : typeof link === 'string' ? parts?.byId?.[link] : undefined;
  return part?.blocks.length ? part : undefined;
}
/** The email as it is previewed, captured and sent: a linked header or footer shows the component's current blocks in that area
 *  instead of the email's own (which stay stored, for „use own“). Ids of the linked blocks are prefixed, so they never collide
 *  with the email's. */
export function composeEmail(doc: EmailDocument, parts: SharedEmailParts = {}): EmailDocument {
  if (!hasLinks(doc)) return doc;
  // A linked component block (role `component`) gives way to the component's current blocks, in its own area; one whose
  // component is gone or empty is left out.
  const placed = (blocks: readonly EmailBlock[]) =>
    blocks.flatMap((block) => {
      if (block.role !== 'component') return [block];
      const part = parts.byId?.[String(block.values.component ?? '')];
      return part?.blocks.length
        ? part.blocks
            .filter((inner) => inner.role !== 'component')
            .map((inner) => inZone(linkedBlock(inner, `linked-${block.id}`), zoneOf(block)))
        : [];
    });
  const zones = zonesOf(placed(doc.blocks));
  const area = (zone: 'header' | 'footer') => {
    const part = linkedPart(doc, parts, zone);
    return part
      ? part.blocks
          .filter((inner) => inner.role !== 'component')
          .map((block) => inZone(linkedBlock(block, `shared-${zone}`), zone))
      : zones[zone];
  };
  return {
    ...doc,
    blocks: joinZones({ header: area('header'), body: zones.body, footer: area('footer') }),
  };
}
/** Whether the email holds any link to a component – a linked header or footer, or a linked component block – so it has to
 *  be composed before it is drawn or sent. */
export const hasLinks = (doc: EmailDocument): boolean =>
  !!doc.shared?.header ||
  !!doc.shared?.footer ||
  doc.blocks.some((block) => block.role === 'component');
/** The ids of the components an email links to through component blocks (its body, or an own header / footer). */
export const linkedComponents = (doc: EmailDocument): string[] => [
  ...new Set(
    doc.blocks.flatMap((block) =>
      block.role === 'component' && typeof block.values.component === 'string'
        ? [block.values.component]
        : [],
    ),
  ),
];
/** A new link block for a saved component. */
export const linkBlock = (
  component: { id: string; name: string },
  zone: EmailZone = 'body',
): EmailBlock =>
  inZone(
    {
      id: crypto.randomUUID(),
      role: 'component',
      type: 'email-designer.component',
      values: { component: component.id, name: component.name.slice(0, 200) },
    },
    zone,
  );
/** Whether an email's area is linked to a component right now. */
export const usesShared = (
  doc: EmailDocument,
  parts: SharedEmailParts | undefined,
  zone: EmailZone,
): boolean => !!linkedPart(doc, parts, zone);
