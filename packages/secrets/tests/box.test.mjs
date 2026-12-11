import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { createSecretBox, SecretBoxError } from '../dist/server/index.js';

const secret = randomBytes(48).toString('base64url');
const box = createSecretBox(secret);
const context = 'mail:org-1:connection-1';
const plain = `whsec_${randomBytes(32).toString('base64url')}`;
const unreadable = (error) =>
  error instanceof SecretBoxError && error.message === 'Secret not readable – please renew it';

test('a sealed value opens again, and only as text that does not show it', () => {
  const sealed = box.seal(plain, context);
  assert.equal(box.open(sealed, context), plain);
  assert.ok(!sealed.includes(plain) && !sealed.includes(plain.slice(6, 30)));
  // A fresh IV every time: the same secret never seals to the same text.
  assert.notEqual(box.seal(plain, context), sealed);
  assert.equal(box.open(box.seal('', context), context), '');
  assert.equal(box.open(box.seal('Grüße – ✓', context), context), 'Grüße – ✓');
  // A second box from the same secret (another instance, a restart) opens it too.
  assert.equal(createSecretBox(secret).open(sealed, context), plain);
});

test('changed text does not open', () => {
  const [version, iv, ciphertext, tag] = box.seal(plain, context).split('.');
  const flip = (part) => {
    const bytes = Buffer.from(part, 'base64url');
    bytes[0] ^= 1;
    return bytes.toString('base64url');
  };
  for (const forged of [
    [version, iv, flip(ciphertext), tag],
    [version, iv, ciphertext, flip(tag)],
    [version, flip(iv), ciphertext, tag],
    [version, iv, ciphertext.slice(2), tag],
  ])
    assert.throws(() => box.open(forged.join('.'), context), unreadable);
});

test('a value copied to another row does not open', () => {
  const sealed = box.seal(plain, context);
  for (const other of ['mail:org-1:connection-2', 'mail:org-2:connection-1', '', `${context} `])
    assert.throws(() => box.open(sealed, other), unreadable, other);
});

test('another secret or other key labels do not open it', () => {
  const sealed = box.seal(plain, context);
  assert.throws(
    () => createSecretBox(randomBytes(48).toString('base64url')).open(sealed, context),
    unreadable,
  );
  // The labels are part of the key: the same secret with other labels is another box.
  const labelled = createSecretBox(secret, { salt: 'an-app', info: 'its-own/v1' });
  assert.throws(() => labelled.open(sealed, context), unreadable);
  assert.equal(labelled.open(labelled.seal(plain, context), context), plain);
  assert.throws(() => createSecretBox(''), /needs a secret/);
});

test('the stored format is v1.<iv>.<ciphertext>.<tag>', () => {
  const sealed = box.seal(plain, context);
  assert.match(sealed, /^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/);
  const [, iv, , tag] = sealed.split('.');
  assert.equal(Buffer.from(iv, 'base64url').length, 12);
  assert.equal(Buffer.from(tag, 'base64url').length, 16);
  for (const bad of [
    '',
    'v2' + sealed.slice(2),
    sealed.replace(/^v1\./, ''),
    `${sealed}.extra`,
    'v1.***.***.***',
    plain,
  ])
    assert.throws(() => box.open(bad, context), unreadable, bad);
});

test('values sealed by KnightCMS before this package existed still open with its labels', () => {
  // Sealed on 10 December 2026 by KnightCMS's own code (src/cms/server/secret-box.ts, since
  // removed) with this made-up secret. If this stops opening, every secret KnightCMS has stored
  // (webhook signing secrets, mail connections, credentials) stops opening too.
  const knightcms = createSecretBox('frozen-test-auth-secret-2026-12-10-not-a-real-secret', {
    salt: 'bitakit-cms',
    info: 'cms/webhook-secret/v1',
  });
  assert.equal(
    knightcms.open(
      'v1.nMyspHsb-HTNX6LR.7RIyLt-wByQjY7IMUp_RLy-fkPsTINPA5wDnht8.nCtsR1vteziwNq_lyxmhTA',
      'org_frozen:webhook_frozen',
    ),
    'whsec_frozen_value_äöü_✓',
  );
});
