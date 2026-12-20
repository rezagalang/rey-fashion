import { describe, expect, it } from "vitest";
import jwt from "jsonwebtoken";
import { signAccessToken, verifyAccessToken } from "../../src/auth/jwt.js";
import { jwtConfig } from "../../src/config/env.js";

describe("access token", () => {
  it("signs and verifies with minimal claims", () => {
    const token = signAccessToken("user-1");
    const payload = verifyAccessToken(token);
    expect(payload.sub).toBe("user-1");
    expect(typeof payload.jti).toBe("string");
    expect(typeof payload.iat).toBe("number");
    expect(typeof payload.exp).toBe("number");
    expect(payload.exp).toBeGreaterThan(payload.iat);
    const headerPart = token.split(".")[0] ?? "";
    const header = JSON.parse(Buffer.from(headerPart, "base64url").toString("utf8")) as { alg?: string };
    expect(header.alg).toBe("HS256");
  });

  it("rejects tokens signed with a different secret", () => {
    const wrong = jwt.sign({ sub: "u", jti: "j", iat: 1, exp: 9999999999 }, "wrong-secret", {
      algorithm: "HS256",
      issuer: jwtConfig.issuer,
      audience: jwtConfig.audience,
    });
    expect(() => verifyAccessToken(wrong)).toThrow();
  });

  it("rejects alg=none tokens", () => {
    const b64 = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    const header = b64({ alg: "none", typ: "JWT" });
    const body = b64({ sub: "u", jti: "j", iat: 1, exp: 9999999999 });
    expect(() => verifyAccessToken(`${header}.${body}.`)).toThrow();
  });

  it("rejects tokens with wrong issuer or audience", () => {
    const wrongIssuer = jwt.sign(
      { sub: "u", jti: "j", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 },
      jwtConfig.accessSecret,
      { algorithm: "HS256", issuer: "evil-issuer", audience: jwtConfig.audience },
    );
    expect(() => verifyAccessToken(wrongIssuer)).toThrow();

    const wrongAudience = jwt.sign(
      { sub: "u", jti: "j", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 60 },
      jwtConfig.accessSecret,
      { algorithm: "HS256", issuer: jwtConfig.issuer, audience: "evil-audience" },
    );
    expect(() => verifyAccessToken(wrongAudience)).toThrow();
  });
});

describe("access token expiration", () => {
  it("rejects expired tokens", () => {
    const expired = jwt.sign(
      { sub: "u", jti: "j", iat: 1, exp: 1 },
      jwtConfig.accessSecret,
      { algorithm: "HS256", issuer: jwtConfig.issuer, audience: jwtConfig.audience },
    );
    expect(() => verifyAccessToken(expired)).toThrow();
  });
});
