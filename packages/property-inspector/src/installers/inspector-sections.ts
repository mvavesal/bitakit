import { defineInstaller } from '@bitakit/core';
import { installInto } from '../install.js';

/** Every plugin's `contributions/inspector-sections/<name>` joins the registry. */
export default defineInstaller<'inspector-sections'>(installInto('sections'));
