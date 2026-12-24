import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { ouraSignature, safeEqual, seal, unseal, webhookVerificationToken } from "@/lib/crypto";

describe("token encryption", () => {
  it("round-trips and never repeats ciphertext", () => {
    const a = seal("secret-token"), b = seal("secret-token");
    expect(a).not.toBe(b);
    expect(a).not.toContain("secret-token");
    expect(unseal(a)).toBe("secret-token");
  });
  it("rejects tampering", () => {
    const buf = Buffer.from(seal("secret-token"), "base64url");
    buf[buf.length - 1] ^= 1;
    expect(() => unseal(buf.toString("base64url"))).toThrow();
  });
});

describe("webhooks", () => {
  it("signs the way Oura documents: HMAC-SHA256(secret, timestamp + body), upper-case hex", () => {
    const expected = createHmac("sha256", "shh").update('1700000000{"a":1}').digest("hex").toUpperCase();
    expect(ouraSignature("shh", "1700000000", '{"a":1}')).toBe(expected);
  });
  it("derives a stable verification token", () => {
    expect(webhookVerificationToken()).toBe(webhookVerificationToken());
    expect(webhookVerificationToken()).toMatch(/^[0-9a-f]{40}$/);
  });
  it("compares without leaking length mismatches as errors", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
  });
});
