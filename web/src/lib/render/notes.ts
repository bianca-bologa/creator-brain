/* Words for what the renderer adjusted (RenderNote), in the app language. Pure. */
import { formatNumber, type Translator } from '@/i18n';
import type { Locale } from '@/i18n/config';
import type { RenderNote } from './draw';

export function renderNoteText(L: Translator, locale: Locale, n: RenderNote): string {
  if (n.kind === 'tooLong') return L('render.tooLong');
  const ratio = formatNumber(locale, n.ratio, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return L(n.dark ? 'render.fadeDark' : 'render.fadeLight', { ratio });
}
