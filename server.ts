import { materialKinds } from "./src/types/discovery";
import { resolveEquipped } from "./src/lib/cosmeticCatalog";
import "dotenv/config";
import crypto from "node:crypto";
import express, { type Request, type Response, type NextFunction } from "express";
import cookieParser from "cookie-parser";
import multer from "multer";
import { avatarBucketConfigured, avatarFileSchema, avatarImageUrl, avatarObjectName, cleanupAvatar, downloadAvatar, MAX_AVATAR_BYTES, uploadAvatar } from "./server/avatar-storage";
import path from "node:path";
import fs from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setImmediate as yieldToEventLoop } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { activeMockTestType, AssessmentError, describeAssessment, exportAssessments, loadAssessment, lockMockAnswer, startAssessment, submitAssessment } from "./server/assessments";
import { canPlayMatch } from "./src/lib/matchRound";
import { prepareSprintSet } from "./src/lib/sprint/eligibility";
import { startRound, finishRound } from "./server/match-rounds";
import { startSprintRound, finishSprintRound } from "./server/sprint-rounds";
import { DAILY_STUDY_POINT_LIMIT } from "./src/lib/studyPointPolicy";
import { readWallet } from "./server/wallet";
import { closeGroupMock, groupMockMaterial, groupMockView, parseGroupMockAction, updateGroupMock } from "./server/group-mock";
import { changeGroupMessage, changeGroupTyping, groupChatQuery, groupEditInput, groupMessageId, groupMessageInput, groupMessageNotifications, groupMessageReports, groupMessages, groupNotificationCursor, groupPinInput, groupReactionInput, groupTypingInput, sendGroupMessage, softDeleteGroupMessage, type ChatMessageChange } from "./server/group-chat";
import { assessmentSource, hasCurrentQuizBank, identificationTermCount, PRACTICE_QUIZ_VERSION, QUIZ_DIFFICULTY_VERSION, type MockTest } from "./server/generated-test";
import { MIN_IDENTIFICATION_TERMS, MOCK_TEST_TYPES, practiceCards } from "./src/lib/quizFormat";
import { addGeneratedCard, QuizBatchError, StudyGenerationError } from "./server/study-generation";
import {
  cardInputSchema,
  accountSettingsPatchSchema,
  accountDeletionSchema,
  folderItemInputSchema,
  folderNameSchema,
  generationPreferencesSchema,
  loginSchema,
  markNotificationsReadSchema,
  pastedTextSchema,
  profileUpdateSchema,
  resolveAccountSettings,
  saveGeneratedResultSchema,
  setPasswordSchema,
  settingsProfileUpdateSchema,
  signupSchema,
  studyGroupInviteSchema,
  studyGroupNameSchema,
  studySetInputSchema,
  updateGuideSchema,
  defaultAccountSettings,
  type GenerationPreferences,
} from "./src/lib/schemas";
import { cleanPlainText, validateUploadFiles } from "./src/lib/studyLogic";
import {
  initializeStorage,
  discoveryCandidates,
  leaderboardCandidates,
  likesStorageReady,
  publicContentStorageReady,
  avatarStorageReady,
  SESSION_DURATION_MS,
  StoreConflict,
  type DatabaseState,
  type GenerationJobRecord,
  createSessionToken,
  hashPassword,
  readDb,
  readScopedDb,
  databaseRevision,
  readVideoResults,
  saveVideoResults,
  deleteVideoResults,
  exportVideoResults,
  verifyPassword,
  verifySessionToken,
  writeDb,
  type StudySetRecord,
  type StudyGroupRecord,
  type UserRecord,
} from "./server/store";
import { extractFromUploadedFiles, UploadContentError, type ExtractedSourcePayload } from "./server/extract";
import { clearGenerationCache, generationCacheKey, readGenerationCache, saveGenerationCache } from "./server/generation-cache";
import { answerAssistantQuestion, captureStudySource, generateSavedQuiz, generateStudyMaterials, isGeminiRateLimited, isGeminiUnavailable } from "./server/ai";
import { buildAssistantContext } from "./server/assistant-context";
import { getNotificationInbox, markNotificationsRead } from "./server/notifications";
import { assistantRequestSchema } from "./src/chatbot/assistant";
import { registerGoogleAuth } from "./server/google-auth";
import { rateLimit } from "./server/rate-limit";
import { DELETION_COOKIE, GOOGLE_PROOF_MS, PASSWORD_PROOF_COOKIE, SESSION_COOKIE, accountProofTimeLeft, issueAccountProof, logSettingsEvent, requireSameOrigin, route, setSecurityHeaders } from "./server/security";
import { openStudyData } from "./server/study-data";
import { MAX_GROUPS_PER_MEMBER, MAX_STUDY_GROUP_MEMBERS, newStudyGroupInviteCode, removeUserFromStudyGroups, studyGroupDetail, studyGroupsForUser, summarizeStudyGroup } from "./server/study-groups";
import { TERMS_VERSION } from "./src/lib/legal";
import { equipCosmetic, purchaseCosmetic, studyProfile, WalletError } from "./server/wallet";
import { findLearningVideos, youtubeAvailable } from "./server/youtube";
import { z } from "zod";
import { changeLike, discoveryQuery, getLeaderboard, kindSchema, leaderboardCutoff, leaderboardQuery, likeIndex, likeInput, materialCount, ownerLikeStates, publicationInput, publicMaterialDetail, publicProfilePage, searchDiscovery, saveInput, savePublicMaterial, targetSchema, targetIdSchema, reportInput, reportPublicContent, reviewInput, openContentReports, reviewContentReport } from "./server/discovery";

const COOKIE_NAME = SESSION_COOKIE;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const settingsErrorCodes: Record<number, string> = {
  400: "invalid_request", 401: "unauthenticated", 403: "forbidden", 404: "not_found",
  409: "conflict", 413: "request_too_large", 429: "rate_limited", 500: "internal_error", 503: "unavailable",
};

function usesSettingsErrors(req: Request): boolean {
  const path = req.originalUrl.split("?", 1)[0].replace(/\/$/, "").toLowerCase();
  return (path === "/api/profile" && req.method === "PATCH") ||
    (path === "/api/settings" && (req.method === "GET" || req.method === "PATCH")) ||
    (path === "/api/account/password" && req.method === "POST") ||
    (path === "/api/account/confirmation" && req.method === "GET") ||
    (path === "/api/account/delete-confirmation" && req.method === "POST") ||
    (path === "/api/account/export" && req.method === "GET") ||
    (path === "/api/account" && req.method === "DELETE") ||
    (path === "/api/auth/google" && req.method === "POST" &&
      (req.body?.intent === "set-password" || req.body?.intent === "delete" || req.get("X-NoteDeck-Settings") === "1"));
}

async function* accountExportJson(account: Record<string, unknown>, sections: Record<string, Iterable<unknown>>) {
  yield JSON.stringify(account).slice(0, -1);
  for (const [key, rows] of Object.entries(sections)) {
    yield `,${JSON.stringify(key)}:[`;
    let count = 0;
    for (const row of rows) {
      yield (count ? "," : "") + JSON.stringify(row);
      if (++count % 128 === 0) await yieldToEventLoop();
    }
    yield "]";
  }
  yield "}";
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 2,
    fields: 0,
    parts: 3,
  },
});

interface AuthedRequest extends Request {
  userId?: string;
  db?: DatabaseState;
  generationPreferences?: GenerationPreferences;
}

function setSessionCookie(res: Response, user: UserRecord, secure = process.env.NODE_ENV === "production"): void {
  const token = createSessionToken(user);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DURATION_MS,
  });
}

const requireAuth = route(async (req: AuthedRequest, res, next) => {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  if (!token) {
    res.status(401).json({ error: "Please log in to continue." });
    return;
  }
  const originalPath = req.originalUrl.split("?")[0];
  const chatGroup = originalPath.match(/^\/api\/study-groups\/([^/]+)\/messages\/?$/);
  const generationJob = originalPath.match(/^\/api\/generate\/([^/]+)\/?$/);
  let db: DatabaseState;
  if (req.method !== "GET") db = await readDb();
  else if (originalPath === "/api/notifications") db = await readScopedDb(token, "notifications");
  else if (originalPath === "/api/home" || originalPath === "/api/library") db = await readScopedDb(token, originalPath === "/api/home" ? "home" : "library");
  else if (chatGroup || originalPath === "/api/study-groups/message-notifications") db = await readScopedDb(token, "group", chatGroup ? decodeURIComponent(chatGroup[1]) : undefined);
  else if (generationJob) db = await readScopedDb(token, "generation", decodeURIComponent(generationJob[1]));
  else db = await readDb();
  const userId = verifySessionToken(token, db);
  if (!userId) {
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.status(401).json({ error: "Session expired. Please log in again." });
    return;
  }
  req.userId = userId;
  req.db = db;
  next();
});

function publicUser(user: UserRecord) {
  const equipped = resolveEquipped(user.equippedCosmetics);
  return {
    id: user.id, name: user.name, email: user.email, role: user.role ?? "user",
    hasPassword: Boolean(user.passwordHash), hasGoogle: Boolean(user.googleSubject),
    avatarId: equipped.avatar, frameId: equipped.frame, avatarUrl: avatarImageUrl(user.avatarUrl),
  };
}
function publicStudySet(record: StudySetRecord) {
  const { studySource, chatTurns, pendingAssessment, pendingMockAttempt, pendingMatchAttempt, generatedTest, mockTest, mockTestVariants,
    quizPreferences, practiceQuizVersion, mockQuizVersion, ...set } = record;
  return { ...set, hasGeneratedTest: Boolean(generatedTest?.length), hasMockTest: Boolean(mockTest?.length),
    practiceQuizReady: hasCurrentQuizBank(record, "test"), mockQuizReady: hasCurrentQuizBank(record, "mock"),
    readyMockTypes: MOCK_TEST_TYPES.filter(type => hasCurrentQuizBank(record, "mock", type)),
    pendingMockType: activeMockTestType(pendingMockAttempt) };
}

function invalidatePracticeQuiz(set: StudySetRecord) {
  if (set.practiceQuizVersion === PRACTICE_QUIZ_VERSION) delete set.generatedTest;
  delete set.practiceQuizVersion;
}

function isLastActiveAdmin(user: UserRecord, users: UserRecord[]): boolean {
  return user.role === "admin" && !user.suspended &&
    !users.some((other) => other.id !== user.id && other.role === "admin" && !other.suspended);
}

async function updateGenerationJob(userId: string, jobId: string, update: Partial<GenerationJobRecord>) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const db = await readDb();
    if (!db.users.some((user) => user.id === userId && !user.suspended)) return false;
    const job = db.generationJobs.find((entry) => entry.id === jobId && entry.userId === userId);
    if (!job || job.status !== "processing") return false;
    Object.assign(job, update, { updatedAt: new Date().toISOString() });
    try {
      await writeDb(db);
      return true;
    } catch (error) {
      if (!(error instanceof StoreConflict) || attempt === 2) throw error;
    }
  }
  return false;
}

export function createApiApp() {
  const app = express();
  app.disable("x-powered-by");
  app.use(setSecurityHeaders);
  app.use((req, res, next) => {
    const sendJson = res.json.bind(res);
    res.json = (body: unknown) => {
      // Keep the existing error contract for non-Settings routes.
      const error = (body as { error?: unknown } | null)?.error;
      if (res.statusCode >= 400 && typeof error === "string" && usesSettingsErrors(req)) {
        return sendJson({ error: { code: settingsErrorCodes[res.statusCode] ?? "request_failed", message: error } });
      }
      return sendJson(body);
    };
    next();
  });
  app.use("/api", requireSameOrigin);
  app.use(cookieParser(process.env.SESSION_SECRET));
  app.use(express.json({ limit: "2mb" }));

  app.get("/.well-known/assetlinks.json", (_req, res) => {
    const assetsDirectory = process.env.NODE_ENV === "production" ? "dist" : "public";
    res.sendFile("assetlinks.json", { root: path.resolve(assetsDirectory, ".well-known") });
  });

  const assistantRequests = new Set<string>();
  app.post("/api/assistant", requireAuth,
    rateLimit("assistant", 8, "Too many assistant messages. Try again in a minute.", (req: AuthedRequest) => req.userId!),
    route(async (req: AuthedRequest, res) => {
      res.set("Cache-Control", "private, no-store");
      const parsed = assistantRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Send a message of 1,000 characters or fewer." });
        return;
      }
      const { question, material, history } = parsed.data;
      const userId = req.userId!;
      const context = material ? buildAssistantContext(req.db!, userId, material) : null;
      if (material && context === null) {
        res.status(404).json({ error: "This study material is unavailable. Open a set or guide from your Library." });
        return;
      }
      if (assistantRequests.has(userId)) {
        res.status(429).json({ error: "The assistant is already answering a message. Try again shortly." });
        return;
      }
      assistantRequests.add(userId);
      const controller = new AbortController();
      const abort = () => controller.abort();
      res.once("close", abort);
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]);
        const answer = await answerAssistantQuestion(question, context, history, signal);
        if (!controller.signal.aborted) res.json({ answer });
      } catch {
        if (!controller.signal.aborted) {
          res.status(503).json({ error: "The assistant couldn’t respond right now. Try again in a moment." });
        }
      } finally {
        res.off("close", abort);
        assistantRequests.delete(userId);
      }
    }));

  // --- Auth Routes ---
  app.post("/api/auth/signup", rateLimit("signup", 10, "Too many signup attempts. Wait a minute and try again."), route(async (req: AuthedRequest, res) => {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid signup details" });
      return;
    }

    const db = req.db ?? await readDb();
    const emailLower = parsed.data.email.toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === emailLower)) {
      res.status(409).json({ error: "An account with this email already exists." });
      return;
    }

    const newUser = {
      id: `user-${crypto.randomUUID()}`,
      name: cleanPlainText(parsed.data.name),
      email: emailLower,
      passwordHash: hashPassword(parsed.data.password),
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: TERMS_VERSION,
      createdAt: new Date().toISOString(),
    };

    db.users.push(newUser);
    await writeDb(db);
    setSessionCookie(res, newUser);
    res.status(201).json({
      user: publicUser(newUser),
    });
  }));

  app.post("/api/auth/login", rateLimit("login", 15, "Too many login attempts. Wait a minute and try again."), route(async (req: AuthedRequest, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid login details" });
      return;
    }

    const db = req.db ?? await readDb();
    const user = db.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!user?.passwordHash || user.suspended || user.id === "user-demo-student" ||
        !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: "Incorrect email or password." });
      return;
    }

    setSessionCookie(res, user);
    res.json({
      user: publicUser(user),
    });
  }));

  registerGoogleAuth(app, setSessionCookie);

  app.post("/api/auth/logout", (_req, res) => {
    res.clearCookie(COOKIE_NAME, { path: "/" });
    res.json({ ok: true });
  });

  app.get("/api/auth/me", route(async (req: AuthedRequest, res) => {
    const token = req.cookies?.[COOKIE_NAME] as string | undefined;
    const db = await readDb();
    const userId = verifySessionToken(token, db);
    if (!userId) {
      res.json({ user: null });
      return;
    }
    const user = db.users.find((u) => u.id === userId);
    if (!user) {
      res.clearCookie(COOKIE_NAME, { path: "/" });
      res.json({ user: null });
      return;
    }
    res.json({ user: publicUser(user) });
  }));

  app.patch("/api/profile", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = settingsProfileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid name" });
      return;
    }
    const db = req.db ?? await readDb();
    const user = db.users.find((u) => u.id === req.userId);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    user.name = parsed.data.name;
    await writeDb(db);
    logSettingsEvent("profile_updated", user.id);
    res.json({ user: publicUser(user) });
  }));

  const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0, parts: 2 } }).single("photo");
  const avatarLimit = rateLimit("profile-avatar", 8, "Too many photo changes. Try again in a minute.", (req: AuthedRequest) => req.userId!);

  async function changeAvatar(req: AuthedRequest, res: Response, url?: string) {
    let committed = false;
    try {
      for (let attempt = 0; ; attempt++) {
        const db = await readDb();
        if (verifySessionToken(req.cookies?.[COOKIE_NAME], db) !== req.userId) {
          res.status(401).json({ error: "Session expired. Please log in again." });
          return;
        }
        const user = db.users.find(record => record.id === req.userId)!;
        const previous = user.avatarUrl;
        user.avatarUrl = url;
        try {
          await writeDb(db);
        } catch (error) {
          if (!(error instanceof StoreConflict) || attempt === 2) throw error;
          continue;
        }
        committed = true;
        await cleanupAvatar(previous);
        res.set("Cache-Control", "no-store").json({ user: publicUser(user) });
        return;
      }
    } finally {
      if (!committed && url) {
        // A lost database response can occur after commit; verify before deleting the new object.
        const latest = await readDb().catch(() => undefined);
        if (latest && !latest.users.some(user => user.avatarUrl === url)) await cleanupAvatar(url);
      }
    }
  }

  app.post("/api/profile/avatar", requireAuth, avatarLimit, (req, res, next) => {
    avatarUpload(req, res, error => {
      if (!error) return next();
      res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ error: "Upload one JPG, PNG, or WebP image up to 5 MB." });
    });
  }, route(async (req: AuthedRequest, res) => {
    const file = avatarFileSchema.safeParse(req.file);
    if (!file.success) return res.status(400).json({ error: "Choose a valid JPG, PNG, or WebP image up to 5 MB." });
    if (!avatarStorageReady() || !avatarBucketConfigured()) return res.status(503).json({ error: "Profile photo storage is unavailable." });
    const url = await uploadAvatar(file.data);
    await changeAvatar(req, res, url);
  }));

  app.delete("/api/profile/avatar", requireAuth, avatarLimit, route(async (req: AuthedRequest, res) => {
    await changeAvatar(req, res);
  }));

  app.get("/api/profile/avatar/:name", requireAuth, route(async (req: AuthedRequest, res) => {
    const db = req.db!;
    const owner = db.users.find(user => avatarObjectName(user.avatarUrl) === req.params.name);
    if (!owner || (owner.id !== req.userId && !(db.studyGroups ?? []).some(group =>
      group.memberIds.includes(req.userId!) && group.memberIds.includes(owner.id)))) {
      return res.status(404).end();
    }
    const response = await downloadAvatar(req.params.name);
    if (!response.ok) return res.status(404).end();
    const type = req.params.name.endsWith(".jpg") ? "image/jpeg" : req.params.name.endsWith(".png") ? "image/png" : "image/webp";
    res.set("Content-Type", type).set("Cache-Control", "private, no-store").send(Buffer.from(await response.arrayBuffer()));
  }));

  app.get("/api/profile", requireAuth, route(async (req: AuthedRequest, res) => {
    const db = await settleMemberGroupMocks(req);
    const user = db.users.find(record => record.id === req.userId)!;
    res.set("Cache-Control", "private, no-store");
    res.json(studyProfile(db, user));
  }));

  function writeCosmetic(change: typeof purchaseCosmetic) {
    return route(async (req: AuthedRequest, res) => {
      let db = req.db!;
      for (let pass = 0; ; pass++) {
        const user = db.users.find(record => record.id === req.userId)!;
        const changed = change(db, user, req.body);
        try {
          if (changed) await writeDb(db);
        } catch (error) {
          if (!(error instanceof StoreConflict) || pass >= 2) throw error;
          db = await readDb();
          if (verifySessionToken(req.cookies?.[COOKIE_NAME], db) !== req.userId) {
            throw new WalletError(401, "Please log in again.");
          }
          continue;
        }
        res.set("Cache-Control", "private, no-store");
        res.json(studyProfile(db, user));
        return;
      }
    });
  }
  app.post("/api/profile/cosmetics/purchase", requireAuth, writeCosmetic(purchaseCosmetic));
  app.patch("/api/profile/cosmetics/equip", requireAuth, writeCosmetic(equipCosmetic));

  app.get("/api/settings", requireAuth, (req: AuthedRequest, res) => {
    const user = req.db!.users.find((record) => record.id === req.userId)!;
    res.set("Cache-Control", "private, no-store").json({ settings: resolveAccountSettings(user.settings) });
  });

  app.patch("/api/settings", requireAuth, rateLimit("update-settings", 30, "Too many settings updates. Try again shortly.", (req: AuthedRequest) => req.userId!),
    route(async (req: AuthedRequest, res) => {
      res.set("Cache-Control", "private, no-store");
      const parsed = accountSettingsPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Send at least one supported setting with a valid value." });
        return;
      }
      let db = req.db!;
      for (let attempt = 0; ; attempt++) {
        const user = db.users.find((record) => record.id === req.userId)!;
        const settings = { ...resolveAccountSettings(user.settings), ...parsed.data };
        user.settings = { ...user.settings, ...parsed.data };
        try {
          await writeDb(db);
        } catch (error) {
          if (!(error instanceof StoreConflict) || attempt >= 2) throw error;
          db = await readDb();
          if (verifySessionToken(req.cookies?.[COOKIE_NAME], db) !== req.userId) {
            res.status(401).json({ error: "Session expired. Please log in again." });
            return;
          }
          continue;
        }
        logSettingsEvent("settings_updated", user.id);
        res.json({ settings });
        return;
      }
    }));

  app.get("/api/account/confirmation", requireAuth, (req: AuthedRequest, res) => {
    const user = req.db!.users.find((record) => record.id === req.userId)!;
    res.set("Cache-Control", "no-store").json({
      passwordSetupMs: user.googleSubject && !user.passwordHash ? accountProofTimeLeft(req, user.id, PASSWORD_PROOF_COOKIE) : 0,
      deleteMs: accountProofTimeLeft(req, user.id, DELETION_COOKIE),
    });
  });

  const limitDeletePassword = rateLimit("verify-delete-password", 5, "Too many password attempts. Wait a minute and try again.", (req: AuthedRequest) => req.userId!);
  app.post("/api/account/delete-confirmation", requireAuth, limitDeletePassword, route((req: AuthedRequest, res) => {
    res.set("Cache-Control", "no-store");
    const user = req.db!.users.find((record) => record.id === req.userId)!;
    const password: unknown = req.body?.password;
    if (typeof password !== "string" || !password || password.length > 72) {
      res.status(400).json({ error: "Enter your current NoteDeck password." });
      return;
    }
    if (!user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      logSettingsEvent("delete_confirmation_failed", user.id);
      res.status(403).json({ error: "The password is incorrect." });
      return;
    }
    issueAccountProof(res, DELETION_COOKIE, user.id, req.cookies[SESSION_COOKIE], process.env.NODE_ENV === "production");
    res.json({ deleteMs: GOOGLE_PROOF_MS });
  }));

  app.post("/api/account/password", requireAuth, rateLimit("set-password", 10, "Too many attempts. Try again shortly.", (req: AuthedRequest) => req.userId!), route(async (req: AuthedRequest, res) => {
    res.set("Cache-Control", "no-store");
    const db = req.db!;
    const user = db.users.find((record) => record.id === req.userId)!;
    if (user.passwordHash) {
      res.status(409).json({ error: "A NoteDeck password is already set." });
      return;
    }
    if (!user.googleSubject || !accountProofTimeLeft(req, user.id, PASSWORD_PROOF_COOKIE)) {
      logSettingsEvent("password_confirmation_failed", user.id);
      res.status(403).json({ error: "Confirm your linked Google account before setting a password." });
      return;
    }
    const parsed = setPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Check your new password." });
      return;
    }
    user.passwordHash = hashPassword(parsed.data.password);
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    await writeDb(db);
    logSettingsEvent("password_set", user.id);
    res.clearCookie(PASSWORD_PROOF_COOKIE, { path: "/api/account" });
    setSessionCookie(res, user);
    res.json({ user: publicUser(user) });
  }));

  app.get("/api/account/export", requireAuth, rateLimit("export-account", 10, "Too many exports. Wait a minute and try again.", (req: AuthedRequest) => req.userId!), route(async (req: AuthedRequest, res) => {
    const db = req.db ?? await readDb();
    const user = db.users.find((record) => record.id === req.userId);
    if (!user) {
      res.status(404).json({ error: "Account not found." });
      return;
    }

    const studySets = db.studySets.filter((record) => record.userId === user.id);
    const quizAttempts = db.quizAttempts.filter(record => record.userId === user.id);
    const transactions = (db.pointTransactions ?? []).filter(entry => entry.userId === user.id);
    const rewardByAttempt = new Map<string, (typeof transactions)[number]>();
    for (const entry of transactions) {
      if (entry.kind !== "purchase" && !rewardByAttempt.has(entry.sourceId)) rewardByAttempt.set(entry.sourceId, entry);
    }
    function* assessments() {
      for (const set of studySets) yield* exportAssessments([set], [], []);
      for (const attempt of quizAttempts) {
        const reward = rewardByAttempt.get(attempt.id);
        yield* exportAssessments([], [attempt], reward ? [reward] : []);
      }
    }
    const { wallet, equipped, cosmetics } = studyProfile(db, user);
    const setIds = new Set(studySets.map((record) => record.id));
    const exportData = {
      exportedAt: new Date().toISOString(),
      settings: resolveAccountSettings(user.settings),
      account: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: avatarImageUrl(user.avatarUrl),
        termsVersion: user.termsVersion,
        termsAcceptedAt: user.termsAcceptedAt,
        createdAt: user.createdAt,
      },
      wallet,
      equippedCosmetics: equipped,
      ownedCosmetics: cosmetics.filter(item => item.owned).map(item => item.id),
    };
    const sections = {
      folders: (db.folders ?? []).filter((record) => record.userId === user.id),
      studyGroups: studyGroupsForUser(db, user.id).map(({ id, name, ownerId, createdAt }) => ({ id, name, isOwner: ownerId === user.id, createdAt })),
      groupMessages: (db.studyGroups ?? []).flatMap(group => (group.messages ?? [])
        .filter(message => message.senderId === user.id && !message.deletedAt)
        .map(({ id, text, createdAt }) => ({ groupId: group.id, id, text, createdAt }))),
      groupMessageReports: (db.studyGroups ?? []).flatMap(group => (group.messages ?? [])
        .filter(message => message.reportedBy?.includes(user.id))
        .map(({ id }) => ({ groupId: group.id, messageId: id }))),
      studySets: studySets.map(({ pendingAssessment, pendingMockAttempt, pendingMatchAttempt, generatedTest, mockTest, mockTestVariants, ...set }) => set),
      cards: db.cards.filter((record) => setIds.has(record.setId)),
      studyGuides: db.studyGuides.filter((record) => record.userId === user.id),
      quizAttempts: quizAttempts.map(({ evidence, ...summary }) => summary),
      assessments: assessments(),
      matchRounds: (db.matchRounds ?? []).filter(r => r.userId === user.id)
        .map(({ tiles, signature, userId, ...round }) => round),
      sprintRounds: (db.sprintRounds ?? []).filter(r => r.userId === user.id)
        .map(({ keys, userId, ...round }) => round),
      generationJobs: db.generationJobs
        .filter((record) => record.userId === user.id)
        .map(({ id, status, sourceKind, previewResult, studySource, resultSetId, resultGuideId, createdAt, updatedAt, notificationRead }) =>
          ({ id, status, sourceKind, previewResult, studySource, resultSetId, resultGuideId, createdAt, updatedAt, notificationRead })),
      learningVideoRecommendations: await exportVideoResults([...setIds]),
    };

    res.set({
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="notedeck-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
    });
    await pipeline(Readable.from(accountExportJson(exportData, sections), { objectMode: false }), res);
    logSettingsEvent("account_exported", user.id);
  }));

  app.delete("/api/account", requireAuth, rateLimit("delete-account", 5, "Too many deletion attempts. Wait a minute and try again.", (req: AuthedRequest) => req.userId!),
    (req, res, next) => req.body?.password ? limitDeletePassword(req, res, next) : next(),
    route(async (req: AuthedRequest, res) => {
    logSettingsEvent("account_delete_attempted", req.userId!);
    const parsed = accountDeletionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid deletion confirmation." });
      return;
    }

    const db = req.db ?? await readDb();
    const user = db.users.find((record) => record.id === req.userId);
    if (!user) {
      res.status(404).json({ error: "Account not found." });
      return;
    }
    if (parsed.data.email.toLowerCase() !== user.email.toLowerCase()) {
      res.status(400).json({ error: "Enter the email address on your account to confirm deletion." });
      return;
    }
    const passwordConfirmed = Boolean(user.passwordHash && parsed.data.password &&
      verifyPassword(parsed.data.password, user.passwordHash));
    if (!passwordConfirmed && !accountProofTimeLeft(req, user.id, DELETION_COOKIE)) {
      logSettingsEvent("delete_confirmation_failed", user.id);
      res.status(403).json({ error: "Confirm your password or verify your linked Google account before deleting your account." });
      return;
    }
    if (isLastActiveAdmin(user, db.users)) {
      res.status(400).json({ error: "Make another account an admin before deleting the last active administrator." });
      return;
    }

    const setIds = new Set(db.studySets.filter((record) => record.userId === user.id).map((record) => record.id));
    db.users = db.users.filter((record) => record.id !== user.id);
    removeUserFromStudyGroups(db, user.id);
    db.folders = (db.folders ?? []).filter((record) => record.userId !== user.id);
    db.studySets = db.studySets.filter((record) => record.userId !== user.id);
    db.cards = db.cards.filter((record) => !setIds.has(record.setId));
    db.studyGuides = db.studyGuides.filter((record) => record.userId !== user.id);
    db.quizAttempts = db.quizAttempts.filter((record) => record.userId !== user.id);
    db.pointTransactions = db.pointTransactions?.filter(entry => entry.userId !== user.id);
    db.matchRounds = db.matchRounds?.filter(entry => entry.userId !== user.id);
    db.sprintRounds = db.sprintRounds?.filter(entry => entry.userId !== user.id);
    db.generationJobs = db.generationJobs.filter((record) => record.userId !== user.id);
    db.adminAudit = (db.adminAudit ?? []).filter((record) => record.actorId !== user.id && record.targetId !== user.id);
    // The revision-checked write commits the last-admin decision and the entire deletion together.
    await writeDb(db);
    await cleanupAvatar(user.avatarUrl);
    clearGenerationCache(user.id);
    logSettingsEvent("account_deleted", user.id);
    res.clearCookie(PASSWORD_PROOF_COOKIE, { path: "/api/account" });
    res.clearCookie(DELETION_COOKIE, { path: "/api/account" });

    res.clearCookie(COOKIE_NAME, { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
    res.json({ ok: true });
  }));

  app.get("/api/admin/users", requireAuth, route(async (req: AuthedRequest, res) => {
    const db = req.db ?? await readDb();
    if (db.users.find((user) => user.id === req.userId)?.role !== "admin") {
      res.status(403).json({ error: "Administrator access required." });
      return;
    }
    res.set("Cache-Control", "no-store");
    res.json({ users: db.users.map(({ id, name, email, role, suspended, createdAt }) =>
      ({ id, name, email, role: role ?? "user", suspended: suspended ?? false, createdAt })) });
  }));

  app.patch("/api/admin/users/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const db = req.db ?? await readDb();
    const actor = db.users.find((user) => user.id === req.userId);
    if (actor?.role !== "admin") {
      res.status(403).json({ error: "Administrator access required." });
      return;
    }
    const target = db.users.find((user) => user.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    const { role, suspended, name } = req.body ?? {};
    const keys = Object.keys(req.body ?? {});
    const field = keys[0];
    if (keys.length !== 1 || !["role", "suspended", "name"].includes(field) ||
        (field === "role" && role !== "admin" && role !== "user") ||
        (field === "suspended" && typeof suspended !== "boolean")) {
      res.status(400).json({ error: "Invalid account update." });
      return;
    }
    if (field !== "name" && target.id === actor.id) {
      res.status(400).json({ error: "You cannot change your own role or access." });
      return;
    }
    if ((role === "user" || suspended === true) && isLastActiveAdmin(target, db.users)) {
      res.status(400).json({ error: "At least one active administrator is required." });
      return;
    }
    let action: string;
    if (field === "name") {
      const parsed = profileUpdateSchema.safeParse({ name: typeof name === "string" ? cleanPlainText(name) : name });
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Enter a valid display name." });
        return;
      }
      target.name = parsed.data.name;
      action = "name:updated";
    } else if (field === "role") {
      target.role = role;
      action = `role:${role}`;
    } else {
      if (!target.suspended && suspended) target.sessionVersion = (target.sessionVersion ?? 0) + 1;
      target.suspended = suspended;
      action = suspended ? "suspended" : "restored";
    }
    (db.adminAudit ??= []).push({ actorId: actor.id, targetId: target.id, action, createdAt: new Date().toISOString() });
    await writeDb(db);
    res.json({ ok: true });
  }));

  // --- Home & Library Routes ---
  app.get("/api/home", requireAuth, (req: AuthedRequest, res) => {
    const { data: db } = openStudyData(req.userId!, req.db!);
    const userId = req.userId!;
    const cardCounts = new Map<string, number>();
    for (const card of db.cards) cardCounts.set(card.setId, (cardCounts.get(card.setId) ?? 0) + 1);
    const latestAttempts = new Map<string, typeof db.quizAttempts[number]>();
    for (const attempt of db.quizAttempts) {
      const previous = latestAttempts.get(attempt.setId);
      if (!previous || Date.parse(attempt.createdAt) > Date.parse(previous.createdAt)) latestAttempts.set(attempt.setId, attempt);
    }

    const userSets = db.studySets
      .filter((s) => s.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const userGuides = db.studyGuides
      .filter((g) => g.userId === userId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const jumpBackIn = userSets.slice(0, 6).map((set) => {
      const cardCount = cardCounts.get(set.id) ?? 0;
      const latestAttempt = latestAttempts.get(set.id);

      const lastScorePct = latestAttempt
        ? Math.round((latestAttempt.score / latestAttempt.total) * 100)
        : null;

      return {
        id: set.id,
        title: set.title,
        cardCount,
        lastScorePct,
        lastAssessmentMode: latestAttempt && describeAssessment(latestAttempt).mode,
        lastAssessmentLabel: latestAttempt && describeAssessment(latestAttempt).label,
        updatedAt: set.updatedAt,
      };
    });

    const recents = [
      ...userSets.map((s) => ({
        kind: "set" as const,
        id: s.id,
        title: s.title,
        cardCount: cardCounts.get(s.id) ?? 0,
        updatedAt: s.updatedAt,
      })),
      ...userGuides.map((g) => ({
        kind: "guide" as const,
        id: g.id,
        title: g.title,
        cardCount: g.content.key_concepts.length,
        updatedAt: g.updatedAt,
      })),
    ]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 10);

    res.json({ jumpBackIn, recents });
  });

  app.get("/api/library", requireAuth, (req: AuthedRequest, res) => {
    const { data: db } = openStudyData(req.userId!, req.db!);
    const userId = req.userId!;
    const likes = likeIndex(req.db!, userId);
    const q = cleanPlainText(typeof req.query.q === "string" ? req.query.q : "").toLowerCase();
    const cardsBySet = new Map<string, typeof db.cards>();
    for (const card of db.cards) {
      const cards = cardsBySet.get(card.setId) ?? [];
      cards.push(card);
      cardsBySet.set(card.setId, cards);
    }

    const sets = db.studySets
      .filter((s) => s.userId === userId && (!q || s.title.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((set) => {
        const cards = cardsBySet.get(set.id) ?? [];
        return {
          id: set.id,
          folderId: set.folderId ?? null,
          title: set.title,
          savedFrom: set.savedFrom,
          sourceType: set.sourceType,
          cardCount: cards.length,
          canMatch: canPlayMatch(cards),
          sprintEligibility: prepareSprintSet(cards).eligibility,
          canStartTest: practiceCards(cards).length > 0 || (set.savedFrom?.kind === "practice" && hasCurrentQuizBank(set, "test")),
          practiceQuestionCount: materialCount(req.db!, set, "practice"),
          mockQuestionCount: materialCount(req.db!, set, "mock"),
          publicLikes: ownerLikeStates(req.db!, set, likes, cards.length),
          canMockTest: Boolean(set.mockTest?.length || set.mockTestVariants?.identification || set.mockTestVariants?.situational || set.studySource?.text.trim() ||
            cards.some(card => card.term.trim() && card.definition.trim())),
          createdAt: set.createdAt,
          updatedAt: set.updatedAt,
        };
      });

    const guides = db.studyGuides
      .filter((g) => g.userId === userId && (!q || g.title.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((g) => ({
        id: g.id,
        folderId: g.folderId ?? null,
        setId: g.setId,
        title: g.title,
        conceptCount: g.content.key_concepts.length,
        termCount: g.content.important_terms.length,
        createdAt: g.createdAt,
        updatedAt: g.updatedAt,
      }));

    res.json({ sets, guides });
  });

  // --- Folders ---
  app.get("/api/folders", requireAuth, (req: AuthedRequest, res) => {
    const { data } = openStudyData(req.userId!, req.db!);
    res.json({ folders: data.folders.map(({ id, name }) => ({ id, name })) });
  });

  const saveFolderName = route(async (req: AuthedRequest, res) => {
    const parsed = folderNameSchema.safeParse(
      typeof req.body?.name === "string" ? cleanPlainText(req.body.name) : ""
    );
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0].message });
      return;
    }

    const { data, save } = openStudyData(req.userId!, req.db!);
    const folderId = req.params.id;
    const folder = folderId
      ? data.folders.find((entry) => entry.id === folderId)
      : { id: `folder-${crypto.randomUUID()}`, userId: req.userId!, name: parsed.data };
    if (!folder) {
      res.status(404).json({ error: "Folder not found." });
      return;
    }
    folder.name = parsed.data;
    if (!folderId) data.folders.push(folder);
    await save();
    res.status(folderId ? 200 : 201).json({ folder: { id: folder.id, name: folder.name } });
  });

  app.post("/api/folders", requireAuth, saveFolderName);
  app.patch("/api/folders/:id", requireAuth, saveFolderName);

  app.patch("/api/folders/:id/items", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = folderItemInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Choose a study item." });
      return;
    }

    const { data, save } = openStudyData(req.userId!, req.db!);
    const folder = data.folders.find((entry) => entry.id === req.params.id);
    const { kind, id, add } = parsed.data;
    const rows = kind === "set" ? data.studySets : data.studyGuides;
    const item = rows.find((entry) => entry.id === id);
    if (!folder || !item) {
      res.status(404).json({ error: "Folder or study item not found." });
      return;
    }
    if (add && item.folderId && item.folderId !== folder.id) {
      res.status(409).json({ error: "This item is already in another folder." });
      return;
    }
    if (add || item.folderId === folder.id) {
      item.folderId = add ? folder.id : null;
      await save();
    }
    res.json({ folderId: item.folderId ?? null });
  }));

  app.delete("/api/folders/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const { data, save } = openStudyData(req.userId!, req.db!);
    const folderId = req.params.id;
    const index = data.folders.findIndex((entry) => entry.id === folderId);
    if (index === -1) {
      res.status(404).json({ error: "Folder not found." });
      return;
    }
    for (const item of [...data.studySets, ...data.studyGuides]) {
      if (item.folderId === folderId) item.folderId = null;
    }
    data.folders.splice(index, 1);
    await save();
    res.json({ ok: true });
  }));

  // --- Study Groups ---
  const studyGroupWriteLimit = rateLimit("study-group-write", 20, "Too many group changes. Try again in a minute.", (req: AuthedRequest) => req.userId!);
  const studyGroupsPath = "/api/study-groups";
  const quizGenerationInProgress = new Set<string>();
  const quizGenerationLimit = rateLimit("generate-quiz-bank", 4, "Too many quiz generation requests. Try again in a minute.", (req: AuthedRequest) => req.userId!);

  function quizGenerationFailure(error: unknown, mode: "mock" | "test"): never {
    const batch = error instanceof QuizBatchError ? error : undefined;
    const provider = batch?.cause ?? error;
    const status = (provider as { status?: unknown } | null)?.status;
    console.warn("Quiz generation failed", {
      mode, batch: batch?.batch, accepted: batch?.received,
      requested: batch?.requested, providerStatus: typeof status === "number" ? status : undefined,
    });
    if (status === 429 || status === 503) throw new AssessmentError(503, "Gemini is busy or has reached its generation limit. Wait a moment and retry.");
    throw new AssessmentError(502, "Gemini did not return enough valid questions for the full quiz. Try again.");
  }

  app.use(studyGroupsPath, requireAuth, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });

  function findMemberGroup(req: AuthedRequest) {
    return studyGroupsForUser(req.db!, req.userId!).find(({ id }) => id === req.params.id);
  }

  async function writeRetriedChange<T>(req: AuthedRequest, change: (db: DatabaseState) => { changed: boolean; value: T }) {
    let db = req.db!;
    for (let pass = 0; ; pass++) {
      const { changed, value } = change(db);
      try {
        if (changed) await writeDb(db);
        return value;
      } catch (error) {
        if (!(error instanceof StoreConflict) || pass >= 2) throw error;
        db = await readDb();
        if (verifySessionToken(req.cookies?.[COOKIE_NAME], db) !== req.userId) {
          throw new AssessmentError(401, "Please log in again.");
        }
      }
    }
  }

  function settleMemberGroupMocks(req: AuthedRequest) {
    return writeRetriedChange(req, db => {
      let changed = false;
      const now = Date.now();
      for (const group of studyGroupsForUser(db, req.userId!)) {
        if (closeGroupMock(db, group, now)) changed = true;
      }
      return { changed, value: db };
    });
  }

  function groupMockRoute(mutate: boolean) {
    return route(async (req: AuthedRequest, res) => {
      const userId = req.userId!;
      const action = mutate ? parseGroupMockAction(req.body) : undefined;
      let preparing = false;
      let prepared: { source: string; questions: MockTest } | undefined;
      try {
        if (action?.action === "create") {
          const group = findMemberGroup(req);
          if (!group) throw new AssessmentError(404, "Study group not found.");
          closeGroupMock(req.db!, group, Date.now());
          const { set, source } = groupMockMaterial(req.db!, group, userId, action);
          if (quizGenerationInProgress.has(userId)) {
            throw new AssessmentError(409, "A quiz is already generating. Try again shortly.");
          }
          quizGenerationInProgress.add(userId);
          preparing = true;
          const questions = await generateSavedQuiz(source, "mock", set.quizPreferences, action.mockTestType)
            .catch(error => quizGenerationFailure(error, "mock"));
          prepared = { source, questions };
        }
        const round = await writeRetriedChange(req, db => {
          const group = studyGroupsForUser(db, userId).find(entry => entry.id === req.params.id);
          if (!group) throw new AssessmentError(404, "Study group not found.");
          const now = Date.now();
          const alreadyClosed = closeGroupMock(db, group, now);
          const updated = action ? updateGroupMock(db, group, userId, action, now, prepared) : false;
          const justClosed = updated && closeGroupMock(db, group, now);
          return {
            changed: alreadyClosed || updated || justClosed,
            value: groupMockView(db, group, userId, now, req.query.questions === "1"),
          };
        });
        res.json({ round });
      } finally {
        if (preparing) quizGenerationInProgress.delete(userId);
      }
    });
  }

  app.get(`${studyGroupsPath}/:id/mock-round`, groupMockRoute(false));
  app.post(`${studyGroupsPath}/:id/mock-round`, studyGroupWriteLimit,
    (req, res, next) => req.body?.action === "create" ? quizGenerationLimit(req, res, next) : next(),
    groupMockRoute(true));

  const chatWriteLimit = rateLimit("group-chat", 20, "Too many chat actions. Wait a minute and try again.", (req: AuthedRequest) => req.userId!);
  const chatPath = `${studyGroupsPath}/:id/messages`;
  function chatRoute(action: "read" | "send" | "delete" | "report" | "edit" | "react" | "pin" | "typing") {
    return route(async (req: AuthedRequest, res) => {
      const userId = req.userId!;
      if (!groupMessageId.safeParse(req.params.id).success) throw new AssessmentError(400, "Invalid group ID.");
      const query = groupChatQuery.safeParse(req.query);
      if (!query.success) throw new AssessmentError(400, "Invalid chat history cursor.");
      const messageId = groupMessageId.safeParse(req.params.messageId);
      let input: ChatMessageChange | undefined;
      if (action === "delete" || action === "report") {
        if (!z.strictObject({}).safeParse(req.body ?? {}).success) throw new AssessmentError(400, "Invalid chat action.");
        input = { action };
      }
      if (action === "edit") {
        const parsed = groupEditInput.safeParse(req.body);
        if (!parsed.success) throw new AssessmentError(400, "Enter a message of 1–1,000 characters.");
        input = { action, ...parsed.data };
      }
      if (action === "react") {
        const parsed = groupReactionInput.safeParse(req.body);
        if (!parsed.success) throw new AssessmentError(400, "Choose a valid reaction.");
        input = { action, ...parsed.data };
      }
      if (action === "pin") {
        const parsed = groupPinInput.safeParse(req.body);
        if (!parsed.success) throw new AssessmentError(400, "Choose a pin action.");
        input = { action, ...parsed.data };
      }
      const page = await writeRetriedChange(req, db => {
        const group = studyGroupsForUser(db, userId).find(entry => entry.id === req.params.id);
        if (!group) throw new AssessmentError(404, "Study group not found.");
        let changed = false;
        if (action === "send") {
          const parsed = groupMessageInput.safeParse(req.body);
          if (!parsed.success) throw new AssessmentError(400, "Enter a message of 1–1,000 characters.");
          if (db.studyGroups?.some(entry => entry.id !== group.id && entry.messages?.some(message => message.id === parsed.data.id))) {
            throw new AssessmentError(409, "Message ID is already in use.");
          }
          changed = sendGroupMessage(group, userId, parsed.data);
        } else if (action === "typing") {
          const parsed = groupTypingInput.safeParse(req.body);
          if (!parsed.success) throw new AssessmentError(400, "Invalid typing status.");
          changed = changeGroupTyping(group, userId, parsed.data.typing);
          return { changed, value: null };
        } else if (input) {
          if (!messageId.success) throw new AssessmentError(400, "Invalid message ID.");
          changed = changeGroupMessage(group, userId, messageId.data, input);
        }
        return { changed, value: groupMessages(db, group, userId, query.data.before, query.data.from) };
      });
      if (action === "read") {
        const etag = `"${crypto.createHash("sha256").update(JSON.stringify(page)).digest("base64url")}"`;
        res.set("ETag", etag);
        if (req.get("If-None-Match") === etag) { res.status(304).end(); return; }
      }
      if (action === "typing") res.status(204).end();
      else res.json(page);
    });
  }
  app.get(chatPath, rateLimit("group-chat-read", 60, "Too many chat refreshes. Wait a minute and try again.", (req: AuthedRequest) => req.userId!), chatRoute("read"));
  app.post(chatPath, chatWriteLimit, chatRoute("send"));
  app.delete(`${chatPath}/:messageId`, chatWriteLimit, chatRoute("delete"));
  app.post(`${chatPath}/:messageId/report`, chatWriteLimit, chatRoute("report"));
  app.patch(`${chatPath}/:messageId`, chatWriteLimit, chatRoute("edit"));
  app.put(`${chatPath}/:messageId/reaction`, chatWriteLimit, chatRoute("react"));
  app.put(`${chatPath}/:messageId/pin`, chatWriteLimit, chatRoute("pin"));
  app.post(`${chatPath}/typing`, rateLimit("group-chat-typing", 20, "Too many typing updates.", (req: AuthedRequest) => req.userId!), chatRoute("typing"));

  app.get(`${studyGroupsPath}/message-notifications`, rateLimit("group-message-notifications", 60, "Too many notification refreshes.", (req: AuthedRequest) => req.userId!),
    route((req: AuthedRequest, res) => {
      let cursor: Record<string, number> | undefined;
      if (req.query.cursor !== undefined) {
        try {
          if (typeof req.query.cursor !== "string" || req.query.cursor.length > 4096) throw new Error();
          cursor = groupNotificationCursor.parse(JSON.parse(req.query.cursor));
        } catch {
          throw new AssessmentError(400, "Invalid message notification cursor.");
        }
      }
      res.json(groupMessageNotifications(req.db!, req.userId!, cursor));
    }));

  const reportsPath = "/api/admin/group-chat-reports";
  app.get(reportsPath, requireAuth, rateLimit("group-chat-report-read", 60, "Too many report refreshes.", (req: AuthedRequest) => req.userId!), route((req: AuthedRequest, res) => {
    if (req.db!.users.find(user => user.id === req.userId)?.role !== "admin") throw new AssessmentError(403, "Administrator access required.");
    res.set("Cache-Control", "private, no-store");
    res.json({ reports: groupMessageReports(req.db!) });
  }));
  app.post(`${reportsPath}/:id/:messageId`, requireAuth, chatWriteLimit, route(async (req: AuthedRequest, res) => {
    const parsed = z.strictObject({ action: z.enum(["dismiss", "delete"]) }).safeParse(req.body);
    if (!parsed.success || !groupMessageId.safeParse(req.params.id).success || !groupMessageId.safeParse(req.params.messageId).success) {
      throw new AssessmentError(400, "Choose a moderation action.");
    }
    const { action } = parsed.data;
    const reports = await writeRetriedChange(req, db => {
      if (db.users.find(user => user.id === req.userId)?.role !== "admin") throw new AssessmentError(403, "Administrator access required.");
      const group = db.studyGroups?.find(entry => entry.id === req.params.id);
      const message = group?.messages?.find(entry => entry.id === req.params.messageId);
      if (!group || !message?.reportedBy?.length || message.reviewed || message.deletedAt) throw new AssessmentError(404, "Report not found.");
      if (action === "delete") softDeleteGroupMessage(message, req.userId!);
      else message.reviewed = true;
      return { changed: true, value: groupMessageReports(db) };
    });
    res.set("Cache-Control", "private, no-store");
    res.json({ reports });
  }));

  app.get(studyGroupsPath, (req: AuthedRequest, res) => {
    const groups = studyGroupsForUser(req.db!, req.userId!).map((group) => summarizeStudyGroup(group, req.userId!));
    res.json({ groups });
  });

  app.post(studyGroupsPath, studyGroupWriteLimit, route(async (req: AuthedRequest, res) => {
    const parsed = studyGroupNameSchema.safeParse({ name: typeof req.body?.name === "string" ? cleanPlainText(req.body.name) : undefined });
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a group name with 2 to 60 characters." });
      return;
    }
    const db = req.db!;
    const userId = req.userId!;
    if (studyGroupsForUser(db, userId).length >= MAX_GROUPS_PER_MEMBER) {
      res.status(409).json({ error: `You can belong to up to ${MAX_GROUPS_PER_MEMBER} study groups.` });
      return;
    }
    const group: StudyGroupRecord = {
      id: `group-${crypto.randomUUID()}`,
      name: parsed.data.name,
      ownerId: userId,
      memberIds: [userId],
      notificationStartByMember: { [userId]: 0 },
      inviteCode: newStudyGroupInviteCode(db),
      createdAt: new Date().toISOString(),
    };
    (db.studyGroups ??= []).unshift(group);
    await writeDb(db);
    res.status(201).json({ groupId: group.id });
  }));

  app.post(`${studyGroupsPath}/join`, studyGroupWriteLimit, route(async (req: AuthedRequest, res) => {
    const parsed = studyGroupInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter the 16-character invite code." });
      return;
    }
    const db = req.db!;
    const userId = req.userId!;
    const group = db.studyGroups?.find(({ inviteCode }) => inviteCode === parsed.data.code);
    if (!group) {
      res.status(404).json({ error: "This invite code is invalid. Ask the group owner for the current code." });
      return;
    }
    if (!group.memberIds.includes(userId)) {
      if (studyGroupsForUser(db, userId).length >= MAX_GROUPS_PER_MEMBER) {
        res.status(409).json({ error: `You can belong to up to ${MAX_GROUPS_PER_MEMBER} study groups.` });
        return;
      }
      if (group.memberIds.length >= MAX_STUDY_GROUP_MEMBERS) {
        res.status(409).json({ error: "This study group is full." });
        return;
      }
      group.memberIds.push(userId);
      (group.notificationStartByMember ??= {})[userId] = group.messageSequence ?? 0;
      await writeDb(db);
    }
    res.json({ groupId: group.id });
  }));

  app.get(`${studyGroupsPath}/:id`, (req: AuthedRequest, res) => {
    const group = findMemberGroup(req);
    if (!group) {
      res.status(404).json({ error: "Study group not found." });
      return;
    }
    res.json({ group: studyGroupDetail(req.db!, group, req.userId!) });
  });

  app.post(`${studyGroupsPath}/:id/invite-code`, studyGroupWriteLimit, route(async (req: AuthedRequest, res) => {
    const group = findMemberGroup(req);
    if (!group || group.ownerId !== req.userId) {
      res.status(404).json({ error: "Study group not found or you are not its owner." });
      return;
    }
    group.inviteCode = newStudyGroupInviteCode(req.db!);
    await writeDb(req.db!);
    res.json({ group: studyGroupDetail(req.db!, group, req.userId!) });
  }));

  app.delete(`${studyGroupsPath}/:id/membership`, studyGroupWriteLimit, route(async (req: AuthedRequest, res) => {
    const group = findMemberGroup(req);
    if (!group) {
      res.status(404).json({ error: "Study group not found." });
      return;
    }
    if (group.ownerId === req.userId) {
      res.status(409).json({ error: "Owners can delete their group from group settings." });
      return;
    }
    group.memberIds = group.memberIds.filter((id) => id !== req.userId);
    if (group.notificationStartByMember) delete group.notificationStartByMember[req.userId!];
    if (group.mockRound && !group.mockRound.leaderboard) {
      group.mockRound.entrants = group.mockRound.entrants.filter(entry => entry.userId !== req.userId || entry.submission);
      closeGroupMock(req.db!, group, Date.now());
    }
    await writeDb(req.db!);
    res.status(204).end();
  }));

  app.delete(`${studyGroupsPath}/:id`, studyGroupWriteLimit, route(async (req: AuthedRequest, res) => {
    const group = findMemberGroup(req);
    if (!group || group.ownerId !== req.userId) {
      res.status(404).json({ error: "Study group not found or you are not its owner." });
      return;
    }
    const db = req.db!;
    closeGroupMock(db, group, Date.now());
    db.studyGroups = db.studyGroups?.filter(({ id }) => id !== group.id);
    await writeDb(db);
    res.status(204).end();
  }));

  // --- Study Sets & Cards ---
  app.patch("/api/sets/:id/publication/:kind", requireAuth, route(async (req: AuthedRequest, res) => {
    const kind = kindSchema.safeParse(req.params.kind);
    const parsed = publicationInput.safeParse(req.body);
    if (!kind.success || !parsed.success) return res.status(400).json({ error: "Check visibility, description and up to eight tags." });
    const { data, save } = openStudyData(req.userId!, req.db!);
    const set = data.studySets.find(row => row.id === req.params.id);
    if (!set) return res.status(404).json({ error: "Study set not found." });
    if (parsed.data.is_public && !materialCount(req.db!, set, kind.data)) {
      return res.status(422).json({ error: "Add flashcards or prepare this test before publishing." });
    }
    const previous = set.publications?.[kind.data];
    const publication = { ...parsed.data, published_at: parsed.data.is_public
      ? (previous?.is_public ? previous.published_at : new Date().toISOString()) : null };
    set.publications = { ...set.publications, [kind.data]: publication };
    await save();
    return res.set("Cache-Control", "private, no-store").json({ publication, likes: ownerLikeStates(req.db!, set)[kind.data] });
  }));

  const discoveryLimit = rateLimit("discovery", 120, "Too many searches. Try again in a minute.", (req: AuthedRequest) => req.userId!);
  const saveLimit = rateLimit("public-saves", 20, "Too many saves. Try again in a minute.", (req: AuthedRequest) => req.userId!);
  const reportLimit = rateLimit("public-reports", 10, "Too many reports. Try again in a minute.", (req: AuthedRequest) => req.userId!);
  app.post("/api/discovery/materials/:kind/:id/save", requireAuth, saveLimit, route(async (req: AuthedRequest, res) => {
    const kind = kindSchema.safeParse(req.params.kind);
    const id = targetIdSchema.safeParse(req.params.id);
    if (!kind.success || !id.success || !saveInput.safeParse(req.body ?? {}).success) throw new AssessmentError(400, "Choose valid published material.");
    if (!publicContentStorageReady()) throw new AssessmentError(503, "Saving public material is temporarily unavailable.");
    const result = await writeRetriedChange(req, db => savePublicMaterial(db, req.userId!, kind.data, id.data));
    res.set("Cache-Control", "private, no-store").json(result);
  }));
  app.post("/api/discovery/reports/:kind/:id", requireAuth, reportLimit, route(async (req: AuthedRequest, res) => {
    const kind = targetSchema.safeParse(req.params.kind);
    const id = targetIdSchema.safeParse(req.params.id);
    const input = reportInput.safeParse(req.body);
    if (!kind.success || !id.success || !input.success) throw new AssessmentError(400, "Choose a valid reason and enter a note of up to 1,000 characters.");
    if (!publicContentStorageReady()) throw new AssessmentError(503, "Reporting is temporarily unavailable.");
    const result = await writeRetriedChange(req, db => reportPublicContent(db, req.userId!, kind.data, id.data, input.data));
    res.status(201).set("Cache-Control", "private, no-store").json(result);
  }));
  const publicReportsPath = "/api/admin/public-content-reports";
  app.get(publicReportsPath, requireAuth, route((req: AuthedRequest, res) => {
    if (req.db!.users.find(user => user.id === req.userId)?.role !== "admin") throw new AssessmentError(403, "Administrator access required.");
    res.set("Cache-Control", "private, no-store").json({ reports: openContentReports(req.db!) });
  }));
  app.post(`${publicReportsPath}/:id`, requireAuth,
    rateLimit("public-report-review", 30, "Too many reviews. Try again in a minute.", (req: AuthedRequest) => req.userId!),
    route(async (req: AuthedRequest, res) => {
      if (req.db!.users.find(user => user.id === req.userId)?.role !== "admin") throw new AssessmentError(403, "Administrator access required.");
      const input = reviewInput.safeParse(req.body);
      if (!input.success || !targetIdSchema.safeParse(req.params.id).success) throw new AssessmentError(400, "Choose a valid moderation action.");
      const reports = await writeRetriedChange(req, db => {
        if (db.users.find(user => user.id === req.userId)?.role !== "admin") throw new AssessmentError(403, "Administrator access required.");
        return reviewContentReport(db, req.params.id, input.data.action);
      });
      res.set("Cache-Control", "private, no-store").json({ reports });
    }));
  app.patch("/api/discovery/materials/:kind/:id/like", requireAuth,
    rateLimit("public-likes", 30, "Too many like changes. Try again in a minute.", (req: AuthedRequest) => req.userId!),
    route(async (req: AuthedRequest, res) => {
      const kind = kindSchema.safeParse(req.params.kind);
      const input = likeInput.safeParse(req.body);
      if (!kind.success || !input.success) return res.status(400).json({ error: "Choose a valid material and like state." });
      if (!likesStorageReady()) return res.status(503).json({ error: "Likes are temporarily unavailable." });
      let db = req.db!;
      for (let pass = 0; ; pass++) {
        const result = changeLike(db, req.userId!, req.params.id, kind.data, input.data.liked);
        if (result.status !== 200) return res.status(result.status).json({ error: result.status === 403 ? "You cannot like your own material." : "Published material is unavailable." });
        try {
          if (result.changed) await writeDb(db);
          return res.set("Cache-Control", "private, no-store").json(result.state);
        } catch (error) {
          if (!(error instanceof StoreConflict) || pass >= 2) throw error;
          db = await readDb();
          if (verifySessionToken(req.cookies?.[COOKIE_NAME], db) !== req.userId) return res.status(401).json({ error: "Please log in again." });
        }
      }
    }));
  const leaderboardCache = new Map<string, { expires: number; value: ReturnType<typeof getLeaderboard> }>();
  app.get("/api/discovery/leaderboard", requireAuth, discoveryLimit, route(async (req: AuthedRequest, res) => {
    const parsed = leaderboardQuery.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: "Choose a valid leaderboard filter." });
    const cutoff = leaderboardCutoff(parsed.data.period);
    const revision = databaseRevision(req.db!);
    const key = revision === undefined ? undefined : JSON.stringify([revision, req.userId, parsed.data, cutoff]);
    const cached = key && leaderboardCache.get(key);
    if (cached && cached.expires > Date.now()) return res.set("Cache-Control", "private, no-store").json(cached.value);
    const candidates = await leaderboardCandidates(cutoff);
    const value = getLeaderboard(req.db!, req.userId!, parsed.data, candidates, cutoff);
    if (key) {
      if (leaderboardCache.size >= 200) leaderboardCache.delete(leaderboardCache.keys().next().value!);
      leaderboardCache.set(key, { expires: Date.now() + 60_000, value });
    }
    return res.set("Cache-Control", "private, no-store").json(value);
  }));
  app.get("/api/discovery/search", requireAuth, discoveryLimit, route(async (req: AuthedRequest, res) => {
    const parsed = discoveryQuery.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: "Enter a valid search." });
    const candidates = await discoveryCandidates(parsed.data.q);
    return res.set("Cache-Control", "private, no-store").json(searchDiscovery(req.db!, req.userId!, parsed.data, candidates));
  }));
  app.get("/api/discovery/materials/:kind/:id", requireAuth, discoveryLimit, route(async (req: AuthedRequest, res) => {
    const kind = kindSchema.safeParse(req.params.kind);
    const detail = kind.success && publicMaterialDetail(req.db!, req.params.id, kind.data, req.userId!);
    if (!detail) return res.status(404).json({ error: "Published material is unavailable." });
    return res.set("Cache-Control", "private, no-store").json(detail);
  }));
  app.get("/api/discovery/users/:id", requireAuth, discoveryLimit, route(async (req: AuthedRequest, res) => {
    const owner = req.db!.users.find(user => user.id === req.params.id && !user.suspended);
    if (!owner) return res.status(404).json({ error: "Profile is unavailable." });
    const page = publicProfilePage(req.db!, owner, req.userId!);
    const { materials, ...header } = page;
    const section = req.query.section;
    if (section === "header") {
      const materialCounts = Object.fromEntries(materialKinds.map(kind => [kind, materials.filter(item => item.kind === kind).length]));
      return res.set("Cache-Control", "private, no-store").json({ ...header, materialCounts });
    }
    return res.set("Cache-Control", "private, no-store").json(section === "materials" ? { materials } : page);
  }));
  app.get("/api/discovery/users/:id/avatar", requireAuth, route(async (req: AuthedRequest, res) => {
    const owner = req.db!.users.find(user => user.id === req.params.id && !user.suspended);
    const name = avatarObjectName(owner?.avatarUrl);
    if (!name) return res.status(404).end();
    const response = await downloadAvatar(name);
    if (!response.ok) return res.status(404).end();
    const type = name.endsWith(".jpg") ? "image/jpeg" : name.endsWith(".png") ? "image/png" : "image/webp";
    return res.set("Content-Type", type).set("Cache-Control", "private, no-store").send(Buffer.from(await response.arrayBuffer()));
  }));

  app.post("/api/sets", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = studySetInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid set fields" });
      return;
    }

    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const now = new Date().toISOString();
    const setId = `set-${crypto.randomUUID()}`;

    const newSet = {
      id: setId,
      userId: req.userId!,
      folderId: null,
      title: cleanPlainText(parsed.data.title),
      sourceType: "manual" as const,
      createdAt: now,
      updatedAt: now,
    };

    const newCards = parsed.data.cards.map((c, idx) => ({
      id: `card-${crypto.randomUUID()}`,
      setId,
      term: cleanPlainText(c.term),
      definition: cleanPlainText(c.definition),
      position: idx,
      isStarred: false,
      masteryStatus: "new" as const,
    }));

    db.studySets.push(newSet);
    db.cards.push(...newCards);
    await save();

    res.status(201).json({ set: newSet });
  }));

  app.get("/api/sets/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const { data: db } = openStudyData(req.userId!, req.db!);
    const set = db.studySets.find((s) => s.id === req.params.id && s.userId === req.userId);
    if (!set) {
      res.status(404).json({ error: "Study set not found." });
      return;
    }

    const owner = req.db!.users.find((u) => u.id === req.userId);
    const cards = db.cards
      .filter((c) => c.setId === set.id)
      .sort((a, b) => a.position - b.position);

    const linkedGuide = db.studyGuides.find(
      (g) => g.setId === set.id && g.userId === req.userId
    );

    const attempts = db.quizAttempts
      .filter((a) => a.setId === set.id && a.userId === req.userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 5)
      .map(row => {
        const { evidence, ...summary } = row;
        return { ...summary, label: describeAssessment(row).label, verified: Boolean(evidence) };
      });

    res.json({
      set: { ...publicStudySet(set), practiceQuestionCount: materialCount(req.db!, set, "practice"), identificationTermCount: identificationTermCount(set, cards), publicLikes: ownerLikeStates(req.db!, set) },
      creatorName: owner?.name ?? "You",
      cards,
      linkedGuideId: linkedGuide?.id ?? null,
      attempts,
    });
  }));

  const videoSearches = new Set<string>();
  app.route("/api/sets/:id/videos")
    .all(requireAuth, (req: AuthedRequest, res, next) => {
      res.set("Cache-Control", "private, no-store");
      if (!req.db!.studySets.some(set => set.id === req.params.id && set.userId === req.userId)) {
        res.status(404).json({ error: "Study set not found." });
        return;
      }
      next();
    })
    .get(route(async (req: AuthedRequest, res) => {
      res.json({ available: youtubeAvailable(), result: await readVideoResults(String(req.params.id)) });
    }))
    .post(rateLimit("youtube-search", 5, "Too many video searches. Try again in a minute.", (req: AuthedRequest) => req.userId!), route(async (req: AuthedRequest, res) => {
      const parsed = z.strictObject({ query: z.string().trim().min(2).max(150) }).safeParse(req.body);
      if (!parsed.success) { res.status(400).json({ error: "Enter a topic of 2–150 characters." }); return; }
      const setId = String(req.params.id);
      const query = parsed.data.query;
      const existing = await readVideoResults(setId);
      if (existing?.query === query) { res.json({ result: existing }); return; }
      if (!youtubeAvailable()) { res.status(503).json({ error: "YouTube recommendations are not configured yet." }); return; }
      if (videoSearches.has(setId)) { res.status(409).json({ error: "A video search is already running for this set." }); return; }
      videoSearches.add(setId);
      try {
        let result;
        try { result = await findLearningVideos(query); }
        catch { res.status(503).json({ error: "YouTube search is temporarily unavailable. Try again later or search on YouTube." }); return; }
        const current = await readDb();
        if (!current.users.some(user => user.id === req.userId && !user.suspended) ||
            !current.studySets.some(set => set.id === setId && set.userId === req.userId)) {
          res.status(404).json({ error: "Study set not found." }); return;
        }
        await saveVideoResults(setId, result);
        res.json({ result });
      } finally { videoSearches.delete(setId); }
    }))
    .delete(route(async (req: AuthedRequest, res) => {
      const setId = String(req.params.id);
      if (videoSearches.has(setId)) { res.status(409).json({ error: "Wait until the video search finishes." }); return; }
      await deleteVideoResults(setId);
      res.json({ ok: true });
    }));

  app.patch("/api/sets/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = studySetInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid set fields" });
      return;
    }

    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const set = db.studySets.find((s) => s.id === req.params.id && s.userId === req.userId);
    if (!set) {
      res.status(404).json({ error: "Study set not found." });
      return;
    }

    set.title = cleanPlainText(parsed.data.title);
    set.updatedAt = new Date().toISOString();

    db.cards = db.cards.filter((c) => c.setId !== set.id);
    const updatedCards = parsed.data.cards.map((c, idx) => ({
      id: `card-${crypto.randomUUID()}`,
      setId: set.id,
      term: cleanPlainText(c.term),
      definition: cleanPlainText(c.definition),
      sourceGroup: c.sourceGroup,
      position: idx,
      isStarred: false,
      masteryStatus: "new" as const,
    }));
    db.cards.push(...updatedCards);
    invalidatePracticeQuiz(set);
    await save();

    res.json({ set: publicStudySet(set), cards: updatedCards });
  }));

  app.delete("/api/sets/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const idx = db.studySets.findIndex(
      (s) => s.id === req.params.id && s.userId === req.userId
    );
    if (idx === -1) {
      res.status(404).json({ error: "Study set not found." });
      return;
    }

    const setId = db.studySets[idx].id;
    db.studySets.splice(idx, 1);
    db.cards = db.cards.filter((c) => c.setId !== setId);
    db.quizAttempts = db.quizAttempts.filter((a) => a.setId !== setId);
    db.matchRounds = db.matchRounds.filter(r => r.setId !== setId);
    db.sprintRounds = db.sprintRounds.filter(r => r.setId !== setId);
    for (const guide of db.studyGuides) {
      if (guide.setId === setId) {
        guide.setId = null;
      }
    }
    await save();

    res.json({ ok: true });
  }));

  app.post("/api/sets/:id/cards", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = cardInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid card" });
      return;
    }

    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const set = db.studySets.find((s) => s.id === req.params.id && s.userId === req.userId);
    if (!set) {
      res.status(404).json({ error: "Study set not found." });
      return;
    }

    const existingCount = db.cards.filter((c) => c.setId === set.id).length;
    const newCard = {
      id: `card-${crypto.randomUUID()}`,
      setId: set.id,
      term: cleanPlainText(parsed.data.term),
      definition: cleanPlainText(parsed.data.definition),
      position: existingCount,
      isStarred: false,
      masteryStatus: "new" as const,
    };

    db.cards.push(newCard);
    invalidatePracticeQuiz(set);
    set.updatedAt = new Date().toISOString();
    await save();

    res.status(201).json({ card: newCard });
  }));

  app.patch("/api/cards/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = cardInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid card" });
      return;
    }

    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const card = db.cards.find((c) => c.id === req.params.id);
    if (!card) {
      res.status(404).json({ error: "Card not found." });
      return;
    }

    const parentSet = db.studySets.find((s) => s.id === card.setId && s.userId === req.userId);
    if (!parentSet) {
      res.status(403).json({ error: "Access denied." });
      return;
    }

    invalidatePracticeQuiz(parentSet);
    card.term = cleanPlainText(parsed.data.term);
    card.definition = cleanPlainText(parsed.data.definition);
    parentSet.updatedAt = new Date().toISOString();
    await save();

    res.json({ card });
  }));

  app.delete("/api/cards/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const cardIdx = db.cards.findIndex((c) => c.id === req.params.id);
    if (cardIdx === -1) {
      res.status(404).json({ error: "Card not found." });
      return;
    }

    const card = db.cards[cardIdx];
    const parentSet = db.studySets.find((s) => s.id === card.setId && s.userId === req.userId);
    if (!parentSet) {
      res.status(403).json({ error: "Access denied." });
      return;
    }

    db.cards.splice(cardIdx, 1);
    invalidatePracticeQuiz(parentSet);
    parentSet.updatedAt = new Date().toISOString();
    await save();

    res.json({ ok: true });
  }));

  // --- Study Guides ---
  app.get("/api/guides/:id", requireAuth, (req: AuthedRequest, res) => {
    const { data: db } = openStudyData(req.userId!, req.db!);
    const guide = db.studyGuides.find(
      (g) => g.id === req.params.id && g.userId === req.userId
    );
    if (!guide) {
      res.status(404).json({ error: "Study guide not found." });
      return;
    }
    res.json({ guide });
  });

  app.patch("/api/guides/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const parsed = updateGuideSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid guide fields" });
      return;
    }

    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const guide = db.studyGuides.find(
      (g) => g.id === req.params.id && g.userId === req.userId
    );
    if (!guide) {
      res.status(404).json({ error: "Study guide not found." });
      return;
    }

    guide.title = cleanPlainText(parsed.data.title);
    guide.content = {
      summary: cleanPlainText(parsed.data.content.summary),
      key_concepts: parsed.data.content.key_concepts.map((kc) => ({
        heading: cleanPlainText(kc.heading),
        bullets: kc.bullets.map((b) => cleanPlainText(b)),
      })),
      important_terms: parsed.data.content.important_terms.map((t) => cleanPlainText(t)),
    };
    guide.updatedAt = new Date().toISOString();
    await save();

    res.json({ guide });
  }));

  app.delete("/api/guides/:id", requireAuth, route(async (req: AuthedRequest, res) => {
    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const idx = db.studyGuides.findIndex(
      (g) => g.id === req.params.id && g.userId === req.userId
    );
    if (idx === -1) {
      res.status(404).json({ error: "Study guide not found." });
      return;
    }
    db.studyGuides.splice(idx, 1);
    await save();
    res.json({ ok: true });
  }));

  app.get("/api/notifications", requireAuth, (req: AuthedRequest, res) => {
    res.set("Cache-Control", "private, no-store");
    res.json(getNotificationInbox(req.db!, req.userId!));
  });

  app.patch("/api/notifications/read", requireAuth, route(async (req: AuthedRequest, res) => {
    res.set("Cache-Control", "private, no-store");
    const parsed = markNotificationsReadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Select notifications to mark as read." });
      return;
    }
    const db = req.db!;
    const userId = req.userId!;
    if (markNotificationsRead(db, userId, parsed.data.ids)) await writeDb(db);
    res.json(getNotificationInbox(db, userId));
  }));

  // --- Assessments ---
  app.use("/api/assessments", requireAuth, (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/api/assessments/:id", route((req: AuthedRequest, res) => {
    const { data } = openStudyData(req.userId!, req.db!);
    res.json(loadAssessment(data, req.params.id));
  }));
  function assessmentWrite<T>(change: (data: ReturnType<typeof openStudyData>["data"], req: AuthedRequest) => { view: T; created: boolean; status?: number }) {
    return route(async (req: AuthedRequest, res) => {
      for (let pass = 0; ; pass++) {
        const { data, save } = openStudyData(req.userId!, req.db!);
        const { view, created, status } = change(data, req);
        try {
          if (created) await save();
        } catch (error) {
          if (!(error instanceof StoreConflict) || pass >= 2) throw error;
          req.db = await readDb();
          if (verifySessionToken(req.cookies?.[COOKIE_NAME], req.db) !== req.userId) {
            throw new AssessmentError(401, "Please log in again.");
          }
          continue;
        }
        res.set("Cache-Control", "private, no-store").status(status ?? (created ? 201 : 200)).json(view);
        return;
      }
    });
  }
  app.post("/api/assessments", assessmentWrite((data, req) => startAssessment(data, req.body)));
  const roundLimit = (bucket: string) => rateLimit(bucket, 20, "Too many Match requests. Try again in a minute.", (req: AuthedRequest) => req.userId!);
  const sprintLimit = (bucket: string) => rateLimit(bucket, 20, "Too many Sprint requests. Try again in a minute.", (req: AuthedRequest) => req.userId!);
  app.post("/api/sprint/rounds", requireAuth, sprintLimit("sprint-start"),
    assessmentWrite((data, req) => startSprintRound(data, req.userId!, req.body)));
  app.post("/api/sprint/rounds/:id/finish", requireAuth, sprintLimit("sprint-finish"), assessmentWrite((data, req) => {
    const result = finishSprintRound(data, req.userId!, req.params.id, req.body);
    const reason = result.view.reason;
    return { ...result, status: reason === "expired" ? 410 : reason === "invalid_answers" ? 400 : reason === "too_fast" ? 422 : 200 };
  }));
  app.post("/api/match/rounds", requireAuth, roundLimit("match-start"),
    assessmentWrite((data, req) => startRound(data, req.userId!, req.body)));
  app.post("/api/match/rounds/:id/finish", requireAuth, roundLimit("match-finish"), assessmentWrite((data, req) => {
    const result = finishRound(data, req.params.id, req.body);
    const reason = result.view.awardedReason;
    return { ...result, status: reason === "expired" ? 410 : reason === "invalid_moves" ? 400 : 200 };
  }));
  app.get("/api/points", requireAuth, route(async (req: AuthedRequest, res) => {
    const wallet = readWallet(await settleMemberGroupMocks(req), req.userId!);
    const day = new Date().toISOString().slice(0,10);
    const todayEarned = wallet.transactions.reduce((sum,t) => sum + (t.kind !== "purchase" && t.createdAt.startsWith(day) ? t.amount : 0),0);
    res.set("Cache-Control","private, no-store").json({ balance: wallet.availablePoints, todayEarned,
      dailyCap: DAILY_STUDY_POINT_LIMIT, recent: wallet.transactions.slice(0,20) });
  }));
  app.post("/api/assessments/:id/submit", assessmentWrite((data, req) => submitAssessment(data, req.params.id, req.body)));
  app.post("/api/assessments/:id/feedback", assessmentWrite((data, req) => lockMockAnswer(data, req.params.id, req.body)));

  app.post(["/api/sets/:id/mock-test", "/api/sets/:id/practice-test"], requireAuth,
    quizGenerationLimit,
    route(async (req: AuthedRequest, res) => {
      res.set("Cache-Control", "private, no-store");
      const userId = req.userId!;
      const setId = req.params.id;
      const initial = openStudyData(userId, req.db!).data;
      const set = initial.studySets.find(s => s.id === setId);
      if (!set) throw new AssessmentError(404, "Study set not found.");
      const mock = req.path.replace(/\/$/, "").toLowerCase().endsWith("/mock-test");
      const requestedType = mock ? req.body?.mockTestType ?? "mixed" : "mixed";
      const type = MOCK_TEST_TYPES.find(option => option === requestedType);
      if (!type) throw new AssessmentError(400, "Choose a valid Mock Test question type.");
      const ready = (record: StudySetRecord) => hasCurrentQuizBank(record, mock ? "mock" : "test", type);
      if (ready(set)) { res.json({ ready: true }); return; }
      if (type === "identification" && identificationTermCount(set, initial.cards) < MIN_IDENTIFICATION_TERMS) {
        throw new AssessmentError(422, `All Identification requires at least ${MIN_IDENTIFICATION_TERMS} distinct flashcard terms with definitions.`);
      }
      const currentCards = (cards: typeof initial.cards) => practiceCards(cards.filter(card => card.setId === setId));
      const sourceFor = (record: StudySetRecord, cards: typeof initial.cards) => mock ? assessmentSource(record, cards) :
        currentCards(cards).map(({ term, definition }) => JSON.stringify({ term, definition })).join("\n");
      const source = sourceFor(set, initial.cards);
      if (!source) throw new AssessmentError(422, mock
        ? "Add at least one complete term and definition or readable study notes."
        : "Add at least one flashcard with a term and definition.");
      if (quizGenerationInProgress.has(userId)) {
        throw new AssessmentError(409, "A quiz is already generating. Try again shortly.");
      }
      quizGenerationInProgress.add(userId);
      try {
        const generated = await (mock
          ? generateSavedQuiz(source, "mock", set.quizPreferences, type).then(mockTest => ({ mockTest, mockQuizVersion: QUIZ_DIFFICULTY_VERSION }))
          : generateSavedQuiz(currentCards(initial.cards), "test", set.quizPreferences)
            .then(generatedTest => ({ generatedTest, practiceQuizVersion: PRACTICE_QUIZ_VERSION })))
          .catch(error => quizGenerationFailure(error, mock ? "mock" : "test"));

        for (let pass = 0; ; pass++) {
          const snapshot = await readDb();
          if (verifySessionToken(req.cookies?.[COOKIE_NAME], snapshot) !== userId) {
            throw new AssessmentError(401, "Please log in again.");
          }
          const { data, save } = openStudyData(userId, snapshot);
          const current = data.studySets.find(s => s.id === setId);
          if (!current) throw new AssessmentError(404, "Study set not found.");
          if (ready(current)) { res.json({ ready: true }); return; }
          if (sourceFor(current, data.cards) !== source) {
            throw new AssessmentError(409, "Your study material changed. Prepare the quiz again.");
          }
          if ("mockTest" in generated && type !== "mixed") {
            current.mockTestVariants = {
              ...current.mockTestVariants,
              [type]: { questions: generated.mockTest, version: generated.mockQuizVersion },
            };
          } else {
            Object.assign(current, generated);
          }
          try {
            await save();
          } catch (error) {
            if (!(error instanceof StoreConflict) || pass >= 2) throw error;
            continue;
          }
          res.status(201).json({ ready: true });
          return;
        }
      } finally {
        quizGenerationInProgress.delete(userId);
      }
    }));

  app.post("/api/attempts", requireAuth, (_req, res) => {
    res.status(410).json({ error: "Refresh NoteDeck to start a server-graded test." });
  });

  // --- AI Generation ---
  const uploadRateLimit = rateLimit("upload", 4, "Too many file uploads. Wait a minute and try again.", (req: AuthedRequest) => req.userId!);
  app.post(
    "/api/generate",
    requireAuth,
    rateLimit("generate", 6, "Too many generation requests. Wait a minute and try again.", (req: AuthedRequest) => req.userId!),
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      const options = generationPreferencesSchema.partial().safeParse(req.query);
      if (!options.success) {
        res.status(400).json({ error: "Choose a supported output language and generation difficulty." });
        return;
      }
      req.generationPreferences = {
        generationLanguage: options.data.generationLanguage ?? defaultAccountSettings.generationLanguage,
        generationDifficulty: options.data.generationDifficulty ?? defaultAccountSettings.generationDifficulty,
      };
      const contentType = req.headers["content-type"] ?? "";
      if (contentType.includes("multipart/form-data")) {
        uploadRateLimit(req, res, () => upload.array("files", 2)(req, res, (err: unknown) => {
          if (err) {
            const msg =
              err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
                ? "File exceeds the 25MB per-file limit."
                : err instanceof multer.MulterError && err.code === "LIMIT_FILE_COUNT"
                  ? "Upload up to 2 files at a time."
                  : "Invalid file upload.";
            res.status(400).json({ error: msg });
            return;
          }
          next();
        }));
        return;
      }
      next();
    },
    route(async (req: AuthedRequest, res) => {
      const userId = req.userId!;
      const uploadedFiles = (req.files as Express.Multer.File[] | undefined) ?? [];
      const isFileUpload = uploadedFiles.length > 0;
      let sourcePayload: ExtractedSourcePayload;
      let cacheKey: string | undefined;

      if (isFileUpload) {
        const validation = validateUploadFiles(
          uploadedFiles.map((f) => ({
            name: f.originalname,
            type: f.mimetype,
            size: f.size,
          }))
        );
        if (!validation.valid) {
          res.status(400).json({ error: validation.error });
          return;
        }
        try {
          cacheKey = generationCacheKey(userId, uploadedFiles, req.generationPreferences!);
          sourcePayload = await extractFromUploadedFiles(uploadedFiles);
        } catch (error) {
          res.status(400).json({ error: error instanceof UploadContentError ? error.message : "This file is invalid or cannot be read." });
          return;
        } finally {
          for (const file of uploadedFiles) file.buffer.fill(0);
        }
        req.db = await readDb();
        if (verifySessionToken(req.cookies?.[COOKIE_NAME], req.db) !== userId) {
          res.status(401).json({ error: "Session expired. Please log in again." });
          return;
        }
      } else {
        const parsedText = pastedTextSchema.safeParse(req.body);
        if (!parsedText.success) {
          res.status(400).json({
            error: parsedText.error.issues[0]?.message ?? "Enter notes to generate from.",
          });
          return;
        }
        sourcePayload = { textParts: [cleanPlainText(parsedText.data.text)] };
      }

      if (!sourcePayload.textParts.some(Boolean) && !sourcePayload.documents?.length) {
        res.status(400).json({ error: "Could not find readable text in the source." });
        return;
      }
      const { data: db, save } = openStudyData(userId, req.db!);
      const now = new Date().toISOString();
      const jobId = `job-${crypto.randomUUID()}`;
      const job = {
        id: jobId,
        userId,
        status: "processing" as const,
        stepMessage: isFileUpload ? "Reading your file..." : "Reading your notes...",
        sourceKind: (isFileUpload ? "file" : "text") as "file" | "text",
        previewResult: null,
        quizPreferences: req.generationPreferences,
        resultSetId: null,
        resultGuideId: null,
        error: null,
        createdAt: now,
        updatedAt: now,
      };

      db.generationJobs.push(job);
      await save();

      res.status(202).json({ jobId });

      void (async () => {
        try {
          const onStage = async (stepMessage: string) => {
            if (!await updateGenerationJob(userId, jobId, { stepMessage })) throw new Error("Generation was cancelled.");
          };
          const cached = cacheKey ? readGenerationCache(userId, cacheKey) : undefined;
          if (cached) {
            await updateGenerationJob(userId, jobId, { status: "done", stepMessage: "Ready to review", ...cached });
            return;
          }
          const { studySource, documents } = await captureStudySource(sourcePayload, onStage);
          const result = await generateStudyMaterials(studySource, req.generationPreferences!, onStage, documents);
          const material = { previewResult: result.preview, generatedTest: result.generatedTest,
            practiceQuizVersion: result.generatedTest ? PRACTICE_QUIZ_VERSION : undefined, studySource };
          if (await updateGenerationJob(userId, jobId, { status: "done", stepMessage: "Ready to review", ...material }) && cacheKey) {
            saveGenerationCache(userId, cacheKey, material);
          }
        } catch (error) {
          await updateGenerationJob(userId, jobId, {
            status: "failed", stepMessage: "Failed",
            error: isGeminiRateLimited(error) ? "Gemini is receiving too many requests. Try again in a moment."
              : error instanceof StudyGenerationError ? error.message : isGeminiUnavailable(error)
              ? "Gemini is busy right now. Wait a moment and try again."
              : "Could not generate study material. Check your source and try again.",
          });
        }
      })().catch(() => console.error("Could not save generation status."));
    })
  );

  app.get("/api/generate/:id", requireAuth, rateLimit("generate-status", 120, "Too many generation status requests.", (req: AuthedRequest) => req.userId!), (req: AuthedRequest, res) => {
    const { data: db } = openStudyData(req.userId!, req.db!);
    const job = db.generationJobs.find(
      (j) => j.id === req.params.id && j.userId === req.userId
    );
    if (!job) {
      res.status(404).json({ error: "Generation job not found." });
      return;
    }
    const { studySource, generatedTest, ...previewJob } = job;
    res.json({ job: previewJob });
  });

  app.post("/api/generate/:id/save", requireAuth, rateLimit("generate-save", 10, "Too many generation saves.", (req: AuthedRequest) => req.userId!), route(async (req: AuthedRequest, res) => {
    const { data: db, save } = openStudyData(req.userId!, req.db!);
    const job = db.generationJobs.find(
      (j) => j.id === req.params.id && j.userId === req.userId
    );
    if (!job) {
      res.status(404).json({ error: "Generation job not found." });
      return;
    }
    if (job.status !== "done") {
      res.status(409).json({ error: "Wait for generation to finish before saving." });
      return;
    }
    if (job.resultSetId && job.resultGuideId) {
      if (!db.studySets.some((set) => set.id === job.resultSetId)) {
        res.status(409).json({ error: "The set from this generation was deleted. Generate again to create a new one." });
        return;
      }
      res.json({ setId: job.resultSetId, guideId: job.resultGuideId });
      return;
    }

    const parsed = saveGeneratedResultSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid generated content" });
      return;
    }

    const now = new Date().toISOString();
    const setId = `set-${crypto.randomUUID()}`;
    const guideId = `guide-${crypto.randomUUID()}`;
    const cleanTitle = cleanPlainText(parsed.data.title);
    const submittedCards = parsed.data.cards ?? job.previewResult?.cards ?? [];
    const validCards = new Map<string, (typeof submittedCards)[number]>();
    for (const card of submittedCards) {
      if (addGeneratedCard(validCards, card)) {
        res.status(400).json({ error: "Every flashcard needs a meaningful definition and a unique term. Edit or remove incomplete or repeated cards, or generate again." });
        return;
      }
    }
    const cards = [...validCards.values()];
    if (!cards.length) {
      res.status(400).json({ error: "Keep at least one flashcard with a meaningful definition." });
      return;
    }

    db.studySets.push({
      id: setId,
      userId: req.userId!,
      folderId: null,
      title: cleanTitle,
      sourceType: "ai",
      studySource: job.studySource,
      coverage: job.previewResult?.coverage,
      generatedTest: parsed.data.cards ? undefined : job.generatedTest,
      practiceQuizVersion: parsed.data.cards ? undefined : job.practiceQuizVersion,
      quizPreferences: job.quizPreferences,
      createdAt: now,
      updatedAt: now,
    });

    db.cards.push(
      ...cards.map((c, idx) => ({
        id: `card-${crypto.randomUUID()}`,
        setId,
        term: cleanPlainText(c.term),
        definition: cleanPlainText(c.definition),
        sourceGroup: c.sourceGroup,
        position: idx,
        isStarred: false,
        masteryStatus: "new" as const,
      }))
    );

    db.studyGuides.push({
      id: guideId,
      userId: req.userId!,
      setId,
      title: `${cleanTitle} Study Guide`,
      content: {
        summary: cleanPlainText(parsed.data.study_guide.summary),
        key_concepts: parsed.data.study_guide.key_concepts.map((kc) => ({
          heading: cleanPlainText(kc.heading),
          bullets: kc.bullets.map((b) => cleanPlainText(b)),
        })),
        important_terms: parsed.data.study_guide.important_terms.map((t) => cleanPlainText(t)),
      },
      createdAt: now,
      updatedAt: now,
    });

    job.resultSetId = setId;
    job.resultGuideId = guideId;
    delete job.studySource;
    delete job.generatedTest;
    job.previewResult = null;
    job.updatedAt = now;
    await save();

    res.status(201).json({ setId, guideId });
  }));

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) { next(error); return; }
    if (error instanceof AssessmentError || error instanceof WalletError || error instanceof StoreConflict) {
      res.status(error instanceof StoreConflict ? 409 : error.status).json({ error: error.message });
      return;
    }
    const status = (error as { status?: number } | null)?.status;
    if (status === 400 || status === 413) {
      res.status(status).json({ error: status === 413 ? "Request is too large." : "Invalid request." });
      return;
    }
    res.status(500).json({ error: "Something went wrong. Please try again." });
  });
  return app;
}

async function startServer() {
  if (process.env.NODE_ENV === "production" && (process.env.SESSION_SECRET?.trim().length ?? 0) < 32) {
    throw new Error("Production requires a SESSION_SECRET of at least 32 characters.");
  }
  await initializeStorage();
  const app = createApiApp();
  // --- Vite / Static Frontend ---
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    // Vite content hashes allow immutable caching and build-time compression.
    app.get(/^\/assets\/([\w.-]+-[\w-]+\.(?:js|css))$/, (req, res, next) => {
      const asset = req.params[0];
      const file = path.join(distDir, "assets", asset);
      res.vary("Accept-Encoding");
      const encodings = ["br", "gzip"].filter(encoding => fs.existsSync(`${file}.${encoding === "br" ? "br" : "gz"}`));
      const encoding = req.acceptsEncodings(...encodings, "identity");
      if (encoding !== "br" && encoding !== "gzip") return next();
      res.type(asset.endsWith(".js") ? "application/javascript" : "text/css");
      res.set("Content-Encoding", encoding);
      res.set("Cache-Control", "public, max-age=31536000, immutable");
      res.sendFile(`${file}.${encoding === "br" ? "br" : "gz"}`);
    });
    app.use(express.static(distDir, { setHeaders(res, file) {
      if (file.startsWith(path.join(distDir, "assets") + path.sep) && /-[\w-]+\.(?:js|css)$/.test(file))
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    } }));
    app.use("/api", (_req, res) => {
      res.status(404).json({ error: "API route not found." });
    });
    app.get("*", (_req, res) => {
      const knownPage = /^\/(?:$|login\/?$|signup\/?$|privacy\/?$|terms\/?$|cookies\/?$|library\/?$|practice-test\/?$|games\/?$|mock-test\/?$|discover\/(?:users|flashcards|practice|mock)\/[^/]+\/?$|profile\/?$|settings\/?$|help\/?$|notifications\/?$|admin\/?$|study-groups(?:\/[^/]+)?\/?$|sets\/new\/?$|sets\/[^/]+(?:\/(?:edit|match|sprint))?\/?$|guides\/[^/]+\/?$|folders\/[^/]+\/?$)/.test(_req.path);
      res.status(knownPage ? 200 : 404).sendFile(path.join(distDir, "index.html"));
    });
  }

  const port = 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`NoteDeck server running on http://localhost:${port}`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) startServer().catch((error: unknown) => {
  const code = error instanceof Error && "code" in error && typeof error.code === "string" &&
    /^[A-Z0-9_]{3,40}$/.test(error.code) ? error.code : null;
  console.error(`NoteDeck failed to start${code ? ` (${code})` : ""}. Check the server environment and database setup.`);
  process.exit(1);
});
