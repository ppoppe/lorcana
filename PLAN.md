# Project Plan — Lorcana Sim & iPad Trainer

## Next Up
- 3.1 and 3.3 done and live at https://ppoppe.github.io/lorcana/ (pushing main redeploys; card art is local-only via `npm run cards:images`, hosted app uses CSS cards). Titus playtests next: collect his feedback, fix engine/UI bugs first, then 3.2 Deck Builder, 3.4 log export, 3.5 table backgrounds, in-app art download idea (needs iPad testing).
- 2.1-2.3 done. Run sims with `npm run sim -w @lorcana/sim -- grid --games 1000` (or `run --a bot@deck --b bot@deck`; add `--out file.csv`). Next: Phase 3 (iPad PWA, `packages/web`), starting at 3.1; the Bot Hint overlay reads `evaluateActions()`.
- Perf: ~90 games/s on 8 threads; `structuredClone` in `reduce` is now the top cost if more speed is needed. Typecheck sim with `npx tsc --noEmit -p packages/sim` (it has Node types; the root config does not).
- Strategy editing by the user's son is deferred until after Phase 3. Known approximations: Lenny "once per turn" only while exerted; Strange Things = two optional picks; challenge triggers resolve after damage; Reckless not enforced.

- Parked (revisit after some of Phase 3): a `test <bot>` sim command (one strategy vs every other bot on every deck, one table), and dropping the redundant A-vs-B / B-vs-A pairs in `grid` to halve compute.

---

## Phase 1: Core Rules Engine & Starter Decks (`packages/engine`)
- [x] **1.1 Workspace Scaffold:** Initialize npm workspaces, root `tsconfig.base.json` (`strict: true`), Vitest config, and `.gitignore` (ignoring `node_modules`, `dist`, `packages/web/public/cards/`).
- [x] **1.2 Core Types & State:** Define flat JSON-serializable `CardDefinition`, `CardInstance`, `PlayerState`, `GameState`, and discriminated union `Action` (`INK_CARD`, `PLAY_CARD`, `QUEST`, `CHALLENGE`, `SING_SONG`, `MOVE_TO_LOCATION`, `USE_ABILITY`, `PASS_TURN`).
- [x] **1.3 Turn Loop & Core Rules:** Implement setup (60-card shuffle, 7-card draw, one-time mulligan), Ready/Set/Draw phases, 1-ink-per-turn inkwell, wet vs. dry ink check, questing to 20 lore, challenging & damage persistence, and banishment.
- [x] **1.4 Core Keywords & Card Types:** Support *Rush*, *Evasive*, *Ward*, *Bodyguard*, *Support*, *Challenger*, *Singer*, plus `Action`, `Song`, `Item`, and `Location` mechanics.
- [x] **1.5 Deck Validator & Telemetry Logger:** Implement `validateDeck()` (min 60 cards, max 2 ink colors, max 4 copies per full card name) and JSONL decision snapshot recording `(stateSummary, legalActions, chosenIndex)`.
- [x] **1.6 Starter Decks — Tier 1 (Core Curve & Keywords):** Look up exact stats/abilities and implement the core characters from both *Wilds Unknown* decks:
  - *Amber/Emerald ("Playful Teamwork"):* Woody - Waiting for a Friend, Julieta Madrigal - Caring Baker, The Queen - Evil Ruler, RC - Remote-Controlled Car, Buzz Lightyear - Space Ranger, Merida - Defiant Daughter, Pluto - Vigilant Traveler, Bo Peep - Caring Shepherd, Bullseye - Loyal Horse, Hamish, Hubert & Harris - Troublemaking Triplets, Peter Pan - Searching Far and Wide, Agustin Madrigal - Exceptionally Kind, Woody - Leader of the Toys, Donald Duck - Distracted Traveler, Lord MacGuffin - Clever Swordsman, Tod - Nimble Fox, Chip - Team Player.
  - *Amethyst/Ruby ("Daring Heroics"):* Mr. Incredible - Bob Parr, Sleepy - Deep Sleeper, Will o' the Wisp - Forest Spirit, Frozone - Super Slick, Happy - Joyful Adventurer, LeFou - Instigator, Negaduck - Evil Doppelganger, Daisy Duck - Trendy Traveler, Mickey Mouse - Experienced Traveler, Rabbit - Fed Up, Sneezy - Startlingly Loud, Violet Parr - Learning New Powers, Elinor - Bespelled Queen, Mirage - Super Recruiter, Dash Parr - Super Speedy, Goofy - Marley's Clumsy Spirit, Winnie the Pooh - Hunny Wizard.
- [x] **1.6a Effect Architecture (before the remaining Tier 1 cards):** Replace up-front targeting and ad-hoc effects with a resolver. Follows Comprehensive Rules 7.7 (the Bag).
  - [x] **Resolver + Bag:** abilities become `steps` (optional / target per step); frame stack for the effect being resolved; bag for triggered abilities (active player first, may order their own, pass to opponent, new triggers wait until the current effect finishes); generic pending choices (`target`, `confirm`, `order`, `pickFromTop`); actions drop `targetUid`/`supportTarget`.
  - [x] **Events + turn log:** emit played/quested/banished/challenged events; triggers may watch any card; conditions read the turn log ("played another character this turn").
  - [x] **Derived stats + modifiers:** `strength()`, `hasKeyword()`, `cost()` combine base, timed modifiers (this turn / until next turn) and statics; "can't quest" flags.
  - [x] **Condition vocabulary:** eventThisTurn + inPlay so far; extend as cards need.
  - Acceptance cards: LeFou (ready + can't quest), Mickey Mouse - Experienced Traveler (log condition + "may"), Sleepy (banish event), Bo Peep or The Queen (static).
- [x] **1.7 Starter Decks — Tier 2 (Remaining Cards & Full 60-Card Lists):** Implement remaining cards and write `data/decks/wilds-unknown-amber-emerald.json` and `data/decks/wilds-unknown-amethyst-ruby.json`:
  - *Amber/Emerald remaining:* Hamm - Piggy Bank, Rex - Protective Dinosaur, Buzz Lightyear - On the Way, Jessie - Lively Cowgirl, Lenny - Toy Binoculars, Merida - Gifted Archer, Safety Rope, This Growing Pressure, Strange Things, Andy's Room - Home Base.
  - *Amethyst/Ruby remaining:* Edna Mode - Fashion Designer, Jack-Jack Parr - Incredible Potential, Mrs. Incredible - Super Stretchy, Negaduck - Public Enemy Number One, Frozone - Super Cool, Mushu's Rocket, Super Suit, Inner Strength, Hero Work, Super Relocation Program, Sleepy Hollow - The Bridge.
- [x] **1.8 Rules Unit Test Suite:** Write comprehensive Vitest tests covering mulligan, wet ink, keywords, songs, locations, deck validation, and starter deck legality.

## Phase 2: Strategy Bots & Monte Carlo Runner (`packages/engine` + `packages/sim`)
- [x] **2.1 Pluggable `Strategy` Interface:** Define `chooseMulligan(hand, state)` and `evaluateActions(state, legalActions) -> ScoredAction[]`.
- [x] **2.2 Baseline Heuristic Bots:** Implement `RandomBot`, `TempoQuestBot` (prioritizes curve + safe questing), and `BoardControlBot` (prioritizes favorable challenges + removal).
- [x] **2.3 Multi-Threaded Monte Carlo CLI:** Build `packages/sim` using Node `worker_threads` to run $N$ games (50/50 play/draw split) and report win %, average victory turn, lore differential, and ink-screw rate.

## Phase 3: iPad PWA & Deck Builder (`packages/web`)
- [x] **3.1 Touch-First Game Board:** Build landscape React board (Play vs. Bot + Pass-and-Play privacy curtain), tap-to-select/target interactions, and optional **"Bot Hint"** overlay showing `evaluateActions()` scores.
  - Design decisions (mockups in `docs/mockups/3.1a-board.html`, `3.1b-tap-flow.html`): tabletop layout, each side = centered play area + inkwell strip + right-hand lore/deck/discard column, opponent mirrored top-to-bottom only so columns align; opponent hand shown as small card-back icons + count; board background is one swappable layer (see 3.5). Tap a card with a legal action = lift + action sheet (always two taps, 🔍 Details row last); no legal action = nothing (brief reason toast); long-press zooms any card; targeted effects = target mode (legal targets red, rest dimmed, banner + Cancel). Cards render as CSS frames first, art overlays when `/cards/<id>.webp` exists.
  - Stages: 3.1a layout ✔, 3.1b tap flow ✔ (mockups approved), 3.1c Pass-and-Play curtain + mulligan + setup ✔, 3.1d Bot Hint ✔ (all built in one pass; mockup 3.1c approved implicitly). Run: `npm run dev -w @lorcana/web`; headless check: `npm run build -w @lorcana/web && node packages/web/e2e/smoke.mjs`. Hosting for the iPad: build uses relative paths (`base: "./"`), so any static host works; decide at 3.3.
- [ ] **3.2 Built-in Deck Builder:** Build card browser sourced from `implementedCards` with ink/cost/type filters, tap `+1/-1` deck list, live ink curve + inkable/uninkable ratio bar, `localStorage` persistence, and clipboard JSON/text import-export.
- [x] **3.3 Offline PWA & Card Art Script:** (done: `vite-plugin-pwa` offline app + manifest/icons, `.github/workflows/pages.yml` deploys to GitHub Pages without art; card art script + CSS fallback: `npm run cards:images`, `scripts/fetch-card-images.ts`, art is `public/cards/<id>.webp`, git-ignored) Configure `vite-plugin-pwa` for airplane-mode iPad caching, CSS card-frame fallback, and `scripts/fetch-card-images.ts` for local `.webp` artwork.
- [ ] **3.4 Match Log Export:** Add one-tap download/copy of recorded human JSONL decision logs from completed iPad games.
- [ ] **3.6 Playtest backlog:** long-press an opponent's played card to see what it is (believed to work already, verified by e2e; confirm on iPad). (Done: every choice screen shows the asking card; with no art the CSS card has no rules text, so a hosted no-art build can't show what a choice does. Idea: bundle ability text.) Drag-and-drop is the preferred way to play (Titus loves it): extend it (quest by dragging out? songs onto singers) after more playtesting.
- [ ] **3.7 Rules text on CSS cards (backlog):** when no art is present (hosted build), show each card's ability/rules text on the CSS card, inspect view and choice screens. Source: LorcanaJSON `fullText`/`abilities[].effect`, bundled as a compact `id -> text` JSON by `scripts/fetch-card-images.ts` (or a sibling script). Consider whether to commit the text or fetch it at build time.
- [ ] **3.5 Pickable Table Backgrounds (backlog):** Selectable playmat/table themes (mat art, wood grain, felt) behind the board, stored in `localStorage`; CSS/gradient-based defaults so nothing copyrighted is committed. Board layout should keep the background on one swappable layer (CSS variable) from 3.1 onward.

## Phase 4: Two-Device Multiplayer (`packages/web`)
- [ ] **4.1 WebRTC PeerJS Sync:** Implement host-authoritative 4-letter room codes syncing compact `Action` payloads between two iPads/browsers.

## Phase 5: Log-to-Bot Strategy Extraction
- [ ] **5.1 Behavioral Analysis Workflow:** Add a CLI/prompt template that summarizes exported human JSONL logs (mulligan keep rates, ink choices, quest-vs-challenge thresholds) to synthesize custom `Strategy` TypeScript modules for Monte Carlo testing.