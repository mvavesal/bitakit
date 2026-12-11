// The one card look: every card, list frame and grid uses these classes, so radius, border,
// shadow and the hover lift are the same everywhere and change in one place. Same surface as BitaKit's Card: the
// theme's card radius, a hairline ring as border, the theme's surface shadow.

/** A card's surface: radius, border (hairline ring), background and shadow. */
export const cardSurface =
  'rounded-card bg-card text-card-foreground shadow-[var(--theme-shadow-surface,var(--shadow-xs))] ring-(length:--border-width) ring-foreground/10';
/** A card that opens something (only those – a card without an action never moves): lifts a little with a stronger shadow
 * and border on hover, shows the focus ring when the card itself has keyboard focus; still for reduced motion. */
export const cardInteractive =
  'outline-none transition-[box-shadow,translate] duration-200 ease-out hover:-translate-y-0.5 hover:shadow-[var(--theme-shadow-overlay,var(--shadow-md))] hover:ring-foreground/20 focus-visible:ring-(length:--focus-ring-width) focus-visible:ring-ring/50 motion-reduce:transition-none motion-reduce:hover:translate-y-0';
