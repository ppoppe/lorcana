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

/** Effect payload is a registry key so card data stays JSON-serializable. */
export interface AbilityDef {
  name: string;
  trigger: AbilityTrigger;
  effectId: string;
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

export type Phase = "mulligan" | "main" | "gameOver";

export interface GameState {
  turn: number;
  active: 0 | 1;
  phase: Phase;
  players: [PlayerState, PlayerState];
  nextUid: number;
  rngState: number;
  winner: 0 | 1 | null;
}

export type Action =
  | { type: "MULLIGAN"; uids: number[] } // empty = keep hand
  | { type: "INK_CARD"; uid: number }
  | { type: "PLAY_CARD"; uid: number; shiftOnto?: number }
  | { type: "QUEST"; uid: number }
  | { type: "CHALLENGE"; attacker: number; defender: number }
  | { type: "SING_SONG"; songUid: number; singerUid: number }
  | { type: "MOVE_TO_LOCATION"; uid: number; locationUid: number }
  | { type: "USE_ABILITY"; uid: number; abilityIndex: number; targetUid?: number }
  | { type: "PASS_TURN" };
