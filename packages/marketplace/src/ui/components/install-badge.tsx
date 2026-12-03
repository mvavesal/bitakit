'use client';
import { Badge } from '@bitakit/ui/components';
import type { InstallState } from '../../installer.js';

const labels: Record<InstallState['state'], string | undefined> = {
  installable: undefined,
  installed: 'Installed',
  update: 'Update available',
  needs: 'Needs setup',
  unavailable: 'Not available here',
};

/** The app's install state of a product, when there is something to say. */
export function InstallBadge({ state }: { state?: InstallState }) {
  const label = state && labels[state.state];
  if (!label) return null;
  return <Badge variant={state.state === 'update' ? 'default' : 'outline'}>{label}</Badge>;
}
