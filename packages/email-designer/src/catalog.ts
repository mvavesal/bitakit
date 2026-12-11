import { getService, serviceKey, type ContributionContext } from '@bitakit/core';
import type { EmailBlockDefinition, EmailTemplateDefinition } from './index.js';

/** The blocks and starting emails of an app: the standard ones plus what plugins add by file. */
export type EmailCatalog = { blocks: EmailBlockDefinition[]; templates: EmailTemplateDefinition[] };
export const emailCatalog = serviceKey<EmailCatalog>('email-designer.catalog');

/** Adds one kind's files to the catalog; the same id twice stops the start by name. */
export const addTo =
  <K extends keyof EmailCatalog>(key: K) =>
  (values: readonly EmailCatalog[K][number][], context: ContributionContext) => {
    const target = getService(context.services, emailCatalog)[key] as { id: string }[];
    const added: { id: string }[] = [];
    for (const item of values) {
      if (target.some((other) => other.id === item.id))
        throw new Error(`Duplicate email contribution: ${item.id}`);
      target.push(item);
      added.push(item);
    }
    return () => {
      for (const item of added) {
        const at = target.indexOf(item);
        if (at >= 0) target.splice(at, 1);
      }
    };
  };
