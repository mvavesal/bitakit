---
'@bitakit/ui': patch
---

A `Button` used as a Radix trigger (`DropdownMenuTrigger asChild`, `PopoverTrigger asChild`, ...)
keeps the theme's control finish: the trigger replaced its `data-slot`, so a split button's menu
half and outline filter or menu triggers looked flat next to the other buttons. `theme.css` now
also recognizes a Button by its `group/button` class.
