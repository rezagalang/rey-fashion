import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { authTokenConfig, jwtConfig } from "../config/env.js";

export interface AccessTokenPayload {
  sub: string;
  jti: string;
  iat: number;
  exp: number;
}

export function signAccessToken(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign(
    {
      sub: userId,
      jti: randomUUID(),
      iat: now,
      exp: now + authTokenConfig.accessTokenTtlSeconds,
    },
    jwtConfig.accessSecret,
    {
      algorithm: "HS256",
      issuer: jwtConfig.issuer,
      audience: jwtConfig.audience,
    },
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const payload = jwt.verify(token, jwtConfig.accessSecret, {
    algorithms: ["HS256"],
    issuer: jwtConfig.issuer,
    audience: jwtConfig.audience,
  });

  if (typeof payload === "string") {
    throw new Error("Invalid access token payload");
  }

  return payload as AccessTokenPayload;
}
