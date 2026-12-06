/**
 * The places a frame shows so that every feature works in every shell. Features never name a
 * frame: they put Actions and components into these slots, and the app hands its brand and
 * account menu to `<AppShell>`. A frame that leaves one out hides what was put there, without
 * an error. `slots` are slot IDs (`AppShell`'s parts render them for a frame that composes
 * them); `parts` are the nodes `AppShell.Brand` and `AppShell.Account` show.
 *
 * - `app`: a frame for normal pages, the part `layout.app`.
 * - `auth`: a frame around sign-in pages, the part `layout.auth`. It shows the `shell.brand`
 *   slot and none of the app's nodes: those are the app frame's (an organization switcher or an
 *   account menu has no place before sign-in), and Shell's own sign-in frame shows none either.
 *
 * Not in the list, because Shell's own frames do not show them everywhere either: the
 * `sidebar.*` slots (sidebar frames only) and the `header` node (frames with a header bar).
 */
export const shellPlaces = Object.freeze({
  app: Object.freeze({
    slots: Object.freeze([
      'shell.navigation',
      'shell.toolbar',
      'shell.brand',
      'shell.header.start',
      'shell.header.center',
      'shell.header.end',
      'shell.header.rows',
      'app-bar.end',
      'shell.content.before',
      'shell.content.after',
      'shell.footer',
    ] as const),
    parts: Object.freeze(['brand', 'account'] as const),
  }),
  auth: Object.freeze({
    slots: Object.freeze(['shell.brand'] as const),
    parts: Object.freeze([] as const),
  }),
});
/** A node the app hands to `<AppShell>`: `AppShell.Brand`, `AppShell.Account`. */
export type ShellPlacePart = (typeof shellPlaces)['app']['parts'][number];
