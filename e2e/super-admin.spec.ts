import { expect, test } from "@playwright/test";
import { SUPER_ADMIN_CODE } from "./env";
import { newPhone } from "./phones";

test("super admin hands a game to a new admin, then deletes it", async ({ browser, baseURL }) => {
  const gameName = `E2E lost phone ${Date.now()}`;

  const owner = await newPhone(browser, baseURL);
  await owner.goto("/games/new");
  await owner.getByLabel("Game name").fill(gameName);
  await owner.getByRole("button", { name: "Create game" }).click();
  await owner.waitForURL(/\/admin$/);
  const gameId = owner.url().split("/g/")[1].split("/")[0];

  const boss = await newPhone(browser, baseURL);
  await boss.goto("/super-admin");
  await boss.getByLabel("Super admin code").fill("wrong");
  await boss.getByRole("button", { name: "Sign in" }).click();
  await expect(boss.getByText("That code is wrong.")).toBeVisible();
  await boss.getByLabel("Super admin code").fill(SUPER_ADMIN_CODE);
  await boss.getByRole("button", { name: "Sign in" }).click();
  await expect(boss.getByRole("heading", { name: "Every job" })).toBeVisible();

  const row = boss.locator(`li:has(a[href="/g/${gameId}/admin"])`);
  await row.getByRole("button", { name: "New admin link" }).click();
  const link = (await row.locator("p.select-all").textContent())!.trim();

  // Opening the link does nothing until the button is pressed, and it works once.
  const heir = await newPhone(browser, baseURL);
  await heir.goto(link);
  await heir.getByRole("button", { name: "Become admin" }).click();
  await heir.waitForURL(`/g/${gameId}/admin`);
  await expect(heir.getByRole("heading", { name: gameName })).toBeVisible();

  const latecomer = await newPhone(browser, baseURL);
  await latecomer.goto(link);
  await latecomer.getByRole("button", { name: "Become admin" }).click();
  await expect(latecomer.getByText("This link is invalid or has already been used.")).toBeVisible();

  // Delete hides the game from everyone but the super admin.
  await row.getByRole("button", { name: "Delete" }).click();
  await expect(boss.locator("details", { hasText: "Busted" })).toContainText(gameName);
  await heir.goto(`/g/${gameId}/admin`);
  await expect(heir.getByRole("heading", { name: "Not found" })).toBeVisible();
  await latecomer.goto(`/g/${gameId}`);
  await expect(latecomer.getByRole("heading", { name: "Not found" })).toBeVisible();
});
