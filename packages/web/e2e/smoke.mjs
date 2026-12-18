// Headless smoke test: [SHOT_DIR=dir] node packages/web/e2e/smoke.mjs  (needs `npm run build -w @lorcana/web` first). Prints one line per check.
import { chromium, devices } from "playwright";
import { spawn } from "node:child_process";

const srv = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
const errors = [];
let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${name}`); if (!ok) failed++; };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices["iPad (gen 7) landscape"], hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:4173/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); // now controlled by the service worker
  await page.waitForTimeout(500);
  await ctx.setOffline(true);
  await page.reload();
  check("app loads offline from the service worker cache", await page.getByText("New game").isVisible());
  check("manifest is linked", (await page.locator('link[rel="manifest"]').count()) === 1);
  await ctx.setOffline(false);
  await page.getByText("Start", { exact: true }).click();
  // the bot may mulligan first; wait for our screen
  await page.getByText("Opening hand").waitFor();
  check("mulligan screen shows 7 cards", (await page.locator(".mullrow .card").count()) === 7);
  await page.locator(".mullrow .card").first().tap();
  check("tap marks a card for replacement", (await page.locator(".mullrow .card.out").count()) === 1);
  await page.locator(".mullrow .card").nth(1).dispatchEvent("pointerdown");
  await page.waitForTimeout(600);
  await page.locator(".mullrow .card").nth(1).dispatchEvent("pointerup");
  check("long-press zooms a mulligan card", await page.locator(".inspect").isVisible());
  await page.locator(".scrim").click({ position: { x: 8, y: 8 } });
  await page.getByText(/Replace 1/).click();
  await page.locator(".hand .card").first().waitFor();
  // wait until it is our turn (bot may go first)
  await page.waitForFunction(() => document.querySelector(".phase")?.textContent?.includes("Your turn"), null, { timeout: 15000 });
  check("board shows 7 cards in hand (or 8 after draw)", [7, 8].includes(await page.locator(".hand .card").count()));
  const inkBefore = await page.locator(".mat.me .inkcards i").count();
  const card = page.locator(".hand .card.can").first();
  const from = await card.boundingBox(), to = await page.locator('[data-drop="ink"]').boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  check("inkwell lights up as a drop zone while dragging", (await page.locator(".box.ink.dropok").count()) === 1);
  await page.mouse.up();
  check("dropping a card on the inkwell inks it", (await page.locator(".mat.me .inkcards i").count()) === inkBefore + 1);
  if ((await page.locator(".hand .card.can").count()) > 0) {
    await page.locator(".hand .card.can").first().tap();
    check("tapping a playable card opens the action sheet", await page.locator(".sheet").isVisible());
    await page.locator(".hand .card.can").first().tap();
  }
  await page.locator(".hand .card").first().dispatchEvent("pointerdown");
  await page.waitForTimeout(600);
  await page.locator(".hand .card").first().dispatchEvent("pointerup");
  check("long-press opens inspect", await page.locator(".inspect").isVisible());
  check("inspect shows the card image", await page.locator(".inspect img.fullcard").isVisible());
  await page.locator(".scrim").click({ position: { x: 8, y: 8 } });
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/board.png` });
  check("hint button is hidden by default", (await page.getByRole("button", { name: "💡 Hint" }).count()) === 0);
  await page.getByRole("button", { name: "☰" }).click();
  await page.getByText(/Bot Hint button/).click();
  await page.getByText("Back to game").click();
  await page.getByRole("button", { name: "💡 Hint" }).click();
  check("hint lists ranked moves", (await page.locator(".hrow").count()) > 0);
  await page.getByRole("button", { name: "Pass turn" }).click();
  if (await page.getByText("Pass the turn?").isVisible()) await page.getByText("Pass turn").last().click();
  await page.waitForFunction(() => document.querySelector(".phase")?.textContent?.includes("Your turn"), null, { timeout: 20000 });
  check("bot took its turn and play returned to us", true);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/board2.png` });
  const oc = page.locator(".mat.opp .box.play .card").first();
  if ((await oc.count()) > 0) {
    await oc.dispatchEvent("pointerdown"); await page.waitForTimeout(600); await oc.dispatchEvent("pointerup");
    check("long-press on an opponent's card in play opens inspect", await page.locator(".inspect").isVisible());
  } else console.log("skip long-press on opponent card (bot has no cards in play)");
  check("no console/page errors", errors.length === 0);
  if (errors.length) console.log(errors.slice(0, 3).join("\n"));
} catch (e) { failed++; if (process.env.SHOT_DIR) await (browser.contexts()[0]?.pages()[0]?.screenshot({ path: `${process.env.SHOT_DIR}/fail.png` }).catch(() => {})); console.log("FAIL", String(e).split("\n")[0]); if (errors.length) console.log(errors.slice(0, 3).join("\n")); }
finally { await browser.close(); srv.kill(); process.exit(failed ? 1 : 0); }
