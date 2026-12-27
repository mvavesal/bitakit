import { assistantHandler } from '@bitakit/ai-assistant/route';
import { server } from '@/bitakit.gen.server';

/** The assistant's answers, streamed to its panel for the signed-in person. */
export const { POST } = assistantHandler(server);
