import type { EmailBlock, EmailDocument } from './index.js';
export type EmailLogoVariant = {
  id: string;
  name: string;
  src: string;
  width: number;
  alt: string;
};
/** A portable, immutable style snapshot. Workspace changes never mutate saved emails. */
export type EmailBrandStyle = {
  id: string;
  name: string;
  accent: string;
  foreground: string;
  background: string;
  paper: string;
  buttonText: string;
  fontFamily: string;
  headingFont?: string;
  bodySize?: number;
  headingSize?: number;
  buttonRadius?: number;
  paperRadius?: number;
  borderWidth?: number;
  borderColor?: string;
  logoUrl?: string;
  logoVariants?: EmailLogoVariant[];
  defaultLogoVariant?: string;
  /** 2026-12-01: a shadow under the email's paper. Most mail apps show it; Outlook on Windows does not (the paper stays flat). */
  paperShadow?: EmailPaperShadow;
};
export type EmailPaperShadow = 'none' | 'soft' | 'strong';
/** Apply only style properties; text, links, layout and image content remain intact. */
export function styleEmailBlock(block: EmailBlock, style: EmailBrandStyle): EmailBlock {
  const result = structuredClone(block);
  const heading = block.type === 'email-blocks.heading';
  result.values.fontFamily = heading ? (style.headingFont ?? style.fontFamily) : style.fontFamily;
  result.values.foreground = style.foreground;
  if (heading) result.values.fontSize = style.headingSize ?? 30;
  else if (block.type !== 'email-blocks.footer') result.values.fontSize = style.bodySize ?? 16;
  if (block.values.background) {
    result.values.background = style.accent;
    result.values.foreground = style.buttonText;
  }
  if (block.type === 'email-blocks.button') {
    Object.assign(result.values, {
      color: style.accent,
      foreground: style.buttonText,
      borderRadius: style.buttonRadius ?? 0,
      borderWidth: style.borderWidth ?? 0,
      borderColor: style.borderColor ?? style.accent,
    });
  }
  if (block.type === 'email-blocks.logo') {
    const variant =
      style.logoVariants?.find((item) => item.id === block.values.variant) ??
      style.logoVariants?.find((item) => item.id === style.defaultLogoVariant) ??
      style.logoVariants?.[0];
    if (variant)
      Object.assign(result.values, {
        variant: variant.id,
        src: variant.src,
        alt: variant.alt,
        width: variant.width,
      });
  }
  if (block.type === 'email-blocks.image' && block.role === 'logo' && style.logoUrl)
    result.values.src = style.logoUrl;
  if (block.children)
    result.children = block.children.map((column) =>
      column.map((child) => styleEmailBlock(child, style)),
    );
  return result;
}
export function applyEmailBrand(document: EmailDocument, style: EmailBrandStyle): EmailDocument {
  const blocks = document.blocks.map((block) => styleEmailBlock(block, style));
  if (style.logoVariants?.length && !blocks.some((block) => block.type === 'email-blocks.logo'))
    blocks.unshift(
      styleEmailBlock({ id: crypto.randomUUID(), type: 'email-blocks.logo', values: {} }, style),
    );
  if (
    !style.logoVariants?.length &&
    style.logoUrl &&
    !blocks.some((block) => block.role === 'logo')
  )
    blocks.unshift({
      id: crypto.randomUUID(),
      role: 'logo',
      type: 'email-blocks.image',
      values: { src: style.logoUrl, alt: style.name, href: '' },
    });
  const { paperShadow: _shadow, ...rest } = structuredClone(document);
  return {
    ...rest,
    brandStyle: structuredClone(style),
    backgroundColor: style.background,
    paperColor: style.paper,
    paperRadius: style.paperRadius ?? 0,
    ...(style.paperShadow && style.paperShadow !== 'none'
      ? { paperShadow: style.paperShadow }
      : {}),
    blocks,
  };
}
export function parseEmailBrand(value: unknown): EmailBrandStyle {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('style');
  const data = value as Record<string, unknown>;
  for (const key of ['id', 'name', 'fontFamily'])
    if (typeof data[key] !== 'string' || !data[key] || (data[key] as string).length > 200)
      throw new Error('style');
  for (const key of ['accent', 'foreground', 'background', 'paper', 'buttonText'])
    if (typeof data[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(data[key] as string))
      throw new Error('style');
  if (
    data.borderColor !== undefined &&
    (typeof data.borderColor !== 'string' || !/^#[0-9a-f]{6}$/i.test(data.borderColor))
  )
    throw new Error('style');
  for (const key of ['bodySize', 'headingSize', 'buttonRadius', 'paperRadius', 'borderWidth'])
    if (
      data[key] !== undefined &&
      (typeof data[key] !== 'number' ||
        !Number.isFinite(data[key]) ||
        (data[key] as number) < 0 ||
        (data[key] as number) > 96)
    )
      throw new Error('style');
  if (
    data.headingFont !== undefined &&
    (typeof data.headingFont !== 'string' || data.headingFont.length > 200)
  )
    throw new Error('style');
  if (
    data.paperShadow !== undefined &&
    !['none', 'soft', 'strong'].includes(data.paperShadow as string)
  )
    throw new Error('style');
  if (data.logoUrl) {
    if (typeof data.logoUrl !== 'string') throw new Error('style');
    const url = new URL(data.logoUrl);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
      throw new Error('style');
  }
  if (data.logoVariants !== undefined) {
    if (!Array.isArray(data.logoVariants) || data.logoVariants.length > 30)
      throw new Error('style');
    const ids = new Set<string>();
    for (const variant of data.logoVariants) {
      if (
        !variant ||
        typeof variant !== 'object' ||
        typeof variant.id !== 'string' ||
        !variant.id ||
        ids.has(variant.id) ||
        typeof variant.name !== 'string' ||
        !variant.name.trim() ||
        variant.name.length > 200 ||
        typeof variant.alt !== 'string' ||
        variant.alt.length > 500 ||
        typeof variant.width !== 'number' ||
        !Number.isFinite(variant.width) ||
        variant.width < 16 ||
        variant.width > 640 ||
        typeof variant.src !== 'string'
      )
        throw new Error('style');
      const url = new URL(variant.src);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
        throw new Error('style');
      ids.add(variant.id);
    }
    if (data.defaultLogoVariant !== undefined && !ids.has(String(data.defaultLogoVariant)))
      throw new Error('style');
  }
  return structuredClone(data) as EmailBrandStyle;
}
