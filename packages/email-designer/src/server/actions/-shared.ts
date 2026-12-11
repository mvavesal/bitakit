import { OperationError } from '@bitakit/core/server';
import { z } from 'zod';
import { EmailError, emailDocumentKinds } from '../../store.js';

const codes = {
  NOT_FOUND: 'NOT_FOUND',
  NOT_PUBLISHED: 'CONFLICT',
  VALIDATION: 'BAD_REQUEST',
  CONFLICT: 'CONFLICT',
  MAIL_FAILED: 'SERVICE_UNAVAILABLE',
} as const;
/** Runs the work; what the email code refuses becomes the operation's answer (`reason: EMAIL_…`). */
export async function answer<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof EmailError)
      throw new OperationError(codes[error.code], error.message, {
        reason: `EMAIL_${error.code}`,
      });
    throw error;
  }
}
export const kind = z.enum(emailDocumentKinds);
/** One document in one language. */
export const at = {
  kind,
  id: z.string().min(1).max(100),
  locale: z.string().min(2).max(35),
};
export const version = z.number().int().min(1);
export const data = z.record(z.string(), z.json());
