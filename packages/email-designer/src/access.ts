import { serviceKey } from '@bitakit/core';
import type { EmailDocuments } from './server/services/documents.js';

/** The store on this package's own tables (`server/services/documents.ts`). */
export const emailDocuments = serviceKey<EmailDocuments>('email-designer.documents');
export const readEmails = { emails: ['read'] } as const;
export const editEmails = { emails: ['edit'] } as const;
export const publishEmails = { emails: ['publish'] } as const;
export const sendEmails = { emails: ['send'] } as const;
