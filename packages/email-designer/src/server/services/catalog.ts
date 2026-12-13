import { defineService } from '@bitakit/core/server';
import { standardBlocks } from '../../blocks/index.js';
import type { EmailCatalog } from '../../catalog.js';

/** The server receives shared block definitions for preview, rendering and delivery. */
export default defineService(
  (): EmailCatalog => ({ blocks: [...standardBlocks], templates: [], styles: [] }),
);
