import { authService, defineService, getService } from '@bitakit/core';

export type Reminder = { id: string; text: string; tries: number; sent: boolean };

/** The reminders the page shows; it asks the server again while one still waits to be sent. */
export default defineService(
  ({ store, services, remote, onStart, onStop }) => {
    const auth = getService(services, authService);
    const state = store({ items: [] as Reminder[], error: '' });
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Every call names the organization it is for; the server checks the person belongs to it. */
    const organization = () => auth.getSnapshot().organizationId ?? '';
    async function load() {
      clearTimeout(timer);
      const organizationId = organization();
      if (!organizationId) return state.set({ items: [], error: '' });
      try {
        const { items } = await remote.reminders.list(undefined, { organizationId });
        if (organization() !== organizationId) return;
        state.set({ items, error: '' });
        if (items.some((item) => !item.sent)) timer = setTimeout(() => void load(), 1_000);
      } catch (error) {
        state.set((value) => ({
          ...value,
          error: error instanceof Error ? error.message : 'Could not load the reminders.',
        }));
      }
    }
    onStart(() => {
      let shown = organization();
      const stop = auth.subscribe(() => {
        if (organization() === shown) return;
        shown = organization();
        void load();
      });
      onStop(() => {
        stop();
        clearTimeout(timer);
      });
    });
    return {
      state,
      load,
      /** True when the reminder was added; otherwise the state says why not. */
      async add(text: string): Promise<boolean> {
        try {
          await remote.reminders.add({ text }, { organizationId: organization() });
        } catch (error) {
          state.set((value) => ({
            ...value,
            error: error instanceof Error ? error.message : 'Could not add the reminder.',
          }));
          return false;
        }
        await load();
        return true;
      },
    };
  },
  { requires: [authService] },
);
