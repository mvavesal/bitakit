import { defineEmailTemplate } from '../index.js';
export default defineEmailTemplate({
  source: 'builtin',
  tags: ['service', 'minimal'],
  id: 'email-blocks.minimal',
  title: 'emailDesigns.minimal',
  document: {
    version: 1,
    subject: '{{organization.name}}',
    preheader: '',
    direction: 'ltr',
    backgroundColor: '#F3F4F6',
    paperColor: '#FFFFFF',
    blocks: [
      { id: 'brand', type: 'email-blocks.footer', values: { text: '{{organization.name}}' } },
      {
        id: 'heading',
        type: 'email-blocks.heading',
        values: { text: 'A simple message.', fontSize: 28 },
      },
      {
        id: 'body',
        type: 'email-blocks.text',
        values: { text: 'Hello {{customer.name}},\nYour next chapter starts here.' },
      },
      {
        id: 'action',
        type: 'email-blocks.button',
        values: { text: 'Learn more', href: 'https://example.com', color: '#18181B' },
      },
      { id: 'divider', type: 'email-blocks.divider', values: {} },
      { id: 'footer', type: 'email-blocks.footer', values: { text: '{{organization.name}}' } },
    ],
  },
});
