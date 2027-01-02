import type {
  AspectRatio,
  AudioTimelineBeat,
  AutopilotPlan,
  AutopilotStageName,
  ComicReelLayout,
  ComicReelPlan,
  ComicReelVisualStyle,
  EpisodeDuration,
  VideoReelPlan,
  VideoReelVisualStyle,
  EpisodeScript,
  Genre,
  ScriptScene,
  StoryFormat,
  StoryLanguage,
  StoryMediaMode,
  StoryProject,
  StoryboardFrame,
  VisualStyle,
} from "~/data/seed";

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8001"
).replace(/\/+$/, "");

const API_V1 = `${API_BASE_URL}/api/v1`;

let _accessToken: string | null = null;

export function setApiAccessToken(token: string | null) {
  _accessToken = token;
}

function getAuthHeaders(): Record<string, string> {
  return _accessToken ? { Authorization: `Bearer ${_accessToken}` } : {};
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code = "api_error", details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = path.startsWith("http") ? path : `${API_V1}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
        ...(init?.headers ?? {}),
      },
    });
  } catch (err) {
    throw new ApiError(
      `Cannot reach StoryFlow server. Please check your connection and try again.`,
      0,
      "network_error",
      err,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errObj =
      body && typeof body === "object" && "error" in body
        ? (body as { error?: { code?: string; message?: string; details?: unknown } }).error
        : undefined;
    throw new ApiError(
      errObj?.message || `Request failed with status ${response.status}.`,
      response.status,
      errObj?.code || "http_error",
      errObj?.details,
    );
  }

  return body as T;
}

// ---------------------------------------------------------------------------
// Backend DTO types
// ---------------------------------------------------------------------------

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface BackendStoryIdeaResponse {
  job_id: string;
  title: string;
  idea: string;
  logline: string;
  visual_hook: string;
  genre: string;
  format: StoryFormat;
  language: string;
}

export interface BackendPromptEnhanceResponse {
  job_id: string;
  original_prompt: string;
  enhanced_prompt: string;
  title_suggestion: string;
  improvements: string[];
  story_id: string | null;
}

export interface BackendDialogueLine {
  speaker: string;
  line: string;
  direction?: string | null;
}

export interface BackendScriptScene {
  scene_number: number;
  title: string;
  slugline: string;
  estimated_duration_seconds: number;
  action_opening: string;
  dialogue: BackendDialogueLine[];
  action_closing: string;
}

export interface BackendEpisode {
  id: string;
  story_id: string;
  episode_number: number;
  title: string | null;
  script_text: string | null;
  script_scenes: BackendScriptScene[] | null;
  follow_cta: string | null;
  follow_cta_enabled: boolean;
  continuity_state: Record<string, unknown> | null;
  continuity_valid: boolean | null;
  continuity_notes: string | null;
  target_duration_seconds: number;
  estimated_duration_seconds?: number;
  dialogue_words?: number;
  total_words?: number;
  thumbnail_url?: string | null;
  thumbnail_prompt?: string | null;
  audio_url?: string | null;
  audio_duration_seconds?: number | null;
  video_url?: string | null;
  video_reel_plan?: Record<string, unknown> | null;
  status: string;
  script_approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendEpisodeBrief {
  id: string;
  episode_number: number;
  title: string | null;
  target_duration_seconds: number;
  status: string;
  continuity_valid: boolean | null;
  script_approved_at: string | null;
}

export interface BackendStorySummary {
  id: string;
  title: string;
  seed_keyword: string | null;
  genre: string;
  format: StoryFormat;
  media_mode?: StoryMediaMode;
  episode_count: number;
  duration_preset: string | null;
  target_duration_seconds: number;
  language: string;
  status: string;
  thumbnail_url?: string | null;
  audio_url?: string | null;
  audio_duration_seconds?: number | null;
  audio_voice?: string | null;
  video_url?: string | null;
  created_at: string;
  updated_at: string;
}

export interface BackendStory extends BackendStorySummary {
  user_prompt: string | null;
  enhanced_prompt: string | null;
  thumbnail_prompt?: string | null;
  audio_timeline?: AudioTimelineBeat[] | null;
  comic_reel_plan?: ComicReelPlan | null;
  video_reel_plan?: VideoReelPlan | null;
  autopilot_plan?: AutopilotPlan | null;
  synopsis: string | null;
  main_plots: string[] | null;
  sub_plots: string[] | null;
  character_arcs: { name: string; arc: string }[] | null;
  episode_plans:
    | {
        episode_number: number;
        title: string;
        summary: string;
        cliffhanger_or_ending: string;
      }[]
    | null;
  outline_approved_at: string | null;
  episodes: BackendEpisodeBrief[];
}

export interface BackendOutlineResponse {
  story_id: string;
  job_id: string | null;
  status: string;
  synopsis: string | null;
  main_plots: string[] | null;
  sub_plots: string[] | null;
  character_arcs: { name: string; arc: string }[] | null;
  episode_plans:
    | {
        episode_number: number;
        title: string;
        summary: string;
        cliffhanger_or_ending: string;
      }[]
    | null;
  outline_approved_at: string | null;
}

export interface BackendEpisodeGenerationResponse {
  job_id: string;
  episode: BackendEpisode;
  continuity_issues: string[];
}

export interface BackendContinuityValidateResponse {
  job_id: string;
  episode_id: string;
  episode_number: number;
  valid: boolean;
  notes: string;
  issues: string[];
}

// ---------------------------------------------------------------------------
// API functions
// ---------------------------------------------------------------------------

export function generateStoryIdea(payload: {
  keyword: string;
  genre: Genre;
  format: StoryFormat;
  episode_count?: number;
  language: StoryLanguage;
}) {
  return apiFetch<BackendStoryIdeaResponse>("/stories/ideas/generate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function enhancePrompt(payload: {
  prompt: string;
  genre: Genre;
  format: StoryFormat;
  episode_count?: number;
  target_duration_seconds?: number;
  language: StoryLanguage;
}) {
  return apiFetch<BackendPromptEnhanceResponse>("/stories/prompt/enhance", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function createStory(payload: {
  title?: string;
  seed_keyword?: string;
  user_prompt?: string;
  enhanced_prompt?: string;
  genre: Genre;
  format: StoryFormat;
  media_mode?: StoryMediaMode;
  episode_count: number;
  duration_preset?: string;
  target_duration_seconds?: number;
  language: StoryLanguage;
}) {
  return apiFetch<BackendStory>("/stories", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateStoryApi(
  storyId: string,
  payload: {
    title?: string;
    media_mode?: StoryMediaMode;
  },
) {
  return apiFetch<BackendStory>(`/stories/${encodeURIComponent(storyId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function listStories(page = 1, pageSize = 50) {
  return apiFetch<PaginatedResponse<BackendStorySummary>>(
    `/stories?page=${page}&page_size=${pageSize}`,
  );
}

export function getStory(storyId: string) {
  return apiFetch<BackendStory>(`/stories/${storyId}`);
}

export function deleteStory(storyId: string) {
  return apiFetch<void>(`/stories/${storyId}`, { method: "DELETE" });
}

export function generateOutline(storyId: string, instructions?: string) {
  return apiFetch<BackendOutlineResponse>(`/stories/${storyId}/outline/generate`, {
    method: "POST",
    body: JSON.stringify(instructions ? { instructions } : {}),
  });
}

export function updateOutlineApi(
  storyId: string,
  payload: {
    synopsis?: string;
    main_plots?: string[];
    sub_plots?: string[];
    character_arcs?: { name: string; arc: string }[];
  },
) {
  return apiFetch<BackendOutlineResponse>(`/stories/${storyId}/outline`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function approveOutlineApi(storyId: string, approved = true) {
  return apiFetch<BackendOutlineResponse>(`/stories/${storyId}/outline/approve`, {
    method: "POST",
    body: JSON.stringify({ approved }),
  });
}

export function listEpisodesApi(storyId: string) {
  return apiFetch<BackendEpisode[]>(`/stories/${storyId}/episodes`);
}

export function generateEpisodeDraftApi(
  storyId: string,
  episodeNumber: number,
  options?: { instructions?: string; include_follow_cta_suggestion?: boolean },
) {
  return apiFetch<BackendEpisodeGenerationResponse>(
    `/stories/${storyId}/episodes/${episodeNumber}/generate`,
    {
      method: "POST",
      body: JSON.stringify({
        instructions: options?.instructions,
        include_follow_cta_suggestion: options?.include_follow_cta_suggestion ?? false,
      }),
    },
  );
}

export interface EpisodeStreamStartedEvent {
  job_id: string;
  story_id: string;
  episode_id: string;
  episode_number: number;
  target_duration_seconds: number;
  planned_scene_count: number;
  target_dialogue_words: number;
}

export interface EpisodeStreamStatusEvent {
  phase: string;
  message: string;
  scene_number?: number;
  total_scenes?: number;
}

export interface EpisodeStreamBeat {
  scene_number: number;
  title: string;
  slugline: string;
  target_duration_seconds: number;
  beat_summary: string;
}

export interface EpisodeStreamPlanEvent {
  episode_title: string;
  total_scenes: number;
  target_duration_seconds: number;
  beats: EpisodeStreamBeat[];
}

export interface EpisodeStreamSceneEvent {
  scene: BackendScriptScene;
  scene_number: number;
  total_scenes: number;
  scene_duration_seconds: number;
  scene_dialogue_words: number;
  scene_total_words: number;
  accumulated_duration_seconds: number;
  target_duration_seconds: number;
  accumulated_words: number;
  accumulated_dialogue_words: number;
}

export interface EpisodeStreamCompleteEvent {
  job_id: string;
  episode: BackendEpisode;
  total_scenes: number;
  actual_duration_seconds: number;
  target_duration_seconds: number;
  total_words: number;
  dialogue_words: number;
  continuity_issues: string[];
}

export interface EpisodeStreamErrorEvent {
  code: string;
  message: string;
}

export interface EpisodeStreamHandlers {
  onStarted?: (event: EpisodeStreamStartedEvent) => void;
  onStatus?: (event: EpisodeStreamStatusEvent) => void;
  onPlan?: (event: EpisodeStreamPlanEvent) => void;
  onScene?: (event: EpisodeStreamSceneEvent) => void;
  onComplete?: (event: EpisodeStreamCompleteEvent) => void;
  onError?: (event: EpisodeStreamErrorEvent) => void;
}

export async function streamEpisodeDraftApi(
  storyId: string,
  episodeNumber: number,
  options: { instructions?: string; include_follow_cta_suggestion?: boolean },
  handlers: EpisodeStreamHandlers,
  signal?: AbortSignal,
): Promise<void> {
  const url = `${API_V1}/stories/${storyId}/episodes/${episodeNumber}/generate/stream`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        instructions: options.instructions,
        include_follow_cta_suggestion: options.include_follow_cta_suggestion ?? false,
      }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new ApiError(
      `Cannot reach StoryFlow server. Please check your connection and try again.`,
      0,
      "network_error",
      err,
    );
  }

  if (!response.ok) {
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const errObj =
      body && typeof body === "object" && "error" in body
        ? (body as { error?: { code?: string; message?: string; details?: unknown } }).error
        : undefined;
    throw new ApiError(
      errObj?.message || `Streaming request failed with status ${response.status}.`,
      response.status,
      errObj?.code || "http_error",
      errObj?.details,
    );
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new ApiError("Browser did not receive a readable SSE stream.", 0, "stream_error");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchBlock = (block: string) => {
    const lines = block.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    switch (eventName) {
      case "started":
        handlers.onStarted?.(parsed as EpisodeStreamStartedEvent);
        break;
      case "status":
        handlers.onStatus?.(parsed as EpisodeStreamStatusEvent);
        break;
      case "plan":
        handlers.onPlan?.(parsed as EpisodeStreamPlanEvent);
        break;
      case "scene":
        handlers.onScene?.(parsed as EpisodeStreamSceneEvent);
        break;
      case "complete":
        handlers.onComplete?.(parsed as EpisodeStreamCompleteEvent);
        break;
      case "error": {
        const errEvt = parsed as EpisodeStreamErrorEvent;
        handlers.onError?.(errEvt);
        throw new ApiError(errEvt.message || "Episode generation failed.", 502, errEvt.code);
      }
      default:
        break;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    let separatorIndex = buffer.indexOf("\n\n");
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      if (block.trim()) {
        dispatchBlock(block);
      }
      separatorIndex = buffer.indexOf("\n\n");
    }
  }

  if (buffer.trim()) {
    dispatchBlock(buffer);
  }
}

export function formatMmSs(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function mapBackendSceneToFrontend(
  episodeId: string,
  sc: BackendScriptScene,
  fallbackIndex: number,
): ScriptScene {
  const num = sc.scene_number || fallbackIndex + 1;
  return {
    id: `${episodeId}-sc-${num}`,
    number: num,
    title: sc.title || `Scene ${String(num).padStart(2, "0")}`,
    slugline: sc.slugline,
    durationEst: formatDurationSeconds(sc.estimated_duration_seconds || 60),
    actionOpening: sc.action_opening,
    dialogue: (sc.dialogue ?? []).map((dl, dIdx) => ({
      id: `${episodeId}-sc-${num}-dl-${dIdx + 1}`,
      speaker: dl.speaker,
      line: dl.line,
    })),
    actionClosing: sc.action_closing,
  };
}

export function generateAllEpisodesApi(
  storyId: string,
  options?: {
    instructions?: string;
    include_follow_cta_suggestion?: boolean;
    overwrite?: boolean;
  },
) {
  return apiFetch<BackendEpisodeGenerationResponse[]>(
    `/stories/${storyId}/episodes/generate`,
    {
      method: "POST",
      body: JSON.stringify({
        instructions: options?.instructions,
        include_follow_cta_suggestion: options?.include_follow_cta_suggestion ?? false,
        overwrite: options?.overwrite ?? false,
      }),
    },
  );
}

export function updateEpisodeApi(
  storyId: string,
  episodeNumber: number,
  payload: {
    title?: string;
    script_scenes?: BackendScriptScene[];
    follow_cta?: string | null;
  },
) {
  return apiFetch<BackendEpisode>(
    `/stories/${storyId}/episodes/${episodeNumber}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function validateEpisodeContinuityApi(storyId: string, episodeNumber: number) {
  return apiFetch<BackendContinuityValidateResponse>(
    `/stories/${storyId}/episodes/${episodeNumber}/continuity/validate`,
    { method: "POST" },
  );
}

export function approveEpisodeApi(
  storyId: string,
  episodeNumber: number,
  approved = true,
) {
  return apiFetch<BackendEpisode>(
    `/stories/${storyId}/episodes/${episodeNumber}/approve`,
    {
      method: "POST",
      body: JSON.stringify({ approved }),
    },
  );
}

// ---------------------------------------------------------------------------
// Conversion helpers between backend DTOs and frontend UI types
// ---------------------------------------------------------------------------

const BACKEND_GENRE_TO_UI: Record<string, Genre> = {
  fantasy: "Fantasy",
  scifi: "Sci-Fi",
  informational: "Informational",
  educational: "Educational",
  promotional: "Promotional",
  action: "Action",
  adventure: "Adventure",
  romance: "Romance",
  comedy: "Comedy",
  romcom: "RomCom",
  horror: "Horror",
  mystery: "Mystery",
  thriller: "Thriller",
  drama: "Drama",
  historical: "Historical",
};

export function parseCustomDurationSeconds(
  duration: EpisodeDuration,
  customDuration?: string,
): number | undefined {
  if (duration !== "Custom") return undefined;
  const raw = (customDuration || "").trim().toLowerCase();
  const numMatch = raw.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 180;
  const value = Number.parseFloat(numMatch[1]);
  if (!Number.isFinite(value) || value <= 0) return 180;
  if (raw.includes("sec")) return Math.max(10, Math.round(value));
  return Math.max(10, Math.round(value * 60));
}

export function formatDurationPreset(preset: string | null): EpisodeDuration {
  if (!preset) return "1-2 min";
  const key = preset.toLowerCase();
  if (key.startsWith("0-1")) return "0-1 min";
  if (key.startsWith("1-2")) return "1-2 min";
  if (key.startsWith("2-3")) return "2-3 min";
  if (key.startsWith("1-3")) return "1-2 min";
  if (key.startsWith("3-5")) return "2-3 min";
  if (key.startsWith("5-10")) return "2-3 min";
  if (key.startsWith("10-12")) return "2-3 min";
  return "2-3 min";
}

function formatDurationSeconds(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")} EST.`;
}

function mapStoryStage(status: string): {
  stageLabel: string;
  progress: number;
  progressColor: "purple" | "blue" | "violet";
} {
  switch (status) {
    case "draft":
      return { stageLabel: "DRAFT", progress: 15, progressColor: "purple" };
    case "outline_pending_approval":
      return { stageLabel: "OUTLINE REVIEW", progress: 30, progressColor: "purple" };
    case "outline_approved":
      return { stageLabel: "OUTLINE APPROVED", progress: 45, progressColor: "violet" };
    case "script_pending_approval":
      return { stageLabel: "SCRIPT IN REVIEW", progress: 60, progressColor: "purple" };
    case "script_approved":
      return { stageLabel: "SCRIPT APPROVED", progress: 78, progressColor: "blue" };
    case "in_production":
      return { stageLabel: "IN PRODUCTION", progress: 88, progressColor: "blue" };
    case "completed":
      return { stageLabel: "COMPLETED", progress: 100, progressColor: "blue" };
    default:
      return { stageLabel: status.toUpperCase(), progress: 25, progressColor: "purple" };
  }
}

export function mapBackendEpisodeToFrontend(ep: BackendEpisode): EpisodeScript {
  const scenes: ScriptScene[] = (ep.script_scenes ?? []).map((sc, sIdx) =>
    mapBackendSceneToFrontend(ep.id, sc, sIdx),
  );
  const computedEst =
    ep.estimated_duration_seconds ??
    (ep.script_scenes ?? []).reduce((sum, sc) => sum + (sc.estimated_duration_seconds || 0), 0);

  return {
    id: ep.id,
    number: ep.episode_number,
    title: ep.title || `Episode ${String(ep.episode_number).padStart(2, "0")}`,
    status: ep.status === "script_approved" ? "approved" : "draft",
    backendStatus: ep.status,
    generated: scenes.length > 0,
    targetDurationSeconds: ep.target_duration_seconds,
    estimatedDurationSeconds: computedEst,
    dialogueWords: ep.dialogue_words ?? 0,
    totalWords: ep.total_words ?? 0,
    audioUrl: ep.audio_url ?? undefined,
    audioDurationSeconds: ep.audio_duration_seconds ?? undefined,
    scenes,
    followCtaEnabled: Boolean(ep.follow_cta && ep.follow_cta.trim()),
    followCtaText: ep.follow_cta ?? "",
    continuityPassed: ep.continuity_valid ?? true,
    continuityNote:
      ep.continuity_notes ??
      (scenes.length === 0
        ? "Generate this episode draft to populate scenes and continuity."
        : ep.episode_number === 1
          ? "Opening episode baseline."
          : "Run continuity check after editing."),
  };
}

export function mapFrontendScenesToBackend(scenes: ScriptScene[]): BackendScriptScene[] {
  return scenes.map((sc, idx) => {
    const match = sc.durationEst.match(/(\d+):(\d+)/);
    const estSeconds = match
      ? Number.parseInt(match[1], 10) * 60 + Number.parseInt(match[2], 10)
      : 60;
    return {
      scene_number: sc.number || idx + 1,
      title: sc.title || `Scene ${String(idx + 1).padStart(2, "0")}`,
      slugline: sc.slugline || "INT. SCENE — DAY",
      estimated_duration_seconds: Math.max(5, Math.min(1800, estSeconds || 60)),
      action_opening: sc.actionOpening || "Action beat.",
      dialogue: sc.dialogue.map((d) => ({
        speaker: d.speaker || "SPEAKER",
        line: d.line || "...",
      })),
      action_closing: sc.actionClosing || "Closing beat.",
    };
  });
}

function buildDefaultFrames(storyId: string, genre: Genre, prompt: string): StoryboardFrame[] {
  return [
    {
      id: `${storyId}-fr-1`,
      number: 1,
      title: "01 · OPENING WORLD",
      shotType: "Wide establishing shot",
      prompt: `Atmospheric ${genre.toLowerCase()} establishing frame inspired by: ${prompt}`,
      icon: "clapper",
      generated: false,
      seedHue: 258,
    },
    {
      id: `${storyId}-fr-2`,
      number: 2,
      title: "02 · INCITING SIGN",
      shotType: "Overhead reveal",
      prompt: "Slow overhead shot revealing the central clue.",
      icon: "moon",
      generated: false,
      seedHue: 235,
    },
    {
      id: `${storyId}-fr-3`,
      number: 3,
      title: "03 · DISCOVERY",
      shotType: "Medium character shot",
      prompt: "Protagonist reacts to the turning point under dramatic rim lighting.",
      icon: "compass",
      generated: false,
      seedHue: 272,
    },
    {
      id: `${storyId}-fr-4`,
      number: 4,
      title: "04 · RISING TENSION",
      shotType: "Close-up detail",
      prompt: "Close-up highlighting the emotional anchor of the scene.",
      icon: "flame",
      generated: false,
      seedHue: 28,
    },
    {
      id: `${storyId}-fr-5`,
      number: 5,
      title: "05 · THE CHOICE",
      shotType: "Two-shot dialogue",
      prompt: "Balanced two-shot dialogue frame with crisp depth separation.",
      icon: "voice",
      generated: false,
      seedHue: 215,
    },
    {
      id: `${storyId}-fr-6`,
      number: 6,
      title: "06 · CLIFFHANGER",
      shotType: "Dynamic action frame",
      prompt: "Energetic closing frame propelling viewers into the next episode.",
      icon: "door",
      generated: false,
      seedHue: 290,
    },
  ];
}

export function mapBackendStoryToProject(
  story: BackendStory,
  episodes: BackendEpisode[],
): StoryProject {
  const genre = BACKEND_GENRE_TO_UI[story.genre.toLowerCase()] ?? "Fantasy";
  const prompt = story.enhanced_prompt || story.user_prompt || story.seed_keyword || "";
  const stage = mapStoryStage(story.status);
  const language = (
    ["English", "Hindi", "Gujarati"].includes(story.language) ? story.language : "English"
  ) as StoryLanguage;
  const duration = formatDurationPreset(story.duration_preset);

  const mappedEpisodes: EpisodeScript[] =
    episodes.length > 0
      ? episodes.map(mapBackendEpisodeToFrontend)
      : Array.from({ length: story.episode_count }, (_, idx) => ({
          id: `${story.id}-placeholder-ep-${idx + 1}`,
          number: idx + 1,
          title:
            story.episode_plans?.find((p) => p.episode_number === idx + 1)?.title ||
            `Episode ${String(idx + 1).padStart(2, "0")}`,
          status: "draft" as const,
          backendStatus: "draft",
          generated: false,
          scenes: [],
          followCtaEnabled: false,
          followCtaText: "",
          continuityPassed: true,
          continuityNote: "Generate this episode draft to populate scenes and continuity.",
        }));

  return {
    id: story.id,
    backendId: story.id,
    backendStatus: story.status,
    targetDurationSeconds: story.target_duration_seconds,
    title: story.title,
    tagline: prompt.length > 68 ? `${prompt.slice(0, 65)}...` : prompt,
    prompt,
    genre,
    format: story.format,
    mediaMode: story.media_mode === "video" ? "video" : "voice",
    episodeCount: story.episode_count,
    duration,
    customDuration:
      duration === "Custom" ? `${Math.round(story.target_duration_seconds / 60)} min` : undefined,
    language,
    stageLabel: stage.stageLabel,
    progress: stage.progress,
    progressColor: stage.progressColor,
    thumbnailUrl: story.thumbnail_url ?? undefined,
    thumbnailApproved: Boolean(
      story.thumbnail_url &&
        story.video_reel_plan?.thumbnail_approved_url &&
        story.video_reel_plan.thumbnail_approved_url === story.thumbnail_url,
    ),
    audioUrl: story.audio_url ?? undefined,
    audioDurationSeconds: story.audio_duration_seconds ?? undefined,
    audioVoice: story.audio_voice ?? undefined,
    audioTimeline: story.audio_timeline ?? undefined,
    comicReelPlan: story.comic_reel_plan ?? undefined,
    videoReelPlan: story.video_reel_plan ?? undefined,
    autopilotPlan: story.autopilot_plan ?? undefined,
    videoUrl: story.video_url ?? undefined,
    createdAt: story.created_at.slice(0, 10),
    updatedAt: story.updated_at.slice(0, 10),
    outline: {
      synopsis: story.synopsis ?? "",
      mainPlot: (story.main_plots ?? []).join("\n\n"),
      subPlots: story.sub_plots ?? [],
      characterArcs: story.character_arcs ?? [],
      approved: Boolean(story.outline_approved_at),
    },
    episodes: mappedEpisodes,
    production: {
      aspectRatio: "16:9" as AspectRatio,
      visualStyle: "3D animation" as VisualStyle,
      characterMode: "ai-generated",
      selectedCharacterIds: [],
      generateDialogueAudio: true,
      enableLipSync: true,
      preserveSceneContinuity: true,
      storyboardStatus: "draft",
      videoStatus: "idle",
      frames: buildDefaultFrames(story.id, genre, prompt),
      videoDuration: duration === "1-3 min" ? "02:00" : "04:00",
      videoResolution: "1080p",
    },
  };
}

// ---------------------------------------------------------------------------
// Character Vault API (per signed-in email)
// ---------------------------------------------------------------------------

export interface BackendCharacter {
  id: string;
  story_id: string | null;
  owner_email: string | null;
  name: string;
  source: "user_upload" | "ai_generated" | "ai_avatar";
  description: string | null;
  image_url: string | null;
  voice_id: string | null;
  avatar_provider_ref: string | null;
  attributes: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export async function listCharactersApi(
  storyId?: string,
): Promise<BackendCharacter[]> {
  const query = storyId ? `?story_id=${encodeURIComponent(storyId)}` : "";
  return apiFetch<BackendCharacter[]>(`/characters${query}`);
}

export async function createCharacterApi(payload: {
  name: string;
  story_id?: string | null;
  source: "user_upload" | "ai_generated" | "ai_avatar";
  description?: string | null;
  image_url?: string | null;
  voice_id?: string | null;
  attributes?: Record<string, unknown> | null;
}): Promise<BackendCharacter> {
  return apiFetch<BackendCharacter>("/characters", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateCharacterApi(
  id: string,
  payload: {
    name?: string;
    story_id?: string | null;
    source?: "user_upload" | "ai_generated" | "ai_avatar";
    description?: string | null;
    image_url?: string | null;
    voice_id?: string | null;
    attributes?: Record<string, unknown> | null;
  },
): Promise<BackendCharacter> {
  return apiFetch<BackendCharacter>(`/characters/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export async function deleteCharacterApi(id: string): Promise<void> {
  return apiFetch<void>(`/characters/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// Media generation API (Cloudflare Workers AI images + Deepgram Aura-2 audio)
// ---------------------------------------------------------------------------

export interface BackendVoiceOption {
  id: string;
  label: string;
  gender: string;
  style: string;
  provider: string;
  language: string;
}

export interface BackendMediaConfig {
  image_provider: string;
  image_model: string;
  image_configured: boolean;
  audio_provider: string;
  audio_default_voice: string;
  audio_configured: boolean;
  storage_provider: string;
  storage_configured: boolean;
  video_provider: string | null;
  video_enabled: boolean;
}

export interface BackendThumbnailGenerateResponse {
  job_id: string;
  story_id: string;
  thumbnail_url: string;
  prompt: string;
  provider: string;
  model: string;
}

export interface BackendCharacterImageGenerateResponse {
  job_id: string;
  character: BackendCharacter;
  prompt: string;
  provider: string;
  model: string;
}

export interface BackendStoryCharactersImagesGenerateResponse {
  story_id: string;
  generated_count: number;
  skipped_count: number;
  characters: BackendCharacter[];
  failures: { character_id: string; name: string; error: string }[];
  provider: string;
  model: string;
}

export interface BackendStoryAudioGenerateResponse {
  job_id: string;
  story_id: string;
  audio_url: string;
  duration_seconds: number;
  voice: string;
  mode: "multi_voice" | "narrator";
  character_count: number;
  chunk_count: number;
  provider: string;
  model: string;
  sfx_provider?: string | null;
  sfx_count?: number;
  ambience_beds?: string[];
}

export interface BackendEpisodeAudioGenerateResponse {
  job_id: string;
  story_id: string;
  episode_id: string;
  episode_number: number;
  audio_url: string;
  duration_seconds: number;
  voice: string;
  mode: "multi_voice" | "narrator";
  character_count: number;
  chunk_count: number;
  provider: string;
  model: string;
  sfx_provider?: string | null;
  sfx_count?: number;
  ambience_beds?: string[];
}

export interface BackendSFXCueItem {
  sfx_type: string;
  prompt: string;
  anchor: string;
  duration_seconds: number;
}

export interface BackendSceneSoundCue {
  scene_number: number;
  ambience: string;
  cues: BackendSFXCueItem[];
}

export interface BackendEpisodeSoundCue {
  episode_number: number;
  scenes: BackendSceneSoundCue[];
}

export function getMediaConfigApi() {
  return apiFetch<BackendMediaConfig>("/media/config");
}

export function listVoicesApi() {
  return apiFetch<BackendVoiceOption[]>("/media/voices");
}

export function generateStoryThumbnailApi(
  storyId: string,
  payload?: { prompt?: string; style?: string; steps?: number; episode_number?: number },
) {
  return apiFetch<BackendThumbnailGenerateResponse>(
    `/stories/${encodeURIComponent(storyId)}/thumbnail/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function activateEpisodeApi(storyId: string, episodeNumber: number) {
  return apiFetch<BackendEpisode>(
    `/stories/${encodeURIComponent(storyId)}/episodes/${encodeURIComponent(String(episodeNumber))}/activate`,
    { method: "POST" },
  );
}

export function approveStoryThumbnailApi(storyId: string) {
  return apiFetch<{ story_id: string; thumbnail_url: string; approved: boolean }>(
    `/stories/${encodeURIComponent(storyId)}/thumbnail/approve`,
    {
      method: "POST",
    },
  );
}

export async function downloadStoryVideoApi(
  storyId: string,
  filename: string,
  shotNumber?: number,
): Promise<void> {
  const query = shotNumber !== undefined ? `?shot_number=${shotNumber}` : "";
  const response = await fetch(
    `${API_V1}/stories/${encodeURIComponent(storyId)}/video/download${query}`,
    {
      method: "GET",
      headers: {
        ...getAuthHeaders(),
      },
    },
  );
  if (!response.ok) {
    let msg = `Download failed (${response.status}).`;
    try {
      const body = await response.json();
      msg = body?.error?.message || body?.detail || msg;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(msg, response.status, "video_download_failed");
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export function generateCharacterImageApi(
  characterId: string,
  payload?: { prompt?: string; style?: string; steps?: number },
) {
  return apiFetch<BackendCharacterImageGenerateResponse>(
    `/characters/${encodeURIComponent(characterId)}/image/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function generateAllStoryCharacterImagesApi(
  storyId: string,
  payload?: {
    style?: string;
    sync_from_outline?: boolean;
    overwrite?: boolean;
    steps?: number;
  },
) {
  return apiFetch<BackendStoryCharactersImagesGenerateResponse>(
    `/stories/${encodeURIComponent(storyId)}/characters/images/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function previewStorySoundCuesApi(storyId: string) {
  return apiFetch<BackendEpisodeSoundCue[]>(
    `/stories/${encodeURIComponent(storyId)}/sound-cues`,
  );
}

export function generateStoryAudioApi(
  storyId: string,
  payload?: {
    voice?: string;
    mode?: "multi_voice" | "narrator";
    include_sfx?: boolean;
    dialogue_only?: boolean;
  },
) {
  return apiFetch<BackendStoryAudioGenerateResponse>(
    `/stories/${encodeURIComponent(storyId)}/audio/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function generateEpisodeAudioApi(
  storyId: string,
  episodeNumber: number,
  payload?: {
    voice?: string;
    mode?: "multi_voice" | "narrator";
    include_sfx?: boolean;
    dialogue_only?: boolean;
  },
) {
  return apiFetch<BackendEpisodeAudioGenerateResponse>(
    `/stories/${encodeURIComponent(storyId)}/episodes/${episodeNumber}/audio/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

// ---------------------------------------------------------------------------
// Free Plan ($0) Comic Reel API + optional ffmpeg WebM -> MP4 converter
// ---------------------------------------------------------------------------

export interface BackendComicReelPlanResponse extends ComicReelPlan {
  story_id: string;
  failures: string[];
}

export function generateComicReelApi(
  storyId: string,
  payload?: {
    panel_count?: number;
    visual_style?: ComicReelVisualStyle;
    layout?: ComicReelLayout;
    hook_banner?: string;
    steps?: number;
  },
) {
  return apiFetch<BackendComicReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/comic-reel/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function regenerateComicReelPanelApi(
  storyId: string,
  panelNumber: number,
  payload?: { prompt?: string; steps?: number },
) {
  return apiFetch<BackendComicReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/comic-reel/panels/${panelNumber}/regenerate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export async function convertWebmToMp4Api(webmBlob: Blob): Promise<Blob> {
  const response = await fetch(`${API_V1}/media/convert-mp4`, {
    method: "POST",
    headers: {
      "Content-Type": "video/webm",
      ...getAuthHeaders(),
    },
    body: webmBlob,
  });
  if (!response.ok) {
    let msg = `MP4 conversion failed (${response.status}).`;
    try {
      const body = await response.json();
      msg = body?.error?.message || msg;
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(msg, response.status, "mp4_convert_failed");
  }
  return await response.blob();
}

// ---------------------------------------------------------------------------
// LLM-Directed Cinematic 2D Canvas Film API
// ---------------------------------------------------------------------------

export function generateDirector2dReelApi(
  storyId: string,
  payload?: {
    aspect_ratio?: AspectRatio;
    episode_number?: number | null;
    target_shot_seconds?: number;
    max_shots?: number;
    generate_artwork?: boolean;
  },
) {
  return apiFetch<{
    story_id: string;
    title: string;
    genre: string;
    aspect_ratio: AspectRatio;
    episode_number?: number | null;
    exact_sync: boolean;
    directed_by_llm: boolean;
    total_duration_seconds: number;
    character_style_sheet?: string;
    image_model?: string | null;
    visual_failures?: string[];
    cast: Array<Record<string, unknown>>;
    shots: Array<Record<string, unknown>>;
  }>(`/stories/${encodeURIComponent(storyId)}/director-2d/generate`, {
    method: "POST",
    body: JSON.stringify(payload ?? {}),
  });
}

export function redirectDirector2dShotApi(
  storyId: string,
  shotNumber: number,
  payload: {
    prompt: string;
    dialogue?: string;
    current_shot?: Record<string, unknown>;
    generate_artwork?: boolean;
  },
) {
  return apiFetch<Record<string, unknown>>(
    `/stories/${encodeURIComponent(storyId)}/director-2d/shots/${shotNumber}/direct`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

// ---------------------------------------------------------------------------
// Synced Animated GIF Video Reel + Server ffmpeg MP4 Render API
// ---------------------------------------------------------------------------

export interface BackendVideoReelPlanResponse extends VideoReelPlan {
  story_id: string;
  failures: string[];
}

export interface BackendVideoRenderResponse {
  job_id: string;
  story_id: string;
  video_url: string;
  duration_seconds: number;
  aspect_ratio: AspectRatio;
  shot_count: number;
  status?: "completed" | "queued_remote_stitch";
  message?: string | null;
}

export function generateVideoReelApi(
  storyId: string,
  payload?: {
    aspect_ratio?: AspectRatio;
    visual_style?: VideoReelVisualStyle;
    target_shot_seconds?: number;
    max_shots?: number;
    poses_per_shot?: number;
    episode_number?: number | null;
  },
) {
  return apiFetch<BackendVideoReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/video-reel/generate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function regenerateVideoReelShotApi(
  storyId: string,
  shotNumber: number,
  payload?: { base_prompt?: string; poses_per_shot?: number },
) {
  return apiFetch<BackendVideoReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/video-reel/shots/${shotNumber}/regenerate`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function renderStoryVideoMp4Api(
  storyId: string,
  payload?: {
    aspect_ratio?: AspectRatio;
    include_subtitles?: boolean;
    style_bucket?: "2d" | "3d";
  },
) {
  return apiFetch<BackendVideoRenderResponse>(
    `/stories/${encodeURIComponent(storyId)}/video/render`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

// ---------------------------------------------------------------------------
// Free Plan Multi-Step Video API (Agnes <=10m -> ZSky AI -> Kaggle/Colab Wan2.1-1.3B)
// ---------------------------------------------------------------------------

export interface BackendGPUWorkerStatus {
  configured: boolean;
  online: boolean;
  provider: string;
  model: string;
  gpu_name: string | null;
  queue_size: number;
  error: string | null;
  agnes_configured?: boolean;
  zsky_configured?: boolean;
  zsky_mode?: string | null;
  kaggle_configured?: boolean;
  kaggle_headless_online?: boolean;
  kaggle_kernel_status?: string | null;
  kaggle_failure_message?: string | null;
  worker_mode?: string;
  last_heartbeat_at?: string | null;
  worker_2d_online?: boolean;
  worker_2d_model?: string | null;
  worker_2d_gpu_name?: string | null;
  worker_3d_online?: boolean;
  worker_3d_model?: string | null;
  worker_3d_gpu_name?: string | null;
}

export function getGpuWorkerStatusApi() {
  return apiFetch<BackendGPUWorkerStatus>("/media/gpu-worker/status");
}

export function submitAiVideoShotsApi(
  storyId: string,
  payload?: {
    aspect_ratio?: AspectRatio;
    visual_style?: VideoReelVisualStyle;
    target_shot_seconds?: number;
    max_shots?: number;
    episode_number?: number | null;
    use_keyframe_i2v?: boolean;
    preferred_provider?: "auto" | "agnes" | "zsky" | "selfhost_gpu" | "flux_motion";
  },
) {
  return apiFetch<BackendVideoReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/ai-video/submit`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function pollAiVideoShotsApi(storyId: string) {
  return apiFetch<BackendVideoReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/ai-video/poll`,
    { method: "POST" },
  );
}

export function resumeAiVideoShotsApi(
  storyId: string,
  styleBucket?: "2d" | "3d",
) {
  const qs = styleBucket ? `?style_bucket=${encodeURIComponent(styleBucket)}` : "";
  return apiFetch<BackendVideoReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/ai-video/resume${qs}`,
    { method: "POST" },
  );
}

export function regenerateAiVideoShotApi(
  storyId: string,
  shotNumber: number,
  styleBucket?: "2d" | "3d",
) {
  const qs = styleBucket ? `?style_bucket=${encodeURIComponent(styleBucket)}` : "";
  return apiFetch<BackendVideoReelPlanResponse>(
    `/stories/${encodeURIComponent(storyId)}/ai-video/shots/${shotNumber}/regenerate${qs}`,
    { method: "POST" },
  );
}

export type DirectSocialPlatform = "youtube" | "instagram" | "facebook";

export interface ChannelStatusItem {
  platform: DirectSocialPlatform;
  configured: boolean;
  missing_env: string[];
  note: string;
}

export interface DirectPublishResult {
  platform: DirectSocialPlatform;
  status: "published" | "failed" | "not_configured";
  external_post_id?: string | null;
  external_post_url?: string | null;
  message: string;
}

export function getDistributionChannelsStatusApi() {
  return apiFetch<{ channels: ChannelStatusItem[] }>("/distribution/channels/status");
}

export function publishVideoDirectApi(payload: {
  story_id: string;
  video_url: string;
  title: string;
  description: string;
  tags: string[];
  platforms: DirectSocialPlatform[];
  privacy_status?: "public" | "unlisted" | "private";
  share_to_feed?: boolean;
}) {
  return apiFetch<{ story_id: string; results: DirectPublishResult[] }>(
    "/distribution/publish",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

// ---------------------------------------------------------------------------
// Voice-to-Board Autopilot API (Sarvam STT + 2-pass JSON/Judge + Step Runner)
// ---------------------------------------------------------------------------

export interface BackendAutopilotTranscribeResponse {
  transcript: string;
  language_code?: string | null;
  provider: string;
  model: string;
}

export interface BackendAutopilotStartResponse {
  story_id: string;
  autopilot_plan: AutopilotPlan;
}

export interface BackendAutopilotStepResponse {
  story_id: string;
  executed_stage: AutopilotStageName | null;
  stage_status: string | null;
  autopilot_plan: AutopilotPlan;
  next_stages: AutopilotStageName[];
  message: string;
  error?: string | null;
}

export interface BackendAutopilotStatusResponse {
  story_id: string;
  autopilot_plan: AutopilotPlan | null;
  next_stages: AutopilotStageName[];
}

export interface BackendAutopilotNextEpisodeResponse {
  story_id: string;
  active_episode: number;
  total_episodes: number;
  autopilot_plan: AutopilotPlan;
  next_stages: AutopilotStageName[];
}

export async function transcribeAutopilotAudioApi(
  audioBlob: Blob,
  languageCode: "unknown" | "hi-IN" | "en-IN" | "gu-IN" = "unknown",
): Promise<BackendAutopilotTranscribeResponse> {
  const formData = new FormData();
  const ext = audioBlob.type.includes("mp4")
    ? "mp4"
    : audioBlob.type.includes("ogg")
      ? "ogg"
      : audioBlob.type.includes("wav")
        ? "wav"
        : "webm";
  formData.append("file", audioBlob, `voice-prompt.${ext}`);
  formData.append("language_code", languageCode);

  const response = await fetch(`${API_V1}/autopilot/transcribe`, {
    method: "POST",
    headers: {
      ...getAuthHeaders(),
    },
    body: formData,
  });

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const errObj =
      body && typeof body === "object" && "error" in body
        ? (body as { error?: { code?: string; message?: string } }).error
        : undefined;
    throw new ApiError(
      errObj?.message || `Speech transcription failed (${response.status}).`,
      response.status,
      errObj?.code || "transcribe_failed",
    );
  }
  return body as BackendAutopilotTranscribeResponse;
}

export interface AutopilotOverridesPayload {
  topic?: string | null;
  title?: string | null;
  visual_style?: VideoReelVisualStyle | null;
  language?: StoryLanguage | null;
}

export function startAutopilotApi(payload: {
  transcript: string;
  overrides?: AutopilotOverridesPayload;
  auto_schedule?: boolean;
}) {
  return apiFetch<BackendAutopilotStartResponse>("/autopilot/start", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getAutopilotStatusApi(storyId: string) {
  return apiFetch<BackendAutopilotStatusResponse>(
    `/stories/${encodeURIComponent(storyId)}/autopilot/status`,
  );
}

export function stepAutopilotApi(
  storyId: string,
  payload?: { stage?: AutopilotStageName; episode_number?: number },
) {
  return apiFetch<BackendAutopilotStepResponse>(
    `/stories/${encodeURIComponent(storyId)}/autopilot/step`,
    {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    },
  );
}

export function retryAutopilotStageApi(
  storyId: string,
  stage: AutopilotStageName,
) {
  return apiFetch<BackendAutopilotStatusResponse>(
    `/stories/${encodeURIComponent(storyId)}/autopilot/retry`,
    {
      method: "POST",
      body: JSON.stringify({ stage }),
    },
  );
}

export function nextEpisodeAutopilotApi(storyId: string) {
  return apiFetch<BackendAutopilotNextEpisodeResponse>(
    `/stories/${encodeURIComponent(storyId)}/autopilot/next-episode`,
    {
      method: "POST",
    },
  );
}

// ---------------------------------------------------------------------------
// Release Control Center API (Accounts, Calendar Releases, Meta, To-Dos, Analytics)
// ---------------------------------------------------------------------------

export type ReleaseStatusId =
  | "draft"
  | "scheduled"
  | "uploading"
  | "published"
  | "failed"
  | "cancelled";

export type TodoPriorityId = "low" | "medium" | "high";

export interface YouTubeMetaPayload {
  title: string;
  description: string;
  tags: string[];
  category_id: string;
  privacy_status: "public" | "unlisted" | "private";
  made_for_kids: boolean;
  is_short: boolean;
  thumbnail_url?: string | null;
}

export interface InstagramMetaPayload {
  caption: string;
  hashtags: string[];
  share_to_feed: boolean;
  cover_url?: string | null;
  location_tag?: string | null;
}

export interface FacebookMetaPayload {
  title: string;
  description: string;
  hashtags: string[];
}

export interface GeneratedPlatformMeta {
  youtube: YouTubeMetaPayload;
  instagram: InstagramMetaPayload;
  facebook: FacebookMetaPayload;
}

export interface SocialAccountItem {
  id: string;
  platform: DirectSocialPlatform;
  label: string;
  handle: string;
  use_env_defaults: boolean;
  is_active: boolean;
  has_credentials: boolean;
  credential_mode: "account_tokens" | "env_defaults" | "missing";
  created_at: string;
  updated_at: string;
}

export interface ReleaseItemDto {
  id: string;
  story_id: string | null;
  account_id: string | null;
  episode_number: number;
  platform: DirectSocialPlatform;
  status: ReleaseStatusId;
  video_url: string | null;
  thumbnail_url: string | null;
  platform_meta: Record<string, unknown> | null;
  scheduled_at: string;
  timezone: string;
  published_at: string | null;
  external_post_id: string | null;
  external_post_url: string | null;
  error_message: string | null;
  metrics: {
    views?: number;
    likes?: number;
    comments?: number;
    synced_at?: string;
  } | null;
  created_at: string;
  updated_at: string;
}

export interface ReleaseTodoItem {
  id: string;
  story_id: string | null;
  title: string;
  notes: string | null;
  due_date: string | null;
  priority: TodoPriorityId;
  completed: boolean;
  created_at: string;
  updated_at: string;
}

export interface DailyReleasePoint {
  date: string;
  label: string;
  scheduled: number;
  published: number;
  failed: number;
  todos_due: number;
}

export interface PlatformAnalyticsItem {
  platform: DirectSocialPlatform;
  accounts: number;
  scheduled: number;
  published: number;
  failed: number;
  views: number;
  likes: number;
  comments: number;
}

export interface ReleaseAnalyticsDto {
  total_releases: number;
  scheduled_count: number;
  published_count: number;
  failed_count: number;
  draft_count: number;
  accounts_count: number;
  open_todos: number;
  completed_todos: number;
  total_views: number;
  total_likes: number;
  total_comments: number;
  daily_progress: DailyReleasePoint[];
  by_platform: PlatformAnalyticsItem[];
}

export function listSocialAccountsApi() {
  return apiFetch<SocialAccountItem[]>("/distribution/accounts");
}

export function createSocialAccountApi(payload: {
  platform: DirectSocialPlatform;
  label: string;
  handle?: string;
  use_env_defaults?: boolean;
  is_active?: boolean;
  credentials?: Record<string, string>;
}) {
  return apiFetch<SocialAccountItem>("/distribution/accounts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSocialAccountApi(
  accountId: string,
  payload: {
    label?: string;
    handle?: string;
    use_env_defaults?: boolean;
    is_active?: boolean;
    credentials?: Record<string, string>;
  },
) {
  return apiFetch<SocialAccountItem>(
    `/distribution/accounts/${encodeURIComponent(accountId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteSocialAccountApi(accountId: string) {
  return apiFetch<void>(
    `/distribution/accounts/${encodeURIComponent(accountId)}`,
    { method: "DELETE" },
  );
}

export function generatePlatformMetaApi(payload: {
  story_id: string;
  episode_number?: number;
}) {
  return apiFetch<GeneratedPlatformMeta>("/distribution/releases/generate-meta", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function listReleasesApi(params?: { month?: string; storyId?: string }) {
  const qs = new URLSearchParams();
  if (params?.month) qs.set("month", params.month);
  if (params?.storyId) qs.set("story_id", params.storyId);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ReleaseItemDto[]>(`/distribution/releases${suffix}`);
}

export function batchScheduleReleasesApi(payload: {
  story_id: string;
  episodes: number[];
  account_ids: string[];
  platforms: DirectSocialPlatform[];
  video_url?: string | null;
  thumbnail_url?: string | null;
  start_at: string;
  interval_days: number;
  timezone: string;
  youtube_meta?: YouTubeMetaPayload;
  instagram_meta?: InstagramMetaPayload;
  facebook_meta?: FacebookMetaPayload;
  status?: "draft" | "scheduled";
}) {
  return apiFetch<ReleaseItemDto[]>("/distribution/releases/batch", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateReleaseApi(
  releaseId: string,
  payload: {
    video_url?: string | null;
    thumbnail_url?: string | null;
    platform_meta?: Record<string, unknown>;
    scheduled_at?: string;
    timezone?: string;
    status?: ReleaseStatusId;
  },
) {
  return apiFetch<ReleaseItemDto>(
    `/distribution/releases/${encodeURIComponent(releaseId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteReleaseApi(releaseId: string) {
  return apiFetch<void>(
    `/distribution/releases/${encodeURIComponent(releaseId)}`,
    { method: "DELETE" },
  );
}

export function publishReleaseNowApi(releaseId: string) {
  return apiFetch<ReleaseItemDto>(
    `/distribution/releases/${encodeURIComponent(releaseId)}/publish-now`,
    { method: "POST" },
  );
}

export function listReleaseTodosApi() {
  return apiFetch<ReleaseTodoItem[]>("/distribution/todos");
}

export function createReleaseTodoApi(payload: {
  story_id?: string | null;
  title: string;
  notes?: string | null;
  due_date?: string | null;
  priority?: TodoPriorityId;
}) {
  return apiFetch<ReleaseTodoItem>("/distribution/todos", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateReleaseTodoApi(
  todoId: string,
  payload: {
    title?: string;
    notes?: string | null;
    due_date?: string | null;
    priority?: TodoPriorityId;
    completed?: boolean;
  },
) {
  return apiFetch<ReleaseTodoItem>(
    `/distribution/todos/${encodeURIComponent(todoId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
  );
}

export function deleteReleaseTodoApi(todoId: string) {
  return apiFetch<void>(
    `/distribution/todos/${encodeURIComponent(todoId)}`,
    { method: "DELETE" },
  );
}

export function getReleaseAnalyticsApi() {
  return apiFetch<ReleaseAnalyticsDto>("/distribution/analytics");
}

export function syncReleaseAnalyticsApi() {
  return apiFetch<{ synced_count: number }>("/distribution/analytics/sync", {
    method: "POST",
  });
}

export interface DistributionOAuthStatus {
  youtube_oauth_ready: boolean;
  meta_oauth_ready: boolean;
}

export function getDistributionOAuthStatusApi() {
  return apiFetch<DistributionOAuthStatus>("/distribution/oauth/status");
}

export function startYouTubeOAuthApi() {
  return apiFetch<{ auth_url: string }>("/distribution/oauth/youtube/start", {
    method: "POST",
  });
}

export function startMetaOAuthApi() {
  return apiFetch<{ auth_url: string }>("/distribution/oauth/meta/start", {
    method: "POST",
  });
}
