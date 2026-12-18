import type { AbilityDef, AbilityTrigger, CardDefinition, CardFilter, Condition, Duration, EventFilter, EffectStep, InkColor, Keyword, Mod, TargetSpec } from "../types";

export const slug = (s: string): string =>
  s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

interface CharacterSpec {
  fullName: string; // "Name - Version"
  ink: InkColor;
  ink2?: InkColor;
  cost: number;
  inkable: boolean;
  classifications: string[];
  stats: [strength: number, willpower: number, lore: number];
  keywords?: Keyword[];
  abilities?: AbilityDef[];
}

export function character(spec: CharacterSpec): CardDefinition {
  const [name = spec.fullName, version] = spec.fullName.split(" - ");
  const [strength, willpower, lore] = spec.stats;
  return {
    id: slug(spec.fullName), name, ...(version ? { version } : {}), fullName: spec.fullName,
    ink: spec.ink, ...(spec.ink2 ? { ink2: spec.ink2 } : {}), type: "Character", cost: spec.cost, inkable: spec.inkable,
    classifications: spec.classifications, strength, willpower, lore,
    keywords: spec.keywords ?? [], abilities: spec.abilities ?? [],
  };
}

/** Step: apply a timed modifier to the chosen card(s). */
export const addMod = (mod: Mod, until: Duration, target?: TargetSpec, extra: { ifPrevious?: boolean } = {}): EffectStep =>
  ({ effectId: "addMod", params: { mod, until }, ...(target ? { target } : {}), ...extra });

const SELF: CardFilter = { self: true };
const on = (event: EventFilter["event"], subject: CardFilter, extra: Omit<EventFilter, "event" | "subject"> = {}): AbilityTrigger =>
  ({ kind: "On", event: { event, subject, ...extra } });
/** Triggers: "when you play this", "whenever this quests", ... Pass a filter to watch other cards instead. */
export const onPlay = (subject: CardFilter = SELF): AbilityTrigger => on("played", subject);
export const onQuest = (subject: CardFilter = SELF): AbilityTrigger => on("quested", subject);
export const onChallenge = (subject: CardFilter = SELF, extra: Omit<EventFilter, "event" | "subject"> = {}): AbilityTrigger => on("challenged", subject, extra);
export const onBanished = (subject: CardFilter = SELF, extra: Omit<EventFilter, "event" | "subject"> = {}): AbilityTrigger => on("banished", subject, extra);

/** Condition: you played a character this turn (`another`: not this one). */
export const playedCharacter = (another = false): Condition => ({
  kind: "eventThisTurn",
  event: { event: "played", subject: { side: "own", types: ["Character"], ...(another ? { other: true } : {}) } },
});

interface NonCharacterSpec {
  fullName: string;
  ink: InkColor;
  ink2?: InkColor;
  cost: number;
  inkable: boolean;
  abilities?: AbilityDef[];
}
const plain = (type: CardDefinition["type"], spec: NonCharacterSpec): CardDefinition => {
  const [name = spec.fullName, version] = spec.fullName.split(" - ");
  return {
    id: slug(spec.fullName), name, ...(version ? { version } : {}), fullName: spec.fullName,
    ink: spec.ink, ...(spec.ink2 ? { ink2: spec.ink2 } : {}), type, cost: spec.cost, inkable: spec.inkable, classifications: type === "Song" ? ["Action", "Song"] : [],
    keywords: [], abilities: spec.abilities ?? [],
  };
};
export const item = (spec: NonCharacterSpec): CardDefinition => plain("Item", spec);
export const action = (spec: NonCharacterSpec): CardDefinition => plain("Action", spec);
export const song = (spec: NonCharacterSpec): CardDefinition => plain("Song", spec);
export const location = (spec: NonCharacterSpec & { moveCost: number; willpower: number; lore: number }): CardDefinition =>
  ({ ...plain("Location", spec), moveCost: spec.moveCost, willpower: spec.willpower, lore: spec.lore });
