/* Onboarding steps 1-6 are "solo" screens like in the prototype: no sidebar or tab bar, their own header and a
   sticky action bar on phones. requireUser() verifies the session and the allowlist on the server. */
import type { ReactNode } from 'react';
import { requireUser } from '@/server/auth/session';

export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return <main className="solo" id="main" tabIndex={-1}>{children}</main>;
}
