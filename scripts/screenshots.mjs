/**
 * Generates real screenshots into docs/screenshots/ using Playwright.
 * Usage:
 *   1. Start the app (`npm run dev` or set BASE_URL=https://your-app.vercel.app)
 *   2. Run `npm run screenshots`
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";
const OUT_DIR = path.resolve(process.cwd(), "docs/screenshots");

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();

  console.log(`Capturing screenshots from ${BASE_URL}...`);

  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(OUT_DIR, "landing.png"), fullPage: true });

  await page.goto(`${BASE_URL}/create`, { waitUntil: "networkidle" });
  await page.screenshot({ path: path.join(OUT_DIR, "create.png"), fullPage: true });

  // Check if live demo works (Supabase configured)
  const health = await page.evaluate(async () => {
    const r = await fetch("/api/health");
    return r.json();
  });

  if (health.supabaseConfigured && health.dbReachable) {
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Try the live demo/i }).click();
    await page.waitForURL(/\/trip\//, { timeout: 20_000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(OUT_DIR, "overview.png"), fullPage: true });

    await page.getByRole("button", { name: "Route" }).first().click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT_DIR, "route-map.png"), fullPage: true });

    await page.getByRole("button", { name: "Expenses" }).first().click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT_DIR, "expenses.png"), fullPage: true });

    await page.getByRole("button", { name: "Settle" }).first().click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT_DIR, "analysis.png"), fullPage: true });
  } else {
    console.log(
      "Supabase not configured locally — captured landing & create screens. Re-run `npm run screenshots` against your deployed URL or after setting .env.local to capture demo trip screens."
    );
  }

  await browser.close();
  console.log(`Saved screenshots in ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
