import { block, esc } from '../block.js';
import { sectionAttributes, textAttributes } from '../style.js';
// Repeat (2026-11-11, user: „loops … several products … 2-3 columns … flowing … list of users, list of products“): a container
// with one list of blocks – the item – drawn once per entry of the list the sender passes (`list`, e.g. products); inside it
// `{{item.name}}` stands for the current entry (packages/email-designer/repeat.ts). Layout: one item per row, or a grid of two
// or three per row that flows into the next rows (mail apps know no flowing layout, so the rows are built here). Without
// entries it shows `emptyText` or nothing.
const definition = block(
  'repeat',
  { list: 'products', layout: 'grid', perRow: '2', sample: 3, emptyText: '' },
  [
    { key: 'list' },
    { key: 'layout', choices: ['list', 'grid'] },
    { key: 'perRow', choices: ['2', '3'] },
    { key: 'sample', type: 'number' },
    { key: 'emptyText' },
  ],
  (v) =>
    `<mj-section ${sectionAttributes(v)}><mj-column><mj-text ${textAttributes(v)}>${esc(v.emptyText)}</mj-text></mj-column></mj-section>`,
);
export default {
  ...definition,
  container: true,
  repeat: true,
  renderColumns: (values: Parameters<typeof definition.render>[0], items: string[]) => {
    if (!items.length)
      return String(values.emptyText ?? '').trim() ? definition.render(values) : '';
    const per = values.layout === 'grid' ? (Number(values.perRow) === 3 ? 3 : 2) : 1;
    const rows: string[][] = [];
    for (let at = 0; at < items.length; at += per) rows.push(items.slice(at, at + per));
    return rows
      .map(
        (row) =>
          `<mj-section ${sectionAttributes(values)}>${Array.from({ length: per }, (_, index) => `<mj-column width="${100 / per}%">${row[index] || '<mj-spacer height="1px"/>'}</mj-column>`).join('')}</mj-section>`,
      )
      .join('');
  },
};
