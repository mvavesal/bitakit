'use client';
import { useState, type ReactNode } from 'react';
import { PluginSlot, useAuth, useService } from '@bitakit/ui';
import { Button, Skeleton } from '@bitakit/ui/components';
import Login from 'reicon-react/icons/Login';
import { EmptyItems } from './empty-items.js';

function SignInPrompt() {
  const { signIn } = useAuth();
  const [failed, setFailed] = useState(false);
  return (
    <EmptyItems
      icon={<Login aria-hidden="true" />}
      title="Sign in to view the Marketplace"
      description={
        failed
          ? 'Sign-in is unavailable. Try again or contact your administrator.'
          : 'Sign in to continue where you left off.'
      }
      action={
        <Button
          onClick={() => {
            const { pathname, search, hash } = window.location;
            void signIn({ returnTo: pathname + search + hash }).catch(() => setFailed(true));
          }}
        >
          Sign in
        </Button>
      }
    />
  );
}

export function MarketplaceSignedOut() {
  return <PluginSlot name="marketplace.signed-out" fallback={<SignInPrompt />} />;
}

/** Public browsing needs no account. A host without client auth can still use server identity. */
export function MarketplaceAccess({ children }: { children: ReactNode }) {
  const browse = useService('marketplace.browse');
  const { pending, user, error } = useAuth();
  if (!browse || (browse.served && pending)) return <Skeleton className="h-64 w-full" />;
  if (browse.served && !user && !error) return <MarketplaceSignedOut />;
  return children;
}
