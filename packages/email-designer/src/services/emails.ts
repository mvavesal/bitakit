import { defineService } from '@bitakit/core';
import type { EmailData, EmailDocumentKind, EmailRecord, EmailVersion } from '../store.js';

type At = { kind: EmailDocumentKind; id: string; locale: string };
/** The plugin's exposed operations as the screens call them (`email-designer.emails`). */
export type EmailsApi = {
  list(query: {
    kind: EmailDocumentKind;
    q?: string;
    locale?: string;
    page?: number;
    pageSize?: number;
    sort?: 'title' | '-title' | 'updatedAt' | '-updatedAt';
  }): Promise<{ items: EmailRecord[]; total: number }>;
  /** Without `locale`: the plugin's default language; the record says which it is. */
  get(at: Omit<At, 'locale'> & { locale?: string }): Promise<EmailRecord>;
  history(at: At): Promise<EmailVersion[]>;
  /** Without `locale` the document gets the plugin's default language. */
  create(input: {
    kind: EmailDocumentKind;
    data: EmailData;
    locale?: string;
    documentId?: string;
  }): Promise<EmailRecord>;
  save(input: At & { version: number; data: EmailData }): Promise<EmailRecord>;
  restore(input: At & { version: number; revision: number }): Promise<EmailRecord>;
  publish(input: At & { version: number; published?: boolean }): Promise<EmailRecord>;
  archive(input: At & { version: number }): Promise<void>;
  /** The designed email (`payload`: the document as JSON text) as HTML, exactly as the server sends it. */
  preview(input: { payload: string; values?: Record<string, unknown> }): Promise<{ html: string }>;
  send(input: {
    template: string;
    locale: string;
    values?: Record<string, unknown>;
    to: string[];
  }): Promise<{ subject: string; messages: number }>;
};
type Operations = { documents: Omit<EmailsApi, 'preview' | 'send'> } & Pick<
  EmailsApi,
  'preview' | 'send'
>;

export default defineService(({ remote }): EmailsApi => {
  const api = (): Operations => {
    const found = (remote as unknown as Record<string, Operations | undefined>)['email-designer'];
    if (!found?.documents)
      throw new Error(
        "The email designer's operations are not published: add 'email-designer.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    list: (query) => api().documents.list(query),
    get: (at) => api().documents.get(at),
    history: (at) => api().documents.history(at),
    create: (input) => api().documents.create(input),
    save: (input) => api().documents.save(input),
    restore: (input) => api().documents.restore(input),
    publish: (input) => api().documents.publish(input),
    archive: (input) => api().documents.archive(input),
    preview: (input) => api().preview(input),
    send: (input) => api().send(input),
  };
});
