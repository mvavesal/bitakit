import { defineEmailTemplate } from '../index.js';
export default defineEmailTemplate({
  source: 'builtin',
  tags: ['newsletter', 'editorial'],
  id: 'email-blocks.editorial',
  title: 'emailDesigns.editorial',
  document: {
    version: 1,
    subject: 'News from {{organization.name}}',
    preheader: 'Ideas worth sharing.',
    direction: 'ltr',
    backgroundColor: '#EEE9DF',
    paperColor: '#FFFCF5',
    blocks: [
      {
        id: 'brand',
        type: 'email-blocks.footer',
        values: { text: '{{organization.name}} · JOURNAL' },
      },
      {
        id: 'heading',
        type: 'email-blocks.heading',
        values: { text: 'Something worth sharing.', fontSize: 40 },
      },
      {
        id: 'intro',
        type: 'email-blocks.text',
        values: {
          text: 'A little inspiration. A fresh perspective. Your latest stories, in one place.',
        },
      },
      { id: 'divider', type: 'email-blocks.divider', values: {} },
      {
        id: 'columns',
        type: 'email-blocks.columns',
        values: { columnCount: '2' },
        children: [
          [
            {
              id: 'left',
              type: 'email-blocks.text',
              values: { text: 'Discover\nMake room for a new idea.' },
            },
          ],
          [
            {
              id: 'right',
              type: 'email-blocks.text',
              values: { text: 'Explore\nFind your next favourite story.' },
            },
          ],
        ],
      },
      {
        id: 'action',
        type: 'email-blocks.button',
        values: { text: 'Read the stories', href: 'https://example.com', color: '#74533F' },
      },
      { id: 'footer', type: 'email-blocks.footer', values: { text: '{{organization.name}}' } },
    ],
  },
});
