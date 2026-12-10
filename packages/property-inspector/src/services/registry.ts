import { defineService } from '@bitakit/core';
import { createDefaultInspectorRegistry } from '../react/context.js';

/**
 * The one registry of an app: the built-in editors plus what plugins add by file. A switched-off
 * plugin's parts leave again, so its editors fall back to compatible defaults and stored values stay.
 */
export default defineService(() => createDefaultInspectorRegistry());
