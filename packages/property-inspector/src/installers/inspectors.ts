import { defineInstaller } from '@bitakit/core';
import { installInto } from '../install.js';

/** Every plugin's `contributions/inspectors/<name>` joins the registry. */
export default defineInstaller<'inspectors'>(installInto('descriptors'));
