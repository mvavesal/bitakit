import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { assistantHistory } from '../../index.js';

/**
 * assistant.open (private): everything one answer needs, for the app's route (`assistantHandler`)
 * in the same process – the model with its gates passed, the tools, the instructions and the save.
 * Never published: its result holds functions.
 */
export default defineAction({
  access: 'organization',
  input: z.strictObject({
    chat: z.string().min(1).max(64),
    locale: z.string().max(35).optional(),
    screen: z
      .strictObject({
        path: z.string().max(500).optional(),
        title: z.string().max(200).optional(),
        details: z.record(z.string().max(100), z.unknown()).optional(),
      })
      .optional(),
  }),
  execute: ({ ctx, input, services }) => getService(services, assistantHistory).open(ctx, input),
});
