import { expandContributions, serviceKey, type DiscoveredFile } from '@bitakit/core';
import type { FileStore } from './server/services/store.js';

export type { FileStore } from './server/services/store.js';
export { imageSize, sniffMime } from './sniff.js';
/** The files of the app: `getService(services, files).put(ctx, { name, bytes })`. */
export const files = serviceKey<FileStore>('files.store');
/** The permission that removes an organization's files. */
export const manageFiles = { files: ['manage'] } as const;

export type StoredObject = { body: Uint8Array; size: number };
/** One place files are kept. Keys are built by the server only; a driver refuses anything else. */
export type StorageDriver = {
  /** Writes an object once: an existing key is an error, never overwritten. */
  put(key: string, body: Uint8Array, input: { contentType: string }): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete?(key: string): Promise<void>;
};
export type StorageProviderDefinition<Config = unknown> = {
  kind: 'storage-provider';
  label: string;
  description?: string;
  /** Checks the provider's configuration (from the app's config, never from a request). */
  config?: { parse(value: unknown): Config };
  create(config: Config): StorageDriver;
};
/**
 * A place files can be kept: `<plugin>/server/contributions/storage-providers/<name>.ts`. Its
 * name is `<plugin>.<name>`. The app picks one in `bitakit.config.ts`:
 * `configOverrides: { files: { provider: 'files.local', config: { directory: '.data/files' } } }`.
 */
export function defineStorageProvider<Config>(
  provider: Omit<StorageProviderDefinition<Config>, 'kind'>,
): StorageProviderDefinition<Config> {
  return { ...provider, kind: 'storage-provider' };
}
/** Keys are server-built: segments of [A-Za-z0-9_-], separated by single slashes. */
export function assertStorageKey(key: string): string {
  if (key.length > 400 || !/^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*$/.test(key))
    throw new Error('Invalid storage key.');
  return key;
}

export type DiscoveredStorageProvider = { id: string; definition: StorageProviderDefinition };
const isProvider = (value: unknown) =>
  !!value && typeof value === 'object' && 'kind' in value && value.kind === 'storage-provider';
export function discoverStorageProviders(
  found: readonly DiscoveredFile[],
  module = '',
): DiscoveredStorageProvider[] {
  return expandContributions(found, isProvider).map(({ value, path }) => ({
    id: [module, ...path].filter(Boolean).join('.'),
    definition: value as StorageProviderDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'storage-providers': DiscoveredStorageProvider;
  }
}

/** A file as the people of its organization see it. Where its bytes lie is never part of it. */
export type StoredFileView = {
  id: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
  checksum: string;
  createdById: string;
  createdAt: string;
};
export const fileLimits = { name: 200, maxBytes: 20 * 1024 * 1024, pageSize: 100 } as const;
/** A file name as it is kept: its last path part, without control characters. */
export function cleanFileName(input: unknown): string {
  const name = String(input ?? '')
    .split(/[\\/]/)
    .pop()!
    .replace(/[\u0000-\u001f\u007f]+/g, '')
    .trim()
    .slice(0, fileLimits.name);
  return name && name !== '.' && name !== '..' ? name : 'file';
}
