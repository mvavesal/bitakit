// The MIME type from the bytes (magic numbers, never the client's claim) and image dimensions from the
// header – a tiny parser for PNG, GIF, JPEG, WebP and SVG instead of a heavy image library. Unknown → null (refused).

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));
const starts = (bytes: Uint8Array, signature: readonly number[], offset = 0) =>
  signature.every((value, index) => bytes[offset + index] === value);

export function sniffMime(bytes: Uint8Array): string | null {
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp';
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WAVE') return 'audio/wav';
  if (ascii(bytes, 0, 5) === '%PDF-') return 'application/pdf';
  if (ascii(bytes, 0, 4) === 'OggS') return 'audio/ogg';
  if (starts(bytes, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm';
  if (ascii(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0))
    return 'audio/mpeg';
  if (ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12);
    if (brand.startsWith('avi')) return 'image/avif';
    if (brand === 'qt  ') return 'video/quicktime';
    if (brand === 'M4A ') return 'audio/mp4';
    return 'video/mp4';
  }
  const text = textOf(bytes);
  if (text === null) return null;
  const head = text.slice(0, 1024).replace(/^﻿/, '').trimStart().toLowerCase();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!doctype svg[^>]*>\s*)?<svg[\s>]/.test(head))
    return 'image/svg+xml';
  // HTML (or anything that looks like markup) is never accepted as text: it could be rendered somewhere.
  if (/<(html|head|body|script|iframe|!doctype)/.test(head)) return null;
  return 'text/plain';
}
/** UTF-8 text without NUL bytes, or null. */
function textOf(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, 64 * 1024));
  } catch {
    return null;
  }
}

export function imageSize(
  bytes: Uint8Array,
  mime: string,
): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ok = (width: number, height: number) =>
    width > 0 && height > 0 && width < 100_000 && height < 100_000 ? { width, height } : null;
  try {
    if (mime === 'image/png' && ascii(bytes, 12, 16) === 'IHDR')
      return ok(view.getUint32(16), view.getUint32(20));
    if (mime === 'image/gif') return ok(view.getUint16(6, true), view.getUint16(8, true));
    if (mime === 'image/webp') {
      const chunk = ascii(bytes, 12, 16);
      if (chunk === 'VP8 ')
        return ok(view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff);
      if (chunk === 'VP8L') {
        const bits = view.getUint32(21, true);
        return ok((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
      }
      if (chunk === 'VP8X')
        return ok(
          1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16)),
          1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16)),
        );
      return null;
    }
    if (mime === 'image/jpeg') {
      let offset = 2;
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) return null;
        const marker = bytes[offset + 1]!;
        if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
          offset += 2;
          continue;
        }
        const length = view.getUint16(offset + 2);
        // SOF0–SOF15 without DHT (C4), JPG (C8) and DAC (CC).
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
          return ok(view.getUint16(offset + 7), view.getUint16(offset + 5));
        offset += 2 + length;
      }
      return null;
    }
    if (mime === 'image/svg+xml') {
      const tag = /<svg[^>]*>/i.exec(new TextDecoder().decode(bytes.subarray(0, 4096)))?.[0] ?? '';
      const number = (name: string) => {
        const match = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([0-9.]+)(px)?\\s*["']`, 'i').exec(
          tag,
        );
        return match ? Math.round(Number(match[1])) : null;
      };
      const width = number('width');
      const height = number('height');
      if (width && height) return ok(width, height);
      const box =
        /viewBox\s*=\s*["']\s*[-0-9.]+[\s,]+[-0-9.]+[\s,]+([0-9.]+)[\s,]+([0-9.]+)\s*["']/i.exec(
          tag,
        );
      return box ? ok(Math.round(Number(box[1])), Math.round(Number(box[2]))) : null;
    }
  } catch {
    return null;
  }
  return null;
}
