import type { JsonObject, ValueSchema } from '@bitakit/property-inspector';
import { escapeEmail } from '../index.js';
import { color, font, size } from './style.js';
export const rowSchema: ValueSchema = {
  type: 'array',
  identity: 'id',
  maxItems: 30,
  items: {
    type: 'object',
    properties: {
      id: { type: 'string', readOnly: true },
      label: { type: 'string', title: 'Text', maxLength: 500 },
      value: { type: 'string', title: 'Value', maxLength: 500 },
    },
  },
};
export const listSchema: ValueSchema = {
  type: 'array',
  identity: 'id',
  maxItems: 30,
  items: {
    type: 'object',
    properties: {
      id: { type: 'string', readOnly: true },
      label: { type: 'string', title: 'Text', maxLength: 500 },
    },
  },
};
export function rowsHtml(v: JsonObject, table: boolean) {
  const rows = Array.isArray(v.rows)
    ? (v.rows.filter(
        (row) => row && typeof row === 'object' && !Array.isArray(row),
      ) as JsonObject[])
    : [];
  const cell = (text: unknown) =>
    `<td style="padding:10px 12px;border-bottom:1px solid ${color(v.borderColor, '#e4e4e7')};">${escapeEmail(text)}</td>`;
  const content = table
    ? `<tr><th align="left" style="padding:10px 12px;">${escapeEmail(v.labelHeader)}</th><th align="left" style="padding:10px 12px;">${escapeEmail(v.valueHeader)}</th></tr>${rows.map((row) => `<tr>${cell(row.label)}${cell(row.value)}</tr>`).join('')}`
    : v.orientation === 'horizontal'
      ? `<tr>${rows.map((row) => cell(row.label)).join('')}</tr>`
      : rows.map((row) => `<tr>${cell(row.label)}</tr>`).join('');
  return `<mj-table font-family="${escapeEmail(font(v.fontFamily))}" font-size="${size(v.fontSize, 16)}px" color="${color(v.foreground, '#18181b')}">${content}</mj-table>`;
}
