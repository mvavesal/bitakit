'use client';
// The plugin's own screens and the kit they are drawn with, for a replacement that keeps most of them:
// `import { EmailEditor, standardDesignerParts } from '@bitakit/email-designer/standard'`.
export { EmailList, EmailStatus, emailName, emailPath } from './ui/components/email-list.js';
export { EmailEditor } from './ui/components/email-editor.js';
export { standardDesignerParts, useStandardDesignerKit } from './ui/components/kit.js';
export type { EmailsApi } from './services/emails.js';
