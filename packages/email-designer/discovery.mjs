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
      normalize: 'discoverEmailBlocks',
    },
    {
      name: 'email-templates',
      directory: 'email-templates',
      from: '@bitakit/email-designer',
      normalize: 'discoverEmailTemplates',
    },
  ];
}
