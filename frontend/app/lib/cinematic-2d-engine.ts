import type {
  AspectRatio,
  AudioTimelineBeat,
  EpisodeScript,
  StoryProject,
  WordTiming,
} from "~/data/seed";

export type MouthViseme = "closed" | "wide_a" | "round_o" | "smile_e" | "teeth_fv";

export type DirectorEnvironment =
  | "indian_chai_street"
  | "city_night"
  | "home_living"
  | "office_studio"
  | "cafe_shop"
  | "forest_magic"
  | "rooftop_sky"
  | "temple_hall"
  | "scifi_lab"
  | "station_train"
  | "ocean_cliff"
  | "classroom_stage";

export type DirectorTimeOfDay =
  | "golden_hour"
  | "daylight"
  | "sunset"
  | "dusk"
  | "night_neon"
  | "dramatic_dark";

export type DirectorCameraShot =
  | "wide_establishing"
  | "medium_two_shot"
  | "close_up_lead"
  | "close_up_other"
  | "over_shoulder_lead"
  | "dramatic_low_angle"
  | "dolly_push_in";

export type DirectorCameraMotion =
  | "push_in"
  | "pull_out"
  | "pan_left"
  | "pan_right"
  | "handheld"
  | "none";

export type DirectorAtmosphere =
  | "none"
  | "rain"
  | "dust"
  | "sparkles"
  | "ember"
  | "fireflies"
  | "steam"
  | "snow"
  | "scanlines";

export type DirectorEmotion =
  | "neutral"
  | "happy"
  | "angry"
  | "sad"
  | "shocked"
  | "smirk"
  | "worried"
  | "thinking";

export type DirectorAction =
  | "idle_talk"
  | "walk_in"
  | "walk_out"
  | "wave"
  | "point_forward"
  | "shrug"
  | "think_chin"
  | "celebrate"
  | "shock_step_back"
  | "run_across"
  | "hand_prop";

export type DirectorProp =
  | "none"
  | "phone"
  | "coffee_cup"
  | "lantern"
  | "book"
  | "letter"
  | "sword"
  | "umbrella"
  | "bag"
  | "money_stack"
  | "compass"
  | "key"
  | "mic"
  | "map";

export type DirectorAccentFx =
  | "none"
  | "speed_lines"
  | "impact_flash"
  | "heart_pop"
  | "sweat_drop"
  | "sparkle_burst"
  | "question_mark"
  | "idea_bulb"
  | "lightning";

export type DirectorTransition = "cut" | "fade" | "whip_left" | "whip_right" | "iris_in";
export type DirectorSfx =
  | "none"
  | "whoosh"
  | "footsteps"
  | "rain_soft"
  | "chime"
  | "pop"
  | "impact"
  | "bell";

export type DirectorHairStyle =
  | "short_spiky"
  | "slick_part"
  | "bob_cut"
  | "long_wavy"
  | "ponytail"
  | "turban"
  | "cap"
  | "hijab_dupatta";

export interface DirectorCastMember {
  id: string;
  name: string;
  role: "lead" | "other";
  skin_tone: string;
  hair_style: DirectorHairStyle;
  hair_color: string;
  eye_color: string;
  outfit_color: string;
  accent_color: string;
  glasses: boolean;
  mustache: boolean;
  beard: boolean;
  has_scarf: boolean;
  height_scale: number;
}

export interface DirectorShot {
  shot_number: number;
  episode_number: number;
  scene_number: number;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  speaker: string;
  speaker_role: "lead" | "other" | "narrator";
  dialogue: string;
  scene_context: string;
  visual_prompt: string;
  environment: DirectorEnvironment;
  time_of_day: DirectorTimeOfDay;
  camera_shot: DirectorCameraShot;
  camera_motion: DirectorCameraMotion;
  atmosphere: DirectorAtmosphere;
  lead_visible: boolean;
  other_visible: boolean;
  lead_emotion: DirectorEmotion;
  other_emotion: DirectorEmotion;
  lead_action: DirectorAction;
  other_action: DirectorAction;
  lead_prop: DirectorProp;
  other_prop: DirectorProp;
  accent_fx: DirectorAccentFx;
  transition_in: DirectorTransition;
  sfx_cue: DirectorSfx;
  banner_text?: string | null;
  image_url?: string | null;
  image_prompt?: string;
  story_props?: string[];
  overlay_effect?: "none" | "stamp_slam" | "dust_puff" | "sparkles" | "shake" | "dizzy";
  stamp_text?: string | null;
  stamp_tone?: "red" | "gold" | "green";
  speech_bubble?: string | null;
  metric_text?: string | null;
  word_timings?: WordTiming[];
}

export interface DirectorReelPlan {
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
  cast: DirectorCastMember[];
  shots: DirectorShot[];
}

export const DIRECTOR_ENVIRONMENTS: Array<{ value: DirectorEnvironment; label: string }> = [
  { value: "indian_chai_street", label: "Indian Chai Street" },
  { value: "city_night", label: "City Night Street" },
  { value: "home_living", label: "Cozy Home Room" },
  { value: "office_studio", label: "Modern Office / Studio" },
  { value: "cafe_shop", label: "Cafe / Shop Interior" },
  { value: "forest_magic", label: "Forest & Sunlight" },
  { value: "rooftop_sky", label: "Rooftop & Sky" },
  { value: "temple_hall", label: "Grand Stone Hall / Temple" },
  { value: "scifi_lab", label: "Sci-Fi Lab / Bridge" },
  { value: "station_train", label: "Railway Station" },
  { value: "ocean_cliff", label: "Ocean Cliff & Lighthouse" },
  { value: "classroom_stage", label: "Classroom / Stage" },
];

export const DIRECTOR_TIMES: Array<{ value: DirectorTimeOfDay; label: string }> = [
  { value: "golden_hour", label: "Golden Hour" },
  { value: "daylight", label: "Daylight" },
  { value: "sunset", label: "Sunset" },
  { value: "dusk", label: "Dusk / Twilight" },
  { value: "night_neon", label: "Night Neon" },
  { value: "dramatic_dark", label: "Dramatic Dark" },
];

export const DIRECTOR_CAMERAS: Array<{ value: DirectorCameraShot; label: string }> = [
  { value: "wide_establishing", label: "Wide Establishing" },
  { value: "medium_two_shot", label: "Medium Two-Shot" },
  { value: "close_up_lead", label: "Close-Up (Lead)" },
  { value: "close_up_other", label: "Close-Up (Other)" },
  { value: "over_shoulder_lead", label: "Over-the-Shoulder" },
  { value: "dramatic_low_angle", label: "Dramatic Low Angle" },
  { value: "dolly_push_in", label: "Dolly Push-In" },
];

export const DIRECTOR_MOTIONS: Array<{ value: DirectorCameraMotion; label: string }> = [
  { value: "push_in", label: "Slow Push In" },
  { value: "pull_out", label: "Slow Pull Out" },
  { value: "pan_left", label: "Pan Left" },
  { value: "pan_right", label: "Pan Right" },
  { value: "handheld", label: "Handheld Drift" },
  { value: "none", label: "Locked Tripod" },
];

export const DIRECTOR_ATMOSPHERES: Array<{ value: DirectorAtmosphere; label: string }> = [
  { value: "none", label: "Clean Air" },
  { value: "rain", label: "Rain & Ripples" },
  { value: "dust", label: "Golden Dust Motes" },
  { value: "sparkles", label: "Sparkles" },
  { value: "ember", label: "Rising Embers" },
  { value: "fireflies", label: "Fireflies" },
  { value: "steam", label: "Warm Steam / Mist" },
  { value: "snow", label: "Falling Snow" },
  { value: "scanlines", label: "HUD Scanlines" },
];

export const DIRECTOR_EMOTIONS: Array<{ value: DirectorEmotion; label: string }> = [
  { value: "neutral", label: "Neutral" },
  { value: "happy", label: "Happy" },
  { value: "angry", label: "Angry" },
  { value: "sad", label: "Sad" },
  { value: "shocked", label: "Shocked" },
  { value: "smirk", label: "Smirk" },
  { value: "worried", label: "Worried" },
  { value: "thinking", label: "Thinking" },
];

export const DIRECTOR_ACTIONS: Array<{ value: DirectorAction; label: string }> = [
  { value: "idle_talk", label: "Natural Talk" },
  { value: "walk_in", label: "Walk In" },
  { value: "walk_out", label: "Walk Out" },
  { value: "wave", label: "Wave" },
  { value: "point_forward", label: "Point Forward" },
  { value: "shrug", label: "Shrug" },
  { value: "think_chin", label: "Hand on Chin" },
  { value: "celebrate", label: "Celebrate" },
  { value: "shock_step_back", label: "Shock Step Back" },
  { value: "run_across", label: "Run Across" },
  { value: "hand_prop", label: "Present Prop" },
];

export const DIRECTOR_PROPS: Array<{ value: DirectorProp; label: string }> = [
  { value: "none", label: "None" },
  { value: "phone", label: "Phone" },
  { value: "coffee_cup", label: "Chai / Coffee Cup" },
  { value: "lantern", label: "Lantern" },
  { value: "book", label: "Book / Ledger" },
  { value: "letter", label: "Letter / Note" },
  { value: "sword", label: "Sword" },
  { value: "umbrella", label: "Umbrella" },
  { value: "bag", label: "Bag" },
  { value: "money_stack", label: "Cash Stack" },
  { value: "compass", label: "Compass" },
  { value: "key", label: "Brass Key" },
  { value: "mic", label: "Microphone" },
  { value: "map", label: "Map" },
];

export const DIRECTOR_HAIR_STYLES: Array<{ value: DirectorHairStyle; label: string }> = [
  { value: "short_spiky", label: "Short Textured" },
  { value: "slick_part", label: "Side Part" },
  { value: "bob_cut", label: "Bob Cut" },
  { value: "long_wavy", label: "Long Wavy" },
  { value: "ponytail", label: "Ponytail" },
  { value: "turban", label: "Turban" },
  { value: "cap", label: "Cap" },
  { value: "hijab_dupatta", label: "Dupatta / Hood" },
];

export const DIRECTOR_FX: Array<{ value: DirectorAccentFx; label: string }> = [
  { value: "none", label: "None" },
  { value: "speed_lines", label: "Anime Speed Lines" },
  { value: "impact_flash", label: "Impact Flash" },
  { value: "heart_pop", label: "Hearts" },
  { value: "sweat_drop", label: "Sweat / Shock Lines" },
  { value: "sparkle_burst", label: "Sparkle Burst" },
  { value: "question_mark", label: "Question (?)" },
  { value: "idea_bulb", label: "Idea Bulb" },
  { value: "lightning", label: "Lightning Bolt" },
];

export function getDirectorCanvasSize(aspectRatio: AspectRatio): { w: number; h: number } {
  if (aspectRatio === "16:9") return { w: 1280, h: 720 };
  if (aspectRatio === "1:1") return { w: 960, h: 960 };
  return { w: 720, h: 1280 };
}

// ── Math & Color Helpers ──────────────────────────────────────────────

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean.padEnd(6, "0");
  const n = Number.parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)}, ${clamp(g * factor)}, ${clamp(b * factor)})`;
}

function rgbaHex(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp01(alpha)})`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const cand = line ? `${line} ${w}` : w;
    if (ctx.measureText(cand).width > maxW && line) {
      out.push(line);
      line = w;
    } else {
      line = cand;
    }
  }
  if (line) out.push(line);
  return out;
}

// ── Time-of-Day Lighting Palettes ─────────────────────────────────────

interface LightingGrade {
  skyTop: string;
  skyMid: string;
  skyLow: string;
  sunColor: string;
  rimColor: string;
  ambientTint: string;
  shadowAlpha: number;
  fogColor: string;
  isDark: boolean;
  horizonGlow: string;
}

function getLightingGrade(tod: DirectorTimeOfDay): LightingGrade {
  switch (tod) {
    case "daylight":
      return {
        skyTop: "#4b8ec4",
        skyMid: "#8bc1e3",
        skyLow: "#dceefa",
        sunColor: "#fff8db",
        rimColor: "#fff3c9",
        ambientTint: "rgba(255, 245, 215, 0.06)",
        shadowAlpha: 0.22,
        fogColor: "rgba(220, 238, 250, 0.35)",
        isDark: false,
        horizonGlow: "rgba(255, 248, 220, 0.45)",
      };
    case "sunset":
      return {
        skyTop: "#2c244f",
        skyMid: "#b84f5c",
        skyLow: "#f5a35e",
        sunColor: "#ffd27f",
        rimColor: "#ffbe73",
        ambientTint: "rgba(245, 130, 75, 0.10)",
        shadowAlpha: 0.28,
        fogColor: "rgba(245, 163, 94, 0.26)",
        isDark: false,
        horizonGlow: "rgba(255, 185, 105, 0.52)",
      };
    case "dusk":
      return {
        skyTop: "#171d38",
        skyMid: "#3c3b6e",
        skyLow: "#9c6d82",
        sunColor: "#f3c7c0",
        rimColor: "#d9b4f2",
        ambientTint: "rgba(110, 88, 165, 0.12)",
        shadowAlpha: 0.34,
        fogColor: "rgba(130, 100, 150, 0.24)",
        isDark: true,
        horizonGlow: "rgba(218, 138, 155, 0.38)",
      };
    case "night_neon":
      return {
        skyTop: "#090f1f",
        skyMid: "#14213d",
        skyLow: "#263c5e",
        sunColor: "#e6f2ff",
        rimColor: "#6be5ff",
        ambientTint: "rgba(32, 95, 165, 0.14)",
        shadowAlpha: 0.4,
        fogColor: "rgba(40, 82, 128, 0.28)",
        isDark: true,
        horizonGlow: "rgba(92, 188, 255, 0.25)",
      };
    case "dramatic_dark":
      return {
        skyTop: "#08080c",
        skyMid: "#181520",
        skyLow: "#332229",
        sunColor: "#ff9b66",
        rimColor: "#ff8c57",
        ambientTint: "rgba(225, 72, 23, 0.08)",
        shadowAlpha: 0.48,
        fogColor: "rgba(60, 32, 36, 0.34)",
        isDark: true,
        horizonGlow: "rgba(225, 92, 48, 0.24)",
      };
    case "golden_hour":
    default:
      return {
        skyTop: "#3f5f87",
        skyMid: "#d99262",
        skyLow: "#fae0ad",
        sunColor: "#fff1be",
        rimColor: "#ffd480",
        ambientTint: "rgba(255, 198, 110, 0.08)",
        shadowAlpha: 0.24,
        fogColor: "rgba(250, 224, 173, 0.30)",
        isDark: false,
        horizonGlow: "rgba(255, 220, 145, 0.50)",
      };
  }
}

// ── Client-Side Instant Prompt Parser (mirrors backend director_2d.py) ─

function pickEnvFromText(text: string, genre: string): DirectorEnvironment {
  const s = text.toLowerCase();
  if (/\b(chai|tapri|dhaba|tea stall|bazaar|rickshaw|auto|indian street)\b/.test(s)) return "indian_chai_street";
  if (/\b(train|station|platform|metro|railway|express|train station)\b/.test(s)) return "station_train";
  if (/\b(forest|jungle|woods|tree|trees|banyan|garden|grove|meadow)\b/.test(s)) return "forest_magic";
  if (/\b(lab|spaceship|starship|orbit|orbital|cyber|portal|hologram|bunker|sci-?fi|space station)\b/.test(s)) return "scifi_lab";
  if (/\b(ocean|sea|beach|cliff|lighthouse|island|wave|waves|harbor|ship)\b/.test(s)) return "ocean_cliff";
  if (/\b(temple|palace|castle|throne|hall|dungeon|crypt|ruin|ruins|arch)\b/.test(s)) return "temple_hall";
  if (/\b(rooftop|terrace|balcony|sky|moon|stars|clouds|tower)\b/.test(s)) return "rooftop_sky";
  if (/\b(office|studio|desk|computer|work|company|meeting|startup)\b/.test(s)) return "office_studio";
  if (/\b(classroom|school|college|stage|chalkboard|lecture|teacher)\b/.test(s)) return "classroom_stage";
  if (/\b(shop|cafe|bakery|store|market|dukaan|counter|restaurant)\b/.test(s)) return "cafe_shop";
  if (/\b(home|room|bedroom|living|house|kitchen|couch|apartment|sofa)\b/.test(s)) return "home_living";
  if (/\b(street|city|alley|road|downtown|noir|neon)\b/.test(s)) return "city_night";
  const g = genre.toLowerCase();
  if (g.includes("sci")) return "scifi_lab";
  if (g.includes("fantasy") || g.includes("advent")) return "forest_magic";
  if (g.includes("hist") || g.includes("horror")) return "temple_hall";
  if (g.includes("mystery") || g.includes("thrill")) return "city_night";
  if (g.includes("edu")) return "classroom_stage";
  return g.includes("comedy") || g.includes("promo") ? "indian_chai_street" : "home_living";
}

function pickTimeFromText(text: string, genre: string): DirectorTimeOfDay {
  const s = text.toLowerCase();
  if (/(midnight|dark|horror|shadow|crypt|cave|nightmare)/.test(s)) return "dramatic_dark";
  if (/(night|neon|moon|stars|3 am|12 am|late)/.test(s)) return "night_neon";
  if (/(sunset|orange sky|evening glow)/.test(s)) return "sunset";
  if (/(dusk|twilight|purple sky)/.test(s)) return "dusk";
  if (/(morning|sunrise|golden|chai|warm)/.test(s)) return "golden_hour";
  if (/(day|noon|bright|sunny|afternoon)/.test(s)) return "daylight";
  const g = genre.toLowerCase();
  if (g.includes("horror") || g.includes("thrill") || g.includes("mystery") || g.includes("sci")) return "night_neon";
  if (g.includes("romance") || g.includes("drama")) return "sunset";
  return "golden_hour";
}

function pickAtmoFromText(text: string, env: DirectorEnvironment, tod: DirectorTimeOfDay): DirectorAtmosphere {
  const s = text.toLowerCase();
  if (/(rain|storm|downpour|wet|drizzle|umbrella)/.test(s)) return "rain";
  if (/(snow|winter|blizzard|frost)/.test(s)) return "snow";
  if (/(fire|ember|flame|burn|spark|explosion)/.test(s)) return "ember";
  if (/(steam|chai|tea|coffee|fog|mist)/.test(s)) return "steam";
  if (/(firefly|fireflies|magic|glow|spell)/.test(s)) return "fireflies";
  if (/(sparkle|shine|win|celebrate|treasure)/.test(s)) return "sparkles";
  if (env === "scifi_lab") return "scanlines";
  if (env === "forest_magic") return tod === "dusk" || tod === "night_neon" || tod === "dramatic_dark" ? "fireflies" : "dust";
  if (env === "indian_chai_street") return "steam";
  if (env === "temple_hall") return "dust";
  return "none";
}

function pickEmotionFromText(text: string): DirectorEmotion {
  const s = text.toLowerCase();
  if (/(angry|furious|shout|yell|mad|rage|gussa)/.test(s)) return "angry";
  if (/(shock|omg|what!|gasp|surprise|freeze|sudden|whoa)/.test(s)) return "shocked";
  if (/(cry|sad|sorry|lost|tear|alone|miss|heartbreak)/.test(s)) return "sad";
  if (/(worry|scared|afraid|nervous|fear|panic|help|danger)/.test(s)) return "worried";
  if (/(think|wonder|why|clue|mystery|hmm|plan|idea)/.test(s)) return "thinking";
  if (/(smirk|secret|clever|wink|trust me|heh|trick)/.test(s)) return "smirk";
  if (/(happy|smile|laugh|yay|win|love|great|thank|awesome|khush)/.test(s)) return "happy";
  return "neutral";
}

function pickActionFromText(text: string, emo: DirectorEmotion, idx: number): DirectorAction {
  const s = text.toLowerCase();
  if (/(run|sprint|chase|dash|hurry|bhaag)/.test(s)) return "run_across";
  if (/(walk in|enter|arrive|step into)/.test(s)) return "walk_in";
  if (/(walk out|leave|exit|gone|goodbye)/.test(s)) return "walk_out";
  if (/(wave|hello|hey|bye)/.test(s)) return "wave";
  if (/(point|look there|see that|accuse|show)/.test(s)) return "point_forward";
  if (/(celebrate|cheer|jump|won|finally)/.test(s)) return "celebrate";
  if (/(hand|give|take|hold|pass)/.test(s)) return "hand_prop";
  if (/(shrug|don't know|maybe)/.test(s)) return "shrug";
  if (emo === "shocked") return "shock_step_back";
  if (emo === "thinking") return "think_chin";
  return idx === 0 ? "walk_in" : "idle_talk";
}

function pickPropFromText(text: string): DirectorProp {
  const s = text.toLowerCase();
  if (/(phone|call|text|voicemail|message|screen)/.test(s)) return "phone";
  if (/(chai|tea|coffee|cup|mug)/.test(s)) return "coffee_cup";
  if (/(lantern|lamp|torch|candle|light)/.test(s)) return "lantern";
  if (/(book|ledger|diary|notebook|journal)/.test(s)) return "book";
  if (/(letter|envelope|note|paper|card|document)/.test(s)) return "letter";
  if (/(sword|blade|knife|weapon|dagger)/.test(s)) return "sword";
  if (/(umbrella|raincoat)/.test(s)) return "umbrella";
  if (/(bag|backpack|suitcase|luggage)/.test(s)) return "bag";
  if (/(money|cash|bill|rupee|₹|\$|paid)/.test(s)) return "money_stack";
  if (/(compass|artifact|device)/.test(s)) return "compass";
  if (/(key|lock|door)/.test(s)) return "key";
  if (/(mic|stage|podcast|sing)/.test(s)) return "mic";
  if (/(map|chart|blueprint)/.test(s)) return "map";
  return "none";
}

function pickFxFromText(text: string, emo: DirectorEmotion): DirectorAccentFx {
  const s = text.toLowerCase();
  if (/(lightning|thunder|bolt)/.test(s)) return "lightning";
  if (/(idea|realize|aha|eureka|solution)/.test(s)) return "idea_bulb";
  if (/(love|heart|romance|crush)/.test(s)) return "heart_pop";
  if (/(run|dash|fast|charge|sprint|chase)/.test(s)) return "speed_lines";
  if (/(crash|boom|slam|hit|bang|explode|impact)/.test(s)) return "impact_flash";
  if (emo === "thinking" || text.includes("?")) return "question_mark";
  if (emo === "worried" || emo === "shocked") return "sweat_drop";
  if (emo === "happy") return "sparkle_burst";
  return "none";
}

/**
 * Immediately transforms a shot from an edited visual prompt so the canvas updates
 * instantaneously even before/without an LLM round-trip.
 */
export function applyPromptToDirectorShot(
  shot: DirectorShot,
  prompt: string,
  genre: string,
): DirectorShot {
  const lower = prompt.toLowerCase();
  const environment = pickEnvFromText(prompt, genre);
  const time_of_day = pickTimeFromText(prompt, genre);
  const atmosphere = pickAtmoFromText(prompt, environment, time_of_day);
  const emotion = pickEmotionFromText(prompt);
  const action = pickActionFromText(prompt, emotion, shot.shot_number - 1);
  const prop = pickPropFromText(prompt);
  const fx = pickFxFromText(prompt, emotion);

  let camera_shot = shot.camera_shot;
  if (/(wide|establishing|far|panoram|full view|long shot)/.test(lower)) camera_shot = "wide_establishing";
  else if (/(extreme|close[- ]?up|zoom on face|portrait|tight)/.test(lower)) {
    camera_shot = /(other|second|listener|reaction)/.test(lower) ? "close_up_other" : "close_up_lead";
  } else if (/(over[- ]?the[- ]?shoulder|ots|behind)/.test(lower)) camera_shot = "over_shoulder_lead";
  else if (/(low[- ]?angle|heroic|epic)/.test(lower)) camera_shot = "dramatic_low_angle";
  else if (/(dolly|slow zoom)/.test(lower)) camera_shot = "dolly_push_in";
  else if (/(two[- ]?shot|both|conversation|together|side by side)/.test(lower)) camera_shot = "medium_two_shot";

  let camera_motion = shot.camera_motion;
  if (lower.includes("pan left")) camera_motion = "pan_left";
  else if (lower.includes("pan right")) camera_motion = "pan_right";
  else if (lower.includes("pull out") || lower.includes("zoom out")) camera_motion = "pull_out";
  else if (lower.includes("handheld") || lower.includes("shaky") || lower.includes("shake")) camera_motion = "handheld";
  else if (lower.includes("push in") || lower.includes("zoom in")) camera_motion = "push_in";
  else if (lower.includes("static") || lower.includes("still")) camera_motion = "none";

  const other_visible = !/(solo|alone|only lead|single character)/.test(lower) && camera_shot !== "close_up_lead";

  return {
    ...shot,
    visual_prompt: prompt.trim(),
    environment,
    time_of_day,
    camera_shot,
    camera_motion,
    atmosphere,
    lead_emotion: emotion,
    lead_action: action,
    lead_prop: prop,
    other_visible,
    accent_fx: fx,
  };
}

export function deriveRigFromCharacter(
  char: {
    id?: string;
    name: string;
    description?: string;
    canvas2dRig?: Record<string, unknown> | null;
  },
  role: "lead" | "other",
  idx = 0,
): DirectorCastMember {
  const saved = char.canvas2dRig;
  const desc = (char.description ?? "").toLowerCase();
  const inferredHair: DirectorHairStyle =
    /(turban|pagdi|singh)/.test(desc)
      ? "turban"
      : /(dupatta|hijab|veil|hood)/.test(desc)
        ? "hijab_dupatta"
        : /(cap|hat)/.test(desc)
          ? "cap"
          : /(ponytail|braid)/.test(desc)
            ? "ponytail"
            : /(bob|short hair)/.test(desc)
              ? "bob_cut"
              : role === "other"
                ? "long_wavy"
                : "short_spiky";
  const defaultOutfits = ["#d95b38", "#2d6e65", "#304766", "#8f3f4a", "#4d5d4e"];
  const defaultAccents = ["#f3c15b", "#e89a56", "#d97a4a", "#e8c499", "#e1a84b"];
  const defaultSkins = ["#dfa880", "#ecc4a4", "#c68b63", "#e8be9e"];

  if (saved && typeof saved === "object") {
    return {
      id: typeof saved.id === "string" ? saved.id : char.id ?? `c-${idx}`,
      name: typeof saved.name === "string" && saved.name.trim() ? saved.name : char.name,
      role,
      skin_tone: typeof saved.skin_tone === "string" ? saved.skin_tone : defaultSkins[idx % defaultSkins.length],
      hair_style: (typeof saved.hair_style === "string" ? saved.hair_style : inferredHair) as DirectorHairStyle,
      hair_color: typeof saved.hair_color === "string" ? saved.hair_color : "#1f1b18",
      eye_color: typeof saved.eye_color === "string" ? saved.eye_color : "#24323b",
      outfit_color: typeof saved.outfit_color === "string" ? saved.outfit_color : defaultOutfits[idx % defaultOutfits.length],
      accent_color: typeof saved.accent_color === "string" ? saved.accent_color : defaultAccents[idx % defaultAccents.length],
      glasses: Boolean(saved.glasses),
      mustache: Boolean(saved.mustache),
      beard: Boolean(saved.beard),
      has_scarf: Boolean(saved.has_scarf),
      height_scale: typeof saved.height_scale === "number" ? saved.height_scale : role === "lead" ? 1.0 : 0.95,
    };
  }

  return {
    id: char.id ?? `c-${idx}`,
    name: char.name || (role === "lead" ? "Lead" : "Partner"),
    role,
    skin_tone: defaultSkins[idx % defaultSkins.length],
    hair_style: inferredHair,
    hair_color: idx === 0 ? "#1f1b18" : "#382419",
    eye_color: idx === 0 ? "#24323b" : "#4a3322",
    outfit_color: defaultOutfits[idx % defaultOutfits.length],
    accent_color: defaultAccents[idx % defaultAccents.length],
    glasses: /(glass|spec|detective|prof|doc)/.test(desc),
    mustache: /(mustache|moustache|uncle|dad|father|shopkeeper)/.test(desc),
    beard: /(beard|stubble)/.test(desc),
    has_scarf: role === "lead",
    height_scale: role === "lead" ? 1.0 : 0.95,
  };
}

export function randomizeDirectorRig(
  name: string,
  role: "lead" | "other",
  description = "",
): DirectorCastMember {
  const skins = ["#f0ccb0", "#e8be9e", "#dfa880", "#d1986e", "#b87a52"];
  const hairs = ["#181414", "#2e1f18", "#472c1e", "#1d222e", "#5e3c28"];
  const outfits = ["#d95b38", "#2d6e65", "#304766", "#8f3f4a", "#4d5d4e", "#b07b28", "#4c3b6b"];
  const accents = ["#f3c15b", "#e89a56", "#7cc6b8", "#f0d4b0", "#e1664c"];
  const styles: DirectorHairStyle[] = [
    "short_spiky",
    "slick_part",
    "bob_cut",
    "long_wavy",
    "ponytail",
    "turban",
    "cap",
    "hijab_dupatta",
  ];
  const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)];
  const seed = deriveRigFromCharacter({ name, description }, role);
  return {
    ...seed,
    skin_tone: pick(skins),
    hair_style: pick(styles),
    hair_color: pick(hairs),
    outfit_color: pick(outfits),
    accent_color: pick(accents),
    glasses: Math.random() > 0.68,
    mustache: Math.random() > 0.78,
    beard: Math.random() > 0.78,
    has_scarf: Math.random() > 0.45,
  };
}

export function renderCharacterPortraitCanvas(
  canvas: HTMLCanvasElement,
  member: DirectorCastMember,
  options?: { bgColor?: string; showBadge?: boolean },
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const grade = getLightingGrade("golden_hour");

  // Warm editorial studio backdrop matched to character's accent color
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, options?.bgColor ?? shadeHex(member.outfit_color, 1.32));
  bg.addColorStop(1, shadeHex(member.outfit_color, 0.55));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft studio halo behind head
  const halo = ctx.createRadialGradient(w * 0.5, h * 0.42, w * 0.06, w * 0.5, h * 0.42, w * 0.52);
  halo.addColorStop(0, "rgba(255, 244, 214, 0.48)");
  halo.addColorStop(1, "rgba(255, 244, 214, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural framing rule
  ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
  ctx.lineWidth = Math.max(1.5, w * 0.006);
  ctx.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);

  const baseScale = Math.min(w, h) / 260;
  drawFilmCharacter(ctx, {
    member: { ...member, height_scale: 1.0 },
    x: w * 0.5,
    y: h * 1.48,
    scale: baseScale,
    facing: 1,
    emotion: "happy",
    action: "idle_talk",
    prop: "none",
    isSpeaking: false,
    lipOpen: 0,
    t: 0.4,
    tNorm: 0.4,
    grade,
  });

  if (options?.showBadge !== false) {
    ctx.fillStyle = "rgba(17, 17, 16, 0.72)";
    roundRect(ctx, w * 0.06, h * 0.81, w * 0.88, h * 0.13, 8);
    ctx.fill();
    ctx.fillStyle = "#f4c54e";
    ctx.font = `700 ${Math.round(h * 0.036)}px monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("2D CANVAS RIG", w * 0.1, h * 0.875);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${Math.round(h * 0.044)}px Inter, sans-serif`;
    ctx.textAlign = "right";
    ctx.fillText(member.name.slice(0, 18), w * 0.9, h * 0.875);
  }
}

/** Client-side fallback compiler from StoryVerse project + episode + exact audio timeline */
export function compileDirectorReelFromProject(
  project: StoryProject,
  episode?: EpisodeScript,
  characters?: Array<{
    id?: string;
    name: string;
    description?: string;
    canvas2dRig?: Record<string, unknown> | null;
  }>,
  aspectRatio: AspectRatio = "9:16",
): DirectorReelPlan {
  const ep = episode ?? project.episodes[0];
  const genre = project.genre || "Drama";
  const cast: DirectorCastMember[] = (characters ?? []).slice(0, 2).map((c, idx) =>
    deriveRigFromCharacter(c, idx === 0 ? "lead" : "other", idx),
  );

  if (cast.length === 0) {
    cast.push({
      id: "lead-default",
      name: "Aarav",
      role: "lead",
      skin_tone: "#e0ae88",
      hair_style: "short_spiky",
      hair_color: "#1f1b18",
      eye_color: "#24323b",
      outfit_color: "#2d6e65",
      accent_color: "#f3c15b",
      glasses: genre.toLowerCase().includes("sci"),
      mustache: false,
      beard: false,
      has_scarf: true,
      height_scale: 1.0,
    });
  }
  if (cast.length === 1) {
    cast.push({
      id: "other-default",
      name: "Maya",
      role: "other",
      skin_tone: "#e8be9e",
      hair_style: "long_wavy",
      hair_color: "#2f2018",
      eye_color: "#3d2e24",
      outfit_color: "#304766",
      accent_color: "#e88f4c",
      glasses: false,
      mustache: false,
      beard: false,
      has_scarf: false,
      height_scale: 0.95,
    });
  }

  const camOrder: DirectorCameraShot[] = [
    "wide_establishing",
    "medium_two_shot",
    "close_up_lead",
    "over_shoulder_lead",
    "close_up_other",
    "dramatic_low_angle",
    "dolly_push_in",
  ];
  const motionOrder: DirectorCameraMotion[] = ["push_in", "pan_right", "pull_out", "pan_left", "handheld"];

  // Build beats from exact audioTimeline first, else script scenes, else premise
  const timeline: AudioTimelineBeat[] = project.audioTimeline ?? [];
  let exactSync = false;
  const beats: Array<{
    epNum: number;
    scNum: number;
    speaker: string;
    text: string;
    ctx: string;
    start: number;
    end: number;
    emotion?: string | null;
    word_timings?: WordTiming[];
  }> = [];

  const sceneCtxMap = new Map<string, string>();
  for (const sc of ep?.scenes ?? []) {
    sceneCtxMap.set(`${ep?.number ?? 1}-${sc.number}`, `${sc.slugline} ${sc.actionOpening} ${sc.actionClosing}`.trim());
  }

  if (timeline.length > 0) {
    const filtered = ep ? timeline.filter((b) => b.episode_number === ep.number) : timeline;
    const src = filtered.length > 0 ? filtered : timeline;
    const baseOff = src[0]?.start_sec ?? 0;
    src.forEach((b) => {
      const localStart = Math.max(0, b.start_sec - baseOff);
      const shotTimings =
        b.word_timings && b.word_timings.length > 0
          ? b.word_timings.map((wt) => ({
              word: wt.word,
              start_sec: Number(Math.max(0, wt.start_sec - b.start_sec).toFixed(3)),
              duration_sec: Number(Math.max(0.05, wt.duration_sec).toFixed(3)),
            }))
          : undefined;
      beats.push({
        epNum: b.episode_number,
        scNum: b.scene_number,
        speaker: b.speaker,
        text: b.text,
        ctx: sceneCtxMap.get(`${b.episode_number}-${b.scene_number}`) ?? "",
        start: localStart,
        end: Math.max(localStart + 0.5, b.end_sec - baseOff),
        emotion: b.emotion ?? null,
        word_timings: shotTimings,
      });
    });
    exactSync = true;
  } else if (ep && ep.scenes.length > 0) {
    let cur = 0;
    for (const sc of ep.scenes) {
      const ctx = `${sc.slugline} ${sc.actionOpening} ${sc.actionClosing}`.trim();
      const lines = sc.dialogue.length > 0
        ? sc.dialogue.map((d) => ({ speaker: d.speaker, text: d.line }))
        : [{ speaker: "NARRATOR", text: sc.actionOpening || sc.title }];
      for (const ln of lines) {
        const words = Math.max(4, ln.text.split(/\s+/).length);
        const dur = Math.max(3.0, Math.min(8.5, words / 2.4 + 1.4));
        beats.push({
          epNum: ep.number,
          scNum: sc.number,
          speaker: ln.speaker,
          text: ln.text,
          ctx,
          start: cur,
          end: cur + dur,
        });
        cur += dur;
      }
    }
  } else {
    const premise = (project.outline.synopsis || project.prompt || project.title || "A mysterious evening unfolds.").trim();
    const parts = premise.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 8);
    let cur = 0;
    parts.forEach((t, i) => {
      const dur = Math.max(3.8, Math.min(7.5, t.split(/\s+/).length / 2.3 + 1.6));
      beats.push({
        epNum: 1,
        scNum: i + 1,
        speaker: i % 2 === 1 ? cast[0].name : "NARRATOR",
        text: t,
        ctx: premise,
        start: cur,
        end: cur + dur,
      });
      cur += dur;
    });
  }

  const shots: DirectorShot[] = beats.slice(0, 32).map((b, idx) => {
    const combined = `${b.ctx} ${b.text}`;
    const env = pickEnvFromText(combined, genre);
    const tod = pickTimeFromText(combined, genre);
    const atmo = pickAtmoFromText(combined, env, tod);
    const validEmotions: DirectorEmotion[] = [
      "neutral",
      "happy",
      "angry",
      "sad",
      "shocked",
      "smirk",
      "worried",
      "thinking",
    ];
    const emoTag = b.emotion && validEmotions.includes(b.emotion as DirectorEmotion)
      ? (b.emotion as DirectorEmotion)
      : null;
    const emo = emoTag ?? pickEmotionFromText(b.text);
    const act = pickActionFromText(combined, emo, idx);
    const prop = pickPropFromText(combined);
    const fx = pickFxFromText(b.text, emo);
    const spUpper = b.speaker.toUpperCase();
    const spRole: "lead" | "other" | "narrator" =
      !spUpper || spUpper === "NARRATOR" || spUpper === "VO"
        ? "narrator"
        : spUpper.includes(cast[1].name.toUpperCase().split(" ")[0])
          ? "other"
          : "lead";

    let cam = camOrder[idx % camOrder.length];
    if (spRole === "other" && cam === "close_up_lead") cam = "close_up_other";
    if (spRole === "lead" && cam === "close_up_other") cam = "close_up_lead";

    return {
      shot_number: idx + 1,
      episode_number: b.epNum,
      scene_number: b.scNum,
      start_sec: Number(b.start.toFixed(3)),
      end_sec: Number(b.end.toFixed(3)),
      duration_sec: Number(Math.max(1.8, b.end - b.start).toFixed(2)),
      speaker: b.speaker,
      speaker_role: spRole,
      dialogue: b.text.slice(0, 240),
      scene_context: b.ctx.slice(0, 260),
      visual_prompt: `${cam.replace(/_/g, " ")} in ${env.replace(/_/g, " ")} (${tod.replace(/_/g, " ")}). ${
        spRole === "narrator" ? cast[0].name : b.speaker
      } ${act.replace(/_/g, " ")} looking ${emo}${prop !== "none" ? ` with ${prop.replace(/_/g, " ")}` : ""}.`,
      environment: env,
      time_of_day: tod,
      camera_shot: cam,
      camera_motion: motionOrder[idx % motionOrder.length],
      atmosphere: atmo,
      lead_visible: true,
      other_visible: cam !== "close_up_lead",
      lead_emotion: spRole !== "other" ? emo : "neutral",
      other_emotion: spRole === "other" ? emo : "thinking",
      lead_action: spRole !== "other" ? act : "idle_talk",
      other_action: spRole === "other" ? act : idx % 3 === 0 ? "think_chin" : "idle_talk",
      lead_prop: spRole !== "other" ? prop : "none",
      other_prop: spRole === "other" ? prop : "none",
      accent_fx: fx,
      transition_in: idx === 0 || (idx > 0 && b.scNum !== beats[idx - 1].scNum) ? "fade" : "cut",
      sfx_cue: fx === "lightning" || fx === "impact_flash" ? "impact" : fx === "idea_bulb" ? "chime" : "none",
      banner_text: null,
      word_timings: b.word_timings,
    };
  });

  return {
    title: project.title,
    genre,
    aspect_ratio: aspectRatio,
    episode_number: ep?.number ?? null,
    exact_sync: exactSync,
    directed_by_llm: false,
    total_duration_seconds: Number((shots[shots.length - 1]?.end_sec ?? 0).toFixed(2)),
    cast,
    shots,
  };
}

// ── Rich Multi-Layer 2D Film Environments ─────────────────────────────

function drawSkyGradient(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grade: LightingGrade,
  t: number,
  env: DirectorEnvironment,
) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, grade.skyTop);
  sky.addColorStop(0.55, grade.skyMid);
  sky.addColorStop(1, grade.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Stars on dark skies
  if (grade.isDark) {
    const rand = seededRand(401 + env.length * 17);
    for (let i = 0; i < 65; i++) {
      const sx = rand() * w;
      const sy = rand() * h * 0.56;
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.2 + rand() * 1.8) + i));
      ctx.fillStyle = `rgba(255,250,235,${(twinkle * 0.85).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 0.9 + rand() * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sun / Moon orb + atmospheric glow halo
  const orbX = w * 0.74;
  const orbY = h * 0.24;
  const orbR = Math.min(w, h) * (grade.isDark ? 0.068 : 0.092);
  const halo = ctx.createRadialGradient(orbX, orbY, orbR * 0.3, orbX, orbY, orbR * 4.2);
  halo.addColorStop(0, rgbaHex(grade.sunColor, 0.82));
  halo.addColorStop(0.32, grade.horizonGlow);
  halo.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = grade.sunColor;
  ctx.beginPath();
  ctx.arc(orbX, orbY, orbR, 0, Math.PI * 2);
  ctx.fill();

  // Drifting stylized layered clouds
  const cloudColor = grade.isDark ? "rgba(70,88,125,0.28)" : "rgba(255,248,236,0.42)";
  ctx.fillStyle = cloudColor;
  for (let i = 0; i < 5; i++) {
    const cx = ((i * w * 0.32 + t * (10 + i * 3)) % (w + 320)) - 160;
    const cy = h * (0.14 + (i % 3) * 0.11);
    const cw = 110 + (i % 3) * 55;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 22 + (i % 2) * 10, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.35, cy - 12, cw * 0.55, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEnvironment(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  env: DirectorEnvironment,
  grade: LightingGrade,
  t: number,
  panNorm: number,
) {
  const groundY = h * 0.74;
  const px = (depth: number) => -panNorm * depth * 46;

  drawSkyGradient(ctx, w, h, grade, t, env);

  switch (env) {
    case "indian_chai_street": {
      // Distant pastel Indian buildings
      ctx.save();
      ctx.translate(px(0.25), 0);
      const bColors = grade.isDark ? ["#242b3c", "#2d2a3d", "#212e38"] : ["#d98f6b", "#c99f70", "#9db0a3", "#e2b278"];
      for (let i = -1; i < 9; i++) {
        const bx = i * (w * 0.16);
        const bh = h * (0.28 + ((i * 19) % 14) * 0.014);
        ctx.fillStyle = bColors[Math.abs(i) % bColors.length];
        ctx.fillRect(bx, groundY - bh, w * 0.165, bh);
        // Roof parapet + warm windows
        ctx.fillStyle = shadeHex(bColors[Math.abs(i) % bColors.length], 0.75);
        ctx.fillRect(bx, groundY - bh, w * 0.165, 8);
        for (let wy = groundY - bh + 28; wy < groundY - 56; wy += 36) {
          for (let wx = bx + 14; wx < bx + w * 0.14; wx += 28) {
            ctx.fillStyle = grade.isDark ? "rgba(255,210,120,0.68)" : "rgba(70,48,38,0.34)";
            roundRect(ctx, wx, wy, 16, 22, 3);
            ctx.fill();
          }
        }
      }
      ctx.restore();

      // Overhead festoon fairy lights / wire
      ctx.strokeStyle = "rgba(30,24,20,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.34);
      ctx.quadraticCurveTo(w * 0.5, h * 0.43, w, h * 0.32);
      ctx.stroke();
      for (let i = 1; i < 12; i++) {
        const u = i / 12;
        const bx = u * w;
        const by = (1 - u) * (1 - u) * h * 0.34 + 2 * (1 - u) * u * h * 0.43 + u * u * h * 0.32;
        const glow = 0.72 + 0.28 * Math.sin(t * 3 + i);
        const rad = ctx.createRadialGradient(bx, by + 5, 1, bx, by + 5, 22);
        rad.addColorStop(0, `rgba(255, 226, 130, ${glow})`);
        rad.addColorStop(1, "rgba(255, 210, 100, 0)");
        ctx.fillStyle = rad;
        ctx.beginPath();
        ctx.arc(bx, by + 5, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff4c7";
        ctx.beginPath();
        ctx.arc(bx, by + 5, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cozy Chai Tapri stall on left-midground
      ctx.save();
      ctx.translate(px(0.55), 0);
      const sx = w * 0.04;
      const sw = w * 0.38;
      ctx.fillStyle = "#593826";
      ctx.fillRect(sx, groundY - h * 0.24, sw, h * 0.24);
      // Striped awning
      const stripes = 6;
      const aw = (sw + 24) / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#c9462c" : "#f7eed7";
        ctx.beginPath();
        ctx.moveTo(sx - 12 + i * aw, groundY - h * 0.27);
        ctx.lineTo(sx - 12 + (i + 1) * aw, groundY - h * 0.27);
        ctx.lineTo(sx - 12 + (i + 1) * aw, groundY - h * 0.21);
        ctx.arc(sx - 12 + (i + 0.5) * aw, groundY - h * 0.21, aw / 2, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
      }
      // Subtle warm chai counter top
      ctx.fillStyle = "#8a5a38";
      ctx.fillRect(sx - 8, groundY - h * 0.13, sw + 16, 12);
      // Small steaming kettle silhouette
      ctx.fillStyle = "#d9d4c7";
      ctx.beginPath();
      ctx.arc(sx + sw * 0.72, groundY - h * 0.15, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Textured paved street ground
      const gr = ctx.createLinearGradient(0, groundY, 0, h);
      gr.addColorStop(0, grade.isDark ? "#232530" : "#806c59");
      gr.addColorStop(1, grade.isDark ? "#13141c" : "#4a3d33");
      ctx.fillStyle = gr;
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = "rgba(255,214,135,0.16)";
      ctx.fillRect(0, groundY, w, 4);
      break;
    }

    case "city_night": {
      // Distant skyline
      ctx.save();
      ctx.translate(px(0.22), 0);
      const rand = seededRand(909);
      for (let i = -1; i < 12; i++) {
        const bx = i * (w * 0.11);
        const bw = w * 0.105;
        const bh = h * (0.28 + rand() * 0.36);
        ctx.fillStyle = grade.isDark ? "#121a2d" : "#47586e";
        ctx.fillRect(bx, groundY - bh, bw, bh);
        // Glowing window grid
        for (let wy = groundY - bh + 18; wy < groundY - 26; wy += 22) {
          for (let wx = bx + 10; wx < bx + bw - 12; wx += 16) {
            if (rand() > 0.45) {
              ctx.fillStyle = rand() > 0.25 ? "rgba(255,218,138,0.62)" : "rgba(105,220,255,0.55)";
              ctx.fillRect(wx, wy, 7, 10);
            }
          }
        }
      }
      ctx.restore();

      // Streetlamp light cones
      ctx.save();
      ctx.translate(px(0.55), 0);
      [w * 0.18, w * 0.82].forEach((lx) => {
        ctx.strokeStyle = "#141820";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(lx, groundY);
        ctx.lineTo(lx, groundY - h * 0.46);
        ctx.lineTo(lx + (lx < w * 0.5 ? 28 : -28), groundY - h * 0.48);
        ctx.stroke();

        const cx = lx + (lx < w * 0.5 ? 28 : -28);
        const cy = groundY - h * 0.48;
        const cone = ctx.createRadialGradient(cx, cy, 4, cx, cy + h * 0.16, h * 0.38);
        cone.addColorStop(0, "rgba(255, 224, 150, 0.46)");
        cone.addColorStop(0.5, "rgba(120, 200, 255, 0.12)");
        cone.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = cone;
        ctx.beginPath();
        ctx.moveTo(cx - 10, cy);
        ctx.lineTo(cx - h * 0.22, groundY + 40);
        ctx.lineTo(cx + h * 0.22, groundY + 40);
        ctx.lineTo(cx + 10, cy);
        ctx.closePath();
        ctx.fill();
      });
      ctx.restore();

      // Wet reflective asphalt
      const road = ctx.createLinearGradient(0, groundY, 0, h);
      road.addColorStop(0, "#1d2433");
      road.addColorStop(1, "#0d1018");
      ctx.fillStyle = road;
      ctx.fillRect(0, groundY, w, h - groundY);
      // Neon puddle reflections
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(105,220,255,0.16)" : "rgba(255,168,92,0.15)";
        ctx.fillRect(w * (0.08 + i * 0.16), groundY + 24 + (i % 3) * 32, 78 + (i % 2) * 34, 5);
      }
      break;
    }

    case "home_living": {
      // Cozy interior wall
      const wall = ctx.createLinearGradient(0, 0, 0, groundY);
      wall.addColorStop(0, grade.isDark ? "#232533" : "#e8dcc6");
      wall.addColorStop(1, grade.isDark ? "#1a1b26" : "#d3c2a4");
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, w, groundY);

      // Large sunlit window showing sky gradient inside
      const winW = w * 0.44;
      const winH = h * 0.36;
      const winX = w * 0.5 - winW / 2 + px(0.2);
      const winY = h * 0.16;
      ctx.save();
      roundRect(ctx, winX, winY, winW, winH, 8);
      ctx.clip();
      drawSkyGradient(ctx, w, h, grade, t, env);
      ctx.restore();
      ctx.strokeStyle = grade.isDark ? "#3b3e52" : "#6b5442";
      ctx.lineWidth = 8;
      roundRect(ctx, winX, winY, winW, winH, 8);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(winX + winW / 2, winY);
      ctx.lineTo(winX + winW / 2, winY + winH);
      ctx.moveTo(winX, winY + winH * 0.55);
      ctx.lineTo(winX + winW, winY + winH * 0.55);
      ctx.stroke();

      // Volumetric window light beam hitting floor
      const shaft = ctx.createLinearGradient(winX, winY + winH, winX - 60, h);
      shaft.addColorStop(0, rgbaHex(grade.sunColor, grade.isDark ? 0.14 : 0.28));
      shaft.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(winX, winY + winH);
      ctx.lineTo(winX + winW, winY + winH);
      ctx.lineTo(winX + winW + 90, h);
      ctx.lineTo(winX - 90, h);
      ctx.closePath();
      ctx.fill();

      // Curtains
      ctx.fillStyle = grade.isDark ? "#353f59" : "#9c5e4a";
      ctx.fillRect(winX - 24, winY - 12, 34, winH + 48);
      ctx.fillRect(winX + winW - 10, winY - 12, 34, winH + 48);

      // Framed painting on left
      ctx.fillStyle = "#594336";
      ctx.fillRect(w * 0.08, h * 0.28, w * 0.13, h * 0.11);
      ctx.fillStyle = "#7a9e91";
      ctx.fillRect(w * 0.08 + 6, h * 0.28 + 6, w * 0.13 - 12, h * 0.11 - 12);

      // Sofa silhouette
      ctx.fillStyle = grade.isDark ? "#3d465c" : "#617c75";
      roundRect(ctx, w * 0.16, groundY - h * 0.13, w * 0.68, h * 0.13, 18);
      ctx.fill();

      // Warm hardwood floor
      const floor = ctx.createLinearGradient(0, groundY, 0, h);
      floor.addColorStop(0, grade.isDark ? "#2d241f" : "#9e724d");
      floor.addColorStop(1, grade.isDark ? "#1a1412" : "#69472d");
      ctx.fillStyle = floor;
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.strokeStyle = "rgba(30,18,10,0.2)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(0, groundY + i * ((h - groundY) / 5));
        ctx.lineTo(w, groundY + i * ((h - groundY) / 5));
        ctx.stroke();
      }
      break;
    }

    case "forest_magic": {
      // Distant misty ridge
      ctx.save();
      ctx.translate(px(0.18), 0);
      ctx.fillStyle = grade.isDark ? "#162d33" : "#567d6a";
      ctx.beginPath();
      ctx.moveTo(-40, groundY);
      for (let x = -40; x <= w + 60; x += 60) {
        ctx.lineTo(x, groundY - h * 0.26 - Math.sin(x * 0.012) * 34);
      }
      ctx.lineTo(w + 60, groundY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Volumetric god-rays through trees
      ctx.save();
      for (let i = 0; i < 5; i++) {
        const rx = w * (0.14 + i * 0.19);
        const ray = ctx.createLinearGradient(rx, 0, rx - 80, groundY);
        ray.addColorStop(0, rgbaHex(grade.sunColor, 0.22));
        ray.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = ray;
        ctx.beginPath();
        ctx.moveTo(rx - 22, 0);
        ctx.lineTo(rx + 28, 0);
        ctx.lineTo(rx - 52, groundY + 40);
        ctx.lineTo(rx - 135, groundY + 40);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Midground parallax tree trunks & swaying canopies
      ctx.save();
      ctx.translate(px(0.45), 0);
      for (let i = 0; i < 7; i++) {
        const tx = w * (0.06 + i * 0.16);
        const tw = 22 + (i % 3) * 14;
        ctx.fillStyle = grade.isDark ? "#131c1e" : "#3d2f24";
        ctx.fillRect(tx - tw / 2, 0, tw, groundY + 12);
        const sway = Math.sin(t * 1.1 + i) * 7;
        ctx.fillStyle = grade.isDark ? "#1b3b36" : "#3e6e4c";
        ctx.beginPath();
        ctx.arc(tx + sway, h * (0.12 + (i % 2) * 0.08), 88 + (i % 3) * 26, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Mossy forest floor
      const fg = ctx.createLinearGradient(0, groundY, 0, h);
      fg.addColorStop(0, grade.isDark ? "#182d26" : "#44663c");
      fg.addColorStop(1, grade.isDark ? "#0d1714" : "#223820");
      ctx.fillStyle = fg;
      ctx.fillRect(0, groundY, w, h - groundY);
      break;
    }

    case "scifi_lab": {
      const wall = ctx.createLinearGradient(0, 0, 0, groundY);
      wall.addColorStop(0, "#0b1424");
      wall.addColorStop(1, "#182942");
      ctx.fillStyle = wall;
      ctx.fillRect(0, 0, w, groundY);

      // Orbital starfield window
      const wx = w * 0.14;
      const wy = h * 0.12;
      const ww = w * 0.72;
      const wh = h * 0.36;
      ctx.save();
      roundRect(ctx, wx, wy, ww, wh, 16);
      ctx.clip();
      drawSkyGradient(ctx, w, h, getLightingGrade("night_neon"), t, env);
      // Glowing curved planet horizon
      const planet = ctx.createRadialGradient(w * 0.5, wy + wh * 1.9, 40, w * 0.5, wy + wh * 1.9, w * 0.65);
      planet.addColorStop(0, "#3cb6ff");
      planet.addColorStop(0.7, "#114378");
      planet.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = planet;
      ctx.beginPath();
      ctx.arc(w * 0.5, wy + wh * 1.9, w * 0.65, Math.PI, 0);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = "#48d4ff";
      ctx.lineWidth = 3;
      roundRect(ctx, wx, wy, ww, wh, 16);
      ctx.stroke();

      // Floating holographic telemetry cards
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
      ctx.fillStyle = `rgba(72, 212, 255, ${(0.12 + pulse * 0.08).toFixed(2)})`;
      ctx.strokeStyle = "rgba(72, 212, 255, 0.7)";
      ctx.lineWidth = 2;
      roundRect(ctx, w * 0.07, groundY - h * 0.22, w * 0.22, h * 0.14, 8);
      ctx.fill();
      ctx.stroke();
      roundRect(ctx, w * 0.71, groundY - h * 0.22, w * 0.22, h * 0.14, 8);
      ctx.fill();
      ctx.stroke();

      // Reflective metal deck floor
      const fl = ctx.createLinearGradient(0, groundY, 0, h);
      fl.addColorStop(0, "#1c2c42");
      fl.addColorStop(1, "#0b111c");
      ctx.fillStyle = fl;
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.strokeStyle = "rgba(72,212,255,0.45)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();
      break;
    }

    case "temple_hall": {
      const bg = ctx.createLinearGradient(0, 0, 0, groundY);
      bg.addColorStop(0, "#231915");
      bg.addColorStop(1, "#4a3328");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, groundY);

      // Tall arched doorway glow
      const arch = ctx.createRadialGradient(w * 0.5, groundY - h * 0.2, 20, w * 0.5, groundY - h * 0.2, w * 0.42);
      arch.addColorStop(0, rgbaHex(grade.sunColor, 0.5));
      arch.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = arch;
      ctx.fillRect(0, 0, w, groundY);

      // Grand stone pillars
      ctx.save();
      ctx.translate(px(0.35), 0);
      [w * 0.14, w * 0.36, w * 0.64, w * 0.86].forEach((cx) => {
        const pw = w * 0.085;
        const pg = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0);
        pg.addColorStop(0, "#2e201a");
        pg.addColorStop(0.5, "#6b4d3e");
        pg.addColorStop(1, "#241812");
        ctx.fillStyle = pg;
        ctx.fillRect(cx - pw / 2, 0, pw, groundY);
        // Flickering brass torch sconce
        const flick = 0.8 + 0.2 * Math.sin(t * 14 + cx);
        const tg = ctx.createRadialGradient(cx, h * 0.44, 4, cx, h * 0.44, 65 * flick);
        tg.addColorStop(0, "rgba(255,205,95,0.72)");
        tg.addColorStop(1, "rgba(255,120,30,0)");
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(cx, h * 0.44, 65 * flick, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      const stone = ctx.createLinearGradient(0, groundY, 0, h);
      stone.addColorStop(0, "#4f3a30");
      stone.addColorStop(1, "#1e1511");
      ctx.fillStyle = stone;
      ctx.fillRect(0, groundY, w, h - groundY);
      break;
    }

    case "cafe_shop": {
      const bg = ctx.createLinearGradient(0, 0, 0, groundY);
      bg.addColorStop(0, grade.isDark ? "#262120" : "#e3c5a8");
      bg.addColorStop(1, grade.isDark ? "#171413" : "#c79e78");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, groundY);

      // Arched shelves + glowing cafe bottles/jars
      ctx.fillStyle = "#593b29";
      roundRect(ctx, w * 0.14, h * 0.18, w * 0.72, groundY - h * 0.24, 34);
      ctx.fill();
      for (let row = 0; row < 3; row++) {
        const sy = h * (0.31 + row * 0.12);
        ctx.fillStyle = "#8a5a3c";
        ctx.fillRect(w * 0.18, sy, w * 0.64, 8);
        for (let c = 0; c < 6; c++) {
          ctx.fillStyle = c % 2 === 0 ? "#f2c179" : "#7ca89b";
          roundRect(ctx, w * (0.22 + c * 0.098), sy - 28 - (c % 2) * 10, 22, 28 + (c % 2) * 10, 4);
          ctx.fill();
        }
      }

      // Warm hanging pendant lamps
      [w * 0.28, w * 0.72].forEach((lx) => {
        ctx.strokeStyle = "#1c1816";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(lx, 0);
        ctx.lineTo(lx, h * 0.16);
        ctx.stroke();
        const lg = ctx.createRadialGradient(lx, h * 0.18, 6, lx, h * 0.34, h * 0.32);
        lg.addColorStop(0, "rgba(255,224,148,0.52)");
        lg.addColorStop(1, "rgba(255,200,100,0)");
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(lx, h * 0.32, h * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#2b211a";
        ctx.beginPath();
        ctx.moveTo(lx - 26, h * 0.19);
        ctx.quadraticCurveTo(lx, h * 0.12, lx + 26, h * 0.19);
        ctx.closePath();
        ctx.fill();
      });

      const fl = ctx.createLinearGradient(0, groundY, 0, h);
      fl.addColorStop(0, "#754e34");
      fl.addColorStop(1, "#3b2416");
      ctx.fillStyle = fl;
      ctx.fillRect(0, groundY, w, h - groundY);
      break;
    }

    case "ocean_cliff": {
      // Distant shimmering ocean horizon
      const seaY = h * 0.56;
      const sea = ctx.createLinearGradient(0, seaY, 0, h);
      sea.addColorStop(0, grade.isDark ? "#13324f" : "#2f7ca1");
      sea.addColorStop(1, grade.isDark ? "#081726" : "#164059");
      ctx.fillStyle = sea;
      ctx.fillRect(0, seaY, w, h - seaY);

      // Sun/Moon water reflection ribbons
      for (let i = 0; i < 8; i++) {
        const ry = seaY + 18 + i * 24;
        const rw = (90 - i * 4) + Math.sin(t * 2 + i) * 18;
        ctx.fillStyle = rgbaHex(grade.sunColor, 0.35 - i * 0.03);
        roundRect(ctx, w * 0.74 - rw / 2, ry, rw, 6, 3);
        ctx.fill();
      }

      // Lighthouse silhouette on right headland + sweeping light beam
      ctx.fillStyle = "#1d2730";
      ctx.beginPath();
      ctx.moveTo(w * 0.7, seaY + 12);
      ctx.lineTo(w * 0.88, seaY - h * 0.08);
      ctx.lineTo(w, seaY - h * 0.04);
      ctx.lineTo(w, seaY + 50);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e8e3d5";
      ctx.fillRect(w * 0.82, seaY - h * 0.24, 24, h * 0.18);
      const beamAngle = Math.sin(t * 0.9) * 0.35;
      ctx.save();
      ctx.translate(w * 0.832, seaY - h * 0.23);
      ctx.rotate(beamAngle);
      const bm = ctx.createLinearGradient(0, 0, -w * 0.65, 0);
      bm.addColorStop(0, "rgba(255,244,185,0.45)");
      bm.addColorStop(1, "rgba(255,244,185,0)");
      ctx.fillStyle = bm;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(-w * 0.65, -80);
      ctx.lineTo(-w * 0.65, 80);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Foreground cliff rock ledge
      ctx.fillStyle = grade.isDark ? "#1a1f28" : "#3c403c";
      ctx.beginPath();
      ctx.moveTo(0, groundY - 22);
      ctx.lineTo(w * 0.62, groundY - 6);
      ctx.lineTo(w, groundY + 16);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();
      break;
    }

    case "station_train": {
      // Arched canopy roof
      ctx.fillStyle = "#1d222b";
      ctx.fillRect(0, 0, w, h * 0.18);
      ctx.fillStyle = "#343b47";
      ctx.fillRect(0, h * 0.16, w, 12);

      // Platform pillars & warm station clock
      [w * 0.15, w * 0.85].forEach((pxPos) => {
        ctx.fillStyle = "#2b303a";
        ctx.fillRect(pxPos - 14, h * 0.16, 28, groundY - h * 0.16);
      });
      // Hanging glowing clock
      ctx.fillStyle = "#fff6db";
      ctx.strokeStyle = "#1b1d22";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.25, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Distant train car silhouette gliding slowly
      const tx = w * 0.08 + ((t * 18) % (w * 0.12));
      ctx.fillStyle = "#263242";
      roundRect(ctx, tx, groundY - h * 0.24, w * 0.78, h * 0.2, 12);
      ctx.fill();
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = "rgba(255, 214, 130, 0.78)";
        roundRect(ctx, tx + 24 + i * (w * 0.12), groundY - h * 0.19, w * 0.08, h * 0.09, 6);
        ctx.fill();
      }

      // Platform deck with yellow safety line
      const deck = ctx.createLinearGradient(0, groundY, 0, h);
      deck.addColorStop(0, "#3d3f45");
      deck.addColorStop(1, "#1a1b1f");
      ctx.fillStyle = deck;
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.fillStyle = "#e6b93e";
      ctx.fillRect(0, groundY + 18, w, 6);
      break;
    }

    case "office_studio": {
      ctx.fillStyle = grade.isDark ? "#1c222e" : "#e6e4de";
      ctx.fillRect(0, 0, w, groundY);
      // Tall glass window with skyline
      ctx.save();
      ctx.beginPath();
      ctx.rect(w * 0.1, h * 0.1, w * 0.8, h * 0.44);
      ctx.clip();
      drawSkyGradient(ctx, w, h, grade, t, env);
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = grade.isDark ? "#182236" : "#8aa0b5";
        ctx.fillRect(w * (0.08 + i * 0.12), h * (0.3 + (i % 3) * 0.06), w * 0.1, h * 0.3);
      }
      ctx.restore();
      ctx.strokeStyle = "#3c414d";
      ctx.lineWidth = 6;
      ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.44);

      // Desk + glowing monitor
      ctx.fillStyle = "#5c493a";
      ctx.fillRect(w * 0.16, groundY - h * 0.11, w * 0.68, h * 0.11);
      ctx.fillStyle = "#18202b";
      roundRect(ctx, w * 0.38, groundY - h * 0.23, w * 0.24, h * 0.11, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(88, 198, 255, 0.35)";
      ctx.fillRect(w * 0.39, groundY - h * 0.22, w * 0.22, h * 0.09);

      ctx.fillStyle = grade.isDark ? "#23252c" : "#b8b3a8";
      ctx.fillRect(0, groundY, w, h - groundY);
      break;
    }

    case "classroom_stage": {
      ctx.fillStyle = grade.isDark ? "#232730" : "#e8dfcf";
      ctx.fillRect(0, 0, w, groundY);
      // Warm green chalkboard
      ctx.fillStyle = "#26473b";
      ctx.strokeStyle = "#7a5333";
      ctx.lineWidth = 10;
      roundRect(ctx, w * 0.12, h * 0.16, w * 0.76, h * 0.36, 6);
      ctx.fill();
      ctx.stroke();
      // Subtle chalk sketch arcs
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.2, h * 0.3);
      ctx.lineTo(w * 0.56, h * 0.3);
      ctx.moveTo(w * 0.2, h * 0.37);
      ctx.lineTo(w * 0.44, h * 0.37);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.34, 34, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#8a5e3b";
      ctx.fillRect(0, groundY, w, h - groundY);
      break;
    }

    case "rooftop_sky":
    default: {
      // Distant city below parapet
      ctx.save();
      ctx.translate(px(0.2), 0);
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = grade.isDark ? "#131c30" : "#5e6a7d";
        ctx.fillRect(i * w * 0.11, groundY - h * (0.08 + (i % 4) * 0.05), w * 0.105, h * 0.3);
      }
      ctx.restore();
      // Rooftop railing + parapet
      ctx.fillStyle = grade.isDark ? "#1f2430" : "#544c49";
      ctx.fillRect(0, groundY - 38, w, 46);
      ctx.strokeStyle = grade.isDark ? "#3b4254" : "#3a3532";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, groundY - 88);
      ctx.lineTo(w, groundY - 88);
      for (let rx = 30; rx < w; rx += 76) {
        ctx.moveTo(rx, groundY - 88);
        ctx.lineTo(rx, groundY - 38);
      }
      ctx.stroke();

      const concrete = ctx.createLinearGradient(0, groundY, 0, h);
      concrete.addColorStop(0, grade.isDark ? "#282c38" : "#6c645d");
      concrete.addColorStop(1, grade.isDark ? "#14161e" : "#403934");
      ctx.fillStyle = concrete;
      ctx.fillRect(0, groundY, w, h - groundY);
      break;
    }
  }
}

// ── Props Drawn Inside Hands ──────────────────────────────────────────

function drawHandProp(
  ctx: CanvasRenderingContext2D,
  prop: DirectorProp,
  x: number,
  y: number,
  t: number,
  scale: number,
) {
  if (prop === "none") return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = "#191512";
  ctx.lineWidth = 2.6;
  ctx.lineJoin = "round";

  switch (prop) {
    case "phone":
      ctx.fillStyle = "#1a1e26";
      roundRect(ctx, -10, -20, 20, 34, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#79d8ff";
      roundRect(ctx, -7, -15, 14, 24, 2);
      ctx.fill();
      break;
    case "coffee_cup":
      ctx.fillStyle = "#f7f1e3";
      roundRect(ctx, -10, -14, 20, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#7a4424";
      ctx.fillRect(-8, -11, 16, 4);
      // Rising steam wisps
      ctx.strokeStyle = "rgba(255,255,255,0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-3, -18);
      ctx.quadraticCurveTo(-7 + Math.sin(t * 4) * 3, -28, -2, -36);
      ctx.moveTo(4, -18);
      ctx.quadraticCurveTo(8 + Math.cos(t * 3.5) * 3, -29, 3, -38);
      ctx.stroke();
      break;
    case "lantern": {
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 56);
      g.addColorStop(0, "rgba(255,216,105,0.75)");
      g.addColorStop(1, "rgba(255,160,40,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffd970";
      roundRect(ctx, -11, -14, 22, 26, 6);
      ctx.fill();
      ctx.stroke();
      break;
    }
    case "book":
      ctx.fillStyle = "#9c3d32";
      roundRect(ctx, -16, -18, 32, 26, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f6eedb";
      ctx.fillRect(-12, -14, 24, 18);
      break;
    case "letter":
      ctx.fillStyle = "#faf3e3";
      roundRect(ctx, -16, -12, 32, 22, 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-16, -12);
      ctx.lineTo(0, 1);
      ctx.lineTo(16, -12);
      ctx.stroke();
      ctx.fillStyle = "#d93d2f";
      ctx.beginPath();
      ctx.arc(0, 1, 3.6, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "sword":
      ctx.rotate(-0.4);
      ctx.fillStyle = "#d8e4ec";
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.lineTo(0, -68);
      ctx.lineTo(4, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#d99e38";
      ctx.fillRect(-14, -2, 28, 6);
      ctx.strokeRect(-14, -2, 28, 6);
      break;
    case "umbrella":
      ctx.strokeStyle = "#2b2420";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(0, -76);
      ctx.stroke();
      ctx.fillStyle = "#c9462c";
      ctx.strokeStyle = "#191512";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -68, 56, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "bag":
      ctx.fillStyle = "#c94c2c";
      roundRect(ctx, -16, 4, 32, 34, 6);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 4, 9, Math.PI, 0);
      ctx.stroke();
      break;
    case "money_stack":
      ctx.fillStyle = "#62b56e";
      roundRect(ctx, -18, -10, 36, 18, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f4c54e";
      ctx.fillRect(-5, -10, 10, 18);
      break;
    case "compass":
      ctx.fillStyle = "#d9a441";
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#faf6ea";
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d93d2f";
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(3, 0);
      ctx.lineTo(-3, 0);
      ctx.closePath();
      ctx.fill();
      break;
    case "key":
      ctx.fillStyle = "#e6b43e";
      ctx.beginPath();
      ctx.arc(0, -14, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-2.5, -5, 5, 22);
      ctx.fillRect(2.5, 9, 7, 4);
      break;
    case "mic":
      ctx.fillStyle = "#2b2f38";
      ctx.fillRect(-3.5, -6, 7, 22);
      ctx.fillStyle = "#8a94a6";
      ctx.beginPath();
      ctx.arc(0, -12, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    case "map":
      ctx.fillStyle = "#f2e2b8";
      roundRect(ctx, -20, -14, 40, 28, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#b84f3c";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(-12, 6);
      ctx.quadraticCurveTo(0, -8, 12, 4);
      ctx.stroke();
      ctx.setLineDash([]);
      break;
    default:
      break;
  }
  ctx.restore();
}

// ── Cel-Shaded 2D Film Character Rig with Live Lip-Sync ───────────────

function drawFilmCharacter(
  ctx: CanvasRenderingContext2D,
  opts: {
    member: DirectorCastMember;
    x: number;
    y: number;
    scale: number;
    facing: 1 | -1;
    emotion: DirectorEmotion;
    action: DirectorAction;
    prop: DirectorProp;
    isSpeaking: boolean;
    lipOpen: number; // 0..1 live audio or syllable amplitude
    viseme?: MouthViseme;
    t: number;
    tNorm: number;
    grade: LightingGrade;
    lookAtOffsetX?: number;
  },
) {
  const {
    member,
    x,
    y,
    scale,
    facing,
    emotion,
    action,
    prop,
    isSpeaking,
    lipOpen,
    viseme,
    t,
    tNorm,
    grade,
    lookAtOffsetX = 0,
  } = opts;

  const isMoving = action === "walk_in" || action === "walk_out" || action === "run_across";
  const isRunning = action === "run_across";
  const walkSpeed = isRunning ? 15 : 8.5;
  const walkPhase = t * walkSpeed;
  const breath = Math.sin(t * 2.6 + (member.role === "lead" ? 0 : 1.7)) * 2.8;
  const bob = isMoving ? Math.abs(Math.sin(walkPhase)) * (isRunning ? -14 : -7) : breath;
  const talkNod = isSpeaking ? Math.sin(t * 11) * 0.032 : 0;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * member.height_scale, scale * member.height_scale);

  // Soft ground contact shadow
  ctx.fillStyle = `rgba(12, 10, 14, ${grade.shadowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 4, 48, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(0, bob);
  if (isRunning) ctx.rotate(facing * 0.12);
  if (action === "shock_step_back") ctx.rotate(facing * -0.07 * Math.sin(Math.min(1, tNorm * 3) * Math.PI));

  const ink = "#1b1614";
  ctx.strokeStyle = ink;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // ── Articulated Legs & Shoes ──
  const legSwing = isMoving ? Math.sin(walkPhase) * (isRunning ? 0.65 : 0.42) : 0;
  const drawLeg = (hipX: number, swing: number, shade: number) => {
    const kneeX = hipX + Math.sin(swing) * 32;
    const kneeY = -58;
    const footX = hipX + Math.sin(swing) * 52;
    const footY = -4 - Math.max(0, -Math.cos(swing) * (isMoving ? 14 : 0));

    ctx.strokeStyle = ink;
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(hipX, -112);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(footX, footY - 4);
    ctx.stroke();

    ctx.strokeStyle = shadeHex(member.outfit_color, 0.5 * shade);
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(hipX, -112);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(footX, footY - 4);
    ctx.stroke();

    // Stylized sneaker/shoe
    ctx.fillStyle = "#262322";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    roundRect(ctx, footX - (facing === 1 ? 10 : 20), footY - 9, 30, 13, 6);
    ctx.fill();
    ctx.stroke();
  };
  drawLeg(-14, -legSwing, 0.88);
  drawLeg(14, legSwing, 1.0);

  // Back long hair layer (behind torso for long_wavy / ponytail)
  if (member.hair_style === "long_wavy") {
    const hairSway = Math.sin(t * 2.2) * 5;
    ctx.fillStyle = member.hair_color;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-36, -248);
    ctx.quadraticCurveTo(-50 + hairSway, -190, -40 + hairSway * 1.4, -148);
    ctx.lineTo(40 + hairSway * 1.4, -148);
    ctx.quadraticCurveTo(50 + hairSway, -190, 36, -248);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Flowing scarf tail (secondary wind animation!)
  if (member.has_scarf) {
    const sw = Math.sin(t * 3.8 + (member.role === "lead" ? 0 : 1)) * 10;
    ctx.fillStyle = member.accent_color;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-facing * 14, -198);
    ctx.quadraticCurveTo(-facing * 42, -182 + sw * 0.5, -facing * 64 + sw, -142);
    ctx.lineTo(-facing * 46 + sw, -138);
    ctx.quadraticCurveTo(-facing * 28, -172, -facing * 6, -194);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // ── Cel-Shaded Torso & Outfit ──
  ctx.fillStyle = member.outfit_color;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-36, -194);
  ctx.quadraticCurveTo(0, -206, 36, -194);
  ctx.lineTo(42, -104);
  ctx.quadraticCurveTo(0, -96, -42, -104);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cel-shade shadow side + inner lapel
  ctx.save();
  ctx.clip();
  ctx.fillStyle = shadeHex(member.outfit_color, 0.72);
  ctx.fillRect(facing === 1 ? -48 : 8, -210, 42, 120);
  // Subtle directional rim-light highlight edge
  ctx.strokeStyle = rgbaHex(grade.rimColor, 0.72);
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(facing === 1 ? 35 : -35, -194);
  ctx.lineTo(facing === 1 ? 41 : -41, -106);
  ctx.stroke();
  ctx.restore();

  // Collar / accent trim
  ctx.fillStyle = member.accent_color;
  ctx.beginPath();
  ctx.moveTo(-16, -199);
  ctx.lineTo(0, -170);
  ctx.lineTo(16, -199);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Scarf wrap around neck
  if (member.has_scarf) {
    ctx.fillStyle = member.accent_color;
    roundRect(ctx, -26, -204, 52, 18, 8);
    ctx.fill();
    ctx.stroke();
  }

  // ── Articulated 2-Bone Arms ──
  const getArmTargets = (isRight: boolean): { elbowX: number; elbowY: number; handX: number; handY: number } => {
    const s = isRight ? 1 : -1;
    const talkWave = isSpeaking ? Math.sin(t * 7 + (isRight ? 0 : 2)) * 9 : 0;

    if (action === "wave" && isRight) {
      return { elbowX: 54, elbowY: -190, handX: 62 + Math.sin(t * 10) * 14, handY: -252 };
    }
    if (action === "point_forward" && ((isRight && facing === 1) || (!isRight && facing === -1))) {
      return { elbowX: facing * 56, elbowY: -178, handX: facing * 96, handY: -182 + talkWave * 0.4 };
    }
    if (action === "think_chin" && isRight) {
      return { elbowX: 44, elbowY: -162, handX: 14, handY: -216 };
    }
    if (action === "celebrate") {
      return { elbowX: s * 54, elbowY: -212, handX: s * 66, handY: -272 + Math.sin(t * 9 + s) * 8 };
    }
    if (action === "shrug") {
      return { elbowX: s * 52, elbowY: -168, handX: s * 68, handY: -196 };
    }
    if (action === "shock_step_back") {
      return { elbowX: s * 56, elbowY: -180, handX: s * 46, handY: -232 };
    }
    if (action === "hand_prop" && ((isRight && facing === 1) || (!isRight && facing === -1))) {
      return { elbowX: facing * 46, elbowY: -162, handX: facing * 82, handY: -174 };
    }
    if (isMoving) {
      const a = Math.sin(walkPhase + (isRight ? Math.PI : 0)) * (isRunning ? 28 : 18);
      return { elbowX: s * 40 + a * 0.5, elbowY: -146, handX: s * 36 + a, handY: -112 };
    }
    // Natural expressive talking hands
    return {
      elbowX: s * 44,
      elbowY: -152,
      handX: s * (38 + (isSpeaking ? 10 : 0)),
      handY: -124 + talkWave - (isSpeaking && isRight ? 26 : 0),
    };
  };

  const drawArm = (isRight: boolean) => {
    const shX = isRight ? 33 : -33;
    const shY = -182;
    const tgt = getArmTargets(isRight);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 21;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(tgt.elbowX, tgt.elbowY);
    ctx.lineTo(tgt.handX, tgt.handY);
    ctx.stroke();

    ctx.strokeStyle = isRight ? member.outfit_color : shadeHex(member.outfit_color, 0.84);
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(tgt.elbowX, tgt.elbowY);
    ctx.lineTo(tgt.handX, tgt.handY);
    ctx.stroke();

    // Hand
    ctx.fillStyle = member.skin_tone;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(tgt.handX, tgt.handY, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const holdsProp = prop !== "none" && ((facing === 1 && isRight) || (facing === -1 && !isRight));
    if (holdsProp) {
      drawHandProp(ctx, prop, tgt.handX + facing * 6, tgt.handY - 8, t, 1.05);
    }
  };

  // Draw far arm behind, near arm in front
  drawArm(facing !== 1);
  drawArm(facing === 1);

  // ── Neck ──
  ctx.fillStyle = shadeHex(member.skin_tone, 0.9);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  roundRect(ctx, -11, -218, 22, 24, 5);
  ctx.fill();
  ctx.stroke();

  // ── Head, Hair, Expressive Eyes & LIVE Lip-Sync Mouth ──
  ctx.save();
  ctx.translate(0, -256);
  ctx.rotate(
    talkNod +
      (emotion === "thinking" ? 0.08 * facing : emotion === "sad" ? 0.09 : emotion === "happy" ? -0.04 : 0),
  );

  // Ponytail behind head
  if (member.hair_style === "ponytail") {
    ctx.fillStyle = member.hair_color;
    ctx.beginPath();
    ctx.ellipse(-facing * 42, -4 + Math.sin(t * 2.4) * 3, 18, 30, facing * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Ears
  ctx.fillStyle = member.skin_tone;
  ctx.beginPath();
  ctx.arc(-40, 2, 9, 0, Math.PI * 2);
  ctx.arc(40, 2, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Face shape (rounded anime jawline)
  ctx.fillStyle = member.skin_tone;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-40, -14);
  ctx.bezierCurveTo(-42, 24, -22, 42, 0, 44);
  ctx.bezierCurveTo(22, 42, 42, 24, 40, -14);
  ctx.bezierCurveTo(40, -46, 22, -52, 0, -52);
  ctx.bezierCurveTo(-22, -52, -40, -46, -40, -14);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cel-shade face contour + warm cheek blush
  ctx.save();
  ctx.clip();
  ctx.fillStyle = shadeHex(member.skin_tone, 0.88);
  ctx.fillRect(facing === 1 ? -44 : 18, -56, 26, 108);
  // Subtle directional rim highlight
  ctx.strokeStyle = rgbaHex(grade.rimColor, 0.85);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(facing * 4, -8, 38, facing === 1 ? -0.9 : 2.3, facing === 1 ? 0.5 : 3.9);
  ctx.stroke();
  // Warm cheek tint on happy/smirk
  if (emotion === "happy" || emotion === "smirk") {
    ctx.fillStyle = "rgba(235, 115, 98, 0.25)";
    ctx.beginPath();
    ctx.ellipse(-18, 12, 9, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(22, 12, 9, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // ── Expressive Anime/Film Eyes with Gaze Tracking ──
  const eyeShift = facing * 6 + Math.max(-4, Math.min(4, lookAtOffsetX));
  const eyeY = -6;
  const blink = emotion !== "shocked" && Math.sin(t * 2.0 + member.name.length) > 0.965;

  const drawEye = (ex: number) => {
    if (blink) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(ex - 9, eyeY + 2);
      ctx.quadraticCurveTo(ex, eyeY + 6, ex + 9, eyeY + 2);
      ctx.stroke();
      return;
    }
    if (emotion === "happy") {
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.arc(ex, eyeY + 4, 9, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      return;
    }
    const rH = emotion === "shocked" ? 11.5 : 8.5;
    // Sclera
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 9.5, rH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Iris + Pupil tracking gaze
    const px = ex + facing * 2.4 + Math.max(-2, Math.min(2, lookAtOffsetX * 0.4));
    ctx.fillStyle = member.eye_color;
    ctx.beginPath();
    ctx.ellipse(px, eyeY + 0.5, 4.8, emotion === "shocked" ? 4.2 : 6.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0e0c0c";
    ctx.beginPath();
    ctx.arc(px, eyeY + 0.5, emotion === "shocked" ? 2.1 : 3.0, 0, Math.PI * 2);
    ctx.fill();
    // Glossy specular eye catchlight
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(px - 1.8, eyeY - 2.2, 1.9, 0, Math.PI * 2);
    ctx.fill();

    // Crisp upper eyelid/lash line
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 1.5, 10.5, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  };

  drawEye(-16 + eyeShift);
  drawEye(18 + eyeShift);

  // Expressive Eyebrows
  ctx.strokeStyle = member.hair_color;
  ctx.lineWidth = 4;
  const drawBrow = (bx: number, side: -1 | 1) => {
    ctx.beginPath();
    if (emotion === "angry") {
      ctx.moveTo(bx - 10, eyeY - 19 + (side === -1 ? -3 : 4));
      ctx.lineTo(bx + 10, eyeY - 19 + (side === -1 ? 4 : -3));
    } else if (emotion === "worried" || emotion === "sad") {
      ctx.moveTo(bx - 10, eyeY - 18 + (side === -1 ? 4 : -3));
      ctx.lineTo(bx + 10, eyeY - 18 + (side === -1 ? -3 : 4));
    } else if (emotion === "shocked") {
      ctx.moveTo(bx - 10, eyeY - 25);
      ctx.quadraticCurveTo(bx, eyeY - 31, bx + 10, eyeY - 25);
    } else if (emotion === "thinking" && side === 1) {
      ctx.moveTo(bx - 9, eyeY - 23);
      ctx.quadraticCurveTo(bx, eyeY - 28, bx + 10, eyeY - 21);
    } else {
      ctx.moveTo(bx - 9, eyeY - 18);
      ctx.quadraticCurveTo(bx, eyeY - 22, bx + 9, eyeY - 18);
    }
    ctx.stroke();
  };
  drawBrow(-16 + eyeShift, -1);
  drawBrow(18 + eyeShift, 1);

  // Glasses
  if (member.glasses) {
    ctx.strokeStyle = "#1c1917";
    ctx.lineWidth = 2.6;
    roundRect(ctx, -28 + eyeShift, eyeY - 11, 24, 20, 5);
    ctx.stroke();
    roundRect(ctx, 6 + eyeShift, eyeY - 11, 24, 20, 5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-4 + eyeShift, eyeY - 2);
    ctx.lineTo(6 + eyeShift, eyeY - 2);
    ctx.stroke();
  }

  // Subtle nose bridge
  ctx.strokeStyle = shadeHex(member.skin_tone, 0.72);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(eyeShift, 2);
  ctx.lineTo(eyeShift + facing * 3, 10);
  ctx.lineTo(eyeShift, 11);
  ctx.stroke();

  // Beard / Mustache
  if (member.beard) {
    ctx.fillStyle = rgbaHex(member.hair_color, 0.45);
    ctx.beginPath();
    ctx.arc(0, 14, 34, 0.2, Math.PI - 0.2);
    ctx.fill();
  }
  if (member.mustache) {
    ctx.fillStyle = member.hair_color;
    ctx.beginPath();
    ctx.moveTo(eyeShift, 17);
    ctx.quadraticCurveTo(eyeShift - 11, 13, eyeShift - 16, 22);
    ctx.quadraticCurveTo(eyeShift - 6, 23, eyeShift, 20);
    ctx.quadraticCurveTo(eyeShift + 6, 23, eyeShift + 16, 22);
    ctx.quadraticCurveTo(eyeShift + 11, 13, eyeShift, 17);
    ctx.fill();
  }

  // ── Multi-Shape Viseme + LIVE Audio Lip-Sync Mouth ──
  const mX = eyeShift;
  const mY = 26;
  const openAmt = isSpeaking ? clamp01(lipOpen) : 0;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;

  if (emotion === "shocked") {
    ctx.fillStyle = "#6e2324";
    ctx.beginPath();
    ctx.ellipse(mX, mY + 1, 9, 10 + openAmt * 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isSpeaking && viseme === "round_o" && openAmt > 0.08) {
    // Rounded O / U / W vowel shape
    const rX = 5.5 + openAmt * 2.5;
    const rY = 6.5 + openAmt * 4.5;
    ctx.fillStyle = "#6e2324";
    ctx.beginPath();
    ctx.ellipse(mX, mY + 2, rX, rY, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (isSpeaking && viseme === "teeth_fv" && openAmt > 0.08) {
    // Crisp F / V / S / T consonant shape with visible teeth line
    const mW = 12.5;
    const mH = 4.2 + openAmt * 3;
    ctx.fillStyle = "#7a2526";
    roundRect(ctx, mX - mW, mY - mH / 2 + 1, mW * 2, mH, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mX - mW + 2, mY - mH / 2 + 2, (mW - 2) * 2, Math.max(2.5, mH * 0.62));
  } else if (isSpeaking && viseme === "smile_e" && openAmt > 0.08) {
    // Wide E / I / Y vowel shape
    const mW = 13.5 + openAmt * 2.5;
    const mH = 4.5 + openAmt * 6.5;
    ctx.fillStyle = "#7a2526";
    ctx.beginPath();
    ctx.ellipse(mX, mY + 1, mW, mH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mX - mW * 0.72, mY - mH + 2, mW * 1.44, 3.6);
  } else if (openAmt > 0.14) {
    // Open A / O syllable shape
    const mH = 4 + openAmt * 11;
    const mW = emotion === "happy" ? 13 : 10 + openAmt * 3;
    ctx.fillStyle = "#7a2526";
    ctx.beginPath();
    ctx.ellipse(mX, mY + 1, mW, mH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Upper teeth + tongue hint for true anime lip-sync polish
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mX - mW * 0.68, mY - mH + 2, mW * 1.36, 3.8);
    if (mH > 8) {
      ctx.fillStyle = "#d96d6d";
      ctx.beginPath();
      ctx.ellipse(mX, mY + mH * 0.45, mW * 0.55, mH * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (emotion === "happy") {
    ctx.beginPath();
    ctx.arc(mX, mY - 4, 12, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else if (emotion === "smirk") {
    ctx.beginPath();
    ctx.moveTo(mX - 9, mY + 1);
    ctx.quadraticCurveTo(mX + 2, mY + 4, mX + 12, mY - 4);
    ctx.stroke();
  } else if (emotion === "angry") {
    ctx.fillStyle = "#ffffff";
    roundRect(ctx, mX - 10, mY - 4, 20, 8, 2);
    ctx.fill();
    ctx.stroke();
  } else if (emotion === "sad" || emotion === "worried") {
    ctx.beginPath();
    ctx.arc(mX, mY + 8, 9, Math.PI + 0.35, -0.35);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(mX - 8, mY);
    ctx.lineTo(mX + 8, mY);
    ctx.stroke();
  }

  // ── Stylized Hair / Headwear Front Layer ──
  ctx.fillStyle = member.hair_color;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.2;
  if (member.hair_style === "turban") {
    ctx.fillStyle = member.accent_color;
    ctx.beginPath();
    ctx.ellipse(0, -34, 48, 28, -0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, -28, 40, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.fillStyle = "#f4c54e";
    ctx.beginPath();
    ctx.arc(facing * 6, -42, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (member.hair_style === "cap") {
    ctx.fillStyle = member.accent_color;
    ctx.beginPath();
    ctx.arc(0, -22, 43, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(facing * 8, -22);
    ctx.lineTo(facing * 56, -15);
    ctx.lineTo(facing * 28, -8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (member.hair_style === "hijab_dupatta") {
    ctx.fillStyle = member.accent_color;
    ctx.beginPath();
    ctx.arc(0, -10, 48, Math.PI * 0.78, Math.PI * 2.22);
    ctx.lineTo(44, 34);
    ctx.lineTo(28, 34);
    ctx.quadraticCurveTo(38, -2, 34, -22);
    ctx.quadraticCurveTo(0, -40, -34, -22);
    ctx.quadraticCurveTo(-38, -2, -28, 34);
    ctx.lineTo(-44, 34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (member.hair_style === "short_spiky") {
    ctx.beginPath();
    ctx.moveTo(-42, -16);
    ctx.lineTo(-34, -52);
    ctx.lineTo(-14, -44);
    ctx.lineTo(0, -60);
    ctx.lineTo(18, -46);
    ctx.lineTo(36, -54);
    ctx.lineTo(42, -14);
    ctx.quadraticCurveTo(22, -32, -42, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (member.hair_style === "bob_cut") {
    ctx.beginPath();
    ctx.arc(0, -14, 46, Math.PI * 0.9, Math.PI * 2.1);
    ctx.lineTo(46, 28);
    ctx.lineTo(32, 18);
    ctx.lineTo(32, -22);
    ctx.quadraticCurveTo(0, -36, -32, -22);
    ctx.lineTo(-32, 18);
    ctx.lineTo(-46, 28);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // slick_part / long_wavy / ponytail crown
    ctx.beginPath();
    ctx.moveTo(-42, -12);
    ctx.bezierCurveTo(-44, -56, 44, -56, 42, -12);
    ctx.quadraticCurveTo(10, -36, -24, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

// ── Atmosphere & Accent FX ────────────────────────────────────────────

function drawAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  atmo: DirectorAtmosphere,
  t: number,
  seed: number,
) {
  if (atmo === "none") return;
  const rand = seededRand(seed);
  ctx.save();

  if (atmo === "rain") {
    ctx.strokeStyle = "rgba(218, 236, 255, 0.44)";
    ctx.lineWidth = Math.max(1.2, w / 640);
    ctx.beginPath();
    for (let i = 0; i < 85; i++) {
      const rx = rand() * w;
      const ry = rand() * h;
      const speed = 460 + rand() * 340;
      const len = 22 + rand() * 26;
      const x = (rx - t * speed * 0.2 + w * 10) % w;
      const y = (ry + t * speed) % h;
      ctx.moveTo(x, y);
      ctx.lineTo(x - len * 0.2, y + len);
    }
    ctx.stroke();
    // Subtle ground rain ripples
    ctx.strokeStyle = "rgba(218,236,255,0.3)";
    for (let i = 0; i < 8; i++) {
      const phase = (t * 2.1 + i * 0.37) % 1;
      const rx = w * (0.1 + i * 0.11);
      const ry = h * (0.78 + (i % 3) * 0.05);
      ctx.beginPath();
      ctx.ellipse(rx, ry, 6 + phase * 26, 2 + phase * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (atmo === "snow") {
    ctx.fillStyle = "rgba(255,255,255,0.82)";
    for (let i = 0; i < 55; i++) {
      const x = (rand() * w + Math.sin(t * 0.9 + i) * 28 + w * 4) % w;
      const y = (rand() * h + t * (48 + rand() * 44)) % h;
      ctx.beginPath();
      ctx.arc(x, y, 2 + rand() * 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (atmo === "steam") {
    for (let i = 0; i < 14; i++) {
      const p = (t * 0.26 + i * 0.19) % 1;
      const x = w * (0.1 + rand() * 0.8) + Math.sin(t * 1.4 + i) * 26;
      const y = h * (0.85 - p * 0.55);
      const r = 24 + p * 60;
      const g = ctx.createRadialGradient(x, y, 4, x, y, r);
      g.addColorStop(0, `rgba(255,248,235,${(0.16 * (1 - p)).toFixed(3)})`);
      g.addColorStop(1, "rgba(255,248,235,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (atmo === "fireflies") {
    for (let i = 0; i < 24; i++) {
      const x = (rand() * w + Math.sin(t * (0.7 + rand() * 0.6) + i) * 40 + w * 4) % w;
      const y = (rand() * h * 0.82 + Math.cos(t * 0.8 + i * 1.4) * 28 + h) % h;
      const glow = 0.25 + 0.75 * Math.pow(Math.max(0, Math.sin(t * 2.2 + i * 1.7)), 2);
      const rg = ctx.createRadialGradient(x, y, 1, x, y, 16);
      rg.addColorStop(0, `rgba(255,245,155,${glow.toFixed(2)})`);
      rg.addColorStop(1, "rgba(255,220,90,0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (atmo === "ember") {
    for (let i = 0; i < 34; i++) {
      const x = (rand() * w + Math.sin(t * 1.8 + i) * 22 + w * 4) % w;
      const y = (rand() * h - t * (55 + rand() * 65) + h * 10) % h;
      const a = 0.35 + 0.6 * Math.abs(Math.sin(t * 3 + i));
      ctx.fillStyle = `rgba(255, 118, 48, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, 2 + rand() * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (atmo === "dust" || atmo === "sparkles") {
    for (let i = 0; i < 30; i++) {
      const x = (rand() * w + Math.sin(t * 0.6 + i) * 26 + w * 4) % w;
      const y = (rand() * h - t * (12 + rand() * 14) + h * 10) % h;
      const a = 0.2 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2 + i));
      if (atmo === "sparkles") {
        ctx.strokeStyle = `rgba(255,235,165,${a.toFixed(2)})`;
        ctx.lineWidth = 2;
        const s = 4 + a * 7;
        ctx.beginPath();
        ctx.moveTo(x - s, y);
        ctx.lineTo(x + s, y);
        ctx.moveTo(x, y - s);
        ctx.lineTo(x, y + s);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255,235,190,${(a * 0.6).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x, y, 1.5 + rand() * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (atmo === "scanlines") {
    ctx.fillStyle = "rgba(0, 22, 38, 0.14)";
    for (let y = 0; y < h; y += 5) ctx.fillRect(0, y, w, 1.5);
  }
  ctx.restore();
}

function drawAccentFx(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  fx: DirectorAccentFx,
  t: number,
  tNorm: number,
) {
  if (fx === "none") return;
  ctx.save();
  if (fx === "speed_lines") {
    ctx.strokeStyle = "rgba(255,255,255,0.42)";
    ctx.lineWidth = 3;
    const cx = w * 0.5;
    const cy = h * 0.44;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + t * 0.8;
      const r0 = Math.min(w, h) * (0.28 + ((t * 4 + i * 0.13) % 0.16));
      const r1 = Math.max(w, h) * 0.78;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
  } else if (fx === "impact_flash" && tNorm < 0.25) {
    ctx.fillStyle = `rgba(255,248,220,${(1 - tNorm / 0.25) * 0.65})`;
    ctx.fillRect(0, 0, w, h);
  } else if (fx === "lightning" && ((t * 2.2) % 3.4 < 0.18)) {
    ctx.fillStyle = "rgba(210, 236, 255, 0.32)";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(w * 0.68, 0);
    ctx.lineTo(w * 0.62, h * 0.22);
    ctx.lineTo(w * 0.7, h * 0.26);
    ctx.lineTo(w * 0.6, h * 0.52);
    ctx.stroke();
  } else if (fx === "question_mark" || fx === "idea_bulb") {
    const pop = easeOutBack(clamp01(tNorm / 0.28));
    const bx = w * 0.66;
    const by = h * 0.28 + Math.sin(t * 4) * 6;
    ctx.translate(bx, by);
    ctx.scale(pop, pop);
    ctx.fillStyle = fx === "idea_bulb" ? "#ffd65c" : "#fcfcfa";
    ctx.strokeStyle = "#191512";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#191512";
    ctx.font = "900 36px Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(fx === "idea_bulb" ? "!" : "?", 0, 2);
  } else if (fx === "heart_pop") {
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.6 + i * 0.28) % 1;
      ctx.globalAlpha = 1 - p;
      ctx.fillStyle = "#e84a5f";
      const hx = w * (0.35 + i * 0.1) + Math.sin(t * 3 + i) * 14;
      const hy = h * (0.48 - p * 0.24);
      ctx.font = "900 28px sans-serif";
      ctx.fillText("♥", hx, hy);
    }
  } else if (fx === "sparkle_burst") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + t * 0.5;
      const s = 10 + Math.sin(t * 5 + i) * 5;
      const sx = w * 0.5 + Math.cos(a) * Math.min(w, h) * 0.34;
      const sy = h * 0.4 + Math.sin(a) * Math.min(w, h) * 0.24;
      ctx.fillStyle = "#ffe27d";
      ctx.beginPath();
      ctx.arc(sx, sy, s * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ── Main Frame Renderer ───────────────────────────────────────────────

/** Computes a natural talking syllable envelope when no live Web Audio amplitude is passed */
export function estimateSyllableLipOpen(dialogue: string, localSec: number, durSec: number): number {
  if (!dialogue.trim() || durSec <= 0.2) return 0;
  const words = dialogue.trim().split(/\s+/).length;
  const talkWindow = clamp01(localSec / Math.max(0.4, durSec * 0.88));
  if (talkWindow >= 1) return 0;
  const syllableRate = Math.max(4.2, Math.min(8.5, (words / Math.max(1, durSec)) * 2.9));
  const wave = Math.sin(localSec * syllableRate * Math.PI) * 0.5 + 0.5;
  const pauseGate = Math.sin(localSec * 1.9) > -0.62 ? 1 : 0.12;
  return clamp01(wave * pauseGate * 0.92);
}

function wordToViseme(word: string, progress: number): MouthViseme {
  const clean = word.toLowerCase().replace(/[^a-z\u0900-\u097f\u0a80-\u0aff]/g, "");
  if (!clean) return "closed";
  const idx = Math.min(clean.length - 1, Math.max(0, Math.floor(progress * clean.length)));
  const ch = clean[idx];
  if ("bmpमपबभ".includes(ch)) return "closed";
  if ("ouwoवओऔऊउઓઔઊઉ".includes(ch)) return "round_o";
  if ("eiyeइईएऐઈએઐ".includes(ch)) return "smile_e";
  if ("fvsztdthफवसतथदध".includes(ch)) return "teeth_fv";
  return "wide_a";
}

function getActiveWordAndViseme(
  shot: DirectorShot,
  localSec: number,
): { activeIndex: number; viseme: MouthViseme; energy: number } {
  const timings = shot.word_timings;
  if (!timings || timings.length === 0) {
    return { activeIndex: -1, viseme: "wide_a", energy: 0 };
  }
  for (let i = 0; i < timings.length; i++) {
    const wt = timings[i];
    const start = wt.start_sec;
    const end = start + Math.max(0.06, wt.duration_sec);
    if (localSec >= start && localSec <= end) {
      const p = clamp01((localSec - start) / Math.max(0.06, end - start));
      // Smooth open/close arch inside each spoken word
      const energy = clamp01(Math.sin(p * Math.PI) * 0.95 + 0.12);
      return { activeIndex: i, viseme: wordToViseme(wt.word, p), energy };
    }
  }
  return { activeIndex: -1, viseme: "closed", energy: 0 };
}

// ── Illustrated 2D Webcomic Image Cache & Hand-Drawn Overlays ─────────

const _directorImageCache = new Map<string, HTMLImageElement>();
const _directorImageFailed = new Set<string>();

export function getCachedDirectorImage(url?: string | null): HTMLImageElement | null {
  if (!url) return null;
  const img = _directorImageCache.get(url);
  if (img && img.complete && img.naturalWidth > 0) return img;
  return null;
}

export function preloadDirectorImages(
  shots: DirectorShot[],
  onLoaded?: () => void,
  options?: { forceRetry?: boolean },
): void {
  if (typeof window === "undefined") return;
  for (const sh of shots) {
    const url = sh.image_url;
    if (!url) continue;
    if (options?.forceRetry) {
      _directorImageFailed.delete(url);
      _directorImageCache.delete(url);
    } else if (_directorImageCache.has(url) || _directorImageFailed.has(url)) {
      continue;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      _directorImageCache.set(url, img);
      onLoaded?.();
    };
    img.onerror = () => {
      _directorImageFailed.add(url);
    };
    img.src = url;
    _directorImageCache.set(url, img);
  }
}

export async function preloadDirectorImagesAsync(shots: DirectorShot[]): Promise<void> {
  if (typeof window === "undefined") return;
  const urls = Array.from(new Set(shots.map((s) => s.image_url).filter((u): u is string => Boolean(u))));
  await Promise.all(
    urls.map(
      (url) =>
        new Promise<void>((resolve) => {
          const existing = _directorImageCache.get(url);
          if (existing && existing.complete && existing.naturalWidth > 0) {
            resolve();
            return;
          }
          if (_directorImageFailed.has(url)) {
            resolve();
            return;
          }
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            _directorImageCache.set(url, img);
            resolve();
          };
          img.onerror = () => {
            _directorImageFailed.add(url);
            resolve();
          };
          img.src = url;
          _directorImageCache.set(url, img);
        }),
    ),
  );
}

function drawFourPointStarInk(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = "#1e222a";
  ctx.lineWidth = Math.max(1.5, size * 0.14);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? size : size * 0.28;
    const angle = (i * Math.PI) / 4;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawComicScrollBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  time: number,
) {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = `800 ${fontSize}px Inter, system-ui, sans-serif`;
  const lines = wrapText(ctx, text.toUpperCase(), maxWidth - 52).slice(0, 2);
  const lh = fontSize * 1.18;
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width), 160);
  const boxW = Math.min(maxWidth, textW + 52);
  const boxH = lines.length * lh + 22;
  const x = cx - boxW / 2;

  // Scroll side curls
  ctx.fillStyle = "#d9a63a";
  ctx.strokeStyle = "#1e222a";
  ctx.lineWidth = 3.2;
  roundRect(ctx, x - 11, y + 6, 16, boxH - 12, 7);
  ctx.fill();
  ctx.stroke();
  roundRect(ctx, x + boxW - 5, y + 6, 16, boxH - 12, 7);
  ctx.fill();
  ctx.stroke();

  ctx.shadowColor = "rgba(30,34,42,0.18)";
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = "#f7cf6a";
  roundRect(ctx, x, y, boxW, boxH, 10);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#1e222a";
  ctx.lineWidth = 3.6;
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = 1.4;
  roundRect(ctx, x + 4, y + 4, boxW - 8, boxH - 8, 7);
  ctx.stroke();

  ctx.fillStyle = "#1e222a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, cx, y + 11 + lh * (i + 0.5));
  });

  drawFourPointStarInk(ctx, x - 12, y - 3, 10 + Math.sin(time * 5) * 2, "#ffe169");
  drawFourPointStarInk(ctx, x + boxW + 12, y + boxH + 1, 8 + Math.cos(time * 5.3) * 2, "#ffe169");
  ctx.restore();
}

function drawComicStampSlam(
  ctx: CanvasRenderingContext2D,
  text: string,
  tone: "red" | "gold" | "green",
  cx: number,
  cy: number,
  maxWidth: number,
  tNorm: number,
) {
  if (!text.trim() || tNorm < 0.1) return;
  const local = Math.min(1, (tNorm - 0.1) / 0.16);
  const scale = local < 1 ? 1.85 - 0.9 * Math.sin((local * Math.PI) / 2) : 1.0;
  const palette =
    tone === "green"
      ? { fg: "#14633a", bg: "rgba(20,99,58,0.12)" }
      : tone === "gold"
        ? { fg: "#9a6006", bg: "rgba(234,179,8,0.18)" }
        : { fg: "#b91c1c", bg: "rgba(185,28,28,0.12)" };

  ctx.save();
  ctx.globalAlpha = Math.min(1, local * 1.6);
  ctx.translate(cx, cy);
  ctx.rotate(-0.11);
  ctx.scale(scale, scale);

  if (tone === "red") {
    ctx.strokeStyle = palette.fg;
    ctx.lineWidth = 5.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-12, -52);
    ctx.lineTo(12, -28);
    ctx.moveTo(12, -52);
    ctx.lineTo(-12, -28);
    ctx.stroke();
  }

  const fontSz = Math.max(20, Math.min(34, maxWidth * 0.052));
  ctx.font = `900 ${fontSz}px Inter, system-ui, sans-serif`;
  const lines = wrapText(ctx, text.toUpperCase(), maxWidth * 0.62).slice(0, 2);
  const lh = fontSz * 1.15;
  const sw = Math.max(...lines.map((l) => ctx.measureText(l).width), 148) + 38;
  const sh = lines.length * lh + 22;

  ctx.fillStyle = palette.bg;
  roundRect(ctx, -sw / 2, -sh / 2, sw, sh, 8);
  ctx.fill();
  ctx.strokeStyle = palette.fg;
  ctx.lineWidth = 4.6;
  ctx.stroke();
  ctx.lineWidth = 1.8;
  roundRect(ctx, -sw / 2 + 6, -sh / 2 + 6, sw - 12, sh - 12, 4);
  ctx.stroke();

  ctx.fillStyle = palette.fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, 0, -sh / 2 + 11 + lh * (i + 0.5));
  });
  ctx.restore();
}

function drawComicSpeechBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
) {
  if (!text.trim()) return;
  ctx.save();
  ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
  const lines = wrapText(ctx, text, maxWidth - 36).slice(0, 2);
  const lh = fontSize * 1.24;
  const bw = Math.min(maxWidth, Math.max(...lines.map((l) => ctx.measureText(l).width), 96) + 34);
  const bh = lines.length * lh + 20;

  ctx.shadowColor = "rgba(30,34,42,0.14)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = "#fffdf8";
  roundRect(ctx, x, y, bw, bh, 16);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = "#1e222a";
  ctx.lineWidth = 3;
  ctx.stroke();

  // Tail triangle
  ctx.fillStyle = "#fffdf8";
  ctx.beginPath();
  ctx.moveTo(x + 26, y + bh - 2);
  ctx.lineTo(x + 14, y + bh + 14);
  ctx.lineTo(x + 42, y + bh - 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#1e222a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x + 26, y + bh);
  ctx.lineTo(x + 14, y + bh + 14);
  ctx.lineTo(x + 42, y + bh);
  ctx.stroke();

  ctx.fillStyle = "#1e222a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    ctx.fillText(line, x + bw / 2, y + 10 + lh * (i + 0.5));
  });
  ctx.restore();
}

function drawComicMetricBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fontSize: number,
  time: number,
) {
  if (!text.trim()) return;
  const pop = 1 + Math.sin(time * 4.5) * 0.035;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);
  ctx.rotate(0.06);
  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  const bw = Math.max(58, ctx.measureText(text).width + 30);
  const bh = fontSize + 20;
  ctx.fillStyle = "#e14817";
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 999);
  ctx.fill();
  ctx.strokeStyle = "#1e222a";
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

function drawComicOverlayFx(
  ctx: CanvasRenderingContext2D,
  effect: DirectorShot["overlay_effect"],
  x: number,
  y: number,
  w: number,
  h: number,
  tNorm: number,
  time: number,
) {
  if (!effect || effect === "none") return;
  if (effect === "dust_puff") {
    const fade = Math.max(0, 1 - tNorm * 0.85);
    ctx.save();
    ctx.globalAlpha = 0.88 * fade;
    const puffs = [
      [x + w * 0.16, y + h * 0.8, 30],
      [x + w * 0.23, y + h * 0.84, 21],
      [x + w * 0.84, y + h * 0.78, 30],
      [x + w * 0.76, y + h * 0.83, 21],
    ];
    for (const [px, py, baseR] of puffs) {
      ctx.fillStyle = "#faf8f2";
      ctx.strokeStyle = "#1e222a";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(px, py - tNorm * 22, baseR * (0.72 + tNorm * 0.65), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  } else if (effect === "sparkles") {
    const stars = [
      [x + w * 0.1, y + h * 0.2, 14],
      [x + w * 0.9, y + h * 0.19, 16],
      [x + w * 0.88, y + h * 0.74, 13],
      [x + w * 0.12, y + h * 0.72, 11],
    ];
    stars.forEach(([sx, sy, sz], idx) => {
      const pulse = 0.68 + 0.34 * Math.sin(time * 5.2 + idx * 1.7);
      drawFourPointStarInk(ctx, sx, sy, sz * pulse, idx % 2 === 0 ? "#ffda55" : "#fffdf6");
    });
  } else if (effect === "dizzy") {
    for (let i = 0; i < 3; i++) {
      const a = time * 4 + (i * Math.PI * 2) / 3;
      const sx = x + w * 0.5 + Math.cos(a) * w * 0.14;
      const sy = y + h * 0.2 + Math.sin(a) * 16;
      drawFourPointStarInk(ctx, sx, sy, 10, "#ffda55");
    }
  }
}

function drawLiveLipSyncBadge(
  ctx: CanvasRenderingContext2D,
  member: DirectorCastMember,
  x: number,
  y: number,
  lipOpen: number,
  isSpeaking: boolean,
  scale: number,
) {
  ctx.save();
  const label = member.name.toUpperCase().slice(0, 18);
  const fontPx = Math.round(13 * scale);
  ctx.font = `800 ${fontPx}px monospace`;
  const textW = ctx.measureText(label).width;
  const pillW = Math.round(textW + 58 * scale);
  const pillH = Math.round(30 * scale);

  ctx.fillStyle = "rgba(17, 17, 16, 0.88)";
  roundRect(ctx, x, y, pillW, pillH, 999);
  ctx.fill();

  // Accent dot
  ctx.fillStyle = isSpeaking ? "#e14817" : "#6b7280";
  ctx.beginPath();
  ctx.arc(x + 14 * scale, y + pillH / 2, 4 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Crisp speaker name
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + 24 * scale, y + pillH / 2 + 0.5);

  // Live audio-driven 4-bar waveform
  const barsX = x + 30 * scale + textW;
  for (let i = 0; i < 4; i++) {
    const hFactor = isSpeaking ? Math.max(0.28, Math.min(1, lipOpen * (0.72 + ((i * 37) % 10) / 14))) : 0.16;
    const bh = (3 + hFactor * 12) * scale;
    ctx.fillStyle = isSpeaking ? "#f7cf6a" : "rgba(255,255,255,0.35)";
    roundRect(ctx, barsX + i * 5.5 * scale, y + pillH / 2 - bh / 2, 3.2 * scale, bh, 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawStoryContextProps(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  floorY: number,
  shot: DirectorShot,
  t: number,
) {
  const hay = `${shot.scene_context || ""} ${shot.dialogue || ""} ${shot.visual_prompt || ""} ${(shot.story_props || []).join(" ")}`.toLowerCase();
  const isFoodStall = /\b(chole|bhature|bhatura|kadhai|karahi|fry|frying|oil|stall|cart|plate|onion|curry|spicy|snack|food|cook|chef|kitchen|chai|tea|coffee|bakery|bread|dough|flour|pan|wok)\b/.test(hay);
  const isMathStudy = /\b(math|mathematics|calculus|equation|algebra|formula|ratio|number|calculate|calculation|journal|university|professor|teacher|class|exam|test|book|study)\b/.test(hay);
  const isMoneyShop = /\b(rupee|rs|money|cash|bill|price|tax|profit|change|coin|counter|shop|market|customer|₹|\$)\b/.test(hay);
  const isSciFi = /\b(space|spaceship|orbit|lab|hologram|robot|sensor|signal|portal|cyber|screen|console)\b/.test(hay);
  const isFantasyMystery = /\b(lantern|compass|map|key|sword|castle|dragon|scroll|clue|secret|diary|letter|magic)\b/.test(hay);

  const unit = Math.min(w, h) / 720;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // 1. Cooking / street-food stall props (kadhai/wok + rising steam + puffed flatbread + curry bowl + plates)
  if (isFoodStall) {
    const tableX = w * 0.5;
    const tableY = floorY - 56 * unit;
    const tw = 216 * unit;
    const th = 62 * unit;

    // Wooden cart counter table
    ctx.fillStyle = "#b57449";
    ctx.strokeStyle = "#1e222a";
    ctx.lineWidth = 3 * unit;
    roundRect(ctx, tableX - tw / 2, tableY, tw, th, 8 * unit);
    ctx.fill();
    ctx.stroke();

    // Counter top slab
    ctx.fillStyle = "#e8c499";
    roundRect(ctx, tableX - tw / 2 - 8 * unit, tableY - 10 * unit, tw + 16 * unit, 14 * unit, 6 * unit);
    ctx.fill();
    ctx.stroke();

    // Sizzling iron wok (kadhai) on left side of counter
    const wokX = tableX - 48 * unit;
    const wokY = tableY - 12 * unit;
    ctx.fillStyle = "#3a3f47";
    ctx.beginPath();
    ctx.arc(wokX, wokY - 10 * unit, 34 * unit, 0.05 * Math.PI, 0.95 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Golden oil surface
    ctx.fillStyle = "#f2b84b";
    ctx.beginPath();
    ctx.ellipse(wokX, wokY - 10 * unit, 31 * unit, 8 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Puffed golden flatbread / bhatura rising from oil
    const puffY = wokY - 16 * unit - Math.sin(t * 2.8) * 3 * unit;
    ctx.fillStyle = "#f6d591";
    ctx.beginPath();
    ctx.ellipse(wokX, puffY, 20 * unit, 12 * unit, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Handles
    ctx.lineWidth = 3.5 * unit;
    ctx.beginPath();
    ctx.arc(wokX - 35 * unit, wokY - 10 * unit, 6 * unit, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wokX + 35 * unit, wokY - 10 * unit, 6 * unit, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();

    // Animated steam wisps
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 2.6 * unit;
    for (let i = 0; i < 3; i++) {
      const sy = ((t * 28 + i * 18) % 44) * unit;
      const sx = wokX + (i - 1) * 14 * unit;
      ctx.globalAlpha = Math.max(0, 1 - sy / (44 * unit));
      ctx.beginPath();
      ctx.moveTo(sx, wokY - 28 * unit - sy);
      ctx.quadraticCurveTo(sx + 8 * unit, wokY - 40 * unit - sy, sx, wokY - 52 * unit - sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Plate of spicy curry / chole + onion garnish on right side
    const plateX = tableX + 48 * unit;
    const plateY = tableY - 12 * unit;
    ctx.fillStyle = "#e5e7eb";
    ctx.strokeStyle = "#1e222a";
    ctx.lineWidth = 2.6 * unit;
    ctx.beginPath();
    ctx.ellipse(plateX, plateY, 30 * unit, 8 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Curry bowl
    ctx.fillStyle = "#c95b2b";
    ctx.beginPath();
    ctx.ellipse(plateX - 8 * unit, plateY - 4 * unit, 16 * unit, 9 * unit, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Puffed side bread
    ctx.fillStyle = "#f2c879";
    ctx.beginPath();
    ctx.ellipse(plateX + 12 * unit, plateY - 6 * unit, 13 * unit, 8 * unit, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Green cilantro + onion dots
    ctx.fillStyle = "#3f8f4e";
    ctx.beginPath();
    ctx.arc(plateX - 8 * unit, plateY - 6 * unit, 2.5 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e8d5e5";
    ctx.beginPath();
    ctx.arc(plateX - 13 * unit, plateY - 3 * unit, 2.5 * unit, 0, Math.PI * 2);
    ctx.fill();

    // Small stack of extra steel plates on counter edge
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = "#d1d5db";
      ctx.strokeStyle = "#1e222a";
      ctx.lineWidth = 1.8 * unit;
      roundRect(ctx, tableX + tw / 2 - 28 * unit, tableY - 14 * unit - i * 5 * unit, 24 * unit, 5 * unit, 2 * unit);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 2. Math / study / academic props (floating slate chalkboard with math symbols + stack of books)
  if (isMathStudy) {
    const bx = w * 0.72;
    const by = h * 0.23;
    const bw = 152 * unit;
    const bh = 96 * unit;
    ctx.fillStyle = "#1f4a3b";
    ctx.strokeStyle = "#8c5a32";
    ctx.lineWidth = 6 * unit;
    roundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 8 * unit);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,253,245,0.92)";
    ctx.font = `700 ${Math.round(18 * unit)}px "Courier New", monospace`;
    ctx.textAlign = "center";
    ctx.fillText("∑ x² + π", bx, by - 12 * unit);
    ctx.font = `700 ${Math.round(15 * unit)}px "Courier New", monospace`;
    ctx.fillText("43 × 30 = ?", bx, by + 18 * unit);
  }

  // 3. Money / shop props (floating crisp bills + gold coins)
  if (isMoneyShop) {
    const mx = w * 0.16;
    const my = h * 0.34;
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(mx + i * 16 * unit, my + Math.sin(t * 2.4 + i) * 5 * unit);
      ctx.rotate(-0.18 + i * 0.22);
      ctx.fillStyle = "#67a37c";
      ctx.strokeStyle = "#1e222a";
      ctx.lineWidth = 2.4 * unit;
      roundRect(ctx, -20 * unit, -11 * unit, 40 * unit, 22 * unit, 3 * unit);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#e8f5ec";
      ctx.beginPath();
      ctx.arc(0, 0, 5.5 * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // 4. Sci-fi / lab hologram ring
  if (isSciFi) {
    const hx = w * 0.5;
    const hy = h * 0.3;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.78)";
    ctx.lineWidth = 2.5 * unit;
    ctx.beginPath();
    ctx.arc(hx, hy, (38 + Math.sin(t * 3) * 4) * unit, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(hx, hy, 56 * unit, 16 * unit, t * 0.6, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 5. Mystery / fantasy glowing lantern
  if (isFantasyMystery && !isFoodStall) {
    const lx = w * 0.16;
    const ly = h * 0.36;
    ctx.fillStyle = "rgba(255, 214, 102, 0.25)";
    ctx.beginPath();
    ctx.arc(lx, ly, 42 * unit, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f7cf6a";
    ctx.strokeStyle = "#1e222a";
    ctx.lineWidth = 2.6 * unit;
    roundRect(ctx, lx - 12 * unit, ly - 16 * unit, 24 * unit, 32 * unit, 6 * unit);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

export function renderDirectorFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  shot: DirectorShot,
  cast: DirectorCastMember[],
  localSec: number,
  options?: {
    liveLipOpen?: number; // 0..1 from Web Audio AnalyserNode
    showSubtitles?: boolean;
  },
) {
  const dur = Math.max(1.5, shot.duration_sec);
  const tNorm = clamp01(localSec / dur);
  const eased = easeInOutCubic(tNorm);
  const grade = getLightingGrade(shot.time_of_day);
  const isPortrait = h > w * 1.1;

  const lead = cast.find((c) => c.role === "lead") ?? cast[0];
  const other = cast.find((c) => c.role === "other") ?? cast[1] ?? lead;

  // Live audio lip energy (shared by both illustrated & procedural renderers)
  const speakingLead = shot.speaker_role === "lead" || shot.speaker_role === "narrator";
  const speakingOther = shot.speaker_role === "other";
  const timedWord = getActiveWordAndViseme(shot, localSec);
  const lipLevel =
    typeof options?.liveLipOpen === "number"
      ? shot.word_timings && shot.word_timings.length > 0
        ? Math.max(options.liveLipOpen * 0.72, timedWord.energy * 0.92)
        : options.liveLipOpen
      : shot.word_timings && shot.word_timings.length > 0
        ? timedWord.energy
        : estimateSyllableLipOpen(shot.dialogue, localSec, dur);
  const activeViseme: MouthViseme =
    shot.word_timings && shot.word_timings.length > 0 ? timedWord.viseme : "wide_a";
  const activeSpeakerMember = speakingOther ? other : lead;

  // ── ILLUSTRATED 2D WEBCOMIC MODE (when story-matched artwork is loaded) ──
  const artImg = getCachedDirectorImage(shot.image_url);
  if (artImg) {
    ctx.save();
    // Clean warm paper background matching minimalist webcomic style
    ctx.fillStyle = "#faf8f2";
    ctx.fillRect(0, 0, w, h);

    const pad = Math.round(Math.min(w, h) * 0.032);
    const hasBanner = Boolean(shot.banner_text?.trim());
    const topReserve = hasBanner ? Math.round(h * (isPortrait ? 0.125 : 0.145)) : pad;
    const subReserve = options?.showSubtitles !== false && shot.dialogue?.trim() ? Math.round(h * (isPortrait ? 0.175 : 0.195)) : pad;
    const panelX = pad;
    const panelY = topReserve;
    const panelW = w - pad * 2;
    const panelH = Math.max(120, h - topReserve - subReserve);

    const shakeX = shot.overlay_effect === "shake" ? Math.sin(localSec * 36) * 4 * (1 - tNorm * 0.6) : 0;
    const shakeY = shot.overlay_effect === "shake" ? Math.cos(localSec * 31) * 3 * (1 - tNorm * 0.6) : 0;

    // Subtle crisp drop shadow under comic frame
    ctx.fillStyle = "rgba(30,34,42,0.08)";
    roundRect(ctx, panelX + 5 + shakeX, panelY + 6 + shakeY, panelW, panelH, 14);
    ctx.fill();

    // Clipped illustrated comic panel with smooth Ken Burns camera motion
    ctx.save();
    roundRect(ctx, panelX + shakeX, panelY + shakeY, panelW, panelH, 14);
    ctx.clip();
    ctx.fillStyle = "#fffdf9";
    ctx.fillRect(panelX + shakeX, panelY + shakeY, panelW, panelH);

    const imgRatio = artImg.naturalWidth / Math.max(1, artImg.naturalHeight);
    const boxRatio = panelW / Math.max(1, panelH);
    let drawW = panelW;
    let drawH = panelH;
    if (imgRatio > boxRatio) {
      drawH = panelH;
      drawW = panelH * imgRatio;
    } else {
      drawW = panelW;
      drawH = panelW / imgRatio;
    }
    let scale = 1.03;
    let tx = 0;
    let ty = 0;
    switch (shot.camera_motion) {
      case "push_in":
        scale = 1.0 + eased * 0.085;
        break;
      case "pull_out":
        scale = 1.09 - eased * 0.08;
        break;
      case "pan_left":
        scale = 1.08;
        tx = lerp(panelW * 0.03, -panelW * 0.03, eased);
        break;
      case "pan_right":
        scale = 1.08;
        tx = lerp(-panelW * 0.03, panelW * 0.03, eased);
        break;
      case "handheld":
        scale = 1.05;
        tx = Math.sin(localSec * 1.9) * 8;
        ty = Math.cos(localSec * 1.5) * 6;
        break;
      default:
        scale = 1.01 + eased * 0.03;
        break;
    }
    // Micro breathing energy on active speech peaks
    scale += lipLevel * 0.008;
    const fw = drawW * scale;
    const fh = drawH * scale;
    const dx = panelX + shakeX + (panelW - fw) / 2 + tx;
    const dy = panelY + shakeY + (panelH - fh) / 2 + ty;
    ctx.drawImage(artImg, dx, dy, fw, fh);

    // Subtle atmosphere & comic FX inside panel
    drawComicOverlayFx(ctx, shot.overlay_effect, panelX, panelY, panelW, panelH, tNorm, localSec);
    if (shot.atmosphere === "rain" || shot.atmosphere === "sparkles" || shot.atmosphere === "fireflies" || shot.atmosphere === "snow" || shot.atmosphere === "ember") {
      drawAtmosphere(ctx, w, h, shot.atmosphere, localSec, shot.shot_number * 131 + 17);
    }
    ctx.restore();

    // Bold dark-ink comic border
    ctx.strokeStyle = "#1e222a";
    ctx.lineWidth = Math.max(3, Math.round(Math.min(w, h) * 0.0055));
    roundRect(ctx, panelX + shakeX, panelY + shakeY, panelW, panelH, 14);
    ctx.stroke();

    // Top scroll banner (hook / payoff)
    if (shot.banner_text?.trim()) {
      drawComicScrollBanner(
        ctx,
        shot.banner_text,
        w / 2,
        Math.round(h * 0.022),
        w - pad * 3,
        isPortrait ? 24 : 26,
        localSec,
      );
    }

    // Short punchy reaction bubble only (never repeat long dialogue already in subtitles!)
    const rawBubble = shot.speech_bubble?.trim() ?? "";
    const isDuplicateOfDialogue =
      rawBubble.length > 0 &&
      shot.dialogue?.toLowerCase().includes(rawBubble.toLowerCase().replace(/[!?.]+$/g, ""));
    if (rawBubble && rawBubble.length <= 28 && !isDuplicateOfDialogue) {
      drawComicSpeechBubble(
        ctx,
        rawBubble,
        panelX + Math.round(panelW * 0.04),
        panelY + Math.round(panelH * 0.055),
        Math.min(280, panelW * 0.38),
        isPortrait ? 18 : 20,
      );
    }

    // Floating metric callout badge
    if (shot.metric_text?.trim()) {
      drawComicMetricBadge(
        ctx,
        shot.metric_text,
        panelX + panelW - Math.round(panelW * 0.13),
        panelY + Math.round(panelH * 0.14),
        isPortrait ? 22 : 24,
        localSec,
      );
    }

    // Rubber stamp slam
    if (shot.stamp_text?.trim()) {
      drawComicStampSlam(
        ctx,
        shot.stamp_text,
        shot.stamp_tone || "red",
        panelX + panelW * 0.5,
        panelY + panelH * 0.46,
        panelW,
        tNorm,
      );
    }

    // Crisp speaker name & live voice waveform pill (never obscures art!)
    if (shot.speaker_role !== "narrator" && options?.showSubtitles !== false) {
      const badgeScale = Math.min(1.06, Math.max(0.78, Math.min(w, h) / 720));
      drawLiveLipSyncBadge(
        ctx,
        activeSpeakerMember,
        panelX + 14,
        panelY + panelH - Math.round(44 * badgeScale),
        lipLevel,
        lipLevel > 0.05,
        badgeScale,
      );
    }

    // Crisp editorial comic captions along bottom paper margin (NEVER silently truncate!)
    if (options?.showSubtitles !== false && shot.dialogue?.trim()) {
      const maxW = w - pad * 3;
      const activeWords = shot.word_timings;
      const subAreaH = h - (panelY + panelH);
      let fontSz = isPortrait ? 22 : 24;
      ctx.font = `700 ${fontSz}px Inter, system-ui, sans-serif`;

      if (activeWords && activeWords.length > 0 && timedWord.activeIndex >= 0) {
        const lh = fontSz * 1.24;
        const wrappedTokens: Array<Array<{ word: string; idx: number }>> = [];
        let curLine: Array<{ word: string; idx: number }> = [];
        let curWidth = 0;
        const spaceW = ctx.measureText(" ").width;
        activeWords.forEach((wt, idx) => {
          const ww = ctx.measureText(wt.word).width;
          if (curLine.length > 0 && curWidth + spaceW + ww > maxW) {
            wrappedTokens.push(curLine);
            curLine = [{ word: wt.word, idx }];
            curWidth = ww;
          } else {
            curWidth += (curLine.length > 0 ? spaceW : 0) + ww;
            curLine.push({ word: wt.word, idx });
          }
        });
        if (curLine.length > 0) wrappedTokens.push(curLine);
        const activeLineIdx = Math.max(
          0,
          wrappedTokens.findIndex((ln) => ln.some((tok) => tok.idx === timedWord.activeIndex)),
        );
        const winStart = Math.max(0, Math.min(wrappedTokens.length - 2, activeLineIdx));
        const visibleLines = wrappedTokens.slice(winStart, winStart + 2);
        const startY = panelY + panelH + Math.max(24, (subAreaH - visibleLines.length * lh) / 2 + fontSz * 0.72);
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        visibleLines.forEach((lineTokens, li) => {
          const ly = startY + li * lh;
          const totalW =
            lineTokens.reduce((a, tok) => a + ctx.measureText(tok.word).width, 0) +
            Math.max(0, lineTokens.length - 1) * spaceW;
          let xCur = w / 2 - totalW / 2;
          lineTokens.forEach((tok) => {
            const ww = ctx.measureText(tok.word).width;
            if (tok.idx === timedWord.activeIndex) {
              ctx.fillStyle = "#f7cf6a";
              roundRect(ctx, xCur - 5, ly - fontSz + 2, ww + 10, fontSz + 7, 6);
              ctx.fill();
            }
            ctx.fillStyle = tok.idx <= timedWord.activeIndex ? "#1e222a" : "rgba(30,34,42,0.42)";
            ctx.fillText(tok.word, xCur, ly);
            xCur += ww + spaceW;
          });
        });
      } else {
        // Fit full sentence cleanly across up to 3 lines, auto-shrinking font if needed.
        let lines = wrapText(ctx, shot.dialogue, maxW);
        while (lines.length > 3 && fontSz > 16) {
          fontSz -= 2;
          ctx.font = `700 ${fontSz}px Inter, system-ui, sans-serif`;
          lines = wrapText(ctx, shot.dialogue, maxW);
        }
        const lh = fontSz * 1.24;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "#1e222a";
        const centerY = panelY + panelH + subAreaH / 2;
        lines.forEach((line, i) => {
          ctx.fillText(line, w / 2, centerY + (i - (lines.length - 1) / 2) * lh);
        });
      }
    }

    // Shot entry transition on paper background
    if (shot.transition_in === "fade" && localSec < 0.24) {
      ctx.fillStyle = `rgba(250,248,242,${(1 - localSec / 0.24) * 0.9})`;
      ctx.fillRect(0, 0, w, h);
    } else if ((shot.transition_in === "whip_left" || shot.transition_in === "whip_right") && localSec < 0.2) {
      ctx.fillStyle = `rgba(255,253,248,${(1 - localSec / 0.2) * 0.45})`;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
    return;
  }

  // Camera zoom / pan transform driven by camera_motion (procedural fallback)
  let camZoom = 1.0;
  let panX = 0;
  let panY = 0;
  switch (shot.camera_motion) {
    case "push_in":
      camZoom = 1.0 + eased * 0.085;
      break;
    case "pull_out":
      camZoom = 1.09 - eased * 0.085;
      break;
    case "pan_left":
      camZoom = 1.06;
      panX = lerp(0.55, -0.55, eased);
      break;
    case "pan_right":
      camZoom = 1.06;
      panX = lerp(-0.55, 0.55, eased);
      break;
    case "handheld":
      camZoom = 1.04;
      panX = Math.sin(localSec * 1.7) * 0.16;
      panY = Math.cos(localSec * 1.3) * 6;
      break;
    default:
      break;
  }
  if (shot.camera_shot === "dolly_push_in") camZoom += eased * 0.11;

  const isCloseUp = shot.camera_shot === "close_up_lead" || shot.camera_shot === "close_up_other";
  const isWide = shot.camera_shot === "wide_establishing";
  const isOts = shot.camera_shot === "over_shoulder_lead";
  const isLow = shot.camera_shot === "dramatic_low_angle";

  ctx.save();
  ctx.fillStyle = grade.skyTop;
  ctx.fillRect(0, 0, w, h);

  // ── Layer 1: Parallax Environment (with real subtle DOF blur on close-ups!) ──
  ctx.save();
  ctx.translate(w / 2, h / 2 + panY);
  ctx.scale(camZoom, camZoom);
  ctx.translate(-w / 2, -h / 2);
  if (isCloseUp && typeof ctx.filter === "string") {
    ctx.filter = "blur(4px)";
  }
  drawEnvironment(ctx, w, h, shot.environment, grade, localSec, panX);
  ctx.filter = "none";
  // Draw story-specific objects/props (food stall wok/plates, chalkboard, cash, hologram, lantern, etc.)
  drawStoryContextProps(ctx, w, h, h * 0.81, shot, localSec);

  // ── Layer 2: Character Staging per Camera Composition ──
  const baseUnit = Math.min(w, h) / 720;
  const floorY = h * 0.81;

  // Movement offsets for walk_in / walk_out / run_across
  const actorSlide = (act: DirectorAction, facing: 1 | -1): number => {
    if (act === "walk_in") return lerp(-facing * w * 0.24, 0, easeOutCubic(clamp01(tNorm / 0.52)));
    if (act === "walk_out") return lerp(0, facing * w * 0.28, easeInOutCubic(tNorm));
    if (act === "run_across") return lerp(-w * 0.36, w * 0.36, tNorm);
    return 0;
  };

  if (shot.camera_shot === "close_up_lead") {
    drawFilmCharacter(ctx, {
      member: lead,
      x: w * 0.5,
      y: h * (isPortrait ? 1.07 : 1.32),
      scale: baseUnit * (isPortrait ? 2.15 : 2.35),
      facing: 1,
      emotion: shot.lead_emotion,
      action: shot.lead_action,
      prop: shot.lead_prop,
      isSpeaking: speakingLead && lipLevel > 0.04,
      lipOpen: speakingLead ? lipLevel : 0,
      viseme: speakingLead ? activeViseme : "closed",
      t: localSec,
      tNorm,
      grade,
    });
  } else if (shot.camera_shot === "close_up_other") {
    drawFilmCharacter(ctx, {
      member: other,
      x: w * 0.5,
      y: h * (isPortrait ? 1.07 : 1.32),
      scale: baseUnit * (isPortrait ? 2.15 : 2.35),
      facing: -1,
      emotion: shot.other_emotion,
      action: shot.other_action,
      prop: shot.other_prop,
      isSpeaking: speakingOther && lipLevel > 0.04,
      lipOpen: speakingOther ? lipLevel : 0,
      viseme: speakingOther ? activeViseme : "closed",
      t: localSec,
      tNorm,
      grade,
    });
  } else if (isOts) {
    // Focused speaker midground
    drawFilmCharacter(ctx, {
      member: other,
      x: w * 0.56,
      y: floorY + h * (isPortrait ? 0.08 : 0.2),
      scale: baseUnit * (isPortrait ? 1.48 : 1.65),
      facing: -1,
      emotion: shot.other_emotion,
      action: shot.other_action,
      prop: shot.other_prop,
      isSpeaking: speakingOther || (speakingLead && lipLevel > 0.04),
      lipOpen: lipLevel,
      viseme: activeViseme,
      t: localSec,
      tNorm,
      grade,
    });
    // Out-of-focus foreground over-the-shoulder silhouette
    ctx.save();
    if (typeof ctx.filter === "string") ctx.filter = "blur(5px)";
    ctx.fillStyle = shadeHex(lead.outfit_color, 0.35);
    ctx.beginPath();
    ctx.ellipse(w * 0.14, h * 0.94, w * 0.26, h * 0.34, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = shadeHex(lead.hair_color, 0.55);
    ctx.beginPath();
    ctx.arc(w * 0.2, h * 0.58, Math.min(w, h) * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else {
    const chScale = baseUnit * (isWide ? (isPortrait ? 1.05 : 1.12) : isLow ? 1.46 : isPortrait ? 1.28 : 1.42);
    const chY = isWide ? floorY : isLow ? floorY + h * 0.08 : floorY + h * (isPortrait ? 0.04 : 0.12);
    const leadX = w * (shot.other_visible ? (isPortrait ? 0.3 : 0.34) : 0.5) + actorSlide(shot.lead_action, 1);
    const otherX = w * (isPortrait ? 0.72 : 0.67) + actorSlide(shot.other_action, -1);

    if (shot.lead_visible) {
      drawFilmCharacter(ctx, {
        member: lead,
        x: leadX,
        y: chY,
        scale: chScale,
        facing: 1,
        emotion: shot.lead_emotion,
        action: shot.lead_action,
        prop: shot.lead_prop,
        isSpeaking: speakingLead && lipLevel > 0.04,
        lipOpen: speakingLead ? lipLevel : 0,
        t: localSec,
        tNorm,
        grade,
        lookAtOffsetX: shot.other_visible ? 2 : 0,
      });
    }
    if (shot.other_visible && cast.length >= 2) {
      drawFilmCharacter(ctx, {
        member: other,
        x: otherX,
        y: chY,
        scale: chScale,
        facing: -1,
        emotion: shot.other_emotion,
        action: shot.other_action,
        prop: shot.other_prop,
        isSpeaking: speakingOther && lipLevel > 0.04,
        lipOpen: speakingOther ? lipLevel : 0,
        t: localSec,
        tNorm,
        grade,
        lookAtOffsetX: -2,
      });
    }
  }
  ctx.restore();

  // ── Layer 3: Global Atmosphere Particles, Accent FX & Ambient Lighting Grade ──
  drawAtmosphere(ctx, w, h, shot.atmosphere, localSec, shot.shot_number * 131 + 17);
  drawAccentFx(ctx, w, h, shot.accent_fx, localSec, tNorm);

  ctx.fillStyle = grade.ambientTint;
  ctx.fillRect(0, 0, w, h);

  // Subtle cinematic radial vignette
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(10,10,14,0.44)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  // Optional crisp opening/climax banner only when explicitly set
  if (shot.banner_text?.trim()) {
    ctx.save();
    const bFont = isPortrait ? 22 : 24;
    ctx.font = `800 ${bFont}px Inter, system-ui, sans-serif`;
    const bw = Math.min(w - 64, ctx.measureText(shot.banner_text.toUpperCase()).width + 44);
    const bh = bFont + 24;
    ctx.fillStyle = "rgba(17, 17, 16, 0.84)";
    roundRect(ctx, w / 2 - bw / 2, 28, bw, bh, 999);
    ctx.fill();
    ctx.strokeStyle = "#f4c54e";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = "#f4c54e";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(shot.banner_text.toUpperCase(), w / 2, 28 + bh / 2);
    ctx.restore();
  }

  // ── Layer 4: Cinematic Movie Subtitles ──
  if (options?.showSubtitles !== false && shot.dialogue?.trim()) {
    const scrim = ctx.createLinearGradient(0, h * 0.72, 0, h);
    scrim.addColorStop(0, "rgba(0,0,0,0)");
    scrim.addColorStop(1, "rgba(10,10,12,0.86)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);

    const fontSz = isPortrait ? 25 : 28;
    const maxW = w - (isPortrait ? 64 : 160);
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    if (shot.speaker && shot.speaker_role !== "narrator") {
      ctx.font = `800 ${Math.round(fontSz * 0.56)}px monospace`;
      ctx.fillStyle = "#f5c85b";
      ctx.fillText(shot.speaker.toUpperCase(), w / 2, h - (isPortrait ? 112 : 98));
    }

    ctx.font = `700 ${fontSz}px Inter, system-ui, sans-serif`;
    const lh = fontSz * 1.28;
    const activeWords = shot.word_timings;
    if (activeWords && activeWords.length > 0 && timedWord.activeIndex >= 0) {
      // Word-level karaoke subtitle window (max 2 lines centered around active word)
      const wrappedTokens: Array<Array<{ word: string; idx: number }>> = [];
      let curLine: Array<{ word: string; idx: number }> = [];
      let curWidth = 0;
      const spaceW = ctx.measureText(" ").width;
      activeWords.forEach((wt, idx) => {
        const wText = wt.word;
        const ww = ctx.measureText(wText).width;
        if (curLine.length > 0 && curWidth + spaceW + ww > maxW) {
          wrappedTokens.push(curLine);
          curLine = [{ word: wText, idx }];
          curWidth = ww;
        } else {
          curWidth += (curLine.length > 0 ? spaceW : 0) + ww;
          curLine.push({ word: wText, idx });
        }
      });
      if (curLine.length > 0) wrappedTokens.push(curLine);

      let activeLineIdx = wrappedTokens.findIndex((ln) =>
        ln.some((tok) => tok.idx === timedWord.activeIndex),
      );
      if (activeLineIdx < 0) activeLineIdx = 0;
      const winStart = Math.max(0, Math.min(wrappedTokens.length - 2, activeLineIdx));
      const visibleLines = wrappedTokens.slice(winStart, winStart + 2);

      ctx.textAlign = "left";
      visibleLines.forEach((lineTokens, li) => {
        const ly = h - (isPortrait ? 48 : 34) - (visibleLines.length - 1 - li) * lh;
        const totalLineW =
          lineTokens.reduce((acc, tok) => acc + ctx.measureText(tok.word).width, 0) +
          Math.max(0, lineTokens.length - 1) * spaceW;
        let xCur = w / 2 - totalLineW / 2;
        lineTokens.forEach((tok) => {
          const isCurrent = tok.idx === timedWord.activeIndex;
          const isPast = tok.idx < timedWord.activeIndex;
          const ww = ctx.measureText(tok.word).width;
          ctx.strokeStyle = "rgba(0,0,0,0.88)";
          ctx.lineWidth = 6;
          ctx.lineJoin = "round";
          ctx.strokeText(tok.word, xCur, ly);
          ctx.fillStyle = isCurrent ? "#f4c54e" : isPast ? "#ffffff" : "rgba(255,255,255,0.72)";
          ctx.fillText(tok.word, xCur, ly);
          xCur += ww + spaceW;
        });
      });
      ctx.textAlign = "center";
    } else {
      let procFontSz = fontSz;
      let lines = wrapText(ctx, shot.dialogue, maxW);
      while (lines.length > 3 && procFontSz > 18) {
        procFontSz -= 2;
        ctx.font = `700 ${procFontSz}px Inter, system-ui, sans-serif`;
        lines = wrapText(ctx, shot.dialogue, maxW);
      }
      const procLh = procFontSz * 1.24;
      lines.forEach((line, i) => {
        const ly = h - (isPortrait ? 44 : 30) - (lines.length - 1 - i) * procLh;
        ctx.strokeStyle = "rgba(0,0,0,0.85)";
        ctx.lineWidth = 6;
        ctx.lineJoin = "round";
        ctx.strokeText(line, w / 2, ly);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(line, w / 2, ly);
      });
    }
  }

  // ── Layer 5: Shot Entry Transition ──
  if (shot.transition_in === "fade" && localSec < 0.32) {
    ctx.fillStyle = `rgba(10,10,12,${(1 - localSec / 0.32) * 0.85})`;
    ctx.fillRect(0, 0, w, h);
  } else if (shot.transition_in === "iris_in" && localSec < 0.45) {
    const r = easeOutCubic(localSec / 0.45) * Math.hypot(w, h) * 0.6;
    ctx.fillStyle = "#0a0a0c";
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2, true);
    ctx.fill();
  } else if ((shot.transition_in === "whip_left" || shot.transition_in === "whip_right") && localSec < 0.22) {
    const p = 1 - localSec / 0.22;
    ctx.fillStyle = `rgba(255,255,255,${p * 0.28})`;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.restore();
}

/** Render a small crisp filmstrip thumbnail data-URL for any shot */
export function renderShotThumbnail(
  shot: DirectorShot,
  cast: DirectorCastMember[],
  w = 240,
  h = 135,
): string {
  if (typeof document === "undefined") return "";
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  renderDirectorFrame(ctx, w, h, shot, cast, Math.min(1.4, shot.duration_sec * 0.38), {
    showSubtitles: false,
    liveLipOpen: 0.2,
  });
  return c.toDataURL("image/jpeg", 0.72);
}

// ── Synthesized Film SFX ──────────────────────────────────────────────

export function playDirectorSfx(ctx: AudioContext, dest: AudioNode, cue: DirectorSfx, offsetSec = 0) {
  if (cue === "none") return;
  const now = ctx.currentTime + Math.max(0, offsetSec);
  if (cue === "whoosh" || cue === "rain_soft") {
    const dur = cue === "rain_soft" ? 0.9 : 0.38;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(cue === "rain_soft" ? 1100 : 320, now);
    if (cue === "whoosh") bp.frequency.exponentialRampToValueAtTime(1400, now + dur * 0.5);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(cue === "rain_soft" ? 0.08 : 0.2, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(now);
    src.stop(now + dur + 0.05);
  } else if (cue === "chime" || cue === "bell") {
    const freqs = cue === "bell" ? [392, 587.3, 784] : [880, 1174.7, 1568];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      g.gain.setValueAtTime(0.001, now + idx * 0.06);
      g.gain.linearRampToValueAtTime(0.11, now + idx * 0.06 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.8);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.85);
    });
  } else if (cue === "impact") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.3);
  } else if (cue === "footsteps") {
    [0, 0.32, 0.64].forEach((off) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(125, now + off);
      osc.frequency.exponentialRampToValueAtTime(48, now + off + 0.09);
      g.gain.setValueAtTime(0.18, now + off);
      g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.11);
      osc.connect(g);
      g.connect(dest);
      osc.start(now + off);
      osc.stop(now + off + 0.12);
    });
  } else {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.09);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.14);
  }
}

function pickMimeType(): string {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  return (
    candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ||
    "video/webm"
  );
}

/** Export ONE standalone directed 2D shot clip */
export async function exportDirectorSingleShotBlob(options: {
  shot: DirectorShot;
  cast: DirectorCastMember[];
  aspectRatio: AspectRatio;
  showSubtitles: boolean;
  includeSfx: boolean;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; extension: "mp4" | "webm" }> {
  const { shot, cast, aspectRatio, showSubtitles, includeSfx, onProgress } = options;
  await preloadDirectorImagesAsync([shot]);
  const { w, h } = getDirectorCanvasSize(aspectRatio);
  const totalSec = Math.max(1.5, shot.duration_sec);

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  await audioCtx.resume().catch(() => {});
  const audioDest = audioCtx.createMediaStreamDestination();
  if (includeSfx && shot.sfx_cue !== "none") {
    playDirectorSfx(audioCtx, audioDest, shot.sfx_cue, 0.12);
  }

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);
  const mimeType = pickMimeType();
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_600_000 });
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error("Shot export failed."));
  });

  recorder.start(250);
  const startWall = performance.now();
  await new Promise<void>((resolve) => {
    const step = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      onProgress?.(Math.min(99, Math.round((elapsed / totalSec) * 100)));
      renderDirectorFrame(ctx, w, h, shot, cast, Math.min(elapsed, totalSec), {
        showSubtitles,
      });
      if (elapsed >= totalSec) {
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  recorder.stop();
  const blob = await done;
  stream.getTracks().forEach((tr) => tr.stop());
  await audioCtx.close().catch(() => {});
  onProgress?.(100);
  return { blob, extension: mimeType.includes("mp4") ? "mp4" : "webm" };
}

/** Export FULL directed 2D Canvas film with REAL audio-driven lip-sync + ducked SFX */
export async function exportDirectorFilmBlob(options: {
  plan: DirectorReelPlan;
  audioUrl?: string;
  showSubtitles: boolean;
  includeSfx: boolean;
  signal?: AbortSignal;
  onProgress?: (pct: number, label: string) => void;
}): Promise<{ blob: Blob; extension: "mp4" | "webm" }> {
  const { plan, audioUrl, showSubtitles, includeSfx, signal, onProgress } = options;
  await preloadDirectorImagesAsync(plan.shots);
  const { w, h } = getDirectorCanvasSize(plan.aspect_ratio);
  const totalSec = Math.max(
    2,
    plan.shots.reduce((s, sh) => s + Math.max(1.5, sh.duration_sec), 0),
  );

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  await audioCtx.resume().catch(() => {});
  const audioDest = audioCtx.createMediaStreamDestination();
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  const ampBuf = new Uint8Array(analyser.frequencyBinCount);

  let hasVoiceover = false;
  if (audioUrl) {
    try {
      const resp = await fetch(audioUrl, { mode: "cors" });
      if (resp.ok) {
        const voBuf = await audioCtx.decodeAudioData(await resp.arrayBuffer());
        const src = audioCtx.createBufferSource();
        src.buffer = voBuf;
        src.connect(analyser);
        analyser.connect(audioDest);
        src.start(audioCtx.currentTime);
        hasVoiceover = true;
      }
    } catch {
      // Fall back to syllable lip-sync + SFX
    }
  }

  if (includeSfx) {
    const sfxGain = audioCtx.createGain();
    sfxGain.gain.value = hasVoiceover ? 0.3 : 0.85;
    sfxGain.connect(audioDest);
    let cursor = 0;
    for (const sh of plan.shots) {
      if (sh.sfx_cue !== "none") playDirectorSfx(audioCtx, sfxGain, sh.sfx_cue, cursor + 0.12);
      cursor += Math.max(1.5, sh.duration_sec);
    }
  }

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);
  const mimeType = pickMimeType();
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: totalSec > 90 ? 2_800_000 : 3_800_000,
  });
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error("Film export failed."));
  });

  recorder.start(350);
  const startAudioSec = audioCtx.currentTime;
  const startWall = performance.now();

  const fmt = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const step = () => {
        if (signal?.aborted) {
          reject(new Error("Export cancelled."));
          return;
        }
        // Drive canvas strictly from audioCtx.currentTime when voiceover is playing so
        // exported video duration & lip-sync stay locked to audio even if frames drop!
        const elapsed = hasVoiceover
          ? Math.max(0, audioCtx.currentTime - startAudioSec)
          : (performance.now() - startWall) / 1000;
        let cursor = 0;
        let activeShot = plan.shots[plan.shots.length - 1];
        let localSec = 0;
        for (const sh of plan.shots) {
          const sd = Math.max(1.5, sh.duration_sec);
          if (elapsed >= cursor && elapsed < cursor + sd) {
            activeShot = sh;
            localSec = elapsed - cursor;
            break;
          }
          cursor += sd;
        }

        let lipOpen: number | undefined;
        if (hasVoiceover) {
          analyser.getByteTimeDomainData(ampBuf);
          let sum = 0;
          for (let i = 0; i < ampBuf.length; i++) {
            const v = (ampBuf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / ampBuf.length);
          lipOpen = clamp01(rms * 5.2);
        }

        renderDirectorFrame(ctx, w, h, activeShot, plan.cast, Math.min(localSec, activeShot.duration_sec), {
          liveLipOpen: lipOpen,
          showSubtitles,
        });

        if (elapsed >= totalSec) {
          resolve();
          return;
        }
        onProgress?.(
          Math.min(99, Math.round((elapsed / totalSec) * 100)),
          `Shot ${activeShot.shot_number}/${plan.shots.length} · ${fmt(elapsed)} / ${fmt(totalSec)}`,
        );
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  } catch (err) {
    if (recorder.state !== "inactive") recorder.stop();
    stream.getTracks().forEach((tr) => tr.stop());
    await audioCtx.close().catch(() => {});
    throw err;
  }

  recorder.stop();
  const blob = await done;
  stream.getTracks().forEach((tr) => tr.stop());
  await audioCtx.close().catch(() => {});
  onProgress?.(100, "Done");
  return { blob, extension: mimeType.includes("mp4") ? "mp4" : "webm" };
}
