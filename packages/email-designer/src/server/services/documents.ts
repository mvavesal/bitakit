import { randomUUID } from 'node:crypto';
import { getService, type RequestContext, type ServiceContext } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import {
  EmailError,
  type EmailData,
  type EmailDocumentKind,
  type EmailDocumentQuery,
  type EmailDocumentStore,
  type EmailRecord,
  type EmailVersion,
} from '../../store.js';

// The designer's own store. A request's rows are its organization's: the database keeps
// organizations apart (`@@owner` in the model file). A change first writes its history entry and
// then moves the working copy on, guarded by the version the caller read – so the working copy
// never names an entry that does not exist, and two people never overwrite each other.

type Row = {
  id: string;
  kind: string;
  documentId: string;
  locale: string;
  name: string;
  data: unknown;
  version: number;
  revision: number;
  publishedRevision: number | null;
  publishedAt: Date | null;
  archivedAt: Date | null;
};
type VersionRow = {
  id: string;
  revision: number;
  action: string;
  data: unknown;
  authorId: string;
  restoredFrom: number | null;
  createdAt: Date;
};
type Table<T> = {
  findMany(args: object): Promise<T[]>;
  findFirst(args: object): Promise<T | null>;
  count(args: object): Promise<number>;
  create(args: { data: object }): Promise<T>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
  deleteMany(args: { where: object }): Promise<{ count: number }>;
};
type Db = { emailDocument: Table<Row>; emailDocumentVersion: Table<VersionRow> };

const dataOf = (value: unknown): EmailData =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as EmailData) : {};
const record = (row: Row): EmailRecord => ({
  documentId: row.documentId,
  type: row.kind,
  locale: row.locale,
  version: row.version,
  revision: row.revision,
  publishedRevision: row.publishedRevision,
  publishedAt: row.publishedAt?.toISOString() ?? null,
  archivedAt: row.archivedAt?.toISOString() ?? null,
  data: dataOf(row.data),
});
const nameOf = (data: EmailData) => (typeof data.name === 'string' ? data.name.slice(0, 200) : '');
const sorts: Record<string, object> = {
  title: { name: 'asc' },
  '-title': { name: 'desc' },
  updatedAt: { updatedAt: 'asc' },
  '-updatedAt': { updatedAt: 'desc' },
};
/** A document's data may not grow without end: 512 KB as JSON. */
const maxBytes = 512_000;

function create({ services, config }: ServiceContext) {
  const data = () => getService(services, database);
  /** The language a list without one means (`configOverrides['email-designer'].defaultLocale`). */
  const defaultLocale = () => config.plugin.get<string>(['defaultLocale'], 'en');
  const open = (ctx: RequestContext) => {
    if (!ctx.organization) throw new EmailError('VALIDATION', 'Emails belong to an organization.');
    return data().as(ctx) as unknown as Db;
  };
  const checked = (value: EmailData) => {
    if (JSON.stringify(value).length > maxBytes)
      throw new EmailError('VALIDATION', 'The document is too large.');
    return value;
  };
  async function found(db: Db, kind: EmailDocumentKind, id: string, locale: string) {
    const row = await db.emailDocument.findFirst({
      where: { kind, documentId: id, locale, archivedAt: null },
    });
    if (!row) throw new EmailError('NOT_FOUND', 'This document does not exist in this language.');
    return row;
  }
  /** Moves the working copy on, if it still is the version the caller read. */
  async function move(db: Db, row: Row, expected: number, values: object): Promise<EmailRecord> {
    if (row.version !== expected) throw changed();
    const done = await db.emailDocument.updateMany({
      where: { id: row.id, version: expected },
      data: { ...values, version: expected + 1 },
    });
    if (!done.count) throw changed();
    return record((await db.emailDocument.findFirst({ where: { id: row.id } })) ?? row);
  }
  const changed = () =>
    new EmailError('CONFLICT', 'Someone changed this document in the meantime. Load it again.');
  /** One more history entry and the working copy on it; nothing stays behind when the guard fails. */
  async function write(
    ctx: RequestContext,
    db: Db,
    row: Row,
    expected: number,
    value: EmailData,
    action: 'updated' | 'restored',
    restoredFrom: number | null = null,
  ) {
    if (row.version !== expected) throw changed();
    const revision = row.revision + 1;
    const author = ctx.user?.id ?? '';
    let entry: VersionRow;
    try {
      entry = await db.emailDocumentVersion.create({
        data: {
          documentRowId: row.id,
          revision,
          action,
          data: value,
          authorId: author,
          restoredFrom,
        },
      });
    } catch {
      throw changed(); // another writer took this number first
    }
    try {
      return await move(db, row, expected, {
        data: value,
        name: nameOf(value),
        revision,
        updatedById: author,
      });
    } catch (error) {
      await db.emailDocumentVersion.deleteMany({ where: { id: entry.id } });
      throw error;
    }
  }

  const store: EmailDocumentStore<RequestContext> = {
    async list(ctx, kind, query: EmailDocumentQuery = {}) {
      const db = open(ctx);
      const pageSize = Math.min(Math.max(Math.trunc(query.pageSize ?? 20), 1), 100);
      const page = Math.max(Math.trunc(query.page ?? 1), 1);
      const where = {
        kind,
        archivedAt: null,
        locale: query.locale ?? defaultLocale(),
        ...(query.q?.trim() ? { name: { contains: query.q.trim() } } : {}),
      };
      const [rows, total] = await Promise.all([
        db.emailDocument.findMany({
          where,
          orderBy: sorts[query.sort ?? ''] ?? sorts['-updatedAt'],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        db.emailDocument.count({ where }),
      ]);
      return { items: rows.map(record), total };
    },
    async get(ctx, kind, id, locale) {
      return record(await found(open(ctx), kind, id, locale));
    },
    async history(ctx, kind, id, locale) {
      const db = open(ctx);
      const row = await found(db, kind, id, locale);
      const rows = await db.emailDocumentVersion.findMany({
        where: { documentRowId: row.id },
        orderBy: { revision: 'desc' },
        take: 200,
      });
      return rows.map(
        (entry): EmailVersion => ({
          revision: entry.revision,
          action: entry.action,
          authorId: entry.authorId,
          createdAt: entry.createdAt.toISOString(),
          data: dataOf(entry.data),
          restoredFrom: entry.restoredFrom,
        }),
      );
    },
    async create(ctx, kind, input) {
      const db = open(ctx);
      const value = checked(input.data);
      const author = ctx.user?.id ?? '';
      if (input.documentId) {
        // A further language: the document must exist, this language must not.
        const other = await db.emailDocument.findFirst({
          where: { kind, documentId: input.documentId },
        });
        if (!other) throw new EmailError('NOT_FOUND', 'This document does not exist.');
        const same = await db.emailDocument.findFirst({
          where: { kind, documentId: input.documentId, locale: input.locale },
        });
        if (same) throw new EmailError('CONFLICT', 'This document already has this language.');
      }
      const row = await db.emailDocument.create({
        data: {
          kind,
          documentId: input.documentId ?? randomUUID(),
          locale: input.locale,
          name: nameOf(value),
          data: value,
          createdById: author,
          updatedById: author,
        },
      });
      await db.emailDocumentVersion.create({
        data: {
          documentRowId: row.id,
          revision: 1,
          action: 'created',
          data: value,
          authorId: author,
        },
      });
      return record(row);
    },
    async save(ctx, kind, id, locale, input) {
      const db = open(ctx);
      return write(
        ctx,
        db,
        await found(db, kind, id, locale),
        input.expectedVersion,
        checked(input.data),
        'updated',
      );
    },
    async restore(ctx, kind, id, locale, input) {
      const db = open(ctx);
      const row = await found(db, kind, id, locale);
      const entry = await db.emailDocumentVersion.findFirst({
        where: { documentRowId: row.id, revision: input.revision },
      });
      if (!entry) throw new EmailError('NOT_FOUND', 'This version does not exist.');
      return write(
        ctx,
        db,
        row,
        input.expectedVersion,
        dataOf(entry.data),
        'restored',
        entry.revision,
      );
    },
    async publish(ctx, kind, id, locale, version) {
      const db = open(ctx);
      const row = await found(db, kind, id, locale);
      return move(db, row, version, { publishedRevision: row.revision, publishedAt: new Date() });
    },
    async unpublish(ctx, kind, id, locale, version) {
      const db = open(ctx);
      return move(db, await found(db, kind, id, locale), version, {
        publishedRevision: null,
        publishedAt: null,
      });
    },
    async archive(ctx, kind, id, locale, version) {
      const db = open(ctx);
      await move(db, await found(db, kind, id, locale), version, { archivedAt: new Date() });
    },
  };
  // `defaultLocale` is beside the contract: the language a new document gets when the caller names none.
  return { ...store, defaultLocale };
}

export type EmailDocuments = ReturnType<typeof create>;
export default defineService(create as never, {
  requires: ['data.database'],
}) as ReturnType<typeof defineService<EmailDocuments>>;
