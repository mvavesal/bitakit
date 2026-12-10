import { block, section, esc, url } from '../block.js';
import { textAttributes, color, size } from '../style.js';
export default block(
  'button',
  {
    text: 'Explore your workspace',
    href: 'https://example.com',
    color: '#4f46e5',
    foreground: '#ffffff',
  },
  [{ key: 'text' }, { key: 'href' }, { key: 'color', type: 'color' }],
  (v, column) =>
    section(
      `<mj-button ${textAttributes(v)} href="${url(v.href)}" background-color="${color(v.color, '#4f46e5')}" border-radius="${size(v.borderRadius, 0)}px">${esc(v.text)}</mj-button>`,
      v,
      column,
    ),
);
