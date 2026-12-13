import { defineSlot } from '@bitakit/core';

/** A host may supply its own illustrated sign-in prompt for protected marketplace pages. */
export default defineSlot({ accepts: 'component', policy: 'single' });
