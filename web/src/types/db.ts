/* Database types, hand-written to match web/supabase/migrations (Supabase's generated format, so supabase-js infers
   rows from table names). After linking a project you can compare with:
     npx supabase gen types typescript --linked --schema public
   Keep both in sync when a migration changes. */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Lang = 'ro' | 'en';
export type Platform = 'instagram' | 'tiktok' | 'youtube' | 'facebook' | 'linkedin';
export type AccountStatus = 'new' | 'growing' | 'established';
export type StrategyStatus = 'draft' | 'approved' | 'archived';
export type ContentFormat = 'ig-post' | 'ig-carousel' | 'ig-story' | 'ig-reel' | 'tiktok' | 'yt-short';
export type ContentStatus = 'draft' | 'ready' | 'exported';
export type SlideRole = 'hook' | 'context' | 'development' | 'payoff' | 'cta';
export type AiJobKind = 'strategy' | 'followups' | 'image_analysis' | 'angles' | 'generate' | 'reel_hooks' | 'reel_descriptions';
export type ReelTone = 'funny' | 'educational' | 'inspirational' | 'emotional' | 'direct' | 'relaxed';
export type ReelGoal = 'none' | 'follow' | 'save' | 'comment' | 'link' | 'buy';
export type AiJobStatus = 'queued' | 'running' | 'done' | 'error';

type Owned = { id: string; user_id: string; created_at: string; updated_at: string };

export type ProjectRow = Owned & {
  name: string;
  creator_name: string;
  platform: Platform;
  account_url: string;
  followers: number | null;
  country: string;
  primary_language: string;
  account_status: AccountStatus;
  lang: Lang;
  profile: Json;
  audience: Json;
  objectives: Json;
  extra: string;
  followups: Json;
  onboarding_step: number;
  onboarded: boolean;
  default_look_id: string | null;
  /** The followups job whose questions are in `followups` (applied once). */
  followups_job_id: string | null;
};

export type StrategyRow = Owned & {
  project_id: string;
  version: number;
  status: StrategyStatus;
  sections: Json;
  lang: Lang;
  source: 'ai' | 'mock' | 'edited';
  model: string | null;
  approved_at: string | null;
  /** The strategy job this version's text came from (applied once; unique). */
  ai_job_id: string | null;
};

export type LookRow = Owned & {
  project_id: string;
  name: string;
  category: string;
  template_id: string | null;
  parts: Json;
  style: Json;
};

export type ContentProjectRow = Owned & {
  project_id: string;
  title: string;
  format: ContentFormat;
  status: ContentStatus;
  story: Json;
  angles: Json;
  chosen_angle: Json | null;
  look_id: string | null;
  hashtags: string;
  keywords: string;
  lang: Lang;
  generated_at: string | null;
  exported_at: string | null;
  /** The jobs whose results are in this post (each applied once; see the content studio migration). */
  analysis_job_id: string | null;
  angles_job_id: string | null;
  generate_job_id: string | null;
};

export type MediaAssetRow = Owned & {
  content_project_id: string;
  storage_path: string;
  kind: 'image' | 'video';
  mime_type: string;
  byte_size: number;
  width: number | null;
  height: number | null;
  position: number;
  original_name: string;
  analysis: Json | null;
  /** Small JPEG made by the browser (orientation applied); the AI and thumbnails use it. The original is untouched. */
  preview_path: string | null;
};

export type SlideRow = Owned & {
  content_project_id: string;
  media_asset_id: string | null;
  position: number;
  role: SlideRole;
  heading: string;
  body: string;
  style: Json;
  notes: Json;
  lang: Lang;
};

export type HookRow = Owned & { content_project_id: string; position: number; text: string; type: string; why: string; selected: boolean; lang: Lang };
export type CaptionRow = Owned & { content_project_id: string; position: number; kind: 'short' | 'story' | 'community'; text: string; selected: boolean; lang: Lang };
export type CtaRow = Owned & { content_project_id: string; position: number; type: 'question' | 'share' | 'save' | 'friend' | 'follow'; text: string; selected: boolean; lang: Lang };

/** A reel idea inside a project (Part 3). */
export type ReelRow = Owned & {
  project_id: string;
  topic: string;
  video_notes: string;
  audience: string;
  tones: ReelTone[];
  tone_note: string;
  goal: ReelGoal;
  lang: Lang;
  status: 'draft' | 'ready';
  /** The latest batch jobs whose items were added (each applied once). */
  hooks_job_id: string | null;
  descriptions_job_id: string | null;
};

/** One generated hook or description of a reel. */
export type ReelItemRow = Owned & {
  reel_id: string;
  kind: 'hook' | 'description';
  position: number;
  text: string;
  spoken: string;
  type: string;
  cta: string;
  hashtags: string;
  saved: boolean;
  source: 'ai' | 'edited';
  ai_job_id: string | null;
  lang: Lang;
};

export type AiJobRow = {
  id: string;
  user_id: string;
  project_id: string;
  content_project_id: string | null;
  /** Reel jobs: the reel, and the item when regenerating a single one. */
  reel_id: string | null;
  reel_item_id: string | null;
  kind: AiJobKind;
  status: AiJobStatus;
  input: Json;
  result: Json | null;
  error: string | null;
  attempts: number;
  max_attempts: number;
  lang: Lang;
  worker_id: string | null;
  next_attempt_at: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  updated_at: string;
};

export type AiWorkerRow = { id: string; last_seen_at: string; version: string };

/* Insert: columns with defaults become optional; id/user_id/timestamps are filled by the database. */
type InsertOf<R, Required extends keyof R> = Pick<R, Required> & Partial<Omit<R, Required>>;
type UpdateOf<R> = Partial<Omit<R, 'id' | 'user_id' | 'created_at'>>;
type Table<R, Req extends keyof R> = { Row: R; Insert: InsertOf<R, Req>; Update: UpdateOf<R>; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      projects: Table<ProjectRow, 'name'>;
      strategies: Table<StrategyRow, 'project_id' | 'version'>;
      looks: Table<LookRow, 'project_id' | 'name'>;
      content_projects: Table<ContentProjectRow, 'project_id'>;
      media_assets: Table<MediaAssetRow, 'content_project_id' | 'storage_path' | 'mime_type' | 'byte_size'>;
      slides: Table<SlideRow, 'content_project_id'>;
      hooks: Table<HookRow, 'content_project_id' | 'text'>;
      captions: Table<CaptionRow, 'content_project_id' | 'kind' | 'text'>;
      ctas: Table<CtaRow, 'content_project_id' | 'type' | 'text'>;
      reels: Table<ReelRow, 'project_id' | 'topic'>;
      reel_items: Table<ReelItemRow, 'reel_id' | 'kind' | 'text'>;
      /* Users may insert only these columns (column-level grant); status/result are written by the worker. */
      ai_jobs: { Row: AiJobRow; Insert: Pick<AiJobRow, 'project_id' | 'kind'> & Partial<Pick<AiJobRow, 'content_project_id' | 'reel_id' | 'reel_item_id' | 'lang'>>; Update: never; Relationships: [] };
      ai_workers: { Row: AiWorkerRow; Insert: never; Update: never; Relationships: [] };
    };
    Views: { [_ in never]: never };
    Functions: {
      approve_strategy: { Args: { p_strategy_id: string }; Returns: StrategyRow };
      apply_generate_job: { Args: { p_content_id: string; p_job_id: string }; Returns: ContentProjectRow };
      apply_reel_job: { Args: { p_reel_id: string; p_job_id: string }; Returns: ReelRow };
      claim_ai_job: { Args: { p_worker: string; p_stale_after_seconds?: number }; Returns: AiJobRow[] };
      complete_ai_job: { Args: { p_id: string; p_worker: string; p_result: Json }; Returns: boolean };
      fail_ai_job: { Args: { p_id: string; p_worker: string; p_error: string; p_retry_after_seconds?: number | null }; Returns: string | null };
      worker_heartbeat: { Args: { p_worker: string; p_version?: string }; Returns: undefined };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
