import { block, section } from '../block.js';
import { cleanHtml, textAttributes } from '../style.js';
export default block(
  'rich-text',
  {
    html: '<p>Your ideas, beautifully presented.</p><ul><li>Start with a clear message</li><li>Make it your own</li></ul>',
  },
  [{ key: 'html', editor: 'email-designer.rich-text' }],
  (v, column) => section(`<mj-text ${textAttributes(v)}>${cleanHtml(v.html)}</mj-text>`, v, column),
);
