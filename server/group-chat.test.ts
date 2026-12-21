import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("group chat persists member messages and protects reports and moderation", async context => {
  const cwd = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), "notedeck-group-chat-"));
  context.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
  process.chdir(directory);
  const store = await import("./store").finally(() => process.chdir(cwd));
  const { createApiApp } = await import("../server");
  const app = createApiApp().listen(0, "127.0.0.1");
  await once(app, "listening");
  context.after(() => new Promise<void>(resolve => app.close(() => resolve())));
  const address = app.address();
  assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const api = (path: string, cookie = "", method = "GET", body?: unknown) => fetch(origin + "/api" + path, {
    method, headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  async function signup(name: string) {
    const res = await api("/auth/signup", "", "POST", { name, email: `${name}@example.test`, password: "chat-test-password", acceptTerms: true });
    assert.equal(res.status, 201);
    return res.headers.get("set-cookie")!.split(";")[0];
  }
  const owner = await signup("Owner");
  const member = await signup("Member");
  const outsider = await signup("Outsider");
  const admin = await signup("Admin");
  const db = await store.readDb();
  db.users.find(user => user.name === "Admin")!.role = "admin";
  await store.writeDb(db);
  const { groupId } = await (await api("/study-groups", owner, "POST", { name: "Chat group" })).json();
  const path = `/study-groups/${groupId}`;
  const { group } = await (await api(path, owner)).json();
  assert.equal((await api("/study-groups/join", member, "POST", { code: group.inviteCode })).status, 200);
  const chat = `${path}/messages`;
  const notificationsPath = "/study-groups/message-notifications";
  const notifications = (cookie: string, cursor?: Record<string, number>) => api(
    `${notificationsPath}${cursor ? `?cursor=${encodeURIComponent(JSON.stringify(cursor))}` : ""}`, cookie);
  assert.equal((await notifications("")).status, 401);
  assert.equal((await api(`${notificationsPath}?cursor=invalid`, owner)).status, 400);
  const baseline = await (await notifications(owner)).json();
  assert.deepEqual(baseline, { cursor: { [groupId]: 0 }, notifications: [] });
  const memberBaseline = await (await notifications(member)).json();
  const id = randomUUID();
  const message = { id, text: "  Hello <b>group</b>!  " };
  assert.equal((await api(chat, outsider)).status, 404);
  assert.equal((await api(chat, outsider, "POST", message)).status, 404);
  assert.equal((await api(chat, member, "POST", { id, text: " " })).status, 400);
  assert.equal((await api(chat, member, "POST", { id, text: "x".repeat(1001) })).status, 400);
  const otherId = randomUUID();
  const sent = await Promise.all([api(chat, member, "POST", message), api(chat, owner, "POST", { id: otherId, text: "Welcome!" })]);
  assert.deepEqual(sent.map(response => response.status), [200, 200]);
  assert.equal((await api(chat, member, "POST", message)).status, 200);
  assert.equal((await api(chat, owner, "POST", message)).status, 409);
  const firstPage = await api(chat, member);
  const etag = firstPage.headers.get("etag");
  assert(etag);
  const unchanged = await fetch(origin + "/api" + chat, { headers: { Cookie: member, "If-None-Match": etag } });
  assert.equal(unchanged.status, 304);
  assert.equal(await unchanged.text(), "");
  const denied = await fetch(origin + "/api" + chat, { headers: { Cookie: outsider, "If-None-Match": etag } });
  assert.equal(denied.status, 404);
  const { messages } = await firstPage.json();
  assert.equal(messages.length, 2);
  assert.equal(messages.find((row: { id: string }) => row.id === id).text, "Hello <b>group</b>!");
  assert(!JSON.stringify(messages).includes("@example.test"));
  const ownerNotifications = await (await notifications(owner, baseline.cursor)).json();
  assert.equal(ownerNotifications.notifications.length, 1);
  assert.deepEqual(ownerNotifications.notifications[0], {
    id, senderId: messages.find((row: { id: string }) => row.id === id).senderId,
    senderName: "Member", avatarId: "ink", text: "Hello <b>group</b>!", createdAt: messages.find((row: { id: string }) => row.id === id).createdAt,
    groupId, groupName: "Chat group",
  });
  const memberNotifications = await (await notifications(member, memberBaseline.cursor)).json();
  assert.deepEqual(memberNotifications.notifications.map((entry: { id: string }) => entry.id), [otherId]);
  assert.deepEqual((await (await notifications(owner, ownerNotifications.cursor)).json()).notifications, []);
  assert.deepEqual(await (await notifications(outsider, baseline.cursor)).json(), { cursor: {}, notifications: [] });
  assert.deepEqual((await (await notifications(owner)).json()).notifications, []);
  assert.equal((await api("/settings", member, "PATCH", { muteGroupNotifications: true })).status, 200);
  const muted = await (await notifications(member, memberBaseline.cursor)).json();
  assert.deepEqual(muted.notifications, []);
  assert.deepEqual(muted.cursor, memberNotifications.cursor);
  assert.equal((await (await api("/settings", member)).json()).settings.muteGroupNotifications, true);
  assert.equal((await api("/settings", member, "PATCH", { muteGroupNotifications: false })).status, 200);
  const beforeJoin = await (await notifications(outsider)).json();
  assert.equal((await api("/study-groups/join", outsider, "POST", { code: group.inviteCode })).status, 200);
  const afterJoin = randomUUID();
  assert.equal((await api(chat, owner, "POST", { id: afterJoin, text: "New member welcome" })).status, 200);
  assert.deepEqual((await (await notifications(outsider, beforeJoin.cursor)).json()).notifications.map((entry: { id: string }) => entry.id), [afterJoin]);
  assert.equal((await api(`${path}/membership`, outsider, "DELETE")).status, 204);
  assert.equal((await api(`${chat}/${afterJoin}`, owner, "DELETE")).status, 200);
  assert.equal((await api(`${chat}/${otherId}`, member, "DELETE")).status, 403);
  assert.equal((await api(`${chat}/${otherId}`, member, "PATCH", { text: "Unauthorized edit" })).status, 403);
  assert.equal((await api(`${chat}/${id}`, owner, "PATCH", { text: "Owner cannot edit another author" })).status, 403);
  assert.equal((await api(`${chat}/${id}`, member, "PATCH", { text: "Updated message" })).status, 200);
  const edited = (await (await api(chat, owner)).json()).messages.find((entry: { id: string }) => entry.id === id);
  assert.equal(edited.text, "Updated message");
  assert(edited.editedAt);
  assert.equal((await api(`${chat}/${id}/reaction`, outsider, "PUT", { emoji: "👍" })).status, 404);
  assert.equal((await api(`${chat}/${id}/reaction`, member, "PUT", { emoji: "invalid" })).status, 400);
  assert.equal((await api(`${chat}/${id}/reaction`, member, "PUT", { emoji: "👍" })).status, 200);
  assert.equal((await api(`${chat}/${id}/reaction`, owner, "PUT", { emoji: "👍" })).status, 200);
  const switched = await (await api(`${chat}/${id}/reaction`, member, "PUT", { emoji: "❤️" })).json();
  assert.deepEqual(switched.messages.find((entry: { id: string }) => entry.id === id).reactions, [
    { emoji: "👍", names: ["Owner"], own: false }, { emoji: "❤️", names: ["Member"], own: true },
  ]);
  const removedReaction = await (await api(`${chat}/${id}/reaction`, member, "PUT", { emoji: null })).json();
  assert.deepEqual(removedReaction.messages.find((entry: { id: string }) => entry.id === id).reactions, [
    { emoji: "👍", names: ["Owner"], own: false },
  ]);
  assert.equal((await api(`${chat}/${id}/pin`, member, "PUT", { pinned: true })).status, 403);
  assert.equal((await api(`${chat}/${id}/pin`, owner, "PUT", { pinned: true })).status, 200);
  assert.equal((await api(`${chat}/${afterJoin}`, owner, "PATCH", { text: "Cannot edit deleted" })).status, 409);
  assert.equal((await api(`${chat}/typing`, member, "POST", { typing: true })).status, 204);
  assert.deepEqual((await (await api(chat, owner)).json()).typing, ["Member"]);
  assert.equal((await api(`${chat}/typing`, member, "POST", { typing: false })).status, 204);
  assert.deepEqual((await (await api(chat, owner)).json()).typing, []);
  assert.equal((await api(`${chat}/${id}/report`, member, "POST")).status, 400);
  const reported = await api(`${chat}/${id}/report`, owner, "POST");
  assert.equal(reported.status, 200);
  assert.equal((await api(`${chat}/${id}/report`, owner, "POST")).status, 200);
  const memberView = await (await api(chat, member)).json();
  assert.equal(memberView.messages.find((row: { id: string }) => row.id === id).reported, false);
  assert.equal((await api("/admin/group-chat-reports", owner)).status, 403);
  const reports = await (await api("/admin/group-chat-reports", admin)).json();
  assert.equal(reports.reports.length, 1);
  assert.equal(reports.reports[0].reportCount, 1);
  const exported = await (await api("/account/export", member)).json();
  assert.deepEqual(exported.groupMessages.map((entry: { id: string }) => entry.id), [id]);
  assert.equal((await api(`${path}/membership`, member, "DELETE")).status, 204);
  assert.deepEqual(await (await notifications(member, memberBaseline.cursor)).json(), { cursor: {}, notifications: [] });
  assert.equal((await api(chat, member)).status, 404);
  assert.equal((await api(`/admin/group-chat-reports/${groupId}/${id}`, admin, "POST", { action: "delete" })).status, 200);
  const moderated = await (await api(chat, owner)).json();
  assert.equal(moderated.messages.length, 3);
  const tombstone = moderated.messages.find((entry: { id: string }) => entry.id === id);
  assert.equal(tombstone.text, "This message was deleted");
  assert.equal(tombstone.reactions, undefined);
  assert.equal(moderated.pinned.length, 0);
  assert.equal((await api(`${chat}/${otherId}`, owner, "DELETE")).status, 200);
  const deleted = await (await api(chat, owner)).json();
  assert(deleted.messages.every((entry: { deletedAt?: string }) => entry.deletedAt));
  const { sendGroupMessage } = await import("./group-chat");
  const snapshot = await store.readDb();
  const savedGroup = snapshot.studyGroups!.find(entry => entry.id === groupId)!;
  for (let index = 0; index < 275; index++) sendGroupMessage(savedGroup, savedGroup.ownerId, { id: randomUUID(), text: `History ${index}` });
  await store.writeDb(snapshot);
  const latest = await (await api(chat, owner)).json();
  assert.equal(latest.messages.length, 50);
  assert.equal(latest.messages.at(-1).text, "History 274");
  const older = await (await api(`${chat}?before=${latest.olderCursor}`, owner)).json();
  assert.equal(older.messages.length, 50);
  assert.equal(older.messages.at(-1).text, "History 224");
  assert.equal((await api(`${chat}?before=${latest.olderCursor}`, outsider)).status, 404);
  assert.equal((await api(`${chat}?before=${randomUUID()}`, owner)).status, 409);
});

test("notification cursors survive deletion, old history, and multiple batches", async () => {
  const { groupMessageNotifications, sendGroupMessage, changeGroupMessage } = await import("./group-chat");
  const group: import("./store").StudyGroupRecord = { id: "group", name: "Group", ownerId: "owner", memberIds: ["owner", "member"],
    inviteCode: "A".repeat(16), createdAt: new Date().toISOString(), messages: [{ id: "legacy", senderId: "member", text: "Old message", createdAt: new Date().toISOString() }] };
  const db: import("./store").DatabaseState = { users: ["owner", "member"].map(id => ({ id, name: id, email: `${id}@example.test`, createdAt: group.createdAt })),
    studyGroups: [group], studySets: [], cards: [], studyGuides: [], quizAttempts: [], generationJobs: [] };
  const initial = groupMessageNotifications(db, "owner");
  assert.deepEqual(initial.notifications, []);
  const ids = Array.from({ length: 75 }, () => randomUUID());
  for (const id of ids) sendGroupMessage(group, "member", { id, text: "New message" });
  const first = groupMessageNotifications(db, "owner", initial.cursor);
  assert.deepEqual(first.notifications.map(message => message.id), ids.slice(0, 50));
  changeGroupMessage(group, "owner", ids[49], "delete");
  changeGroupMessage(group, "owner", ids[74], "delete");
  const second = groupMessageNotifications(db, "owner", first.cursor);
  assert.deepEqual(second.notifications.map(message => message.id), ids.slice(50, 74));
  const third = groupMessageNotifications(db, "owner", second.cursor);
  assert.deepEqual(third.notifications, []);
  assert.equal(third.cursor.group, 75);
  const anotherId = randomUUID();
  sendGroupMessage(group, "member", { id: anotherId, text: "After deletion" });
  assert.deepEqual(groupMessageNotifications(db, "owner", third.cursor).notifications.map(message => message.id), [anotherId]);
});

test("unlimited history preserves every message and returns older pages without gaps", async () => {
  const { sendGroupMessage, changeGroupMessage, groupMessages } = await import("./group-chat");
  const { removeUserFromStudyGroups } = await import("./study-groups");
  const group: import("./store").StudyGroupRecord = { id: "group", name: "Group", ownerId: "owner", memberIds: ["owner", "member"], inviteCode: "A".repeat(16), createdAt: new Date().toISOString() };
  const reported = randomUUID();
  sendGroupMessage(group, "member", { id: reported, text: "Reported message" });
  changeGroupMessage(group, "owner", reported, "report");
  for (let index = 0; index < 300; index++) sendGroupMessage(group, "owner", { id: randomUUID(), text: `Message ${index}` });
  assert.equal(group.messages!.length, 301);
  assert.equal(group.messages![0].id, reported);
  assert.equal(group.messages![1].text, "Message 0");
  const db: import("./store").DatabaseState = { users: [], studyGroups: [group], studySets: [], cards: [], studyGuides: [], quizAttempts: [], generationJobs: [] };
  const pages: string[][] = [];
  let page = groupMessages(db, group, "owner");
  while (true) {
    assert(page.messages.length <= 50);
    pages.unshift(page.messages.map(message => message.id));
    if (!page.olderCursor) break;
    page = groupMessages(db, group, "owner", page.olderCursor);
  }
  assert.deepEqual(pages.flat(), group.messages!.map(message => message.id));
  removeUserFromStudyGroups(db, "member");
  assert(!group.messages!.some(message => message.senderId === "member"));
});

test("pin limit, replies, soft delete and member reaction uniqueness", async () => {
  const { sendGroupMessage, changeGroupMessage, groupMessages } = await import("./group-chat");
  const now = new Date().toISOString();
  const group: import("./store").StudyGroupRecord = {
    id: "group", name: "Group", ownerId: "owner", memberIds: ["owner", "member"],
    inviteCode: "A".repeat(16), createdAt: now,
  };
  const db: import("./store").DatabaseState = {
    users: [{ id: "owner", name: "Owner (Owner)", email: "owner@example.test", createdAt: now },
      { id: "member", name: "Member", email: "member@example.test", createdAt: now }],
    studyGroups: [group], studySets: [], cards: [], studyGuides: [], quizAttempts: [], generationJobs: [],
  };
  const ids = Array.from({ length: 4 }, () => randomUUID());
  for (const id of ids) sendGroupMessage(group, "owner", { id, text: "Message" });
  for (const id of ids.slice(0, 3)) changeGroupMessage(group, "owner", id, { action: "pin", pinned: true });
  assert.throws(() => changeGroupMessage(group, "owner", ids[3], { action: "pin", pinned: true }), /3 maximum/);
  assert.throws(() => changeGroupMessage(group, "member", ids[3], { action: "pin", pinned: true }), /Only the group owner/);
  const replyId = randomUUID();
  sendGroupMessage(group, "member", { id: replyId, text: "Reply", replyToId: ids[0] });
  changeGroupMessage(group, "member", ids[0], { action: "react", emoji: "👍" });
  changeGroupMessage(group, "member", ids[0], { action: "react", emoji: "❤️" });
  assert.deepEqual(group.messages![0].reactions, [{ userId: "member", emoji: "❤️" }]);
  assert.deepEqual(groupMessages(db, group, "owner").messages[0].reactions, [{ emoji: "❤️", names: ["Member"], own: false }]);
  group.memberIds = ["owner"];
  assert.deepEqual(groupMessages(db, group, "owner").messages[0].reactions, [{ emoji: "❤️", names: ["Former member"], own: false }]);
  group.memberIds = ["owner", "member"];
  assert.equal(groupMessages(db, group, "member").messages.at(-1)?.reply?.senderName, "Owner");
  assert.equal(groupMessages(db, group, "member").messages.at(-1)?.reply?.text, "Message");
  assert.throws(() => changeGroupMessage(group, "member", ids[0], "delete"), /Only the sender or group owner/);
  changeGroupMessage(group, "owner", ids[0], "delete");
  assert.equal(group.messages![0].deletedBy, "owner");
  assert(group.messages![0].deletedAt);
  assert.deepEqual(group.messages![0].reactions, []);
  assert.throws(() => changeGroupMessage(group, "owner", ids[0], { action: "edit", text: "Edited" }), /deleted/);
  changeGroupMessage(group, "owner", ids[3], { action: "pin", pinned: true });
  const page = groupMessages(db, group, "member");
  assert.equal(page.pinned.length, 3);
  assert.equal(page.messages[0].text, "This message was deleted");
  assert.equal(page.messages.at(-1)?.reply?.text, "This message was deleted");
  assert.equal(groupMessages(db, group, "member", undefined, ids[2]).messages.length, 3);
  assert.throws(() => sendGroupMessage(group, "member", { id: randomUUID(), text: "Reply", replyToId: randomUUID() }), /unavailable/);
  assert.equal(changeGroupMessage(group, "member", replyId, "delete"), true);
  assert.equal(groupMessages(db, group, "owner").messages.at(-1)?.text, "This message was deleted");
});
