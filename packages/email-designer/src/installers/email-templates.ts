import { defineInstaller } from '@bitakit/core';
import { addTo } from '../catalog.js';

/** Every plugin's `contributions/email-templates/<name>` becomes an email to start from. */
export default defineInstaller<'email-templates'>(addTo('templates') as never);
