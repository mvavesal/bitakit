import { z } from 'zod';

// Plans: a plan is DATA – a name, what people read about it, and a value for any feature a plugin
// declares. Every organization has exactly one plan: the default one unless it is named in
// `organizations`. Nothing here knows a single feature: plugins declare theirs
// (`server/contributions/plan-features/<id>.ts`, `definePlanFeature`) and ask the plan service for
// the value. Browser-safe: types and the shape of a plan set only.

/** What a plan can say about a feature: on or off, or how much. */
export type PlanFeatureKind = 'boolean' | 'number';
export type PlanFeatureValue = boolean | number;
/** A feature plans can set, declared by the plugin it belongs to. `id` is one word with hyphens (`ai-credits`); `label` and
 *  `description` are English (the catalog holds other languages under `plans.features.<id>`); `default` is the value for an
 *  organization whose plan says nothing about it – and for everyone while no plan is defined – so a plugin behaves exactly as
 *  before plans existed. */
export type PlanFeature = {
  id: string;
  kind: PlanFeatureKind;
  label: string;
  description?: string;
  default: PlanFeatureValue | (() => PlanFeatureValue);
  /** A number feature that is a ceiling: 0 means no limit (shown as „No limit“). */
  ceiling?: boolean;
};

const planId = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,39}$/, 'A plan id is lower-case letters, digits and hyphens.');
const words = (max: number) => z.string().trim().max(max);
/** A price as the app's payment provider names it (`price_…` at Stripe). */
const priceId = z.string().trim().min(1).max(200);
export const planSchema = z.strictObject({
  id: planId,
  /** As people read it: „Demo“, „Standard“. */
  name: words(40).min(1),
  /** One or two sentences about the plan, shown with its label. */
  summary: words(400).default(''),
  /** Show the plan as a label in the app's header. */
  badge: z.boolean().default(false),
  /** Where to ask for more: an email address or an https address; empty = no link. */
  contact: words(200).default(''),
  /** Made for one or a few organizations – their own limits – rather than offered to everyone. */
  custom: z.boolean().default(false),
  /** Feature id → value. A feature no installed plugin declares is ignored; one left out takes the feature's default. */
  features: z
    .record(
      z.string().regex(/^[a-z][a-z0-9-]{0,59}$/),
      z.union([z.boolean(), z.number().finite().min(0).max(1_000_000_000)]),
    )
    .default({}),
  /**
   * What the plan costs, as the payment provider's price ids (`@bitakit/billing`): per month and
   * per year. A plan without prices is not sold; the amounts are read from the provider.
   */
  prices: z.strictObject({ month: priceId.optional(), year: priceId.optional() }).optional(),
  /** The same words in German (the interface's other language); left out = the English ones. */
  de: z
    .strictObject({ name: words(40).min(1).optional(), summary: words(400).optional() })
    .optional(),
});
export type PlanDefinition = z.infer<typeof planSchema>;

export const planSetSchema = z
  .strictObject({
    /** Optional editor help; not read. */
    $schema: z.string().optional(),
    /** The plan of every organization that is not named below. */
    default: planId,
    plans: z.array(planSchema).min(1).max(20),
    /** Organization id → plan id, for the organizations that are on another plan than the default. */
    organizations: z.record(z.string().min(1).max(100), planId).default({}),
  })
  .superRefine((set, context) => {
    const ids = set.plans.map((plan) => plan.id);
    for (const id of ids)
      if (ids.indexOf(id) !== ids.lastIndexOf(id)) {
        context.addIssue({
          code: 'custom',
          message: `The plan “${id}” is defined twice.`,
          path: ['plans'],
        });
        break;
      }
    if (!ids.includes(set.default))
      context.addIssue({
        code: 'custom',
        message: `The default plan “${set.default}” is not defined.`,
        path: ['default'],
      });
    // A price leads to one plan only: that is how a payment names the plan it pays for.
    const seen = new Map<string, string>();
    for (const plan of set.plans)
      for (const price of Object.values(plan.prices ?? {})) {
        if (!price) continue;
        const other = seen.get(price);
        if (other && other !== plan.id) {
          context.addIssue({
            code: 'custom',
            message: `The price “${price}” belongs to the plans “${other}” and “${plan.id}”.`,
            path: ['plans'],
          });
          return;
        }
        seen.set(price, plan.id);
      }
    for (const [organization, plan] of Object.entries(set.organizations))
      if (!ids.includes(plan))
        context.addIssue({
          code: 'custom',
          message: `The plan “${plan}” is not defined.`,
          path: ['organizations', organization],
        });
  });
export type PlanSet = z.infer<typeof planSetSchema>;

/** A plan as a person of the organization sees it: its words and the features it sets, each with its label and value. */
export type PlanView = {
  id: string;
  name: string;
  summary: string;
  badge: boolean;
  contact: string;
  de?: { name?: string; summary?: string };
  features: {
    id: string;
    kind: PlanFeatureKind;
    label: string;
    value: PlanFeatureValue;
    unlimited?: true;
  }[];
};
