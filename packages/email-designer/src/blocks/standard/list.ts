import { block, section } from '../block.js';
import { listSchema, rowsHtml } from '../rows.js';
export default block(
  'list',
  {
    orientation: 'vertical',
    rows: [
      { id: 'item-1', label: 'Made for your team' },
      { id: 'item-2', label: 'Ready for your next idea' },
    ],
  },
  [
    { key: 'orientation', choices: ['vertical', 'horizontal'] },
    { key: 'rows', schema: listSchema, template: { label: '' } },
  ],
  (v, column) => section(rowsHtml(v, false), v, column),
);
