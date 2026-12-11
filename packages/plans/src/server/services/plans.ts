import { getService, type RequestContext } from '@bitakit/core';
import { defineService, OperationError, type ServerServiceContext } from '@bitakit/core/server';
import { database } from '@bitakit/data';
import { planSetSchema, type PlanFeature, type PlanSet } from '../../model.js';
import { PlanService } from '../../plan-service.js';

// The plans of the app. Two sources: the set in the app's configuration, and a set an admin
// stored (asked first). Without either there are no plans and every feature answers its default.

type Row = { id: string; version: number; data: unknown };
type Tables = {
  storedPlanSet: {
    findUnique(args: { where: { id: string } }): Promise<Row | null>;
    create(args: {
      data: { id: string; version: number; data: unknown; updatedBy: string };
    }): Promise<Row>;
    updateMany(args: {
      where: { id: string; version: number };
      data: { version: number; data: unknown; updatedBy: string };
    }): Promise<{ count: number }>;
  };
};
const rowId = 'set';

export type PlanErrorReason = 'PLANS_INVALID' | 'PLANS_CHANGED';
/** A plan set that cannot be stored; `reason` says why. */
export class PlanError extends OperationError {
  constructor(reason: PlanErrorReason, message: string) {
    super(reason === 'PLANS_CHANGED' ? 'CONFLICT' : 'BAD_REQUEST', message, { reason });
    this.name = 'PlanError';
  }
}
const changed = () =>
  new PlanError('PLANS_CHANGED', 'The plans were changed in the meantime. Reload before saving.');

function create({ services, config }: ServerServiceContext) {
  const declared = new Map<string, { feature: PlanFeature; plugin: string }>();
  const book = new PlanService({
    features: () => [...declared.values()].map((entry) => entry.feature),
    organization: (identity) => {
      const id = (identity as RequestContext).organization?.id;
      if (!id) throw new OperationError('FORBIDDEN', 'Choose an organization first.');
      return { organizationId: id };
    },
  });
  const tables = () => getService(services, database).trusted as unknown as Tables;
  const storedRow = async () => {
    const row = await tables().storedPlanSet.findUnique({ where: { id: rowId } });
    return row ? { version: row.version, set: planSetSchema.parse(row.data) } : null;
  };

  const configured = config.plugin.get<unknown>(['set'], null);
  if (configured) {
    const set = planSetSchema.parse(configured);
    book.addSource({ id: 'plans.configuration', read: () => set });
  }
  book.addSource({
    id: 'plans.stored',
    priority: 10,
    read: async () => (await storedRow())?.set ?? null,
  });

  return {
    /** Declares a feature plans can set; the returned function takes it back. An id exists once. */
    register(feature: PlanFeature, plugin = ''): () => void {
      const taken = declared.get(feature.id);
      if (taken)
        throw new Error(
          `Plans: the feature "${feature.id}" is declared twice (${taken.plugin || 'the app'} and ${plugin || 'the app'}).`,
        );
      if (!/^[a-z][a-z0-9-]{0,59}$/.test(feature.id))
        throw new Error(`Plans: "${feature.id}" is not a feature id such as "ai-credits".`);
      declared.set(feature.id, { feature, plugin });
      return () => {
        if (declared.get(feature.id)?.feature === feature) declared.delete(feature.id);
      };
    },
    /** The features plans can set, as the installed plugins declare them. */
    features: () => book.features(),
    /** The plans in force, null without any. */
    set: () => book.set(),
    /** The plan of one organization; null while no plans are defined. */
    of: (organizationId: string) => book.of(organizationId),
    /** What the organization's plan says about a feature; the feature's default where it says nothing. */
    value: (organizationId: string, featureId: string) => book.value(organizationId, featureId),
    /** A yes/no feature: whether the organization's plan has it. */
    allows: (organizationId: string, featureId: string) => book.allows(organizationId, featureId),
    /** Whether a person who owns these organizations may not own one more (feature `organizations`). */
    organizationsReached: (owned: readonly string[]) => book.organizationsReached(owned),
    /** The plan of the request's organization as its people see it. */
    view: (ctx: RequestContext) => book.view(ctx),
    /** One plan as people see it, with the labels of its features. */
    viewOf: book.viewOf.bind(book),
    /** One more place plans come from; the returned function removes it. */
    addSource: book.addSource.bind(book),
    /** One more place an organization's plan comes from (the plan it pays for); returns its removal. */
    addAssignment: book.addAssignment.bind(book),
    /** Trusted: the plans in force, whether an admin stored them, the version to save against, and the features. */
    async state() {
      const [set, saved] = await Promise.all([book.set(), storedRow()]);
      return {
        set,
        stored: saved !== null,
        version: saved?.version ?? 0,
        features: book.features().map((feature) => ({
          id: feature.id,
          kind: feature.kind,
          label: feature.label,
          ...(feature.description ? { description: feature.description } : {}),
          ...(feature.ceiling ? { ceiling: true as const } : {}),
          default: typeof feature.default === 'function' ? feature.default() : feature.default,
        })),
      };
    },
    /**
     * Trusted: stores a whole plan set. `version` is the one read with `state`, so two admins
     * never overwrite each other. From then on the stored set is in force for every organization.
     */
    async save(input: {
      set: unknown;
      version: number;
      by?: string;
    }): Promise<{ set: PlanSet; version: number }> {
      const checked = planSetSchema.safeParse(input.set);
      if (!checked.success)
        throw new PlanError(
          'PLANS_INVALID',
          checked.error.issues
            .map((issue) => `${issue.path.join('.') || 'plans'}: ${issue.message}`)
            .join(' '),
        );
      const unknown = checked.data.plans
        .flatMap((plan) => Object.keys(plan.features))
        .find((id) => !declared.has(id));
      if (unknown)
        throw new PlanError(
          'PLANS_INVALID',
          `No installed plugin declares the feature "${unknown}".`,
        );
      const current = await storedRow();
      if ((current?.version ?? 0) !== input.version) throw changed();
      const data = { version: input.version + 1, data: checked.data, updatedBy: input.by ?? '' };
      if (current) {
        const updated = await tables().storedPlanSet.updateMany({
          where: { id: rowId, version: input.version },
          data,
        });
        if (updated.count !== 1) throw changed();
      } else {
        await tables()
          .storedPlanSet.create({ data: { id: rowId, ...data } })
          .catch(() => {
            throw changed();
          });
      }
      return { set: checked.data, version: input.version + 1 };
    },
  };
}
export type Plans = ReturnType<typeof create>;
export default defineService(create as never, { requires: ['data.database'] }) as ReturnType<
  typeof defineService<Plans>
>;
