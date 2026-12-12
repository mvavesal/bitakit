import { block, section, esc } from '../block.js';
import { textAttributes } from '../style.js';
export default block(
  'heading',
  { text: 'Welcome to {{organization.name}}', fontSize: 30 },
  [{ key: 'text' }],
  (v, column) => section(`<mj-text ${textAttributes(v)}>${esc(v.text)}</mj-text>`, v, column),
);
