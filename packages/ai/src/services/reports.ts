import { defineService } from '@bitakit/core';
import type { AiModelsView, AiUsageRange, AiUsageReport } from '../index.js';

/** The plugin's exposed operations as its screen calls them (`ai.reports`). */
export type AiReports = {
  connection(): Promise<AiModelsView>;
  usage(input: { range: AiUsageRange }): Promise<AiUsageReport>;
};

export default defineService(({ remote }): AiReports => {
  const api = (): AiReports => {
    const found = (remote as unknown as Record<string, AiReports | undefined>).ai;
    if (!found?.usage)
      throw new Error(
        "The AI operations are not published: add 'ai.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    connection: () => api().connection(),
    usage: (input) => api().usage(input),
  };
});
