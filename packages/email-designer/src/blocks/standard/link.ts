import { block, section, esc, url } from '../block.js';
import { textAttributes, color } from '../style.js';
export default block(
  'link',
  { text: 'Read more', href: 'https://example.com', foreground: '#4f46e5' },
  [{ key: 'text' }, { key: 'href' }],
  (v, column) =>
    section(
      `<mj-text ${textAttributes(v)}><a href="${url(v.href)}" style="color:${color(v.foreground, '#4f46e5')}">${esc(v.text)}</a></mj-text>`,
      v,
      column,
    ),
);
