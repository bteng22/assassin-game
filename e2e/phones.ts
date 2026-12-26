import { devices, type Browser, type Page } from "@playwright/test";

/**
 * A fresh browser (its own cookies) on a phone-sized screen, like a separate player's phone.
 * Contexts made with browser.newContext() don't inherit the config's `use` options, so they are
 * passed here.
 */
export async function newPhone(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const context = await browser.newContext({ ...devices["iPhone 13"], baseURL });
  const page = await context.newPage();
  page.on("dialog", (dialog) => dialog.accept());
  return page;
}
