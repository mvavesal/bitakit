import { defineService } from '@bitakit/core';
import { standardBlocks } from '../blocks/index.js';
import { standardTemplates } from '../templates/index.js';
import type { EmailCatalog } from '../catalog.js';

export default defineService(
  (): EmailCatalog => ({
    styles: [],
    blocks: [...standardBlocks],
    templates: [...standardTemplates],
  }),
);
