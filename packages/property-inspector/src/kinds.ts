import { expandContributions, type DiscoveredFile } from '@bitakit/core';
import {
  isInspectorDescriptor,
  isInspectorEditor,
  isInspectorSection,
  isInspectorValidator,
  isInspectorValueType,
  type InspectorDescriptor,
  type InspectorEditor,
  type InspectorSection,
  type InspectorValidator,
  type InspectorValueType,
} from './core/definitions.js';

// Normalizers of the five kinds (discovery.mjs). The id of a contribution is `<plugin>.<file name>`; a file that
// writes its own id must match it. Ids are lower case letters, digits and hyphens, no sub folders.
function named<T extends { id: string }>(
  files: readonly DiscoveredFile[],
  module: string,
  guard: (value: unknown) => boolean,
  what: string,
): T[] {
  return expandContributions(files, guard as (value: unknown) => value is T).map(
    ({ value, path, source }) => {
      const name = path.join('-');
      if (path.length !== 1 || !/^[a-z][a-z0-9-]*$/.test(name))
        throw new Error(
          `${source}: name the ${what} file after its id (lower-case letters, digits, hyphens; no sub folders).`,
        );
      const id = `${module}.${name}`;
      const item = value as T;
      if (item.id && item.id !== id)
        throw new Error(
          `${source}: ${what} id "${item.id}" must be "${id}" (plugin id and file name).`,
        );
      return { ...item, id };
    },
  );
}
export const discoverInspectors = (files: readonly DiscoveredFile[], module = '') =>
  named<InspectorDescriptor>(files, module, isInspectorDescriptor, 'inspector');
export const discoverInspectorSections = (files: readonly DiscoveredFile[], module = '') =>
  named<InspectorSection>(files, module, isInspectorSection, 'inspector section');
export const discoverInspectorEditors = (files: readonly DiscoveredFile[], module = '') =>
  named<InspectorEditor>(files, module, isInspectorEditor, 'inspector editor');
export const discoverInspectorValueTypes = (files: readonly DiscoveredFile[], module = '') =>
  named<InspectorValueType>(files, module, isInspectorValueType, 'value type');
export const discoverInspectorValidators = (files: readonly DiscoveredFile[], module = '') =>
  named<InspectorValidator>(files, module, isInspectorValidator, 'validator');
