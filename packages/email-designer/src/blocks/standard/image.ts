import { block, section, esc, url } from '../block.js';
export default block(
  'image',
  { src: '', alt: 'Image description', href: '' },
  [{ key: 'src', editor: 'email-designer.asset' }, { key: 'alt' }, { key: 'href' }],
  (v, column) =>
    section(
      url(v.src)
        ? `<mj-image src="${url(v.src)}" alt="${esc(v.alt)}"${url(v.href) ? ` href="${url(v.href)}"` : ''}/>`
        : `<mj-text>${esc(v.alt)}</mj-text>`,
      v,
      column,
    ),
);
