import './browser-dom.mjs';
// Embla observes sizes, visibility and media queries; jsdom has none of them.
class Quiet {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver ??= Quiet;
window.IntersectionObserver ??= Quiet;
window.matchMedia ??= () => ({
  matches: false,
  addListener() {},
  removeListener() {},
  addEventListener() {},
  removeEventListener() {},
});
globalThis.matchMedia ??= window.matchMedia;
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { WheelGesturesPlugin } from 'embla-carousel-wheel-gestures';
import { Carousel, CarouselContent, CarouselItem } from '../dist/components.js';

async function carousel(t, props = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  t.after(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  let api;
  await act(async () =>
    root.render(
      h(
        Carousel,
        { ...props, setApi: (value) => (api = value) },
        h(CarouselContent, null, h(CarouselItem, null, 'One'), h(CarouselItem, null, 'Two')),
      ),
    ),
  );
  return api;
}

test('a carousel scrolls with the mouse wheel and trackpad without being asked', async (t) => {
  const api = await carousel(t);
  assert.ok(api, 'the carousel started');
  assert.ok(api.plugins().wheelGestures, 'the wheel gestures plugin is on');
});

test("a caller's wheel gestures plugin replaces the default one", async (t) => {
  const mine = WheelGesturesPlugin({ forceWheelAxis: 'x' });
  const api = await carousel(t, { plugins: [mine] });
  assert.equal(api.plugins().wheelGestures, mine);
});
