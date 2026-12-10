/**
 * Jobs run on the server: a plugin puts each one in `server/contributions/jobs/<name>.ts`
 * (`defineJob`). Its name is `<plugin>.<file>`.
 */
export default function discovery() {
  return [
    {
      name: 'jobs',
      directory: 'jobs',
      runtime: 'server',
      from: '@bitakit/jobs',
      normalize: 'discoverJobs',
      types: { entry: 'JobEntry', map: 'JobMap' },
    },
  ];
}
