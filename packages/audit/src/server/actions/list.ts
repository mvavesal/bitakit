import { defineAction } from '@bitakit/core/server';
import { z } from 'zod';
import { auditLimits, auditPeriods, readAudit } from '../../index.js';

const word = z.string().min(1).max(191);
/** audit.list: the events of the active organization, for those who may read its log. */
export default defineAction({
  access: { permission: readAudit },
  expose: true,
  input: z.object({
    filter: z
      .strictObject({
        action: z.union([word, z.array(word).min(1).max(50)]).optional(),
        actorId: word.optional(),
        subjectType: word.optional(),
        subjectId: word.optional(),
        days: z.union(auditPeriods.map((days) => z.literal(days))).optional(),
      })
      .default({}),
    sort: z.enum(['newest', 'oldest']).default('newest'),
    page: z.number().int().min(1).max(100_000).default(1),
    pageSize: z.number().int().min(1).max(auditLimits.pageSize).default(25),
  }),
  execute: ({ input, ctx, services }) => services.audit.log.list(ctx, input),
});
