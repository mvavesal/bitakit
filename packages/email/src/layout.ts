// The one layout of every system email: plain data in, { subject, text, html } out. Pure and
// browser-safe, so a styling page renders its live preview with the very function the server
// sends with. Only the look (name, logo, colours, fonts, footer) changes; the body stays what
// the email says. Everything is escaped; links are made only from http(s) addresses; nothing is
// added for tracking (no pixels, no rewritten links, no ids).

/** What an organization or a workspace may brand. `logoUrl`: an absolute https address (or http on loopback), else no logo. */
export type MailBranding = {
  productName: string;
  logoUrl: string | null;
  accentColor: string;
  footer: string;
  textColor: string;
  backgroundColor: string;
  fontFamily: string;
  headingFont: string;
  /** how header and footer are drawn (the organization's choice). */
  frame: MailFrame;
};
/** The frame around the fixed body: where the
 *  logo sits and how large, whether the name stands beside it, the accent, and a formatted footer. Set by the organization. */
export type MailFrame = {
  logoAlign: 'left' | 'center';
  logoSize: 's' | 'm' | 'l';
  showName: boolean;
  accent: 'line' | 'band' | 'none';
  footerAlign: 'left' | 'center';
  /** Formatted footer as cleaned HTML (`cleanFooterHtml`); '' = the one-line `footer`. */
  footerHtml: string;
};
// No accent by
// default – the card has a hairline all round; the top line and the band stay choices.
export const defaultFrame: MailFrame = {
  logoAlign: 'left',
  logoSize: 'm',
  showName: false,
  accent: 'none',
  footerAlign: 'left',
  footerHtml: '',
};
export const mailFrameLimits = { footerHtml: 4000 } as const;
/** One drawn part of a system email's body (filled by `./system-emails` from a plugin's email file):
 *  heading, text, a button with its address, a one-time code, a quiet note. Plain strings; the layout escapes them. */
export type MailBlock =
  | { type: 'heading' | 'text' | 'code' | 'note'; text: string }
  | { type: 'button'; text: string; href: string }
  /** one item per line; `image`: `text` describes it, `src` a fixed https address or a path on the app's address. */
  | { type: 'list'; text: string; ordered?: boolean }
  | { type: 'image'; text: string; src: string; width?: number };
/** `blocks`: the body's parts for the HTML part; `text` then is the same content as plain text. Without blocks the HTML
 *  part is made from `text` (the older fixed mails). */
export type SystemMail = {
  subject: string;
  text: string;
  blocks?: readonly MailBlock[];
  /** Use the leading heading and optional preceding image in place of the brand header. */
  opening?: 'centered';
};
export type RenderedMail = { subject: string; text: string; html: string };

export const mailBrandingLimits = {
  productName: 60,
  senderName: 80,
  footer: 180,
  address: 191,
  logoUrl: 2048,
} as const;
export const accentPattern = /^#[0-9a-f]{6}$/i;
/** Fonts every mail client has (brand kit and email brand styles offer the same list). */
export const brandFonts = [
  'Arial, sans-serif',
  'Helvetica, Arial, sans-serif',
  'Georgia, serif',
  'Verdana, sans-serif',
  'Tahoma, sans-serif',
  'Trebuchet MS, sans-serif',
  'Times New Roman, serif',
  'Courier New, monospace',
] as const;
/**
 * The look while nobody has set one: neutral colours and a font every mail app has. An app gives
 * its own name and colours with `mailLayout({ branding })`.
 */
export const neutralBranding: MailBranding = {
  productName: 'App',
  logoUrl: null,
  accentColor: '#18181b',
  footer: '',
  textColor: '#27272a',
  backgroundColor: '#f4f4f5',
  fontFamily: 'Helvetica, Arial, sans-serif',
  headingFont: '',
  frame: defaultFrame,
};
/**
 * What an app says about itself, for emails nobody has styled yet: its default look, and (only
 * while an email still carries the app's own name) its icon beside the name and a short footer.
 */
export type MailPlatform = {
  /** The app's default look; fields left out are neutral. */
  branding?: Partial<MailBranding>;
  /** A path on the app's own address (a PNG; mail apps rarely show SVG), shown while no logo is set. */
  icon?: string;
  /** Public addresses under the footer line. */
  links?: readonly { label: string; href: string }[];
  /** One sentence about the app, in the email's language; '' for none. */
  about?(lang: string): string;
};
/** A font list as stored (names, commas, quotes); anything else falls back to the default. */
export const fontPattern = /^[\p{L}\p{N}\s,'"-]{1,120}$/u;

/** One line, no control characters (names end up in headers and the footer). */
export const oneLine = (value: string, max = 200) =>
  value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const escape = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
/** An address an <img> may load: https anywhere, http only on loopback (development). */
export function safeImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol === 'https:') return url.toString();
    if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      return url.toString();
  } catch {
    /* not an absolute address */
  }
  return null;
}
/** One layer of branding as stored: empty strings and null mean „inherit“. */
export type BrandingLayer =
  | {
      productName?: string;
      logoUrl?: string | null;
      accentColor?: string;
      footer?: string;
      textColor?: string;
      backgroundColor?: string;
      fontFamily?: string;
      headingFont?: string;
      frame?: unknown;
    }
  | null
  | undefined;
const decode = (value: string) =>
  value
    .replace(/&nbsp;/g, '\u00a0')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&');
/** A link a footer may carry: http(s) or mailto, no credentials. */
function safeLink(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'mailto:') return url.toString();
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password)
      return url.toString();
  } catch {
    /* not an absolute address */
  }
  return null;
}
const footerTags = new Set([
  'p',
  'br',
  'hr',
  'strong',
  'em',
  'u',
  's',
  'a',
  'ul',
  'ol',
  'li',
  'h2',
  'h3',
  'blockquote',
]);
const footerAlias: Record<string, string> = {
  b: 'strong',
  i: 'em',
  del: 's',
  strike: 's',
  div: 'p',
  h1: 'h2',
  h4: 'h3',
  h5: 'h3',
  h6: 'h3',
};
/** The formatted footer as it may be stored and sent: what the editor offers and a mail can show – paragraphs, line breaks,
 *  two heading sizes, bold, italic, underline, strike-through, lists, quotes, divider lines and links (http, https, mailto) –
 *  nothing else. No attributes survive except a checked `href`; scripts, styles, images and comments go; text is
 *  escaped again; tags are closed. Pure (no DOM), so the page's preview and the server use the same function. */
export function cleanFooterHtml(input: unknown): string {
  const source = String(input ?? '')
    .slice(0, 20_000)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|title|iframe|object|svg|math|template)\b[\s\S]*?<\/\1\s*>/gi, '');
  const out: string[] = [];
  const open: string[] = [];
  for (const part of source.split(/(<[^>]*>)/)) {
    if (!part) continue;
    const tag = /^<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>$/.exec(part);
    if (!tag) {
      out.push(escape(decode(part)));
      continue;
    }
    const closing = tag[1] === '/';
    const name = footerAlias[tag[2]!.toLowerCase()] ?? tag[2]!.toLowerCase();
    if (!footerTags.has(name)) continue;
    if (name === 'br' || name === 'hr') {
      if (!closing) out.push(`<${name}>`);
      continue;
    }
    if (closing) {
      const at = open.lastIndexOf(name);
      if (at < 0) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    if (name === 'a') {
      const found = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag[3] ?? '');
      const href = safeLink(decode(found?.[1] ?? found?.[2] ?? found?.[3] ?? ''));
      if (!href || open.includes('a')) continue;
      out.push(`<a href="${escape(href)}">`);
      open.push('a');
      continue;
    }
    out.push(`<${name}>`);
    open.push(name);
  }
  while (open.length) out.push(`</${open.pop()}>`);
  const html = out
    .join('')
    .replace(/<p>(?:\s|<br>)*<\/p>/g, '')
    .trim();
  return html.replace(/<[^>]*>/g, '').trim() ? html : '';
}
/** The footer as plain text (the text part of a mail, and the one-line `footer` older readers use): one line per paragraph,
 *  a link as „label (address)“. */
export function footerText(html: string): string {
  return decode(
    cleanFooterHtml(html)
      .replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/g, (_all, href: string, label: string) => {
        const text = label.replace(/<[^>]*>/g, '').trim();
        const address = href.replace(/^mailto:/, '');
        return !text || decode(text) === decode(address) ? address : `${text} (${address})`;
      })
      .replace(/<li>/g, '– ')
      .replace(/<br>|<hr>|<\/p>|<\/li>|<\/h2>|<\/h3>|<\/blockquote>/g, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
/** A frame as stored or sent in (an object or its JSON): unknown or missing parts fall back to the defaults, the footer is
 *  cleaned, and a footer over the limit is dropped rather than cut inside a tag. */
export function mailFrame(value: unknown): MailFrame {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      raw = null;
    }
  }
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const footerHtml = typeof data.footerHtml === 'string' ? cleanFooterHtml(data.footerHtml) : '';
  return {
    logoAlign: oneOf(data.logoAlign, ['left', 'center'] as const, defaultFrame.logoAlign),
    logoSize: oneOf(data.logoSize, ['s', 'm', 'l'] as const, defaultFrame.logoSize),
    showName: data.showName === true,
    accent: oneOf(data.accent, ['line', 'band', 'none'] as const, defaultFrame.accent),
    footerAlign: oneOf(data.footerAlign, ['left', 'center'] as const, defaultFrame.footerAlign),
    footerHtml: footerHtml.length <= mailFrameLimits.footerHtml ? footerHtml : '',
  };
}
/** A light tint of a #rrggbb colour (the header band): the colour mixed into white, as a hex value mail apps understand. */
const tint = (hex: string, share = 0.12) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.round(255 - (255 - parseInt(hex.slice(at, at + 2), 16)) * share)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
const logoHeights = { s: 24, m: 32, l: 44 } as const;

const linkPattern = /(https?:\/\/[^\s<>"']+)/g;
/** One paragraph of the fixed text: escaped, line breaks kept, http(s) addresses as links (the address itself is the label). */
function paragraph(block: string, accent: string) {
  return block
    .split('\n')
    .map((line) =>
      line
        .split(linkPattern)
        .map((part, index) =>
          index % 2 === 1
            ? `<a href="${escape(part)}" style="color:${accent};text-decoration:underline;word-break:break-all">${escape(part)}</a>`
            : escape(part),
        )
        .join(''),
    )
    .join('<br>');
}

/** Black or white, whichever reads better on a #rrggbb colour (a button's label on the accent colour). */
const readableOn = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  return (r! * 299 + g! * 587 + b! * 114) / 1000 > 150 ? '#18181b' : '#ffffff';
};
/** An address a button may open: http(s) only, no credentials. */
function buttonLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}
/** Bold words: the marks fillSystemEmail set for `**words**` of a text file; a stray mark is dropped. */
const bold = (escaped: string) =>
  escaped
    .replace(/\uE000([^\uE000\uE001]*)\uE001/g, '<strong style="font-weight:600">$1</strong>')
    .replace(/[\uE000\uE001]/g, '');
const lines = (value: string) => bold(escape(value)).replace(/\n/g, '<br>');
/** An image's address: a fixed https address, or a path on the installation's address (no address known: no picture). */
function imageAddress(src: string, assetBase: string | undefined): string | null {
  if (src.startsWith('/') && !src.startsWith('//')) {
    if (!assetBase) return null;
    try {
      return safeImageUrl(new URL(src, assetBase).toString());
    } catch {
      return null;
    }
  }
  return safeImageUrl(src);
}
function imageTag(
  block: Extract<MailBlock, { type: 'image' }>,
  assetBase?: string,
  centered = false,
) {
  const src = imageAddress(block.src, assetBase);
  if (!src) return '';
  const width = Math.min(560, Math.max(16, Math.round(block.width ?? 240)));
  return `<img src="${escape(src)}" alt="${escape(block.text)}" width="${width}" style="display:block;width:${width}px;max-width:100%;height:auto;border:0${centered ? ';margin:0 auto' : ''}">`;
}

/** Match the filled blocks so a conditional heading can never swallow unrelated content. */
function centeredOpening(
  blocks: readonly MailBlock[],
  brand: MailBranding,
  heading: string,
  assetBase?: string,
) {
  const first = blocks[0];
  const image = first?.type === 'image' ? first : undefined;
  const title = blocks[image ? 1 : 0];
  if (title?.type !== 'heading') return null;
  const icon = image && imageTag(image, assetBase, true);
  const html =
    (icon
      ? `<tr><td align="center" style="text-align:center;padding:36px 32px 0">${icon}</td></tr>`
      : '') +
    `<tr><td align="center" style="text-align:center;padding:${icon ? 15 : 36}px 24px 0">` +
    `<h1 style="font:700 28px/34px ${heading};letter-spacing:-.7px;overflow-wrap:anywhere;word-break:break-word;margin:0;color:${brand.textColor}">${lines(title.text)}</h1></td></tr>`;
  return { html, rest: blocks.slice(image ? 2 : 1) };
}

const paragraphs = (value: string, style: string) =>
  value
    .trim()
    .split(/\n{2,}/)
    .map((part) => `<p style="${style}">${lines(part)}</p>`)
    .join('');
// Gmail can invert white text without inverting the button behind it. Gmail's
// injected <u> scopes the two blend layers to that client. Without the stylesheet
// the spans inherit the ordinary link color. See https://www.hteumeuleu.com/2021/fixing-gmail-dark-mode-css-blend-modes/
const gmailButtonStyle =
  '<style>u + .bk-mail .bk-screen{display:block;background:#000;mix-blend-mode:screen}' +
  'u + .bk-mail .bk-difference{display:block;background:#000;mix-blend-mode:difference}</style>';

/** One block of a system email. Everything is escaped and nothing in a text becomes a link by itself: the only
 *  links are a button and its address in small print under it, so a name someone chose can never show as a link of ours. */
function drawBlock(
  block: MailBlock,
  brand: MailBranding,
  font: string,
  heading: string,
  assetBase: string | undefined,
  protectWhiteLabel: boolean,
): string {
  if (block.type === 'list') {
    const tag = block.ordered ? 'ol' : 'ul';
    return `<${tag} style="margin:0 0 16px;padding-left:22px">${block.text
      .split('\n')
      .map((item) => `<li style="margin:0 0 8px;padding-left:2px">${lines(item)}</li>`)
      .join('')}</${tag}>`;
  }
  if (block.type === 'image') {
    const image = imageTag(block, assetBase);
    return image ? `<div style="margin:4px 0 8px">${image}</div>` : '';
  }
  if (block.type === 'heading')
    return `<h1 style="margin:0 0 12px;font-size:24px;line-height:32px;font-weight:700;letter-spacing:-0.01em;font-family:${heading};color:${brand.textColor}">${lines(block.text)}</h1>`;
  if (block.type === 'button') {
    const href = buttonLink(block.href);
    if (!href) return '';
    const label = escape(block.text);
    const content = protectWhiteLabel
      ? `<span class="bk-screen"><span class="bk-difference">${label}</span></span>`
      : label;
    const fill = protectWhiteLabel
      ? `background-image:linear-gradient(${brand.accentColor},${brand.accentColor});`
      : '';
    return (
      `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 14px"><tr><td style="background:${brand.accentColor};${fill}border-radius:10px">` +
      `<a href="${escape(href)}" style="display:inline-block;padding:12px 24px;font-family:${font};font-size:15px;line-height:20px;font-weight:600;color:${readableOn(brand.accentColor)};text-decoration:none">${content}</a></td></tr></table>` +
      `<p style="margin:0 0 20px;font-size:12px;line-height:18px;word-break:break-all"><a href="${escape(href)}" style="color:${muted};text-decoration:underline">${escape(href)}</a></p>`
    );
  }
  if (block.type === 'code')
    return `<p style="margin:4px 0 20px"><span style="display:inline-block;padding:12px 18px;border-radius:10px;background:#f4f4f5;border:1px solid ${hairline};font-family:'Courier New',monospace;font-size:20px;line-height:26px;font-weight:700;letter-spacing:0.12em;color:#18181b;word-break:break-all">${escape(block.text)}</span></p>`;
  if (block.type === 'note')
    return paragraphs(block.text, `margin:0 0 12px;font-size:13px;line-height:20px;color:${muted}`);
  return paragraphs(block.text, 'margin:0 0 16px');
}
const muted = '#71717a';
const hairline = '#e4e4e7';

/**
 * The layout with an app's own defaults: `resolveBranding(...layers)` merges stored layers field
 * by field (nearest first) onto them, `effectiveBranding` cleans one look, `renderSystemMail`
 * draws an email. An app makes it once and uses it everywhere, so previews and sent emails agree.
 */
export function mailLayout(own: MailPlatform = {}) {
  const base = own.branding ?? {};
  const hexOr = (value: string | undefined, fallback: string) =>
    value && accentPattern.test(value) ? value.toLowerCase() : fallback;
  const defaultBranding: MailBranding = {
    productName:
      oneLine(base.productName ?? '', mailBrandingLimits.productName) ||
      neutralBranding.productName,
    logoUrl: safeImageUrl(base.logoUrl),
    accentColor: hexOr(base.accentColor, neutralBranding.accentColor),
    footer: oneLine(base.footer ?? '', mailBrandingLimits.footer),
    textColor: hexOr(base.textColor, neutralBranding.textColor),
    backgroundColor: hexOr(base.backgroundColor, neutralBranding.backgroundColor),
    fontFamily:
      base.fontFamily && fontPattern.test(base.fontFamily)
        ? base.fontFamily.trim()
        : neutralBranding.fontFamily,
    headingFont:
      base.headingFont && fontPattern.test(base.headingFont) ? base.headingFont.trim() : '',
    frame: mailFrame(base.frame),
  };
  const platformIconPath = own.icon;
  const platformLinks = own.links ?? [];
  const aboutText = own.about;

  /** Nearest layer → … → the app's default, field by field (the first non-empty, valid value wins). */
  function resolveBranding(...layers: BrandingLayer[]): MailBranding {
    const pick = <K extends keyof MailBranding>(
      key: K,
      valid: (value: string) => boolean = () => true,
    ) => {
      for (const layer of layers) {
        const value = layer?.[key];
        if (typeof value === 'string' && value.trim() && valid(value.trim())) return value.trim();
      }
      return undefined;
    };
    const hex = (value: string) => accentPattern.test(value);
    const font = (value: string) => fontPattern.test(value);
    // The frame comes from the first layer that has one (today the organization's). The footer is one thing: the nearest layer
    // that has a footer decides – its own line (a workspace's override) or its formatted text.
    const frame = mailFrame(layers.find((layer) => layer?.frame)?.frame);
    const nearest = layers.find(
      (layer) =>
        (typeof layer?.footer === 'string' && layer.footer.trim()) ||
        mailFrame(layer?.frame).footerHtml,
    );
    const formatted =
      nearest &&
      !(
        typeof nearest.footer === 'string' &&
        nearest.footer.trim() &&
        !mailFrame(nearest.frame).footerHtml
      )
        ? mailFrame(nearest.frame).footerHtml
        : '';
    return effectiveBranding({
      productName: pick('productName'),
      logoUrl: pick('logoUrl', (value) => safeImageUrl(value) !== null) ?? null,
      accentColor: pick('accentColor', hex),
      footer: pick('footer'),
      textColor: pick('textColor', hex),
      backgroundColor: pick('backgroundColor', hex),
      fontFamily: pick('fontFamily', font),
      headingFont: pick('headingFont', font),
      frame: { ...frame, footerHtml: formatted },
    });
  }
  /** The effective branding: empty or invalid fields fall back to the defaults. */
  function effectiveBranding(branding: Partial<MailBranding> | null | undefined): MailBranding {
    return {
      productName:
        oneLine(branding?.productName ?? '', mailBrandingLimits.productName) ||
        defaultBranding.productName,
      logoUrl: safeImageUrl(branding?.logoUrl),
      accentColor:
        branding?.accentColor && accentPattern.test(branding.accentColor)
          ? branding.accentColor.toLowerCase()
          : defaultBranding.accentColor,
      footer: oneLine(branding?.footer ?? '', mailBrandingLimits.footer),
      textColor:
        branding?.textColor && accentPattern.test(branding.textColor)
          ? branding.textColor.toLowerCase()
          : defaultBranding.textColor,
      backgroundColor:
        branding?.backgroundColor && accentPattern.test(branding.backgroundColor)
          ? branding.backgroundColor.toLowerCase()
          : defaultBranding.backgroundColor,
      fontFamily:
        branding?.fontFamily && fontPattern.test(branding.fontFamily)
          ? branding.fontFamily.trim()
          : defaultBranding.fontFamily,
      headingFont:
        branding?.headingFont && fontPattern.test(branding.headingFont)
          ? branding.headingFont.trim()
          : '',
      frame: mailFrame(branding?.frame),
    };
  }

  /** Wraps a system email with a look. The text part keeps the body unchanged and only adds the
   *  footer line; the HTML part adds header (logo or product name), accent colour and footer around the same text. */
  function renderSystemMail(
    mail: SystemMail,
    branding?: Partial<MailBranding> | null,
    options: {
      productSuffix?: boolean;
      lang?: string;
      /** The installation's address (server: the auth base URL; previews: the page's origin), for the platform's app icon. */
      assetBase?: string;
    } = {},
  ): RenderedMail {
    const brand = effectiveBranding(branding);
    const frame = brand.frame;
    const subject = oneLine(
      options.productSuffix ? `${mail.subject} · ${brand.productName}` : mail.subject,
      250,
    );
    // The platform's own look while the emails carry the platform's name: its app icon where no logo is set, and its
    // footer where no footer is set. A name of the organization's own keeps today's plain name header and no footer.
    const platform =
      brand.productName === defaultBranding.productName && (!!platformIconPath || !!aboutText);
    const icon =
      platform && platformIconPath && !brand.logoUrl && options.assetBase
        ? (() => {
            try {
              return safeImageUrl(new URL(platformIconPath, options.assetBase).toString());
            } catch {
              return null;
            }
          })()
        : null;
    const about =
      platform && !frame.footerHtml && !brand.footer
        ? (aboutText?.(options.lang ?? 'en') ?? '')
        : '';
    // An email with a code carries no link at all (its rule), and the footer never adds the first link to an email: with a code
    // block, or as an older fixed text without any address (it may carry a code), the platform's links stand as names only – in
    // the HTML and in the text part.
    const linkFree = mail.blocks?.length
      ? mail.blocks.some((block) => block.type === 'code')
      : !/https?:\/\//i.test(mail.text);
    const plainFooter = frame.footerHtml
      ? footerText(frame.footerHtml)
      : brand.footer ||
        (about
          ? `${brand.productName} · ${about}\n${platformLinks.map((link) => (linkFree ? link.label : link.href)).join('\n')}`
          : '');
    const text = plainFooter
      ? `${mail.text.replace(/\s+$/, '')}\n\n-- \n${plainFooter}\n`
      : mail.text;
    const accent = brand.accentColor;
    const font = escape(brand.fontFamily);
    const heading = escape(brand.headingFont || brand.fontFamily);
    const background = brand.backgroundColor;
    // Header: the logo left or centred in one of three sizes, the name beside it when asked for (a logo without
    // text) – the platform's icon always carries the name –, or the name alone without a logo. Tables, because mail apps align
    // nothing else reliably.
    const height = logoHeights[frame.logoSize];
    const name = (size: number) =>
      `<span style="font-size:${size}px;line-height:${Math.round(size * 1.25)}px;font-weight:700;letter-spacing:-0.01em;color:${brand.textColor};font-family:${heading}">${escape(brand.productName)}</span>`;
    const logo = brand.logoUrl
      ? `<img src="${escape(brand.logoUrl)}" alt="${escape(brand.productName)}" height="${height}" style="display:block;height:${height}px;width:auto;max-width:240px;border:0">`
      : icon
        ? `<img src="${escape(icon)}" alt="" width="${height}" height="${height}" style="display:block;width:${height}px;height:${height}px;border:0">`
        : '';
    const mark = !logo
      ? name(20)
      : frame.showName || !brand.logoUrl
        ? `<table role="presentation" cellpadding="0" cellspacing="0"${frame.logoAlign === 'center' ? ' align="center"' : ''}><tr><td style="vertical-align:middle">${logo}</td><td style="vertical-align:middle;padding-left:10px">${name(Math.max(16, Math.round(height * 0.56)))}</td></tr></table>`
        : frame.logoAlign === 'center'
          ? `<table role="presentation" cellpadding="0" cellspacing="0" align="center"><tr><td>${logo}</td></tr></table>`
          : logo;
    const band = frame.accent === 'band';
    // Header, then (without the band) a hairline that sets it apart from the body.
    const header =
      `<tr><td align="${frame.logoAlign}" style="padding:${band ? '22px 32px' : '28px 32px 0'};text-align:${frame.logoAlign}${band ? `;background:${tint(accent)};border-radius:15px 15px 0 0` : ''}">${mark}</td></tr>` +
      (band
        ? ''
        : `<tr><td style="padding:22px 32px 0"><div style="height:1px;line-height:1px;font-size:0;background:#f0f0f2">&nbsp;</div></td></tr>`);
    const opening =
      mail.opening === 'centered' && mail.blocks
        ? centeredOpening(mail.blocks, brand, heading, options.assetBase)
        : null;
    const protectWhiteLabel =
      !!opening &&
      readableOn(accent) === '#ffffff' &&
      opening.rest.some((block) => block.type === 'button' && buttonLink(block.href));
    const body = mail.blocks?.length
      ? (opening?.rest ?? mail.blocks)
          .map((block) =>
            drawBlock(block, brand, font, heading, options.assetBase, protectWhiteLabel),
          )
          .join('')
      : mail.text
          .trim()
          .split(/\n{2,}/)
          .map((block) => `<p style="margin:0 0 16px">${paragraph(block, accent)}</p>`)
          .join('');
    // Footer: the formatted text (cleaned again here, then given the mail's own styles), the one line, or the platform's.
    const formatted = frame.footerHtml
      ? cleanFooterHtml(frame.footerHtml)
          .replace(/<p>/g, '<p style="margin:0 0 6px">')
          .replace(/<(ul|ol)>/g, '<$1 style="margin:0 0 6px;padding-left:18px">')
          .replace(/<a href="/g, `<a style="color:${accent};text-decoration:underline" href="`)
          .replace(
            /<h2>/g,
            '<h2 style="margin:0 0 6px;font-size:16px;line-height:22px;font-weight:600;color:#52525b">',
          )
          .replace(
            /<h3>/g,
            '<h3 style="margin:0 0 6px;font-size:14px;line-height:20px;font-weight:600;color:#52525b">',
          )
          .replace(
            /<blockquote>/g,
            `<blockquote style="margin:0 0 6px;padding:0 0 0 10px;border-left:2px solid #d4d4d8">`,
          )
          .replace(/<hr>/g, `<hr style="border:0;border-top:1px solid ${hairline};margin:8px 0">`)
      : brand.footer
        ? `<p style="margin:0">${escape(brand.footer)}</p>`
        : about
          ? `<p style="margin:0 0 6px"><strong style="font-weight:600;color:#52525b">${escape(brand.productName)}</strong> · ${escape(about)}</p>` +
            // Without links where the email must stay link-free (above): there the names stand as plain text.
            `<p style="margin:0">${platformLinks.map((link) => (linkFree ? escape(link.label) : `<a href="${escape(link.href)}" style="color:${muted};text-decoration:underline">${escape(link.label)}</a>`)).join(' &nbsp;·&nbsp; ')}</p>`
          : '';
    const footer = formatted
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="${frame.footerAlign}" style="padding:20px 32px 0;font-family:${font};font-size:12px;line-height:18px;color:${muted};text-align:${frame.footerAlign}">${formatted}</td></tr></table>`
      : '';
    const html =
      `<!doctype html><html lang="${escape(options.lang ?? 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(subject)}</title>${protectWhiteLabel ? gmailButtonStyle : ''}</head>` +
      `<body${protectWhiteLabel ? ' class="bk-mail"' : ''} style="margin:0;padding:0;background:${background}">` +
      // Space lies on cells, and the card keeps its border separate: where a mail app collapses
      // table borders, a table loses its own padding and its border the round corners.
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${background}"><tr><td align="center" style="padding:32px 12px">` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border-collapse:separate;background:#ffffff;border:1px solid ${hairline};border-radius:16px;box-shadow:0 1px 3px rgba(24,24,27,0.05);${frame.accent === 'line' ? `border-top:4px solid ${accent};` : ''}font-family:${font};font-size:15px;line-height:24px;color:${brand.textColor}">` +
      (opening?.html ?? header) +
      `<tr><td style="padding:${opening ? '26px' : band ? '28px' : '24px'} 32px 16px">${body}</td></tr>` +
      `</table>${footer}` +
      `</td></tr></table></body></html>`;
    return { subject, text, html };
  }
  return { defaultBranding, resolveBranding, effectiveBranding, renderSystemMail };
}
/** What `mailLayout` answers. */
export type MailLayout = ReturnType<typeof mailLayout>;
