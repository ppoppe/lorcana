// Two browsers play over real PeerJS (needs internet): node packages/web/e2e/online.mjs  (after `npm run build -w @lorcana/web`)
import { chromium, devices } from "playwright";
import { spawn } from "node:child_process";

const srv = spawn("npx", ["vite", "preview", "--port", "4174", "--strictPort"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) failed++; };
const browser = await chromium.launch();
const errors = [];
try {
  const mk = async () => { const ctx = await browser.newContext({ ...devices["iPad (gen 7) landscape"], hasTouch: true }); const p = await ctx.newPage(); p.on("pageerror", (e) => errors.push(e.message)); await p.goto("http://localhost:4174/"); return p; };
  const host = await mk(), guest = await mk();
  await host.getByText("Two devices").click();
  await host.getByRole("button", { name: "Create room" }).click();
  await host.locator(".bigcode").waitFor({ timeout: 20000 });
  const code = (await host.locator(".bigcode").textContent()).trim();
  check("host gets a 4-letter room code", /^[A-Z]{4}$/.test(code));
  await guest.getByText("Two devices").click();
  await guest.getByRole("button", { name: "Join a room" }).click();
  await guest.locator(".codebox").fill(code);
  await guest.getByRole("button", { name: "Join", exact: true }).click();
  await host.getByText("Opening hand").or(host.locator(".stage")).first().waitFor({ timeout: 30000 });
  await guest.getByText("Opening hand").or(guest.locator(".stage")).first().waitFor({ timeout: 30000 });
  check("both devices are in the game", true);
  // each side mulligans when it is their turn
  for (let i = 0; i < 40; i++) {
    let moved = false;
    for (const p of [host, guest]) {
      const keep = p.getByRole("button", { name: /Keep all/ });
      if (await keep.count()) { await keep.click(); moved = true; }
    }
    if (!moved && (await host.locator(".phase").count()) && (await guest.locator(".phase").count()) && !(await host.getByText("Opening hand").count()) && !(await guest.getByText("Opening hand").count())) break;
    await host.waitForTimeout(300);
  }
  const ph = async (p) => (await p.locator(".phase").textContent()) ?? "";
  const hostTxt = await ph(host), guestTxt = await ph(guest);
  check("exactly one side has the turn", (hostTxt.includes("Your turn") ? 1 : 0) + (guestTxt.includes("Your turn") ? 1 : 0) === 1);
  const mine = hostTxt.includes("Your turn") ? host : guest, theirs = mine === host ? guest : host;
  check("opponent's hand is face down (counts only)", (await theirs.locator(".opphand i").count()) >= 6);
  const inkBefore = await mine.locator(".mat.me .inkcards i").count();
  const card = mine.locator(".hand .card").first(), from = await card.boundingBox(), to = await mine.locator('[data-drop="ink"]').boundingBox();
  await mine.mouse.move(from.x + from.width / 2, from.y + from.height / 2); await mine.mouse.down();
  await mine.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 }); await mine.mouse.up();
  await mine.waitForTimeout(800);
  check("a move on one device shows up on the other", (await theirs.locator(".mat.opp .inkcards i").count()) === inkBefore + 1);
  check("the idle device is told to wait", (await ph(theirs)).includes("Opponent's turn"));
  check("no page errors", errors.length === 0);
  if (errors.length) console.log(errors.slice(0, 3).join("\n"));
} catch (e) { failed++; console.log("FAIL", String(e).split("\n")[0]); }
finally { await browser.close(); srv.kill(); process.exit(failed ? 1 : 0); }
