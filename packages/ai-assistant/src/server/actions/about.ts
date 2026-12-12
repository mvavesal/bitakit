import { getService } from '@bitakit/core';
import { defineAction } from '@bitakit/core/server';
import { assistantHistory } from '../../index.js';

/** assistant.about: whether a model answers, the assistant's name, its starting questions and route. */
export default defineAction({
  title: 'About the assistant',
  access: 'organization',
  expose: true,
  type: 'query',
  execute: ({ ctx, services }) => getService(services, assistantHistory).about(ctx),
});
