---
'@bitakit/core': patch
'@bitakit/ui': patch
'@bitakit/app-preferences': patch
'@bitakit/cli': patch
---

A settings section can be hidden from people who should not see it: `defineSettings(…, { visible })` takes `false` or a function of `{ services }` (type `SettingsSectionContext`) that re-runs when a service store it reads changes, and additional pages in `ui/settings/page.tsx` follow their plugin's rule unless they set their own. App Preferences gives the rule to the section's navigation Action, so the navigation and Quick Search hide it, and the new `useSettingsSections()` reads that Action, so the settings search, the base path and the page at the section's URL (which then reads as unavailable) agree. A rule that throws, or a rule without its Action, hides the section. Like an Action's `visible`, it shapes the UI only; the settings storage and the server still decide who may read or change the values. Until App Preferences has started (the server render, the first frames, a restart), a section whose rule has no answer yet renders nothing at its URL and at the base path instead of reading as unavailable. The settings catalog (`SettingsCatalogSection.visible`) carries the declared rule, and the app skill's settings reference describes `visible`.
