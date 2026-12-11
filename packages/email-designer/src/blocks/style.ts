import sanitizeHtml from 'sanitize-html';
import type { CSSProperties } from 'react';
import type { JsonObject } from '@bitakit/property-inspector';
import { escapeEmail } from '../index.js';
export const fonts = [
  'Arial, sans-serif',
  'Georgia, serif',
  'Verdana, sans-serif',
  'Tahoma, sans-serif',
  'Trebuchet MS, sans-serif',
];
export const color = (value: unknown, fallback: string) =>
  /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : fallback;
export const size = (value: unknown, fallback: number, max = 96) =>
  Math.min(max, Math.max(0, Number.isFinite(Number(value)) ? Number(value) : fallback));
export const font = (value: unknown) => (fonts.includes(String(value)) ? String(value) : fonts[0]);
export const cleanHtml = (value: unknown) =>
  sanitizeHtml(String(value ?? ''), {
    allowedTags: [
      'p',
      'br',
      'strong',
      'b',
      'em',
      'i',
      'u',
      's',
      'ul',
      'ol',
      'li',
      'a',
      'h2',
      'h3',
      'blockquote',
      'code',
      'pre',
      'hr',
    ],
    allowedAttributes: { a: ['href', 'title'] },
    allowedSchemes: ['https', 'http', 'mailto'],
    allowProtocolRelative: false,
  });
export function typography(v: JsonObject) {
  const format =
    v.format && typeof v.format === 'object' && !Array.isArray(v.format) ? v.format : {};
  return {
    weight: ['300', '400', '500', '600', '700'].includes(String(format.weight))
      ? String(format.weight)
      : '400',
    style: format.italic ? 'italic' : 'normal',
    decoration:
      [format.underline ? 'underline' : '', format.strike ? 'line-through' : '']
        .filter(Boolean)
        .join(' ') || 'none',
  };
}
export const textAttributes = (v: JsonObject) =>
  `color="${color(v.foreground, '#18181b')}" font-family="${escapeEmail(font(v.fontFamily))}" font-size="${size(v.fontSize, 16)}px" font-weight="${typography(v).weight}" font-style="${typography(v).style}" text-decoration="${typography(v).decoration}" align="${['left', 'center', 'right'].includes(String(v.align)) ? v.align : 'left'}"`;
export const sectionAttributes = (v: JsonObject) =>
  `padding="${size(v.padding, 12)}px 24px" ${v.background ? `background-color="${color(v.background, '#ffffff')}"` : ''} border="${size(v.borderWidth, 0, 20)}px solid ${color(v.borderColor, '#e4e4e7')}" border-radius="${size(v.borderRadius, 0)}px"`;
export const canvasStyle = (v: JsonObject): CSSProperties => ({
  display: 'block',
  color: color(v.foreground, '#18181b'),
  backgroundColor: color(v.background, 'transparent'),
  fontFamily: font(v.fontFamily),
  fontSize: size(v.fontSize, 16),
  fontWeight: Number(typography(v).weight),
  fontStyle: typography(v).style,
  textDecoration: typography(v).decoration,
  textAlign: ['left', 'center', 'right'].includes(String(v.align))
    ? (v.align as 'left' | 'center' | 'right')
    : 'left',
  border: `${size(v.borderWidth, 0, 20)}px solid ${color(v.borderColor, '#e4e4e7')}`,
  borderRadius: size(v.borderRadius, 0),
  padding: `${size(v.padding, 12)}px 24px`,
});
