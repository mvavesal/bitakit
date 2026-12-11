import { block, section, esc, url } from '../block.js';
export default block('spacer', { height: 24 }, [{ key: 'height', type: 'number' }], (v, column) =>
  section(`<mj-spacer height="${Math.min(96, Math.max(0, Number(v.height) || 0))}px"/>`, v, column),
);
