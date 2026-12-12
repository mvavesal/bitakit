import { defineEmailTemplate } from '../index.js';
export default defineEmailTemplate({
  id: 'email-blocks.celebration',
  title: 'emailConcept.celebration',
  source: 'builtin',
  tags: ['birthday', 'invitation', 'colorful'],
  document: {
    version: 1,
    subject: 'Today is all about you!',
    preheader: 'A little surprise from us.',
    direction: 'ltr',
    backgroundColor: '#FAE7E3',
    paperColor: '#FFF8EB',
    blocks: [
      {
        id: 'eyebrow',
        type: 'email-blocks.footer',
        values: {
          text: 'A LITTLE CELEBRATION',
          background: '#C64751',
          foreground: '#FFF8EB',
          align: 'center',
          padding: 28,
        },
      },
      {
        id: 'title',
        type: 'email-blocks.heading',
        values: {
          text: 'Make a wish.',
          fontSize: 58,
          fontFamily: 'Georgia, serif',
          background: '#C64751',
          foreground: '#FFF8EB',
          align: 'center',
          padding: 32,
        },
      },
      {
        id: 'sub',
        type: 'email-blocks.text',
        values: {
          text: 'This day belongs to you, {{customer.name}}.',
          fontFamily: 'Georgia, serif',
          fontSize: 22,
          align: 'center',
          padding: 28,
        },
      },
      {
        id: 'gift',
        type: 'email-blocks.heading',
        values: {
          text: 'Something special\nis waiting.',
          fontSize: 30,
          foreground: '#C64751',
          align: 'center',
          padding: 24,
        },
      },
      {
        id: 'body',
        type: 'email-blocks.text',
        values: {
          text: 'Here’s to another year of good moments. Enjoy a little treat, on us.',
          align: 'center',
          padding: 24,
        },
      },
      {
        id: 'button',
        type: 'email-blocks.button',
        values: {
          text: 'Unwrap your gift',
          href: 'https://example.com',
          color: '#C64751',
          align: 'center',
          borderRadius: 24,
        },
      },
      {
        id: 'footer',
        type: 'email-blocks.footer',
        values: { text: 'With love, {{organization.name}}', align: 'center', padding: 28 },
      },
    ],
  },
});
