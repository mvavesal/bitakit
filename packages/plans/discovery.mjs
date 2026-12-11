/**
 * Plan features are server files: a plugin puts each feature a plan can set in
 * `server/contributions/plan-features/<id>.ts` (`definePlanFeature`). The file's name is the
 * feature's id, as plans write it (`ai-credits`); an id exists once in an app.
 */
export default function discovery() {
  return [
    {
      name: 'plan-features',
      directory: 'plan-features',
      runtime: 'server',
      from: '@bitakit/plans',
      normalize: 'discoverPlanFeatures',
    },
  ];
}
