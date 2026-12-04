import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * ENCRYPTION_KEY may be 32 random bytes in base64 (used as-is), or any long random string
 * (e.g. from a password generator; at least 32 characters), which is hashed to a 256-bit key.
 */
export function getKey(raw: string | undefined = process.env.ENCRYPTION_KEY): Buffer {
  const value = raw?.trim();
  if (!value) throw new Error("ENCRYPTION_KEY is not set");
  if (/^[A-Za-z0-9+/]{43}=$/.test(value)) return Buffer.from(value, "base64");
  if (value.length < 32) throw new Error("ENCRYPTION_KEY must be at least 32 characters long");
  return createHash("sha256").update(`seit-notes:encryption-key:${value}`).digest();
}

/** AES-256-GCM. Output: "v1:<iv b64>:<tag b64>:<ciphertext b64>" */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64"), tag.toString("base64"), ct.toString("base64")].join(":");
}

export function decryptSecret(payload: string): string {
  const [v, ivB64, tagB64, ctB64] = payload.split(":");
  if (v !== "v1" || !ivB64 || !tagB64 || ctB64 === undefined) throw new Error("Bad ciphertext format");
  const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
}

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** URL-safe random token with `bytes` bytes of entropy. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
