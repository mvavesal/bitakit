'use client';

/**
 * The cover of an item without a picture: one calm illustration, the same for every item, so
 * nobody has to invent a picture. Three parcels on a warm ground: the one in front is drawn in
 * tints of the app's colour, so it follows the theme; the two tucked behind it (amber left,
 * apricot right, the same size) and the ground keep their own warm tones in every theme. Fills its parent. Decorative.
 */
export function CoverPlaceholder() {
  return (
    <div
      aria-hidden="true"
      className="relative flex size-full items-center justify-center overflow-hidden bg-linear-to-br from-[oklch(0.955_0.04_80)] via-[oklch(0.975_0.02_55)] to-[oklch(0.955_0.035_20)] dark:from-[oklch(0.27_0.03_80)] dark:via-[oklch(0.23_0.015_55)] dark:to-[oklch(0.26_0.03_20)]"
    >
      {/* A soft light behind the parcels, fading into the ground. */}
      <div className="absolute inset-0 bg-radial from-background/75 to-transparent to-65%" />
      <svg viewBox="0 0 260 150" className="relative h-4/5 max-h-48 w-auto" fill="none">
        {/* Their shadows on the ground. */}
        <g fill="#7a4a22">
          <ellipse cx="80" cy="110" rx="35" ry="4.5" opacity="0.09" />
          <ellipse cx="180" cy="110" rx="35" ry="4.5" opacity="0.09" />
          <ellipse cx="130" cy="134" rx="50" ry="6" opacity="0.12" />
        </g>
        {/* Behind, left: an amber parcel, tucked behind the front one. */}
        <path d="M48 58 80 74v36L48 94Z" fill="#f0b04e" />
        <path d="M80 74 112 58v36l-32 16Z" fill="#f6c56f" />
        <path d="M80 42 112 58 80 74 48 58Z" fill="#fde2ab" />
        <path d="M60.8 51.6 67.2 48.4 99.2 64.4 92.8 67.6Z" fill="#e79f35" opacity="0.5" />
        <path
          d="M80 42 112 58v36l-32 16-32-16V58ZM48 58l32 16 32-16M80 74v36"
          stroke="#d1912f"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Behind, right: its twin in apricot, the same size and as far back. */}
        <path d="M148 58 180 74v36l-32-16Z" fill="#f3a57b" />
        <path d="M180 74 212 58v36l-32 16Z" fill="#f8bd9b" />
        <path d="M180 42 212 58 180 74 148 58Z" fill="#fde3d3" />
        <path d="M199.2 51.6 192.8 48.4 160.8 64.4 167.2 67.6Z" fill="#ea8f5f" opacity="0.45" />
        <path
          d="M180 42 212 58v36l-32 16-32-16V58ZM148 58l32 16 32-16M180 74v36"
          stroke="#d98250"
          strokeOpacity="0.55"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* In front: the parcel in the app's colour, on a solid ground so nothing shows through. */}
        <path d="M130 40 174 62v48l-44 22-44-22V62Z" className="fill-background" />
        <path d="M86 62 130 84v48L86 110Z" className="fill-primary/35" />
        <path d="M130 84 174 62v48l-44 22Z" className="fill-primary/22" />
        <path d="M130 40 174 62 130 84 86 62Z" className="fill-primary/12" />
        {/* Its tape over the top and down the front. */}
        <path d="M103.6 53.2 112.4 48.8 156.4 70.8 147.6 75.2Z" className="fill-primary/40" />
        <path d="M147.6 75.2 156.4 70.8v16l-8.8 4.4Z" className="fill-primary/50" />
        <path
          d="M130 40 174 62v48l-44 22-44-22V62ZM86 62l44 22 44-22M130 84v48"
          className="stroke-primary/45"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Three quiet marks around them. */}
        <path
          d="M224 22c1 5 3 7 8 8-5 1-7 3-8 8-1-5-3-7-8-8 5-1 7-3 8-8Z"
          fill="#efae44"
          opacity="0.75"
        />
        <circle cx="30" cy="104" r="4" stroke="#e39a6c" strokeOpacity="0.7" strokeWidth="1.5" />
        <circle cx="38" cy="30" r="2.5" className="fill-primary/35" />
      </svg>
    </div>
  );
}
