'use client';
import { useRef, useLayoutEffect } from 'react';
/**
 * One highlight for the selected field or section that glides to the next selection (2026-11-05), timed like the tabs'
 * indicator (theme motion). It lies above the blocks (pointer-events none, below their toolbars) and draws the selected
 * border and the primary tint itself, so the selected block stays plain while the frame shows; a section gets border and
 * ring only. It appears and leaves with a fade, jumps on its first placement and when only the page resized, hides while
 * something is dragged, and never moves for reduced motion. Rendered last in the canvas, so the blocks' refs are attached.
 */
export function SelectionFrame({
  locate,
  kind,
}: {
  locate(): HTMLElement | null;
  kind: 'field' | 'section' | null;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const last = useRef<{ x: number; y: number; w: number; h: number; target: HTMLElement } | null>(
    null,
  );
  const place = useRef<(animate: boolean) => void>(() => {});
  place.current = (animate) => {
    const node = frame.current;
    const root = node?.parentElement;
    const target = kind ? locate() : null;
    if (!node || !root) return;
    if (!target) {
      node.style.opacity = '0';
      last.current = null;
      return;
    }
    const outer = root.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    const next = {
      x: box.left - outer.left,
      y: box.top - outer.top,
      w: box.width,
      h: box.height,
      target,
    };
    const before = last.current;
    if (
      before &&
      before.target === target &&
      Math.abs(before.x - next.x) +
        Math.abs(before.y - next.y) +
        Math.abs(before.w - next.w) +
        Math.abs(before.h - next.h) <
        0.5
    )
      return;
    const jump = !animate || !before;
    if (jump) node.style.transition = 'none';
    node.dataset.kind = kind ?? '';
    node.style.transform = `translate(${next.x}px, ${next.y}px)`;
    node.style.width = `${next.w}px`;
    node.style.height = `${next.h}px`;
    if (jump) {
      void node.offsetWidth;
      node.style.transition = '';
    }
    node.style.opacity = '1';
    last.current = next;
  };
  // Every render may have moved the selection (a new choice, a width change, an inserted field): glide there.
  useLayoutEffect(() => {
    place.current(true);
  });
  // The page or the selected item resized without a render (window, device width, properties panel): follow at once.
  useLayoutEffect(() => {
    const root = frame.current?.parentElement;
    if (!root) return;
    const observer = new ResizeObserver(() => place.current(false));
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={frame}
      aria-hidden="true"
      data-kind=""
      className="pointer-events-none absolute top-0 left-0 z-[1] border-(length:--border-width) border-selected-border opacity-0 transition-[transform,width,height,opacity,border-radius,background-color,box-shadow] duration-[var(--theme-motion-duration,220ms)] ease-[var(--theme-motion-ease,cubic-bezier(0.2,0,0,1))] motion-reduce:transition-none data-[kind=field]:rounded-lg data-[kind=field]:bg-[color-mix(in_oklch,var(--primary)_9%,transparent)] data-[kind=section]:rounded-xl data-[kind=section]:ring-(length:--border-width) data-[kind=section]:ring-selected-border"
    />
  );
}
