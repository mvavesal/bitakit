---
'@bitakit/shell': patch
'@bitakit/cli': patch
---

Shell's split sign-in frame shows a picture from the options (`auth.picture`, or `auth.pictures` per page, with an optional title and text over it) when nothing fills the `shell.auth.aside` slot, sits the picture inside the page's margin with the theme's surface radius, and shows the sign-in form flat (`data-auth-surface="flat"`). Other frames show the same picture with `useShellAuthPicture()` and `AppShell.Picture`. The first toolbar Action is the bar's primary button, the others are outlined, and phones show an Action's icon alone so the bar keeps to one line.
