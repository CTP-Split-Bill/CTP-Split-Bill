// Seals the group token so the owner's screen can show the same link again
// (ADR-0021). Lookup never uses this: anonymous routes match the hash.
// AES-256-GCM, a fresh 12-byte IV per token, the receipt id as additional
// data, and a key derived by HKDF-SHA256 from AUTH_SECRET.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1.";
const INFO = "split-bill/group-link/v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

// Null without AUTH_SECRET: no link is stored, and the screen offers a new one.
function key(): Buffer | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), INFO, 32));
}

export function sealGroupToken(token: string, receiptId: string): string | null {
  const k = key();
  if (!k) return null;
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  cipher.setAAD(Buffer.from(receiptId));
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return VERSION + Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64url");
}

// Null for anything that doesn't open: another version, another key, another
// receipt, or a damaged value.
export function openGroupToken(sealed: string, receiptId: string): string | null {
  const k = key();
  if (!k || !sealed.startsWith(VERSION)) return null;
  const raw = Buffer.from(sealed.slice(VERSION.length), "base64url");
  if (raw.length <= IV_BYTES + TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", k, raw.subarray(0, IV_BYTES));
    decipher.setAAD(Buffer.from(receiptId));
    decipher.setAuthTag(raw.subarray(raw.length - TAG_BYTES));
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES, raw.length - TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
