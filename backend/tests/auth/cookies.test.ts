import { describe, expect, it } from "vitest";
import type { Request, Response } from "express";
import {
  clearRefreshTokenCookie,
  getRefreshTokenFromRequest,
  parseCookies,
  setRefreshTokenCookie,
} from "../../src/auth/cookies.js";

function fakeRequest(cookie?: string): Request {
  return { headers: cookie === undefined ? {} : { cookie } } as unknown as Request;
}

function fakeResponse() {
  const headers: Record<string, unknown> = {};
  const res = {
    getHeader: (name: string) => headers[name],
    setHeader: (name: string, value: unknown) => {
      headers[name] = value;
    },
  };
  return { res: res as unknown as Response, headers };
}

describe("cookie helpers", () => {
  it("parses cookies", () => {
    expect(parseCookies(fakeRequest("a=1; b=2; c="))).toEqual({ a: "1", b: "2", c: "" });
    expect(parseCookies(fakeRequest())).toEqual({});
  });

  it("extracts the refresh token from the request cookie", () => {
    expect(getRefreshTokenFromRequest(fakeRequest("rey_fashion_refresh_token=abc"))).toBe("abc");
    expect(getRefreshTokenFromRequest(fakeRequest())).toBeUndefined();
  });

  it("sets an HttpOnly, SameSite=Strict cookie scoped to the auth path", () => {
    const { res, headers } = fakeResponse();
    setRefreshTokenCookie(res, "tok");
    const raw = headers["Set-Cookie"];
    const setCookie = Array.isArray(raw) ? raw : [raw as string];
    expect(setCookie.length).toBe(1);
    expect(setCookie[0]).toContain("HttpOnly");
    expect(setCookie[0]).toContain("SameSite=Strict");
    expect(setCookie[0]).toContain("Path=/api/v1/auth");
    expect(setCookie[0]).toContain("Max-Age=");
  });

  it("clears the refresh token cookie", () => {
    const { res, headers } = fakeResponse();
    clearRefreshTokenCookie(res);
    const raw = headers["Set-Cookie"];
    const setCookie = Array.isArray(raw) ? raw : [raw as string];
    expect(setCookie[0]).toContain("Max-Age=0");
    expect(setCookie[0]).toContain("HttpOnly");
  });
});
