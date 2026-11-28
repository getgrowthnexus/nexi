import { randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt, SecretKeyMissingError } from "./crypto";

beforeAll(() => {
  process.env.NEXI_ENCRYPTION_KEY = randomBytes(32).toString("base64");
});

describe("secret encryption", () => {
  it("encrypt/decrypt round-trips", () => {
    const enc = encrypt("ghp_secret_token");
    expect(enc).not.toContain("ghp_secret_token");
    expect(decrypt(enc)).toBe("ghp_secret_token");
  });

  it("decrypt fails on tampered ciphertext", () => {
    const enc = encrypt("hello");
    const buf = Buffer.from(enc, "base64");
    buf[buf.length - 1] = buf[buf.length - 1]! ^ 0xff;
    expect(() => decrypt(buf.toString("base64"))).toThrow();
  });

  it("rejects a key that is not 32 bytes", () => {
    process.env.NEXI_ENCRYPTION_KEY = randomBytes(16).toString("base64");
    expect(() => encrypt("x")).toThrow(/32 bytes/);
    process.env.NEXI_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  });
  it("no key gives SecretKeyMissingError, so token features can refuse clearly", () => {
    const saved = process.env.NEXI_ENCRYPTION_KEY;
    delete process.env.NEXI_ENCRYPTION_KEY;
    expect(() => encrypt("x")).toThrow(SecretKeyMissingError);
    process.env.NEXI_ENCRYPTION_KEY = saved;
  });

  it("two encryptions of the same token differ", () => {
    expect(encrypt("same")).not.toBe(encrypt("same"));
  });
});
