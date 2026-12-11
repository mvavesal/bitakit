import { defineInstaller } from '@bitakit/core';
import { installInto } from '../install.js';

/** Every plugin's `contributions/inspector-validators/<name>` joins the registry. */
export default defineInstaller<'inspector-validators'>(installInto('validators'));
