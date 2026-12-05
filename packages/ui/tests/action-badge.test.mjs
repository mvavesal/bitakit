import './browser-dom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h, act } from 'react';
import { defineAction, definePlugin, defineService } from '@bitakit/core';
import { mount } from './support.mjs';
import { BitaKitRuntimeProvider, useAction, useBitaKit } from '../dist/index.js';
import { ActionSidebarNavigation, StandardActionMenu } from '../dist/components.js';

const feed = defineService(({ store }) => {
  const state = store({ unread: 0 });
  return { state, receive: () => state.set((current) => ({ unread: current.unread + 1 })) };
});

test('standard renderers show a live Action badge and nothing for 0', async () => {
  const config = {
    plugins: [
      definePlugin({
        id: 'inbox',
        services: { feed },
        actions: {
          open: defineAction({
            title: 'Inbox',
            href: '/inbox',
            groups: ['go'],
            badge: ({ services }) => services.inbox.feed.state.get().unread,
          }),
          compose: defineAction({ title: 'Compose', groups: ['go'], badge: 'New', execute() {} }),
        },
      }),
    ],
  };
  let runtime;
  const seen = {};
  function Capture() {
    runtime = useBitaKit().runtime;
    seen.badge = useAction('inbox.open')?.badge;
    return null;
  }
  const view = await mount(
    h(
      BitaKitRuntimeProvider,
      { config },
      h(Capture),
      h(ActionSidebarNavigation, { groups: ['go'], label: 'Main' }),
    ),
  );
  const badges = () =>
    [...view.container.querySelectorAll('[data-slot="badge"]')].map((badge) => [
      badge.closest('a, button')?.textContent,
      badge.textContent,
    ]);
  try {
    assert.equal(seen.badge, 0, 'the control carries the current badge');
    assert.deepEqual(badges(), [['ComposeNew', 'New']], 'a 0 count shows no badge');
    await act(async () => runtime.services.inbox.feed.receive());
    await act(async () => runtime.services.inbox.feed.receive());
    assert.equal(seen.badge, 2);
    assert.deepEqual(
      badges(),
      [
        ['ComposeNew', 'New'],
        ['Inbox2', '2'],
      ],
      'a store change re-renders the badge inside the link',
    );
  } finally {
    await view.unmount();
  }
});

test('the standard menu shows the badge after the title', async () => {
  const config = {
    plugins: [
      definePlugin({
        id: 'inbox',
        actions: { open: defineAction({ title: 'Inbox', href: '/inbox', badge: 3 }) },
      }),
    ],
  };
  function Menu() {
    const control = useAction('inbox.open');
    return control
      ? h(StandardActionMenu, {
          label: 'Go',
          groups: [{ id: 'go', title: 'Go', items: [control] }],
        })
      : null;
  }
  const view = await mount(h(BitaKitRuntimeProvider, { config }, h(Menu)));
  try {
    const trigger = view.container.querySelector('button');
    await act(async () => {
      trigger.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    const item = document.querySelector('[role="menuitem"]');
    assert.equal(item.textContent, 'Inbox3');
    assert.equal(item.querySelector('[data-slot="badge"]').textContent, '3');
    await act(async () => {
      item.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
  } finally {
    await view.unmount();
  }
});
