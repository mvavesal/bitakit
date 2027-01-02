import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { mailLayout, neutralBranding } from '../dist/layout.js';
import {
  checkSystemEmail,
  fillSystemEmail,
  pickSystemEmailLanguage,
} from '../dist/system-emails.js';
import { createSystemEmails, readSystemEmailFolders } from '../dist/server.js';
import { generate } from '../discovery.mjs';

const reset = {
  'email.json': {
    level: 'organization',
    title: 'Password reset',
    values: { name: 'text', link: 'link', hours: 'hours' },
    required: ['link'],
  },
  'en.json': {
    subject: 'Reset your password',
    blocks: [
      { type: 'heading', text: 'Hello {{name}},' },
      { type: 'text', text: 'Choose a **new** password.' },
      { type: 'button', text: 'Choose a password', href: '{{link}}' },
      { type: 'note', text: 'The link works for {{hours}}.', when: 'hours' },
    ],
  },
  'de.json': {
    subject: 'Passwort zurücksetzen',
    blocks: [
      { type: 'text', text: 'Wähle ein neues Passwort.' },
      { type: 'button', text: 'Passwort wählen', href: '{{link}}' },
    ],
  },
};
/** An app folder with one plugin that brings the email above. */
async function app(files = reset) {
  const root = await mkdtemp(path.join(tmpdir(), 'bitakit-email-'));
  const folder = path.join(root, 'src/plugins/accounts/contributions/system-emails/reset');
  await mkdir(folder, { recursive: true });
  for (const [name, content] of Object.entries(files))
    await writeFile(
      path.join(folder, name),
      typeof content === 'string' ? content : JSON.stringify(content),
    );
  await mkdir(path.join(root, 'src/plugins/plain'), { recursive: true });
  return root;
}
const modules = (root) => [
  { id: 'app', directory: path.join(root, 'src') },
  { id: 'accounts', directory: path.join(root, 'src/plugins/accounts') },
  { id: 'plain', directory: path.join(root, 'src/plugins/plain') },
];

test('the layout draws an email in the app’s look and escapes what it is given', () => {
  const layout = mailLayout({ branding: { productName: 'Acme', accentColor: '#FF0000' } });
  assert.equal(layout.defaultBranding.productName, 'Acme');
  assert.equal(layout.defaultBranding.accentColor, '#ff0000');
  assert.equal(layout.defaultBranding.textColor, neutralBranding.textColor);
  const drawn = layout.renderSystemMail({
    subject: 'Hello',
    text: 'Open it\n',
    blocks: [
      { type: 'heading', text: '<b>Hi</b>' },
      { type: 'button', text: 'Open', href: 'https://acme.example/x' },
      { type: 'button', text: 'Bad', href: 'javascript:alert(1)' },
    ],
  });
  assert.ok(drawn.html.includes('&lt;b&gt;Hi&lt;/b&gt;') && !drawn.html.includes('<b>Hi</b>'));
  assert.ok(drawn.html.includes('href="https://acme.example/x"'));
  assert.ok(!drawn.html.includes('javascript:'));
  assert.ok(drawn.html.includes('Acme') && drawn.html.includes('#ff0000'));

  // Stored layers: the nearest non-empty, valid value wins, field by field.
  const look = layout.resolveBranding(
    { productName: '', accentColor: 'red' },
    { productName: 'Team', accentColor: '#00ff00' },
  );
  assert.equal(look.productName, 'Team');
  assert.equal(look.accentColor, '#00ff00');
  // An app that says nothing about itself gets the neutral look and no footer of its own.
  assert.ok(!mailLayout().renderSystemMail({ subject: 'S', text: 'T' }).text.includes('-- '));
  const withAbout = mailLayout({
    branding: { productName: 'Acme' },
    about: () => 'Notes for teams.',
    links: [{ label: 'acme.example', href: 'https://acme.example' }],
  }).renderSystemMail({ subject: 'S', text: 'T' });
  assert.ok(withAbout.text.includes('Acme · Notes for teams.'));
});

test('an email keeps its space and round corners where a mail app collapses table borders', () => {
  const { html } = mailLayout().renderSystemMail({ subject: 'S', text: 'T' });
  const tables = [...html.matchAll(/<table [^>]*style="([^"]*)"/g)].map(([, style]) => style);
  const cards = tables.filter((style) => style.includes('border-radius'));
  // A collapsed table has no padding of its own, and its border has square corners.
  assert.ok(tables.length > cards.length && cards.length === 1);
  assert.ok(tables.every((style) => !style.includes('padding')));
  assert.match(cards[0], /border-collapse:separate/);
});

test('a centered opening replaces the header only for the opted-in email', async () => {
  const image = { type: 'image', src: '/hands.png', width: 140, text: 'High five' };
  const root = await app({
    ...reset,
    'email.json': { ...reset['email.json'], opening: 'centered' },
    'en.json': { ...reset['en.json'], blocks: [image, ...reset['en.json'].blocks] },
  });
  try {
    const [email] = await readSystemEmailFolders({
      folders: [
        { plugin: 'accounts', directory: 'src/plugins/accounts/contributions/system-emails' },
      ],
      root,
    });
    const values = { name: '<Alex>', link: 'https://acme.example/reset' };
    const mail = fillSystemEmail(email, email.texts.en, values, 'en');
    const layout = mailLayout({ icon: '/logo.png', about: () => 'An example footer.' });
    const options = { assetBase: 'https://acme.example' };
    const rendered = layout.renderSystemMail(mail, null, options);
    assert.match(rendered.html, /align="center"[^>]*><img src="https:\/\/acme.example\/hands.png"/);
    assert.match(rendered.html, /align="center"[^>]*><h1 [^>]+>Hello &lt;Alex&gt;,<\/h1>/);
    assert.doesNotMatch(rendered.html, /logo\.png|<Alex>|#f0f0f2/);
    assert.equal(rendered.html.match(/<h1 /g)?.length, 1);
    assert.equal(rendered.html.match(/hands\.png/g)?.length, 1);
    assert.ok(rendered.html.includes('An example footer.'));
    const standard = layout.renderSystemMail({ ...mail, opening: undefined }, null, options);
    assert.match(standard.html, /logo\.png/);
    assert.equal(rendered.text, standard.text);
    const noImage = layout.renderSystemMail(mail);
    assert.doesNotMatch(noImage.html, /<img /);
    assert.match(noImage.html, /<h1 [^>]+>Hello &lt;Alex&gt;,<\/h1>/);
    const otherLanguage = fillSystemEmail(email, email.texts.de, values, 'de');
    assert.match(layout.renderSystemMail(otherLanguage, null, options).html, /logo\.png/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Gmail contrast layers are limited to white button labels with a centered opening', () => {
  const layout = mailLayout({ branding: { accentColor: '#0f743c' } });
  const title = { type: 'heading', text: 'Hi' };
  const link = { type: 'button', text: 'Open <Team> & go', href: 'https://acme.example/home' };
  const mail = {
    subject: 'Hi',
    text: 'Open the workspace',
    opening: 'centered',
    blocks: [title, link],
  };
  const { html, text } = layout.renderSystemMail(mail);
  assert.match(html, /<body class="bk-mail"/);
  assert.match(html, /u \+ \.bk-mail \.bk-screen\{[^}]*mix-blend-mode:screen/);
  assert.match(html, /u \+ \.bk-mail \.bk-difference\{[^}]*mix-blend-mode:difference/);
  assert.ok(html.includes('background:#0f743c;background-image:linear-gradient(#0f743c,#0f743c)'));
  assert.ok(
    html.includes(
      '<span class="bk-screen"><span class="bk-difference">Open &lt;Team&gt; &amp; go</span></span></a>',
    ),
  );
  assert.match(html, /href="https:\/\/acme.example\/home" style="[^"]*color:#ffffff/);
  assert.equal(text, mail.text);
  const light = layout.renderSystemMail(mail, { accentColor: '#ffffee' });
  assert.match(light.html, /color:#18181b;text-decoration:none">Open &lt;Team&gt; &amp; go<\/a>/);
  for (const other of [
    light,
    layout.renderSystemMail({ ...mail, opening: undefined }),
    layout.renderSystemMail({ ...mail, blocks: [link] }),
    layout.renderSystemMail({ ...mail, blocks: [title] }),
    layout.renderSystemMail({ ...mail, blocks: [title, { ...link, href: 'javascript:alert(1)' }] }),
  ])
    assert.doesNotMatch(
      other.html,
      /bk-mail|bk-screen|bk-difference|mix-blend-mode|linear-gradient|javascript:/,
    );
});

test('a centered heading can stand alone and never repeats the text fallback', () => {
  const layout = mailLayout();
  const { html } = layout.renderSystemMail({
    subject: 'Hi',
    text: 'Hello',
    opening: 'centered',
    blocks: [{ type: 'heading', text: 'Hello' }],
  });
  assert.match(html, /align="center"[^>]*><h1 [^>]+>Hello<\/h1>/);
  assert.equal(html.match(/Hello/g)?.length, 1);
});

test('an email file is checked, picked by language and filled with a send’s values', async () => {
  const root = await app();
  try {
    const folders = [
      { plugin: 'accounts', directory: 'src/plugins/accounts/contributions/system-emails' },
    ];
    const [email] = await readSystemEmailFolders({ folders, root });
    assert.equal(email.id, 'accounts.reset');
    assert.deepEqual(Object.keys(email.texts).sort(), ['de', 'en']);
    assert.deepEqual(checkSystemEmail(email, 'accounts'), []);
    assert.equal(pickSystemEmailLanguage(['en', 'de'], ['de-AT']), 'de');
    assert.equal(pickSystemEmailLanguage(['en', 'de'], ['fr', null]), 'en');

    const filled = fillSystemEmail(
      email,
      email.texts.en,
      { link: 'https://acme.example/reset', hours: 2 },
      'en',
    );
    assert.equal(filled.subject, 'Reset your password');
    assert.equal(filled.blocks[0].text, 'Hello,', 'an empty value leaves no gap');
    assert.ok(filled.text.includes('The link works for 2 hours.'));
    assert.throws(() => fillSystemEmail(email, email.texts.en, {}, 'en'), /Missing values: link/);
    assert.throws(
      () => fillSystemEmail(email, email.texts.en, { link: 'javascript:alert(1)' }, 'en'),
      /must be an http\(s\) address/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a mistake in a file stops with the file and the reason', async () => {
  const root = await app({ ...reset, 'de.json': '{ not json' });
  try {
    await assert.rejects(
      readSystemEmailFolders({
        folders: [
          { plugin: 'accounts', directory: 'src/plugins/accounts/contributions/system-emails' },
        ],
        root,
      }),
      /reset\/de\.json is not valid JSON/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('generation lists the folders, and the service sends what they hold', async () => {
  const root = await app();
  try {
    await generate({ root, directory: path.join(root, 'src'), modules: modules(root) });
    const listed = JSON.parse(
      await readFile(path.join(root, 'src/bitakit.gen.email.json'), 'utf8'),
    );
    assert.deepEqual(listed, [
      { plugin: 'accounts', directory: 'src/plugins/accounts/contributions/system-emails' },
    ]);

    const sent = [];
    const emails = createSystemEmails(
      { branding: { productName: 'Acme' }, root, address: 'https://acme.example' },
      async (message) => {
        sent.push(message);
        return { messageId: `m${sent.length}` };
      },
    );
    assert.deepEqual(
      (await emails.list()).map((email) => email.id),
      ['accounts.reset'],
    );
    const answer = await emails.send({
      id: 'accounts.reset',
      to: 'ada@example.test',
      values: { name: 'Ada', link: 'https://acme.example/reset?token=t' },
      locale: ['de'],
      branding: [null, { accentColor: '#123456' }],
    });
    assert.deepEqual(answer, { messageId: 'm1' });
    assert.equal(sent[0].to, 'ada@example.test');
    assert.equal(sent[0].subject, 'Passwort zurücksetzen');
    assert.ok(sent[0].html.includes('#123456') && sent[0].html.includes('lang="de"'));
    assert.ok(sent[0].text.includes('https://acme.example/reset?token=t'));

    // A later source wins language by language; the folders stay the base.
    const remove = emails.addSource({
      id: 'own',
      list: async () => [],
      find: async (id, scope) =>
        id === 'accounts.reset' && scope?.organizationId === 'org1'
          ? {
              ...listedEmail,
              texts: {
                de: { subject: 'Eigener Text', blocks: [{ type: 'text', text: 'Hallo.' }] },
              },
            }
          : null,
    });
    const listedEmail = (await emails.list())[0];
    const own = await emails.render({
      id: 'accounts.reset',
      values: { link: 'https://acme.example/r' },
      locale: 'de',
      scope: { organizationId: 'org1' },
    });
    assert.equal(own.subject, 'Eigener Text');
    const english = await emails.render({
      id: 'accounts.reset',
      values: { link: 'https://acme.example/r' },
      locale: 'en',
      scope: { organizationId: 'org1' },
    });
    assert.equal(english.subject, 'Reset your password');
    remove();

    // No such email: nothing is sent, unless the sender gave a fixed text.
    assert.equal(await emails.send({ id: 'accounts.unknown', to: 'ada@example.test' }), null);
    const fixed = await emails.render({
      id: 'accounts.unknown',
      fallback: { subject: 'Fixed', text: 'A fixed text.\n' },
    });
    assert.equal(fixed.subject, 'Fixed');

    // Without folders the list goes away again.
    await generate({ root, directory: path.join(root, 'src'), modules: [modules(root)[2]] });
    await assert.rejects(readFile(path.join(root, 'src/bitakit.gen.email.json'), 'utf8'), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
