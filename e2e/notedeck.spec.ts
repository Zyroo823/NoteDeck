import type { Page } from "@playwright/test";
import { test, expect, origin } from "./fixtures";
import { groupId, password, sets, users } from "./seed";

const material = (id: string) => `/api/discovery/materials/flashcards/${id}`;
const publicPage = (id: string) => `/discover/flashcards/${id}`;
const chat = `/api/study-groups/${groupId}/messages`;

async function publish(page: Page, id: string) {
  await page.goto(`/sets/${id}`);
  await page.getByLabel("Publish Flashcard set, currently private").click();
  await page.getByRole("group", { name: "Visibility" }).getByRole("button", { name: "Public", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByLabel("Publish Flashcard set, currently public")).toBeVisible();
}

async function sendMessage(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Message", exact: true }).fill(text);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("log").getByText(text, { exact: true })).toBeVisible();
}

async function messageActions(page: Page, id: string) {
  const target = page.locator(`#chat-message-${id} [tabindex="0"]`);
  await target.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Message actions" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("1. sign in, sign out and redirect protected pages to authentication", async ({ login }) => {
  const a = await login("A");
  await expect(a.request.get("/api/auth/me").then(r => r.json())).resolves.toMatchObject({ user: { email: users.A.email } });
  await a.getByRole("button", { name: /Open profile menu/ }).click();
  await a.getByRole("menuitem", { name: "Log out" }).click();
  await expect(a.getByRole("button", { name: /Open profile menu/ })).toHaveCount(0);
  await a.goto("/library");
  await expect(a.getByRole("heading", { name: "Log in to NoteDeck" })).toBeVisible();
  expect((await a.request.get("/api/library")).status()).toBe(401);
  // The protected route is expected to redirect to the login route.
  await expect(a).toHaveURL(/\/login(?:\?|$)/, { timeout: 3_000 });
  await a.getByPlaceholder("Enter your email").fill(users.A.email);
  await a.getByPlaceholder("Enter your password").fill(password);
  await a.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(a).toHaveURL(/\/library$/);
  expect((await a.request.get("/api/library")).status()).toBe(200);
});

test("2. mock answer feedback and persistent sound selection", async ({ login }) => {
  const a = await login("A");
  await a.goto(`/mock-test?setId=${sets.A.id}`);
  const feedback = a.getByRole("switch", { name: "Show answer feedback" });
  await expect(feedback).toHaveAttribute("aria-checked", "false");
  await feedback.click();
  await expect(feedback).toHaveAttribute("aria-checked", "true");
  await a.getByRole("combobox", { name: "Sound", exact: true }).selectOption("Rainy Night");
  await a.reload();
  await expect(a.getByRole("combobox", { name: "Sound", exact: true })).toHaveValue("Rainy Night");
  await expect(feedback).toHaveAttribute("aria-checked", "true");
  await a.getByRole("button", { name: "Start Mock Test" }).click();
  await a.getByText("Wrong choice", { exact: true }).click();
  await a.getByRole("button", { name: "Submit answer" }).click();
  const result = a.getByRole("region", { name: "Mock Test" }).getByRole("status");
  await expect(result.getByText("Wrong", { exact: true })).toBeVisible();
  await expect(result.getByText("Correct answer", { exact: true })).toBeVisible();
  await expect(result.getByText("Right choice", { exact: true })).toBeVisible();
  await a.getByRole("button", { name: "Next", exact: true }).click();
  await a.getByText("Right choice", { exact: true }).click();
  await a.getByRole("button", { name: "Submit answer" }).click();
  await expect(result.getByText("Correct", { exact: true })).toBeVisible();
  await a.getByRole("button", { name: "Mock test sound settings" }).click();
  await expect(a.getByRole("region", { name: "Sound settings" }).getByRole("combobox", { name: "Sound", exact: true })).toHaveValue("Rainy Night");
});

test("3. profile image upload and invalid file rejection", async ({ login }) => {
  const a = await login("A", true);
  await a.goto("/profile");
  const input = a.getByLabel("Upload photo", { exact: true });
  const rejection = a.getByRole("alert").getByText("Choose a JPG, PNG, or WebP image up to 5 MB.");
  await input.setInputFiles({ name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("not a photo") });
  await expect(rejection).toBeVisible();
  const wrong = await a.request.post("/api/profile/avatar", { headers: origin,
    multipart: { photo: { name: "bad.txt", mimeType: "text/plain", buffer: Buffer.from("bad") } } });
  expect(wrong.status()).toBe(400);
  await input.setInputFiles({ name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(rejection).toBeVisible();
  const oversized = await a.request.post("/api/profile/avatar", { headers: origin,
    multipart: { photo: { name: "big.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024 + 1) } } });
  expect(oversized.status()).toBe(413);
  const validImage = await a.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 32;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#4960cc";
    context.fillRect(0, 0, 32, 32);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  const mainChooserPromise = a.waitForEvent("filechooser");
  await input.click({ position: { x: 30, y: 20 } });
  await (await mainChooserPromise).setFiles([]);
  await a.getByText("Photo picker not opening? Browse files instead").click();
  const fallbackInput = a.getByLabel("Browse files instead", { exact: true });
  const chooserPromise = a.waitForEvent("filechooser");
  await fallbackInput.click({ position: { x: 30, y: 20 } });
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: "valid.png", mimeType: "image/png", buffer: Buffer.from(validImage, "base64") });
  await expect(a.getByRole("img", { name: "Square photo preview" })).toBeVisible();
  await a.getByRole("button", { name: "Save photo" }).click();
  await expect(a.getByText("Profile photo updated.", { exact: true })).toBeVisible();
  await a.reload();
  await expect(a.getByRole("button", { name: "Remove photo" })).toBeVisible();
  const { user } = await (await a.request.get("/api/auth/me")).json();
  expect(user.avatarUrl).toMatch(/^\/api\/profile\/avatar\//);
  const image = await a.request.get(user.avatarUrl);
  expect(image.ok()).toBe(true);
  expect(image.headers()["content-type"]).toMatch(/^image\//);
  expect((await image.body()).length).toBeGreaterThan(0);
});

test("4. two-user group chat notifications, reactions, permissions, editing and replies", async ({ login }) => {
  const a = await login("A");
  const b = await login("B");
  // Establish B's actual notification polling cursor while B is outside chat.
  const cursor = b.waitForResponse(r => r.url().includes("/api/study-groups/message-notifications") && r.ok());
  await b.reload();
  await cursor;
  await a.goto(`/study-groups/${groupId}?view=chat`);
  await sendMessage(a, "Hello from Alice");
  const notification = b.getByRole("list", { name: "New group messages" }).getByRole("button", { name: /Hello from Alice/ });
  await expect(notification).toBeVisible({ timeout: 20_000 });
  await notification.click();
  await expect(b.getByRole("log").getByText("Hello from Alice", { exact: true })).toBeVisible();
  const original = b.getByRole("log").locator('[id^="chat-message-"]').filter({ hasText: "Hello from Alice" });
  const id = (await original.getAttribute("id"))!.replace("chat-message-", "");
  const message = b.locator(`#chat-message-${id}`);
  let actions = await messageActions(b, id);
  await expect(actions.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
  const forbidden = await b.request.delete(`${chat}/${id}`, { headers: origin });
  expect(forbidden.status()).toBe(403);
  await actions.getByRole("button", { name: "React", exact: true }).click();
  await actions.getByRole("button", { name: "React 👍" }).click();
  await expect(message.getByRole("button", { name: /👍, E2E Bob/ })).toHaveAttribute("aria-pressed", "true");
  const reactionOnA = a.locator(`#chat-message-${id}`).getByRole("button", { name: /^👍,/ });
  await expect(reactionOnA).toBeVisible();
  await expect(reactionOnA).toContainText("1");
  await expect(reactionOnA).toHaveAccessibleName("👍, E2E Bob");
  await message.getByRole("button", { name: /👍, E2E Bob/ }).click();
  await expect(message.getByRole("button", { name: /^👍,/ })).toHaveCount(0);
  await expect(reactionOnA).toHaveCount(0);
  actions = await messageActions(a, id);
  await actions.getByRole("button", { name: "Edit", exact: true }).click();
  await a.getByRole("textbox", { name: "Edit message" }).fill("Alice edited message");
  await a.getByRole("button", { name: "Save", exact: true }).click();
  await expect(message.getByText("Alice edited message", { exact: true })).toBeVisible();
  await expect(message.getByText("edited", { exact: true })).toBeVisible();
  actions = await messageActions(b, id);
  await actions.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(b.getByText("Replying to E2E Alice")).toBeVisible();
  await sendMessage(b, "Bob replies");
  const reply = a.getByRole("log").locator('[id^="chat-message-"]').filter({ hasText: "Bob replies" });
  await expect(reply.getByRole("button", { name: /E2E Alice Alice edited message/ })).toBeVisible();
  actions = await messageActions(a, id);
  await actions.getByRole("button", { name: "Delete", exact: true }).click();
  await a.getByRole("dialog", { name: "Delete message?" }).getByRole("button", { name: "Delete message" }).click();
  await expect(message.getByText("This message was deleted", { exact: true })).toBeVisible();
});

test("5. publish and search without leaking private material or emails", async ({ login }) => {
  const a = await login("A");
  const b = await login("B");
  await publish(a, sets.A.id);
  const search = b.getByRole("combobox", { name: "Search your library and public material" });
  await search.fill("E2E Biology");
  const results = b.getByRole("listbox", { name: "Search results" });
  await expect(results.getByRole("option", { name: new RegExp(sets.A.title) })).toBeVisible();
  await expect(results.getByText(sets.private.title, { exact: true })).toHaveCount(0);
  await expect(results).not.toContainText(/@example\.test/);
  const response = await b.request.get("/api/discovery/search?q=E2E%20Biology&type=all");
  expect(response.ok()).toBe(true);
  const body = await response.json();
  expect(JSON.stringify(body)).toContain(sets.A.id);
  expect(JSON.stringify(body)).not.toContain(sets.private.id);
  expect(JSON.stringify(body)).not.toMatch(/@example\.test|"email"/);
  await search.fill(users.A.email);
  await expect(b.getByText("No matches found. Try a different search.")).toBeVisible();
  const emailSearch = await b.request.get(`/api/discovery/search?q=${encodeURIComponent(users.A.email)}&type=all`);
  expect((await emailSearch.json()).results).toEqual([]);
  expect((await b.request.get(material(sets.private.id))).status()).toBe(404);
});

test("6. like count, duplicate and self-like prevention, leaderboard order", async ({ login }) => {
  const a = await login("A");
  const b = await login("B");
  await publish(a, sets.A.id);
  await b.goto(publicPage(sets.A.id));
  await b.getByRole("button", { name: "Like this set, 0 likes" }).click();
  const liked = b.getByRole("button", { name: "Remove like, 1 likes" });
  await expect(liked).toHaveAttribute("aria-busy", "false");
  const duplicate = await b.request.patch(`${material(sets.A.id)}/like`, { headers: origin, data: { liked: true } });
  expect(await duplicate.json()).toMatchObject({ likeCount: 1, liked: true });
  await a.goto(publicPage(sets.A.id));
  await expect(a.getByRole("button", { name: "You cannot like your own set, 1 likes" })).toBeDisabled();
  expect((await a.request.patch(`${material(sets.A.id)}/like`, { headers: origin, data: { liked: true } })).status()).toBe(403);
  await publish(a, sets.private.id);
  expect((await b.request.patch(`${material(sets.private.id)}/like`, { headers: origin, data: { liked: true } })).ok()).toBe(true);
  expect((await a.request.patch(`${material(sets.B.id)}/like`, { headers: origin, data: { liked: true } })).ok()).toBe(true);
  await b.goto("/leaderboard");
  await b.getByRole("button", { name: "Top creators" }).click();
  const main = b.getByRole("main");
  const ranks = main.locator("ol > li");
  await expect(ranks).toHaveCount(2);
  await expect(ranks.nth(0)).toContainText(users.A.name);
  await expect(ranks.nth(1)).toContainText(users.B.name);
  await expect(ranks.nth(0).getByLabel("Rank 1")).toBeVisible();
  await expect(ranks.nth(1).getByLabel("Rank 2")).toBeVisible();
  const ranking = await (await b.request.get("/api/discovery/leaderboard?type=creators&period=all")).json();
  expect(ranking.results.map((row: { owner: { id: string }; periodLikes: number }) => [row.owner.id, row.periodLikes])).toEqual([[users.A.id, 2], [users.B.id, 1]]);
});

test("7. saving creates an independent private copy and blocks duplication", async ({ login }) => {
  const a = await login("A");
  const b = await login("B");
  await publish(a, sets.A.id);
  await b.goto(publicPage(sets.A.id));
  await b.getByRole("button", { name: "Save to my library" }).click();
  await expect(b.getByText("Already in your library")).toBeVisible();
  await b.getByRole("button", { name: "Open copy" }).click();
  await expect(b).toHaveURL(/\/sets\/set-[\w-]+$/);
  const copyId = new URL(b.url()).pathname.split("/").at(-1)!;
  expect(copyId).not.toBe(sets.A.id);
  const copy = await (await b.request.get(`/api/sets/${copyId}`)).json();
  const source = await (await a.request.get(`/api/sets/${sets.A.id}`)).json();
  expect(copy.set.publications?.flashcards?.is_public).not.toBe(true);
  expect(copy.cards.map((card: { term: string }) => card.term)).toEqual(source.cards.map((card: { term: string }) => card.term));
  expect(copy.cards[0].id).not.toBe(source.cards[0].id);
  expect((await a.request.get(`/api/sets/${copyId}`)).status()).toBe(404);
  expect((await a.request.get(material(copyId))).status()).toBe(404);
  const edit = await b.request.patch(`/api/sets/${copyId}`, { headers: origin, data: { title: "Edited copy", cards: [{ term: "Copy only", definition: "Private change" }] } });
  expect(edit.ok()).toBe(true);
  expect((await (await a.request.get(`/api/sets/${sets.A.id}`)).json()).set.title).toBe(sets.A.title);
  const duplicate = await b.request.post(`${material(sets.A.id)}/save`, { headers: origin, data: {} });
  expect(await duplicate.json()).toMatchObject({ savedSetId: copyId, saveCount: 1 });
  const library = await (await b.request.get("/api/library")).json();
  expect(library.sets.filter((set: { savedFrom?: { setId: string } }) => set.savedFrom?.setId === sets.A.id)).toHaveLength(1);
});

test("8. reports appear for administrators and are forbidden for regular users", async ({ login }) => {
  const a = await login("A");
  const b = await login("B");
  await publish(a, sets.A.id);
  await b.goto(publicPage(sets.A.id));
  await b.getByLabel("More options").click();
  await b.getByRole("button", { name: "Report", exact: true }).click();
  await b.getByRole("radio", { name: "Spam" }).check();
  await b.getByLabel("Additional information (optional)").fill("E2E report details");
  await b.getByRole("button", { name: "Submit report" }).click();
  await expect(b.getByText("Report submitted.")).toBeAttached();
  await a.goto("/admin");
  const reports = a.getByRole("region", { name: /Public content reports/ });
  await expect(reports.getByRole("heading", { name: sets.A.title })).toBeVisible();
  await expect(reports.getByText("E2E report details")).toBeVisible();
  await b.goto("/admin");
  await expect(b.getByRole("alert").getByText("Administrator access required.")).toBeVisible();
  expect((await b.request.get("/api/admin/public-content-reports")).status()).toBe(403);
  expect((await b.request.get("/api/admin/users")).status()).toBe(403);
});

test("9. 375px viewport dropdowns, horizontal overflow and scroll-aware navigation", async ({ login }) => {
  const a = await login("A", true);
  await a.goto("/mock-test");
  const select = a.getByLabel("Choose a study set");
  await select.selectOption(sets.A.id);
  await expect(select).toHaveValue(sets.A.id);
  await a.getByRole("button", { name: "Open Mock Test" }).click();
  const type = a.getByRole("combobox", { name: "Question type" });
  await type.selectOption("situational");
  await expect(type).toHaveValue("situational");
  await type.selectOption("mixed");
  await a.getByRole("combobox", { name: "Sound", exact: true }).selectOption("Coffee Shop");
  await expect(a.getByRole("combobox", { name: "Sound", exact: true })).toHaveValue("Coffee Shop");
  const noOverflow = () => a.evaluate(() => {
    const page = document.querySelector(".assistant-page")!;
    return page.scrollWidth <= page.clientWidth && document.documentElement.scrollWidth <= window.innerWidth;
  });
  expect(await noOverflow()).toBe(true);
  await a.goto("/settings");
  const dock = a.getByRole("navigation", { name: "Mobile navigation" });
  await expect(dock).toBeInViewport();
  const scroller = a.locator(".assistant-page");
  await expect.poll(() => scroller.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(200);
  await scroller.hover({ position: { x: 100, y: 200 } });
  await Promise.all([
    expect(dock).not.toBeInViewport({ timeout: 3_000 }),
    a.mouse.wheel(0, 450),
  ]);
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
  await expect(dock).toBeInViewport({ timeout: 3_000 });
  await a.mouse.wheel(0, -450);
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBe(0);
  await expect(dock).toBeInViewport();
  expect(await noOverflow()).toBe(true);
});

test("Android WebView without Facebook identifiers uses a compact navigation inset", async ({ login, browser }) => {
  const signedIn = await login("A");
  const context = await browser.newContext({
    baseURL: new URL(signedIn.url()).origin,
    storageState: await signedIn.context().storageState(),
    viewport: { width: 375, height: 667 },
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 Version/4.0 Chrome/120.0 Mobile Safari/537.36",
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    const dock = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(page.locator("html")).toHaveAttribute("data-android", "true");
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=auto/);
    await expect(dock).toHaveCSS("padding-bottom", "0px");
    await expect(dock).toHaveCSS("height", "73px");
    await expect(dock).toBeInViewport();
    await dock.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
  } finally {
    await context.close();
  }
});
