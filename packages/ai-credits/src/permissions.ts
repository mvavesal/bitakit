import { definePermissions } from '@bitakit/core';

/** Who sees the organization's credits and limits (`read`), and who buys credits and sets limits (`manage`). */
export default definePermissions({ aiCredits: ['read', 'manage'] });
