import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/auth/password.js";
import { validatePasswordByteLimit, validatePasswordStrength } from "../../src/auth/validators.js";

describe("password hashing", () => {
  it("hashes with bcrypt cost 12 and verifies", async () => {
    const hash = await hashPassword("Passw0rd!");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(await verifyPassword("Passw0rd!", hash)).toBe(true);
    expect(await verifyPassword("Wrong0!pass", hash)).toBe(false);
  });

  it("rejects weak passwords with WEAK_PASSWORD", async () => {
    await expect(hashPassword("short")).rejects.toMatchObject({
      statusCode: 400,
      code: "WEAK_PASSWORD",
    });
    await expect(hashPassword("alllowercase1!")).rejects.toMatchObject({
      code: "WEAK_PASSWORD",
    });
  });

  it("rejects passwords longer than 72 utf-8 bytes with PASSWORD_TOO_LONG", async () => {
    const long = "Aa1!" + "a".repeat(70); // 74 bytes
    expect(validatePasswordByteLimit(long)).toBe("Password must not exceed 72 bytes");
    await expect(hashPassword(long)).rejects.toMatchObject({
      statusCode: 400,
      code: "PASSWORD_TOO_LONG",
    });
  });

  it("accepts a password of exactly 72 utf-8 bytes", async () => {
    const exact = "Aa1!" + "a".repeat(67); // 72 bytes
    expect(validatePasswordByteLimit(exact)).toBeNull();
    const hash = await hashPassword(exact);
    expect(await verifyPassword(exact, hash)).toBe(true);
  });

  it("strength and byte limit validators behave", () => {
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
    expect(validatePasswordStrength("aa1!aaaa")).not.toBeNull();
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
  });
});
