# Lorcana Simulation & Strategy Lab

## Project Overview
A TypeScript monorepo for simulating *Disney Lorcana* strategies via Monte Carlo rollouts, playing offline on iPad (PWA), building decks, and extracting heuristic bot scripts from recorded human match logs.

### Monorepo Layout
- `packages/engine`: Pure, deterministic TypeScript rules engine (`GameState`, legal action generation, reducer, deck validator, bot interface, JSONL decision logger). **Zero DOM or Node dependencies.**
- `packages/sim`: Node.js CLI Monte Carlo runner using `worker_threads` for parallel bot-vs-bot benchmarks and CSV/JSON telemetry.
- `packages/web`: Vite + React + TypeScript touch-first iPad PWA (game board, Deck Builder, offline image cache, Pass-and-Play, PeerJS multiplayer).
- `data/decks`: Starter deck JSON files (`wilds-unknown-amber-emerald.json`, `wilds-unknown-amethyst-ruby.json`).
- `scripts`: Local utility scripts (e.g., downloading card images to `packages/web/public/cards/`).

## Output & Token Discipline (STRICT)
- **No conversational filler:** Skip greetings, preambles, prompt restatements, and closing offers.
- **Never echo code in chat:** Do not paste file contents, diffs, or rewritten code into text responses after editing files. State only the file path and a 1-line summary of what changed.
- **Concise summaries:** Keep status updates under 4 bullet points. Explain non-obvious TypeScript idioms in 1 sentence max, only when first introduced.
- **Quiet CLI commands:** Always use compact flags so tool output stays small:
  - Tests: `npx vitest run --reporter=dot` (target single test files when iterating)
  - Typecheck: `npx tsc --noEmit && npx tsc --noEmit -p packages/sim` (sim has Node types; the root config deliberately does not, so the engine stays Node-free)
  - Install: `npm install --silent`
- **Targeted edits:** Prefer surgical edits over rewriting whole files. Do not re-read files already read in this session unless modified externally.
- **MCP restraint:** Use `lorcana-oracle` (if configured) or LorcanaJSON only when implementing new card definitions; batch card lookups rather than querying one card at a time.

## Architecture & Coding Standards
- **Strict TypeScript:** `strict: true`, no `any`, discriminated unions for `Action`, `CardType`, and `AbilityTrigger`.
- **Flat, cloneable state:** Keep `GameState` plain JSON-serializable objects/arrays (no class instances or circular refs) so `structuredClone` and `worker_threads` work natively and fast.
- **Data-driven cards:** Define card stats and ability hooks in a central registry (`implementedCards`) so the Deck Builder automatically exposes every coded card.
- **Decision telemetry:** Every human or bot move must emit a compact `(turn, loreScore, boardSummary, legalActions, chosenActionIndex)` record so human play logs can later be mined into heuristic `Strategy` scripts.
- **iPad-first UI:** Landscape orientation, tap-to-select + tap-to-target (no hover-only states), `vite-plugin-pwa` offline caching, and graceful CSS card-frame fallback when local `.webp` art is absent.
- **Copyright hygiene:** Keep `packages/web/public/cards/` in `.gitignore` so card artwork is cached locally on Mac/iPad but never committed to Git.

## Workflow & Git Checkpoints
- Work strictly through `PLAN.md` in order.
- Never commit failing code: `npx tsc --noEmit` and `npx vitest run --reporter=dot` must pass before every commit.
- Make an atomic Git commit after each completed checklist item (`feat(engine): ...`, `test(engine): ...`, `feat(web): ...`).
- **Session Closeout Rule:** Before ending a session or overnight run, update checkboxes in `PLAN.md`, write a 2-line `## Next Up` note at the top of `PLAN.md` if mid-task, and commit all verified work.