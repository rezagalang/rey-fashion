import { describe, expect, it } from "vitest";
import { loginSchema, registerSchema } from "../../src/auth/validators.js";
import { validatePasswordByteLimit, validatePasswordStrength } from "../../src/auth/validators.js";

describe("auth validators", () => {
  it("normalizes and trims emails", () => {
    const parsed = registerSchema.safeParse({ email: "  Foo@Example.COM ", password: "Passw0rd!", name: " Foo " });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.email).toBe("foo@example.com");
      expect(parsed.data.name).toBe("Foo");
    }
  });

  it("rejects invalid emails", () => {
    expect(registerSchema.safeParse({ email: "not-an-email", password: "Passw0rd!", name: "A" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b", password: "x" }).success).toBe(false);
  });

  it("enforces password strength rules", () => {
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
    expect(validatePasswordStrength("aa1!aaaa")).not.toBeNull();
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
    expect(validatePasswordStrength("Aa1!aaaa")).toBeNull();
  });

  it("enforces the 72-byte password limit using utf-8 byte length", () => {
    expect(validatePasswordByteLimit("Aa1!" + "a".repeat(67))).toBeNull();
    expect(validatePasswordByteLimit("Aa1!" + "a".repeat(69))).toBe("Password must not exceed 72 bytes");
  });
});
