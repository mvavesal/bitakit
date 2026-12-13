import { defineInstaller } from '@bitakit/core/server';
import { addTo } from '../../catalog.js';

export default defineInstaller<'email-blocks'>(addTo('blocks') as never);
