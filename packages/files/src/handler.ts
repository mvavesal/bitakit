import {
  crossOrigin,
  isOperationError,
  type FetchHandlerOptions,
  type Server,
} from '@bitakit/core/server';
import { cleanFileName, fileLimits, type StoredFileView } from './index.js';

// The two things a file needs that an operation cannot do: take bytes in and give bytes out.
// The app mounts this in one route file; who is asking is decided by the app's own
// `requestContext`, exactly as for operations (`files.put` and `files.read` run in the server).

/** RFC 6266 Content-Disposition with an ASCII fallback and the UTF-8 name. */
function disposition(kind: 'inline' | 'attachment', filename: string) {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
/** What the app decides about one response; the safety rules stay the package's. */
export type FileResponseOptions = {
  /** Default: inline for images, PDF, audio and video, a download for everything else (SVG included). */
  disposition?: 'inline' | 'attachment';
  /** Default `private, no-cache`. A public file can be cached (`public, max-age=300, must-revalidate`). */
  cacheControl?: string;
  /** May another site embed it (an image on a storefront)? Default: same origin only. */
  crossOrigin?: boolean;
};
/**
 * How a file leaves the app: the stored type (read from the bytes when it was kept), never
 * sniffed again by the browser, a sandboxing policy (no script even if a file were rendered),
 * SVG only as a download, an ETag from the checksum.
 */
export function fileResponse(
  request: Request,
  file: Pick<StoredFileView, 'name' | 'mime' | 'checksum'>,
  body: Uint8Array,
  options: FileResponseOptions = {},
): Response {
  const etag = `"${file.checksum}"`;
  const inline = /^(image\/(png|jpeg|gif|webp|avif)|application\/pdf|audio\/|video\/)/.test(
    file.mime,
  );
  const headers = new Headers({
    'Content-Type': file.mime.startsWith('text/') ? `${file.mime}; charset=utf-8` : file.mime,
    'Content-Disposition': disposition(
      options.disposition ?? (inline ? 'inline' : 'attachment'),
      file.name,
    ),
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    'Cache-Control': options.cacheControl ?? 'private, no-cache',
    ETag: etag,
    'Cross-Origin-Resource-Policy': options.crossOrigin ? 'cross-origin' : 'same-origin',
  });
  if (request.headers.get('if-none-match') === etag)
    return new Response(null, { status: 304, headers });
  headers.set('Content-Length', String(body.byteLength));
  return new Response(request.method === 'HEAD' ? null : (body as BodyInit), {
    status: 200,
    headers,
  });
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
const refused = (status: number, code: string, message: string, reason?: string) =>
  json(status, { error: { code, message, ...(reason ? { reason } : {}) } });
const failed = (error: unknown) => {
  if (!isOperationError(error)) throw error;
  const shown = error.toJSON();
  return json(error.status, { error: shown });
};

/** Reads at most `limit` bytes of a request's body, or null when it is longer. */
async function bodyOf(request: Request, limit: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get('content-length') ?? 0) > limit) return null;
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.byteLength;
  }
  return all;
}

export type FilesHandlerOptions = Pick<FetchHandlerOptions, 'trustedOrigins' | 'origin'> & {
  /** The largest upload in bytes. Default 20 MB; the store's own `maxBytes` applies too. */
  maxBytes?: number;
};
/**
 * The upload and delivery route of the files plugin:
 *
 *     // src/app/api/files/[[...path]]/route.ts
 *     export const { GET, HEAD, POST } = filesHandler(server);
 *
 * `POST <route>`: the body is the file, its name in the header `x-file-name` (URL-encoded); a
 * form (`multipart/form-data`, field `file`) works too. Answers 201 `{ data: file }`.
 * `GET <route>/<id>/<name>`: the file, for a member of its organization.
 */
export function filesHandler(server: Server, options: FilesHandlerOptions = {}) {
  const origins = crossOrigin(options, 'filesHandler');
  const limit = options.maxBytes ?? fileLimits.maxBytes;
  const GET = async (request: Request): Promise<Response> => {
    // The id is the last path part that looks like one; the name after it is for people.
    const parts = new URL(request.url).pathname.split('/').filter(Boolean);
    const id = parts.reverse().find((part) => /^[0-9a-f-]{36}$/i.test(part));
    if (!id) return refused(404, 'NOT_FOUND', 'This file no longer exists.');
    try {
      const found = (await server.call('files.read', { id }, request, { exposedOnly: false })) as {
        file: StoredFileView;
        body: Uint8Array;
      };
      return fileResponse(request, found.file, found.body);
    } catch (error) {
      return failed(error);
    }
  };
  const POST = async (request: Request): Promise<Response> => {
    if (!origins.allowed(request))
      return refused(403, 'FORBIDDEN', 'This request did not come from the app.');
    try {
      let name = decodeURIComponent(request.headers.get('x-file-name') ?? '');
      let bytes: Uint8Array | null;
      if ((request.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
        // A form is read whole before its size is known: the header is the only early check.
        if (Number(request.headers.get('content-length') ?? 0) > limit + 64 * 1024) bytes = null;
        else {
          const part = (await request.formData()).get('file');
          if (!(part instanceof Blob))
            return refused(400, 'BAD_REQUEST', 'The form has no field "file".');
          name ||= (part as File).name ?? '';
          bytes = part.size > limit ? null : new Uint8Array(await part.arrayBuffer());
        }
      } else bytes = await bodyOf(request, limit);
      if (!bytes)
        return refused(413, 'PAYLOAD_TOO_LARGE', 'The file is too large.', 'FILE_TOO_LARGE');
      const file = await server.call('files.put', { name: cleanFileName(name), bytes }, request, {
        exposedOnly: false,
      });
      return json(201, { data: file });
    } catch (error) {
      if (error instanceof URIError)
        return refused(400, 'BAD_REQUEST', 'The file name is not readable.');
      return failed(error);
    }
  };
  return { GET, HEAD: GET, POST };
}
