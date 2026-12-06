import type {
  PageLayout,
  Plugin,
  PluginPageDefinition,
  PluginView,
  ProviderDefinition,
  PluginSettingsPage,
} from './definitions.js';
import { setContributionSource } from './contribution-origin.js';
import type { PresentationType } from './presentation.js';
import { BitaKitStartupError } from './startup-error.js';

/** Exact, canonical paths only. Routers remain responsible for dynamic parameters. */
export function validatePluginPages(
  plugins: readonly { id: string; pages?: readonly PluginPageDefinition[] }[],
  layouts: ReadonlySet<string> = new Set(),
) {
  const known = [...layouts].sort();
  const owners = new Map<string, string>();
  for (const plugin of plugins) {
    for (const page of plugin.pages ?? []) {
      const names = layoutNames(page.layout);
      if (names && !names.length)
        throw new BitaKitStartupError(
          `Page ${page.path} of plugin "${plugin.id}" names an empty list of layouts. Name at least one, for example ['auth', 'app'].`,
          plugin.id,
        );
      if (names && pageLayout(names, layouts) === undefined) {
        const named = names.map((name) => `"${name}"`).join(', ');
        const [first] = names;
        throw new BitaKitStartupError(
          names.length === 1
            ? `Page ${page.path} of plugin "${plugin.id}" names layout "${first}", but no layout family "${first}" exists. Add src/layouts/${first}.tsx (or src/layouts/${first}/<variant>.tsx), or a plugin's ui/layouts/${first}.tsx.${known.length ? ` Known layouts: ${known.join(', ')}.` : ''} Use "app", "blank" or an existing layout.`
            : `Page ${page.path} of plugin "${plugin.id}" names the layouts ${named}, but none of them exists. Add src/layouts/${first}.tsx, or end the list with "app".${known.length ? ` Known layouts: ${known.join(', ')}.` : ''}`,
          plugin.id,
        );
      }
      if (
        !/^\/(?:(?:[a-zA-Z0-9_-]+|\[[a-zA-Z0-9_-]+\])(?:\/(?:[a-zA-Z0-9_-]+|\[[a-zA-Z0-9_-]+\]))*)?$/.test(
          page.path,
        )
      )
        throw new BitaKitStartupError(
          `Invalid plugin page path "${page.path}" in plugin "${plugin.id}". Use a root-relative path such as /todos.`,
          plugin.id,
        );
      const owner = owners.get(page.path);
      if (owner)
        throw new BitaKitStartupError(
          `Plugins "${owner}" and "${plugin.id}" both define a page at ${page.path}.`,
          plugin.id,
        );
      owners.set(page.path, plugin.id);
    }
  }
}
/** Matches one registered path against a pathname; `[id]` segments capture parameters. */
function matchPath(pattern: string, pathname: string): Record<string, string> | undefined {
  const expected = pattern.split('/').filter(Boolean);
  const actual = pathname.split('/').filter(Boolean);
  if (expected.length !== actual.length) return undefined;
  const params: Record<string, string> = {};
  for (const [index, segment] of expected.entries()) {
    const match = /^\[(.+)\]$/.exec(segment);
    if (match) params[match[1]] = decodeURIComponent(actual[index]);
    else if (segment !== actual[index]) return undefined;
  }
  return params;
}
/** The names a page's `layout` lists, or undefined when it names none (the `app` frame). */
function layoutNames(layout: PageLayout | undefined): readonly string[] | undefined {
  if (layout === undefined || layout === '') return undefined;
  return typeof layout === 'string' ? [layout] : layout;
}
/**
 * The family a page renders in: the first entry of its `layout` that is `app`, `blank` or one of
 * the app's `families` (`layoutFamilies`), or undefined for the `app` frame and for a list none of
 * whose families exists (startup refuses such a page).
 */
export function pageLayout(
  layout: PageLayout | undefined,
  families: ReadonlySet<string>,
): string | undefined {
  const names = layoutNames(layout);
  if (!names) return undefined;
  return names.find((name) => name === 'app' || name === 'blank' || families.has(name));
}
/** A registered page as `findPluginPage` answers it: `layout` is the family it renders in. */
export type FoundPluginPage = Omit<PluginPageDefinition, 'layout'> & {
  layout?: string;
  plugin: string;
  key: string;
  params: Record<string, string>;
};
/**
 * The registered page for a pathname, with its parameters, the ID of the module that owns it
 * and the layout family it renders in (a list in `layout` resolved against the modules' declared
 * families). Exact paths win over parameterized ones.
 */
export function findPluginPage(
  plugins: readonly {
    id: string;
    pages?: readonly PluginPageDefinition[];
    slots?: readonly { id: string }[];
    ui?: { layouts?: object };
  }[],
  pathname: string,
): FoundPluginPage | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  const found = (page: PluginPageDefinition, plugin: string, params: Record<string, string>) => {
    const { layout, ...rest } = page;
    // A single name stays as written (startup checked it); only a list needs the families.
    const family =
      typeof layout === 'string' || layout === undefined
        ? layout
        : pageLayout(layout, layoutFamilies(plugins));
    return {
      ...rest,
      ...(family !== undefined ? { layout: family } : {}),
      plugin,
      key: `${plugin}:${page.path}`,
      params,
    };
  };
  let fallback: FoundPluginPage | undefined;
  for (const plugin of plugins) {
    for (const page of plugin.pages ?? []) {
      if (page.path === path) return found(page, plugin.id, {});
      if (!fallback && page.path.includes('[')) {
        const params = matchPath(page.path, path);
        if (params) fallback = found(page, plugin.id, params);
      }
    }
  }
  return fallback;
}

type Exported<T> = {
  default: T;
  layout?: PageLayout;
  order?: number;
  key?: string;
  when?: PluginView['when'];
  boundary?: PresentationType<'component'>;
  availability?: import('./slots/types.js').SlotAvailability;
  requires?: readonly string[];
  id?: string;
};
/** A page from `ui/pages/<path>.tsx`: the default export is the component; the path comes from the file. */
export function pluginPage(module: Exported<unknown>, path: string): PluginPageDefinition {
  const value = module.default as PluginPageDefinition | PresentationType<'component'>;
  if (value && typeof value === 'object' && 'component' in value)
    return value as PluginPageDefinition;
  return { path, component: value as PresentationType<'component'>, layout: module.layout };
}
/** A slot view from `ui/slots/<slot>.tsx`. */
export function pluginSlot(module: Exported<unknown>, slot: string, source?: string): PluginView {
  const value = module.default as PluginView | PresentationType<'component'>;
  const view: PluginView =
    value && typeof value === 'object' && 'component' in value
      ? { ...(value as PluginView), slot: (value as PluginView).slot ?? slot }
      : {
          slot,
          component: value as PresentationType<'component'>,
          order: module.order,
          ...(module.id === undefined ? {} : { id: module.id }),
          ...(module.key === undefined ? {} : { key: module.key }),
          ...(module.availability === undefined ? {} : { availability: module.availability }),
          ...(module.when === undefined ? {} : { when: module.when }),
        };
  if (source) setContributionSource(view, source);
  return view;
}
/**
 * A layout file, `src/layouts/<family>[/<variant>].tsx` or a plugin's `ui/layouts/...`: a
 * candidate for the `layout.<family>` slot whose key is the variant (`default` for a flat file).
 * Its default export wraps the pages that name the family.
 */
export function pluginLayout(
  module: Exported<unknown>,
  family: string,
  variant = 'default',
  source?: string,
): PluginView {
  const view: PluginView = {
    slot: `layout.${family}`,
    key: variant,
    component: module.default as PresentationType<'component'>,
  };
  if (source) setContributionSource(view, source);
  return view;
}

/** The declaration of a layout family: a replaceable component part that wraps pages. */
export type LayoutSlot = Readonly<{
  kind: 'slot';
  accepts: 'component';
  policy: 'single';
  conflict: 'error';
}>;
/** App-owned declarations for layout families that only layout files name (generated by discovery). */
export function layoutSlots(families: readonly string[]): (LayoutSlot & { id: string })[] {
  return families.map((family) =>
    Object.freeze({
      kind: 'slot',
      accepts: 'component',
      policy: 'single',
      conflict: 'error',
      id: `layout.${family}`,
    } as const),
  );
}

/** The layout families pages may name: declared `layout.<family>` slots and legacy app layouts. */
export function layoutFamilies(
  modules: readonly { slots?: readonly { id: string }[]; ui?: { layouts?: object } }[],
): ReadonlySet<string> {
  const families = new Set<string>();
  for (const module of modules) {
    for (const slot of module.slots ?? [])
      if (slot.id.startsWith('layout.')) families.add(slot.id.slice('layout.'.length));
    for (const name of Object.keys(module.ui?.layouts ?? {})) families.add(name);
  }
  return families;
}
/** The settings page from `ui/settings/page.tsx`; it replaces the generated page of the plugin. */
export function pluginSettingsPage(module: Exported<unknown>): PluginSettingsPage {
  const value = module.default as PluginSettingsPage | PresentationType<'component'>;
  if (value && typeof value === 'object' && ('component' in value || 'pages' in value))
    return value as PluginSettingsPage;
  return { component: value as PresentationType<'component'>, boundary: module.boundary };
}
/** A React provider from `ui/providers/<name>.tsx`. */
export function pluginProvider(module: Exported<unknown>, id: string): ProviderDefinition {
  const value = module.default as ProviderDefinition | PresentationType<'provider'>;
  if (value && typeof value === 'object' && 'component' in value)
    return value as ProviderDefinition;
  return {
    id: module.id ?? id,
    component: value as PresentationType<'provider'>,
    requires: module.requires,
  };
}
