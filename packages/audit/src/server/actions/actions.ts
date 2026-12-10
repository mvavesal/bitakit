import { defineAction } from '@bitakit/core/server';
import { readAudit } from '../../index.js';

/** audit.actions: the actions plugins declared, for the log's filter. */
export default defineAction({
  access: { permission: readAudit },
  expose: true,
  execute: ({ services }) => ({ actions: services.audit.log.actions() }),
});
