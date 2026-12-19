import crypto from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";

export const SESSION_COOKIE = "notedeck_session";
export const DELETION_COOKIE = "notedeck_delete_proof";
export const PASSWORD_PROOF_COOKIE = "notedeck_password_proof";
export const GOOGLE_PROOF_MS = 5 * 60 * 1000;

export function route<T extends Request>(handler: (req: T, res: Response, next: NextFunction) => unknown): RequestHandler {
  return (req, res, next) => {
    Promise.resolve().then(() => handler(req as T, res, next)).catch(next);
  };
}

export function setSecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  const production = process.env.NODE_ENV === "production";
  res.set({
    "Content-Security-Policy": [
      "default-src 'self'",
      production ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https://i.ytimg.com",
      "frame-src https://www.youtube-nocookie.com",
      production ? "connect-src 'self'" : "connect-src 'self' ws: wss:",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  if (production) res.set("Strict-Transport-Security", "max-age=31536000");
  next();
}

export function requireSameOrigin(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    next();
    return;
  }
  const origin = req.get("origin");
  const host = req.get("host");
  const production = process.env.NODE_ENV === "production";
  if (host && origin && req.get("sec-fetch-site") !== "cross-site" &&
      (origin === `https://${host}` || (!production && origin === `http://${host}`))) {
    next();
    return;
  }
  res.status(403).json({ error: "Invalid request origin." });
}

export function hashSession(token: string): string {
  return crypto.createHash("sha256").update(token).digest("base64url");
}

export function accountProofTimeLeft(req: Request, userId: string, cookieName: string): number {
  const proof = req.signedCookies?.[cookieName];
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string" || proof?.userId !== userId || proof.sessionHash !== hashSession(token) ||
      typeof proof.expiresAt !== "number" || !Number.isFinite(proof.expiresAt)) return 0;
  return Math.max(0, proof.expiresAt - Date.now());
}

export function issueAccountProof(res: Response, cookieName: string, userId: string, sessionToken: string, secure: boolean) {
  res.cookie(cookieName, {
    userId, sessionHash: hashSession(sessionToken), expiresAt: Date.now() + GOOGLE_PROOF_MS,
  }, { httpOnly: true, secure, sameSite: "lax", path: "/api/account", signed: true, maxAge: GOOGLE_PROOF_MS });
}

export function logSettingsEvent(event: string, userId: string) {
  console.info(JSON.stringify({ event, userId }));
}
