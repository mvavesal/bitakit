'use client';
import type { AnchorHTMLAttributes } from 'react';
import { useBitaKitNavigation } from '@bitakit/ui';

/** A link through the host framework's router (`next/link` in Next.js), or a plain `<a>`. */
export function HostLink(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const { Link } = useBitaKitNavigation();
  const Component = Link ?? 'a';
  return <Component {...props} />;
}
