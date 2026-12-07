import { createServer } from 'node:http';

// Small pages for the pictures command's tests. Each one reports the BitaKit runtime the way a
// host does (`starting`, then `ready` on <html>) and shows one thing the command has to handle.

const page = (body, { style = '', script = '', ready = true } = {}) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Fixture</title><style>
body { margin: 0; padding: 24px; font: 16px/1.5 sans-serif; }
${style}</style></head><body>${body}<script>
const root = document.documentElement;
root.setAttribute('data-bitakit-runtime', 'starting');
${ready ? `setTimeout(() => root.setAttribute('data-bitakit-runtime', 'ready'), 50);` : ''}
${script}</script></body></html>`;

/** A bar across the window, so a picture with it differs from one without. */
const toastStyle = `[data-slot="toast"] { position: fixed; inset: auto 0 0 0; height: 120px; background: #c00; color: #fff; }`;
const toast = `const toast = document.createElement('div'); toast.setAttribute('data-slot', 'toast'); toast.textContent = 'Saved';`;

const pages = {
  // Follows the appearance the Shell stores, and says what the browser context is.
  '/follows': () =>
    page('<h1>Overview</h1><ul id="facts"></ul>', {
      style: 'html.dark body { background: #111; color: #eee; }',
      script: `
let mode = 'system';
try { mode = JSON.parse(localStorage.getItem('bitakit.settings.device/shell.mode')) ?? 'system'; } catch {}
root.classList.toggle('dark', mode === 'dark');
const facts = {
  mode,
  language: navigator.language,
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  motion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'full',
  // To the minute: the clock starts at the standard's instant and runs from there.
  date: new Date().toISOString().slice(0, 16),
  window: innerWidth + 'x' + innerHeight,
};
for (const [name, value] of Object.entries(facts)) {
  const item = document.createElement('li');
  item.textContent = name + ' ' + value;
  document.getElementById('facts').append(item);
}`,
    }),
  // Ignores every dark signal.
  '/stays-light': () =>
    page('<h1>Always light</h1>', { style: 'body { background: #fff; color: #111; }' }),
  // Paints nothing itself: the browser's canvas follows the colour scheme.
  '/scheme': () => page('<h1>Scheme</h1>', { style: ':root { color-scheme: light dark; }' }),
  // Dark through a wrapper that fills the window and follows the browser's scheme. Body and html
  // paint nothing, so their own background colour says nothing about the picture.
  '/dark-wrapper': () =>
    page('<main><h1>Wrapper</h1></main>', {
      style: `body { padding: 0; }
main { box-sizing: border-box; min-height: 100vh; padding: 24px; background: #fff; color: #111; }
@media (prefers-color-scheme: dark) { main { background: #0b0b0f; color: #eee; } }`,
    }),
  // Carries the Shell's `dark` class on <html>, yet a white panel fills the window.
  '/light-panel': () =>
    page('<main><h1>White panel</h1></main>', {
      style: `body { padding: 0; }
main { box-sizing: border-box; min-height: 100vh; padding: 24px; background: #fff; color: #111; }`,
      script: `root.classList.add('dark');`,
    }),
  // A search field that waits for a pause in typing the way lodash's and use-debounce's trailing
  // debounce do: its timer asks Date.now() whether the pause is over and waits again when it is
  // not. On a clock that stands still the pause is never over.
  '/debounce': () =>
    page('<label>Search <input id="search"></label><p id="result">Type to search.</p>', {
      script: `
const pause = 200;
let last, value, timer;
const expired = () => {
  const passed = Date.now() - last;
  if (passed >= pause || passed < 0) { timer = undefined; document.getElementById('result').textContent = 'Results for ' + value; }
  else timer = setTimeout(expired, pause - passed);
};
document.getElementById('search').addEventListener('input', (event) => {
  value = event.target.value;
  last = Date.now();
  timer ??= setTimeout(expired, pause);
});`,
    }),
  // A link that leaves the app for the address in `?to=`.
  '/leave': (query) =>
    page(`<h1>Leave</h1><a href="${encodeURI(query.get('to') ?? '/')}">Leave</a>`),
  // A button, a labelled field and a test id for the steps.
  '/steps': () =>
    page(
      `<h1>Price</h1>
<button type="button" id="apply">Apply 10% discount</button>
<label>Coupon <input id="coupon"></label>
<button type="button" data-testid="reset">Reset</button>
<p id="result">Full price.</p><p id="coupon-result"></p><p id="key-result"></p>`,
      {
        script: `
document.getElementById('apply').addEventListener('click', () => { document.getElementById('result').textContent = 'Discounted by 10%.'; });
document.getElementById('coupon').addEventListener('keydown', (event) => { if (event.key === 'Enter') document.getElementById('coupon-result').textContent = 'Coupon ' + event.target.value + ' applied.'; });
document.querySelector('[data-testid="reset"]').addEventListener('click', () => { document.getElementById('result').textContent = 'Reset done.'; });
addEventListener('keydown', (event) => { if (event.key === 'Escape') document.getElementById('key-result').textContent = 'Escape pressed.'; });`,
      },
    ),
  // A toast that is there at the start and leaves by itself; `?none` never shows one, `?stay`
  // never removes it.
  '/toast': (query) =>
    page('<h1>Saved</h1>', {
      style: toastStyle,
      script: query.has('none')
        ? ''
        : `${toast} document.body.append(toast);${query.has('stay') ? '' : ' setTimeout(() => toast.remove(), 700);'}`,
    }),
  // The toast comes in after the text the scene waits for, as after an Action; `?none` shows
  // only the text.
  '/late-toast': (query) =>
    page('<h1>Save</h1><button type="button" id="save">Save</button><p id="result"></p>', {
      style: toastStyle,
      script: `
document.getElementById('save').addEventListener('click', () => {
  document.getElementById('result').textContent = 'Saved.';
  ${query.has('none') ? '' : `setTimeout(() => { ${toast} document.body.append(toast); setTimeout(() => toast.remove(), 500); }, 120);`}
});`,
    }),
  // The page renders in several quick steps after the text the scene waits for, as a list that
  // fills row by row; `?now` shows all of it at once.
  '/late-render': (query) =>
    page(
      '<h1>Order</h1><button type="button" id="save">Save</button><p id="result"></p><ol id="rows"></ol>',
      {
        script: `
document.getElementById('save').addEventListener('click', () => {
  document.getElementById('result').textContent = 'Saved.';
  for (const number of [1, 2, 3, 4]) {
    const row = () => { const item = document.createElement('li'); item.textContent = 'Row ' + number; document.getElementById('rows').append(item); };
    ${query.has('now') ? 'row();' : 'setTimeout(row, number * 100);'}
  }
});`,
      },
    ),
  // A framework's development badge; `?none` is the same page without it.
  '/badge': (query) =>
    page(`<h1>Badge</h1>${query.has('none') ? '' : '<nextjs-portal></nextjs-portal>'}`, {
      style:
        'nextjs-portal { position: fixed; left: 16px; bottom: 16px; width: 48px; height: 48px; background: #000; }',
    }),
  // Taller than every window.
  '/tall': () =>
    page('<h1>Tall</h1><div style="height: 3000px"></div><p>The end.</p>', {
      style: 'body { background: #fafafa; }',
    }),
  // Noise does not compress: the picture is heavier than a page holds.
  '/noise': () =>
    page('<canvas id="noise"></canvas>', {
      style: 'body { padding: 0; } canvas { display: block; }',
      script: `
const canvas = document.getElementById('noise');
canvas.width = innerWidth; canvas.height = innerHeight;
const context = canvas.getContext('2d');
const image = context.createImageData(canvas.width, canvas.height);
for (let index = 0; index < image.data.length; index++) image.data[index] = index % 4 === 3 ? 255 : Math.floor(Math.random() * 256);
context.putImageData(image, 0, 0);`,
    }),
  // The runtime never gets ready.
  '/never': () => page('<h1>Starting</h1>', { ready: false }),
};

/**
 * Serves the pages on a port (0: any free one). Resolves with the server once it listens. Any
 * other path answers 404 with a page that is ready, as an app's own not-found page is, and
 * `/go?to=<address>` redirects there.
 */
export function servePages(port = 0, host = '127.0.0.1') {
  const server = createServer((request, response) => {
    const { pathname, searchParams } = new URL(request.url, 'http://localhost');
    if (pathname === '/go') {
      response.writeHead(302, { location: searchParams.get('to') ?? '/' });
      response.end();
      return;
    }
    const render = pages[pathname];
    response.writeHead(render ? 200 : 404, { 'content-type': 'text/html' });
    response.end(render ? render(searchParams) : page('<h1>Not found</h1>'));
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}
