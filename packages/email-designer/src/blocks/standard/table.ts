import { block, section } from '../block.js';
import { rowSchema, rowsHtml } from '../rows.js';
export default block(
  'table',
  {
    labelHeader: 'Item',
    valueHeader: 'Details',
    rows: [
      { id: 'row-1', label: 'Plan', value: 'Team' },
      { id: 'row-2', label: 'Billing', value: 'Monthly' },
    ],
  },
  [
    { key: 'labelHeader' },
    { key: 'valueHeader' },
    { key: 'rows', schema: rowSchema, template: { label: '', value: '' } },
  ],
  (v, column) => section(rowsHtml(v, true), v, column),
);
