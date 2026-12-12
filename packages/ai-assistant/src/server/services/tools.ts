import { defineService, type ServerServiceContext } from '@bitakit/core/server';
import type { AssistantTools } from '../../index.js';

// assistant.tools: which operations the assistant may call. Plugins offer theirs at start (an
// optional neighbour: `findService(services, serviceKey('ai-assistant.tools'))?.offer([...])`); the
// app adds or removes in its config (`configOverrides['ai-assistant'].tools`: `{ 'notes.add': true,
// 'ai-credits.limit': false }`). The route checks every ID against the server's exposed operations.

function create({ config }: ServerServiceContext): AssistantTools {
  const offered = new Map<string, number>();
  const configured = () => {
    const value = config.plugin.get<Record<string, unknown>>(['tools'], {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  };
  return {
    offer(ids) {
      const taken = ids.filter((id) => typeof id === 'string' && id.length > 0);
      for (const id of taken) offered.set(id, (offered.get(id) ?? 0) + 1);
      let done = false;
      return () => {
        if (done) return;
        done = true;
        for (const id of taken) {
          const left = (offered.get(id) ?? 1) - 1;
          if (left > 0) offered.set(id, left);
          else offered.delete(id);
        }
      };
    },
    list() {
      const ids = new Set(offered.keys());
      for (const [id, on] of Object.entries(configured())) {
        if (on === true) ids.add(id);
        else if (on === false) ids.delete(id);
      }
      return [...ids].sort();
    },
  };
}

export default defineService(create as never) as ReturnType<typeof defineService<AssistantTools>>;
