import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import { describeGrid, describeMatch, label, toCsv } from "./report";
import type { MatchResult } from "./report";
import { emptyStats, mergeStats } from "./runner";
import type { Job, Resources, Side } from "./runner";
import type { WorkerReply } from "./worker";

const USAGE = `Monte Carlo runner for the Lorcana engine.

  node packages/sim/dist/cli.mjs grid [options]
      every bot against every bot on each deck, and each deck against the other with each bot
  node packages/sim/dist/cli.mjs run --a <bot>@<deck> --b <bot>@<deck> [options]
      one matchup, e.g. --a aggressive@amber-emerald --b random@amethyst-ruby

Options:
  --games N      games per matchup (default 1000; half on the play, half on the draw)
  --threads N    worker threads (default: all cores)
  --seed N       first seed (default 1)
  --out FILE     also write results to FILE (.json or .csv)
  --chunk N      games per work unit (default 25)

Bots are the file names in data/strategies (without .json) plus "random". Decks are matched by any unique part of a file name in data/decks.`;

const dataDir = new URL("../../../data/", import.meta.url);
const readJson = <T>(url: URL): T => JSON.parse(readFileSync(url, "utf8")) as T;
const names = (dir: string): string[] => readdirSync(new URL(dir, dataDir)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();

function loadResources(): { res: Resources; bots: string[]; decks: string[] } {
  const library: Resources["library"] = {};
  const bots = names("strategies/");
  for (const b of bots) library[b] = readJson(new URL(`strategies/${b}.json`, dataDir));
  const decks: Resources["decks"] = {};
  const deckNames = names("decks/");
  for (const d of deckNames) {
    const file = readJson<{ cards: Record<string, number> }>(new URL(`decks/${d}.json`, dataDir));
    decks[d] = Object.entries(file.cards).flatMap(([id, n]) => Array<string>(n).fill(id));
  }
  return { res: { decks, library }, bots, decks: deckNames };
}

function fail(msg: string): never { console.error(`${msg}\n\n${USAGE}`); process.exit(1); }

function parseArgs(argv: string[]): { cmd: string; opts: Map<string, string> } {
  const [cmd = "", ...rest] = argv;
  const opts = new Map<string, string>();
  for (let i = 0; i < rest.length; i += 2) {
    const k = rest[i], v = rest[i + 1];
    if (!k?.startsWith("--") || v === undefined) fail(`Bad option near "${k ?? ""}"`);
    opts.set(k.slice(2), v);
  }
  return { cmd, opts };
}

const num = (opts: Map<string, string>, key: string, dflt: number): number => {
  const raw = opts.get(key);
  if (raw === undefined) return dflt;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) fail(`--${key} must be a whole number of at least 1 (got "${raw}")`);
  return n;
};

function parseSide(text: string, bots: string[], decks: string[]): Side {
  const [bot = "", deckPart = ""] = text.split("@");
  if (bot !== "random" && !bots.includes(bot)) fail(`Unknown bot "${bot}". Bots: ${[...bots, "random"].join(", ")}`);
  const hits = decks.filter((d) => d.includes(deckPart));
  if (!deckPart || hits.length !== 1) fail(`Deck "${deckPart}" must match exactly one of: ${decks.join(", ")}`);
  return { bot, deck: hits[0] as string };
}

/** Run every matchup on a pool of worker threads, pulling small chunks so all cores stay busy to the end. */
function runAll(matches: { a: Side; b: Side }[], res: Resources, games: number, threads: number, seed: number, chunk: number): Promise<MatchResult[]> {
  const results: MatchResult[] = matches.map((m) => ({ ...m, stats: emptyStats() }));
  const queue: Job[] = [];
  const owner = new Map<number, number>(); // job id -> index into matches
  let id = 0;
  matches.forEach((m, mi) => {
    for (let start = 0; start < games; start += chunk) {
      owner.set(id, mi);
      queue.push({ id: id++, a: m.a, b: m.b, start, count: Math.min(chunk, games - start), seed, maxSteps: 5000 });
    }
  });
  const total = queue.length;
  let done = 0;
  const started = Date.now();

  return new Promise((resolve, reject) => {
    const workers: Worker[] = [];
    const finish = (): void => { void Promise.all(workers.map((w) => w.terminate())).then(() => resolve(results)); };
    const next = (w: Worker): void => {
      const job = queue.shift();
      if (job) w.postMessage(job);
    };
    for (let t = 0; t < Math.min(threads, total); t++) {
      const w = new Worker(new URL("./worker.mjs", import.meta.url), { workerData: res });
      workers.push(w);
      w.on("message", (r: WorkerReply) => {
        const target = results[owner.get(r.id) ?? -1];
        if (target) mergeStats(target.stats, r.stats);
        done++;
        if (process.stderr.isTTY) process.stderr.write(`\r${done}/${total} chunks  ${((Date.now() - started) / 1000).toFixed(0)}s `);
        if (done === total) { if (process.stderr.isTTY) process.stderr.write("\n"); finish(); } else next(w);
      });
      w.on("error", reject);
      next(w);
    }
  });
}

async function main(): Promise<void> {
  const { cmd, opts } = parseArgs(process.argv.slice(2));
  if (cmd !== "grid" && cmd !== "run") fail(cmd ? `Unknown command "${cmd}"` : "No command given");
  const { res, bots, decks } = loadResources();
  const games = num(opts, "games", 1000);
  const threads = num(opts, "threads", availableParallelism());
  const seed = num(opts, "seed", 1);
  const chunk = num(opts, "chunk", 25);

  const matches: { a: Side; b: Side }[] = [];
  const allBots = [...bots];
  if (cmd === "run") {
    matches.push({ a: parseSide(opts.get("a") ?? fail("--a is required"), bots, decks), b: parseSide(opts.get("b") ?? fail("--b is required"), bots, decks) });
  } else {
    for (const d of decks) for (const a of allBots) for (const b of allBots) if (a !== b) matches.push({ a: { bot: a, deck: d }, b: { bot: b, deck: d } });
    for (const bot of allBots) for (const a of decks) for (const b of decks) if (a !== b) matches.push({ a: { bot, deck: a }, b: { bot, deck: b } });
  }

  const started = Date.now();
  const results = await runAll(matches, res, games, threads, seed, chunk);
  const secs = (Date.now() - started) / 1000;
  const played = results.reduce((n, m) => n + m.stats.games, 0);
  const steps = results.reduce((n, m) => n + m.stats.steps, 0);

  if (cmd === "run") console.log(describeMatch(results[0] as MatchResult));
  else {
    console.log(describeGrid(results, allBots, decks));
    console.log("\n" + results.map(describeMatch).join("\n\n"));
  }
  console.log(`\n${played} games in ${secs.toFixed(1)}s on ${Math.min(threads, Math.ceil(games / chunk) * matches.length)} threads: ${(played / secs).toFixed(0)} games/s, ${(steps / secs / 1000).toFixed(0)}k decisions/s`);

  const out = opts.get("out");
  if (out) {
    writeFileSync(out, out.endsWith(".csv") ? toCsv(results) : JSON.stringify(results.map((m) => ({ a: label(m.a), b: label(m.b), ...m.stats })), null, 2));
    console.log(`Wrote ${out}`);
  }
}

void main();
