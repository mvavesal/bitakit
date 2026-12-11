import button from './standard/button.js';
import columns from './standard/columns.js';
import divider from './standard/divider.js';
import footer from './standard/footer.js';
import heading from './standard/heading.js';
import image from './standard/image.js';
import link from './standard/link.js';
import list from './standard/list.js';
import logo from './standard/logo.js';
import repeat from './standard/repeat.js';
import richText from './standard/rich-text.js';
import spacer from './standard/spacer.js';
import table from './standard/table.js';
import text from './standard/text.js';
import type { EmailBlockDefinition } from '../index.js';

/**
 * The fourteen blocks every email can use. Their ids (`email-blocks.heading`, …) are written into
 * saved emails, so they never change: an email designed in one app opens in another.
 */
export const standardBlocks: readonly EmailBlockDefinition[] = [
  heading,
  text,
  richText,
  button,
  link,
  image,
  logo,
  list,
  table,
  columns,
  repeat,
  divider,
  spacer,
  footer,
];
export { block, section, esc, url } from './block.js';
