import { getService, serviceKey, type ContributionContext } from '@bitakit/core';
import type { EmailBlockDefinition, EmailTemplateDefinition, EmailBrandStyle } from './index.js';

/** The blocks and starting emails of an app: the standard ones plus what plugins add by file. */
export type EmailCatalog = {
  blocks: EmailBlockDefinition[];
  templates: EmailTemplateDefinition[];
  styles: EmailBrandStyle[];
};
export const emailCatalog = serviceKey<EmailCatalog>('email-designer.catalog');

/** Adds one kind's files to the catalog; the same id twice stops the start by name. */
export const addTo =
  <K extends keyof EmailCatalog>(key: K) =>
  (values: readonly EmailCatalog[K][number][], context: ContributionContext) => {
    const target = getService(context.services, emailCatalog)[key] as { id: string }[];
    const ids = new Set(target.map((item) => item.id));
    for (const item of values) {
      if (ids.has(item.id)) throw new Error(`Duplicate email contribution: ${item.id}`);
      ids.add(item.id);
    }
    const added = [...values];
    target.push(...added);
    return () => {
      for (const item of added) {
        const at = target.indexOf(item);
        if (at >= 0) target.splice(at, 1);
      }
    };
  };
