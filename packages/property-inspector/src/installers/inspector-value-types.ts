import { defineInstaller } from '@bitakit/core';
import { installInto } from '../install.js';

/** Every plugin's `contributions/inspector-value-types/<name>` joins the registry. */
export default defineInstaller<'inspector-value-types'>(installInto('valueTypes'));
