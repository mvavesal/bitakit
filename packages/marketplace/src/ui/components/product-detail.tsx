'use client';
import type { ReactNode } from 'react';
import { HostLink as Link } from './link.js';
import ArrowLeft from 'reicon-react/icons/ArrowLeft';
import Download from 'reicon-react/icons/Download';
import { Badge, Button, PageHeader } from '@bitakit/ui/components';
import type { ProductDetail as ProductDetailData } from '../../catalog-views.js';
import { InstallBadge } from './install-badge.js';
import { Gallery, ProductIcon } from './media.js';
import { MarkdownText } from './text.js';

export type ProductPageData = ProductDetailData & { readonly readme: string | null };

/**
 * The page of one product version: its head with the main action, its pictures, its README and
 * contents, and its facts beside them. Versions link to `<basePath>/<publisher>/<slug>?version=`.
 * `filesBase` is where its files live (`''` on the marketplace site, its address in an app).
 * `download` offers the file artifact; `install` is an app's install control, shown beside it.
 * All props but `install` are plain data, so a server page can render it.
 */
export function ProductDetail({
  product,
  back,
  basePath = '',
  filesBase = '',
  download,
  install,
}: {
  product: ProductPageData;
  back: { href: string; label: string };
  basePath?: string;
  filesBase?: string;
  download?: string;
  install?: ReactNode;
}) {
  const page = `${basePath}/${product.id}`;
  const general = product.app.id === '*';
  const app = general ? 'Every BitaKit app' : product.app.name;
  const readme = product.readme && withoutTitle(product.readme, product.title);
  return (
    <article className="flex flex-col gap-10">
      <PageHeader
        before={
          <Button asChild variant="link" className="px-0">
            <Link href={back.href}>
              <ArrowLeft aria-hidden="true" data-icon="inline-start" />
              {back.label}
            </Link>
          </Button>
        }
        title={
          <>
            <ProductIcon product={product} base={filesBase} size="lg" />
            {product.title}
          </>
        }
        subtitle={
          <div className="flex flex-col gap-1.5">
            <p className="max-w-2xl text-base">{product.summary}</p>
            <p>
              {product.kind.label} · {app} · Version {product.version}
            </p>
          </div>
        }
        trailing={
          <>
            <InstallBadge state={product.install} />
            {product.artifact.type === 'npm' && (
              <code className="rounded-lg bg-muted px-3 py-2 font-mono text-xs">
                npm install {product.artifact.name}@{product.artifact.version}
              </code>
            )}
            {download && (
              <Button asChild variant={install ? 'outline' : 'default'}>
                <a href={download} download>
                  <Download aria-hidden="true" data-icon="inline-start" />
                  Download
                </a>
              </Button>
            )}
            {install}
          </>
        }
      />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="flex min-w-0 flex-col gap-10">
          <Gallery product={product} base={filesBase} />
          <section aria-labelledby="product-overview" className="flex flex-col gap-4">
            <h2 id="product-overview" className="text-xl font-semibold tracking-tight">
              Overview
            </h2>
            {readme ? (
              <MarkdownText
                size="base"
                files={{
                  base: filesBase,
                  product,
                  names: [
                    ...(product.files.cover ? [product.files.cover] : []),
                    ...product.files.images,
                  ],
                }}
              >
                {readme}
              </MarkdownText>
            ) : (
              <p className="text-muted-foreground">{product.summary}</p>
            )}
          </section>
          {product.contains.length > 0 && (
            <section aria-labelledby="product-contents" className="flex flex-col gap-4">
              <h2 id="product-contents" className="text-xl font-semibold tracking-tight">
                What&apos;s inside
              </h2>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {product.contains.map((entry) => (
                  <div key={entry.id} className="flex flex-col gap-1 rounded-xl bg-muted/60 p-4">
                    <dt className="text-sm text-muted-foreground">{entry.label}</dt>
                    <dd className="text-2xl font-semibold tabular-nums">{entry.count}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        <aside aria-label="About this product" className="flex flex-col gap-6 text-sm">
          <Fact label="Install">
            <p>
              {product.kind.installWay === 'in-app'
                ? `Installs in ${general ? 'the app' : app} without a build.`
                : 'Code: add it to your app and build it.'}
            </p>
            <InstallNote product={product} download={!install && !!download} app={app} />
          </Fact>
          <Fact label="Works with">
            <p>{general ? app : `${app} ${product.app.range}`}</p>
          </Fact>
          {product.categories.length > 0 && (
            <Fact label="Categories">
              <ul className="flex flex-col gap-1">
                {product.categories.map((category) => (
                  <li key={category.id}>{category.label}</li>
                ))}
              </ul>
            </Fact>
          )}
          <Requirements product={product} />
          <Fact label="Versions">
            <div className="flex flex-wrap gap-1.5">
              {product.versions.map((version) => (
                <Badge
                  key={version}
                  asChild
                  variant={version === product.version ? 'default' : 'secondary'}
                >
                  <Link
                    href={version === product.latest ? page : `${page}?version=${version}`}
                    aria-current={version === product.version ? 'page' : undefined}
                  >
                    {version}
                  </Link>
                </Badge>
              ))}
            </div>
          </Fact>
          <Fact label="Publisher">
            <p>
              {product.publisher} · {product.trust === 'official' ? 'Official' : 'Community'}
            </p>
          </Fact>
          {product.artifact.type === 'file' && (
            <Fact label="SHA-256">
              <p className="font-mono text-xs break-all text-muted-foreground">
                {product.artifact.sha256}
              </p>
            </Fact>
          )}
        </aside>
      </div>
    </article>
  );
}

/** One labelled fact in the side column. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted-foreground">{label}</h3>
      {children}
    </section>
  );
}

/** This app's install state in words, or how to install by hand on the marketplace itself. */
function InstallNote({
  product,
  download,
  app,
}: {
  product: ProductPageData;
  download: boolean;
  app: string;
}) {
  const state = product.install;
  const muted = 'text-muted-foreground';
  if (state?.state === 'installed')
    return <p className={muted}>Version {product.version} is installed in this organization.</p>;
  if (state?.state === 'update')
    return (
      <p className={muted}>
        Version {state.installed} is installed; {product.version} is newer.
      </p>
    );
  if (state?.state === 'needs')
    return (
      <ul className={`flex list-disc flex-col gap-1 ps-4 ${muted}`}>
        {state.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    );
  if (state?.state === 'unavailable') return <p className={muted}>{state.reason}</p>;
  if (download) return <p className={muted}>Download the file, then import it in {app}.</p>;
  return null;
}

function Requirements({ product }: { product: ProductPageData }) {
  const plugins = product.needs.plugins;
  if (!plugins.length && !product.extends.length && !product.needs.setup.length) return null;
  return (
    <Fact label="Requirements">
      <ul className="flex flex-col gap-1">
        {plugins.map((plugin) => (
          <li key={plugin.id}>
            Plugin{' '}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">{plugin.id}</code>
            {plugin.range ? ` ${plugin.range}` : ''}
          </li>
        ))}
        {product.extends.map((plugin) => (
          <li key={`extends-${plugin}`}>
            Adds to <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">{plugin}</code>
          </li>
        ))}
        {product.needs.setup.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ul>
    </Fact>
  );
}

/** The README without its first heading when that only repeats the product's title. */
function withoutTitle(readme: string, title: string) {
  const match = /^\s*#\s+(.+?)\s*#*\s*(?:\r?\n|$)/.exec(readme);
  return match && match[1]!.trim().toLowerCase() === title.trim().toLowerCase()
    ? readme.slice(match[0].length)
    : readme;
}
