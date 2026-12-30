import { signOut } from '@/app/actions/auth';
import { Icon } from './Icon';

export function SignOutButton({ label, className = 'btn ghost signout' }: { label: string; className?: string }) {
  return (
    <form action={signOut}>
      <button type="submit" className={className}><Icon name="logout" />{label}</button>
    </form>
  );
}
