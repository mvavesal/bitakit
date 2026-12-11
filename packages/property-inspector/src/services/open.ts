import { defineService } from '@bitakit/core';
import { createOpenInspectors } from '../core/open.js';

/** The inspectors on screen right now, for helpers outside them (an assistant, a shortcut). */
export default defineService(() => createOpenInspectors());
