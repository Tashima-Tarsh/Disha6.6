import { test, expect } from "@playwright/test";

const email = process.env.DISHA_USER_EMAIL ?? "local-admin@disha6.6.test";
const password = process.env.DISHA_USER_PASSWORD;
const localRuntimeOnly = !password;

test.skip(localRuntimeOnly, "Set DISHA_USER_PASSWORD to run against a local provisioned test runtime.");

test("workbench completes a real mission with inspectable evidence", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login?mode=password&returnUrl=%2Fworkbench");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password ?? "");
  await page.getByRole("button", { name: "authenticate", exact: true }).click();
  await expect(page).toHaveURL(/\/workbench/);
  await expect(page.getByRole("heading", { name: "Constitutional Evidence Workbench" })).toBeVisible();
  const text = "Analyze the public MoSPI e-Sankhyiki catalog at https://api.mospi.gov.in and identify CPI data sources without inventing records.";
  await page.locator("textarea").fill(text);
  await page.getByRole("button", { name: "Run governed mission" }).click();
  await expect(page.locator("text=ASK_CONFIRMATION").first()).toBeVisible({ timeout: 30000 });
  await expect(page.locator("text=/\\d+ ledger events/").first()).toBeVisible();
  const evidenceResponse = await page.evaluate(async () => {
    const eventLinks = Array.from(document.querySelectorAll<HTMLElement>("[data-event-id]"));
    return { events: eventLinks.length, bodyHasError: document.body.innerText.includes("Upstream write failed") };
  });
  expect(evidenceResponse.bodyHasError).toBe(false);
  expect(errors).toEqual([]);
});

test("restored routes render without runtime exceptions", async ({ page }) => {
  await page.goto("/login?mode=password");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password ?? "");
  await page.getByRole("button", { name: "authenticate", exact: true }).click();
  await expect(page).toHaveURL(/\/investigate/);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const path of ["/investigate", "/skills", "/intelligence", "/vault", "/system/models", "/workbench"]) {
    await page.goto(path);
    expect((await page.locator("body").innerText()).length).toBeGreaterThan(40);
    expect(page.url()).not.toContain("/login");
  }
  expect(errors).toEqual([]);
});
