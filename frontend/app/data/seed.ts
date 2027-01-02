export const ALL_GENRES = [
  "Fantasy",
  "Sci-Fi",
  "Adventure",
  "Romance",
  "Comedy",
  "Horror",
  "Mystery",
  "Thriller",
  "Drama",
  "Educational",
  "Historical",
  "Promotional",
  "Informational",
  "Action",
  "RomCom",
] as const;

export type Genre = (typeof ALL_GENRES)[number];

export type StoryFormat = "single" | "episodic";

export type StoryMediaMode = "voice" | "video";

export type ComicReelVisualStyle =
  | "comic_explainer"
  | "storybook_2d"
  | "2d_animation"
  | "3d_animation"
  | "real_person";

export type ComicReelLayout = "split_2panel" | "single";

export interface ComicReelPanel {
  panel_number: number;
  scene_number: number;
  image_prompt: string;
  image_url: string | null;
  caption: string;
  speaker: string;
  stamp_text: string | null;
  stamp_tone?: "red" | "gold" | "green" | null;
  archetype?: string | null;
  speech_bubble?: string | null;
  metric_text?: string | null;
  theme?: "warm" | "cool" | null;
  prop?: "boomerang" | "prism" | "scroll" | "key" | null;
  effect: "stamp_slam" | "dust_puff" | "sparkles" | "shake" | "dizzy" | "pan_zoom";
  camera: "zoom_in" | "zoom_out" | "pan_left" | "pan_right";
  weight: number;
  duration_seconds: number;
  start_sec?: number | null;
  end_sec?: number | null;
}

export interface ComicReelPlan {
  hook_banner: string;
  punchline_banner: string;
  visual_style: ComicReelVisualStyle;
  layout: ComicReelLayout;
  character_style_sheet?: string | null;
  exact_sync?: boolean;
  total_duration_seconds: number;
  panels: ComicReelPanel[];
  provider?: string;
  model?: string;
}

export type VideoReelVisualStyle =
  | "comic_explainer"
  | "2d_cartoon"
  | "2d_anime"
  | "3d_animation"
  | "real_person";

export interface WordTiming {
  word: string;
  start_sec: number;
  duration_sec: number;
}

export interface AudioTimelineBeat {
  beat_index: number;
  episode_number: number;
  scene_number: number;
  anchor: string;
  speaker: string;
  text: string;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  emotion?: string | null;
  word_timings?: WordTiming[];
}

export interface VideoReelShot {
  shot_number: number;
  episode_number: number;
  scene_number: number;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  speaker: string;
  caption: string;
  beat_indices: number[];
  gif_url: string | null;
  clip_url?: string | null;
  keyframe_url?: string | null;
  external_job_id?: string | null;
  output_url?: string | null;
  provider?: string | null;
  retry_count?: number;
  status?: "pending" | "queued" | "running" | "completed" | "failed";
  error?: string | null;
  base_prompt: string;
  pose_edits: string[];
}

export interface VideoReelPlan {
  aspect_ratio: AspectRatio;
  visual_style: VideoReelVisualStyle;
  poses_per_shot: number;
  target_shot_seconds?: number;
  episode_number?: number | null;
  capped_to_free_limit?: boolean;
  exact_sync: boolean;
  total_duration_seconds: number;
  shots: VideoReelShot[];
  timeline: AudioTimelineBeat[];
  video_url?: string | null;
  provider?: string;
  model?: string;
  locked_provider?: string | null;
  locked_model?: string | null;
  pipeline_status?: string;
  status_message?: string | null;
  next_submit_at?: string | null;
  auto_started_kaggle?: boolean;
  can_resume?: boolean;
  thumbnail_approved_url?: string | null;
  variants?: {
    "2d"?: VideoReelPlan;
    "3d"?: VideoReelPlan;
  };
}

export type StoryLanguage = "English" | "Hindi" | "Gujarati";

export type EpisodeDuration =
  | "0-1 min"
  | "1-2 min"
  | "2-3 min"
  | "1-3 min"
  | "3-5 min"
  | "5-10 min"
  | "10-12 min"
  | "Custom";

export type AspectRatio = "16:9" | "9:16" | "1:1";

export type VisualStyle = "3D animation" | "2D animation" | "Real person";

export type CharacterSource = "ai-generated" | "uploaded" | "ai-avatar";

export type CharacterRole =
  | "PROTAGONIST"
  | "ALLY"
  | "ANTAGONIST"
  | "COMPANION"
  | "SUPPORTING"
  | "AVATAR";

export type PublishMode = "single" | "full-series" | "schedule";

export type WeekDay = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";

export interface ScriptDialogueLine {
  id: string;
  speaker: string;
  line: string;
}

export interface ScriptScene {
  id: string;
  number: number;
  title: string;
  slugline: string;
  durationEst: string;
  actionOpening: string;
  dialogue: ScriptDialogueLine[];
  actionClosing: string;
}

export interface EpisodeScript {
  id: string;
  number: number;
  title: string;
  status: "draft" | "approved";
  backendStatus?: string;
  generated?: boolean;
  targetDurationSeconds?: number;
  estimatedDurationSeconds?: number;
  dialogueWords?: number;
  totalWords?: number;
  audioUrl?: string;
  audioDurationSeconds?: number;
  scenes: ScriptScene[];
  followCtaEnabled: boolean;
  followCtaText: string;
  continuityPassed: boolean;
  continuityNote: string;
}

export interface StoryOutline {
  synopsis: string;
  mainPlot: string;
  subPlots: string[];
  characterArcs: { name: string; arc: string }[];
  approved: boolean;
}

export interface StoryCharacter {
  id: string;
  projectId: string;
  initials: string;
  name: string;
  role: CharacterRole;
  description: string;
  source: CharacterSource;
  avatarColor: string;
  imageUrl?: string;
  voiceId?: string;
  canvas2dRig?: Record<string, unknown> | null;
}

export type FrameIconType =
  | "clapper"
  | "moon"
  | "compass"
  | "flame"
  | "voice"
  | "door";

export interface StoryboardFrame {
  id: string;
  number: number;
  title: string;
  shotType: string;
  prompt: string;
  icon: FrameIconType;
  generated: boolean;
  seedHue: number;
}

export interface ProductionSettings {
  aspectRatio: AspectRatio;
  visualStyle: VisualStyle;
  characterMode: "ai-avatar" | "ai-generated" | "uploaded";
  selectedCharacterIds: string[];
  generateDialogueAudio: boolean;
  enableLipSync: boolean;
  preserveSceneContinuity: boolean;
  storyboardStatus: "draft" | "ready";
  videoStatus: "idle" | "rendering" | "ready";
  frames: StoryboardFrame[];
  videoDuration: string;
  videoResolution: string;
}

export type AutopilotStageName =
  | "enhance_prompt"
  | "outline"
  | "scripts"
  | "metadata"
  | "thumbnail"
  | "characters"
  | "audio"
  | "submit_video";

export type AutopilotStageStatus =
  | "pending"
  | "running"
  | "completed"
  | "skipped"
  | "failed";

export interface AutopilotStageState {
  status: AutopilotStageStatus;
  error?: string | null;
  updated_at?: string;
}

export interface AutopilotFieldSource {
  source: "user" | "judge" | "default";
  value: unknown;
  reason?: string | null;
}

export interface AutopilotSocialMetadata {
  title: string;
  description: string;
  tags: string[];
  hook_caption?: string;
  thumbnail_prompt: string;
}

export interface AutopilotPlan {
  enabled: boolean;
  status: "running" | "generating_clips" | "ready_for_review" | "failed";
  raw_transcript: string;
  user_slots: Record<string, unknown>;
  resolved_slots: {
    topic: string;
    title: string;
    genre: string;
    format: StoryFormat;
    episode_count: number;
    duration_preset: string;
    target_duration_seconds: number;
    language: StoryLanguage;
    visual_style: VideoReelVisualStyle;
    aspect_ratio: AspectRatio;
    voice_mode: "multi_voice" | "narrator";
    include_sfx: boolean;
    include_follow_cta: boolean;
    target_platforms: ("youtube" | "instagram" | "facebook")[];
  };
  field_sources: Record<string, AutopilotFieldSource>;
  social_metadata: AutopilotSocialMetadata | null;
  target_platforms: ("youtube" | "instagram" | "facebook")[];
  active_episode: number;
  max_episode_started?: number;
  total_episodes: number;
  completed_episodes: number[];
  auto_publish?: boolean;
  stages: Record<AutopilotStageName, AutopilotStageState>;
  last_error?: string | null;
  updated_at?: string;
}

export interface StoryProject {
  id: string;
  backendId?: string;
  backendStatus?: string;
  title: string;
  tagline: string;
  prompt: string;
  genre: Genre;
  format: StoryFormat;
  mediaMode: StoryMediaMode;
  episodeCount: number;
  duration: EpisodeDuration;
  targetDurationSeconds?: number;
  customDuration?: string;
  language: StoryLanguage;
  stageLabel: string;
  progress: number;
  progressColor: "purple" | "blue" | "violet";
  thumbnailUrl?: string;
  thumbnailApproved?: boolean;
  audioUrl?: string;
  audioDurationSeconds?: number;
  audioVoice?: string;
  audioTimeline?: AudioTimelineBeat[];
  comicReelPlan?: ComicReelPlan;
  videoReelPlan?: VideoReelPlan;
  autopilotPlan?: AutopilotPlan;
  videoUrl?: string;
  createdAt: string;
  updatedAt: string;
  outline: StoryOutline;
  episodes: EpisodeScript[];
  production: ProductionSettings;
}

export interface SocialChannel {
  id: "youtube" | "instagram" | "facebook";
  code: string;
  name: string;
  connected: boolean;
  handle: string;
  color: string;
}

export interface ReleaseSchedule {
  mode: PublishMode;
  day: WeekDay;
  time: string;
  timezone: string;
  savedAt?: string;
  publishedEpisodes: number[];
}

export interface StoryTemplate {
  id: string;
  title: string;
  genre: Genre;
  format: StoryFormat;
  episodes: number;
  duration: EpisodeDuration;
  description: string;
  prompt: string;
}

// Fresh workspace: zero dummy projects or characters.
export const INITIAL_PROJECTS: StoryProject[] = [];

export const INITIAL_CHARACTERS: StoryCharacter[] = [];

export const INITIAL_CHANNELS: SocialChannel[] = [
  {
    id: "youtube",
    code: "YT",
    name: "YouTube",
    connected: false,
    handle: "",
    color: "#c2362c",
  },
  {
    id: "instagram",
    code: "IG",
    name: "Instagram",
    connected: false,
    handle: "",
    color: "#1a1916",
  },
  {
    id: "facebook",
    code: "FB",
    name: "Facebook",
    connected: false,
    handle: "",
    color: "#2c4e86",
  },
];

export const INITIAL_SCHEDULE: ReleaseSchedule = {
  mode: "single",
  day: "Fri",
  time: "18:00",
  timezone: "IST",
  publishedEpisodes: [],
};

// Reusable narrative blueprints (not user data).
export const STORY_TEMPLATES: StoryTemplate[] = [
  {
    id: "tpl-fantasy-map",
    title: "The Shifting Map",
    genre: "Fantasy",
    format: "episodic",
    episodes: 4,
    duration: "3-5 min",
    description:
      "A young explorer uncovers an artifact whose geography rewrites itself each night.",
    prompt:
      "A young cartographer discovers that the stars are moving to reveal a hidden map beneath the ash sea.",
  },
  {
    id: "tpl-scifi-signal",
    title: "First Contact Echo",
    genre: "Sci-Fi",
    format: "episodic",
    episodes: 3,
    duration: "5-10 min",
    description:
      "An isolated relay engineer intercepts a broadcast sent from a future date.",
    prompt:
      "A deep-space relay engineer receives a distress call transmitted in his own voice from seven days ahead.",
  },
  {
    id: "tpl-edu-explainer",
    title: "60-Second Curiosity",
    genre: "Educational",
    format: "single",
    episodes: 1,
    duration: "1-3 min",
    description:
      "No-face AI avatar walkthrough breaking down one surprising everyday science mystery.",
    prompt:
      "Explain why soap bubbles shimmer with rainbow colors even though soap itself is clear, using a sunlit rooftop workshop.",
  },
  {
    id: "tpl-horror-echo",
    title: "Room 404 Voicemail",
    genre: "Horror",
    format: "single",
    episodes: 1,
    duration: "3-5 min",
    description:
      "A crisp single-location suspense short built around one escalating audio clue.",
    prompt:
      "A night-shift receptionist receives a voicemail from an empty hotel room warning them not to lock the lobby door.",
  },
  {
    id: "tpl-mystery-vault",
    title: "The Brass Ledger",
    genre: "Mystery",
    format: "episodic",
    episodes: 4,
    duration: "3-5 min",
    description:
      "An archivist discovers names disappearing from a century-old town registry.",
    prompt:
      "Every morning, one resident's name vanishes from the brass library ledger—and nobody else remembers they existed.",
  },
  {
    id: "tpl-drama-coast",
    title: "Last Ferry North",
    genre: "Drama",
    format: "single",
    episodes: 1,
    duration: "5-10 min",
    description:
      "Two estranged siblings reunite during the final foggy crossing before a lighthouse closes.",
    prompt:
      "Two estranged siblings share the last ferry crossing to their childhood island to pack up their father's lighthouse.",
  },
];
