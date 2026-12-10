import { block, esc } from '../block.js';
import { textAttributes, sectionAttributes } from '../style.js';
const definition = block(
  'columns',
  { columnCount: '2', left: 'Made for your team', right: 'Ready for what is next' },
  [{ key: 'columnCount', choices: ['2', '3'] }],
  (v) =>
    `<mj-section ${sectionAttributes(v)}><mj-column><mj-text ${textAttributes(v)}>${esc(v.left)}</mj-text></mj-column><mj-column><mj-text ${textAttributes(v)}>${esc(v.right)}</mj-text></mj-column></mj-section>`,
);
export default {
  ...definition,
  container: true,
  renderColumns: (values: Parameters<typeof definition.render>[0], columns: string[]) =>
    `<mj-section ${sectionAttributes(values)}>${columns.map((html) => `<mj-column width="${100 / columns.length}%">${html || '<mj-spacer height="24px"/>'}</mj-column>`).join('')}</mj-section>`,
};
