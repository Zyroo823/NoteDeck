import crypto from "node:crypto";
import { z } from "zod";

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const bucket = "notedeck-avatars";

function imageType(buffer: Buffer) {
  if (buffer.length >= 4 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (buffer.length >= 24 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && buffer.toString("ascii", 12, 16) === "IHDR") return "image/png";
  if (buffer.length >= 20 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" &&
    ["VP8 ", "VP8L", "VP8X"].includes(buffer.toString("ascii", 12, 16))) return "image/webp";
}

export const avatarFileSchema = z.object({
  mimetype: z.enum(["image/jpeg", "image/png", "image/webp"]),
  size: z.number().int().positive().max(MAX_AVATAR_BYTES),
  buffer: z.instanceof(Buffer),
}).refine(file => file.buffer.length === file.size && imageType(file.buffer) === file.mimetype,
  "Choose a valid JPG, PNG, or WebP image.");

function storageConfig() {
  const url = new URL(process.env.SUPABASE_URL ?? "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (url.protocol !== "https:" || !key) throw new Error("Avatar storage is not configured.");
  return { base: `${url.origin}/storage/v1/object`, headers: { apikey: key, Authorization: `Bearer ${key}` } };
}

export function avatarBucketConfigured() {
  try { storageConfig(); return true; } catch { return false; }
}

export function avatarObjectName(url: string | undefined) {
  const name = url?.split("/").at(-1);
  return name && /^[\da-f-]{36}\.(jpg|png|webp)$/.test(name) ? name : undefined;
}

export function avatarImageUrl(url: string | undefined) {
  const name = avatarObjectName(url);
  return name ? `/api/profile/avatar/${name}` : undefined;
}

export async function uploadAvatar(file: z.infer<typeof avatarFileSchema>) {
  const { base, headers } = storageConfig();
  const extension = file.mimetype === "image/jpeg" ? "jpg" : file.mimetype.slice(6);
  const path = `${crypto.randomUUID()}.${extension}`;
  const response = await fetch(`${base}/${bucket}/${path}`, {
    method: "POST", headers: { ...headers, "Content-Type": file.mimetype, "Cache-Control": "max-age=60" },
    body: new Uint8Array(file.buffer), signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error("Could not upload profile photo.");
  return `${base}/authenticated/${bucket}/${path}`;
}

export async function downloadAvatar(name: string) {
  const { base, headers } = storageConfig();
  return fetch(`${base}/authenticated/${bucket}/${name}`, { headers, signal: AbortSignal.timeout(10_000) });
}

export async function cleanupAvatar(url: string | undefined) {
  if (!url) return;
  try {
    const { base, headers } = storageConfig();
    const name = avatarObjectName(url);
    if (!name || url !== `${base}/authenticated/${bucket}/${name}`) return;
    const response = await fetch(`${base}/${bucket}`, {
      method: "DELETE", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: [name] }), signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error();
  } catch {
    console.error("Profile photo cleanup failed.");
  }
}
