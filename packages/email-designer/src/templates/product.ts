import { defineEmailTemplate } from '../index.js';
export default defineEmailTemplate({
  id: 'email-blocks.product',
  title: 'emailConcept.product',
  source: 'builtin',
  tags: ['offer', 'product', 'bold'],
  document: {
    version: 1,
    subject: 'Meet your next favourite.',
    preheader: 'A new collection, made for you.',
    direction: 'ltr',
    backgroundColor: '#D8E8D7',
    paperColor: '#F5FAF0',
    blocks: [
      {
        id: 'brand',
        type: 'email-blocks.footer',
        values: {
          text: '{{organization.name}} / NEW COLLECTION',
          background: '#173E35',
          foreground: '#D9F7A3',
          padding: 28,
        },
      },
      {
        id: 'title',
        type: 'email-blocks.heading',
        values: {
          text: 'Less ordinary.\nMore you.',
          fontSize: 48,
          background: '#173E35',
          foreground: '#D9F7A3',
          padding: 36,
        },
      },
      {
        id: 'intro',
        type: 'email-blocks.text',
        values: {
          text: 'Thoughtfully made. Ready for every day.\nExplore what’s new in the collection.',
          fontSize: 20,
          padding: 28,
        },
      },
      {
        id: 'features',
        type: 'email-blocks.columns',
        values: { columnCount: '2', padding: 24 },
        children: [
          [
            {
              id: 'left',
              type: 'email-blocks.heading',
              values: { text: '01\nConsidered.', fontSize: 24 },
            },
            {
              id: 'lt',
              type: 'email-blocks.text',
              values: { text: 'Details that make a difference.' },
            },
          ],
          [
            {
              id: 'right',
              type: 'email-blocks.heading',
              values: { text: '02\nMade to last.', fontSize: 24 },
            },
            {
              id: 'rt',
              type: 'email-blocks.text',
              values: { text: 'Quality you’ll come back to.' },
            },
          ],
        ],
      },
      {
        id: 'button',
        type: 'email-blocks.button',
        values: {
          text: 'Discover the collection',
          href: 'https://example.com',
          color: '#173E35',
          foreground: '#D9F7A3',
          padding: 28,
        },
      },
      {
        id: 'footer',
        type: 'email-blocks.footer',
        values: { text: '{{organization.name}} · New possibilities.', padding: 24 },
      },
    ],
  },
});
