import { createElement as h, type ReactNode, type SyntheticEvent } from 'react';
import { defineEmailBlock, escapeEmail, safeEmailUrl } from '../index.js';
import {
  defineInspector,
  type JsonObject,
  type ValueSchema,
  type PropertyDescriptor,
} from '@bitakit/property-inspector';
import { canvasStyle, cleanHtml, color, fonts, sectionAttributes, size } from './style.js';
type Field = {
  key: string;
  type?: 'number' | 'color';
  multiline?: boolean;
  editor?: string;
  choices?: string[];
  schema?: ValueSchema;
  template?: JsonObject;
};
/** An image on the designer's canvas (2026-11-11, user: „for broken image, also not looking good“): the picture, or – while none
 *  is chosen or it cannot be loaded – a calm placeholder with a picture mark and the description, never the browser's own
 *  broken-image mark. No hooks (this file is also read on the server): a picture that fails hides itself and shows the
 *  placeholder that stands beside it. */
function canvasImage(src: string, alt: string, width?: number): ReactNode {
  const placeholder = (hidden: boolean) =>
    h(
      'span',
      {
        key: 'placeholder',
        className: 'cms-email-content-image-placeholder',
        ...(hidden ? { hidden: true } : {}),
      },
      h(
        'svg',
        {
          viewBox: '0 0 24 24',
          width: 22,
          height: 22,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          'aria-hidden': true,
        },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 3 }),
        h('circle', { cx: 9, cy: 10, r: 1.6 }),
        h('path', {
          d: 'M4 17l5-4.5 3.5 3L16 12l4 4',
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      ),
      alt ? h('span', null, alt) : null,
    );
  if (!src) return placeholder(false);
  const failed = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    image.hidden = true;
    image.nextElementSibling?.removeAttribute('hidden');
  };
  return [
    h('img', {
      key: src,
      src,
      alt,
      className: 'cms-email-content-image',
      onError: failed,
      ...(width ? { style: { width, maxWidth: '100%', height: 'auto' } } : {}),
    }),
    placeholder(true),
  ];
}
export function block(
  name: string,
  defaults: JsonObject,
  fields: Field[],
  render: (values: JsonObject, column: boolean) => string,
) {
  const appearance: Field[] = [
    { key: 'foreground', type: 'color' },
    { key: 'background', type: 'color' },
    { key: 'fontFamily', choices: fonts, editor: 'email-designer.font' },
    { key: 'fontSize', type: 'number' },
    { key: 'align', choices: ['left', 'center', 'right'] },
    {
      key: 'format',
      editor: 'email-designer.typography',
      schema: {
        type: 'object',
        properties: {
          weight: { type: 'string', enum: ['300', '400', '500', '600', '700'] },
          italic: { type: 'boolean' },
          underline: { type: 'boolean' },
          strike: { type: 'boolean' },
        },
      },
    },
  ];
  const border: Field[] = [
    { key: 'borderWidth', type: 'number' },
    { key: 'borderColor', type: 'color' },
    { key: 'borderRadius', type: 'number' },
    { key: 'padding', type: 'number' },
  ];
  const allDefaults: JsonObject = {
    foreground: '#18181b',
    fontFamily: fonts[0],
    format: {
      weight: name === 'heading' ? '700' : '400',
      italic: false,
      underline: false,
      strike: false,
    },
    fontSize: name === 'heading' ? 30 : name === 'footer' ? 12 : 16,
    align: 'left',
    borderWidth: 0,
    borderColor: '#e4e4e7',
    borderRadius: 0,
    padding: 12,
    ...defaults,
  };
  const properties: Record<string, ValueSchema> = {};
  for (const field of [...fields, ...appearance, ...border])
    properties[field.key] =
      field.schema ??
      (field.type === 'number'
        ? { type: 'number', minimum: 0, maximum: 96, default: allDefaults[field.key] }
        : {
            type: 'string',
            maxLength: field.key === 'html' ? 20000 : 5000,
            ...(allDefaults[field.key] !== undefined ? { default: allDefaults[field.key] } : {}),
            ...(field.choices ? { enum: field.choices } : {}),
            ...(field.type === 'color'
              ? { format: 'color' }
              : field.multiline
                ? { format: 'multiline' }
                : {}),
          });
  const rows = (items: Field[]): PropertyDescriptor[] =>
    items.map((field) => ({
      id: field.key,
      path: `/${field.key}`,
      labelKey: `emailDesigner.fields.${field.key}`,
      ...(field.template ? { itemLabelPath: '/label', template: field.template } : {}),
      ...(field.choices && field.key !== 'fontFamily'
        ? {
            choices: field.choices.map((value) => ({
              value,
              labelKey: `emailDesigner.choices.${value}`,
            })),
          }
        : {}),
      ...(field.editor ? { editor: field.editor, editorPolicy: 'pinned' as const } : {}),
    }));
  const merged = (values: JsonObject): JsonObject => ({
    ...allDefaults,
    ...values,
    ...(name === 'heading' && values.size !== undefined && values.fontSize === undefined
      ? { fontSize: values.size }
      : {}),
  });
  const icons: Record<string, string> = {
    heading: 'Text',
    text: 'TextBlock',
    'rich-text': 'DocumentText',
    button: 'Cursor',
    link: 'Link',
    image: 'Image',
    logo: 'Image',
    columns: 'RowHorizontal',
    table: 'ListCheck',
    list: 'ListCheck',
    divider: 'Minus',
    spacer: 'SliderHorizontal',
    footer: 'Document',
    repeat: 'Repeat',
  };
  // 2026-11-11 (user: „it seems that even I can insert footer inside the header“): where a block can be added. Blocks not named
  // here fit everywhere; an email that already holds one elsewhere keeps it.
  const areas: Record<string, readonly ('header' | 'body' | 'footer')[]> = { footer: ['footer'] };
  return defineEmailBlock({
    ...(areas[name] ? { areas: areas[name] } : {}),
    icon: icons[name],
    description: `emailDesigner.descriptions.${name}`,
    group: 'emailDesigner.standardBlocks',
    id: `email-blocks.${name}`,
    title: `emailDesigner.blocks.${name}`,
    defaults: allDefaults,
    schema: { type: 'object', properties },
    inspector: defineInspector({
      formatVersion: 1,
      id: `email-blocks.${name}`,
      objectKind: `email.${name}`,
      sections: [
        { id: 'content', titleKey: 'emailDesigner.properties', properties: rows(fields) },
        {
          id: 'appearance',
          titleKey: 'emailDesigner.appearance',
          defaultOpen: false,
          properties: rows(appearance),
        },
        {
          id: 'border',
          titleKey: 'emailDesigner.border',
          defaultOpen: false,
          properties: rows(border),
        },
      ],
    }),
    render: (values, context) => render(merged(values), Boolean(context?.column)),
    canvas: (values, children?: ReactNode) => {
      const v = merged(values);
      let content;
      if (children !== undefined) content = children;
      else if (name === 'columns')
        content = h(
          'span',
          { className: 'cms-email-content-columns' },
          h('span', null, String(v.left ?? '')),
          h('span', null, String(v.right ?? '')),
        );
      else if (name === 'divider')
        content = h('hr', {
          className: 'cms-email-content-divider',
          style: { borderColor: color(v.borderColor, '#e4e4e7') },
        });
      else if (name === 'spacer')
        content = h(
          'span',
          { className: 'cms-email-content-spacer', style: { height: size(v.height, 24) } },
          '↕',
        );
      else if (name === 'image' || name === 'logo')
        content = canvasImage(
          v.src && safeEmailUrl(v.src) ? String(v.src) : '',
          String(v.alt ?? ''),
          name === 'logo' ? Number(v.width) || 160 : undefined,
        );
      else if (name === 'table' || name === 'list') {
        const rows = Array.isArray(v.rows)
          ? (v.rows.filter(
              (row) => row && typeof row === 'object' && !Array.isArray(row),
            ) as JsonObject[])
          : [];
        content = h(
          'span',
          {
            className: 'cms-email-data-rows',
            style: {
              display: 'grid',
              gridTemplateColumns:
                name === 'list' && v.orientation === 'horizontal'
                  ? `repeat(${Math.max(1, rows.length)},minmax(0,1fr))`
                  : '1fr',
            },
          },
          ...(name === 'table'
            ? [
                h(
                  'span',
                  { key: 'head', className: 'cms-email-data-row', style: { fontWeight: 'bold' } },
                  h('span', null, String(v.labelHeader ?? '')),
                  h('span', null, String(v.valueHeader ?? '')),
                ),
              ]
            : []),
          ...rows.map((row, i) =>
            h(
              'span',
              {
                key: String(row.id ?? i),
                className: 'cms-email-data-row',
                style: {
                  gridTemplateColumns: name === 'table' ? '1fr 1fr' : '1fr',
                  borderBottom: `1px solid ${color(v.borderColor, '#e4e4e7')}`,
                },
              },
              h('span', null, String(row.label ?? '')),
              name === 'table' ? h('span', null, String(row.value ?? '')) : null,
            ),
          ),
        );
      } else if (name === 'rich-text')
        content = h('span', {
          className: 'cms-email-rich-content',
          dangerouslySetInnerHTML: { __html: cleanHtml(v.html) },
        });
      else
        content = h(
          'span',
          {
            className: `cms-email-content-${name}`,
            ...(name === 'button'
              ? {
                  style: {
                    backgroundColor: color(v.color, '#4f46e5'),
                    color: color(v.foreground, '#ffffff'),
                    fontSize: 'inherit',
                    fontFamily: 'inherit',
                  },
                }
              : {}),
          },
          String(v.text ?? ''),
        );
      return h('span', { style: canvasStyle(v) }, content);
    },
  });
}
export { escapeEmail as esc, safeEmailUrl as url };
export const section = (html: string, values: JsonObject = {}, column = false) =>
  column
    ? html
    : `<mj-section ${sectionAttributes(values)}><mj-column>${html}</mj-column></mj-section>`;
