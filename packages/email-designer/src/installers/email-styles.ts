import { defineInstaller } from '@bitakit/core';
import { addTo } from '../catalog.js';

export default defineInstaller<'email-styles'>(addTo('styles') as never);
