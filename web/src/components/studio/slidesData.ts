/* What the editor, preview and export screens receive (built on the server by studio/[id]/slidesData.ts). Client-safe:
   signed URLs only, never storage paths. */
import type { Locale } from '@/i18n/config';
import type { FormatId, ResumeInfo } from '@/lib/content';
import type { SlideView } from '@/lib/contentViews';
import type { LookStyle } from '@/lib/looks/style';

export type LookOption = { id: string; name: string; style: LookStyle };

export type SlidesData = {
  post: ResumeInfo;
  title: string;
  format: FormatId;
  lang: Locale;
  slides: SlideView[];
  /** Preview (or original) URL per media id: what the screens draw. Export asks for originals separately. */
  photos: Record<string, { url: string | null; video: boolean }>;
  look: { id: string | null; name: string | null; style: LookStyle };
  looks: LookOption[];
  creatorName: string;
  /** The selected caption, call to action and hashtags. */
  caption: string;
  cta: string;
  hashtags: string;
  exportedAt: string | null;
  mediaChanged: boolean;
};
