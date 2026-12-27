import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describeBitaKit } from '@bitakit/discovery';
import {
  candidateName,
  chooseCandidate,
  createCatalogReader,
  describeGrants,
  describeSlots,
  framePart,
  packagePluginId,
  plannedParts,
  setUpPackages,
} from '@bitakit/cli';
import {
  artifactSchema,
  chooseCommand,
  copySkillsCommand,
  listingPermissionsSchema,
  listingSchema,
  pluginParts,
  productApp,
  setupCommand,
  starterFormat,
} from '@bitakit/marketplace-format';
import { optionalPackages } from './project-files.mjs';

// The marketplace items a new app takes, and the one reader for all of them: `--starter` names a
// complete app to start from, `--with` names items to add. Both name an item the same way and
// read it the same way, and what an item does follows from its own listing (`installSteps`): a
// new kind is a new branch in `itemOf`, never a new option. Nothing here installs or selects by
// itself: packages go into `package.json` for the app's one install, and a replaceable part is
// chosen with the code behind `bitakit shell use`.

const itemId = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/;

/** `acme/rail` or `acme/rail@1.2.0` as `{ id, version }`: how every option names an item. */
export function parseItem(spec) {
  const at = spec.lastIndexOf('@');
  const [id, version] = at > 0 ? [spec.slice(0, at), spec.slice(at + 1)] : [spec, undefined];
  if (!itemId.test(id) || version === '')
    throw new Error(
      `"${spec}" is not a marketplace item. Use its item id from the marketplace, such as acme/rail, or acme/rail@1.2.0 for one version.`,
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
 * One item as the generator uses it, from a marketplace's answer: what a person should see
 * before anything is created (title, version, kind, publisher and its trust, the product it
 * works with, its setup steps, its page) and what its install way adds. A Starter (`create`)
 * has `artifact`, where its archive is. A package (`build` with an npm artifact) has `package`,
 * the replaceable `parts` it fills with the command that chooses it there (`choose`), whether
 * `bitakit setup` has something to write for it (`setsUp`), the `permissions` it adds and the
 * plugins it `needs`. Any other item has neither: only its page says how it installs.
 */
function itemOf(site, { id, version }, answer) {
  const way = text(answer.kind?.installWay, 'unknown');
  const setup = list(answer.needs?.setup).filter((step) => typeof step === 'string' && step);
  const item = {
    marketplace: site,
    id,
    version: text(answer.version, version),
    title: text(answer.title, id),
    kind: text(answer.kind?.label, 'item'),
    way,
    publisher: text(answer.publisher, id.split('/')[0]),
    official: answer.trust === 'official',
    // What it connects to; an item for every BitaKit app has no product.
    product:
      answer.product?.id && answer.product.id !== '*'
        ? {
            id: answer.product.id,
            name: text(answer.product.name, answer.product.id),
            range: text(answer.product.range, '*'),
          }
        : undefined,
    setup,
    page: `${site}/${id}`,
  };
  if (way !== 'create' && way !== 'build') return item;
  const artifact = artifactSchema.safeParse(answer.artifact);
  if (!artifact.success) throw new Error(`${site} sent an unexpected answer about ${id}.`);
  if (way === 'create')
    return artifact.data.type === 'file' && artifact.data.format === starterFormat
      ? { ...item, artifact: { path: artifact.data.path, sha256: artifact.data.sha256 } }
      : item;
  if (artifact.data.type !== 'npm') return item;
  const listed = item.version ?? artifact.data.version;
  const listing = {
    id,
    version: listed,
    latest: text(answer.latest, listed),
    title: item.title,
    product: { id: item.product?.id ?? '*', name: item.product?.name ?? 'BitaKit' },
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
      setup,
    },
  };
  return {
    ...item,
    version: listed,
    package: { name: artifact.data.name, version: artifact.data.version },
    parts: listing.contains.map((entry) => entry.id).filter((part) => replaceableParts.has(part)),
    choose: chooseCommand(listing),
    setsUp: setupCommand(listing) !== undefined,
    permissions: listing.permissions?.adds ?? {},
    needs: listing.needs.plugins.map((plugin) => plugin.id),
    skills: (listingSchema.shape.skills.safeParse(answer.skills).data ?? []).map(
      ({ name }) => name,
    ),
  };
}

const readNamed = async (named, { marketplace, env = process.env, fetch } = {}) => {
  const reader = createCatalogReader({ url: marketplace, env, fetch });
  return itemOf(reader.site, named, await reader.item(named.id, named.version));
};

/**
 * Reads one item of any kind from a marketplace's public API; nothing is downloaded. Throws
 * when the marketplace has no such item. `marketplace` is another marketplace's address;
 * `BITAKIT_MARKETPLACE_URL` otherwise.
 */
export const readItem = (spec, options) => readNamed(parseItem(spec), options);

/**
 * The item when an app can be created from it (`--starter`). Any other item is refused with
 * what it is, where it goes instead and its page.
 */
export function starterItem(item) {
  if (item.artifact) return item;
  throw new Error(
    item.package
      ? `${item.id} is a ${item.kind}, not a Starter: add it to an app with --with ${item.id} instead of --starter. Its page: ${item.page}`
      : item.way === 'create'
        ? `${item.id} is a Starter in a format this generator does not know. Its page says how to create it: ${item.page}`
        : `${item.id} is a ${item.kind}, not a Starter. Its page says how to install it: ${item.page}`,
  );
}

/**
 * The item when it can be added to a new app's code (`--with`): a package. A Starter, an
 * Instant item of a product's app and any install way this release does not know are refused
 * with what the item is, where it goes instead and its page.
 */
function packageItem(item) {
  if (item.package) return item;
  const app = productApp({ product: item.product ?? { id: '*', name: '' } });
  throw new Error(
    item.way === 'create'
      ? `${item.id} is a Starter, a complete app: create the app from it with --starter ${item.id} instead of --with. Its page: ${item.page}`
      : item.way === 'in-app'
        ? `${item.id} is an Instant item: it installs from the Marketplace page of ${app} while that app runs, not into a new app's code. Its page: ${item.page}`
        : `${item.id} installs in a way this generator does not know ("${item.way}"). Its page says how to install it: ${item.page}`,
  );
}

/**
 * Reads the items `--with` names, in the order named. Every item is read and checked before the
 * first one is returned, so a wrong id or an item that is no package stops the run before a
 * file is written.
 */
export async function readItems(values, options) {
  const items = [];
  for (const named of parseItems(values)) items.push(packageItem(await readNamed(named, options)));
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

/**
 * The command that sets the items' packages up in an app created without an install, for after
 * it; undefined when no item needs it.
 */
export function setUpItemsCommand(items) {
  const names = items.filter((item) => item.setsUp).map((item) => item.package.name);
  return names.length ? `npx bitakit setup ${names.join(' ')}` : undefined;
}

/**
 * Writes what the items' installed packages need from the app into it, as `bitakit setup` does
 * (`setUpPackages`), and runs `install` again when that added a package. Like `chooseItems` it
 * leaves what it cannot do to a person (`open`), with the command.
 */
export async function setUpItems(root, items, { install }) {
  const nothing = { written: [], install: [], open: [] };
  if (!items.length) return nothing;
  const names = items.map((item) => item.package.name);
  const result = await setUpPackages(root, names).catch((error) => ({
    ...nothing,
    open: [`${error.message} Then run npx bitakit setup ${names.join(' ')}`],
  }));
  if (result.install.length) await install();
  return result;
}

const sentenceList = new Intl.ListFormat('en', { style: 'long', type: 'conjunction' });

/**
 * What a person agrees to before an app is created from or with items of community publishers
 * (a starter, the items of `--with`): installing runs their packages' code on this computer.
 * Undefined when every item is an official one.
 */
export function communityWarning(items) {
  const community = items.filter((item) => !item.official);
  if (!community.length) return undefined;
  const publishers = [...new Set(community.map((item) => item.publisher))];
  const their = community.length === 1 ? 'its' : 'their';
  return {
    warning: `${sentenceList.format(publishers)} ${publishers.length === 1 ? 'is a community publisher' : 'are community publishers'}. Creating this app runs the code of ${sentenceList.format(community.map((item) => item.id))} and ${their} packages' install scripts on your computer.`,
    pages: community.map((item) => item.page),
  };
}

const column = ' '.repeat(11);

/**
 * What the setup opens for an item (`setUpItems`), as far as its listing says it. That records the
 * permissions a package adds; which operations it has, and whether one of them is open to every
 * member or to everybody, is recorded in the package only.
 */
function opens({ permissions }, { roles, lacking }) {
  const resources = Object.keys(permissions);
  return [
    `the browser may call its operations${resources.length ? '' : ', if it has any'}`,
    !resources.length
      ? 'it adds no permission, so its own code decides who may use it'
      : roles
        ? describeGrants(permissions)
        : `choose in src/roles.ts who may use ${sentenceList.format(resources)}`,
    ...(lacking ? ['a needed plugin that npm brings along is set up the same way'] : []),
  ].join('; ');
}

/**
 * The plan's lines about the items, shown before anything is written: what each adds, and what the
 * setup opens for it to whom. `roles` says whether the app has a `roles.ts` to write the rights to.
 */
export function itemSummary(items, { missing = [], roles = false } = {}) {
  const lacks = (item, plugin) =>
    missing.some((entry) => entry.item.id === item.id && entry.plugin === plugin);
  return plannedSelection(items).flatMap(({ item, selects, behind }) => [
    `With:      ${item.title} ${item.version} (${item.id})`,
    `${column}${item.publisher} · ${item.official ? 'Official' : 'Community'} · ${item.page}`,
    `${column}${[
      `adds ${item.package.name}@${item.package.version}`,
      ...(item.product
        ? [
            `works with ${item.product.name}${item.product.range === '*' ? '' : ` ${item.product.range}`}`,
          ]
        : []),
      ...(item.needs.length
        ? [
            `needs ${item.needs.map((plugin) => (lacks(item, plugin) ? `${plugin} (not in this app)` : plugin)).join(', ')}`,
          ]
        : []),
      ...(item.skills.length ? [`agent skills: ${item.skills.join(', ')}`] : []),
      ...(selects.length ? [`selected for ${selects.join(', ')}`] : []),
      ...behind.map(({ part, by }) => `${part} stays with ${by.title}`),
    ].join('; ')}`,
    ...(item.setsUp
      ? [
          `${column}${opens(item, { roles, lacking: item.needs.some((plugin) => lacks(item, plugin)) })}`,
        ]
      : []),
  ]);
}

/** A step like "Add a payment provider, for example `@acme/pay`" is done once the app has it. */
const isAdded = (step, packages) =>
  packages.includes(/^(?:optional: )?add\b[^`]*`(@[^`]+)`/i.exec(step)?.[1]);

/**
 * The steps only a person can do before the items work, from their listings (`needs.setup`), with
 * a needed plugin the app lacks (`missing`) and what `setUpItems` could not write (`setup.open`).
 * `packages` are the app's other packages. The preview shows them before anything is created.
 */
export function itemSetup(items, { missing = [], packages = [], setup } = {}) {
  const present = [...packages, ...items.map((item) => item.package.name)];
  const before = [
    ...missing.map(
      ({ item, plugin }) =>
        `${item.title} needs the plugin "${plugin}" in the app; its page says where it comes from: ${item.page}`,
    ),
    ...items.flatMap((item) =>
      item.setup.filter((step) => !isAdded(step, present)).map((step) => `${item.title}: ${step}`),
    ),
    ...(setup?.open ?? []),
  ];
  return before.length ? ['', 'Before it works:', ...before.map((step) => `- ${step}`)] : [];
}

/** What `setUpItems` wrote: each edited file with its note, the files of the packages in one line. */
function setUpLines(written) {
  const brought = ({ created, file }) => created && file.startsWith('src/');
  const files = written.filter(brought).map((entry) => entry.file);
  const lines = [
    ...written.filter((entry) => !brought(entry)).map(({ file, note }) => `- ${file}: ${note}`),
    ...(files.length ? [`- New files: ${files.join(', ')}`] : []),
  ];
  return lines.length ? ['', 'Already set up:', ...lines] : [];
}

/**
 * The closing lines about the items: what each was chosen for, the command that switches or
 * chooses where a person decides, what was set up, and the steps only a person can do
 * (`itemSetup`). `selection` is what `chooseItems` answered and `setup` what `setUpItems` did;
 * without them nothing was installed, so the commands are for after the install.
 */
export function itemNextSteps(items, { selection, setup, missing = [], packages = [] } = {}) {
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
  return [
    'From the marketplace:',
    ...lines,
    // Skills are copied from the installed packages; without an install `init` does it later.
    ...(selection
      ? []
      : [`After installing, copy the agent skills the packages ship with ${copySkillsCommand}.`]),
    ...setUpLines(setup?.written ?? []),
    ...itemSetup(items, { missing, packages, setup }),
  ];
}

/**
 * The closing lines about the agent skills the app's installed packages ship, from what
 * `writePackageSkills` answered: the skills copied for coding agents with the package each came
 * from, and why a skill was not copied (a clash of two packages, a skill that cannot be read).
 * Empty when there is nothing to say.
 */
export function skillLines(result) {
  if (!result) return [];
  const copied = new Map();
  for (const skill of result.skills)
    if (skill.change === 'installed') copied.set(skill.skill, skill.source);
  // A problem is reported per copy (`.agents/skills/`, `.claude/skills/`); say each once.
  const problems = [...new Set(result.problems.map((problem) => problem.reason))];
  return [
    ...(copied.size
      ? [
          'Agent skills from the packages (in .agents/skills/ and .claude/skills/):',
          ...[...copied].map(([name, source]) => `- ${name} (${source})`),
        ]
      : []),
    ...(problems.length
      ? [
          ...(copied.size ? [''] : []),
          'Agent skills not copied:',
          ...problems.map((reason) => `- ${reason}`),
        ]
      : []),
  ];
}
