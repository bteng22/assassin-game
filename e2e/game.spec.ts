import { expect, test, type Page } from "@playwright/test";
import { newPhone as openPhone } from "./phones";

// One full game across separate phones: setup, join, start, play to a winner, results.

/** The player's current target, or null if they have none (eliminated, or the game is over). */
async function targetOf(page: Page, playUrl: string): Promise<string | null> {
  await page.goto(playUrl);
  await expect(page.getByText(/^Player: /)).toBeVisible();
  if ((await page.getByRole("link", { name: "Assassinate Target" }).count()) === 0) return null;
  const name = page.getByText("Your target", { exact: true }).locator("xpath=following-sibling::p[1]");
  return (await name.textContent())!.trim();
}

test("a game from setup to results", async ({ browser, baseURL }) => {
  const newPhone = () => openPhone(browser, baseURL);
  const gameName = `E2E ${Date.now()}`;
  const contracts = ["Get your target to say pineapple", "Get a high five", "Get a restaurant recommendation"];
  const names = ["Michael", "Dwight", "Pam"];

  // Setup.
  const admin = await newPhone();
  await admin.goto("/");
  await admin.getByRole("link", { name: "Create a game" }).click();
  await admin.getByLabel("Game name").fill(gameName);
  await admin.getByRole("button", { name: "Create game" }).click();
  await admin.waitForURL(/\/admin$/);
  const gameId = admin.url().split("/g/")[1].split("/")[0];
  const playUrl = `/g/${gameId}/play`;
  const inviteUrl = (await admin.locator("p.select-all").textContent())!.trim();
  await admin.getByPlaceholder(/pineapple/).fill(contracts.join("\n"));
  await admin.getByRole("button", { name: "Add contracts" }).click();
  await expect(admin.getByRole("heading", { name: "Contracts (3)" })).toBeVisible();

  const players: Record<string, Page> = {};
  for (const name of names) {
    const page = await newPhone();
    await page.goto(inviteUrl);
    await page.getByLabel("Your name").fill(name);
    await page.getByRole("button", { name: "Join game" }).click();
    await page.waitForURL(/\/play$/);
    players[name] = page;
  }

  await admin.reload();
  await admin.getByRole("button", { name: "Start game" }).click();
  await expect(admin.getByText("Still alive")).toBeVisible();

  // Every player has a different target, never themselves.
  const targets: Record<string, string | null> = {};
  for (const name of names) targets[name] = await targetOf(players[name], playUrl);
  expect(Object.values(targets).sort()).toEqual([...names].sort());
  for (const name of names) expect(targets[name]).not.toBe(name);

  // The Boss sees every assignment and swaps out a contract that's too hard.
  const first = names[0];
  const easier = "Get your target to tell you the time";
  await admin.getByText(/^Show assignments/).click();
  const row = admin.locator("li").filter({ has: admin.getByLabel(`New contract for ${first}`) });
  await expect(row).toContainText(`${first} → ${targets[first]}`);
  await row.getByText("Edit contract").click();
  await row.getByLabel(`New contract for ${first}`).fill(easier);
  await row.getByRole("button", { name: "Save" }).click();
  await expect(admin.locator("li", { hasText: `${first} → ${targets[first]}` })).toContainText(easier);
  await players[first].goto(playUrl);
  await expect(players[first].getByText(easier)).toBeVisible();
  await expect(players[first].getByText("Updated by the Boss")).toBeVisible();

  // The public page shows the roster but no contracts.
  const visitor = await newPhone();
  await visitor.goto(`/g/${gameId}`);
  await expect(visitor.getByText("3 of 3 alive")).toBeVisible();
  for (const contract of contracts) await expect(visitor.getByText(contract)).toHaveCount(0);

  // Play: the first player eliminates their target, then whoever is left finishes it.
  const victim = targets[first]!;
  const firstPage = players[first];
  await firstPage.goto(playUrl);
  await firstPage.getByRole("link", { name: "Assassinate Target" }).click();
  await expect(
    firstPage.getByText(`Have you successfully completed your contract against ${victim}?`),
  ).toBeVisible();
  await firstPage.getByRole("button", { name: "Yes, it's done" }).click();
  await firstPage.waitForURL(/result=eliminated/);
  expect(await targetOf(firstPage, playUrl)).toBe(targets[victim]);

  await expect(async () => {
    await players[victim].goto(playUrl);
    await expect(players[victim].getByText("Wasted", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass();

  // Two players remain, each targeting the other; the first one to confirm wins.
  await firstPage.getByRole("link", { name: "Assassinate Target" }).click();
  await firstPage.getByRole("button", { name: "Yes, it's done" }).click();
  await firstPage.waitForURL(/result=won/);
  await expect(firstPage.getByText("Mission passed!")).toBeVisible();

  // Results: survival ranking with the winner first, and the full timeline with contracts.
  await firstPage.getByRole("link", { name: "View results" }).click();
  await expect(firstPage.getByRole("heading", { name: "Final standings" })).toBeVisible();
  const rows = firstPage.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText(first);
  await expect(rows.first()).toContainText("Winner");
  await expect(rows.last()).toContainText(victim);
  await expect(firstPage.getByText(`${first} wasted ${victim}`)).toBeVisible();

  // The homepage lists the game as closed with its winner.
  await visitor.goto("/");
  await expect(visitor.locator(`li:has(a[href="/g/${gameId}"])`)).toContainText(`Winner: ${first}`);
});
