import { expandContributions, serviceKey, type DiscoveredFile } from '@bitakit/core';
import type { PlanFeature } from './model.js';
import type { Plans } from './server/services/plans.js';

// Plans: which plan an organization is on and what that plan says about a feature. A plan is
// data; a feature is declared by the plugin it belongs to; the plugin asks and decides itself.
// This entry is browser-safe: the shape of a plan set, the question service and the file kind.

export * from './model.js';
export {
  PlanService,
  type PlanAssignment,
  type PlanMembership,
  type PlanSource,
} from './plan-service.js';
export type { Plans } from './server/services/plans.js';

/** The plans: `await getService(services, plans).allows(organizationId, 'voice-calls')`. */
export const plans = serviceKey<Plans>('plans.plans');

/** A plan feature without its id (the file's name). */
export type PlanFeatureDefinition = Omit<PlanFeature, 'id'>;
/**
 * `server/contributions/plan-features/<id>.ts`: a feature of this plugin that a plan can set:
 *
 *     export default definePlanFeature({ kind: 'number', ceiling: true, label: 'Notes', default: 0 });
 *
 * `default` is the value for an organization whose plan says nothing about it, and for everyone
 * while no plans are defined, so the plugin behaves as it did before plans existed.
 */
export const definePlanFeature = (feature: PlanFeatureDefinition): PlanFeatureDefinition => feature;
/** Plan features carry their own `kind` (number or boolean), so they are known by their shape. */
export const isPlanFeature = (value: unknown): value is PlanFeatureDefinition =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as { label?: unknown }).label === 'string' &&
  typeof (value as { kind?: unknown }).kind === 'string' &&
  'default' in value;

export type DiscoveredPlanFeature = {
  id: string;
  plugin: string;
  definition: PlanFeatureDefinition;
};
/** The feature's id is its file's name alone: that is what a plan set writes. */
export function discoverPlanFeatures(
  files: readonly DiscoveredFile[],
  module = '',
): DiscoveredPlanFeature[] {
  return expandContributions(files, isPlanFeature).map(({ value, path }) => ({
    id: path.join('-'),
    plugin: module,
    definition: value as PlanFeatureDefinition,
  }));
}
declare module '@bitakit/core' {
  interface ContributionMap {
    'plan-features': DiscoveredPlanFeature;
  }
}
