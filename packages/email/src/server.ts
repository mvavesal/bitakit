import { defineContract, getService } from '@bitakit/core';
import { defineService } from '@bitakit/core/server';
import { emailService } from './index.js';
import {
  mailLayout,
  type BrandingLayer,
  type MailLayout,
  type MailPlatform,
  type RenderedMail,
  type SystemMail,
} from './layout.js';
import {
  fillSystemEmail,
  mergeSystemEmails,
  pickSystemEmailLanguage,
  type SystemEmail,
  type SystemEmailScope,
  type SystemEmailSource,
  type SystemEmailValues,
} from './system-emails.js';
import {
  folderSystemEmails,
  generatedSystemEmailFolders,
  type SystemEmailFolder,
} from './server/folders.js';

export {
  folderSystemEmails,
  generatedSystemEmailFolders,
  readSystemEmailFolders,
  systemEmailFolder,
  systemEmailFoldersFile,
  type SystemEmailFolder,
  type SystemEmailFolders,
} from './server/folders.js';

// System emails of an app: what its plugins bring as files
// (`contributions/system-emails/<name>/`), drawn in the app's look and sent through the app's
// email provider (`emailService`). One file in the app:
//
//   src/server/services/system-emails.ts
//   export default defineSystemEmails({ branding: { productName: 'My app', accentColor: '#1daa61' } });

/** One system email to draw: which one, the values of this send, the language and the look. */
export type SystemEmailRequest = {
  /** `<plugin>.<name>`, as the email's folder says. */
  id: string;
  values?: SystemEmailValues;
  /** The wanted languages, best first (a person's, a request's); English when none fits. */
  locale?: string | null | readonly (string | null | undefined)[];
  /** Stored looks, nearest first (a workspace's, an organization's); the app's own is the base. */
  branding?: BrandingLayer | null | readonly (BrandingLayer | null | undefined)[];
  /** Whose email it is, for sources that keep their own versions per organization. */
  scope?: SystemEmailScope;
  /** What to draw when no source has the email (an older fixed text). */
  fallback?: SystemMail;
  /** Adds " · <name>" to the subject. */
  productSuffix?: boolean;
};
export type SystemEmailSend = SystemEmailRequest & { to: string };

export interface SystemEmails {
  /** The app's layout: the same functions a styling page previews with. */
  readonly layout: MailLayout;
  /** The app's own address, when known: a sender makes a path of the app a full link with it. */
  readonly address?: string;
  /**
   * Adds a source that is asked before the folders (a database behind a settings page, a
   * workspace's own version). It wins language by language. Returns how to take it away again.
   */
  addSource(source: SystemEmailSource): () => void;
  /** Every system email of the folders, for lists and the check at the start. */
  list(): Promise<readonly SystemEmail[]>;
  /** One email with the languages the sources have for a scope; null when none has it. */
  find(id: string, scope?: SystemEmailScope): Promise<SystemEmail | null>;
  /** The drawn email; null when no source has it and no fallback was given. */
  render(request: SystemEmailRequest): Promise<RenderedMail | null>;
  /**
   * Draws and sends it through the app's email provider. null: nothing to send (see `render`).
   * Throws when a required value is missing, or when the app has no email provider.
   */
  send(request: SystemEmailSend): Promise<{ messageId: string } | null>;
}
/** `getService(services, systemEmails).send({ id: 'better-auth.reset', to, values: { link } })`. */
// Not `email.system`: `email` is the send contract itself, and a service cannot lie under another.
export const systemEmails = defineContract('system-emails').of<SystemEmails>();

export type SystemEmailOptions = MailPlatform & {
  /**
   * The app's own address, for its icon and for pictures a text names by path. Default: the
   * `BETTER_AUTH_URL` environment variable.
   */
  address?: string;
  /** The folders to read. Default: what generation found (`src/bitakit.gen.email.json`). */
  folders?: readonly SystemEmailFolder[];
  /** Read the files again for every question. Default: outside production. */
  reload?: boolean;
  /** The app's root. Default: the working directory. */
  root?: string;
};

const list = <T>(value: T | readonly T[] | null | undefined): T[] =>
  value == null ? [] : Array.isArray(value) ? [...(value as readonly T[])] : [value as T];

/** The system emails over sources, without a server around them (tests, scripts). */
export function createSystemEmails(
  options: SystemEmailOptions,
  deliver: (message: { to: string; subject: string; text: string; html: string }) => Promise<{
    messageId: string;
  }>,
): SystemEmails {
  const layout = mailLayout(options);
  const address = options.address ?? process.env.BETTER_AUTH_URL;
  let folders: Promise<SystemEmailSource> | undefined;
  // The folders are found once; their files are read by the source's own rule (`reload`).
  const base = () =>
    (folders ??= (async () =>
      folderSystemEmails({
        folders: options.folders ?? (await generatedSystemEmailFolders(options.root)),
        root: options.root,
        reload: options.reload,
      }))());
  const added: SystemEmailSource[] = [];
  const service: SystemEmails = {
    layout,
    address,
    addSource(source) {
      added.unshift(source);
      return () => {
        const at = added.indexOf(source);
        if (at >= 0) added.splice(at, 1);
      };
    },
    list: async () => (await base()).list(),
    async find(id, scope = null) {
      const sources = [...added, await base()];
      return mergeSystemEmails(await Promise.all(sources.map((source) => source.find(id, scope))));
    },
    async render(request) {
      const email = await service.find(request.id, request.scope ?? null);
      const locale = email
        ? pickSystemEmailLanguage(Object.keys(email.texts), list(request.locale))
        : (list(request.locale).find((item): item is string => !!item) ?? 'en');
      const text = email?.texts[locale];
      const mail =
        email && text ? fillSystemEmail(email, text, request.values ?? {}, locale) : null;
      if (!mail && !request.fallback) return null;
      const layers = list(request.branding).filter((layer): layer is BrandingLayer => !!layer);
      return layout.renderSystemMail(
        mail ?? request.fallback!,
        layers.length ? layout.resolveBranding(...layers) : layout.defaultBranding,
        { lang: locale, assetBase: address, productSuffix: request.productSuffix },
      );
    },
    async send(request) {
      const rendered = await service.render(request);
      return rendered ? deliver({ to: request.to, ...rendered }) : null;
    },
  };
  return service;
}

/**
 * The app's system emails as a server service (`src/server/services/system-emails.ts`). It sends
 * through the app's email provider, which it looks up at the first send.
 */
export function defineSystemEmails(options: SystemEmailOptions = {}) {
  return defineService(
    ({ services }) =>
      createSystemEmails(options, (message) => {
        let provider;
        try {
          provider = getService(services, emailService);
        } catch {
          throw new Error(
            'No email provider: install one (such as @bitakit/nodemailer) or provide `emailService`.',
          );
        }
        return provider.send(message);
      }),
    { provides: systemEmails },
  );
}
