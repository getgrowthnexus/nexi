import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGO = "aes-256-gcm";
const IV_LEN = 12;
const TAG_LEN = 16;

/** No usable NEXI_ENCRYPTION_KEY: features that store tokens refuse; the rest of Nexi runs. */
export class SecretKeyMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SecretKeyMissingError";
  }
}

function key(): Buffer {
  const raw = process.env.NEXI_ENCRYPTION_KEY;
  if (!raw) throw new SecretKeyMissingError("NEXI_ENCRYPTION_KEY is not set");
  const k = Buffer.from(raw, "base64");
  if (k.length !== 32) throw new SecretKeyMissingError("NEXI_ENCRYPTION_KEY must be 32 bytes (base64)");
  return k;
}

/** Encrypts with AES-256-GCM. Output: base64(iv | tag | ciphertext). */
export function encrypt(plain: string): string {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key(), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function decrypt(enc: string): string {
  const buf = Buffer.from(enc, "base64");
  const iv = buf.subarray(0, IV_LEN);
  const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
  const body = buf.subarray(IV_LEN + TAG_LEN);
  const decipher = createDecipheriv(ALGO, key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
