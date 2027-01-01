import { expect, test } from "@playwright/test";
import { newPhone as openPhone } from "./phones";

// The Boss eliminates a player; their hunter takes over their target with a fresh contract.

test("the Boss eliminates a player", async ({ browser, baseURL }) => {
  const newPhone = () => openPhone(browser, baseURL);
  const names = ["Jim", "Angela", "Oscar"];

  const admin = await newPhone();
  await admin.goto("/games/new");
  await admin.getByLabel("Game name").fill(`E2E eliminate ${Date.now()}`);
  await admin.getByRole("button", { name: "Create game" }).click();
  await admin.waitForURL(/\/admin$/);
  const gameId = admin.url().split("/g/")[1].split("/")[0];
  const playUrl = `/g/${gameId}/play`;
  const inviteUrl = (await admin.locator("p.select-all").textContent())!.trim();
  await admin.getByPlaceholder(/pineapple/).fill("Contract one\nContract two\nContract three");
  await admin.getByRole("button", { name: "Add contracts" }).click();
  await expect(admin.getByRole("heading", { name: "Contracts (3)" })).toBeVisible();

  const players = await Promise.all(names.map(() => newPhone()));
  for (const [i, page] of players.entries()) {
    await page.goto(inviteUrl);
    await page.getByLabel("Your name").fill(names[i]);
    await page.getByRole("button", { name: "Join game" }).click();
    await page.waitForURL(/\/play$/);
  }
  await admin.reload();
  await admin.getByRole("button", { name: "Start game" }).click();
  await admin.getByText(/^Show assignments/).click();

  // Eliminate Jim. Whoever was hunting him takes over Jim's target with the contract written here.
  const victimRow = admin.locator("li").filter({ has: admin.getByText(new RegExp(`^${names[0]} → `)) }).first();
  const jimsTarget = (await victimRow.locator("p").first().textContent())!.split("→")[1].trim();
  await victimRow.getByText("Eliminate", { exact: true }).click();
  const hunter = (await victimRow.getByText(/will hunt/).locator("strong").first().textContent())!.trim();
  const fresh = "Get your target to show you their lock screen";
  await victimRow.getByLabel(`${hunter}'s new contract after eliminating ${names[0]}`).fill(fresh);
  await victimRow.getByRole("button", { name: `Eliminate ${names[0]}` }).click();
  await expect(admin.getByText(/^Show assignments \(2\)/)).toBeVisible();

  const hunterPage = players[names.indexOf(hunter)];
  await hunterPage.goto(playUrl);
  await expect(hunterPage.getByText(jimsTarget, { exact: true })).toBeVisible();
  await expect(hunterPage.getByText(fresh)).toBeVisible();
  await expect(hunterPage.getByText("Updated by the Boss")).toBeVisible();
  await expect(hunterPage.getByText("Your hits", { exact: true }).locator("xpath=preceding-sibling::*[1]")).toHaveText("0");

  await players[0].goto(playUrl);
  await expect(players[0].getByText("The Boss took you out")).toBeVisible();
  await expect(players[0].getByText(hunter)).toHaveCount(0);
});
