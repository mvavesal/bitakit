'use client';
import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth, useBitaKitApp } from '@bitakit/ui';
import { Button } from '@bitakit/ui/components';
import { AuthPageLayout, UserButton } from '@bitakit/better-auth-ui';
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

export function Workspace({ children }: { children: ReactNode }) {
  const { ready } = useBitaKitApp();
  const session = useAuth();
  const pathname = usePathname();
  if (pathname.startsWith('/auth/')) return children;
  if (!ready || session.pending) return <p role="status">Loading preview…</p>;
  if (!session.user)
    return (
      <AuthPageLayout>
        <p>
          Temporary local preview. Sign in with the demo account provided alongside this preview.
        </p>
        <Button asChild>
          <Link href="/auth/sign-in">Sign in</Link>
        </Button>
      </AuthPageLayout>
    );
  return (
    <AppShell
      brand={<OrganizationSwitcher aria-label="Switch organization" hidePersonal hideSettings />}
      account={<AccountMenu />}
      header={<span>To-do preview · temporary local data</span>}
    >
      {children}
    </AppShell>
  );
}
