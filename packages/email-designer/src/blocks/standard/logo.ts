import { block, section, esc, url } from '../block.js';
export default block(
  'logo',
  { variant: '', src: '', alt: 'Logo', width: 160, href: '' },
  [{ key: 'variant' }, { key: 'href' }],
  (v, column) =>
    section(
      url(v.src)
        ? `<mj-image src="${url(v.src)}" alt="${esc(v.alt)}" width="${Math.min(640, Math.max(16, Number(v.width) || 160))}px"${url(v.href) ? ` href="${url(v.href)}"` : ''}/>`
        : `<mj-text>${esc(v.alt)}</mj-text>`,
      v,
      column,
    ),
);
