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
  | { kind: "Vanish" } // when an opponent chooses this character for an action, banish it
  | { kind: "Shift"; cost: number; variant?: "Puppy" | "Universal" }; // Puppy Shift: onto a Puppy character; Universal Shift: onto any character of yours

/**
 * A predicate on cards, used everywhere a card is described: targets, conditions, statics, event subjects.
 * Sides are relative to the ability's controller. `types` defaults are set by the caller (targets and
 * "exists" mean characters; event subjects and `self` statics mean any type).
 */
export interface CardFilter {
  self?: boolean; // the ability's own card
  side?: "own" | "opposing" | "any"; // default "any"
  other?: boolean; // "another": not the ability's own card
  types?: CardType[];
  names?: string[]; // base name, any of
  classifications?: string[]; // any of
  damaged?: boolean;
  undamaged?: boolean;
  challengedThisTurn?: boolean; // was challenged (as the defender) this turn
  maxStrength?: number; // printed + timed // no damage on it
  exerted?: boolean;
  minStrength?: number; // printed + timed
  minWillpower?: number; // printed + timed (statics not counted)
  maxCost?: number;
  hasKeyword?: Keyword["kind"]; // printed + timed (statics not counted)
  hasCardUnder?: boolean; // a character that was shifted onto (has a card under it)
  atSource?: boolean; // "here": at the location that is the ability's own card
}

/** An event pattern: used by triggers (the current event) and conditions (this turn's log). */
export interface EventFilter {
  event: GameEvent["kind"];
  subject: CardFilter; // the card the event is about (the attacker for challenges)
  defender?: CardFilter; // challenges: the defender
  inChallenge?: boolean; // banishes: only those caused by challenge damage
  maxPaid?: number; // played: only when the ink actually paid was at most this (songs sung pay nothing and don't count)
  turn?: "own" | "opposing"; // only during the controller's own turn / an opponent's turn
  ontoSource?: boolean; // played with Shift onto the ability's own card
  leftTo?: "hand" | "discard" | "deck" | "inkwell"; // left play: only when it went there
  banisher?: CardFilter; // banishes in a challenge: the card that dealt the banishing damage ("whenever this character banishes another character")
}

export type AbilityTrigger =
  | { kind: "On"; event: EventFilter } // a triggered ability: "when / whenever ..."
  | { kind: "StartOfTurn" }
  | { kind: "EndOfTurn" }
  | { kind: "Activated"; exert: boolean; inkCost: number }
  | { kind: "Static" };

/** Which cards a step may choose. */
export interface TargetFilter extends CardFilter {
  zone?: "play" | "hand" | "discard" | "inkwell"; // default "play"
  maxCostOfPrevious?: boolean; // cost no more than the previous step's chosen card
  notPrevious?: boolean; // "another": not the previous step's chosen card
  all?: boolean; // every matching card, no choice (and Ward does not apply)
  chooser?: "owner"; // the cards' owner chooses (opponent discards), instead of the ability's controller
}
/** "previous" reuses the target of the last targeted step of the same ability ("they can't quest"). */
/** "self" = the ability's own card; "trigger" = the card the triggering event was about. */
export type TargetSpec = "none" | "previous" | "self" | "trigger" | TargetFilter;

export type StatName = "strength" | "willpower" | "lore" | "cost";
export type FlagName = "cantQuest" | "cantChallenge" | "mustQuest" | "cantBeChallenged" | "canChallengeReady" | "cantReady" | "cantBeDamaged" | "banishAtEnd"
  | "opponentsCantSing" | "noSinging" | "opponentsCantPlayActions" | "absorbsDamage"
  | "noDiscard" | "noDamageVsDamaged" | "cantBeChallengedByDamaged" | "raisesLoreToWin";

/** A change to a card: stats, a granted keyword, or a restriction. Used by timed modifiers and static abilities. */
export type Mod =
  | { kind: "stat"; stat: StatName; amount: number; per?: "damage" | "opposingHand" | "otherOwnCharacters" } // `per`: amount for each damage on the card / each card in its opponent's hand
  | { kind: "keyword"; keyword: Keyword }
  | { kind: "flag"; flag: FlagName }
  | { kind: "actionCost"; action: "quest" | "challenge"; ink: number } // pay extra ink each time
  | { kind: "discount"; ink: number; shift?: boolean; per?: "ownCharacters" | "itemsInDiscard" } // `shift`: applies only when playing the card with Shift // pay less to play (the card's cost is unchanged)
  | { kind: "grant"; ability: AbilityDef }
  | { kind: "defendBonus"; amount: number } // +strength while being challenged
  | { kind: "challengeResist"; amount: number }; // Resist while challenging (for this challenge only) // gains an ability (e.g. "gain 'whenever this character challenges ...'")

export type Expiry = { until: "endOfTurn" } | { until: "startOfTurn"; player: 0 | 1 } | { until: "endOfTurnOf"; player: 0 | 1 };

/** A timed modifier on one card ("this turn", "until the start of your next turn"). */
export interface Modifier {
  id: number;
  uid: number; // card it applies to
  sourceUid: number;
  mod: Mod;
  expires: Expiry;
}

/** A static ability's effect: applies to matching cards in play while the source is in play (and `when` holds). */
export interface StaticEffect {
  to: CardFilter;
  zone?: "play" | "hand"; // where the affected card is; default "play" ("hand": discounts)
  mod: Mod;
  when?: Condition;
}

/** Something that happened. Triggers watch events; conditions read this turn's log of them. */
export interface GameEvent {
  kind: "played" | "quested" | "challenged" | "banished" | "left" | "damaged" | "healed" | "discarded" | "inked" | "sang" | "readied" | "chosen" | "returned" | "exerted";

  player: 0 | 1; // controller of the subject
  uid: number; // the card that was played / quested / challenged / banished
  defId: string;
  cardType: CardType;
  target?: number; // challenged: the defender's uid
  inChallenge?: boolean; // banished: by challenge damage
  paid?: number; // played: ink paid (absent when sung)
  to?: "hand" | "discard" | "deck" | "inkwell"; // left: where it went
  onto?: number; // played with Shift: the uid of the character it was played on
  by?: { uid: number; player: 0 | 1; defId: string }; // banished in a challenge: the opposing challenger
}

/** An "if" on a step, checked when the step resolves. */
export type Condition =
  | { kind: "eventThisTurn"; event: EventFilter; min?: number } // at least `min` (default 1) matching events this turn
  | { kind: "exists"; filter: CardFilter; min?: number; exactly?: number } // matching cards in play (characters unless `types` says otherwise); default: at least 1
  | { kind: "milled"; types: CardType[] } // the card put into the discard by this ability's "mill" step was one of these
  | { kind: "sourceExerted" }
  | { kind: "not"; of: Condition }
  | { kind: "handSize"; side: "own" | "opposing"; min?: number; max?: number } // cards in that player's hand
  | { kind: "sourceStat"; stat: StatName; min: number } // the ability's own card has at least this much (printed + timed modifiers)
  | { kind: "turn"; whose: "own" | "opposing" }
  | { kind: "all"; of: Condition[] }
  | { kind: "previousNamed"; names: string[] } // the previous step's chosen card has one of these names
  | { kind: "opponentMoreLore" } // an opponent has more lore than you
  | { kind: "sourceShifted" } // the ability's own card was played with Shift (has a card under it)
  | { kind: "sourceDamaged"; damaged: boolean } // the ability's own card has (or has no) damage
  | { kind: "moreCardsInHand" } // you have more cards in hand than each opponent
  | { kind: "inDiscard"; types: CardType[]; min?: number }; // your discard holds at least `min` (default 1) cards of these types // it is the controller's / an opponent's turn // the ability's own card is exerted (it entered exerted)

/** How long a timed modifier lasts: "nextTurn" = until the start of the controller's next turn. */
/** "theirNextTurn" = until the end of the next turn of the chosen card's owner. */
export type Duration = "endOfTurn" | "nextTurn" | "theirNextTurn";

/** Effect id -> its params (`undefined` = none). An interface so extensions can add effects. */
export interface EffectParamsMap {
  draw: { n: number };
  gainLore: { n: number };
  damage: { n: number };
  heal: { n: number };
  banish: undefined;
  ready: undefined;
  discard: undefined; // the chosen card in a hand
  returnToHand: undefined; // the source card, from the discard
  supportBoost: undefined;
  /**
   * Look at the top n cards (of your deck, or an opponent's): you may take one matching any of `take`; or, with `groups`,
   * one per group. `to`: where taken cards go (hand, inkwell exerted, or stay on top). `rest`: what happens to the others (default: bottom).
   */
  lookTopPick: { n: number; take: CardFilter[]; groups?: CardFilter[]; to?: "hand" | "inkwell" | "top"; rest?: "bottom" | "top" | "shuffle"; deck?: "self" | "opponent" };
  nameReveal: undefined; // name a card from your deck, then reveal your top card: if it is that card it goes into your inkwell exerted (Merlin)
  revealHand: undefined; // the controller looks at an opponent's hand
  discardToBottom: undefined; // the chosen card in a discard goes to the bottom of its owner's deck
  millDeck: { n: number; who: "self" | "opponent" }; // the top n cards of that deck go to its discard
  drawOpponent: { n: number }; // each opponent draws
  inkGeyser: undefined; // Ink Geyser
  addMod: { mod: Mod; until: Duration };
  exert: undefined;
  loseLore: { n: number }; // each opponent loses lore
  mill: undefined; // the top card of your deck goes to your discard; its type is kept for "milled" conditions
  discardToDeck: undefined; // the chosen card in your discard goes on top of your deck
  discountNext: { ink: number; types: CardType[]; classification?: string }; // the next card of these types you play this turn costs less
  /** Return the chosen card to its owner's hand; optionally someone draws (`who`), only if the card had `ifClass`. */
  drawAll: { n: number };
  drawTargetOwner: { n: number }; // the owner of the previous chosen card draws
  discardRandom: { who: "opponent" | "targetOwner" }; // that player discards a card at random
  shuffleIntoDeck: undefined; // the chosen card goes into its owner's deck, shuffled
  lookTopKeep: undefined; // look at your top card: keep it on top or put it on the bottom // every player draws
  toInkwell: { exerted?: boolean }; // the chosen card (any zone but the inkwell) goes into its owner's inkwell facedown
  topToInkwell: { exerted?: boolean }; // the top card of your deck goes into your inkwell
  revealPlay: { types: CardType[]; exerted?: boolean }; // reveal your top card: if it is one of these types it is played free, else it stays on top
  playFree: { rush?: boolean; banishAtEnd?: boolean }; // the chosen card in your hand is played without paying (a Character, Item or Action)
  returnFromDiscard: undefined; // the chosen card in your discard goes to your hand
  bounce: { draw?: { n: number; who: "owner" | "controller"; ifClass?: string } };
}

/** How many: matching cards in play (the ability's own card counts only if the filter lets it), or the damage on the step's chosen card. */
export type Count = { kind: "cards"; filter: CardFilter } | { kind: "movedPrincess" } | { kind: "moved" } | { kind: "targetDamage" } | { kind: "healed" } | { kind: "previousLore" } | { kind: "sourceLore" };

interface StepBase {
  target?: TargetSpec; // chosen when the step resolves; Ward blocks opposing choices
  repeat?: Count; // run the step this many times (each with its own choice)
  askOpponent?: boolean; // "you may" is the opponent's decision
  scale?: Count; // multiply the effect's amount (n / stat change / discount) by this count
  pay?: number; // "you may pay N ink to ...": asked only if the ink is available
  unlessPrevious?: boolean; // the opposite: only when the previous step did not run ("choose one")
  ifPrevious?: boolean; // "if you do": only runs when the previous step actually ran (not skipped or declined)
  choice?: [string, string]; // with `optional`: "choose one" of this step or the next; the prompt offers these two labels instead of yes/no
  optional?: boolean; // "you may": the player is asked to confirm first
  condition?: Condition; // if false when the step resolves, the step does nothing
}
type StepFor<K extends keyof EffectParamsMap> = StepBase & { effectId: K } &
  (undefined extends EffectParamsMap[K] ? { params?: undefined } : { params: EffectParamsMap[K] });
/** One step of an ability. Card data stays JSON-serializable: effects are referenced by id. */
export type EffectStep = { [K in keyof EffectParamsMap]: StepFor<K> }[keyof EffectParamsMap];

export interface AbilityDef {
  name: string;
  trigger: AbilityTrigger;
  steps: EffectStep[];
  statics?: StaticEffect[]; // for trigger kind "Static"
  oncePerTurn?: boolean; // triggered abilities: "once during your turn"
}

/** A triggered ability waiting in the bag (Comprehensive Rules 7.7). */
export interface BagEntry {
  id: number;
  player: 0 | 1; // controller
  sourceUid: number;
  defId: string;
  name: string;
  steps: EffectStep[];
  eventUid?: number;
}

/** An ability or action being resolved. Frames form a stack, so nested effects finish first. */
export interface EffectFrame {
  player: 0 | 1;
  sourceUid: number;
  name: string;
  steps: EffectStep[];
  index: number; // current step
  stage: "start" | "confirmed" | "targeted";
  moved?: number[]; // cards moved by discardToBottom steps of this effect
  healed?: number; // damage removed by the last heal step ("move damage")
  prevRan: boolean; // did the previous step run (for "if you do")
  target?: number;
  last?: number[]; // targets of the last step that chose any, for target "previous"
  eventUid?: number; // triggered abilities: the card the event was about (target "trigger")
  milled?: CardType; // type of the card put into the discard by a "mill" step
  discardCard?: CardInstance; // an action/song goes to the discard once it has finished resolving
}

/** The ink colors a card belongs to (one, or two for dual-ink cards). */
export const inksOfDef = (def: { ink: InkColor; ink2?: InkColor }): InkColor[] => (def.ink2 ? [def.ink, def.ink2] : [def.ink]);

export interface CardDefinition {
  id: string; // unique per full name, e.g. "woody-waiting-for-a-friend"
  name: string; // base name, e.g. "Woody"
  version?: string; // e.g. "Waiting for a Friend"
  fullName: string;
  ink: InkColor;
  ink2?: InkColor; // dual-ink cards: the deck counts both colors
  maxCopies?: number; // deck limit when not 4 ("you may only have 2 copies")
  altPlay?: { cost: "exertItems"; count: number } | { cost: "banishItem" }; // play it for free by exerting N items / banishing an item of yours (your turn)
  type: CardType;
  cost: number;
  inkable: boolean;
  classifications: string[];
  strength?: number;
  willpower?: number;
  lore?: number;
  moveCost?: number; // locations
  mayEnterExerted?: boolean; // may be played exerted (Bodyguard always may)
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
  under?: CardInstance[]; // cards shifted onto: they leave play with this card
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

/** A decision the named player must answer before resolution continues. */
export type PendingChoice =
  | { kind: "pickFromTop"; player: 0 | 1; sourceUid: number; n: number; options: number[]; keep?: boolean; deckOwner?: 0 | 1; slots?: CardFilter[]; to?: "hand" | "inkwell" | "top"; rest?: "bottom" | "top" | "shuffle" }
  | { kind: "nameCard"; player: 0 | 1; sourceUid: number; options: number[] } // one card per distinct name in your deck; the chosen card's name is "named"
  | { kind: "reveal"; player: 0 | 1; sourceUid: number; target: 0 | 1 } // the player looks at `target`'s hand, then continues // top n of deck; take one option or none
  | { kind: "target"; player: 0 | 1; sourceUid: number; options: number[] }
  | { kind: "confirm"; player: 0 | 1; sourceUid: number; name: string; choice?: [string, string] } // "you may"
  | { kind: "order"; player: 0 | 1; options: number[] }; // bag entry ids; the player picks which resolves next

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
  frames: EffectFrame[]; // effects being resolved; the last one is current
  modifiers: Modifier[]; // timed modifiers; statics are computed, not stored
  turnLog: GameEvent[]; // events this turn, cleared when the turn passes
  bag: BagEntry[];
  bagPlayer: 0 | 1 | null; // player currently resolving from the bag
  playDiscounts: PlayDiscount[]; // "the next character you play costs 1 less", until used or end of turn
  usedOnce: string[]; // "once per turn" abilities already triggered this turn ("<uid>:<name>")
  passing: boolean; // PASS_TURN is waiting for end-of-turn triggers to resolve
}

export interface PlayDiscount { player: 0 | 1; ink: number; types: CardType[]; classification?: string; sourceUid: number }

export type Action =
  | { type: "MULLIGAN"; uids: number[] } // empty = keep hand
  | { type: "INK_CARD"; uid: number }
  | { type: "PLAY_CARD"; uid: number; shiftOnto?: number; exerted?: boolean; alt?: number[] } // alt: the items exerted / banished to play it free
  | { type: "QUEST"; uid: number }
  | { type: "CHALLENGE"; attacker: number; defender: number }
  | { type: "SING_SONG"; songUid: number; singerUid: number }
  | { type: "MOVE_TO_LOCATION"; uid: number; locationUid: number }
  | { type: "USE_ABILITY"; uid: number; abilityIndex: number }
  | { type: "RESOLVE_CHOICE"; uid?: number } // answers a target / pickFromTop choice; no uid = take nothing
  | { type: "CONFIRM"; accept: boolean } // answers a "you may"
  | { type: "ORDER_BAG"; entry: number } // picks which waiting trigger resolves next
  | { type: "PASS_TURN" };
