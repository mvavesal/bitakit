'use client';
import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, useBitaKitApp } from '@bitakit/ui';
import { UserButton } from '@bitakit/better-auth-ui';
import { OrganizationSwitcher } from '@bitakit/better-auth-ui/plugins/organization';
import { AppShell, useShellLayout } from '@bitakit/shell';

const accountMenu = {
  hideSettings: true,
  links: [
    { label: 'Account settings', href: '/settings/account', visibility: 'authenticated' as const },
  ],
};

/**
 * Better Auth UI's account menu. In the navbar header it shows only the avatar on phones (below
 * `sm`, its own `size="icon"`) and the name and email from `sm`; `size` is not responsive, so the
 * breakpoint displays exactly one of the two. The sidebar always shows the name and email.
 */
function AccountMenu() {
  if (useShellLayout() !== 'navbar') return <UserButton {...accountMenu} />;
  return (
    <>
      <span className="contents sm:hidden">
        <UserButton size="icon" {...accountMenu} />
      </span>
      <span className="contents max-sm:hidden">
        <UserButton {...accountMenu} />
      </span>
    </>
  );
}

/**
 * The app's frame, for signed-in people only. The sign-in pages show in the Shell's sign-in frame
 * (the `auth` layout family); everyone else who is not signed in is sent there.
 */
export function Workspace({ children }: { children: ReactNode }) {
  const { ready } = useBitaKitApp();
  const session = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const signInPage = pathname.startsWith('/auth/');
  const signedOut = ready && !session.pending && !session.user;
  useEffect(() => {
    if (signedOut && !signInPage) router.replace('/auth/sign-in');
  }, [signedOut, signInPage, router]);
  if (signInPage) return <AppShell layout="auth">{children}</AppShell>;
  if (!ready || session.pending || !session.user) return <p role="status">Loading…</p>;
  return (
    <AppShell
      brand={<OrganizationSwitcher aria-label="Switch organization" hidePersonal hideSettings />}
      account={<AccountMenu />}
    >
      {children}
    </AppShell>
  );
}
