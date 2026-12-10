import { appAuth } from '../../../../server/auth';

// Sign-in, sessions and organizations: every request of Better Auth's own API.
async function handler(request: Request) {
  return (await appAuth()).handler(request);
}
export { handler as GET, handler as POST };
