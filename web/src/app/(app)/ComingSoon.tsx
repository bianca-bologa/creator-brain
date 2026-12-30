import { translator, type MessageKey } from '@/i18n';
import { getLocale } from '@/server/preferences';

/* Screens built in later steps. They keep the navigation working on the phone today. */
export async function ComingSoon({ titleKey }: { titleKey: MessageKey }) {
  const L = translator(await getLocale());
  return (
    <div className="page narrow">
      <h1>{L(titleKey)}</h1>
      <div className="empty"><div className="empty-art" aria-hidden="true" /><h2>{L('soon.title')}</h2><p className="muted">{L('soon.text')}</p></div>
    </div>
  );
}
