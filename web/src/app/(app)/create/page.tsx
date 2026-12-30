import { redirect } from 'next/navigation';

/* The Create tab opens the new-content flow. */
export default function Page() {
  redirect('/studio/new');
}
