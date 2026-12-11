import type { InspectedObject, PropertyChange, PropertyProblem } from './assist.js';

// The Inspectors that are on screen right now (2026-11-11): each registers the object it shows while it is mounted, so a helper
// outside (the assistant) can read „the selected object“ and hand it changes – without knowing which designer it sits in.
// The one the person used last (clicked or typed in), else the one that appeared last, is the active one.

export type OpenInspector = {
  key: string;
  describe(): InspectedObject;
  check(changes: readonly PropertyChange[]): (PropertyProblem | null)[];
  apply(changes: readonly PropertyChange[]): (PropertyProblem | null)[];
};
export type OpenInspectors = {
  register(entry: OpenInspector): () => void;
  /** The person works in this one now. */
  touch(key: string): void;
  active(): OpenInspector | null;
  get(key: string): OpenInspector | null;
  list(): OpenInspector[];
  subscribe(listener: () => void): () => void;
  /** Changes whenever an Inspector appears, leaves or becomes the active one. */
  version(): number;
};

export function createOpenInspectors(): OpenInspectors {
  const entries: OpenInspector[] = [];
  const listeners = new Set<() => void>();
  let tick = 0;
  const changed = () => {
    tick += 1;
    for (const listener of [...listeners]) listener();
  };
  return {
    register(entry) {
      entries.push(entry);
      changed();
      return () => {
        const at = entries.indexOf(entry);
        if (at >= 0) {
          entries.splice(at, 1);
          changed();
        }
      };
    },
    touch(key) {
      const at = entries.findIndex((entry) => entry.key === key);
      if (at < 0 || at === entries.length - 1) return;
      entries.push(...entries.splice(at, 1));
      changed();
    },
    active: () => entries.at(-1) ?? null,
    get: (key) => [...entries].reverse().find((entry) => entry.key === key) ?? null,
    list: () => [...entries],
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => tick,
  };
}
