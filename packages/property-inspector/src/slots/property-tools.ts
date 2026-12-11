import { defineSlot } from '@bitakit/core';
import { z } from 'zod';
import type { PropertyToolContext } from '../core/assist.js';

/**
 * Tools on one property: actions the host draws as small icon buttons beside the property's label.
 * The payload names the object and the property. Nothing shows without a plugin that adds one.
 */
export default defineSlot({
  accepts: 'actions',
  policy: 'list',
  payload: z.custom<PropertyToolContext>(),
});
