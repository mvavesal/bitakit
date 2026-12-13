/**
 * A plugin adds a block or an email to start from by file:
 * `contributions/email-blocks/<name>.ts` (`defineEmailBlock`) and
 * `contributions/email-templates/<name>.ts` (`defineEmailTemplate`). The id is `<plugin>.<file name>`.
 */
export default function discovery() {
  return [
    {
      name: 'email-blocks',
      directory: 'email-blocks',
      from: '@bitakit/email-designer',
      runtime: 'both',
      normalize: 'discoverEmailBlocks',
      scaffold: {
        command: 'email-block',
        description: 'Add a divider to the designer and server renderer.',
        plugin: 'email-designer',
        source: ({
          plugin,
          name,
          title,
        }) => `import { defineEmailBlock } from '@bitakit/email-designer';
import { standardBlocks } from '@bitakit/email-designer/blocks';

const divider = standardBlocks.find((entry) => entry.id === 'email-blocks.divider')!;
export default defineEmailBlock({ ...divider, id: '${plugin}.${name}', title: '${title}' });
`,
      },
    },
    {
      name: 'email-templates',
      directory: 'email-templates',
      from: '@bitakit/email-designer',
      normalize: 'discoverEmailTemplates',
      scaffold: {
        command: 'email-template',
        description: 'Add a starting email to the template picker.',
        plugin: 'email-designer',
        source: ({
          plugin,
          name,
          title,
        }) => `import { defineEmailTemplate } from '@bitakit/email-designer';

export default defineEmailTemplate({
  id: '${plugin}.${name}', source: 'plugin', title: '${title}',
  document: {
    version: 1, subject: '${title}', preheader: '', direction: 'ltr',
    blocks: [{ id: 'welcome', type: 'email-blocks.heading', values: { text: '${title}' } }],
  },
});
`,
      },
    },
    {
      name: 'email-styles',
      directory: 'email-styles',
      from: '@bitakit/email-designer',
      normalize: 'discoverEmailStyles',
      scaffold: {
        command: 'email-style',
        description: 'Offer a reusable brand style when creating email drafts.',
        plugin: 'email-designer',
        source: ({
          plugin,
          name,
          title,
        }) => `import { defineEmailStyle } from '@bitakit/email-designer';

export default defineEmailStyle({
  id: '${plugin}.${name}', name: '${title}', fontFamily: 'Arial',
  accent: '#155e75', foreground: '#172554', background: '#f1f5f9',
  paper: '#ffffff', buttonText: '#ffffff',
});
`,
      },
    },
  ];
}
