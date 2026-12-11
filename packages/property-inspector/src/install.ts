import { getService, serviceKey, type ContributionContext } from '@bitakit/core';
import type { InspectorRegistry, RegistryContents } from './core/registry.js';
import type { OpenInspectors } from './core/open.js';

/** The app's inspector registry (`services/registry.ts`). */
export const inspectorRegistry = serviceKey<InspectorRegistry>('property-inspector.registry');
/** The inspectors on screen (`services/open.ts`). */
export const openInspectors = serviceKey<OpenInspectors>('property-inspector.open');

/** Adds one kind's files to the registry in the name of the plugin they come from. */
export const installInto =
  <K extends keyof RegistryContents>(key: K) =>
  (values: readonly unknown[], context: ContributionContext) =>
    getService(context.services, inspectorRegistry).add(
      { [key]: values } as RegistryContents,
      context.module,
    );
