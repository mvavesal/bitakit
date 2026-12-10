import { defineEmailTemplate } from '../index.js';
export default defineEmailTemplate({
  source: 'builtin',
  tags: ['welcome', 'minimal'],
  id: 'email-blocks.welcome',
  title: 'emailDesigner.starter',
  document: {
    version: 1,
    subject: 'Welcome to {{workspace.name}}',
    preheader: 'A little inspiration for your next chapter.',
    direction: 'ltr',
    blocks: [
      {
        id: 'welcome-heading',
        type: 'email-blocks.heading',
        values: { text: 'A new chapter starts here.', fontSize: 32 },
      },
      {
        id: 'welcome-text',
        type: 'email-blocks.text',
        values: {
          text: 'Hello {{customer.name}},\nWelcome to {{workspace.name}}. Make space for your next great idea.',
        },
      },
      {
        id: 'welcome-columns',
        type: 'email-blocks.columns',
        values: { columnCount: '2' },
        children: [
          [
            {
              id: 'welcome-left',
              type: 'email-blocks.text',
              values: { text: 'Create together\nOne place for your team and its ideas.' },
            },
          ],
          [
            {
              id: 'welcome-right',
              type: 'email-blocks.text',
              values: { text: 'Make it yours\nA workspace that grows with you.' },
            },
          ],
        ],
      },
      {
        id: 'welcome-button',
        type: 'email-blocks.button',
        values: { text: 'Open your workspace', href: 'https://example.com', color: '#4f46e5' },
      },
      { id: 'welcome-divider', type: 'email-blocks.divider', values: {} },
      {
        id: 'welcome-footer',
        type: 'email-blocks.footer',
        values: { text: '{{workspace.name}} · Your team, connected.' },
      },
    ],
  },
});
