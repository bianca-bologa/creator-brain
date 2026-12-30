/* Shapes of Content Studio data as the screens receive it. Client-safe (no server code), so client components and
   the server share one definition; the server modules build these and re-export them. No storage paths here:
   the browser only ever gets short-lived signed URLs. */
import type { z } from 'zod';
import type { SlideOverrides } from '@/lib/editor';
import type { LookStyle } from '@/lib/looks/style';
import type { AnglesResult, ImageAnalysisResult, Lang } from '@/shared/ai/schemas';
import type { CaptionRow, CtaRow, SlideRow } from '@/types/db';
import type { FormatId } from './content';

export type Angle = z.infer<typeof AnglesResult>['angles'][number];
export type PhotoAnalysis = Omit<z.infer<typeof ImageAnalysisResult>['images'][number], 'mediaId'> & { order: number | null; mode: 'mock' | 'claude' };

/** A photo or video of a post, with signed URLs (previewUrl: what thumbnails draw; url: the original, when asked for). */
export type MediaItem = {
  id: string; contentId: string; kind: 'image' | 'video'; mimeType: string; byteSize: number; width: number | null; height: number | null;
  position: number; name: string; analysis: PhotoAnalysis | null; url: string | null; previewUrl: string | null;
};

export type StudioItem = {
  id: string; title: string; format: FormatId; status: 'draft' | 'ready' | 'exported'; updatedAt: string;
  mediaCount: number; hasStory: boolean; hasAngle: boolean; generated: boolean;
  thumb: { url: string | null; video: boolean; heading: string; body: string; style: LookStyle & { offsetY?: number } } | null;
  exportedAt: string | null;
};

export type HookView = { id: string; position: number; text: string; type: string; why: string; selected: boolean; lang: Lang };
export type SlideView = { id: string; position: number; mediaId: string | null; role: SlideRow['role']; heading: string; body: string; style: SlideOverrides; lang: Lang };
export type CaptionView = { id: string; position: number; kind: CaptionRow['kind']; text: string; selected: boolean; lang: Lang };
export type CtaView = { id: string; position: number; type: CtaRow['type']; text: string; selected: boolean; lang: Lang };
export type Generated = { hooks: HookView[]; slides: SlideView[]; captions: CaptionView[]; ctas: CtaView[] };

/** One edit on the generated content screen (validated on the server by GeneratedEdit). */
export type GeneratedEditInput =
  | { kind: 'hook'; id: string; text: string } | { kind: 'hookSelect'; id: string }
  | { kind: 'slide'; id: string; heading: string; body: string }
  | { kind: 'caption'; id: string; text: string } | { kind: 'captionSelect'; id: string }
  | { kind: 'ctaSelect'; id: string } | { kind: 'ctaToLast' }
  | { kind: 'tags'; keywords: string; hashtags: string }
  | { kind: 'slideStyle'; id: string; style: SlideOverrides } | { kind: 'styleToAll'; id: string };
