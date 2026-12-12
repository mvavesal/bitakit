import { defineService, type Store } from '@bitakit/core';
import type { AssistantAbout, AssistantChatSummary, AssistantChatView } from '../index.js';

// assistant.panel: whether the panel is open, a question another screen prepared for it, the facts
// the open page shares (`useAssistantScreen`), and the plugin's published operations as the panel
// calls them. Other plugins open the assistant with `ask(text)`.

export type AssistantPanelState = {
  open: boolean;
  prompt: { text: string; at: number; send?: boolean } | null;
};

/** What the panel's service offers (`useService('ai-assistant.panel')`). */
export type AssistantPanelApi = {
  state: Store<AssistantPanelState>;
  setOpen(open: boolean): void;
  toggle(): void;
  ask(text: string, options?: { send?: boolean }): void;
  taken(): void;
  setDetails(details: Record<string, unknown> | undefined): void;
  details(): Record<string, unknown> | undefined;
  /** What the assistant offers; asked again when `who` (the person and organization) changes. */
  about(who?: string): Promise<AssistantAbout>;
  chats(): Promise<AssistantChatSummary[]>;
  chat(id: string): Promise<AssistantChatView>;
  rename(id: string, title: string): Promise<AssistantChatSummary>;
  remove(id: string): Promise<{ removed: boolean }>;
};

type Operations = {
  about(): Promise<AssistantAbout>;
  chats(): Promise<AssistantChatSummary[]>;
  chat(input: { id: string }): Promise<AssistantChatView>;
  rename(input: { id: string; title: string }): Promise<AssistantChatSummary>;
  remove(input: { id: string }): Promise<{ removed: boolean }>;
};

export default defineService(({ remote, store }): AssistantPanelApi => {
  const state = store<AssistantPanelState>({ open: false, prompt: null });
  let details: Record<string, unknown> | undefined;
  let about: { who: string; answer: Promise<AssistantAbout> } | undefined;
  const api = (): Operations => {
    const found = (remote as unknown as Record<string, Operations | undefined>)['ai-assistant'];
    if (!found?.about)
      throw new Error(
        "The assistant's operations are not published: add 'ai-assistant.*' to `server.publish` in bitakit.config.ts.",
      );
    return found;
  };
  return {
    state,
    setOpen(open: boolean) {
      state.set((current) => (current.open === open ? current : { ...current, open }));
    },
    toggle() {
      state.set((current) => ({ ...current, open: !current.open }));
    },
    /** Opens the panel with `text` in the prompt; with `send` it is asked at once in a new chat. */
    ask(text, options = {}) {
      state.set({
        open: true,
        prompt: { text, at: Date.now(), ...(options.send ? { send: true } : {}) },
      });
    },
    /** The panel took the prepared question. */
    taken() {
      state.set((current) => (current.prompt ? { ...current, prompt: null } : current));
    },
    /** The open page's facts for the next question; `undefined` when the page leaves. */
    setDetails(next: Record<string, unknown> | undefined) {
      details = next;
    },
    details: () => details,
    /** Asked once per person and organization: the answer changes with the app's configuration. */
    about(who = '') {
      if (about?.who !== who) {
        const answer = Promise.resolve()
          .then(() => api().about())
          .catch((error: unknown) => {
            if (about?.answer === answer) about = undefined;
            throw error;
          });
        about = { who, answer };
      }
      return about.answer;
    },
    chats: () => api().chats(),
    chat: (id: string) => api().chat({ id }),
    rename: (id: string, title: string) => api().rename({ id, title }),
    remove: (id: string) => api().remove({ id }),
  };
});
