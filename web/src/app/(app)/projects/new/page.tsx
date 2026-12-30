import { redirect } from 'next/navigation';

/* New projects are created by onboarding step 1, which also resumes an unfinished one. */
export default function NewProject() {
  redirect('/onboarding/new');
}
