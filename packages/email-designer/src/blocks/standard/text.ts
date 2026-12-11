import { block, section, esc } from '../block.js';
import { textAttributes } from '../style.js';
export default block(
  'text',
  { text: 'Hello {{customer.name}},\nYour next chapter starts here.' },
  [{ key: 'text', multiline: true }],
  (v, column) =>
    section(
      `<mj-text ${textAttributes(v)}>${esc(v.text).replace(/\n/g, '<br/>')}</mj-text>`,
      v,
      column,
    ),
);
