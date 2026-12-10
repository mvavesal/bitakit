// The storage contract of the designer: everything its code needs from the place that keeps emails,
// the pieces they share and their looks – with versions, languages and publishing. This package
// brings a store on its own two tables (server/services/documents.ts); an app that already keeps
// documents elsewhere fills the same contract from there and uses the rest unchanged.
// `Who` is the caller as that place knows it (a request context here).

/** The three kinds of documents. */
export const emailDocumentKinds = ['email-templates', 'email-components', 'email-styles'] as const;
export type EmailDocumentKind = (typeof emailDocumentKinds)[number];
/** `name`, `description`, `icon`, `category` and `payload` (the designed email, as JSON text). */
export type EmailData = Record<string, unknown>;
/** One document in one language: the working copy. */
export type EmailRecord = {
  documentId: string;
  type: string;
  locale: string;
  /** Grows with every change; a write names the one it read, so nobody overwrites another. */
  version: number;
  /** The number of the working copy in the history. */
  revision: number;
  /** Which entry of the history is the published one; null while unpublished. */
  publishedRevision: number | null;
  publishedAt: string | null;
  archivedAt: string | null;
  data: EmailData;
};
/** One entry of a document's history. */
export type EmailVersion = {
  revision: number;
  action: string;
  authorId: string;
  createdAt: string;
  data: EmailData;
  restoredFrom: number | null;
};
export type EmailDocumentQuery = {
  page?: number;
  pageSize?: number;
  /** Left out: the default language. */
  locale?: string;
  q?: string;
  sort?: string;
};
export type EmailDocumentStore<Who> = {
  list(
    who: Who,
    kind: EmailDocumentKind,
    query?: EmailDocumentQuery,
  ): Promise<{ items: EmailRecord[]; total: number }>;
  get(who: Who, kind: EmailDocumentKind, id: string, locale: string): Promise<EmailRecord>;
  /** Newest first. */
  history(who: Who, kind: EmailDocumentKind, id: string, locale: string): Promise<EmailVersion[]>;
  /** A new document, or with `documentId` a further language of an existing one. */
  create(
    who: Who,
    kind: EmailDocumentKind,
    input: { locale: string; data: EmailData; documentId?: string },
  ): Promise<EmailRecord>;
  save(
    who: Who,
    kind: EmailDocumentKind,
    id: string,
    locale: string,
    input: { expectedVersion: number; data: EmailData },
  ): Promise<EmailRecord>;
  restore(
    who: Who,
    kind: EmailDocumentKind,
    id: string,
    locale: string,
    input: { expectedVersion: number; revision: number },
  ): Promise<EmailRecord>;
  publish(
    who: Who,
    kind: EmailDocumentKind,
    id: string,
    locale: string,
    version: number,
  ): Promise<EmailRecord>;
  unpublish(
    who: Who,
    kind: EmailDocumentKind,
    id: string,
    locale: string,
    version: number,
  ): Promise<EmailRecord>;
  archive(
    who: Who,
    kind: EmailDocumentKind,
    id: string,
    locale: string,
    version: number,
  ): Promise<void>;
};

/** What the email code refuses with, wherever it runs; the host turns it into its own error. */
export class EmailError extends Error {
  constructor(
    readonly code: 'NOT_FOUND' | 'NOT_PUBLISHED' | 'VALIDATION' | 'CONFLICT' | 'MAIL_FAILED',
    message: string,
  ) {
    super(message);
    this.name = 'EmailError';
  }
  /** The HTTP status that fits the refusal. */
  get status(): 400 | 404 | 409 | 502 {
    const statuses = {
      NOT_FOUND: 404,
      NOT_PUBLISHED: 409,
      VALIDATION: 400,
      CONFLICT: 409,
      MAIL_FAILED: 502,
    } as const;
    return statuses[this.code];
  }
}
