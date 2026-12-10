import { block, section, esc } from '../block.js';
import { textAttributes } from '../style.js';
export default block(
  'footer',
  { text: '{{workspace.name}} · Built around your ideas', fontSize: 12, foreground: '#71717a' },
  [{ key: 'text', multiline: true }],
  (v, column) => section(`<mj-text ${textAttributes(v)}>${esc(v.text)}</mj-text>`, v, column),
);
