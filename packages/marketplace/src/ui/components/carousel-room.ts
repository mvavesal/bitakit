/**
 * Room for what a row's cards draw outside their box (ring, focus ring, hover shadow), shared by
 * the package's sideways rows. The row's clipping edge moves out by 0.5rem on every side and the
 * cards move back in, so they stay on the column's edges without being cut. Embla aligns each
 * slide to where the track starts and keeps the last slide's end margin at the row's end, so the
 * track (`content`) and the last slide (`item`) carry the inset, never the first card alone. The
 * arrows move in by the same amount to stay where they were.
 */
export const carouselRoom = {
  root: '-m-2',
  content: '-ml-2 py-2',
  item: 'last:mr-2',
  previous: 'left-5',
  next: 'right-5',
} as const;
