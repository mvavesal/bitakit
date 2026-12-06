---
'@bitakit/shell': patch
---

The frame can be set up before anything is replaced. New options: `frame` (`navigation`, `sidebar` as
`inset`, `floating` or `classic`, `sidebarSide`, `sidebarCollapse` as `hidden` or `icons`, `navbar` as
`inline`, `stacked` or `centered`, `userChoice`) and `auth` (`layout` as `centered` or `split`, `form`). Each
`frame` value is the default of a setting people change under Settings → Layout (new: `shell.sidebar`,
`shell.sidebarSide`, `shell.sidebarCollapse`, `shell.navbar`); `userChoice: false` keeps the frame as the
app configured it. The split sign-in frame shows the new slot `shell.auth.aside` beside the page.

For a frame an app or a package writes itself (`layout.app`): `AppShell.Sidebar` and `AppShell.TopBar` take
their look as props (by default the app's `frame` option, since people choose no frame settings there); the new
parts `AppShell.Brand`, `AppShell.Account` and `AppShell.Header` show what the app handed to `<AppShell>`,
which a replaced frame lost until now, and `AppShell.Toolbar` the `shell.toolbar` Actions; the new
hooks `useShellFrame()`, `useShellNavigation()` and `useShellParts()` read the frame in effect, the
navigation entries and those nodes; and `shellPlaces` lists the places every frame has to show. Settings →
Layout no longer offers the settings of Shell's own frame while another frame renders.

An app that sets none of the options looks as before.
