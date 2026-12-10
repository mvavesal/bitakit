import celebration from './celebration.js';
import editorial from './editorial.js';
import minimal from './minimal.js';
import product from './product.js';
import receipt from './receipt.js';
import welcome from './welcome.js';
import type { EmailTemplateDefinition } from '../index.js';

/** The six emails a person can start from. */
export const standardTemplates: readonly EmailTemplateDefinition[] = [
  welcome,
  minimal,
  product,
  receipt,
  editorial,
  celebration,
];
