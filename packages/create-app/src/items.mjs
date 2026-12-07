import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describeBitaKit } from '@bitakit/discovery';
import {
  candidateName,
  chooseCandidate,
  createCatalogReader,
  describeSlots,
  framePart,
  packagePluginId,
  plannedParts,
} from '@bitakit/cli';
import {
  artifactSchema,
  chooseCommand,
  installSteps,
  listingPermissionsSchema,
  pluginParts,
  productApp,
} from '@bitakit/marketplace-format';
import { optionalPackages } from './project-files.mjs';

// `--with <items>` adds items of a BitaKit marketplace to the app being created. One option for
// every kind: what an item does follows from its own listing (`installSteps`), so a new kind
// needs a new branch in `itemOf`, never a new option. Nothing here installs or selects by itself:
// packages go into `package.json` for the app's one install, and a replaceable part is chosen
// with the code behind `bitakit shell use`.

const itemId = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;

/**
 * `acme/rail` or `acme/rail@1.2.0` as `{ id, version }`: the one way a marketplace item is named
 * on the command line. `what` and `example` word the refusal for the option that took it.
 */
export function parseItem(spec, { what = 'a marketplace item', example = 'acme/rail' } = {}) {
  const at = spec.lastIndexOf('@');
  const [id, version] = at > 0 ? [spec.slice(0, at), spec.slice(at + 1)] : [spec, undefined];
  if (!itemId.test(id) || version === '')
    throw new Error(
      `"${spec}" is not ${what}. Use its item id from the marketplace, such as ${example}, or ${example}@1.2.0 for one version.`,
    );
  return { id, version };
}

/**
 * The items `--with` names: every value may be a comma-separated list and the option may be
 * repeated. An item named twice counts once; twice with different versions is refused.
 */
export function parseItems(values) {
  const items = new Map();
  const specs = [values]
    .flat()
    .flatMap((value) => String(value).split(','))
    .map((spec) => spec.trim())
    .filter(Boolean);
  for (const spec of specs) {
    const item = parseItem(spec);
    const named = items.get(item.id);
    if (named && named.version !== item.version)
      throw new Error(
        `${item.id} is named twice with different versions (${named.version ?? 'the newest'} and ${item.version ?? 'the newest'}). Name it once.`,
      );
    items.set(item.id, item);
  }
  if (!items.size)
    throw new Error('--with takes item ids from the marketplace, such as acme/rail,acme/notes.');
  return [...items.values()];
}

const text = (value, fallback) => (typeof value === 'string' && value ? value : fallback);
const list = (value) => (Array.isArray(value) ? value : []);
const replaceableParts = new Set(pluginParts.map((part) => part.id));

/**
 * One item as the generator uses it, from a marketplace's answer. Throws for an item that does
 * not go into a new app's code: a Starter, an Instant item of a product's app, and any install
 * way this release does not know.
 */
function itemOf(site, { id, version }, answer) {
  const page = `${site}/${id}`;
  const way = answer.kind?.installWay;
  if (way === 'create')
    throw new Error(
      `${id} is a Starter, a complete app: create the app from it with --starter ${id} instead of --with. Its page: ${page}`,
    );
  const product = {
    id: text(answer.product?.id, '*'),
    name: text(answer.product?.name, 'BitaKit'),
  };
  if (way === 'in-app')
    throw new Error(
      `${id} is an Instant item: it installs from the Marketplace page of ${productApp({ product })} while that app runs, not into a new app's code. Its page: ${page}`,
    );
  if (way !== 'build')
    throw new Error(
      `${id} installs in a way this generator does not know${typeof way === 'string' ? ` ("${way}")` : ''}. Its page says how to install it: ${page}`,
    );
  const artifact = artifactSchema.safeParse(answer.artifact);
  if (!artifact.success) throw new Error(`${site} sent an unexpected answer about ${id}.`);
  if (artifact.data.type !== 'npm')
    throw new Error(
      `${id} is not an npm package, the only code this generator adds to an app. Its page says how to install it: ${page}`,
    );
  const listed = text(answer.version, version ?? artifact.data.version);
  const item = {
    id,
    version: listed,
    latest: text(answer.latest, listed),
    title: text(answer.title, id),
    product,
    kind: { installWay: way },
    artifact: artifact.data,
    contains: list(answer.contains)
      .filter((entry) => typeof entry?.id === 'string')
      .map((entry) => ({ id: entry.id, count: Number(entry.count) || 1 })),
    permissions: listingPermissionsSchema.safeParse(answer.permissions).data,
    needs: {
      plugins: list(answer.needs?.plugins)
        .filter((plugin) => typeof plugin?.id === 'string' && plugin.id)
        .map((plugin) => ({ id: plugin.id })),
      setup: list(answer.needs?.setup).filter((step) => typeof step === 'string' && step),
    },
  };
  const steps = installSteps(item);
  return {
    marketplace: site,
    id,
    version: item.version,
    title: item.title,
    publisher: text(answer.publisher, id.split('/')[0]),
    official: answer.trust === 'official',
    page,
    package: { name: artifact.data.name, version: artifact.data.version },
    // The replaceable parts it fills, and the command that chooses it there.
    parts: item.contains.map((entry) => entry.id).filter((part) => replaceableParts.has(part)),
    choose: chooseCommand(item),
    needs: steps.needs.plugins.map((plugin) => plugin.id),
    setup: [...steps.needs.setup],
    permissions: [...steps.permissions],
  };
}

/**
 * Reads the items `--with` names from a marketplace's public API, in the order named: what a
 * person should see before anything is created (title, version, publisher and its trust), the
 * npm package each adds, the replaceable parts it fills, the plugins it needs and its setup
 * steps. Every item is read and checked before the first one is returned, so a wrong id stops
 * the run before a file is written. `marketplace` is another marketplace's address;
 * `BITAKIT_MARKETPLACE_URL` otherwise.
 */
export async function readItems(values, { marketplace, env = process.env, fetch } = {}) {
  const reader = createCatalogReader({ url: marketplace, env, fetch });
  const items = [];
  for (const named of parseItems(values))
    items.push(itemOf(reader.site, named, await reader.item(named.id, named.version)));
  return items;
}

/** The plugin ID a generator feature's package is expected to have. */
const featurePlugin = (feature) => packagePluginId(`@bitakit/${optionalPackages[feature]}`);

/**
 * The generator features the items bring along: a feature whose package an item is, and a
 * feature whose plugin an item needs (an app layout needs the Shell). The generator then writes
 * that feature's routes and files as it does for `--features`.
 */
export function itemFeatures(items) {
  return Object.keys(optionalPackages).filter((feature) =>
    items.some(
      (item) =>
        item.package.name === `@bitakit/${optionalPackages[feature]}` ||
        item.needs.includes(featurePlugin(feature)),
    ),
  );
}

/**
 * The needed plugins nothing in the plan brings: neither a feature, nor another item, nor a
 * package of the template. A listing names a needed plugin by its ID only, so the generator
 * cannot add it; the item's page says where it comes from. A hint, not a check: the ID a
 * package will have is predicted from its name.
 */
export function missingNeeds(items, { features = [], packages = [] } = {}) {
  const present = new Set([
    ...features.map(featurePlugin),
    ...packages.map((name) => packagePluginId(name)),
    ...items.map((item) => packagePluginId(item.package.name)),
  ]);
  return items.flatMap((item) =>
    item.needs.filter((plugin) => !present.has(plugin)).map((plugin) => ({ item, plugin })),
  );
}

/**
 * Which item gets which replaceable part: the first one named for it. A later item for the
 * same part is installed too and stays a candidate (`behind` names who has the part).
 */
export function plannedSelection(items) {
  const taken = new Map();
  return items.map((item) => {
    const selects = [];
    const behind = [];
    for (const part of item.parts) {
      if (taken.has(part)) behind.push({ part, by: taken.get(part) });
      else {
        taken.set(part, item);
        selects.push(part);
      }
    }
    return { item, selects, behind };
  });
}

/**
 * Adds the items' npm packages to the app's `package.json`, each at the version its listing
 * names: the version the marketplace shows and checked. A package the app already depends on
 * keeps its range (a generator feature, a template's package); with local tarballs
 * (`--packages-dir`) a package that has one stays the local build.
 */
export async function addItemPackages(target, items) {
  const file = path.join(target, 'package.json');
  const manifest = JSON.parse(await readFile(file, 'utf8'));
  manifest.dependencies ??= {};
  for (const { name, version } of items.map((item) => item.package)) {
    if (manifest.dependencies[name] || manifest.devDependencies?.[name]) continue;
    manifest.dependencies[name] = manifest.overrides?.[name] ?? version;
  }
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`);
}

const useCommand = (name, part) =>
  `npx bitakit shell use ${name}${part === framePart ? '' : ` --part ${part}`}`;

/**
 * Chooses the installed items for the replaceable parts they fill, as `bitakit shell use` does:
 * the same candidates (`describeSlots`), the same reading of a package's name (`candidateName`,
 * `plannedParts`) and the same `choose` entry in `bitakit.config.ts` (`chooseCandidate`). A part
 * goes to the first item named for it. The candidates come from the packages' build records, so
 * this runs after the install. It never throws: `chosen` lists what was written, `open` what is
 * left to a person, each with the command that does it.
 */
export async function chooseItems(root, items) {
  const chosen = [];
  const open = [];
  const wanting = items.filter((item) => item.choose);
  if (!wanting.length) return { chosen, open };
  let description;
  let slots;
  try {
    description = await describeBitaKit(root);
    slots = await describeSlots(description);
  } catch (error) {
    for (const item of wanting) open.push({ item, command: item.choose, reason: error.message });
    return { chosen, open };
  }
  const taken = new Map();
  for (const item of wanting) {
    const { name } = item.package;
    const parts = plannedParts(slots, candidateName(description, name));
    // Nothing of it is a candidate here: the app lacks the part, or the package records none.
    if (!parts.length) open.push({ item, command: item.choose });
    for (const { part, candidate, candidates } of parts) {
      if (taken.has(part))
        open.push({ item, part, by: taken.get(part), command: useCommand(name, part) });
      else if (!candidate)
        open.push({ item, part, candidates, command: useCommand('<name>', part) });
      else
        try {
          await chooseCandidate(root, part, candidate);
          taken.set(part, item);
          chosen.push({ item, part, candidate });
        } catch (error) {
          open.push({ item, part, command: useCommand(name, part), reason: error.message });
        }
    }
  }
  return { chosen, open };
}

const sentenceList = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/**
 * What a person agrees to before items of community publishers are added: installing runs
 * their packages' code on this computer. Undefined when every item is an official one.
 */
export function communityWarning(items) {
  const community = items.filter((item) => !item.official);
  if (!community.length) return undefined;
  const publishers = [...new Set(community.map((item) => item.publisher))];
  const their = community.length === 1 ? 'its' : 'their';
  return {
    warning: `${sentenceList.format(publishers)} ${publishers.length === 1 ? 'is a community publisher' : 'are community publishers'}. Creating this app with ${sentenceList.format(community.map((item) => item.id))} runs ${their} code and ${their} packages' install scripts on your computer.`,
    pages: community.map((item) => item.page),
  };
}

const column = ' '.repeat(11);

/** The plan's lines about the items, shown before anything is written. */
export function itemSummary(items, { missing = [] } = {}) {
  const lacks = (item, plugin) =>
    missing.some((entry) => entry.item.id === item.id && entry.plugin === plugin);
  return plannedSelection(items).flatMap(({ item, selects, behind }) => [
    `With:      ${item.title} ${item.version} (${item.id})`,
    `${column}${item.publisher} · ${item.official ? 'Official' : 'Community'} · ${item.page}`,
    `${column}${[
      `adds ${item.package.name}@${item.package.version}`,
      ...(item.needs.length
        ? [
            `needs ${item.needs.map((plugin) => (lacks(item, plugin) ? `${plugin} (not in this app)` : plugin)).join(', ')}`,
          ]
        : []),
      ...(selects.length ? [`selected for ${selects.join(', ')}`] : []),
      ...behind.map(({ part, by }) => `${part} stays with ${by.title}`),
    ].join('; ')}`,
  ]);
}

/**
 * The closing lines about the items: what each was chosen for, the command that switches or
 * chooses where a person decides, and the steps only a person can do (`needs.setup`, the
 * permissions to grant, a needed plugin the app lacks). `selection` is what `chooseItems`
 * answered; without it nothing was installed, so the commands are for after the install.
 */
export function itemNextSteps(items, { selection, missing = [] } = {}) {
  const of = (entries, item) => entries.filter((entry) => entry.item.id === item.id);
  const left = ({ part, by, candidates, command, reason }) =>
    by
      ? `${part} stays with ${by.title}; switch with ${command}`
      : candidates
        ? `${part} offers ${candidates.join(', ')}; choose one with ${command}`
        : part
          ? `${part} is not chosen (${reason}); choose it with ${command}`
          : `not chosen${reason ? ` (${reason})` : ': this app has no part it fills yet'}; later with ${command}`;
  const lines = plannedSelection(items).map(({ item, selects, behind }) => {
    const details = selection
      ? [
          ...of(selection.chosen, item).map(({ part, candidate }) => `${part} uses ${candidate}`),
          ...of(selection.open, item).map(left),
        ]
      : selects.length
        ? [`after installing, choose it with ${item.choose}`]
        : behind.length
          ? [`${behind[0].part} stays with ${behind[0].by.title}; switch with ${item.choose}`]
          : [];
    return `- ${item.title} ${item.version} (${item.id})${details.length ? `: ${details.join('; ')}` : ''}`;
  });
  const before = [
    ...missing.map(
      ({ item, plugin }) =>
        `${item.title} needs the plugin "${plugin}" in the app; its page says where it comes from: ${item.page}`,
    ),
    ...items.flatMap((item) => item.setup.map((step) => `${item.title}: ${step}`)),
    ...items
      .filter((item) => item.permissions.length)
      .map(
        (item) =>
          `${item.title}: grant the permissions it adds to roles in your app's roles.ts (${item.permissions.join('; ')})`,
      ),
  ];
  return [
    'From the marketplace:',
    ...lines,
    ...(before.length ? ['', 'Before it works:', ...before.map((step) => `- ${step}`)] : []),
  ];
}
