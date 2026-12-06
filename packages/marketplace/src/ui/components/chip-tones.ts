/**
 * Soft tones for the marketplace's chips, beyond the two the theme has. They follow the recipe of
 * the theme's `warning` and `success` badges (a pale surface, a hairline and a deep text of one
 * hue; the reverse in dark) in three more hues, so every chip has a quiet colour of its own and two
 * chips on one card never look alike:
 *
 * - Featured: violet · Instant: amber (the theme's `warning`) · Package: sky
 * - Installed: green (the theme's `success`) · Update available: the app's colour · Needs setup: rose
 *
 * Passed as `className` to `Badge variant="secondary"`; the badge's shape and size stay.
 */
export const chipTones = {
  violet:
    'border-[oklch(0.89_0.05_295)] bg-[oklch(0.97_0.025_295)] text-[oklch(0.4_0.11_295)] dark:border-[oklch(0.4_0.055_295)] dark:bg-[oklch(0.27_0.04_295)] dark:text-[oklch(0.9_0.07_295)]',
  sky: 'border-[oklch(0.89_0.05_235)] bg-[oklch(0.97_0.025_235)] text-[oklch(0.4_0.09_240)] dark:border-[oklch(0.4_0.055_235)] dark:bg-[oklch(0.27_0.04_235)] dark:text-[oklch(0.9_0.07_235)]',
  rose: 'border-[oklch(0.89_0.05_15)] bg-[oklch(0.97_0.025_15)] text-[oklch(0.42_0.12_15)] dark:border-[oklch(0.4_0.055_15)] dark:bg-[oklch(0.27_0.04_15)] dark:text-[oklch(0.9_0.07_15)]',
} as const;
