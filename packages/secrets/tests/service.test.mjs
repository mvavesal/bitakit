import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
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

/** The box an app with this service hands out, as after a start of the server. */
const start = (service) => {
  const runtime = app(service);
  const dispose = runtime.mount();
  try {
    return getService(runtime.services, secrets);
  } finally {
    dispose();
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
  await withKey(undefined, async () => {
    assert.throws(() => start(defineSecrets()), /BITAKIT_SECRETS_KEY is not set/);
  });
  await withKey('short', async () => {
    assert.throws(() => start(defineSecrets()), /too short/);
  });
  assert.throws(() => start(defineSecrets({ key: 'x'.repeat(31) })), /too short/);
});

test('a dev server without a key makes one and keeps it; every other server refuses', async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), 'bitakit-secrets-'));
  const [folder, mode] = [process.cwd(), process.env.NODE_ENV];
  const run = (value) => {
    if (value === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = value;
  };
  process.chdir(root);
  t.after(async () => {
    process.chdir(folder);
    run(mode);
    await rm(root, { recursive: true, force: true });
  });
  const file = path.join(root, '.data/secrets-key');
  await withKey(undefined, async () => {
    run('development');
    const sealed = start(defineSecrets()).seal('token', 'row-1');
    const made = await readFile(file, 'utf8');
    assert.ok(made.length >= 32);
    assert.equal((await stat(file)).mode & 0o777, 0o600, 'only the person can read it');
    assert.equal(start(defineSecrets()).open(sealed, 'row-1'), 'token', 'the same after a restart');
    // A name without a value, as .env.example lists it, is no key.
    process.env.BITAKIT_SECRETS_KEY = '';
    assert.equal(start(defineSecrets()).open(sealed, 'row-1'), 'token');
    assert.equal(await readFile(file, 'utf8'), made);
    // A server that is no dev server never takes the key of this computer.
    for (const value of ['production', 'test', undefined]) {
      run(value);
      assert.throws(() => start(defineSecrets()), /BITAKIT_SECRETS_KEY is not set/, value);
    }
    run('development');
    process.env.BITAKIT_SECRETS_KEY = key;
    assert.equal(createSecretBox(key).open(start(defineSecrets()).seal('a', 'b'), 'b'), 'a');
    process.env.BITAKIT_SECRETS_KEY = 'short';
    assert.throws(() => start(defineSecrets()), /too short/, 'a given key is never replaced');
  });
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
