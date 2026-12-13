import './dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h, act } from 'react';
import { createRoot } from 'react-dom/client';
import { BitaKitRuntimeProvider, useAction } from '@bitakit/ui';
import marketplacePlugin from '../dist/plugin.js';

const facets = { scope: [], kinds: [], categories: [], contains: [] };

test('the plugin provider starts the update count once the app runs, and the badge follows', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([String(url), init.body]);
    return Response.json({
      data: {
        items: [
          { id: 'knightcms/shop-returns', install: { state: 'update', installed: '1.0.0' } },
          { id: 'knightcms/emails', install: { state: 'installed' } },
        ],
        facets,
      },
    });
  });
  const config = {
    plugins: [marketplacePlugin()],
    bundle: 'knightcms',
    remote: { endpoint: 'https://app.example/api/rpc', operations: ['marketplace.items'] },
  };
  const seen = {};
  function Probe() {
    const open = useAction('marketplace.open');
    seen.badge = open?.badge;
    seen.tooltip = open?.tooltip;
    return null;
  }
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(h(BitaKitRuntimeProvider, { config }, h(Probe))));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    assert.deepEqual(calls, [['https://app.example/api/rpc/marketplace.items', '{}']]);
    assert.equal(seen.badge, 1);
    assert.equal(seen.tooltip, '1 update available');
    // A re-render with the same packages and identity loads nothing again.
    await act(async () => root.render(h(BitaKitRuntimeProvider, { config }, h(Probe))));
    assert.equal(calls.length, 1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test('where the app serves the operations, nothing is asked until someone is signed in', async (t) => {
  const { defineService, authService } = await import('@bitakit/core');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(String(url));
    return Response.json({ data: { items: [], facets } });
  });
  let session;
  const identity = {
    id: 'identity',
    services: {
      session: defineService(
        ({ store }) => {
          session = store({ user: null, organizationId: null, pending: false, error: null });
          return { getSnapshot: session.get, subscribe: session.subscribe, async signOut() {} };
        },
        { provides: authService },
      ),
    },
  };
  const config = {
    plugins: [identity, marketplacePlugin()],
    bundle: 'knightcms',
    remote: { endpoint: 'https://app.example/api/rpc', operations: ['marketplace.items'] },
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () => root.render(h(BitaKitRuntimeProvider, { config })));
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    assert.deepEqual(calls, [], 'signed out: the sign-in page asks nothing');
    await act(async () =>
      session.set({ user: { id: 'ada' }, organizationId: 'one', pending: false, error: null }),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    assert.deepEqual(calls, ['https://app.example/api/rpc/marketplace.items']);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

test('a protected marketplace waits for identity and offers a way back after sign-in', async (t) => {
  const { defineService, authService } = await import('@bitakit/core');
  const { MarketplaceAccess } = await import('../dist/ui/components/marketplace-access.js');
  const session = { user: null, organizationId: null, pending: false, error: null };
  const identity = {
    id: 'identity',
    services: {
      session: defineService(
        () => ({ getSnapshot: () => session, subscribe: () => () => {}, async signOut() {} }),
        { provides: authService },
      ),
    },
  };
  const config = {
    plugins: [identity, marketplacePlugin()],
    remote: { endpoint: 'https://app.example/api/rpc', operations: ['marketplace.items'] },
  };
  const container = document.createElement('div');
  const root = createRoot(container);
  t.after(async () => act(async () => root.unmount()));
  await act(async () =>
    root.render(
      h(BitaKitRuntimeProvider, { config }, h(MarketplaceAccess, null, 'private content')),
    ),
  );
  assert.equal(container.querySelector('button')?.textContent, 'Sign in');
  assert.doesNotMatch(container.textContent, /private content/);
});
