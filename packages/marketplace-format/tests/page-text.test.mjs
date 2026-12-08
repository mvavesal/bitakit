import assert from 'node:assert/strict';
import test from 'node:test';
import { generatedBlocks, pageSections, readPageText } from '@bitakit/marketplace-format';

test('the outline has eight sections; two are part of every page', () => {
  assert.deepEqual(
    pageSections.map((section) => [section.id, section.title, section.always]),
    [
      ['what-you-get', 'What you get', true],
      ['set-it-up', 'Set it up', false],
      ['how-to-use', 'How to use it', true],
      ['configuration', 'Configuration', false],
      ['permissions', 'Permissions', false],
      ['extend-it', 'Extend it', false],
      ['good-to-know', 'Good to know', false],
      ['support', 'Support', false],
    ],
  );
});

test('sections are found by their second-level heading, with the text under each', () => {
  const page = readPageText(
    [
      '# Price badge',
      '',
      'Shows a price.',
      '',
      '## What you get',
      '',
      'A page and **two** Actions.',
      '',
      '- `price-badge.discount`',
      '- `price-badge.reset`',
      '',
      '### Details',
      '',
      'Under a deeper heading, still this section.',
      '',
      '## How to use it',
      '',
      '1. Open the page.',
      '2. Choose a currency.',
      '',
      '## Roadmap',
      '',
      'Not a section of the outline.',
      '',
      '## Support',
      '',
    ].join('\n'),
  );
  assert.deepEqual(Object.keys(page.sections), ['what-you-get', 'how-to-use', 'support']);
  assert.match(page.sections['what-you-get'], /^A page and two Actions\./);
  assert.match(page.sections['what-you-get'], /price-badge\.discount/);
  assert.match(page.sections['what-you-get'], /still this section/);
  assert.match(page.sections['how-to-use'], /Open the page\./);
  assert.doesNotMatch(page.sections['how-to-use'], /Not a section/, 'another heading ends it');
  assert.equal(page.sections.support, '', 'a heading without text is a section, an empty one');
  assert.equal(page.sections.configuration, undefined);
});

test('a heading names its section whatever the case and punctuation', () => {
  for (const heading of [
    '## What you get',
    '## what you get',
    '## WHAT YOU GET',
    '## What you get:',
    '## What you get?',
    '## **What you get**',
    '## what-you-get',
    'What you get\n------------',
  ])
    assert.deepEqual(
      Object.keys(readPageText(`${heading}\n\nA table.\n`).sections),
      ['what-you-get'],
      heading,
    );
  assert.deepEqual(Object.keys(readPageText('## How to use it\n\nx\n').sections), ['how-to-use']);
  assert.deepEqual(Object.keys(readPageText('## how-to-use\n\nx\n').sections), ['how-to-use']);
  for (const heading of [
    '# What you get', // the title's level
    '### What you get', // deeper
    '## What you will get',
    '## What you get and more',
    'What you get',
  ])
    assert.deepEqual(readPageText(`${heading}\n\nA table.\n`).sections, {}, heading);
});

test('a heading inside a code block is no section; a section listed twice is read as one', () => {
  const page = readPageText(
    [
      '## How to use it',
      '',
      'First.',
      '',
      '```md',
      '## Permissions',
      '```',
      '',
      '## How to use it',
      '',
      'Second.',
    ].join('\n'),
  );
  assert.deepEqual(Object.keys(page.sections), ['how-to-use']);
  assert.match(page.sections['how-to-use'], /First\./);
  assert.match(page.sections['how-to-use'], /Second\./);
  assert.deepEqual(page.code, ['## Permissions']);
});

test('pictures are listed as written, wherever they stand', () => {
  const page = readPageText(
    [
      '![Overview](screenshots/01-overview-laptop.png)',
      '',
      '## How to use it',
      '',
      '1. Open it. ![On a phone](./screenshots/04-overview-phone.png "Phone")',
      '',
      '| Light | Dark |',
      '| --- | --- |',
      '| ![l](screenshots/01-overview-laptop.png) | ![d](https://example.com/dark.png) |',
      '',
      '[A link is no picture](screenshots/05-settings-laptop.png)',
      '',
      '`![in code](screenshots/code.png)`',
    ].join('\n'),
  );
  assert.deepEqual(page.images, [
    'screenshots/01-overview-laptop.png',
    './screenshots/04-overview-phone.png',
    // GFM tables are not parsed here: a table row is a paragraph, and its pictures still count.
    'screenshots/01-overview-laptop.png',
    'https://example.com/dark.png',
  ]);
});

test('a picture written by reference counts like an inline one', () => {
  const page = readPageText(
    [
      '![Overview][shot], ![collapsed][] and ![Shot]',
      '',
      '![Inline](screenshots/02-overview-laptop-dark.png)',
      '',
      '[A link by reference][shot] is no picture.',
      '',
      '[shot]: screenshots/01-overview-laptop.png "A title"',
      '[collapsed]: <./docs/diagram.png>',
    ].join('\n'),
  );
  assert.deepEqual(page.images, [
    'screenshots/01-overview-laptop.png',
    './docs/diagram.png',
    // A label names its definition whatever the case.
    'screenshots/01-overview-laptop.png',
    'screenshots/02-overview-laptop-dark.png',
  ]);
  // The definition may stand anywhere, also before the picture and inside a section.
  assert.deepEqual(
    readPageText('[d]: docs/diagram.png\n\n## How to use it\n\n1. Open it. ![A diagram][d]\n')
      .images,
    ['docs/diagram.png'],
  );
  // Without its definition a reference is plain text, as every Markdown reader shows it.
  assert.deepEqual(readPageText('![Nothing][missing]\n').images, []);
});

test('raw HTML is found; comments are not HTML and not text', () => {
  const { begin, end } = generatedBlocks.provides;
  const withComments = [
    '# Price badge',
    '',
    '<!-- What it does and for whom, in two or three sentences. -->',
    '',
    'Shows a price.',
    '',
    '## What you get',
    '',
    begin,
    end,
    '',
    '<!--',
    'A note over',
    'several lines.',
    '-->',
  ].join('\n');
  const page = readPageText(withComments);
  assert.deepEqual(page.html, []);
  assert.equal(page.sections['what-you-get'], '', 'markers and notes are not the text');
  assert.equal(
    page.length,
    '# Price badge\n\n\n\nShows a price.\n\n## What you get\n\n\n\n\n'.trim().length,
    'comments do not count as characters',
  );
  assert.equal(readPageText('  \n<!-- only a note -->\n').length, 0);

  const html = readPageText(
    [
      '<div align="center">',
      '  <img src="logo.png" width="120">',
      '</div>',
      '',
      'Press <kbd>K</kbd> to search.',
      '',
      '<!-- a note -->',
      '',
      '```html',
      '<b>in code</b>',
      '```',
    ].join('\n'),
  );
  assert.equal(html.html.length, 3, 'one block and two inline tags');
  assert.match(html.html[0], /^<div align="center">/);
  assert.deepEqual(html.html.slice(1), ['<kbd>', '</kbd>']);
  assert.deepEqual(html.images, [], 'an HTML picture is raw HTML, not a picture of the page');
  assert.deepEqual(html.code, ['<b>in code</b>']);

  // HTML between two comments of one block is still HTML.
  assert.deepEqual(readPageText('<!-- a --><img src="x.png"><!-- b -->\n\nText.').html, [
    '<!-- a --><img src="x.png"><!-- b -->',
  ]);
  assert.deepEqual(readPageText('<!-- a --> <!-- b -->\n\nText.').html, []);
});

test('code is collected from blocks and from inline code', () => {
  const page = readPageText(
    [
      'Run `npm test`, then:',
      '',
      '```sh',
      'npm install price-badge',
      'npx bitakit doctor',
      '```',
      '',
      '    indented code',
      '',
      'Not code: npm install elsewhere.',
    ].join('\n'),
  );
  assert.deepEqual(page.code, [
    'npm test',
    'npm install price-badge\nnpx bitakit doctor',
    'indented code',
  ]);
});

test('an empty text has nothing', () => {
  assert.deepEqual(readPageText(''), {
    length: 0,
    sections: {},
    images: [],
    html: [],
    code: [],
    links: [],
  });
});
