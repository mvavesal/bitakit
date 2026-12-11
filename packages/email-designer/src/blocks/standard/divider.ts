import { color } from '../style.js';
import { block, section, esc, url } from '../block.js';
export default block('divider', {}, [], (v, column) =>
  section(
    `<mj-divider border-color="${color(v.borderColor, '#e4e4e7')}" border-width="1px"/>`,
    v,
    column,
  ),
);
