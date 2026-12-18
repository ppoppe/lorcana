// Deck builder: node packages/web/e2e/decks.mjs (after build). Copies a starter, edits, saves, imports, then starts a game with it.
import { chromium, devices } from "playwright";
import { spawn } from "node:child_process";
const srv = spawn("npx", ["vite", "preview", "--port", "4174", "--strictPort"], { cwd: new URL("..", import.meta.url).pathname, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 2500));
let failed = 0; const errors = [];
const check = (n, ok) => { console.log(`${ok ? "ok  " : "FAIL"} ${n}`); if (!ok) failed++; };
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ ...devices["iPad (gen 7) landscape"], hasTouch: true });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:4174/");
  await page.getByRole("button", { name: "My decks" }).first().click();
  await page.getByRole("button", { name: /^Copy “/ }).first().click();
  check("starter copy opens builder, legal", await page.getByText("✓ Legal deck").isVisible());
  const all = Number((await page.getByText(/^\d+ cards ·/).innerText()).split(" ")[0]);
  await page.getByRole("button", { name: "Archazia's Island" }).click();
  const some = Number((await page.getByText(/^\d+ cards ·/).innerText()).split(" ")[0]);
  check("set filter narrows the card list", some > 0 && some < all);
  await page.getByRole("button", { name: "Archazia's Island" }).click();
  const before = await page.locator(".count").innerText();
  await page.locator(".brow .step").first().click(); // −1 on first row
  check("minus changes count", (await page.locator(".count").innerText()) !== before);
  await page.locator(".nameinput").fill("Titus test");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Export" }).click();
  const txt = await page.locator(".deckarea").inputValue();
  check("export has name line", txt.includes("Titus test"));
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Import" }).click();
  await page.locator(".deckarea").fill("4 Nonexistent Card\n");
  await page.getByRole("button", { name: "Import", exact: true }).last().click();
  check("import of unknown cards is rejected", await page.getByText("No cards found").isVisible());
  await page.getByRole("button", { name: "Close" }).click();
  await page.locator(".brow .step").nth(1).click(); // plus on first row (restore)
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save and leave" }).click().catch(() => {});
  check("saved deck appears in list", await page.getByText("Titus test").first().isVisible());
  await page.getByRole("button", { name: "Back" }).click();
  check("deck selectable in setup", (await page.locator("select option", { hasText: "Titus test" }).count()) > 0 || (await page.getByText("Titus test").count()) > 0);
  check("no page errors", errors.length === 0);
  if (errors.length) console.log(errors);
} finally { await browser.close(); srv.kill(); }
process.exit(failed ? 1 : 0);
