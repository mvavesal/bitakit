import { filesHandler } from '@bitakit/files/handler';
import { server } from '@/bitakit.gen.server';

/** Uploads and downloads: a file's bytes travel here, not through operations. */
export const { GET, HEAD, POST } = filesHandler(server);
