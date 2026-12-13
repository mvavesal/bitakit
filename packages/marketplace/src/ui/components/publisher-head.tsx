'use client';
import ArrowLeft from 'reicon-react/icons/ArrowLeft';
import ArrowUpRight from 'reicon-react/icons/ArrowUpRight';
import { Button } from '@bitakit/ui/components';
import type { PublisherProfile } from '../../catalog-views.js';
import { HostLink as Link } from './link.js';
import { Monogram } from './media.js';
import { TrustBadge } from './trust-badge.js';

/**
 * The head of a publisher's page, laid out like an item page's: the way back, the publisher's logo
 * (or its first letter), its name and trust, the bio it wrote (paragraphs by blank lines), how many
 * items it has and its website. Plain data, so a server page can render it.
 */
export function PublisherHead({
  publisher,
  back,
}: {
  publisher: PublisherProfile;
  back: { href: string; label: string };
}) {
  const paragraphs = (publisher.bio ?? '')
    .split(/\n\s*\n/)
    .map((text) => text.trim())
    .filter(Boolean);
  return (
    <div className="flex flex-col gap-6">
      {/* On the text's edge: the icon's own padding (`data-icon`) would indent it. */}
      <Button asChild variant="link" className="self-start px-0 has-data-[icon=inline-start]:pl-0">
        <Link href={back.href}>
          <ArrowLeft aria-hidden="true" data-icon="inline-start" />
          {back.label}
        </Link>
      </Button>
      <header className="flex items-start gap-4 sm:gap-6">
        {publisher.logo ? (
          <img
            src={publisher.logo}
            alt=""
            className="size-20 shrink-0 rounded-3xl border object-cover sm:size-28"
          />
        ) : (
          <Monogram
            text={publisher.name}
            className="flex size-20 shrink-0 items-center justify-center rounded-3xl text-4xl sm:size-28 sm:text-5xl"
          />
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">
            {publisher.name}
            <TrustBadge trust={publisher.trust} />
          </h1>
          {paragraphs.map((text, index) => (
            <p
              key={index}
              className="text-base whitespace-pre-line [overflow-wrap:anywhere] text-muted-foreground"
            >
              {text}
            </p>
          ))}
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
            <span>{publisher.items === 1 ? '1 item' : `${publisher.items} items`}</span>
            {publisher.website && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={publisher.website}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {siteName(publisher.website)}
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </a>
              </>
            )}
          </p>
        </div>
      </header>
    </div>
  );
}

/** The website's host without `www.`, as people say it. */
function siteName(address: string) {
  try {
    return new URL(address).host.replace(/^www\./, '');
  } catch {
    return address;
  }
}
