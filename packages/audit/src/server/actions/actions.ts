import { defineAction } from '@bitakit/core/server';

/** audit.actions: the actions plugins declared, for the log's filter. */
export default defineAction({
  access: { permission: { audit: ['read'] } },
  expose: true,
  execute: ({ services }) => ({ actions: services.audit.log.actions() }),
});
