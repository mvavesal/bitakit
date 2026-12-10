import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createRuntime, definePlugin, findService, getService } from '@bitakit/core';
import { secrets } from '../dist/index.js';
import { createSecretBox, defineSecrets } from '../dist/server/index.js';

const key = randomBytes(48).toString('base64url');
const app = (service) =>
  createRuntime({
    plugins: [
      definePlugin({ id: 'host', services: service ? { secrets: service } : {} }),
      definePlugin({ id: 'mail' }),
    ],
  });
const withKey = async (value, work) => {
  const before = process.env.BITAKIT_SECRETS_KEY;
  if (value === undefined) delete process.env.BITAKIT_SECRETS_KEY;
  else process.env.BITAKIT_SECRETS_KEY = value;
  try {
    return await work();
  } finally {
    if (before === undefined) delete process.env.BITAKIT_SECRETS_KEY;
    else process.env.BITAKIT_SECRETS_KEY = before;
  }
};

test('the app provides the box with one service; a plugin seals with it', async () => {
  await withKey(key, async () => {
    const runtime = app(defineSecrets());
    const dispose = runtime.mount();
    try {
      const box = getService(runtime.services, secrets);
      const sealed = box.seal('smtp-password', 'mail:org-1:main');
      assert.equal(box.open(sealed, 'mail:org-1:main'), 'smtp-password');
      // The same key outside the app opens it: the service adds nothing of its own to the key.
      assert.equal(createSecretBox(key).open(sealed, 'mail:org-1:main'), 'smtp-password');
    } finally {
      dispose();
    }
  });
});

test('a key handed in wins over the environment, with its labels', async () => {
  await withKey(randomBytes(48).toString('base64url'), async () => {
    const labels = { salt: 'an-app', info: 'its-own/v1' };
    const runtime = app(defineSecrets({ key, labels }));
    const dispose = runtime.mount();
    try {
      const sealed = getService(runtime.services, secrets).seal('token', 'row-1');
      assert.equal(createSecretBox(key, labels).open(sealed, 'row-1'), 'token');
    } finally {
      dispose();
    }
  });
});

test('without a key, or with a short one, the service refuses and names the variable', async () => {
  const start = (service) => {
    const runtime = app(service);
    const dispose = runtime.mount();
    try {
      return getService(runtime.services, secrets);
    } finally {
      dispose();
    }
  };
  await withKey(undefined, async () => {
    assert.throws(() => start(defineSecrets()), /BITAKIT_SECRETS_KEY is not set/);
  });
  await withKey('short', async () => {
    assert.throws(() => start(defineSecrets()), /too short/);
  });
  assert.throws(() => start(defineSecrets({ key: 'x'.repeat(31) })), /too short/);
});

test('an app without the service has no box, and a plugin can ask first', () => {
  const runtime = app();
  const dispose = runtime.mount();
  try {
    assert.equal(findService(runtime.services, secrets), undefined);
  } finally {
    dispose();
  }
});
