import { test as base, expect, type BrowserContext, type Page } from "@playwright/test";
import { password, resetDatabase, users } from "./seed";

export const test = base.extend<{ login: (user: keyof typeof users, mobile?: boolean) => Promise<Page> }>({
  login: async ({ browser, baseURL }, use) => {
    await resetDatabase();
    const contexts: BrowserContext[] = [];
    try {
      await use(async (user, mobile = false) => {
        const context = await browser.newContext({ baseURL, reducedMotion: "reduce",
          viewport: mobile ? { width: 375, height: 667 } : { width: 1280, height: 800 } });
        contexts.push(context);
        const page = await context.newPage();
        await page.goto("/login");
        await page.getByPlaceholder("Enter your email").fill(users[user].email);
        await page.getByPlaceholder("Enter your password").fill(password);
        await page.getByRole("button", { name: "Log in", exact: true }).click();
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole("button", { name: /Open profile menu/ })).toBeVisible();
        return page;
      });
    } finally {
      await Promise.all(contexts.map(context => context.close()));
    }
  },
});

export { expect };

export const origin = { Origin: "http://127.0.0.1:4173" };
