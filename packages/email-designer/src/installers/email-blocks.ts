import { defineInstaller } from '@bitakit/core';
import { addTo } from '../catalog.js';

/** Every plugin's `contributions/email-blocks/<name>` becomes a block of the designer. */
export default defineInstaller<'email-blocks'>(addTo('blocks') as never);
