import {
  planSetSchema,
  type PlanDefinition,
  type PlanFeature,
  type PlanFeatureValue,
  type PlanSet,
  type PlanView,
} from './model.js';

// Which plan an organization is on and what that plan says about a feature. This holds only the
// question and the answer. WHERE plans come from is a source (the app's configuration, a stored
// set behind an admin app: one more source, asked first; never a second mechanism). WHAT a feature
// means stays with the plugin that declares it: it asks `value` / `allows` and decides for itself.
// Without a source there are no plans: every feature answers its default, so everything behaves
// as before plans existed. Isomorphic: no database, no request.

/** Where the plans come from. `read` answers the whole set, or null when this source has none (the next one is asked). A
 *  source that throws stops the question – whoever asked refuses rather than guess (an AI gate never opens by accident). */
export type PlanSource = {
  id: string;
  read(): PlanSet | null | Promise<PlanSet | null>;
  /** Asked before sources with a lower priority (default 0); among equals the last one added is asked first. A stored
   *  set uses 10, so it wins over the configuration whatever order the plugins start in. */
  priority?: number;
};
/**
 * Where an organization's plan comes from besides the set's own `organizations` list: the plan it
 * pays for (`@bitakit/billing`). `planOf` answers a plan id, or null when it has none there. A plan
 * the set names for the organization wins; an id the set does not define is passed over.
 */
export type PlanAssignment = {
  id: string;
  planOf(organizationId: string): string | null | Promise<string | null>;
};
/** An organization's plan, and whether it is there by default or was named for it. */
export type PlanMembership = { plan: PlanDefinition; isDefault: boolean };
type Person = { organizationId: string };

const fallback = (feature: PlanFeature) =>
  typeof feature.default === 'function' ? feature.default() : feature.default;

export class PlanService {
  constructor(
    private readonly deps: {
      features(): readonly PlanFeature[];
      organization(identity: unknown): Person;
    },
  ) {}
  private readonly sources: PlanSource[] = [];
  private readonly assignments: PlanAssignment[] = [];

  /** Adds a source; the returned function removes it. The last one added is asked first. */
  addSource(source: PlanSource): () => void {
    if (this.sources.some((item) => item.id === source.id))
      throw new Error(`Plans: the source ${source.id} is installed twice.`);
    this.sources.push(source);
    return () => {
      const at = this.sources.indexOf(source);
      if (at >= 0) this.sources.splice(at, 1);
    };
  }
  /** Adds a place an organization's plan comes from; the returned function removes it. */
  addAssignment(assignment: PlanAssignment): () => void {
    if (this.assignments.some((item) => item.id === assignment.id))
      throw new Error(`Plans: the assignment ${assignment.id} is installed twice.`);
    this.assignments.push(assignment);
    return () => {
      const at = this.assignments.indexOf(assignment);
      if (at >= 0) this.assignments.splice(at, 1);
    };
  }
  /** The plans in force: the first source that has a set, checked; null without one. */
  async set(): Promise<PlanSet | null> {
    const ordered = [...this.sources]
      .reverse()
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    for (const source of ordered) {
      const found = await source.read();
      if (found) return planSetSchema.parse(found);
    }
    return null;
  }
  /** The features plans can set, as the installed plugins declare them. */
  features(): readonly PlanFeature[] {
    return this.deps.features();
  }
  /** The plan of one organization; null while no plans are defined. */
  async of(organizationId: string): Promise<PlanMembership | null> {
    const set = await this.set();
    if (!set) return null;
    let named = Object.hasOwn(set.organizations, organizationId)
      ? set.organizations[organizationId]
      : undefined;
    // Then the plan it pays for. An assignment that throws stops the question, like a source.
    for (const assignment of [...this.assignments].reverse()) {
      if (named !== undefined) break;
      const id = await assignment.planOf(organizationId);
      if (id && set.plans.some((item) => item.id === id)) named = id;
    }
    const plan = set.plans.find((item) => item.id === (named ?? set.default))!;
    return { plan, isDefault: named === undefined || named === set.default };
  }
  /** What the organization's plan says about a feature; the feature's default where the plan says nothing (or says it in
   *  the wrong kind) and while no plans are defined. Asking for a feature nobody declared is a mistake in the code. */
  async value(organizationId: string, featureId: string): Promise<PlanFeatureValue> {
    const feature = this.features().find((item) => item.id === featureId);
    if (!feature)
      throw new Error(`Plans: the feature ${featureId} is not declared by an installed plugin.`);
    return this.valueIn((await this.of(organizationId))?.plan ?? null, feature);
  }
  private valueIn(plan: PlanDefinition | null, feature: PlanFeature): PlanFeatureValue {
    const stated = plan?.features[feature.id];
    return typeof stated === feature.kind ? (stated as PlanFeatureValue) : fallback(feature);
  }
  /** Whether a person who owns these organizations may not own one more (the feature `organizations`, 0 = no limit). The most
   *  generous of their organizations' plans counts – and the default plan, which a new organization starts on. */
  async organizationsReached(owned: readonly string[]): Promise<boolean> {
    const feature = this.features().find((item) => item.id === 'organizations');
    const set = await this.set();
    if (!feature || !set) return false;
    const plans = [set.default, ...owned.map((id) => set.organizations[id] ?? set.default)].map(
      (id) => set.plans.find((plan) => plan.id === id) ?? null,
    );
    const limits = plans.map((plan) => Number(this.valueIn(plan, feature)));
    return !limits.some((limit) => !(limit > 0)) && owned.length >= Math.max(...limits);
  }
  /** A yes/no feature: whether the organization's plan has it. */
  async allows(organizationId: string, featureId: string): Promise<boolean> {
    return (await this.value(organizationId, featureId)) === true;
  }
  /** The plan of the caller's organization as its people see it (signed-in people of that organization only): its words and
   *  the features it sets, in the order they are written, without the ones no installed plugin declares. */
  async view(identity: unknown): Promise<{ plan: PlanView | null }> {
    const { organizationId } = this.deps.organization(identity);
    const membership = await this.of(organizationId);
    if (!membership) return { plan: null };
    return { plan: this.viewOf(membership.plan) };
  }
  /** One plan as people see it: its words and the features it sets that an installed plugin declares. */
  viewOf(plan: PlanDefinition): PlanView {
    const declared = new Map(this.features().map((feature) => [feature.id, feature]));
    const features = Object.entries(plan.features).flatMap(([id, value]) => {
      const feature = declared.get(id);
      return feature && typeof value === feature.kind
        ? [
            {
              id,
              kind: feature.kind,
              label: feature.label,
              value,
              ...(feature.ceiling && value === 0 ? { unlimited: true as const } : {}),
            },
          ]
        : [];
    });
    return {
      id: plan.id,
      name: plan.name,
      summary: plan.summary,
      badge: plan.badge,
      contact: plan.contact,
      ...(plan.de ? { de: plan.de } : {}),
      features,
    };
  }
}
