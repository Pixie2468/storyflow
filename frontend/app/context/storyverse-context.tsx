"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "~/components/auth-provider";
import {
  INITIAL_CHANNELS,
  INITIAL_CHARACTERS,
  INITIAL_PROJECTS,
  INITIAL_SCHEDULE,
  type AspectRatio,
  type CharacterRole,
  type CharacterSource,
  type EpisodeDuration,
  type EpisodeScript,
  type Genre,
  type PublishMode,
  type ReleaseSchedule,
  type ScriptScene,
  type SocialChannel,
  type StoryCharacter,
  type StoryFormat,
  type StoryLanguage,
  type StoryMediaMode,
  type StoryProject,
  type StoryboardFrame,
  type VisualStyle,
  type WeekDay,
} from "~/data/seed";
import {
  createCharacterApi,
  deleteCharacterApi,
  deleteStory as deleteStoryApi,
  getStory,
  listCharactersApi,
  listEpisodesApi,
  listStories,
  mapBackendStoryToProject,
  updateCharacterApi,
  updateStoryApi,
  type BackendCharacter,
} from "~/utils/api";

export interface CreateStoryInput {
  title?: string;
  prompt: string;
  genre: Genre;
  format: StoryFormat;
  mediaMode?: StoryMediaMode;
  episodeCount: number;
  duration: EpisodeDuration;
  customDuration?: string;
  language: StoryLanguage;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: "info" | "success";
}

interface StoryVerseContextValue {
  projects: StoryProject[];
  activeProject: StoryProject | null;
  characters: StoryCharacter[];
  channels: SocialChannel[];
  schedule: ReleaseSchedule;
  toast: ToastMessage | null;
  loadingWorkspace: boolean;
  dismissToast: () => void;
  notify: (text: string, tone?: "info" | "success") => void;
  backendConnected: boolean | null;
  syncFromBackend: () => Promise<void>;
  upsertProject: (project: StoryProject, makeActive?: boolean) => void;
  refreshBackendProject: (backendId: string) => Promise<StoryProject | null>;
  setActiveProjectId: (id: string) => void;
  createOrUpdateStory: (input: CreateStoryInput) => StoryProject;
  deleteProject: (id: string) => void;
  updateOutline: (
    projectId: string,
    patch: Partial<StoryProject["outline"]>,
  ) => void;
  updateEpisode: (
    projectId: string,
    episodeId: string,
    updater: (episode: EpisodeScript) => EpisodeScript,
  ) => void;
  addSceneToEpisode: (projectId: string, episodeId: string) => ScriptScene;
  upsertCharacter: (character: StoryCharacter) => Promise<void>;
  upsertCharacters: (rows: BackendCharacter[]) => void;
  deleteCharacter: (id: string) => Promise<void>;
  updateStoryMediaMode: (
    projectId: string,
    mode: StoryMediaMode,
  ) => Promise<void>;
  updateProduction: (
    projectId: string,
    patch: Partial<StoryProject["production"]>,
  ) => void;
  updateStoryboardFrame: (
    projectId: string,
    frameId: string,
    patch: Partial<StoryboardFrame>,
  ) => void;
  generateAllStoryboardFrames: (projectId: string) => void;
  toggleChannelConnection: (
    channelId: SocialChannel["id"],
    handle?: string,
  ) => void;
  updateSchedule: (patch: Partial<ReleaseSchedule>) => void;
  publishEpisodes: (mode: PublishMode, episodeNumbers: number[]) => void;
  draftDraftIdea?: {
    prompt?: string;
    genre?: Genre;
    format?: StoryFormat;
    episodeCount?: number;
    duration?: EpisodeDuration;
  };
  setTemplatePrefill: (prefill: {
    prompt: string;
    genre: Genre;
    format: StoryFormat;
    episodeCount: number;
    duration: EpisodeDuration;
  }) => void;
  clearTemplatePrefill: () => void;
  metrics: {
    activeProjects: number;
    scriptsDrafted: number;
    charactersSaved: number;
    videosExported: number;
  };
}

const StoryVerseContext = createContext<StoryVerseContextValue | null>(null);

function makeInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "CH";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0].toUpperCase())
    .join("");
}

function mapSourceToBackend(
  source: CharacterSource,
): "user_upload" | "ai_generated" | "ai_avatar" {
  if (source === "uploaded") return "user_upload";
  if (source === "ai-avatar") return "ai_avatar";
  return "ai_generated";
}

function mapSourceFromBackend(
  source: BackendCharacter["source"],
): CharacterSource {
  if (source === "user_upload") return "uploaded";
  if (source === "ai_avatar") return "ai-avatar";
  return "ai-generated";
}

function mapBackendCharacter(row: BackendCharacter): StoryCharacter {
  const attrs = row.attributes ?? {};
  const role =
    typeof attrs.role === "string"
      ? (attrs.role as CharacterRole)
      : "SUPPORTING";
  const avatarColor =
    typeof attrs.avatarColor === "string" ? attrs.avatarColor : "#e14817";
  return {
    id: row.id,
    projectId: row.story_id ?? "",
    initials: makeInitials(row.name),
    name: row.name,
    role,
    description: row.description ?? "",
    source: mapSourceFromBackend(row.source),
    avatarColor,
    imageUrl: row.image_url ?? undefined,
    voiceId: row.voice_id ?? undefined,
    canvas2dRig:
      attrs.canvas_2d_rig && typeof attrs.canvas_2d_rig === "object"
        ? (attrs.canvas_2d_rig as Record<string, unknown>)
        : null,
  };
}

function deriveTitleFromPrompt(prompt: string, genre: Genre): string {
  const cleaned = prompt.replace(/[.!?]+/g, "").trim();
  if (!cleaned) return `Untitled ${genre} Story`;
  const words = cleaned.split(/\s+/).filter(Boolean);
  const pick = words.slice(0, Math.min(4, words.length)).join(" ");
  return pick.charAt(0).toUpperCase() + pick.slice(1);
}

function buildScaffoldProject(input: CreateStoryInput): StoryProject {
  const id = `story-${Date.now()}`;
  const title =
    input.title?.trim() || deriveTitleFromPrompt(input.prompt, input.genre);
  const count = input.format === "single" ? 1 : Math.max(1, input.episodeCount);
  const today = new Date().toISOString().slice(0, 10);

  return {
    id,
    title,
    tagline: input.prompt.trim(),
    prompt: input.prompt.trim(),
    genre: input.genre,
    format: input.format,
    mediaMode: input.mediaMode ?? "voice",
    episodeCount: count,
    duration: input.duration,
    customDuration: input.customDuration,
    language: input.language,
    stageLabel: "DRAFT",
    progress: 10,
    progressColor: "purple",
    createdAt: today,
    updatedAt: today,
    outline: {
      synopsis: "",
      mainPlot: "",
      subPlots: [],
      characterArcs: [],
      approved: false,
    },
    episodes: Array.from({ length: count }, (_, idx) => ({
      id: `${id}-ep-${idx + 1}`,
      number: idx + 1,
      title: `Episode ${String(idx + 1).padStart(2, "0")}`,
      status: "draft" as const,
      followCtaEnabled: false,
      followCtaText: "",
      continuityPassed: true,
      continuityNote: "Not generated yet.",
      scenes: [],
    })),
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
      frames: [],
      videoDuration: "00:00",
      videoResolution: "1080p",
    },
  };
}

export function StoryVerseProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading, configured: authConfigured } = useAuth();
  // When Supabase Auth is disabled (local dev with AUTH_REQUIRED=false), keep a stable
  // local sync key so `syncFromBackend()` loads/refreshes from Postgres instead of wiping state.
  const effectiveUserKey = authConfigured ? (user?.id ?? null) : "__local_dev__";
  const lastSyncedUserIdRef = useRef<string | null>(null);

  const [projects, setProjects] = useState<StoryProject[]>(INITIAL_PROJECTS);
  const [activeProjectId, setActiveProjectIdState] = useState<string>("");
  const [characters, setCharacters] =
    useState<StoryCharacter[]>(INITIAL_CHARACTERS);
  const [channels, setChannels] = useState<SocialChannel[]>(INITIAL_CHANNELS);
  const [schedule, setSchedule] = useState<ReleaseSchedule>(INITIAL_SCHEDULE);
  const [loadingWorkspace, setLoadingWorkspace] = useState<boolean>(false);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [templatePrefill, setTemplatePrefillState] = useState<
    | {
        prompt: string;
        genre: Genre;
        format: StoryFormat;
        episodeCount: number;
        duration: EpisodeDuration;
      }
    | undefined
  >(undefined);

  const notify = useCallback(
    (text: string, tone: "info" | "success" = "success") => {
      const id = String(Date.now());
      setToast({ id, text, tone });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const dismissToast = useCallback(() => setToast(null), []);

  const syncFromBackend = useCallback(async () => {
    if (!effectiveUserKey) {
      lastSyncedUserIdRef.current = null;
      setProjects([]);
      setCharacters([]);
      setActiveProjectIdState("");
      setLoadingWorkspace(false);
      return;
    }

    const isInitialForUser = lastSyncedUserIdRef.current !== effectiveUserKey;
    if (isInitialForUser) {
      setLoadingWorkspace(true);
    }
    try {
      const [storyList, characterRows] = await Promise.all([
        listStories(1, 50),
        listCharactersApi().catch(() => [] as BackendCharacter[]),
      ]);
      setBackendConnected(true);
      const hydratedStories = await Promise.all(
        storyList.items.map(async (summary) => {
          const [story, episodes] = await Promise.all([
            getStory(summary.id),
            listEpisodesApi(summary.id),
          ]);
          return mapBackendStoryToProject(story, episodes);
        }),
      );
      lastSyncedUserIdRef.current = effectiveUserKey;
      setProjects(hydratedStories);
      setActiveProjectIdState((prev) =>
        hydratedStories.some((p) => p.id === prev)
          ? prev
          : (hydratedStories[0]?.id ?? ""),
      );
      setCharacters(characterRows.map(mapBackendCharacter));
    } catch {
      setBackendConnected(false);
    } finally {
      setLoadingWorkspace(false);
    }
  }, [effectiveUserKey]);

  // Clear state when signed out (only when Supabase Auth is enabled);
  // fetch workspace data once per user key change.
  useEffect(() => {
    if (authLoading) return;
    if (!effectiveUserKey) {
      lastSyncedUserIdRef.current = null;
      setProjects([]);
      setCharacters([]);
      setActiveProjectIdState("");
      setChannels(INITIAL_CHANNELS);
      setSchedule(INITIAL_SCHEDULE);
      setLoadingWorkspace(false);
      return;
    }
    if (lastSyncedUserIdRef.current === effectiveUserKey) return;
    void syncFromBackend();
  }, [authLoading, effectiveUserKey, syncFromBackend]);

  const upsertProject = useCallback(
    (project: StoryProject, makeActive = false) => {
      setProjects((prev) => {
        const idx = prev.findIndex(
          (p) =>
            p.id === project.id ||
            (project.backendId && p.backendId === project.backendId),
        );
        if (idx === -1) return [project, ...prev];
        const next = [...prev];
        next[idx] = project;
        return next;
      });
      if (makeActive) {
        setActiveProjectIdState(project.id);
      }
    },
    [],
  );

  const refreshBackendProject = useCallback(
    async (backendId: string): Promise<StoryProject | null> => {
      try {
        const [story, episodes] = await Promise.all([
          getStory(backendId),
          listEpisodesApi(backendId),
        ]);
        const mapped = mapBackendStoryToProject(story, episodes);
        upsertProject(mapped, false);
        setBackendConnected(true);
        return mapped;
      } catch {
        return null;
      }
    },
    [upsertProject],
  );

  const activeProject = useMemo(() => {
    if (projects.length === 0) return null;
    return projects.find((p) => p.id === activeProjectId) ?? projects[0];
  }, [projects, activeProjectId]);

  const setActiveProjectId = useCallback((id: string) => {
    setActiveProjectIdState(id);
  }, []);

  const createOrUpdateStory = useCallback(
    (input: CreateStoryInput) => {
      const created = buildScaffoldProject(input);
      setProjects((prev) => [created, ...prev]);
      setActiveProjectIdState(created.id);
      setTemplatePrefillState(undefined);
      notify(`Created "${created.title}"`);
      return created;
    },
    [notify],
  );

  const deleteProject = useCallback(
    (id: string) => {
      const target = projects.find((p) => p.id === id);
      if (target?.backendId) {
        void deleteStoryApi(target.backendId)
          .then(() => {
            setProjects((prev) => {
              const next = prev.filter((p) => p.id !== id);
              setActiveProjectIdState((curr) =>
                curr === id ? (next[0]?.id ?? "") : curr,
              );
              return next;
            });
            notify("Project removed", "info");
          })
          .catch((err: unknown) => {
            const msg =
              err instanceof Error ? err.message : "Failed to delete project.";
            notify(msg, "info");
          });
        return;
      }
      setProjects((prev) => {
        const next = prev.filter((p) => p.id !== id);
        setActiveProjectIdState((curr) =>
          curr === id ? (next[0]?.id ?? "") : curr,
        );
        return next;
      });
      notify("Project removed", "info");
    },
    [notify, projects],
  );

  const updateOutline = useCallback(
    (projectId: string, patch: Partial<StoryProject["outline"]>) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                outline: { ...p.outline, ...patch },
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : p,
        ),
      );
    },
    [],
  );

  const updateEpisode = useCallback(
    (
      projectId: string,
      episodeId: string,
      updater: (episode: EpisodeScript) => EpisodeScript,
    ) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          const episodes = p.episodes.map((ep) =>
            ep.id === episodeId ? updater(ep) : ep,
          );
          const approvedCount = episodes.filter(
            (e) => e.status === "approved",
          ).length;
          const progress = Math.max(
            p.progress,
            Math.min(
              100,
              Math.round(
                45 + (approvedCount / Math.max(1, episodes.length)) * 35,
              ),
            ),
          );
          return {
            ...p,
            episodes,
            progress,
            stageLabel:
              approvedCount === episodes.length ? "STORYBOARD" : p.stageLabel,
            updatedAt: new Date().toISOString().slice(0, 10),
          };
        }),
      );
    },
    [],
  );

  const addSceneToEpisode = useCallback(
    (projectId: string, episodeId: string) => {
      let createdScene: ScriptScene = {
        id: `sc-${Date.now()}`,
        number: 1,
        title: "New scene",
        slugline: "INT. NEW LOCATION — NIGHT",
        durationEst: "01:20 EST.",
        actionOpening:
          "Describe the atmosphere, visual action, and character movement as the scene opens.",
        dialogue: [
          {
            id: `dl-${Date.now()}`,
            speaker: "CHARACTER",
            line: "Write your opening line here.",
          },
        ],
        actionClosing: "Describe the closing beat leading into the next cut.",
      };
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            episodes: p.episodes.map((ep) => {
              if (ep.id !== episodeId) return ep;
              const nextNum = ep.scenes.length + 1;
              createdScene = {
                ...createdScene,
                number: nextNum,
                title: `Scene ${String(nextNum).padStart(2, "0")}`,
              };
              return { ...ep, scenes: [...ep.scenes, createdScene] };
            }),
          };
        }),
      );
      notify("Added a new scene to the episode");
      return createdScene;
    },
    [notify],
  );

  const upsertCharacter = useCallback(
    async (character: StoryCharacter) => {
      const exists = characters.some((c) => c.id === character.id);
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          character.id,
        );
      const backendStoryId =
        projects.find((p) => p.id === character.projectId)?.backendId ?? null;
      const payload = {
        name: character.name,
        story_id: backendStoryId,
        source: mapSourceToBackend(character.source),
        description: character.description,
        image_url: character.imageUrl ?? null,
        voice_id: character.voiceId ?? null,
        attributes: {
          role: character.role,
          avatarColor: character.avatarColor,
          ...(character.canvas2dRig ? { canvas_2d_rig: character.canvas2dRig } : {}),
        },
      };

      try {
        const saved =
          exists && isUuid
            ? await updateCharacterApi(character.id, payload)
            : await createCharacterApi(payload);
        const mapped = mapBackendCharacter(saved);
        setCharacters((prev) => {
          if (prev.some((c) => c.id === mapped.id)) {
            return prev.map((c) => (c.id === mapped.id ? mapped : c));
          }
          return [mapped, ...prev];
        });
        notify(`Saved "${mapped.name}" to your Supabase vault`);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to save character.";
        notify(msg, "info");
      }
    },
    [characters, notify, projects],
  );

  const upsertCharacters = useCallback((rows: BackendCharacter[]) => {
    const mappedRows = rows.map(mapBackendCharacter);
    if (mappedRows.length === 0) return;
    setCharacters((prev) => {
      const next = [...prev];
      for (const item of mappedRows) {
        const idx = next.findIndex((c) => c.id === item.id);
        if (idx === -1) {
          next.unshift(item);
        } else {
          next[idx] = item;
        }
      }
      return next;
    });
  }, []);

  const updateStoryMediaMode = useCallback(
    async (projectId: string, mode: StoryMediaMode) => {
      const target = projects.find((p) => p.id === projectId);
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                mediaMode: mode,
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : p,
        ),
      );
      if (target?.backendId) {
        try {
          await updateStoryApi(target.backendId, { media_mode: mode });
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : "Could not save story mode preference.";
          notify(msg, "info");
          return;
        }
      }
      notify(
        mode === "voice"
          ? "Switched to Voice Story mode (audio + thumbnail + cast)."
          : "Switched to Video Story mode (voice track + storyboard + video).",
        "success",
      );
    },
    [notify, projects],
  );

  const deleteCharacter = useCallback(
    async (id: string) => {
      try {
        await deleteCharacterApi(id);
        setCharacters((prev) => prev.filter((c) => c.id !== id));
        notify("Character removed from vault", "info");
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to delete character.";
        notify(msg, "info");
      }
    },
    [notify],
  );

  const updateProduction = useCallback(
    (projectId: string, patch: Partial<StoryProject["production"]>) => {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                production: { ...p.production, ...patch },
                updatedAt: new Date().toISOString().slice(0, 10),
              }
            : p,
        ),
      );
    },
    [],
  );

  const updateStoryboardFrame = useCallback(
    (
      projectId: string,
      frameId: string,
      patch: Partial<StoryboardFrame>,
    ) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            production: {
              ...p.production,
              frames: p.production.frames.map((fr) =>
                fr.id === frameId ? { ...fr, ...patch } : fr,
              ),
            },
          };
        }),
      );
    },
    [],
  );

  const generateAllStoryboardFrames = useCallback(
    (projectId: string) => {
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            stageLabel: "STORYBOARD",
            progress: Math.max(p.progress, 78),
            production: {
              ...p.production,
              storyboardStatus: "ready",
              frames: p.production.frames.map((fr) => ({
                ...fr,
                generated: true,
              })),
            },
          };
        }),
      );
      notify("Generated storyboard frames for review");
    },
    [notify],
  );

  const toggleChannelConnection = useCallback(
    (channelId: SocialChannel["id"], handle?: string) => {
      setChannels((prev) =>
        prev.map((ch) => {
          if (ch.id !== channelId) return ch;
          const nextConnected = handle !== undefined ? true : !ch.connected;
          return {
            ...ch,
            connected: nextConnected,
            handle:
              handle !== undefined ? handle : ch.handle || `@${channelId}`,
          };
        }),
      );
    },
    [],
  );

  const updateSchedule = useCallback((patch: Partial<ReleaseSchedule>) => {
    setSchedule((prev) => ({
      ...prev,
      ...patch,
      day: (patch.day as WeekDay) ?? prev.day,
    }));
  }, []);

  const publishEpisodes = useCallback(
    (mode: PublishMode, episodeNumbers: number[]) => {
      setSchedule((prev) => ({
        ...prev,
        mode,
        publishedEpisodes: Array.from(
          new Set([...prev.publishedEpisodes, ...episodeNumbers]),
        ).sort((a, b) => a - b),
      }));
      if (mode === "schedule") {
        notify(
          `Scheduled ${episodeNumbers.length} episode(s) weekly starting ${schedule.day} at ${schedule.time} ${schedule.timezone}`,
        );
      } else if (mode === "full-series") {
        notify(`Published full series (${episodeNumbers.length} episodes)`);
      } else {
        notify(
          `Episode ${String(episodeNumbers[0] ?? 1).padStart(2, "0")} published!`,
        );
      }
    },
    [notify, schedule.day, schedule.time, schedule.timezone],
  );

  const metrics = useMemo(() => {
    const scriptsDrafted = projects.reduce(
      (sum, p) => sum + p.episodes.filter((e) => e.scenes.length > 0).length,
      0,
    );
    const videosExported = projects.filter(
      (p) => p.production.videoStatus === "ready",
    ).length;
    return {
      activeProjects: projects.length,
      scriptsDrafted,
      charactersSaved: characters.length,
      videosExported,
    };
  }, [projects, characters]);

  const value: StoryVerseContextValue = {
    projects,
    activeProject,
    characters,
    channels,
    schedule,
    toast,
    loadingWorkspace,
    dismissToast,
    notify,
    backendConnected,
    syncFromBackend,
    upsertProject,
    refreshBackendProject,
    setActiveProjectId,
    createOrUpdateStory,
    deleteProject,
    updateOutline,
    updateEpisode,
    addSceneToEpisode,
    upsertCharacter,
    upsertCharacters,
    deleteCharacter,
    updateStoryMediaMode,
    updateProduction,
    updateStoryboardFrame,
    generateAllStoryboardFrames,
    toggleChannelConnection,
    updateSchedule,
    publishEpisodes,
    draftDraftIdea: templatePrefill,
    setTemplatePrefill: setTemplatePrefillState,
    clearTemplatePrefill: () => setTemplatePrefillState(undefined),
    metrics,
  };

  return (
    <StoryVerseContext.Provider value={value}>
      {children}
    </StoryVerseContext.Provider>
  );
}

export function useStoryVerse() {
  const ctx = useContext(StoryVerseContext);
  if (!ctx) {
    throw new Error("useStoryVerse must be used inside StoryVerseProvider");
  }
  return ctx;
}
