import { createHash, randomUUID } from 'node:crypto';
import { getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import {
  cleanFileName,
  fileLimits,
  imageSize,
  sniffMime,
  type StorageDriver,
  type StorageProviderDefinition,
  type StoredFileView,
} from '../../index.js';

// The files of each organization. A request's rows are its organization's: the database keeps
// organizations apart (`@@owner` in the model file). The bytes lie with a storage provider under
// a key the server builds; a file's type is read from its bytes, never from what a client says.

type Row = {
  id: string;
  ownerId: string;
  name: string;
  mime: string;
  size: number;
  checksum: string;
  width: number | null;
  height: number | null;
  storage: string;
  key: string;
  createdById: string;
  createdAt: Date;
  removedAt: Date | null;
};
type Rows = {
  findMany(args: object): Promise<Row[]>;
  findFirst(args: object): Promise<Row | null>;
  count(args: object): Promise<number>;
  create(args: { data: object }): Promise<Row>;
  updateMany(args: { where: object; data: object }): Promise<{ count: number }>;
};
const rowsOf = (db: unknown) => (db as { storedFile: Rows }).storedFile;

/**
 * A refused request of a person, as an operation answers it. `reason`: `FILE_NOT_FOUND`,
 * `FILE_TOO_LARGE`, `FILE_TYPE`, `FILE_EMPTY`, `FILE_STORAGE`.
 */
export class FileError extends OperationError {
  constructor(code: 'NOT_FOUND' | 'TOO_LARGE' | 'TYPE' | 'EMPTY' | 'STORAGE', message: string) {
    super(
      code === 'NOT_FOUND'
        ? 'NOT_FOUND'
        : code === 'TOO_LARGE'
          ? 'PAYLOAD_TOO_LARGE'
          : code === 'STORAGE'
            ? 'SERVICE_UNAVAILABLE'
            : 'BAD_REQUEST',
      message,
      { reason: `FILE_${code}` },
    );
    this.name = 'FileError';
  }
}
/** The provider files go to when the app chose none. */
export const defaultProvider = 'files.local';

const view = (row: Row): StoredFileView => ({
  id: row.id,
  name: row.name,
  mime: row.mime,
  size: row.size,
  width: row.width,
  height: row.height,
  checksum: row.checksum,
  createdById: row.createdById,
  createdAt: row.createdAt.toISOString(),
});
/** An owner's id as a key segment: itself when it is plain, a hash of it otherwise. */
const segment = (id: string) =>
  /^[A-Za-z0-9_-]{1,100}$/.test(id) ? id : `h-${createHash('sha256').update(id).digest('hex')}`;

const create = ({ services, config }: ServerServiceContext) => {
  const data = () => getService(services, database);
  const option = <T>(key: string, fallback: T) => config.plugin.get<T>([key], fallback);
  const providers = new Map<string, StorageProviderDefinition>();
  const drivers = new Map<string, StorageDriver>();
  /** The driver of a provider, made once. Only the app's chosen provider has a configuration. */
  const driver = (id: string): StorageDriver => {
    const known = drivers.get(id);
    if (known) return known;
    const definition = providers.get(id);
    if (!definition)
      throw new FileError('STORAGE', `The storage provider "${id}" is not installed.`);
    const chosen = id === option('provider', defaultProvider);
    const raw = chosen ? option<unknown>('config', {}) : {};
    const made = definition.create(definition.config ? definition.config.parse(raw) : raw);
    drivers.set(id, made);
    return made;
  };
  const maxBytes = () => option('maxBytes', fileLimits.maxBytes as number);
  const own = async (ctx: RequestContext, id: string) => {
    const row = ctx.organization
      ? await rowsOf(data().as(ctx)).findFirst({ where: { id, removedAt: null } })
      : null;
    if (!row) throw new FileError('NOT_FOUND', 'This file no longer exists.');
    return row;
  };

  const service = {
    /** Makes a plugin's provider file known (the installer of the file kind calls it). */
    register(id: string, definition: StorageProviderDefinition): () => void {
      if (providers.has(id)) throw new Error(`Duplicate storage provider "${id}".`);
      providers.set(id, definition);
      return () => {
        providers.delete(id);
        drivers.delete(id);
      };
    },
    /** The installed providers and which one new files go to. */
    providers(): { id: string; label: string; chosen: boolean }[] {
      const chosen = option('provider', defaultProvider);
      return [...providers.entries()].map(([id, { label }]) => ({
        id,
        label,
        chosen: id === chosen,
      }));
    },
    /** The largest file the app takes, in bytes. */
    maxBytes,
    /**
     * Keeps a file for the request's organization. The type comes from the bytes; a file whose
     * type cannot be told, or that looks like a page, is refused.
     */
    async put(
      ctx: RequestContext,
      input: { name: string; bytes: Uint8Array },
    ): Promise<StoredFileView> {
      if (!ctx.organization) throw new FileError('NOT_FOUND', 'A file belongs to an organization.');
      const { bytes } = input;
      if (!bytes.byteLength) throw new FileError('EMPTY', 'The file is empty.');
      if (bytes.byteLength > maxBytes())
        throw new FileError(
          'TOO_LARGE',
          `A file may have up to ${Math.floor(maxBytes() / 1024 / 1024)} MB.`,
        );
      const mime = sniffMime(bytes);
      if (!mime) throw new FileError('TYPE', 'This kind of file is not accepted.');
      const id = randomUUID();
      const storage = option('provider', defaultProvider);
      const key = `o/${segment(ctx.organization.id)}/f/${id}`;
      const size = imageSize(bytes, mime);
      const target = driver(storage);
      await target.put(key, bytes, { contentType: mime });
      try {
        const row = await rowsOf(data().as(ctx)).create({
          data: {
            id,
            name: cleanFileName(input.name),
            mime,
            size: bytes.byteLength,
            checksum: createHash('sha256').update(bytes).digest('hex'),
            width: size?.width ?? null,
            height: size?.height ?? null,
            storage,
            key,
            createdById: ctx.user?.id ?? '',
          },
        });
        return view(row);
      } catch (error) {
        await target.delete?.(key).catch(() => {});
        throw error;
      }
    },
    /** One file of the request's organization with its bytes. */
    async read(
      ctx: RequestContext,
      id: string,
    ): Promise<{ file: StoredFileView; body: Uint8Array }> {
      const row = await own(ctx, id);
      const object = await driver(row.storage).get(row.key);
      if (!object) throw new FileError('NOT_FOUND', 'This file no longer exists.');
      return { file: view(row), body: object.body };
    },
    async get(ctx: RequestContext, id: string): Promise<StoredFileView> {
      return view(await own(ctx, id));
    },
    /** The files of the request's organization, newest first. */
    async list(
      ctx: RequestContext,
      input: { page?: number; pageSize?: number } = {},
    ): Promise<{ items: StoredFileView[]; total: number; page: number; pageSize: number }> {
      const page = Math.max(1, Math.floor(input.page ?? 1));
      const pageSize = Math.min(fileLimits.pageSize, Math.max(1, input.pageSize ?? 25));
      if (!ctx.organization) return { items: [], total: 0, page, pageSize };
      const rows = rowsOf(data().as(ctx));
      const where = { removedAt: null };
      const [items, total] = await Promise.all([
        rows.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        rows.count({ where }),
      ]);
      return { items: items.map(view), total, page, pageSize };
    },
    /** Removes a file: its bytes go, its row stays marked as removed. */
    async remove(ctx: RequestContext, id: string): Promise<void> {
      const row = await own(ctx, id);
      await rowsOf(data().as(ctx)).updateMany({ where: { id }, data: { removedAt: new Date() } });
      await driver(row.storage).delete?.(row.key);
    },
    /** Trusted: how much an organization keeps (for a plan's limit). */
    async usage(ownerId: string): Promise<{ files: number; bytes: number }> {
      const rows = await rowsOf(data().trusted).findMany({
        where: { ownerId, removedAt: null },
        select: { size: true },
      });
      return { files: rows.length, bytes: rows.reduce((sum, row) => sum + row.size, 0) };
    },
    /**
     * Trusted: removes the bytes of every file of an organization. Call it before
     * `database.removeOwner`, which removes the rows and cannot know about the bytes.
     */
    async purge(ownerId: string): Promise<number> {
      const rows = await rowsOf(data().trusted).findMany({ where: { ownerId, removedAt: null } });
      for (const row of rows) await driver(row.storage).delete?.(row.key);
      return rows.length;
    },
  };
  return service;
};

export type FileStore = ReturnType<typeof create>;
export default defineService(create, { requires: ['data.database'] });
