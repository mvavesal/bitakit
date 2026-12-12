import { defineEmailTemplate } from '../index.js';
export default defineEmailTemplate({
  id: 'email-blocks.receipt',
  title: 'emailConcept.receipt',
  source: 'builtin',
  tags: ['order', 'receipt', 'service'],
  document: {
    version: 1,
    subject: 'Your receipt · {{order.number}}',
    preheader: 'Everything in one place.',
    direction: 'ltr',
    backgroundColor: '#E9EEF2',
    paperColor: '#FFFFFF',
    blocks: [
      {
        id: 'brand',
        type: 'email-blocks.footer',
        values: { text: '{{organization.name}} / RECEIPT', foreground: '#52616B', padding: 24 },
      },
      {
        id: 'title',
        type: 'email-blocks.heading',
        values: { text: 'Thank you for your order.', fontSize: 30, padding: 24 },
      },
      {
        id: 'intro',
        type: 'email-blocks.text',
        values: {
          text: 'Hi {{customer.name}},\nHere is your order summary. Keep this email for your records.',
          foreground: '#52616B',
        },
      },
      { id: 'line', type: 'email-blocks.divider', values: {} },
      {
        id: 'items',
        type: 'email-blocks.table',
        values: {
          labelHeader: 'ORDER DETAILS',
          valueHeader: '',
          rows: [
            { id: 'one', label: 'Order', value: '{{order.number}}' },
            { id: 'two', label: 'Total', value: '{{order.total}}' },
            { id: 'three', label: 'Payment', value: '{{order.paymentMethod}}' },
          ],
        },
      },
      {
        id: 'button',
        type: 'email-blocks.button',
        values: {
          text: 'View your order',
          href: 'https://example.com',
          color: '#244B5A',
          padding: 24,
        },
      },
      {
        id: 'footer',
        type: 'email-blocks.footer',
        values: { text: 'Need a hand? Reply to this email.\n{{organization.name}}', padding: 24 },
      },
    ],
  },
});
