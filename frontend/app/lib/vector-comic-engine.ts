import type {
  AspectRatio,
  AudioTimelineBeat,
  ComicReelLayout,
  ComicReelPanel,
  ComicReelPlan,
  EpisodeScript,
  StoryProject,
} from "~/data/seed";

export const MAX_VECTOR_VIDEO_SECONDS = 180;

export type VectorExpression =
  | "calm"
  | "worried"
  | "panic"
  | "angry"
  | "happy"
  | "dizzy"
  | "smug"
  | "sad";

export type VectorPropType = "boomerang" | "prism" | "scroll" | "key";
export type VectorStampTone = "red" | "gold" | "green";
export type VectorAtmosphere = "none" | "rain" | "dust" | "sparkles" | "ember" | "scanlines";
export type VectorSfxKind = "whoosh" | "stamp" | "chime" | "boing" | "tick" | "pop";

export type VectorSceneArchetype =
  | "setup"
  | "walkout"
  | "reaction_split"
  | "mistake"
  | "doorway_sendoff"
  | "brain_idea"
  | "stopwatch_return"
  | "running_discount"
  | "cash_stamp"
  | "shop_counter"
  | "calendar_loss"
  | "cash_box_leak"
  | "product_macro"
  | "shop_compare"
  | "clever"
  | "payoff";

export interface VectorArchetypeMeta {
  value: VectorSceneArchetype;
  label: string;
  shortLabel: string;
  defaultTheme: "warm" | "cool";
}

export const VECTOR_ARCHETYPES: VectorArchetypeMeta[] = [
  { value: "setup", label: "Setup (Counter + Badge + Clock)", shortLabel: "Setup", defaultTheme: "warm" },
  { value: "walkout", label: "Walkout (Exit + Speech Bubble)", shortLabel: "Walkout", defaultTheme: "warm" },
  { value: "reaction_split", label: "Wrong Reaction (Drop Tag + Cloud)", shortLabel: "Reaction", defaultTheme: "warm" },
  { value: "mistake", label: "Big Mistake (Panic + Red Stamp)", shortLabel: "Mistake", defaultTheme: "warm" },
  { value: "doorway_sendoff", label: "Doorway Send-Off (Warm Wave)", shortLabel: "Send-Off", defaultTheme: "cool" },
  { value: "brain_idea", label: "Brain Cutaway (Glowing ? Idea)", shortLabel: "Brain ?", defaultTheme: "cool" },
  { value: "stopwatch_return", label: "Stopwatch Return (Loop Arrow)", shortLabel: "Timer", defaultTheme: "cool" },
  { value: "running_discount", label: "Sprint Action (Flying Badge)", shortLabel: "Sprint", defaultTheme: "cool" },
  { value: "cash_stamp", label: "Value Stack (Rubber Stamp)", shortLabel: "Stamped", defaultTheme: "cool" },
  { value: "shop_counter", label: "Storefront (Flip Counter)", shortLabel: "Counter", defaultTheme: "cool" },
  { value: "calendar_loss", label: "Calendar Flip (Day 30 Stamp)", shortLabel: "Calendar", defaultTheme: "warm" },
  { value: "cash_box_leak", label: "Treasure Box (Flying Value)", shortLabel: "Box", defaultTheme: "warm" },
  { value: "product_macro", label: "Detail Macro (Magnifying Glass)", shortLabel: "Macro", defaultTheme: "cool" },
  { value: "shop_compare", label: "Side-by-Side Compare (VS)", shortLabel: "Compare", defaultTheme: "cool" },
  { value: "clever", label: "Smart Move (Throw Prop + Trail)", shortLabel: "Smart", defaultTheme: "cool" },
  { value: "payoff", label: "Happy Payoff (Burst + Gold Stamp)", shortLabel: "Payoff", defaultTheme: "cool" },
];

export const VECTOR_ATMOSPHERES: Array<{ value: VectorAtmosphere; label: string }> = [
  { value: "none", label: "None (Clean Ink)" },
  { value: "dust", label: "Dust Motes" },
  { value: "sparkles", label: "Sparkles" },
  { value: "rain", label: "Rain" },
  { value: "ember", label: "Embers" },
  { value: "scanlines", label: "Film Scanlines" },
];

export interface VectorCharacterStyle {
  name: string;
  outfitColor: string;
  headwear: "turban" | "bob" | "cap" | "none";
  headwearColor: string;
  hasMustache?: boolean;
  hasGlasses?: boolean;
  bagColor?: string;
}

export interface VectorSceneClip {
  id: string;
  order: number;
  label: string;
  archetype: VectorSceneArchetype;
  hookBanner: string;
  speechBubble?: string;
  stampText?: string;
  stampTone?: VectorStampTone;
  metricText?: string;
  settingLeftLabel?: string;
  settingRightLabel?: string;
  subtitle: string;
  speaker?: string;
  durationSec: number;
  startSec?: number;
  endSec?: number;
  theme: "warm" | "cool";
  prop: VectorPropType;
  atmosphere: VectorAtmosphere;
  leadActor: VectorCharacterStyle;
  otherActor: VectorCharacterStyle;
}

export interface VectorComicPalette {
  paperBg: string;
  bannerBg: string;
  ink: string;
  topWall: string;
  topAccent: string;
  topFloor: string;
  bottomWall: string;
  bottomAccent: string;
  bottomFloor: string;
  stampRed: string;
  stampGold: string;
  stampGreen: string;
  trailGreen: string;
}

export interface VectorComicScript {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  layout: ComicReelLayout;
  exactSync: boolean;
  palette: VectorComicPalette;
  clips: VectorSceneClip[];
}

export const DEFAULT_VECTOR_PALETTE: VectorComicPalette = {
  paperBg: "#f4ede0",
  bannerBg: "#f4c54e",
  ink: "#1e1b18",
  topWall: "#d98f66",
  topAccent: "#8e4f32",
  topFloor: "#f3ebd9",
  bottomWall: "#c2d8ce",
  bottomAccent: "#5d7c72",
  bottomFloor: "#e5ece8",
  stampRed: "#d93d2f",
  stampGold: "#f2ba36",
  stampGreen: "#207a49",
  trailGreen: "#57c986",
};

const DEMO_LEAD: VectorCharacterStyle = {
  name: "Shopkeeper",
  outfitColor: "#4e6c64",
  headwear: "turban",
  headwearColor: "#d97a4a",
  hasMustache: true,
};

const DEMO_OTHER: VectorCharacterStyle = {
  name: "Customer",
  outfitColor: "#253242",
  headwear: "none",
  headwearColor: "#253242",
  bagColor: "#e14817",
};

export function getVectorCanvasSize(aspectRatio: AspectRatio): { w: number; h: number } {
  if (aspectRatio === "16:9") return { w: 1280, h: 720 };
  if (aspectRatio === "1:1") return { w: 960, h: 960 };
  return { w: 720, h: 1280 };
}

export const DEMO_VECTOR_SHORT_SCRIPT: VectorComicScript = {
  id: "demo-boomerang-quick",
  title: "Quick 5-Clip Explainer Demo",
  aspectRatio: "9:16",
  layout: "single",
  exactSync: false,
  palette: DEFAULT_VECTOR_PALETTE,
  clips: [
    {
      id: "dq-1",
      order: 1,
      label: "01 · 15 Min Browse",
      archetype: "setup",
      hookBanner: "15 MINUTE SAMAAN DEKHA...",
      speechBubble: "Yeh wala achha lag raha hai!",
      metricText: "₹2,000",
      subtitle: "Jab grahak 15 minute tak aapki dukaan mein samaan dekh kar...",
      speaker: "CUSTOMER",
      durationSec: 5.5,
      theme: "warm",
      prop: "boomerang",
      atmosphere: "none",
      leadActor: DEMO_LEAD,
      otherActor: DEMO_OTHER,
    },
    {
      id: "dq-2",
      order: 2,
      label: "02 · The Walkout",
      archetype: "walkout",
      hookBanner: "AUR PHIR BOLA...",
      speechBubble: "Bagal mein rate dekh ke aata hoon!",
      subtitle: 'Bole: "Bhaiya, bagal wali dukaan mein rate dekh kar aata hoon!"',
      speaker: "CUSTOMER",
      durationSec: 5.0,
      theme: "warm",
      prop: "boomerang",
      atmosphere: "none",
      leadActor: DEMO_LEAD,
      otherActor: DEMO_OTHER,
    },
    {
      id: "dq-3",
      order: 3,
      label: "03 · Big Mistake",
      archetype: "mistake",
      hookBanner: "ROKNE KI GALTI MAT KARNA!",
      stampText: "ROKNE KI GALTI\nMAT KARNA!",
      stampTone: "red",
      subtitle: "Toh use zabardasti rokne ya gussa hone ki galti kabhi mat karna!",
      speaker: "NARRATOR",
      durationSec: 5.5,
      theme: "warm",
      prop: "boomerang",
      atmosphere: "none",
      leadActor: DEMO_LEAD,
      otherActor: DEMO_OTHER,
    },
    {
      id: "dq-4",
      order: 4,
      label: "04 · Brain Question",
      archetype: "brain_idea",
      hookBanner: "DIMAG MEIN SAWAAL DAALO!",
      metricText: "?",
      subtitle: "Ulta muskura kar bhej do — aur dimag mein quality ka sawaal daal do!",
      speaker: "NARRATOR",
      durationSec: 5.5,
      theme: "cool",
      prop: "boomerang",
      atmosphere: "sparkles",
      leadActor: { ...DEMO_LEAD, headwearColor: "#6f8e83" },
      otherActor: DEMO_OTHER,
    },
    {
      id: "dq-5",
      order: 5,
      label: "05 · Full Bill Paid",
      archetype: "cash_stamp",
      hookBanner: "PURA BILL DEKAR JAAYE!",
      stampText: "PAID",
      stampTone: "green",
      metricText: "₹2,000",
      subtitle: "5 minute baad woh khud wapas aayega aur bina discount pura bill dega!",
      speaker: "NARRATOR",
      durationSec: 6.0,
      theme: "cool",
      prop: "boomerang",
      atmosphere: "none",
      leadActor: { ...DEMO_LEAD, headwearColor: "#6f8e83" },
      otherActor: DEMO_OTHER,
    },
  ],
};

export const DEMO_VECTOR_THREE_MIN_SCRIPT: VectorComicScript = {
  id: "demo-boomerang-3min",
  title: "3-Min Visual Metaphor Explainer (24 clips)",
  aspectRatio: "9:16",
  layout: "single",
  exactSync: false,
  palette: DEFAULT_VECTOR_PALETTE,
  clips: [
    ["setup", "01 · Hook: 15 Minutes", "BAGAL WALI DUKAAN KA TRICK!", "Bhaiya ₹2,000 wala dikhana!", undefined, "gold", "₹2,000", "Maan lijiye ek grahak 15 minute se aapki dukaan mein ₹2,000 ka samaan dekh raha hai.", 7.5, "warm"],
    ["walkout", "02 · The Exit Line", "AUR ACHANAK BOLA...", "Bagal mein rate dekh ke aata hoon!", undefined, "gold", undefined, 'Pasand aane ke baad woh kehta hai: "Bhaiya, bagal wali dukaan mein rate dekh kar aata hoon."', 7.5, "warm"],
    ["reaction_split", "03 · Two Bad Habits", "90% DUKAANDAR YEH GALTI KARTE HAIN", undefined, undefined, "red", "-₹200", "Zyadatar log ya toh naraz ho jaate hain, ya ghabra kar turant ₹200 kam kar dete hain!", 8.0, "warm"],
    ["mistake", "04 · Never Stop Them", "ROKNE KI GALTI MAT KARNA!", undefined, "ROKNE KI GALTI\nMAT KARNA!", "red", undefined, "Jaane waale grahak ko zabardasti rokne ki galti kabhi mat karna — bharosa toot jaata hai.", 7.5, "warm"],
    ["shop_counter", "05 · Hidden Monthly Loss", "SIRF 3 GRAHAK ROZ...", undefined, undefined, "red", "3/DAY", "Sochiye agar roz sirf 3 grahak bhi aise nikal gaye toh nuksaan kitna bada hota hai?", 7.5, "warm"],
    ["calendar_loss", "06 · 30-Day Math", "EK MAHINE KA HISAB DEKHO!", undefined, "₹36,000\nMAHINA!", "red", "30 DAYS", "30 din mein yeh chhota sa profit loss seedha ₹36,000 mahine tak pahunch sakta hai!", 8.0, "warm"],
    ["cash_box_leak", "07 · Rival Cash Box", "PADOSI KE GALLE MEIN!", undefined, undefined, "red", "₹₹₹", "Aapki mehnat ki sale seedha bagal wale padosi ke galle mein chali jaati hai!", 7.5, "warm"],
    ["shop_compare", "08 · Price Trap", "SASTA TAG VS BHAROSA", undefined, undefined, "red", "₹200 SASTA", "Bagal wali dukaan sirf ₹200 sasta dikhaati hai, quality aur warranty koi nahi dekhta.", 7.5, "warm"],
    ["clever", "09 · The Flip Secret", "ULTA KHUD BHEJ DO!", "Zaroor jaao, dekh kar aao!", undefined, "gold", undefined, "Ab suno smart formula — grahak ko rokne ki jagah muskura kar khud bhej do!", 7.5, "cool"],
    ["doorway_sendoff", "10 · Smiling Doorway", "MUSKURA KAR KHUD BHEJ DENA", "Darwaza hamesha khula hai!", undefined, "green", undefined, 'Darwaze tak izzat se chhodo. Woh khud sochne lagega: "Ismein zaroor confidence hai!"', 7.5, "cool"],
    ["brain_idea", "11 · Plant the Question", "DIMAG MEIN EK SAWAAL DAAL DO!", undefined, undefined, "gold", "?", "Jaate waqt bas ek pyara sa sawaal unke dimag mein seed ki tarah daal do...", 8.0, "cool"],
    ["product_macro", "12 · Show Quality", "SILAI AUR CUSHION CHECK KARNA!", undefined, undefined, "green", "QUALITY", '"Bhaiya rate zaroor compare karna, bas sole ka cushion aur silai dabaa kar check karna."', 8.0, "cool"],
    ["shop_compare", "13 · Check the Rival", "AB WOH KHUD COMPARE KAREGA!", undefined, undefined, "green", "ORIGINAL", "Ab grahak padosi ki dukaan par jaate hi price nahi, quality aur silai compare karega!", 7.5, "cool"],
    ["brain_idea", "14 · Doubt to Trust", "SHAK AB BHAROSE MEIN BADLA", undefined, undefined, "gold", "!", "Jab usse farq dikhega, toh aapke liye uske mann mein turant respect aur trust badhega.", 7.5, "cool"],
    ["stopwatch_return", "15 · 5-Min Stopwatch", "SIRF 5 MINUTE KE ANDAR...", undefined, undefined, "green", "5 MIN", "Dekhna, sirf 5 minute ke andar wahi grahak seedha aapki taraf wapas mudega!", 7.5, "cool"],
    ["running_discount", "16 · Running Back", "BINA ₹1 KAM KARAAYE!", undefined, undefined, "green", "-₹1", "Aur is baar woh discount ke liye bhaav-taav nahi — bina ₹1 kam karaaye aayega!", 7.5, "cool"],
    ["doorway_sendoff", "17 · Warm Welcome", "NO EGO · PURE RESPECT", "Aaiye bhaiya, wahi piece rakha hai!", undefined, "green", undefined, "Wapas aane par taana mat maaro — muskura kar uski pasand ka piece pakda do.", 7.0, "cool"],
    ["cash_stamp", "18 · Full Bill Paid", "PURA BILL DEKAR JAAYE!", undefined, "PAID", "green", "₹2,000", "Woh khushi-khushi pura ₹2,000 ka bill dega — aur aapka margin 100% safe rahega!", 7.5, "cool"],
    ["shop_counter", "19 · Repeat Traffic", "LOYAL GRAHAK BADHNE LAGE", undefined, undefined, "green", "+3/DAY", "Aise grahak dobara sirf aapke paas hi nahi aate, apne doston ko bhi bhejte hain.", 7.5, "cool"],
    ["cash_box_leak", "20 · Cash Box Fills", "MUNAAFA AAPKE GALLE MEIN!", undefined, undefined, "green", "PROFIT", "Ab jo sale padosi ke paas ja rahi thi, woh poori tarah aapke galle mein aayegi!", 7.5, "cool"],
    ["calendar_loss", "21 · Profit Locked", "MAHINE KA BONUS SAVED!", undefined, "₹36,000\nSAVED!", "green", "30 DAYS", "Sirf ek chhote sentence se saal bhar ka hazaron ka profit bach jaata hai.", 7.5, "cool"],
    ["product_macro", "22 · Remember the Rule", "QUALITY BOLTI HAI", undefined, undefined, "gold", "100% REAL", "Sasta bechne se log ek baar aate hain; bharosa aur quality dikhane se zindagi bhar!", 7.0, "cool"],
    ["clever", "23 · Trust Boomerang", "CONFIDENCE = BOOMERANG", "Bharosa hamesha laut-ta hai!", undefined, "gold", undefined, "Yaad rakhna: aazadi se gaya hua grahak boomerang ki tarah wapas zaroor aata hai.", 7.0, "cool"],
    ["payoff", "24 · Final Payoff", "AAJ SE TRY KARNA!", undefined, "ULTA KHUD\nBHEJ DO!", "gold", undefined, 'Agli baar koi bole "rate dekh kar aata hoon" — toh muskura kar khud bhej dena!', 8.0, "cool"],
  ].map(
    ([arch, label, hookBanner, speechBubble, stampText, stampTone, metricText, subtitle, durationSec, theme], idx) => ({
      id: `m3-${String(idx + 1).padStart(2, "0")}`,
      order: idx + 1,
      label: label as string,
      archetype: arch as VectorSceneArchetype,
      hookBanner: hookBanner as string,
      speechBubble: speechBubble as string | undefined,
      stampText: stampText as string | undefined,
      stampTone: stampTone as VectorStampTone,
      metricText: metricText as string | undefined,
      settingLeftLabel: "YOUR SHOP",
      settingRightLabel: "RIVAL SHOP",
      subtitle: subtitle as string,
      speaker: "NARRATOR",
      durationSec: durationSec as number,
      theme: theme as "warm" | "cool",
      prop: "boomerang" as VectorPropType,
      atmosphere: "none" as VectorAtmosphere,
      leadActor: theme === "cool" ? { ...DEMO_LEAD, headwearColor: "#6f8e83" } : { ...DEMO_LEAD },
      otherActor: { ...DEMO_OTHER },
    }),
  ),
};

// ── Compilation from StoryVerse Project / Episode / AudioTimeline ─────

const ALLOWED_ARCHETYPES = new Set<VectorSceneArchetype>(VECTOR_ARCHETYPES.map((a) => a.value));

export function inferArchetypeFromText(text: string, index: number, total: number): VectorSceneArchetype {
  const s = text.toLowerCase();
  if (index === 0) return "setup";
  if (index === total - 1) return "payoff";

  if (/(brain|idea|think|mind|question|sawaal|dimag|clue|realize|soch)/.test(s)) return "brain_idea";
  if (/(minute|clock|timer|stopwatch|wait|second|hour|time|der|waqt)/.test(s)) return "stopwatch_return";
  if (/(month|calendar|day|30|year|loss|mahina|hisab|nuksaan)/.test(s)) return "calendar_loss";
  if (/(counter|daily|traffic|crowd|customer|roz|grahak|people)/.test(s)) return "shop_counter";
  if (/(paid|bill|stamp|receipt|done|seal|sign|approved|locked)/.test(s)) return "cash_stamp";
  if (/(cash|money|profit|safe|vault|box|trunk|rupee|galla|₹|\$|treasure|gold)/.test(s)) return "cash_box_leak";
  if (/(compare|rival|other shop|versus|vs\b|cheap|sasta|choice|better)/.test(s)) return "shop_compare";
  if (/(zoom|inspect|quality|check|detail|glass|stitch|sole|look close|magnif|clue)/.test(s)) return "product_macro";
  if (/(run|sprint|fast|rush|discount|-1|hurry|bhaag|chase)/.test(s)) return "running_discount";
  if (/(angry|scold|rain|sad|sweat|fear|worry|nervous|storm|cry)/.test(s)) return "reaction_split";
  if (/(mistake|never|stop|danger|error|galti|warn|wrong|trap|don't)/.test(s)) return "mistake";
  if (/(door|goodbye|bye|send|smile|welcome|exit|leave|wave)/.test(s)) return "doorway_sendoff";
  if (/(walk|out|gone|bagal|away|street)/.test(s)) return "walkout";

  const rotation: VectorSceneArchetype[] = [
    "walkout",
    "reaction_split",
    "mistake",
    "doorway_sendoff",
    "brain_idea",
    "product_macro",
    "shop_compare",
    "stopwatch_return",
    "running_discount",
    "cash_stamp",
    "shop_counter",
    "calendar_loss",
    "cash_box_leak",
    "clever",
  ];
  return rotation[index % rotation.length];
}

function wrapUpperLines(text: string, maxChars = 24): string[] {
  const clean = text.trim().toUpperCase();
  if (!clean) return ["STORYFLOW"];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function inferPropForGenre(genre: string): VectorPropType {
  const g = genre.toLowerCase();
  if (g.includes("sci") || g.includes("mystery") || g.includes("fantasy")) return "prism";
  if (g.includes("hist") || g.includes("edu") || g.includes("info")) return "scroll";
  if (g.includes("thrill") || g.includes("horror")) return "key";
  return "boomerang";
}

function inferAtmosphereForGenre(genre: string, archetype: VectorSceneArchetype): VectorAtmosphere {
  const g = genre.toLowerCase();
  if (archetype === "brain_idea" || archetype === "payoff" || archetype === "doorway_sendoff") return "sparkles";
  if (g.includes("noir") || g.includes("mystery") || g.includes("horror")) return "rain";
  if (g.includes("sci")) return "scanlines";
  if (g.includes("fantasy") || g.includes("hist")) return "dust";
  if (g.includes("action") || g.includes("thrill")) return "ember";
  return "none";
}

function inferSettingLabels(genre: string): { left: string; right: string } {
  const g = genre.toLowerCase();
  if (g.includes("promo") || g.includes("comedy") || g.includes("info")) {
    return { left: "YOUR SHOP", right: "RIVAL SHOP" };
  }
  if (g.includes("edu")) return { left: "RIGHT WAY", right: "WRONG WAY" };
  return { left: "OPTION A", right: "OPTION B" };
}

function buildCastStyles(project: StoryProject, characters?: Array<{ name: string }>): {
  lead: VectorCharacterStyle;
  other: VectorCharacterStyle;
} {
  const genre = project.genre.toLowerCase();
  const c0 = characters?.[0]?.name || "Lead";
  const c1 = characters?.[1]?.name || "Partner";
  return {
    lead: {
      name: c0,
      outfitColor: "#3f5a55",
      headwear: genre.includes("comedy") || genre.includes("promo") ? "turban" : "cap",
      headwearColor: "#e14817",
      hasMustache: genre.includes("comedy") || genre.includes("drama"),
      hasGlasses: genre.includes("mystery") || genre.includes("sci") || genre.includes("edu"),
    },
    other: {
      name: c1,
      outfitColor: "#253242",
      headwear: "none",
      headwearColor: "#253242",
      bagColor: "#e14817",
    },
  };
}

function applyExactTimeline(
  clips: VectorSceneClip[],
  audioTimeline: AudioTimelineBeat[] | undefined,
  totalAudioDurationSec: number | undefined,
): { clips: VectorSceneClip[]; exactSync: boolean } {
  if (clips.length === 0) return { clips, exactSync: false };

  if (audioTimeline && audioTimeline.length > 0) {
    const ordered = [...audioTimeline].sort((a, b) => a.start_sec - b.start_sec);
    const totalDur = totalAudioDurationSec && totalAudioDurationSec > 2
      ? totalAudioDurationSec
      : ordered[ordered.length - 1].end_sec;

    if (totalDur > 2) {
      let cursor = 0;
      const n = clips.length;
      const synced = clips.map((clip, idx) => {
        let end: number;
        if (idx === n - 1) {
          end = totalDur;
        } else {
          const beatIdx = Math.min(ordered.length - 1, Math.max(0, Math.round(((idx + 1) * ordered.length) / n) - 1));
          const rawEnd = ordered[beatIdx]?.end_sec ?? ((idx + 1) * totalDur) / n;
          end = Math.max(cursor + 1.5, Math.min(totalDur - (n - 1 - idx) * 1.2, rawEnd));
        }
        const dur = Number(Math.max(1.5, end - cursor).toFixed(2));
        const next: VectorSceneClip = {
          ...clip,
          startSec: Number(cursor.toFixed(3)),
          endSec: Number(end.toFixed(3)),
          durationSec: dur,
        };
        cursor = end;
        return next;
      });
      return { clips: synced, exactSync: true };
    }
  }

  if (totalAudioDurationSec && totalAudioDurationSec > 2) {
    const capped = Math.min(MAX_VECTOR_VIDEO_SECONDS, totalAudioDurationSec);
    const weights = clips.map((c) => Math.max(16, (c.subtitle || "").length));
    const sumW = weights.reduce((a, b) => a + b, 0);
    let cursor = 0;
    const synced = clips.map((c, idx) => {
      const dur = Number(
        Math.max(2.5, Math.min(20, idx === clips.length - 1 ? capped - cursor : (weights[idx] / sumW) * capped)).toFixed(2),
      );
      const startSec = Number(cursor.toFixed(3));
      cursor += dur;
      return { ...c, startSec, endSec: Number(cursor.toFixed(3)), durationSec: dur };
    });
    return { clips: synced, exactSync: false };
  }

  let cursor = 0;
  const timed = clips.map((c) => {
    const dur = Math.max(2.5, c.durationSec);
    const startSec = Number(cursor.toFixed(3));
    cursor += dur;
    return { ...c, startSec, endSec: Number(cursor.toFixed(3)), durationSec: dur };
  });
  return { clips: timed, exactSync: false };
}

export function scaleVectorClipsToDuration(clips: VectorSceneClip[], targetSec: number): VectorSceneClip[] {
  if (clips.length === 0 || !Number.isFinite(targetSec) || targetSec <= 2) return clips;
  const capped = Math.min(MAX_VECTOR_VIDEO_SECONDS, targetSec);
  const current = clips.reduce((s, c) => s + Math.max(2, c.durationSec), 0);
  if (current <= 0) return clips;
  const ratio = capped / current;
  let cursor = 0;
  return clips.map((c, i) => {
    const dur = Number(
      Math.max(2.5, Math.min(20, i === clips.length - 1 ? capped - cursor : c.durationSec * ratio)).toFixed(1),
    );
    const startSec = Number(cursor.toFixed(3));
    cursor += dur;
    return { ...c, durationSec: dur, startSec, endSec: Number(cursor.toFixed(3)) };
  });
}

/**
 * Compile a StoryVerse project (preferring its LLM-planned `comicReelPlan` if available,
 * otherwise converting the selected episode's script scenes) into a VectorComicScript
 * locked to StoryVerse's exact `audioTimeline`.
 */
export function compileVectorScriptFromProject(
  project: StoryProject,
  episode?: EpisodeScript,
  options?: {
    aspectRatio?: AspectRatio;
    layout?: ComicReelLayout;
    characters?: Array<{ name: string }>;
    audioTimeline?: AudioTimelineBeat[];
    audioDurationSec?: number;
  },
): VectorComicScript {
  const ep = episode || project.episodes[0];
  const aspectRatio = options?.aspectRatio ?? project.production.aspectRatio ?? "9:16";
  const layout = options?.layout ?? project.comicReelPlan?.layout ?? "single";
  const prop = inferPropForGenre(project.genre);
  const labels = inferSettingLabels(project.genre);
  const { lead, other } = buildCastStyles(project, options?.characters);
  const timeline = options?.audioTimeline ?? project.audioTimeline;
  const totalAudioDur = options?.audioDurationSec ?? ep?.audioDurationSeconds ?? project.audioDurationSeconds;

  const plan: ComicReelPlan | undefined = project.comicReelPlan;
  let rawClips: VectorSceneClip[] = [];

  if (plan && plan.panels && plan.panels.length > 0) {
    rawClips = plan.panels.map((p: ComicReelPanel, idx: number) => {
      const text = `${p.caption} ${p.stamp_text || ""} ${p.image_prompt || ""}`;
      const backendArch = typeof p.archetype === "string" ? (p.archetype as VectorSceneArchetype) : undefined;
      const archetype =
        backendArch && ALLOWED_ARCHETYPES.has(backendArch)
          ? backendArch
          : inferArchetypeFromText(text, idx, plan.panels.length);
      const meta = VECTOR_ARCHETYPES.find((a) => a.value === archetype);
      const backendTheme = p.theme === "warm" || p.theme === "cool" ? p.theme : undefined;
      const theme: "warm" | "cool" = backendTheme ?? meta?.defaultTheme ?? (idx < plan.panels.length / 2 ? "warm" : "cool");
      const hookRaw =
        idx === 0 && plan.hook_banner
          ? plan.hook_banner
          : idx === plan.panels.length - 1 && plan.punchline_banner
            ? plan.punchline_banner
            : p.caption.slice(0, 42);
      const backendTone = p.stamp_tone;
      const stampTone: VectorStampTone =
        backendTone === "red" || backendTone === "gold" || backendTone === "green"
          ? backendTone
          : archetype === "mistake" || archetype === "calendar_loss"
            ? "red"
            : archetype === "cash_stamp"
              ? "green"
              : "gold";
      const speechBubble =
        typeof p.speech_bubble === "string" && p.speech_bubble.trim()
          ? p.speech_bubble.trim().slice(0, 56)
          : archetype === "setup" || archetype === "walkout" || archetype === "doorway_sendoff" || archetype === "clever"
            ? p.caption.slice(0, 48)
            : undefined;
      const metricText =
        typeof p.metric_text === "string" && p.metric_text.trim()
          ? p.metric_text.trim().slice(0, 14)
          : archetype === "stopwatch_return"
            ? "5 MIN"
            : archetype === "calendar_loss"
              ? "30 DAYS"
              : archetype === "brain_idea"
                ? "?"
                : undefined;

      return {
        id: `vp-${p.panel_number}-${idx}`,
        order: idx + 1,
        label: `${String(idx + 1).padStart(2, "0")} · ${meta?.shortLabel || p.speaker}`,
        archetype,
        hookBanner: wrapUpperLines(hookRaw, 26).join("\n"),
        speechBubble,
        stampText: p.stamp_text ? wrapUpperLines(p.stamp_text, 16).join("\n") : undefined,
        stampTone,
        metricText,
        settingLeftLabel: labels.left,
        settingRightLabel: labels.right,
        subtitle: p.caption,
        speaker: p.speaker,
        durationSec: Math.max(2.5, Math.min(18, Number(p.duration_seconds) || 5.0)),
        startSec: typeof p.start_sec === "number" ? p.start_sec : undefined,
        endSec: typeof p.end_sec === "number" ? p.end_sec : undefined,
        theme,
        prop:
          p.prop === "boomerang" || p.prop === "prism" || p.prop === "scroll" || p.prop === "key"
            ? p.prop
            : prop,
        atmosphere: inferAtmosphereForGenre(project.genre, archetype),
        leadActor: theme === "cool" ? { ...lead, headwearColor: "#6f8e83" } : { ...lead },
        otherActor: { ...other },
      };
    });
  } else if (ep && ep.scenes && ep.scenes.length > 0) {
    // Expand each scene into 1–3 crisp visual beats from action + dialogue
    const beats: Array<{ speaker: string; text: string; slug: string }> = [];
    for (const sc of ep.scenes) {
      if (sc.actionOpening?.trim()) {
        beats.push({ speaker: "NARRATOR", text: sc.actionOpening.trim(), slug: sc.slugline });
      }
      for (const dl of sc.dialogue || []) {
        if (dl.line?.trim()) {
          beats.push({ speaker: dl.speaker || lead.name, text: dl.line.trim(), slug: sc.slugline });
        }
      }
      if (sc.actionClosing?.trim()) {
        beats.push({ speaker: "NARRATOR", text: sc.actionClosing.trim(), slug: sc.slugline });
      }
    }
    const cappedBeats = beats.slice(0, 24);
    rawClips = cappedBeats.map((b, idx) => {
      const archetype = inferArchetypeFromText(`${b.slug} ${b.text}`, idx, cappedBeats.length);
      const meta = VECTOR_ARCHETYPES.find((a) => a.value === archetype);
      const theme: "warm" | "cool" = meta?.defaultTheme ?? "warm";
      return {
        id: `vs-${ep.number}-${idx}`,
        order: idx + 1,
        label: `${String(idx + 1).padStart(2, "0")} · ${meta?.shortLabel || b.speaker}`,
        archetype,
        hookBanner: wrapUpperLines(
          idx === 0 ? project.title : idx === cappedBeats.length - 1 ? `FINALE · ${project.title}` : b.slug || `BEAT ${idx + 1}`,
          26,
        ).join("\n"),
        speechBubble:
          b.speaker.toUpperCase() !== "NARRATOR" &&
          (archetype === "setup" || archetype === "walkout" || archetype === "doorway_sendoff" || archetype === "clever")
            ? b.text.slice(0, 48)
            : undefined,
        stampText:
          archetype === "mistake"
            ? "WATCH OUT!"
            : archetype === "cash_stamp"
              ? "LOCKED IN"
              : archetype === "payoff"
                ? "WELL PLAYED!"
                : undefined,
        stampTone: archetype === "mistake" || archetype === "calendar_loss" ? "red" : archetype === "cash_stamp" ? "green" : "gold",
        metricText:
          archetype === "stopwatch_return"
            ? "5 MIN"
            : archetype === "calendar_loss"
              ? "30 DAYS"
              : archetype === "brain_idea"
                ? "?"
                : undefined,
        settingLeftLabel: labels.left,
        settingRightLabel: labels.right,
        subtitle: b.text.slice(0, 160),
        speaker: b.speaker,
        durationSec: Math.max(3.5, Math.min(10, Math.round((b.text.split(/\s+/).length / 2.4 + 1.5) * 2) / 2)),
        theme,
        prop,
        atmosphere: inferAtmosphereForGenre(project.genre, archetype),
        leadActor: theme === "cool" ? { ...lead, headwearColor: "#6f8e83" } : { ...lead },
        otherActor: { ...other },
      };
    });
  }

  if (rawClips.length === 0) {
    return {
      ...DEMO_VECTOR_SHORT_SCRIPT,
      id: `vec-${project.id}`,
      title: project.title || DEMO_VECTOR_SHORT_SCRIPT.title,
      aspectRatio,
      layout,
    };
  }

  const { clips, exactSync } = applyExactTimeline(rawClips, timeline, totalAudioDur);
  return {
    id: `vec-${project.id}-${ep?.number ?? 1}`,
    title: ep ? `${project.title} — Ep ${String(ep.number).padStart(2, "0")}` : project.title,
    aspectRatio,
    layout,
    exactSync,
    palette: DEFAULT_VECTOR_PALETTE,
    clips,
  };
}

// ── Math & Canvas Drawing Primitives ──────────────────────────────────

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeInOutQuad(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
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

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function wrapTextToLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const candidate = line ? `${line} ${w}` : w;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawPaperTexture(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const rand = seededRand(1337);
  ctx.save();
  const dots = Math.round((w * h) / 1050);
  for (let i = 0; i < dots; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(60,42,20,0.025)" : "rgba(255,255,255,0.055)";
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
  ctx.restore();
}

function drawAtmosphereOverlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  effect: VectorAtmosphere,
  timeSec: number,
  seed = 42,
) {
  if (!effect || effect === "none") return;
  const rand = seededRand(seed);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  if (effect === "rain") {
    ctx.strokeStyle = "rgba(40, 62, 82, 0.28)";
    ctx.lineWidth = Math.max(1.2, w / 520);
    ctx.beginPath();
    for (let i = 0; i < 65; i++) {
      const rx = rand() * w;
      const ry = rand() * h;
      const speed = 340 + rand() * 300;
      const len = 18 + rand() * 24;
      const px = x + ((rx - timeSec * speed * 0.22 + w * 10) % w);
      const py = y + ((ry + timeSec * speed) % h);
      ctx.moveTo(px, py);
      ctx.lineTo(px - len * 0.22, py + len);
    }
    ctx.stroke();
  } else if (effect === "dust") {
    for (let i = 0; i < 32; i++) {
      const bx = rand() * w;
      const by = rand() * h;
      const r = 1.6 + rand() * 3.4;
      const px = x + ((bx + Math.sin(timeSec * (0.4 + rand() * 0.5) + i) * 24 + w * 4) % w);
      const py = y + ((by - timeSec * (10 + rand() * 14) + h * 10) % h);
      const alpha = 0.18 + 0.26 * (0.5 + 0.5 * Math.sin(timeSec * 1.6 + i * 1.7));
      ctx.fillStyle = `rgba(244, 197, 78, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === "sparkles") {
    for (let i = 0; i < 18; i++) {
      const px = x + rand() * w;
      const py = y + rand() * h;
      const phase = (timeSec * (1.2 + rand() * 1.1) + i * 0.9) % (Math.PI * 2);
      const s = Math.max(0, Math.sin(phase));
      if (s < 0.2) continue;
      drawSparkle(ctx, px, py, (5 + rand() * 9) * s, "#f4c54e", s * 0.85);
    }
  } else if (effect === "ember") {
    for (let i = 0; i < 28; i++) {
      const bx = rand() * w;
      const by = rand() * h;
      const px = x + ((bx + Math.sin(timeSec * 1.7 + i) * 18 + w * 4) % w);
      const py = y + ((by - timeSec * (32 + rand() * 42) + h * 10) % h);
      const alpha = 0.35 + 0.45 * Math.abs(Math.sin(timeSec * 2.1 + i));
      ctx.fillStyle = `rgba(225, 72, 23, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, 2 + rand() * 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (effect === "scanlines") {
    ctx.fillStyle = "rgba(20, 18, 16, 0.065)";
    for (let sy = y; sy < y + h; sy += 5) {
      ctx.fillRect(x, sy, w, 1.5);
    }
  }
  ctx.restore();
}

function drawCleanEditorialBackdrop(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  pw: number,
  ph: number,
  bgHex: string,
  rayColor = "rgba(30,27,24,0.035)",
) {
  ctx.save();
  ctx.fillStyle = bgHex;
  ctx.fillRect(px, py, pw, ph);

  ctx.save();
  ctx.translate(px + pw / 2, py + ph * 0.44);
  ctx.fillStyle = rayColor;
  for (let i = 0; i < 14; i++) {
    ctx.rotate((Math.PI * 2) / 14);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-28, -ph);
    ctx.lineTo(28, -ph);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = "rgba(30,27,24,0.05)";
  for (let gx = px + 28; gx < px + pw - 20; gx += 44) {
    for (let gy = py + 28; gy < py + ph - 20; gy += 44) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawSparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? size : size * 0.28;
    const a = (i * Math.PI) / 4;
    if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawDustPuff(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, alpha: number, ink: string) {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha = clamp01(alpha);
  ctx.fillStyle = "#fbf6ea";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(-14, 6, 16, 0, Math.PI * 2);
  ctx.arc(8, -4, 22, 0, Math.PI * 2);
  ctx.arc(24, 8, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawCashBill(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, scale = 1, ink = "#1e1b18") {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#7ec487";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 2.6;
  roundRectPath(ctx, -26, -13, 52, 26, 3);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#3c7a49";
  ctx.lineWidth = 1.8;
  roundRectPath(ctx, -21, -9, 42, 18, 2);
  ctx.stroke();
  ctx.fillStyle = "#3c7a49";
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCashBundle(ctx: CanvasRenderingContext2D, x: number, y: number, scale = 1, ink = "#1e1b18") {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#6fb979" : "#85cb8e";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -56, -i * 11 - 14, 112, 26, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = "#f4c54e";
  ctx.fillRect(-16, -47, 32, 59);
  ctx.strokeRect(-16, -47, 32, 59);
  ctx.fillStyle = ink;
  ctx.font = "900 18px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("★", 0, -17);
  ctx.restore();
}

function drawPriceTagBadge(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  angle: number,
  bgColor: string,
  textColor: string,
  ink: string,
  scale = 1,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.font = "900 26px Inter, system-ui, sans-serif";
  const tw = Math.max(88, ctx.measureText(text).width + 44);
  const th = 50;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-tw / 2 - 4, 0);
  ctx.quadraticCurveTo(-tw / 2 - 22, -16, -tw / 2 - 12, -30);
  ctx.stroke();

  ctx.fillStyle = ink;
  roundRectPath(ctx, -tw / 2 + 4, -th / 2 + 4, tw, th, 8);
  ctx.fill();

  ctx.fillStyle = bgColor;
  ctx.lineWidth = 3.5;
  roundRectPath(ctx, -tw / 2, -th / 2, tw, th, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f4ede0";
  ctx.beginPath();
  ctx.arc(-tw / 2 + 12, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 8, 1);
  ctx.restore();
}

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  tailX: number,
  tailY: number,
  progress: number,
  ink: string,
) {
  if (progress <= 0 || !text.trim()) return;
  const pop = easeOutBack(Math.min(1, progress / 0.28));
  ctx.save();
  ctx.font = "800 22px Inter, system-ui, sans-serif";
  const lines = wrapTextToLines(ctx, text, 280).slice(0, 3);
  const maxW = Math.max(120, ...lines.map((l) => ctx.measureText(l).width));
  const bw = maxW + 40;
  const bh = lines.length * 29 + 28;

  ctx.translate(cx, cy);
  ctx.scale(pop, pop);

  ctx.fillStyle = ink;
  roundRectPath(ctx, -bw / 2 + 5, -bh / 2 + 5, bw, bh, 18);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.moveTo(-14, bh / 2 - 4);
  ctx.lineTo(tailX - cx, tailY - cy);
  ctx.lineTo(14, bh / 2 - 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-16, bh / 2 - 8, 32, 8);

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    const ly = -((lines.length - 1) * 29) / 2 + i * 29;
    ctx.fillText(line, 0, ly + 1);
  });
  ctx.restore();
}

function drawWallClock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  tSec: number,
  label: string,
  ink: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.lineWidth = 2.5;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r - 10), Math.sin(a) * (r - 10));
    ctx.lineTo(Math.cos(a) * (r - 4), Math.sin(a) * (r - 4));
    ctx.stroke();
  }
  const sweep = (tSec * 0.45) % (Math.PI * 0.65);
  ctx.fillStyle = "rgba(225,72,23,0.28)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, r - 6, -Math.PI / 2, -Math.PI / 2 + sweep);
  ctx.closePath();
  ctx.fill();

  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -r * 0.56);
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(-Math.PI / 2 + sweep) * (r * 0.72), Math.sin(-Math.PI / 2 + sweep) * (r * 0.72));
  ctx.stroke();

  ctx.fillStyle = "#e14817";
  roundRectPath(ctx, -38, r + 6, 76, 26, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 13px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, r + 19);
  ctx.restore();
}

function drawShoeIllustration(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  squash: number,
  ink: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  ctx.fillStyle = "rgba(30,27,24,0.14)";
  ctx.beginPath();
  ctx.ellipse(0, 62, 165, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  const midH = lerp(34, 20, squash);
  ctx.fillStyle = "#f8f5ec";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(-148, 56);
  ctx.lineTo(156, 56);
  ctx.quadraticCurveTo(166, 56 - midH / 2, 152, 56 - midH);
  ctx.lineTo(-142, 56 - midH);
  ctx.quadraticCurveTo(-162, 56 - midH / 2, -148, 56);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#57c986";
  for (let i = 0; i < 3; i++) {
    roundRectPath(ctx, -108 + i * 52, 56 - midH + 6, 36, Math.max(6, midH - 12), 4);
    ctx.fill();
    ctx.stroke();
  }

  ctx.fillStyle = "#335c55";
  ctx.beginPath();
  ctx.moveTo(-140, 56 - midH);
  ctx.quadraticCurveTo(-150, -34 + squash * 16, -92, -62 + squash * 16);
  ctx.lineTo(-42, -32 + squash * 14);
  ctx.lineTo(18, -70 + squash * 16);
  ctx.lineTo(116, -4 + squash * 10);
  ctx.quadraticCurveTo(164, 16, 150, 56 - midH);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#f4c54e";
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 7]);
  ctx.beginPath();
  ctx.moveTo(-112, 56 - midH - 14);
  ctx.quadraticCurveTo(20, 56 - midH - 28, 126, 56 - midH - 10);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "#e14817";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-64, 10 + squash * 10);
  ctx.quadraticCurveTo(18, 2 + squash * 8, 86, -16 + squash * 8);
  ctx.quadraticCurveTo(32, 24 + squash * 8, -64, 10 + squash * 10);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  for (let i = 0; i < 4; i++) {
    const lx = 26 + i * 20;
    const ly = -50 + i * 11 + squash * 12;
    ctx.beginPath();
    ctx.moveTo(lx - 8, ly - 8);
    ctx.lineTo(lx + 10, ly + 8);
    ctx.stroke();
  }
  ctx.restore();
}

function drawThrownProp(
  ctx: CanvasRenderingContext2D,
  prop: VectorPropType,
  x: number,
  y: number,
  angle: number,
  scale: number,
  ink: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.6;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (prop === "boomerang") {
    ctx.fillStyle = "#e89d42";
    ctx.beginPath();
    ctx.moveTo(-34, 24);
    ctx.quadraticCurveTo(-5, -24, 34, -28);
    ctx.quadraticCurveTo(44, -22, 36, -12);
    ctx.quadraticCurveTo(5, -2, -20, 32);
    ctx.quadraticCurveTo(-30, 38, -34, 24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#d93d2f";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(12, -16);
    ctx.lineTo(22, -9);
    ctx.moveTo(-15, 14);
    ctx.lineTo(-5, 21);
    ctx.stroke();
  } else if (prop === "prism") {
    ctx.fillStyle = "#f5b342";
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.lineTo(24, 0);
    ctx.lineTo(0, 32);
    ctx.lineTo(-24, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,244,210,0.88)";
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(10, -2);
    ctx.lineTo(0, 16);
    ctx.lineTo(-10, -2);
    ctx.closePath();
    ctx.fill();
  } else if (prop === "scroll") {
    ctx.fillStyle = "#f6e3ba";
    roundRectPath(ctx, -24, -13, 48, 26, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#d93d2f";
    ctx.fillRect(-5, -13, 10, 26);
  } else {
    ctx.fillStyle = "#f2ba36";
    ctx.beginPath();
    ctx.arc(-16, 0, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3, 0);
    ctx.lineTo(28, 0);
    ctx.lineTo(28, 10);
    ctx.moveTo(18, 0);
    ctx.lineTo(18, 9);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHead(
  ctx: CanvasRenderingContext2D,
  style: VectorCharacterStyle,
  x: number,
  y: number,
  radius: number,
  expr: VectorExpression,
  timeSec: number,
  facing: 1 | -1,
  ink: string,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);

  const tilt =
    expr === "dizzy"
      ? Math.sin(timeSec * 8) * 0.14
      : expr === "panic"
        ? Math.sin(timeSec * 18) * 0.05
        : expr === "happy"
          ? -0.05 + Math.sin(timeSec * 3) * 0.03
          : expr === "sad"
            ? 0.09
            : 0;
  ctx.rotate(tilt);

  ctx.fillStyle = "#f6ead4";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (style.headwear === "turban") {
    ctx.fillStyle = style.headwearColor;
    ctx.beginPath();
    ctx.ellipse(0, -radius * 0.62, radius * 1.16, radius * 0.62, -0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, -radius * 0.48, radius * 0.92, Math.PI * 1.12, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -radius * 0.72, radius * 0.75, Math.PI * 1.05, Math.PI * 1.88);
    ctx.stroke();
    ctx.fillStyle = "#f2ba36";
    ctx.beginPath();
    ctx.arc(radius * 0.15, -radius * 0.72, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (style.headwear === "cap") {
    ctx.fillStyle = style.headwearColor;
    ctx.beginPath();
    ctx.arc(0, -radius * 0.25, radius * 0.98, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(radius * 0.2, -radius * 0.25);
    ctx.lineTo(radius * 1.28, -radius * 0.18);
    ctx.lineTo(radius * 0.75, -radius * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (style.headwear === "bob") {
    ctx.fillStyle = style.headwearColor;
    ctx.beginPath();
    ctx.arc(0, -radius * 0.12, radius * 1.04, Math.PI * 0.85, Math.PI * 2.15);
    ctx.lineTo(radius * 1.0, radius * 0.35);
    ctx.lineTo(radius * 0.75, radius * 0.15);
    ctx.lineTo(-radius * 0.75, radius * 0.15);
    ctx.lineTo(-radius * 1.0, radius * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const blink = expr !== "panic" && expr !== "dizzy" && Math.sin(timeSec * 2.1 + radius) > 0.96;
  const eyeY = -radius * 0.05;
  const leftEyeX = -radius * 0.12;
  const rightEyeX = radius * 0.36;

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";

  if (expr === "dizzy") {
    [leftEyeX, rightEyeX].forEach((ex) => {
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 4.5; a += 0.35) {
        const sr = a * 1.05;
        const px = ex + Math.cos(a + timeSec * 8) * sr;
        const py = eyeY + Math.sin(a + timeSec * 8) * sr;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    });
  } else if (blink) {
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 6, eyeY);
    ctx.lineTo(leftEyeX + 6, eyeY);
    ctx.moveTo(rightEyeX - 6, eyeY);
    ctx.lineTo(rightEyeX + 6, eyeY);
    ctx.stroke();
  } else if (expr === "happy") {
    ctx.beginPath();
    ctx.arc(leftEyeX, eyeY + 2, 7, Math.PI, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rightEyeX, eyeY + 2, 7, Math.PI, 0);
    ctx.stroke();
  } else if (expr === "panic") {
    [leftEyeX, rightEyeX].forEach((ex) => {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex, eyeY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(ex + 2, eyeY, 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(leftEyeX, eyeY, 4.4, 0, Math.PI * 2);
    ctx.arc(rightEyeX, eyeY, 4.4, 0, Math.PI * 2);
    ctx.fill();
  }

  if (expr === "angry") {
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 9, eyeY - 13);
    ctx.lineTo(leftEyeX + 7, eyeY - 7);
    ctx.moveTo(rightEyeX - 7, eyeY - 7);
    ctx.lineTo(rightEyeX + 9, eyeY - 13);
    ctx.stroke();
  } else if (expr === "worried" || expr === "panic" || expr === "sad") {
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(leftEyeX - 8, eyeY - 9);
    ctx.lineTo(leftEyeX + 7, eyeY - 15);
    ctx.moveTo(rightEyeX - 7, eyeY - 15);
    ctx.lineTo(rightEyeX + 8, eyeY - 9);
    ctx.stroke();
  }

  if (style.hasGlasses) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(leftEyeX, eyeY, 11.5, 0, Math.PI * 2);
    ctx.arc(rightEyeX, eyeY, 11.5, 0, Math.PI * 2);
    ctx.moveTo(leftEyeX + 11.5, eyeY);
    ctx.lineTo(rightEyeX - 11.5, eyeY);
    ctx.stroke();
  }

  if (style.hasMustache) {
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(radius * 0.12, radius * 0.24);
    ctx.quadraticCurveTo(-radius * 0.12, radius * 0.12, -radius * 0.26, radius * 0.36);
    ctx.quadraticCurveTo(-radius * 0.02, radius * 0.42, radius * 0.12, radius * 0.28);
    ctx.quadraticCurveTo(radius * 0.28, radius * 0.42, radius * 0.5, radius * 0.36);
    ctx.quadraticCurveTo(radius * 0.34, radius * 0.12, radius * 0.12, radius * 0.24);
    ctx.fill();
  }

  const mouthX = radius * 0.12;
  const mouthY = radius * 0.44;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  if (expr === "panic") {
    ctx.fillStyle = "#992d26";
    ctx.beginPath();
    ctx.ellipse(mouthX, mouthY + 2, 12, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(mouthX - 7, mouthY - 10, 14, 6);
  } else if (expr === "happy" || expr === "smug") {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY - 5, 12, 0.15, Math.PI - 0.15);
    ctx.stroke();
  } else if (expr === "worried" || expr === "sad") {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY + 9, 9, Math.PI + 0.3, -0.3);
    ctx.stroke();
  } else if (expr === "angry") {
    ctx.fillStyle = "#ffffff";
    roundRectPath(ctx, mouthX - 11, mouthY - 5, 22, 10, 2);
    ctx.fill();
    ctx.stroke();
  } else if (expr === "dizzy") {
    ctx.beginPath();
    ctx.arc(mouthX, mouthY + 1, 7, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(mouthX - 7, mouthY);
    ctx.lineTo(mouthX + 7, mouthY);
    ctx.stroke();
  }

  if (expr === "panic" || expr === "worried") {
    const dropY = -radius * 0.35 + ((timeSec * 42) % 28);
    ctx.fillStyle = "#6ec6f5";
    ctx.beginPath();
    ctx.ellipse(-radius * 0.88, dropY, 5, 8.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      const a = Math.PI * 0.72 + i * 0.28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (radius + 10), Math.sin(a) * (radius + 10));
      ctx.lineTo(Math.cos(a) * (radius + 24), Math.sin(a) * (radius + 24));
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawArticulatedCharacter(
  ctx: CanvasRenderingContext2D,
  options: {
    style: VectorCharacterStyle;
    x: number;
    y: number;
    scale?: number;
    facing?: 1 | -1;
    walkPhase?: number;
    isWalking?: boolean;
    isRunning?: boolean;
    expr: VectorExpression;
    timeSec: number;
    leftArmAngle?: number;
    rightArmAngle?: number;
    carryingBag?: boolean;
    holdingCash?: boolean;
    fallDown?: number;
    behindCounter?: boolean;
    ink: string;
  },
) {
  const {
    style,
    x,
    y,
    scale = 1,
    facing = 1,
    walkPhase = 0,
    isWalking = false,
    isRunning = false,
    expr,
    timeSec,
    leftArmAngle = 0.6,
    rightArmAngle = -0.5,
    carryingBag = false,
    holdingCash = false,
    fallDown = 0,
    behindCounter = false,
    ink,
  } = options;

  ctx.save();
  const bob = isRunning
    ? Math.abs(Math.sin(walkPhase)) * -18
    : isWalking
      ? Math.abs(Math.sin(walkPhase)) * -10
      : Math.sin(timeSec * 3.2) * 3;
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);

  if (isRunning) ctx.rotate(facing * 0.14);
  if (fallDown > 0) ctx.rotate(fallDown * (facing === 1 ? -1.25 : 1.25));

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = ink;

  if (!behindCounter) {
    ctx.fillStyle = "rgba(30,27,24,0.16)";
    ctx.beginPath();
    ctx.ellipse(0, 4, 42, 10, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  if (!behindCounter) {
    const legSwing = isRunning ? Math.sin(walkPhase) * 0.85 : isWalking ? Math.sin(walkPhase) * 0.55 : 0;
    const kneeBend = isRunning || isWalking ? Math.max(0, Math.cos(walkPhase)) * 18 : 0;
    ctx.lineWidth = 5;

    ctx.beginPath();
    ctx.moveTo(-7, -76);
    ctx.lineTo(-7 - Math.sin(legSwing) * 34, -38 - kneeBend * 0.5);
    ctx.lineTo(-7 - Math.sin(legSwing) * 52, -2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(7, -76);
    ctx.lineTo(7 + Math.sin(legSwing) * 34, -38);
    ctx.lineTo(7 + Math.sin(legSwing) * 52, -2);
    ctx.stroke();
  }

  ctx.fillStyle = style.outfitColor;
  ctx.lineWidth = 3.8;
  ctx.beginPath();
  ctx.moveTo(-28, -148);
  ctx.lineTo(28, -148);
  ctx.lineTo(35, -70);
  ctx.lineTo(-35, -70);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(-8, -146, 16, 74);

  ctx.lineWidth = 4.6;
  const shoulderY = -132;
  const lx = -24 + Math.cos(leftArmAngle) * 50;
  const ly = shoulderY + Math.sin(leftArmAngle) * 50;
  ctx.beginPath();
  ctx.moveTo(-24, shoulderY);
  ctx.lineTo(lx, ly);
  ctx.stroke();
  ctx.fillStyle = "#f6ead4";
  ctx.beginPath();
  ctx.arc(lx, ly, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const rx = 24 + Math.cos(rightArmAngle) * 54;
  const ry = shoulderY + Math.sin(rightArmAngle) * 54;
  ctx.beginPath();
  ctx.moveTo(24, shoulderY);
  ctx.lineTo(rx, ry);
  ctx.stroke();
  ctx.fillStyle = "#f6ead4";
  ctx.beginPath();
  ctx.arc(rx, ry, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (carryingBag) {
    ctx.fillStyle = style.bagColor || "#e14817";
    ctx.lineWidth = 3;
    roundRectPath(ctx, rx - 21, ry + 7, 42, 48, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx, ry + 7, 11, Math.PI, 0);
    ctx.stroke();
  }

  if (holdingCash) {
    drawCashBill(ctx, lx - 6, ly - 5, -0.25, 0.9, ink);
    drawCashBill(ctx, lx + 4, ly + 2, 0.16, 0.9, ink);
  }

  drawHead(ctx, style, 0, -184, 40, expr, timeSec, facing, ink);
  ctx.restore();
}

function drawInteriorBackdrop(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: VectorComicPalette,
  variant: "warm" | "cool",
) {
  const wallColor = variant === "warm" ? pal.topWall : pal.bottomWall;
  const accentColor = variant === "warm" ? pal.topAccent : pal.bottomAccent;
  const floorColor = variant === "warm" ? pal.topFloor : pal.bottomFloor;
  const ink = pal.ink;

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  ctx.fillStyle = wallColor;
  ctx.fillRect(x, y, w, h);

  ctx.save();
  ctx.translate(x + w * 0.5, y + h * 0.42);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  for (let i = 0; i < 12; i++) {
    ctx.rotate(Math.PI / 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-40, -h);
    ctx.lineTo(40, -h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const archX = x + 32;
  const archW = w * 0.58;
  const archTop = y + 48;
  const floorY = y + h * 0.72;

  ctx.fillStyle = accentColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.8;
  roundRectPath(ctx, archX, archTop, archW, floorY - archTop + 12, 36);
  ctx.fill();
  ctx.stroke();

  const shelfCols =
    variant === "warm"
      ? ["#f2d6a2", "#d97652", "#e8b663", "#f7f1e3"]
      : ["#dbe9e1", "#7ea698", "#f2ba36", "#f7f1e3"];
  for (let row = 0; row < 4; row++) {
    const sy = archTop + 92 + row * 116;
    if (sy > floorY - 24) break;
    ctx.fillStyle = variant === "warm" ? "#63331e" : "#3c564f";
    ctx.fillRect(archX + 18, sy, archW - 36, 12);
    ctx.strokeRect(archX + 18, sy, archW - 36, 12);
    for (let col = 0; col < 4; col++) {
      const gx = archX + 34 + col * ((archW - 102) / 3);
      const gh = 42 + ((row + col) % 2) * 18;
      ctx.fillStyle = shelfCols[(row + col) % shelfCols.length];
      roundRectPath(ctx, gx, sy - gh, 42, gh, 6);
      ctx.fill();
      ctx.stroke();
    }
  }

  ctx.strokeStyle = ink;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y);
  ctx.lineTo(x + w * 0.5, y + 66);
  ctx.stroke();
  ctx.fillStyle = variant === "warm" ? "#f4c54e" : "#eef5f0";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5 - 38, y + 96);
  ctx.quadraticCurveTo(x + w * 0.5, y + 52, x + w * 0.5 + 38, y + 96);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const cone = ctx.createRadialGradient(x + w * 0.5, y + 110, 12, x + w * 0.5, y + 260, 260);
  cone.addColorStop(0, "rgba(255, 240, 185, 0.25)");
  cone.addColorStop(1, "rgba(255, 240, 185, 0)");
  ctx.fillStyle = cone;
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = variant === "warm" ? "#f8f2e4" : "#e5efe9";
  ctx.fillRect(x + w * 0.68, archTop + 34, w * 0.26, floorY - archTop - 22);
  ctx.strokeRect(x + w * 0.68, archTop + 34, w * 0.26, floorY - archTop - 22);
  ctx.fillStyle = "#f4c54e";
  roundRectPath(ctx, x + w * 0.71, archTop + 50, w * 0.2, 34, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = "800 12px monospace";
  ctx.textAlign = "center";
  ctx.fillText(variant === "warm" ? "EXIT →" : "WELCOME", x + w * 0.81, archTop + 72);

  ctx.fillStyle = floorColor;
  ctx.fillRect(x, floorY, w, h - (floorY - y));
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x, floorY);
  ctx.lineTo(x + w, floorY);
  ctx.stroke();

  ctx.strokeStyle = "rgba(30,27,24,0.12)";
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(x + (w / 6) * i, floorY);
    ctx.lineTo(x + (w / 6) * i - 44, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCounter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  topColor: string,
  ink: string,
  withRegister = false,
) {
  ctx.save();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = topColor;
  ctx.fillRect(x - 14, y - 18, w + 28, 20);
  ctx.strokeRect(x - 14, y - 18, w + 28, 20);

  if (withRegister) {
    ctx.fillStyle = "#d3ddd8";
    roundRectPath(ctx, x + 28, y - 68, 74, 50, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#334d46";
    ctx.fillRect(x + 38, y - 58, 42, 16);
    ctx.fillStyle = "#89a39b";
    roundRectPath(ctx, x + 32, y - 86, 36, 18, 4);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawComicStamp(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  progress: number,
  bgColor: string,
  textColor: string,
  rotationRad: number,
  ink: string,
) {
  if (progress <= 0 || !text.trim()) return;
  const slam = easeOutBack(Math.min(1, progress / 0.28));
  const scale = progress < 0.28 ? lerp(2.2, 1, slam) : 1 + Math.sin(progress * 8) * 0.014;
  const alpha = clamp01(progress / 0.1);
  const lines = text.split("\n");
  const fontSize = lines.length > 1 ? 38 : 44;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotationRad);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;

  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
  const maxW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const boxW = Math.min(580, maxW + 56);
  const boxH = lines.length * (fontSize + 8) + 34;

  ctx.fillStyle = ink;
  roundRectPath(ctx, -boxW / 2 + 7, -boxH / 2 + 7, boxW, boxH, 12);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4.5;
  roundRectPath(ctx, -boxW / 2 - 7, -boxH / 2 - 7, boxW + 14, boxH + 14, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = bgColor;
  roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 10);
  ctx.fill();

  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    const ly = -((lines.length - 1) * (fontSize + 8)) / 2 + i * (fontSize + 8);
    ctx.fillText(line, 0, ly + 1, boxW - 28);
  });
  ctx.restore();
}

function drawRedX(ctx: CanvasRenderingContext2D, cx: number, cy: number, progress: number, ink: string) {
  if (progress <= 0) return;
  const scale = easeOutBack(Math.min(1, progress / 0.25));
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.lineWidth = 20;
  ctx.lineCap = "round";
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.moveTo(-30, -30);
  ctx.lineTo(30, 30);
  ctx.moveTo(30, -30);
  ctx.lineTo(-30, 30);
  ctx.stroke();
  ctx.lineWidth = 13;
  ctx.strokeStyle = "#d93d2f";
  ctx.beginPath();
  ctx.moveTo(-30, -30);
  ctx.lineTo(30, 30);
  ctx.moveTo(30, -30);
  ctx.lineTo(-30, 30);
  ctx.stroke();
  ctx.restore();
}

function drawCheckBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, ink: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = r * 0.24;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-r * 0.42, r * 0.04);
  ctx.lineTo(-r * 0.08, r * 0.36);
  ctx.lineTo(r * 0.46, -r * 0.28);
  ctx.stroke();
  ctx.restore();
}

function drawStoreFacade(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  w: number,
  h: number,
  awningColor: string,
  wallColor: string,
  signText: string,
  ink: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = wallColor;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  roundRectPath(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f4c54e";
  roundRectPath(ctx, -w * 0.42, -h / 2 - 42, w * 0.84, 38, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = ink;
  ctx.font = "900 18px Inter, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(signText, 0, -h / 2 - 22, w * 0.76);

  ctx.fillStyle = "#334d46";
  roundRectPath(ctx, -w * 0.34, h * 0.06, w * 0.28, h * 0.44, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#dfeff2";
  roundRectPath(ctx, w * 0.04, h * 0.06, w * 0.32, h * 0.28, 4);
  ctx.fill();
  ctx.stroke();

  const stripes = 6;
  const sw = (w + 18) / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? awningColor : "#fcfcfa";
    const sx = -w / 2 - 9 + i * sw;
    ctx.beginPath();
    ctx.moveTo(sx, -h / 2 + 24);
    ctx.lineTo(sx + sw, -h / 2 + 24);
    ctx.lineTo(sx + sw, -h / 2 + 64);
    ctx.arc(sx + sw / 2, -h / 2 + 64, sw / 2, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawRainCloud(ctx: CanvasRenderingContext2D, cx: number, cy: number, tSec: number, ink: string) {
  ctx.save();
  ctx.translate(cx, cy + Math.sin(tSec * 2.4) * 6);
  ctx.fillStyle = "#6f7c86";
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-52, 6, 36, 0, Math.PI * 2);
  ctx.arc(-10, -18, 46, 0, Math.PI * 2);
  ctx.arc(38, -6, 38, 0, Math.PI * 2);
  ctx.arc(62, 16, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#53a5d6";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  for (let i = 0; i < 6; i++) {
    const rx = -55 + i * 22;
    const ry = 46 + ((tSec * 140 + i * 33) % 105);
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 5, ry + 18);
    ctx.stroke();
  }
  ctx.restore();
}

function stampColorForTone(pal: VectorComicPalette, tone?: VectorStampTone): { bg: string; fg: string } {
  if (tone === "red") return { bg: pal.stampRed, fg: "#ffffff" };
  if (tone === "green") return { bg: pal.stampGreen, fg: "#ffffff" };
  return { bg: pal.stampGold, fg: pal.ink };
}

// ── Scene Metaphor Renderer (designed in virtual 656×910 box, auto-fitted to ANY aspect ratio!) ──

const VIRTUAL_W = 656;
const VIRTUAL_H = 910;

function renderVirtualSceneMetaphor(
  ctx: CanvasRenderingContext2D,
  clip: VectorSceneClip,
  pal: VectorComicPalette,
  elapsedSec: number,
  tNorm: number,
) {
  const px = 0;
  const py = 0;
  const pw = VIRTUAL_W;
  const ph = VIRTUAL_H;
  const ink = pal.ink;
  const floorY = ph * 0.72 + 170;
  const leadX = 215;
  const leftLabel = (clip.settingLeftLabel || "YOUR SIDE").toUpperCase();
  const rightLabel = (clip.settingRightLabel || "OTHER SIDE").toUpperCase();

  switch (clip.archetype) {
    case "setup": {
      drawInteriorBackdrop(ctx, px, py, pw, ph, pal, clip.theme);
      const walkIn = easeOutCubic(clamp01(tNorm / 0.45));
      const otherX = lerp(710, 465, walkIn);
      drawWallClock(ctx, 110, 148, 52, elapsedSec * 6, clip.metricText && clip.metricText.includes("MIN") ? clip.metricText : "15 MIN", ink);
      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: leadX,
        y: floorY - 38,
        scale: 1.24,
        facing: 1,
        expr: "happy",
        timeSec: elapsedSec,
        leftArmAngle: 0.7,
        rightArmAngle: -0.5 + Math.sin(elapsedSec * 5) * 0.25,
        behindCounter: true,
        ink,
      });
      drawCounter(ctx, 56, ph * 0.65, 300, 185, "#f0e2c8", "#b8764b", ink, true);
      if (clip.metricText) {
        drawPriceTagBadge(ctx, clip.metricText, 245, ph * 0.56 + Math.sin(elapsedSec * 3) * 4, -0.09, "#f4c54e", ink, ink, 0.92);
      }
      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: floorY,
        scale: 1.2,
        facing: -1,
        isWalking: walkIn < 0.96,
        walkPhase: elapsedSec * 10,
        expr: "calm",
        timeSec: elapsedSec,
        leftArmAngle: 0.85,
        rightArmAngle: 0.45,
        carryingBag: true,
        ink,
      });
      if (clip.speechBubble && tNorm > 0.28) {
        drawSpeechBubble(ctx, clip.speechBubble, 455, ph * 0.3, otherX - 18, ph * 0.46, tNorm - 0.28, ink);
      }
      break;
    }

    case "walkout": {
      drawInteriorBackdrop(ctx, px, py, pw, ph, pal, clip.theme);
      const walkOut = easeInOutQuad(clamp01((tNorm - 0.1) / 0.7));
      const otherX = lerp(420, 605, walkOut);
      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: leadX,
        y: floorY - 38,
        scale: 1.24,
        facing: 1,
        expr: tNorm > 0.2 ? "worried" : "calm",
        timeSec: elapsedSec,
        leftArmAngle: tNorm > 0.25 ? -0.9 : 0.7,
        rightArmAngle: tNorm > 0.25 ? -0.45 + Math.sin(elapsedSec * 12) * 0.18 : 0.6,
        behindCounter: true,
        ink,
      });
      drawCounter(ctx, 56, ph * 0.65, 300, 185, "#f0e2c8", "#b8764b", ink, true);
      if (tNorm > 0.22) {
        drawDustPuff(ctx, otherX - 80, floorY - 22, 0.9 + walkOut * 0.4, 0.85 - walkOut * 0.3, ink);
      }
      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: floorY,
        scale: 1.2,
        facing: 1,
        isWalking: tNorm > 0.1,
        walkPhase: elapsedSec * 11,
        expr: "calm",
        timeSec: elapsedSec,
        leftArmAngle: 0.9,
        rightArmAngle: 0.45,
        carryingBag: true,
        ink,
      });
      if (clip.speechBubble && tNorm > 0.14) {
        drawSpeechBubble(ctx, clip.speechBubble, 440, ph * 0.27, otherX - 10, ph * 0.43, tNorm - 0.14, ink);
      }
      break;
    }

    case "reaction_split": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#f2e8dd", "rgba(217,61,47,0.04)");
      ctx.fillStyle = "#e5d9c8";
      ctx.fillRect(0, ph * 0.78, pw, ph * 0.22);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, ph * 0.78);
      ctx.lineTo(pw, ph * 0.78);
      ctx.stroke();

      const isAngryPhase = tNorm < 0.48;
      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: 185,
        y: ph * 0.78,
        scale: 1.32,
        facing: 1,
        expr: isAngryPhase ? "angry" : "panic",
        timeSec: elapsedSec,
        leftArmAngle: isAngryPhase ? -0.9 : -1.1 + Math.sin(elapsedSec * 14) * 0.2,
        rightArmAngle: isAngryPhase ? -0.2 + Math.sin(elapsedSec * 16) * 0.25 : 0.4,
        ink,
      });

      const tagDrop = easeOutCubic(clamp01((tNorm - 0.2) / 0.5));
      drawPriceTagBadge(
        ctx,
        clip.metricText || "-200",
        lerp(255, 295, tagDrop),
        lerp(ph * 0.48, ph * 0.68, tagDrop),
        lerp(-0.1, 0.35, tagDrop),
        "#d93d2f",
        "#ffffff",
        ink,
        1.1,
      );

      const otherX = lerp(440, 560, easeInOutQuad(tNorm));
      drawRainCloud(ctx, otherX - 10, ph * 0.22, elapsedSec, ink);
      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: ph * 0.78,
        scale: 1.18,
        facing: 1,
        isWalking: true,
        walkPhase: elapsedSec * 6.5,
        expr: "sad",
        timeSec: elapsedSec,
        carryingBag: true,
        ink,
      });

      if (tNorm > 0.1 && tNorm < 0.55) {
        drawComicStamp(ctx, "NO!!", 185, 165, tNorm - 0.1, "#d93d2f", "#ffffff", -0.08, ink);
      }
      break;
    }

    case "mistake": {
      drawInteriorBackdrop(ctx, px, py, pw, ph, pal, "warm");
      const move = easeOutCubic(clamp01(tNorm / 0.45));
      const otherX = lerp(445, 585, move);
      const isDizzy = tNorm > 0.56;

      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: leadX,
        y: floorY - 38,
        scale: 1.26,
        facing: 1,
        expr: isDizzy ? "dizzy" : "panic",
        timeSec: elapsedSec,
        leftArmAngle: -1.1 + Math.sin(elapsedSec * 16) * 0.3,
        rightArmAngle: -0.1,
        fallDown: isDizzy ? easeOutCubic((tNorm - 0.56) / 0.22) * 0.5 : 0,
        behindCounter: true,
        ink,
      });
      drawCounter(ctx, 56, ph * 0.65, 300, 185, "#f0e2c8", "#b8764b", ink, false);

      ctx.strokeStyle = "rgba(30,27,24,0.35)";
      ctx.lineWidth = 4;
      for (let i = 0; i < 5; i++) {
        const ly = 310 + i * 54;
        ctx.beginPath();
        ctx.moveTo(otherX - 140, ly);
        ctx.lineTo(otherX - 55, ly);
        ctx.stroke();
      }
      if (tNorm > 0.14 && tNorm < 0.48) {
        ctx.strokeStyle = ink;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(leadX + 68, ph * 0.52);
        ctx.quadraticCurveTo((leadX + otherX) / 2, ph * 0.44, otherX - 30, ph * 0.53);
        ctx.stroke();
      }

      const dp = clamp01(tNorm / 0.72);
      drawDustPuff(ctx, otherX - 85, floorY - 28, 0.9 + dp * 0.7, 1 - dp * 0.85, ink);
      drawDustPuff(ctx, otherX - 140, floorY - 12, 0.75 + dp * 0.5, 0.9 - dp * 0.85, ink);

      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: floorY,
        scale: 1.2,
        facing: 1,
        isWalking: !isDizzy,
        walkPhase: elapsedSec * 15,
        expr: isDizzy ? "dizzy" : "angry",
        timeSec: elapsedSec,
        leftArmAngle: -0.9,
        rightArmAngle: 0.35,
        carryingBag: true,
        fallDown: isDizzy ? easeOutCubic((tNorm - 0.56) / 0.24) * 0.4 : 0,
        ink,
      });

      if (tNorm >= 0.42) {
        drawRedX(ctx, pw * 0.5, 92, tNorm - 0.42, ink);
        if (clip.stampText) {
          const st = stampColorForTone(pal, clip.stampTone || "red");
          drawComicStamp(ctx, clip.stampText, pw * 0.5, ph * 0.42, tNorm - 0.42, st.bg, st.fg, -0.11, ink);
        }
      }
      break;
    }

    case "doorway_sendoff": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#edf4ef", "rgba(32,122,73,0.05)");
      const groundY = ph * 0.78;
      const doorX = 68;
      const doorW = 290;
      const doorTop = 150;
      ctx.fillStyle = "#c8ddd3";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      roundRectPath(ctx, doorX - 24, doorTop - 24, doorW + 48, groundY - doorTop + 24, 150);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fdf8ec";
      roundRectPath(ctx, doorX, doorTop, doorW, groundY - doorTop, 130);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#dce6df";
      ctx.fillRect(0, groundY, pw, ph - groundY);
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(pw, groundY);
      ctx.stroke();

      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: doorX + doorW * 0.52,
        y: groundY,
        scale: 1.38,
        facing: 1,
        expr: "happy",
        timeSec: elapsedSec,
        leftArmAngle: 0.7,
        rightArmAngle: -0.75 + Math.sin(elapsedSec * 7) * 0.35,
        ink,
      });

      for (let i = 0; i < 6; i++) {
        drawSparkle(ctx, doorX + 20 + i * 52, doorTop + 30 + Math.sin(elapsedSec * 4 + i) * 18, 12, "#f4c54e", 0.9);
      }

      const otherX = lerp(415, 565, easeInOutQuad(tNorm));
      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: groundY,
        scale: 1.18,
        facing: tNorm > 0.65 ? -1 : 1,
        isWalking: tNorm < 0.75,
        walkPhase: elapsedSec * 8,
        expr: "happy",
        timeSec: elapsedSec,
        carryingBag: true,
        ink,
      });

      if (clip.speechBubble && tNorm > 0.14) {
        drawSpeechBubble(ctx, clip.speechBubble, 390, 150, doorX + doorW * 0.6, 310, tNorm - 0.14, ink);
      }
      break;
    }

    case "brain_idea": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#f7f3e8", "rgba(242,186,54,0.08)");
      const cx = pw / 2;
      const cy = ph * 0.54;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = "#253242";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-70, 220);
      ctx.lineTo(-70, 110);
      ctx.arc(-10, -24, 152, Math.PI * 0.62, Math.PI * 1.92);
      ctx.lineTo(156, 36);
      ctx.lineTo(126, 70);
      ctx.lineTo(136, 108);
      ctx.lineTo(94, 132);
      ctx.lineTo(94, 220);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f9e3d9";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(-8, -32, 102, 74, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = "#c46c5c";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.arc(i * 30, -32 + (i % 2) * 14, 20, Math.PI * 0.1, Math.PI * 1.15);
        ctx.stroke();
      }

      const dropT = easeOutBack(clamp01((tNorm - 0.12) / 0.38));
      const impact = clamp01((tNorm - 0.44) / 0.56);
      const qY = lerp(-340, -34, dropT);
      if (impact > 0) {
        const ringR = 26 + impact * 170;
        ctx.strokeStyle = `rgba(244,197,78,${1 - impact})`;
        ctx.lineWidth = 10 * (1 - impact * 0.6);
        ctx.beginPath();
        ctx.arc(-8, -32, ringR, 0, Math.PI * 2);
        ctx.stroke();

        const glow = ctx.createRadialGradient(-8, -32, 10, -8, -32, 165);
        glow.addColorStop(0, "rgba(255,220,90,0.68)");
        glow.addColorStop(1, "rgba(255,220,90,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(-8, -32, 165, 0, Math.PI * 2);
        ctx.fill();
      }

      const glyph = clip.metricText || "?";
      ctx.save();
      ctx.translate(-8, qY);
      ctx.scale(1 + Math.sin(elapsedSec * 6) * 0.06, 1 + Math.sin(elapsedSec * 6) * 0.06);
      ctx.fillStyle = "#f4c54e";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.font = "900 58px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(glyph, 0, 3);
      ctx.restore();

      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + elapsedSec * 0.4;
        const dist = 165 + Math.sin(elapsedSec * 4 + i) * 18;
        drawSparkle(ctx, Math.cos(a) * dist, -32 + Math.sin(a) * dist, 14, "#f4c54e", impact > 0 ? 0.95 : 0.35);
      }
      ctx.restore();
      break;
    }

    case "stopwatch_return": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#edf5f0", "rgba(87,201,134,0.06)");
      const cx = pw / 2;
      const cy = ph * 0.5;
      const loopProg = easeInOutQuad(clamp01(tNorm / 0.8));
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = pal.trailGreen;
      ctx.lineWidth = 28;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, 224, -Math.PI * 0.72, -Math.PI * 0.72 + loopProg * Math.PI * 1.72);
      ctx.stroke();

      const tipA = -Math.PI * 0.72 + loopProg * Math.PI * 1.72;
      ctx.save();
      ctx.translate(Math.cos(tipA) * 224, Math.sin(tipA) * 224);
      ctx.rotate(tipA + Math.PI / 2);
      ctx.fillStyle = pal.trailGreen;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -26);
      ctx.lineTo(28, 20);
      ctx.lineTo(-28, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = "#c8c3b8";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      roundRectPath(ctx, -28, -196, 56, 34, 8);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -214, 24, Math.PI, 0);
      ctx.stroke();

      ctx.fillStyle = "#e5e2da";
      ctx.beginPath();
      ctx.arc(0, 0, 162, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, 0, 136, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(244,197,78,0.45)";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 128, -Math.PI / 2, -Math.PI / 2 + easeOutCubic(tNorm) * Math.PI * 0.9);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 110, Math.sin(a) * 110);
        ctx.lineTo(Math.cos(a) * 128, Math.sin(a) * 128);
        ctx.stroke();
      }

      const handAngle = -Math.PI / 2 + elapsedSec * 2.8;
      ctx.strokeStyle = "#e14817";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(handAngle) * 102, Math.sin(handAngle) * 102);
      ctx.stroke();

      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#111110";
      roundRectPath(ctx, -96, 178, 192, 58, 29);
      ctx.fill();
      ctx.fillStyle = "#f4c54e";
      ctx.font = "900 32px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(clip.metricText || "5 MIN", 0, 208);
      ctx.restore();
      break;
    }

    case "running_discount": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#f6f2e9", "rgba(30,27,24,0.03)");
      const groundY = ph * 0.78;
      ctx.fillStyle = "#e5ded0";
      ctx.fillRect(0, groundY, pw, ph - groundY);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(pw, groundY);
      ctx.stroke();

      ctx.strokeStyle = "rgba(30,27,24,0.22)";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      for (let i = 0; i < 8; i++) {
        const lx = pw - ((elapsedSec * 620 + i * 130) % (pw + 180));
        const ly = 150 + i * 68;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + 95, ly);
        ctx.stroke();
      }

      drawDustPuff(ctx, 145, groundY - 22, 1.0 + Math.sin(elapsedSec * 12) * 0.14, 0.88, ink);
      drawDustPuff(ctx, 88, groundY - 12, 0.75, 0.72, ink);

      const runnerX = lerp(220, 440, easeInOutQuad(Math.min(1, tNorm * 1.15)));
      drawArticulatedCharacter(ctx, {
        style: { ...clip.otherActor, headwear: clip.otherActor.headwear === "none" ? "cap" : clip.otherActor.headwear, headwearColor: "#e14817" },
        x: runnerX,
        y: groundY,
        scale: 1.38,
        facing: 1,
        isRunning: true,
        walkPhase: elapsedSec * 18,
        expr: "happy",
        timeSec: elapsedSec,
        leftArmAngle: -0.9 + Math.sin(elapsedSec * 18) * 0.6,
        rightArmAngle: 0.2 - Math.sin(elapsedSec * 18) * 0.6,
        holdingCash: true,
        ink,
      });

      const bx = runnerX - 185;
      const by = ph * 0.36 + Math.sin(elapsedSec * 9) * 14;
      drawPriceTagBadge(ctx, clip.metricText || "FAST!", bx, by, -0.14, "#d93d2f", "#ffffff", ink, 1.25);
      drawRedX(ctx, bx + 54, by - 46, Math.min(1, tNorm * 2.2), ink);
      break;
    }

    case "cash_stamp": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#edf5ef", "rgba(32,122,73,0.05)");
      const tableY = ph * 0.64;
      ctx.fillStyle = "#e5dac7";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      ctx.fillRect(0, tableY, pw, ph - tableY);
      ctx.beginPath();
      ctx.moveTo(0, tableY);
      ctx.lineTo(pw, tableY);
      ctx.stroke();

      const drop1 = easeOutBack(clamp01(tNorm / 0.25));
      const drop2 = easeOutBack(clamp01((tNorm - 0.14) / 0.25));
      const drop3 = easeOutBack(clamp01((tNorm - 0.28) / 0.25));
      drawCashBundle(ctx, pw / 2 - 110, lerp(-80, tableY - 6, drop1), 1.32, ink);
      drawCashBundle(ctx, pw / 2 + 110, lerp(-80, tableY - 6, drop2), 1.32, ink);
      drawCashBundle(ctx, pw / 2, lerp(-120, tableY - 56, drop3), 1.42, ink);

      const stampPhase = clamp01((tNorm - 0.44) / 0.18);
      const stampLift = clamp01((tNorm - 0.66) / 0.2);
      const stampY = tNorm < 0.66
        ? lerp(120, tableY - 140, easeOutCubic(stampPhase))
        : lerp(tableY - 140, 120, easeInOutQuad(stampLift));

      if (tNorm > 0.36 && tNorm < 0.94) {
        ctx.save();
        ctx.translate(pw / 2 + 78, stampY);
        ctx.rotate(0.14);
        ctx.fillStyle = "#8e4f32";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4.5;
        roundRectPath(ctx, -26, -120, 52, 86, 22);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#b8764b";
        roundRectPath(ctx, -74, -40, 148, 34, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#207a49";
        ctx.fillRect(-68, -6, 136, 14);
        ctx.strokeRect(-68, -6, 136, 14);
        ctx.restore();
      }

      if (tNorm >= 0.56) {
        const st = stampColorForTone(pal, clip.stampTone || "green");
        drawComicStamp(ctx, clip.stampText || "APPROVED", pw / 2, tableY - 220, tNorm - 0.56, st.bg, st.fg, -0.09, ink);
        for (let i = 0; i < 6; i++) {
          drawSparkle(ctx, 110 + i * 86, 170 + Math.sin(elapsedSec * 5 + i) * 20, 14, "#f4c54e", 0.92);
        }
      }
      if (clip.metricText) {
        drawPriceTagBadge(ctx, clip.metricText, pw / 2, tableY + 95, 0, "#111110", "#f4c54e", ink, 1.2);
      }
      break;
    }

    case "shop_counter": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, clip.theme === "cool" ? "#eaf3ee" : "#f6eee4", "rgba(30,27,24,0.03)");
      const groundY = ph * 0.8;
      ctx.fillStyle = "#dcd7cb";
      ctx.fillRect(0, groundY, pw, ph - groundY);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(pw, groundY);
      ctx.stroke();

      drawStoreFacade(
        ctx,
        pw / 2,
        groundY - 175,
        420,
        350,
        clip.theme === "cool" ? "#4e6c64" : "#d93d2f",
        "#fcfcfa",
        clip.theme === "cool" ? leftLabel : "DAILY COUNT",
        ink,
      );

      const numVal = Math.floor(21 + tNorm * 3.9);
      const digits = String(numVal).padStart(3, "0").split("");
      ctx.save();
      ctx.translate(pw / 2, 150);
      digits.forEach((d, idx) => {
        const fx = -108 + idx * 108;
        ctx.fillStyle = "#111110";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 4;
        roundRectPath(ctx, fx - 44, -56, 88, 112, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f4c54e";
        ctx.font = "900 66px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(d, fx, 4);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fx - 40, 0);
        ctx.lineTo(fx + 40, 0);
        ctx.stroke();
      });
      ctx.restore();

      for (let i = 0; i < 3; i++) {
        drawArticulatedCharacter(ctx, {
          style: clip.otherActor,
          x: lerp(90 + i * 165, 170 + i * 165, tNorm),
          y: groundY + 12,
          scale: 0.62,
          facing: 1,
          isWalking: true,
          walkPhase: elapsedSec * 10 + i * 1.5,
          expr: clip.theme === "cool" ? "happy" : "calm",
          timeSec: elapsedSec,
          carryingBag: true,
          ink,
        });
      }

      if (clip.metricText) {
        drawPriceTagBadge(ctx, clip.metricText, pw - 110, 280, 0.08, clip.theme === "cool" ? "#207a49" : "#d93d2f", "#ffffff", ink, 1.0);
      }
      break;
    }

    case "calendar_loss": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, clip.theme === "cool" ? "#edf5ef" : "#f7ece6", "rgba(217,61,47,0.04)");
      const cx = pw / 2;
      const cy = ph * 0.46;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = ink;
      roundRectPath(ctx, -172, -166, 360, 360, 22);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      roundRectPath(ctx, -180, -174, 360, 360, 22);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = clip.theme === "cool" ? "#207a49" : "#d93d2f";
      roundRectPath(ctx, -180, -174, 360, 96, 20);
      ctx.fill();
      ctx.stroke();
      ctx.fillRect(-177, -100, 354, 24);

      ctx.fillStyle = "#f4ede0";
      [-105, -35, 35, 105].forEach((rx) => {
        roundRectPath(ctx, rx - 10, -206, 20, 56, 10);
        ctx.fill();
        ctx.stroke();
      });

      ctx.fillStyle = "#ffffff";
      ctx.font = "900 30px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(clip.metricText || "30 DAYS", 0, -124);

      const dayNum = Math.min(30, Math.max(1, Math.round(lerp(1, 30, easeOutCubic(Math.min(1, tNorm / 0.56))))));
      ctx.fillStyle = ink;
      ctx.font = "900 176px Inter, sans-serif";
      ctx.fillText(String(dayNum).padStart(2, "0"), 0, 52);

      if (tNorm < 0.56) {
        const flip = Math.sin(elapsedSec * 28) * 18;
        ctx.fillStyle = "rgba(244,237,224,0.8)";
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(180, 120);
        ctx.lineTo(130 - flip, 186);
        ctx.lineTo(180, 186);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      if (tNorm > 0.52 && clip.stampText) {
        const st = stampColorForTone(pal, clip.stampTone || (clip.theme === "cool" ? "green" : "red"));
        drawComicStamp(ctx, clip.stampText, cx, ph * 0.78, tNorm - 0.52, st.bg, st.fg, -0.06, ink);
      }
      break;
    }

    case "cash_box_leak": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, clip.theme === "cool" ? "#eaf4ee" : "#f6eee4", "rgba(242,186,54,0.06)");
      const cx = pw / 2;
      const boxY = ph * 0.62;
      ctx.fillStyle = "rgba(30,27,24,0.14)";
      ctx.beginPath();
      ctx.ellipse(cx, boxY + 135, 210, 26, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, boxY - 60);
      ctx.fillStyle = "#73452a";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      roundRectPath(ctx, -185, -135, 370, 140, 18);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#d49a3a";
      ctx.fillRect(-185, -24, 370, 20);
      ctx.strokeRect(-185, -24, 370, 20);
      ctx.restore();

      for (let i = 0; i < 6; i++) {
        const localT = clamp01(((tNorm * 1.45 - i * 0.14) % 1 + 1) % 1);
        const startX = clip.theme === "cool" ? 80 + i * 25 : pw - 90 - i * 25;
        const bx = lerp(startX, cx + (i - 2.5) * 26, easeInOutQuad(localT));
        const by = lerp(120, boxY - 30, localT) - Math.sin(localT * Math.PI) * 140;
        drawCashBill(ctx, bx, by, localT * 3 + i, 1.35, ink);
      }

      ctx.fillStyle = "#9e5d34";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 5;
      roundRectPath(ctx, cx - 190, boxY - 60, 380, 190, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f4c54e";
      roundRectPath(ctx, cx - 42, boxY - 12, 84, 72, 10);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(cx, boxY + 18, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(cx - 4, boxY + 18, 8, 22);

      ctx.fillStyle = "#d49a3a";
      ctx.fillRect(cx - 190, boxY + 76, 380, 18);
      ctx.strokeRect(cx - 190, boxY + 76, 380, 18);

      ctx.fillStyle = "#111110";
      roundRectPath(ctx, cx - 115, boxY + 148, 230, 50, 25);
      ctx.fill();
      ctx.fillStyle = clip.theme === "cool" ? "#57c986" : "#f4c54e";
      ctx.font = "900 22px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(clip.theme === "cool" ? `${leftLabel} ↑` : `${rightLabel} →`, cx, boxY + 174);
      break;
    }

    case "product_macro": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#f7f4ec", "rgba(51,92,85,0.05)");
      const cx = pw / 2;
      const cy = ph * 0.56;
      const pressCycle = Math.max(0, Math.sin(elapsedSec * 2.6));
      drawShoeIllustration(ctx, cx, cy, 1.45, pressCycle * 0.85, ink);

      const fingerY = lerp(cy - 220, cy - 122, pressCycle);
      ctx.save();
      ctx.translate(cx - 60, fingerY);
      ctx.fillStyle = "#f6ead4";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4.5;
      roundRectPath(ctx, -28, -190, 56, 175, 28);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fceee3";
      roundRectPath(ctx, -18, -50, 36, 26, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      const magX = cx + 88 + Math.sin(elapsedSec * 1.9) * 38;
      const magY = cy + 6 + Math.cos(elapsedSec * 2.1) * 16;
      ctx.save();
      ctx.translate(magX, magY);
      ctx.beginPath();
      ctx.moveTo(52, 52);
      ctx.lineTo(132, 132);
      ctx.lineWidth = 28;
      ctx.lineCap = "round";
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.lineWidth = 18;
      ctx.strokeStyle = "#8e4f32";
      ctx.stroke();

      ctx.fillStyle = "rgba(220, 244, 248, 0.55)";
      ctx.strokeStyle = ink;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(0, 0, 74, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, 54, Math.PI * 1.1, Math.PI * 1.55);
      ctx.stroke();
      ctx.restore();

      drawCheckBadge(ctx, cx + 210, 170, 42, "#207a49", ink);
      if (clip.metricText) {
        drawPriceTagBadge(ctx, clip.metricText, cx - 150, 175, -0.06, "#f4c54e", ink, ink, 1.0);
      }
      break;
    }

    case "shop_compare": {
      drawCleanEditorialBackdrop(ctx, px, py, pw, ph, "#f4f0e7", "rgba(30,27,24,0.03)");
      const groundY = ph * 0.72;
      ctx.fillStyle = "#e0dbd0";
      ctx.fillRect(0, groundY, pw, ph - groundY);
      ctx.strokeStyle = ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(pw, groundY);
      ctx.stroke();

      drawStoreFacade(ctx, 175, groundY - 125, 230, 250, "#4e6c64", "#fcfcfa", leftLabel, ink);
      drawCheckBadge(ctx, 175, 190, 44, "#207a49", ink);

      ctx.fillStyle = "#111110";
      ctx.beginPath();
      ctx.arc(pw / 2, groundY - 135, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f4c54e";
      ctx.font = "900 28px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("VS", pw / 2, groundY - 134);

      drawStoreFacade(ctx, pw - 175, groundY - 125, 230, 250, "#d93d2f", "#f4ede0", rightLabel, ink);
      drawPriceTagBadge(ctx, clip.metricText || "LOWER COST", pw - 175, 190, Math.sin(elapsedSec * 4) * 0.08, "#d93d2f", "#ffffff", ink, 0.96);

      ctx.save();
      ctx.font = "800 18px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#207a49";
      roundRectPath(ctx, 60, groundY + 42, 230, 48, 24);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText("QUALITY + TRUST", 175, groundY + 67);

      ctx.fillStyle = "#d93d2f";
      roundRectPath(ctx, pw - 290, groundY + 42, 230, 48, 24);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText("SHORTCUT ONLY", pw - 175, groundY + 67);
      ctx.restore();
      break;
    }

    case "clever": {
      drawInteriorBackdrop(ctx, px, py, pw, ph, pal, "cool");
      const throwStart = 0.28;
      const flightT = clamp01((tNorm - throwStart) / 0.7);
      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: leadX,
        y: floorY - 38,
        scale: 1.24,
        facing: 1,
        expr: tNorm > 0.35 ? "happy" : "smug",
        timeSec: elapsedSec,
        leftArmAngle: 0.7,
        rightArmAngle: tNorm > 0.24 && tNorm < 0.4 ? -0.75 : -0.25 + Math.sin(elapsedSec * 5) * 0.14,
        behindCounter: true,
        ink,
      });
      drawCounter(ctx, 56, ph * 0.65, 300, 185, "#b8cbc2", "#5b766c", ink, true);

      if (tNorm > 0.3) {
        ctx.save();
        ctx.globalAlpha = clamp01((tNorm - 0.3) / 0.2) * 0.7;
        ctx.strokeStyle = pal.trailGreen;
        ctx.lineWidth = 42;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(leadX + 95, ph * 0.43);
        ctx.bezierCurveTo(420, ph * 0.16, 690, ph * 0.42, 620, ph * 0.6);
        ctx.stroke();
        ctx.strokeStyle = "#fff3b8";
        ctx.lineWidth = 10;
        ctx.stroke();
        ctx.restore();
      }

      if (tNorm >= throwStart) {
        const bx = lerp(leadX + 95, 645, easeOutCubic(flightT));
        const by = lerp(ph * 0.44, ph * 0.24, Math.sin(flightT * Math.PI));
        drawSparkle(ctx, bx - 24, by - 18, 18, "#ffe57a", 0.95);
        drawSparkle(ctx, bx + 20, by + 16, 12, "#ffffff", 0.9);
        drawThrownProp(ctx, clip.prop, bx, by, elapsedSec * 14, 1.25, ink);
      } else {
        drawThrownProp(ctx, clip.prop, leadX + 96, ph * 0.42, -0.35, 1.15, ink);
      }

      const otherX = lerp(480, 590, easeOutCubic(clamp01(tNorm / 0.6)));
      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: floorY,
        scale: 1.18,
        facing: tNorm > 0.55 ? -1 : 1,
        isWalking: tNorm < 0.55,
        walkPhase: elapsedSec * 9,
        expr: tNorm > 0.55 ? "happy" : "calm",
        timeSec: elapsedSec,
        carryingBag: true,
        ink,
      });

      if (clip.speechBubble && tNorm > 0.08 && tNorm < 0.56) {
        drawSpeechBubble(ctx, clip.speechBubble, 260, ph * 0.22, leadX + 12, ph * 0.36, tNorm - 0.08, ink);
      }
      break;
    }

    case "payoff":
    default: {
      drawInteriorBackdrop(ctx, px, py, pw, ph, pal, "cool");
      const returnT = easeOutCubic(clamp01(tNorm / 0.44));
      const otherX = lerp(700, 465, returnT);

      drawArticulatedCharacter(ctx, {
        style: clip.leadActor,
        x: leadX,
        y: floorY - 38,
        scale: 1.24,
        facing: 1,
        expr: "happy",
        timeSec: elapsedSec,
        leftArmAngle: -0.35,
        rightArmAngle: -0.4 + Math.sin(elapsedSec * 7) * 0.2,
        behindCounter: true,
        ink,
      });
      drawCounter(ctx, 56, ph * 0.65, 300, 185, "#b8cbc2", "#5b766c", ink, true);

      const swoA = tNorm < 0.68 ? 0.72 : 0.72 * (1 - clamp01((tNorm - 0.68) / 0.3));
      ctx.save();
      ctx.globalAlpha = swoA;
      ctx.strokeStyle = pal.trailGreen;
      ctx.lineWidth = 44;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(680, ph * 0.32);
      ctx.bezierCurveTo(560, ph * 0.58, 390, ph * 0.6, leadX + 96, ph * 0.4);
      ctx.stroke();
      ctx.strokeStyle = "#fff3b8";
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.restore();

      const bt = clamp01(tNorm / 0.36);
      const propX = lerp(650, leadX + 94, easeInOutQuad(bt));
      const propY = lerp(ph * 0.34, ph * 0.4, bt) + Math.sin(bt * Math.PI) * 90;
      drawThrownProp(ctx, clip.prop, propX, propY, bt < 0.98 ? elapsedSec * 14 : -0.4, 1.15, ink);

      drawArticulatedCharacter(ctx, {
        style: clip.otherActor,
        x: otherX,
        y: floorY,
        scale: 1.22,
        facing: -1,
        isWalking: returnT < 0.95,
        walkPhase: elapsedSec * 10,
        expr: "happy",
        timeSec: elapsedSec,
        leftArmAngle: -0.35,
        rightArmAngle: -0.25,
        holdingCash: true,
        ink,
      });

      if (tNorm > 0.28) {
        const bp = clamp01((tNorm - 0.28) / 0.52);
        const rand = seededRand(88);
        for (let i = 0; i < 12; i++) {
          const a = -Math.PI * 0.9 + rand() * Math.PI * 1.15;
          const dist = (70 + rand() * 210) * easeOutCubic(bp);
          const bx = otherX - 65 + Math.cos(a) * dist;
          const by = ph * 0.48 + Math.sin(a) * dist + bp * 42;
          drawCashBill(ctx, bx, by, (rand() - 0.5) * 1.5 + elapsedSec * (i % 2 === 0 ? 1.6 : -1.6), 1.08, ink);
        }
        for (let i = 0; i < 9; i++) {
          drawSparkle(ctx, 90 + i * 62, 185 + Math.sin(elapsedSec * 4 + i * 1.1) * 44, 12 + Math.sin(elapsedSec * 6 + i) * 6, "#ffe57a", 0.95);
        }
      }

      if (tNorm > 0.36 && clip.stampText) {
        const st = stampColorForTone(pal, clip.stampTone || "gold");
        drawComicStamp(ctx, clip.stampText, pw * 0.52, 126, tNorm - 0.36, st.bg, st.fg, 0.03, ink);
      }
      break;
    }
  }
}

function renderPanelInsideBox(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  clip: VectorSceneClip,
  pal: VectorComicPalette,
  elapsedSec: number,
  isActive: boolean,
  totalClipsCount?: number,
) {
  const dur = Math.max(2.5, clip.durationSec);
  const tNorm = isActive ? clamp01(elapsedSec / dur) : 0.35;
  const ink = pal.ink;

  ctx.save();
  roundRectPath(ctx, bx, by, bw, bh, 12);
  ctx.clip();

  // Fill background matching scene mood so widescreen/square never show black bars inside the comic panel
  ctx.fillStyle = clip.theme === "cool" ? pal.bottomWall : pal.topWall;
  ctx.fillRect(bx, by, bw, bh);

  // Subtle dynamic push-in camera
  const camZoom = isActive
    ? clip.archetype === "mistake" || clip.archetype === "reaction_split"
      ? 1 + easeOutCubic(clamp01(tNorm / 0.6)) * 0.045
      : clip.archetype === "payoff"
        ? 1.03 - easeInOutQuad(tNorm) * 0.03
        : 1 + easeInOutQuad(tNorm) * 0.035
    : 1.0;

  // Contain virtual 656×910 scene cleanly inside any panel box (9:16, 16:9, or 1:1)
  const scale = Math.min(bw / VIRTUAL_W, bh / VIRTUAL_H) * camZoom;
  // Slightly cover-fill vertically on portrait so there are zero side margins
  const coverBoost = bw / bh < 0.85 ? Math.max(scale, (bw / VIRTUAL_W) * camZoom) : scale;
  const drawW = VIRTUAL_W * coverBoost;
  const drawH = VIRTUAL_H * coverBoost;
  const ox = bx + (bw - drawW) / 2;
  const oy = by + (bh - drawH) / 2;

  ctx.save();
  ctx.translate(ox, oy);
  ctx.scale(coverBoost, coverBoost);
  renderVirtualSceneMetaphor(ctx, clip, pal, isActive ? elapsedSec : 1.8, tNorm);
  ctx.restore();

  // Live atmospheric particle overlay (rain, dust, sparkles, embers, scanlines)
  if (clip.atmosphere && clip.atmosphere !== "none") {
    drawAtmosphereOverlay(ctx, bx, by, bw, bh, clip.atmosphere, isActive ? elapsedSec : 1.2, clip.order * 97 + 13);
  }

  // Dim non-active panel slightly in split_2panel mode
  if (!isActive) {
    ctx.fillStyle = "rgba(252,251,247,0.32)";
    ctx.fillRect(bx, by, bw, bh);
  }

  // Clip counter badge
  if (totalClipsCount && isActive) {
    ctx.fillStyle = "rgba(30,27,24,0.84)";
    roundRectPath(ctx, bx + 14, by + 14, 118, 30, 6);
    ctx.fill();
    ctx.fillStyle = "#fcfcfa";
    ctx.font = "700 12px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`CLIP ${String(clip.order).padStart(2, "0")} / ${String(totalClipsCount).padStart(2, "0")}`, bx + 73, by + 30);
  }

  // Smooth fade dip at clip edges
  if (isActive && elapsedSec < 0.22) {
    ctx.fillStyle = `rgba(17,17,16,${(1 - elapsedSec / 0.22) * 0.34})`;
    ctx.fillRect(bx, by, bw, bh);
  } else if (isActive && dur - elapsedSec < 0.22) {
    ctx.fillStyle = `rgba(17,17,16,${(1 - (dur - elapsedSec) / 0.22) * 0.32})`;
    ctx.fillRect(bx, by, bw, bh);
  }
  ctx.restore();

  ctx.strokeStyle = isActive ? ink : "#78716c";
  ctx.lineWidth = isActive ? 5 : 3;
  roundRectPath(ctx, bx, by, bw, bh, 12);
  ctx.stroke();
}

/**
 * Render a vector comic frame in ANY aspect ratio (`9:16`, `16:9`, or `1:1`)
 * and ANY layout (`single` full-frame metaphor or `split_2panel` comic strip).
 */
export function renderVectorComicFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clip: VectorSceneClip,
  palette: VectorComicPalette,
  elapsedSec: number,
  options?: {
    totalClipsCount?: number;
    layout?: ComicReelLayout;
    pairedClip?: VectorSceneClip | null;
    showSubtitles?: boolean;
  },
) {
  const dur = Math.max(2.5, clip.durationSec);
  const tNorm = clamp01(elapsedSec / dur);
  const ink = palette.ink;
  const layout = options?.layout ?? "single";
  const showSubtitles = options?.showSubtitles !== false;
  const isPortrait = h > w * 1.15;

  ctx.save();
  ctx.fillStyle = palette.paperBg;
  ctx.fillRect(0, 0, w, h);
  drawPaperTexture(ctx, w, h);

  const pad = Math.round(Math.min(w, h) * 0.042);

  // ── Top Hook Banner ──
  const hookLines = (clip.hookBanner || "STORYFLOW").split("\n").slice(0, 2);
  const bannerFont = isPortrait ? 30 : Math.round(h * 0.04);
  const bannerLineH = bannerFont * 1.18;
  const bannerH = Math.round(hookLines.length * bannerLineH + 28);
  const bannerW = w - pad * 2;
  const bannerY = pad;
  const bannerPop = elapsedSec < 0.35 ? lerp(0.88, 1, easeOutBack(elapsedSec / 0.35)) : 1;

  ctx.save();
  ctx.translate(w / 2, bannerY + bannerH / 2);
  ctx.scale(bannerPop, bannerPop);
  ctx.fillStyle = ink;
  roundRectPath(ctx, -bannerW / 2 + 5, -bannerH / 2 + 5, bannerW, bannerH, 12);
  ctx.fill();
  ctx.fillStyle = palette.bannerBg;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  roundRectPath(ctx, -bannerW / 2, -bannerH / 2, bannerW, bannerH, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${bannerFont}px Inter, system-ui, sans-serif`;
  hookLines.forEach((line, i) => {
    const ly = -((hookLines.length - 1) * bannerLineH) / 2 + i * bannerLineH;
    ctx.fillText(line, 0, ly + 1, bannerW - 36);
  });
  ctx.restore();

  // ── Main Comic Stage Area ──
  const subH = showSubtitles && clip.subtitle?.trim() ? Math.round(isPortrait ? 98 : h * 0.13) : 0;
  const stageTop = bannerY + bannerH + 18;
  const stageBottom = h - pad - (subH > 0 ? subH + 14 : 0);
  const stageH = Math.max(120, stageBottom - stageTop);
  const stageW = w - pad * 2;

  const isImpact =
    (clip.archetype === "mistake" && tNorm >= 0.42 && tNorm < 0.56) ||
    (clip.archetype === "cash_stamp" && tNorm >= 0.56 && tNorm < 0.68) ||
    (clip.archetype === "calendar_loss" && tNorm >= 0.52 && tNorm < 0.64);
  const shakeAmp = isImpact ? 9 : 0;

  ctx.save();
  ctx.translate(Math.sin(elapsedSec * 72) * shakeAmp, Math.cos(elapsedSec * 60) * shakeAmp);

  const paired = options?.pairedClip;
  if (layout === "split_2panel" && paired && paired.id !== clip.id) {
    const gap = 14;
    if (w > h) {
      const halfW = (stageW - gap) / 2;
      renderPanelInsideBox(ctx, pad, stageTop, halfW, stageH, clip, palette, elapsedSec, true, options?.totalClipsCount);
      renderPanelInsideBox(ctx, pad + halfW + gap, stageTop, halfW, stageH, paired, palette, elapsedSec, false, options?.totalClipsCount);
    } else {
      const halfH = (stageH - gap) / 2;
      const activeIsTop = clip.order % 2 === 1;
      const topClip = activeIsTop ? clip : paired;
      const botClip = activeIsTop ? paired : clip;
      renderPanelInsideBox(ctx, pad, stageTop, stageW, halfH, topClip, palette, elapsedSec, activeIsTop, options?.totalClipsCount);
      renderPanelInsideBox(ctx, pad, stageTop + halfH + gap, stageW, halfH, botClip, palette, elapsedSec, !activeIsTop, options?.totalClipsCount);
    }
  } else {
    renderPanelInsideBox(ctx, pad, stageTop, stageW, stageH, clip, palette, elapsedSec, true, options?.totalClipsCount);
  }
  ctx.restore();

  // ── Bottom Subtitle Bar ──
  if (subH > 0 && clip.subtitle?.trim()) {
    const subY = h - pad - subH;
    ctx.save();
    ctx.fillStyle = "rgba(20, 18, 16, 0.93)";
    roundRectPath(ctx, pad, subY, stageW, subH, 10);
    ctx.fill();
    const subFont = isPortrait ? 20 : Math.round(h * 0.029);
    ctx.fillStyle = "#fcfcfa";
    ctx.font = `700 ${subFont}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const subLines = wrapTextToLines(ctx, clip.subtitle, stageW - 44).slice(0, 2);
    const lineH = subFont * 1.28;
    subLines.forEach((line, i) => {
      const ly = subY + subH / 2 + (-((subLines.length - 1) * lineH) / 2 + i * lineH);
      ctx.fillText(line, w / 2, ly);
    });
    ctx.restore();
  }

  ctx.restore();
}

// ── Synthesized Web Audio Comic SFX ───────────────────────────────────

export function triggerVectorSfx(
  ctx: AudioContext,
  destination: AudioNode,
  kind: VectorSfxKind,
  offsetSec = 0,
): void {
  const now = ctx.currentTime + Math.max(0, offsetSec);

  if (kind === "whoosh") {
    const dur = 0.42;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(1600, now + dur * 0.5);
    bp.frequency.exponentialRampToValueAtTime(340, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(destination);
    src.start(now);
    src.stop(now + dur + 0.05);
  } else if (kind === "stamp") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(165, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.2);
    g.gain.setValueAtTime(0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(destination);
    osc.start(now);
    osc.stop(now + 0.26);
  } else if (kind === "chime") {
    [880, 1174.66, 1567.98].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      g.gain.setValueAtTime(0.001, now + idx * 0.06);
      g.gain.linearRampToValueAtTime(0.14, now + idx * 0.06 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.65);
      osc.connect(g);
      g.connect(destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.7);
    });
  } else if (kind === "boing") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.34);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g);
    g.connect(destination);
    osc.start(now);
    osc.stop(now + 0.38);
  } else if (kind === "tick") {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(1200, now);
    g.gain.setValueAtTime(0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(destination);
    osc.start(now);
    osc.stop(now + 0.05);
  } else {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.09);
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(g);
    g.connect(destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }
}

export function getVectorClipSfxCues(
  archetype: VectorSceneArchetype,
): Array<{ norm: number; kind: VectorSfxKind }> {
  switch (archetype) {
    case "mistake":
      return [{ norm: 0.15, kind: "whoosh" }, { norm: 0.42, kind: "stamp" }];
    case "reaction_split":
      return [{ norm: 0.12, kind: "stamp" }, { norm: 0.35, kind: "boing" }];
    case "walkout":
      return [{ norm: 0.24, kind: "whoosh" }];
    case "brain_idea":
      return [{ norm: 0.16, kind: "pop" }, { norm: 0.44, kind: "chime" }];
    case "stopwatch_return":
      return [
        { norm: 0.12, kind: "tick" },
        { norm: 0.32, kind: "tick" },
        { norm: 0.52, kind: "tick" },
        { norm: 0.72, kind: "chime" },
      ];
    case "running_discount":
      return [{ norm: 0.1, kind: "whoosh" }, { norm: 0.42, kind: "boing" }];
    case "cash_stamp":
      return [
        { norm: 0.12, kind: "pop" },
        { norm: 0.26, kind: "pop" },
        { norm: 0.56, kind: "stamp" },
        { norm: 0.65, kind: "chime" },
      ];
    case "shop_counter":
      return [{ norm: 0.22, kind: "tick" }, { norm: 0.48, kind: "tick" }, { norm: 0.74, kind: "tick" }];
    case "calendar_loss":
      return [{ norm: 0.18, kind: "tick" }, { norm: 0.34, kind: "tick" }, { norm: 0.52, kind: "stamp" }];
    case "cash_box_leak":
      return [{ norm: 0.22, kind: "pop" }, { norm: 0.48, kind: "pop" }, { norm: 0.72, kind: "chime" }];
    case "doorway_sendoff":
      return [{ norm: 0.16, kind: "pop" }, { norm: 0.55, kind: "chime" }];
    case "product_macro":
      return [{ norm: 0.2, kind: "pop" }, { norm: 0.58, kind: "chime" }];
    case "shop_compare":
      return [{ norm: 0.14, kind: "pop" }, { norm: 0.46, kind: "boing" }];
    case "clever":
      return [{ norm: 0.3, kind: "whoosh" }];
    case "payoff":
      return [{ norm: 0.08, kind: "boing" }, { norm: 0.3, kind: "chime" }, { norm: 0.38, kind: "stamp" }];
    default:
      return [{ norm: 0.2, kind: "pop" }];
  }
}

function scheduleVectorClipSfx(
  audioCtx: AudioContext,
  dest: AudioNode,
  clip: VectorSceneClip,
  offsetSec: number,
) {
  const dur = Math.max(2.5, clip.durationSec);
  for (const cue of getVectorClipSfxCues(clip.archetype)) {
    triggerVectorSfx(audioCtx, dest, cue.kind, offsetSec + dur * cue.norm);
  }
}

function pickRecorderMimeType(): string {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  return (
    candidates.find(
      (m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m),
    ) || "video/webm"
  );
}

/** Export ONE standalone scene clip as WebM/MP4 with synthesized SFX */
export async function exportSingleVectorClipBlob(options: {
  clip: VectorSceneClip;
  palette: VectorComicPalette;
  aspectRatio: AspectRatio;
  layout: ComicReelLayout;
  pairedClip?: VectorSceneClip | null;
  totalClipsCount?: number;
  showSubtitles?: boolean;
  includeSfx?: boolean;
  onProgress?: (pct: number) => void;
}): Promise<{ blob: Blob; extension: "mp4" | "webm" }> {
  const {
    clip,
    palette,
    aspectRatio,
    layout,
    pairedClip,
    totalClipsCount,
    showSubtitles = true,
    includeSfx = true,
    onProgress,
  } = options;
  const { w, h } = getVectorCanvasSize(aspectRatio);
  const totalSec = Math.max(2.5, clip.durationSec);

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

  if (includeSfx) {
    scheduleVectorClipSfx(audioCtx, audioDest, clip, 0);
  }

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);
  const mimeType = pickRecorderMimeType();
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_200_000 });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error("Failed to export scene clip."));
  });

  recorder.start(250);
  const startWall = performance.now();

  await new Promise<void>((resolve) => {
    const step = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      onProgress?.(Math.min(99, Math.round((elapsed / totalSec) * 100)));
      renderVectorComicFrame(ctx, w, h, clip, palette, Math.min(elapsed, totalSec), {
        totalClipsCount,
        layout,
        pairedClip,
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

/** Export ALL clips sequentially into one master video with voiceover + ducked Web Audio SFX */
export async function exportFullVectorStoryBlob(options: {
  script: VectorComicScript;
  audioUrl?: string;
  showSubtitles?: boolean;
  includeSfx?: boolean;
  signal?: AbortSignal;
  onProgress?: (pct: number, label: string) => void;
}): Promise<{ blob: Blob; extension: "mp4" | "webm" }> {
  const {
    script,
    audioUrl,
    showSubtitles = true,
    includeSfx = true,
    signal,
    onProgress,
  } = options;
  const { w, h } = getVectorCanvasSize(script.aspectRatio);
  const totalSec = Math.min(
    MAX_VECTOR_VIDEO_SECONDS,
    script.clips.reduce((s, c) => s + Math.max(2.5, c.durationSec), 0),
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

  let hasVoiceover = false;
  if (audioUrl) {
    try {
      const resp = await fetch(audioUrl, { mode: "cors" });
      if (resp.ok) {
        const voBuf = await audioCtx.decodeAudioData(await resp.arrayBuffer());
        const src = audioCtx.createBufferSource();
        const g = audioCtx.createGain();
        g.gain.value = 1.0;
        src.buffer = voBuf;
        src.connect(g);
        g.connect(audioDest);
        src.start(audioCtx.currentTime);
        hasVoiceover = true;
      }
    } catch {
      // Proceed with SFX only if CORS/fetch fails
    }
  }

  if (includeSfx) {
    const sfxGain = audioCtx.createGain();
    sfxGain.gain.value = hasVoiceover ? 0.35 : 0.9;
    sfxGain.connect(audioDest);
    let cursor = 0;
    for (const clip of script.clips) {
      if (cursor >= totalSec) break;
      scheduleVectorClipSfx(audioCtx, sfxGain, clip, cursor);
      cursor += Math.max(2.5, clip.durationSec);
    }
  }

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...audioDest.stream.getAudioTracks(),
  ]);
  const mimeType = pickRecorderMimeType();
  const bitrate = totalSec > 75 ? 2_400_000 : 3_200_000;
  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate });
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };
  const done = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
    recorder.onerror = () => reject(new Error("Failed to export full vector story."));
  });

  recorder.start(400);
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
        const elapsed = (performance.now() - startWall) / 1000;
        let cursor = 0;
        let activeIdx = script.clips.length - 1;
        let localSec = 0;
        for (let i = 0; i < script.clips.length; i++) {
          const cd = Math.max(2.5, script.clips[i].durationSec);
          if (elapsed >= cursor && elapsed < cursor + cd) {
            activeIdx = i;
            localSec = elapsed - cursor;
            break;
          }
          cursor += cd;
        }
        const activeClip = script.clips[activeIdx];
        const pairBase = Math.floor(activeIdx / 2) * 2;
        const pairedClip =
          script.layout === "split_2panel"
            ? script.clips[pairBase === activeIdx ? activeIdx + 1 : pairBase] ?? null
            : null;

        if (elapsed >= totalSec) {
          renderVectorComicFrame(ctx, w, h, activeClip, script.palette, activeClip.durationSec, {
            totalClipsCount: script.clips.length,
            layout: script.layout,
            pairedClip,
            showSubtitles,
          });
          resolve();
          return;
        }
        onProgress?.(
          Math.min(99, Math.round((elapsed / totalSec) * 100)),
          `Clip ${activeClip.order}/${script.clips.length} · ${fmt(elapsed)} / ${fmt(totalSec)}`,
        );
        renderVectorComicFrame(ctx, w, h, activeClip, script.palette, localSec, {
          totalClipsCount: script.clips.length,
          layout: script.layout,
          pairedClip,
          showSubtitles,
        });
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
