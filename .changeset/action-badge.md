---
'@bitakit/core': patch
'@bitakit/discovery': patch
'@bitakit/ui': patch
'@bitakit/shell': patch
'@bitakit/cli': patch
---

Actions take an optional `badge`: a count or short text after the title, such as unread messages
or available updates. Like `title` or `enabled` it is a value or a function of
`{ input, services, config, settings, app }` that re-runs when a store or setting it reads
changes; it is never translated, and a server Action with `badge` fails like the other
client-only fields (Core at startup, discovery at generation).

`useAction`, `useSlot` and `useNavigation` controls carry `badge`. `@bitakit/ui/components` adds
`ActionBadge` (and `hasActionBadge`), the secondary `Badge` that renders nothing for `undefined`,
`''` or `0`; `StandardActionMenu`, `ActionSidebarNavigation` and `ActionNavigationMenu` show it
after the title. `<Action>` with an empty child still renders only the icon and the title. Shell
shows the badge on navigation entries (at the row's end in the sidebar, beside the title in the
navigation bar and its phone drawer) and on toolbar Actions. The app skill's Action recipe
documents the field.
