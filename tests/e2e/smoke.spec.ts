import { expect, test } from "@playwright/test";

test("end-to-end collaborative trip flow: create -> add stop -> change mode -> second member joins -> expense -> close -> settlement", async ({
  browser,
  request,
}) => {
  const healthRes = await request.get("/api/health");
  const health = (await healthRes.json()) as {
    supabaseConfigured: boolean;
    dbReachable: boolean;
  };
  test.skip(
    !health.supabaseConfigured || !health.dbReachable,
    "Supabase environment variables and schema are required for live E2E persistence."
  );

  // Context 1: Aman creates trip
  const amanContext = await browser.newContext();
  const amanPage = await amanContext.newPage();

  await amanPage.goto("/create");
  await amanPage.getByLabel("Trip name").fill("E2E Rajasthan Trip");
  await amanPage.getByLabel("Origin").fill("Delhi");
  await amanPage.getByLabel("Destination").fill("Udaipur");
  await amanPage.getByLabel("Your display name").fill("Aman");
  await amanPage.getByRole("button", { name: /Create Trip/i }).click();

  // Extract join code from invite dialog and continue to trip
  const codeText = await amanPage
    .locator("span.font-mono.text-3xl")
    .innerText();
  const joinCode = codeText.trim();
  expect(joinCode).toHaveLength(6);

  await amanPage.getByRole("button", { name: "Open Trip" }).click();
  await expect(amanPage).toHaveURL(/\/trip\//);
  const tripUrl = amanPage.url();

  // Add stop & change mode
  await amanPage.getByRole("button", { name: "Route" }).first().click();
  await amanPage.getByRole("button", { name: /Add stop after Delhi/i }).click();
  await amanPage.getByLabel("Stop name").fill("Jaipur");
  await amanPage.getByRole("button", { name: "Add Stop" }).click();
  await expect(amanPage.getByText("Jaipur")).toBeVisible();

  await amanPage
    .getByLabel("Travel mode from Delhi to Jaipur")
    .selectOption("train");

  // Context 2: Riya joins via code
  const riyaContext = await browser.newContext();
  const riyaPage = await riyaContext.newPage();
  await riyaPage.goto(`/join/${joinCode}`);
  await riyaPage.getByLabel("Your display name").fill("Riya");
  await riyaPage.getByRole("button", { name: "Join Trip" }).click();
  await expect(riyaPage).toHaveURL(tripUrl);

  // Riya adds an expense
  await riyaPage.getByRole("button", { name: "Expenses" }).first().click();
  await riyaPage.getByRole("button", { name: "Add Expense" }).first().click();
  await riyaPage.getByLabel(/Amount/i).fill("2400");
  await riyaPage.getByLabel("What was it for?").fill("Jaipur Dinner");
  await riyaPage.getByRole("button", { name: "Save Expense" }).click();
  await expect(riyaPage.getByText("Jaipur Dinner")).toBeVisible();

  // Aman closes trip & sees settlement
  await amanPage.getByRole("button", { name: "Settings" }).first().click();
  await amanPage.getByRole("button", { name: /Close Trip/i }).click();
  await amanPage
    .getByRole("button", { name: /Confirm Close & Settle/i })
    .click();

  await expect(amanPage.getByText(/Final Closed Report/i)).toBeVisible();
  await expect(amanPage.getByText(/Minimized Settlement Plan/i)).toBeVisible();
  await expect(amanPage.getByText(/Aman/)).toBeVisible();

  await amanContext.close();
  await riyaContext.close();
});
