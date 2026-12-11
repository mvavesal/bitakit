import { defineService } from '@bitakit/core';
import type { IntegrationsOverview, IntegrationView } from '../index.js';

type Change = { integration: string; expectedVersion: number };
/** The plugin's exposed operations as the screens call them (`integrations.manage`). */
export type IntegrationsManage = {
  overview(): Promise<IntegrationsOverview>;
  /** Connects a service or changes its fields; an empty secret field keeps its value. */
  connect(input: {
    integration: string;
    settings: Record<string, string>;
    expectedVersion?: number;
  }): Promise<IntegrationView>;
  pause(input: Change): Promise<IntegrationView>;
  resume(input: Change): Promise<IntegrationView>;
  disconnect(input: Change): Promise<void>;
};

export default defineService(({ remote }): IntegrationsManage => {
  const api = (): IntegrationsManage => {
    const found = (remote as unknown as Record<string, IntegrationsManage | undefined>)
      .integrations;
    if (!found?.overview)
      throw new Error(
        "The integrations' operations are not published: add 'integrations.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    overview: () => api().overview(),
    connect: (input) => api().connect(input),
    pause: (input) => api().pause(input),
    resume: (input) => api().resume(input),
    disconnect: (input) => api().disconnect(input),
  };
});
