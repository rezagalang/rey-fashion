import type { Request, Response } from "express";
import { authTokenConfig, env } from "../config/env.js";

export const REFRESH_TOKEN_COOKIE = "rey_fashion_refresh_token";
export const AUTH_COOKIE_PATH = "/api/v1/auth";

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (typeof header !== "string" || header === "") {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) {
      continue;
    }
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key !== "") {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function getRefreshTokenFromRequest(req: Request): string | undefined {
  const cookies = parseCookies(req);
  return cookies[REFRESH_TOKEN_COOKIE];
}

function cookieAttributes(): string[] {
  const attributes = ["HttpOnly", "SameSite=Strict", `Path=${AUTH_COOKIE_PATH}`];
  if (env.COOKIE_SECURE) {
    attributes.push("Secure");
  }
  return attributes;
}

function appendSetCookie(res: Response, cookie: string): void {
  const existing = res.getHeader("Set-Cookie");
  if (existing === undefined) {
    res.setHeader("Set-Cookie", cookie);
    return;
  }
  const list: string[] = Array.isArray(existing)
    ? existing.filter((value): value is string => typeof value === "string")
    : [existing as string];
  list.push(cookie);
  res.setHeader("Set-Cookie", list);
}

export function setRefreshTokenCookie(res: Response, token: string): void {
  const maxAgeSeconds = authTokenConfig.refreshTokenTtlSeconds;
  const attributes = cookieAttributes().join("; ");
  const setCookie = [
    `${REFRESH_TOKEN_COOKIE}=${token}`,
    attributes,
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${new Date(Date.now() + maxAgeSeconds * 1000).toUTCString()}`,
  ].join("; ");
  appendSetCookie(res, setCookie);
}

export function clearRefreshTokenCookie(res: Response): void {
  const attributes = cookieAttributes().join("; ");
  const setCookie = [
    `${REFRESH_TOKEN_COOKIE}=`,
    attributes,
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
  ].join("; ");
  appendSetCookie(res, setCookie);
}
