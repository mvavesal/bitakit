'use client';
import { PageHeader } from '@bitakit/ui/components';

export default function Home() {
  return (
    <PageHeader
      title="Welcome"
      subtitle="You are signed in. Create your organization in the switcher at the top left, then edit this page or add a feature with npx bitakit add plugin notes."
    />
  );
}
