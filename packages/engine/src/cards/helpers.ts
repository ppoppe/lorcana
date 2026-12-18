import type { AbilityDef, CardDefinition, Duration, EffectStep, InkColor, Keyword, Mod, TargetSpec } from "../types";

export const slug = (s: string): string =>
  s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

interface CharacterSpec {
  fullName: string; // "Name - Version"
  ink: InkColor;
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
    ink: spec.ink, type: "Character", cost: spec.cost, inkable: spec.inkable,
    classifications: spec.classifications, strength, willpower, lore,
    keywords: spec.keywords ?? [], abilities: spec.abilities ?? [],
  };
}

/** Step: apply a timed modifier to the chosen card(s). */
export const addMod = (mod: Mod, until: Duration, target?: TargetSpec, extra: { ifPrevious?: boolean } = {}): EffectStep =>
  ({ effectId: "addMod", params: { mod, until }, ...(target ? { target } : {}), ...extra });
