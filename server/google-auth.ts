import crypto from "node:crypto";
import type { Express, Response } from "express";
import { CodeChallengeMethod, OAuth2Client, type TokenPayload } from "google-auth-library";
import { cleanPlainText } from "../src/lib/studyLogic";
import { TERMS_VERSION } from "../src/lib/legal";
import { readDb, verifySessionToken, writeDb, type DatabaseState, type UserRecord } from "./store";
import { rateLimit } from "./rate-limit";
import { DELETION_COOKIE, PASSWORD_PROOF_COOKIE, SESSION_COOKIE, hashSession, issueAccountProof, logSettingsEvent, route } from "./security";

const AUTH_PATH = "/api/auth/google";
const CALLBACK_PATH = `${AUTH_PATH}/callback`;
const OAUTH_COOKIE = "notedeck_google_login";
const FLOW_DURATION_MS = 10 * 60 * 1000;
type GoogleIntent = "login" | "signup" | "delete" | "set-password";

function confirmationFor(intent: unknown) {
  if (intent === "delete") return { cookie: DELETION_COOKIE, query: "confirmGoogle" };
  if (intent === "set-password") return { cookie: PASSWORD_PROOF_COOKIE, query: "passwordGoogle" };
  return null;
}

export function bootstrapVerifiedAdmin(db: DatabaseState, user: UserRecord, verifiedEmail: string, configuredEmail: string | undefined): boolean {
  const targetEmail = configuredEmail?.trim().toLowerCase();
  if (!targetEmail || verifiedEmail !== targetEmail || user.email.toLowerCase() !== verifiedEmail ||
      !user.googleSubject || user.suspended || user.role === "admin" ||
      db.users.some((record) => record.role === "admin" && !record.suspended)) {
    return false;
  }
  user.role = "admin";
  return true;
}

function getGoogleConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret || (process.env.SESSION_SECRET?.trim().length ?? 0) < 32) {
    return null;
  }

  let redirect: URL;
  try {
    redirect = new URL(
      process.env.GOOGLE_OAUTH_REDIRECT_URI || `http://localhost:3000${CALLBACK_PATH}`
    );
  } catch {
    return null;
  }
  if (redirect.pathname !== CALLBACK_PATH || redirect.search || redirect.hash ||
      redirect.username || redirect.password) {
    return null;
  }
  const secure = redirect.protocol === "https:";
  if (process.env.NODE_ENV === "production" && !secure) return null;
  if (!secure && (redirect.protocol !== "http:" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(redirect.hostname))) {
    return null;
  }
  return { clientId, client: new OAuth2Client(clientId, clientSecret, redirect.href), secure };
}

export function registerGoogleAuth(
  app: Express,
  setSessionCookie: (res: Response, user: UserRecord, secure: boolean) => void
): void {
  const config = getGoogleConfig();
  const cookieOptions = {
    httpOnly: true,
    secure: config?.secure ?? false,
    sameSite: "lax" as const,
    path: AUTH_PATH,
  };

  function startGoogleFlow(res: Response, intent: GoogleIntent, account?: { userId: string; sessionHash: string }): string | null {
    if (!config) return null;

    const state = crypto.randomBytes(32).toString("base64url");
    const nonce = crypto.randomBytes(32).toString("base64url");
    const verifier = crypto.randomBytes(32).toString("base64url");
    const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
    const termsAcceptedAt = account ? undefined : new Date().toISOString();
    res.cookie(
      OAUTH_COOKIE,
      { state, nonce, verifier, intent, termsAcceptedAt, account, expiresAt: Date.now() + FLOW_DURATION_MS },
      { ...cookieOptions, signed: true, maxAge: FLOW_DURATION_MS }
    );
    return config.client.generateAuthUrl({
      scope: ["openid", "email", "profile"],
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: CodeChallengeMethod.S256,
      prompt: "select_account",
    });
  }

  app.get(AUTH_PATH, rateLimit("google-start", 10, "Too many Gmail sign-in attempts. Try again shortly."), (req, res) => {
    res.set("Cache-Control", "no-store");
    // Start account-capable flows from the button beside the consent notice.
    const page = req.query.intent === "signup" ? "/signup" : "/login";
    res.redirect(config ? page : `${page}?google=unavailable`);
  });

  app.post(AUTH_PATH, rateLimit("google-start", 10, "Too many Gmail sign-in attempts. Try again shortly."), route(async (req, res) => {
    res.set("Cache-Control", "no-store");
    const requestedIntent = req.body?.intent;
    const intent: GoogleIntent = requestedIntent === "signup" || requestedIntent === "delete" || requestedIntent === "set-password"
      ? requestedIntent : "login";
    if (!config) {
      res.status(503).json({ error: "Gmail sign-in is not set up yet." });
      return;
    }

    let account: { userId: string; sessionHash: string } | undefined;
    if (confirmationFor(intent)) {
      const token = req.cookies?.[SESSION_COOKIE];
      const db = await readDb();
      const userId = verifySessionToken(token, db);
      const user = db.users.find((record) => record.id === userId);
      if (typeof token !== "string" || !user?.googleSubject) {
        if (user) logSettingsEvent("google_confirmation_failed", user.id);
        res.status(403).json({ error: "Sign in to an account with Google linked first." });
        return;
      }
      if (intent === "set-password" && user.passwordHash) {
        res.status(409).json({ error: "A NoteDeck password is already set." });
        return;
      }
      account = { userId: user.id, sessionHash: hashSession(token) };
    }
    const authorizationUrl = startGoogleFlow(res, intent, account);
    if (!authorizationUrl) {
      res.status(503).json({ error: "Gmail sign-in is not available." });
      return;
    }
    res.json({ authorizationUrl });
  }));

  app.get(CALLBACK_PATH, rateLimit("google-callback", 25, "Too many Gmail sign-in attempts. Try again shortly."), async (req, res) => {
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    const flow = req.signedCookies[OAUTH_COOKIE];
    const confirmation = confirmationFor(flow?.intent);
    const failureLocation = (reason: string) => {
      if (!confirmation) return `/login?google=${reason}`;
      if (typeof flow.account?.userId === "string") logSettingsEvent("google_confirmation_failed", flow.account.userId);
      return `/settings?${confirmation.query}=failed`;
    };
    res.clearCookie(OAUTH_COOKIE, cookieOptions);
    let callbackPhase = "token exchange";

    if (!config || !flow || typeof flow.state !== "string" || flow.state !== req.query.state ||
        typeof flow.expiresAt !== "number" || Date.now() >= flow.expiresAt ||
        typeof flow.verifier !== "string" || typeof flow.nonce !== "string" ||
        (!confirmation && (typeof flow.termsAcceptedAt !== "string" ||
          (flow.intent !== "login" && flow.intent !== "signup")))) {
      res.redirect(failureLocation("expired"));
      return;
    }
    if (req.query.error === "access_denied") {
      res.redirect(failureLocation("cancelled"));
      return;
    }
    if (typeof req.query.code !== "string" || !req.query.code) {
      res.redirect(failureLocation("failed"));
      return;
    }

    try {
      const { tokens } = await config.client.getToken({
        code: req.query.code,
        codeVerifier: flow.verifier,
      });
      if (!tokens.id_token) {
        res.redirect(failureLocation("failed"));
        return;
      }
      callbackPhase = "identity verification";
      const ticket = await config.client.verifyIdToken({
        idToken: tokens.id_token,
        audience: config.clientId,
      });
      const identity = ticket.getPayload() as (TokenPayload & { nonce?: string }) | undefined;
      if (!identity?.sub || identity.nonce !== flow.nonce) {
        res.redirect(failureLocation("failed"));
        return;
      }

      const email = identity.email?.toLowerCase();
      if (!identity.email_verified || !email || !/@(?:gmail|googlemail)\.com$/.test(email)) {
        res.redirect(failureLocation("gmail-required"));
        return;
      }

      callbackPhase = "account lookup";
      const db = await readDb();
      if (confirmation) {
        const token = req.cookies?.[SESSION_COOKIE];
        const userId = verifySessionToken(token, db);
        const user = db.users.find((record) => record.id === userId);
        if (!user || user.id !== flow.account?.userId || typeof token !== "string" ||
            hashSession(token) !== flow.account?.sessionHash || user.googleSubject !== identity.sub ||
            (flow.intent === "set-password" && user.passwordHash)) {
          res.redirect(failureLocation("failed"));
          return;
        }
        issueAccountProof(res, confirmation.cookie, user.id, token, config.secure);
        res.redirect(`/settings?${confirmation.query}=ready`);
        return;
      }

      let changed = false;
      let user = db.users.find((record) => record.googleSubject === identity.sub);
      if (!user) {
        const existing = db.users.find((record) => record.email.toLowerCase() === email);
        if (existing) {
          if (existing.suspended) {
            res.redirect("/login?google=suspended");
            return;
          }
          if (existing.googleSubject) {
            res.redirect("/login?google=existing");
            return;
          }
          existing.googleSubject = identity.sub;
          changed = true;
          user = existing;
        } else {
          const name = cleanPlainText(identity.name ?? "").slice(0, 60);
          user = {
            id: `user-${crypto.randomUUID()}`,
            name: name || email.split("@")[0],
            email,
            googleSubject: identity.sub,
            termsAcceptedAt: flow.termsAcceptedAt,
            termsVersion: TERMS_VERSION,
            createdAt: new Date().toISOString(),
          } satisfies UserRecord;
          db.users.push(user);
          changed = true;
        }
      }

      if (user.suspended) {
        res.redirect("/login?google=suspended");
        return;
      }
      if (bootstrapVerifiedAdmin(db, user, email, process.env.BOOTSTRAP_ADMIN_EMAIL)) changed = true;
      if (changed) {
        callbackPhase = "account save";
        await writeDb(db);
      }
      setSessionCookie(res, user, config.secure);
      res.redirect("/");
    } catch (error) {
      const failure = error && typeof error === "object" ? error as {
        name?: unknown;
        code?: unknown;
        response?: { status?: unknown; data?: { error?: unknown } };
      } : {};
      const errorCode = typeof failure.code === "string" && /^[A-Z0-9_.-]{1,64}$/i.test(failure.code)
        ? failure.code : undefined;
      const status = typeof failure.response?.status === "number" &&
          Number.isInteger(failure.response.status) && failure.response.status >= 100 && failure.response.status <= 599
        ? failure.response.status : undefined;
      console.error("[Google OAuth] Callback failed", {
        phase: callbackPhase,
        name: typeof failure.name === "string" ? failure.name : "UnknownError",
        ...(errorCode ? { code: errorCode } : {}),
        ...(status ? { status } : {}),
      });
      const providerError = failure.response?.data?.error;
      if (!confirmation && callbackPhase === "token exchange" && typeof providerError === "string" &&
          ["invalid_client", "unauthorized_client", "invalid_grant"].includes(providerError)) {
        res.redirect(failureLocation(providerError));
        return;
      }
      res.redirect(failureLocation(callbackPhase === "token exchange" ? "token-error" : callbackPhase === "identity verification" ? "identity-error" : "account-error"));
    }
  });
}

