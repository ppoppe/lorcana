export type InkColor = "Amber" | "Amethyst" | "Emerald" | "Ruby" | "Sapphire" | "Steel";
export type CardType = "Character" | "Action" | "Song" | "Item" | "Location";

export type Keyword =
  | { kind: "Rush" }
  | { kind: "Evasive" }
  | { kind: "Ward" }
  | { kind: "Bodyguard" }
  | { kind: "Support" }
  | { kind: "Reckless" }
  | { kind: "Challenger"; value: number }
  | { kind: "Singer"; value: number }
  | { kind: "Resist"; value: number }
  | { kind: "Shift"; cost: number };

export type AbilityTrigger =
  | { kind: "OnPlay" }
  | { kind: "OnQuest" }
  | { kind: "OnChallenge" }
  | { kind: "OnBanished" }
  | { kind: "StartOfTurn" }
  | { kind: "EndOfTurn" }
  | { kind: "Activated"; exert: boolean; inkCost: number }
  | { kind: "Static" };

export type AbilityTarget = "none" | "ownCharacter" | "opposingCharacter" | "anyCharacter";

/** Effect payload is a registry key so card data stays JSON-serializable. */
export interface AbilityDef {
  name: string;
  trigger: AbilityTrigger;
  effectId: string;
  target?: AbilityTarget; // omitted = no target; Ward blocks opposing choices
  params?: Record<string, number | string | boolean>;
}

export interface CardDefinition {
  id: string; // unique per full name, e.g. "woody-waiting-for-a-friend"
  name: string; // base name, e.g. "Woody"
  version?: string; // e.g. "Waiting for a Friend"
  fullName: string;
  ink: InkColor;
  type: CardType;
  cost: number;
  inkable: boolean;
  classifications: string[];
  strength?: number;
  willpower?: number;
  lore?: number;
  moveCost?: number; // locations
  keywords: Keyword[];
  abilities: AbilityDef[];
}

export type Zone = "deck" | "hand" | "play" | "inkwell" | "discard";

export interface CardInstance {
  uid: number;
  defId: string;
  exerted: boolean;
  damage: number;
  dry: boolean; // false = "wet" ink (played this turn)
  atLocation: number | null; // uid of location
  strengthBonus?: number; // "this turn" bonus (Support); cleared at end of turn
}

export interface PlayerState {
  deck: CardInstance[];
  hand: CardInstance[];
  play: CardInstance[];
  inkwell: CardInstance[];
  discard: CardInstance[];
  lore: number;
  inkedThisTurn: boolean;
  mulliganDone: boolean;
}

/** A mid-resolution decision the acting player must answer before anything else happens. */
export interface PendingChoice {
  kind: "pickFromTop"; // look at top n of own deck; optionally take one option, rest go to the bottom
  player: 0 | 1;
  sourceUid: number;
  n: number;
  options: number[]; // uids among the top n that may be taken
}

export type Phase = "mulligan" | "main" | "gameOver";

export interface GameState {
  turn: number;
  active: 0 | 1;
  phase: Phase;
  players: [PlayerState, PlayerState];
  nextUid: number;
  rngState: number;
  winner: 0 | 1 | null;
  pending: PendingChoice | null;
}

export type Action =
  | { type: "MULLIGAN"; uids: number[] } // empty = keep hand
  | { type: "INK_CARD"; uid: number }
  | { type: "PLAY_CARD"; uid: number; shiftOnto?: number; exerted?: boolean; targetUid?: number }
  | { type: "QUEST"; uid: number; supportTarget?: number }
  | { type: "CHALLENGE"; attacker: number; defender: number }
  | { type: "SING_SONG"; songUid: number; singerUid: number; targetUid?: number }
  | { type: "MOVE_TO_LOCATION"; uid: number; locationUid: number }
  | { type: "USE_ABILITY"; uid: number; abilityIndex: number; targetUid?: number }
  | { type: "RESOLVE_CHOICE"; uid?: number } // answers state.pending; no uid = take nothing
  | { type: "PASS_TURN" };
