import "dotenv/config";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../../src/config/prisma.js";
import { app } from "../../src/app.js";
import {
  generateRefreshToken,
  hashRefreshToken,
} from "../../src/auth/refresh-tokens.js";

const DEV_DIRECT_HOST = "ep-long-queen-bixugp0j.c-5.ap-southeast-1.aws.neon.tech";
const DEV_POOLED_HOST = "ep-long-queen-bixugp0j-pooler.c-5.ap-southeast-1.aws.neon.tech";
const SHADOW_DATABASE = "rey_fashion_shadow";
const FORBIDDEN_HOSTS = new Set([
  "ep-ancient-morning-bilznrtg.c-5.ap-southeast-1.aws.neon.tech",
  "ep-ancient-morning-bilznrtg-pooler.c-5.ap-southeast-1.aws.neon.tech",
]);

function parseEnvUrl(name: string): URL | null {
  const value = process.env[name];
  if (!value) return null;
  const url = new URL(value);
  if (FORBIDDEN_HOSTS.has(url.hostname)) {
    throw new Error(`${name} points to production; refusing to run tests`);
  }
  return url;
}

const databaseUrl = parseEnvUrl("DATABASE_URL");
const directUrl = parseEnvUrl("DIRECT_URL");
const shadowUrl = parseEnvUrl("SHADOW_DATABASE_URL");

const isDevelopmentDatabase =
  !!databaseUrl &&
  databaseUrl.hostname === DEV_POOLED_HOST &&
  !!directUrl &&
  directUrl.hostname === DEV_DIRECT_HOST &&
  !!shadowUrl &&
  shadowUrl.hostname === DEV_DIRECT_HOST &&
  shadowUrl.pathname.replace(/^\//, "") === SHADOW_DATABASE;

const describeDb = isDevelopmentDatabase ? describe : describe.skip;

describeDb("authentication integration", () => {
  const emails: string[] = [];

  async function cleanup() {
    if (emails.length > 0) {
      await prisma.user.deleteMany({ where: { email: { in: emails } } });
    }
  }

  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  function uniqueEmail(prefix: string): string {
    return `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
  }

  function extractRefreshCookie(res: request.Response): string {
    const setCookie = res.headers["set-cookie"];
    const list = Array.isArray(setCookie) ? setCookie : [setCookie];
    const match = list.find(
      (value): value is string => typeof value === "string" && value.startsWith("rey_fashion_refresh_token="),
    );
    if (match === undefined) {
      throw new Error("refresh cookie not set");
    }
    return match.split(";")[0];
  }

  function extractRefreshTokenValue(res: request.Response): string {
    const setCookie = res.headers["set-cookie"];
    const list = Array.isArray(setCookie) ? setCookie : [setCookie];
    const match = list.find((v) => typeof v === "string" && v.startsWith("rey_fashion_refresh_token="));
    if (typeof match !== "string") {
      throw new Error("refresh cookie not set");
    }
    return match.split("=")[1]?.split(";")[0] ?? "";
  }

  function registerBody(email: string) {
    return { email, password: "Passw0rd!", name: "Auth Test" };
  }

  it("registers a user as CUSTOMER and rejects duplicate emails case-insensitively", async () => {
    const email = uniqueEmail("reg");
    emails.push(email);

    const first = await request(app).post("/api/v1/auth/register").send(registerBody(email));
    expect(first.status).toBe(201);
    expect(first.body.success).toBe(true);
    expect(first.body.data.user.role).toBe("CUSTOMER");
    expect(JSON.stringify(first.body)).not.toContain("passwordHash");
    expect(JSON.stringify(first.body)).not.toContain("tokenHash");
    expect(JSON.stringify(first.body)).not.toContain("refreshToken");
    expect(first.body).not.toHaveProperty("refreshToken");

    const dup = await request(app).post("/api/v1/auth/register").send(registerBody(email));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("EMAIL_TAKEN");

    const emailUpper = email.toUpperCase();
    const dupUpper = await request(app).post("/api/v1/auth/register").send(registerBody(emailUpper));
    expect(dupUpper.status).toBe(409);
    expect(dupUpper.body.error.code).toBe("EMAIL_TAKEN");
  });

  it("rejects weak passwords", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      email: uniqueEmail("weak"),
      password: "weakpass",
      name: "Weak",
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("WEAK_PASSWORD");
  });

  it("login returns an access token and a refresh cookie, with generic failures", async () => {
    const email = uniqueEmail("login");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));

    const ok = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    expect(ok.status).toBe(200);
    expect(typeof ok.body.data.accessToken).toBe("string");
    expect(ok.body.data.user.email).toBe(email);
    expect(JSON.stringify(ok.body)).not.toContain("passwordHash");
    expect(JSON.stringify(ok.body)).not.toContain("tokenHash");
    const loginToken = extractRefreshTokenValue(ok);
    expect(JSON.stringify(ok.body)).not.toContain(loginToken);
    expect(ok.body).not.toHaveProperty("refreshToken");
    expect(ok.body.data).not.toHaveProperty("refreshToken");
    expect(ok.headers["set-cookie"]).toBeDefined();

    const setCookie = ok.headers["set-cookie"];
    expect(Array.isArray(setCookie) ? setCookie.length > 0 : true).toBe(true);
    const cookieHeader = extractRefreshCookie(ok);

    const badPassword = await request(app).post("/api/v1/auth/login").send({ email, password: "Wrong0!pass" });
    expect(badPassword.status).toBe(401);
    expect(badPassword.body.error.code).toBe("INVALID_CREDENTIALS");

    const unknown = await request(app).post("/api/v1/auth/login").send({ email: "nobody@example.test", password: "Passw0rd!" });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("me returns the authenticated user without sensitive fields", async () => {
    const email = uniqueEmail("me");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const login = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const accessToken = login.body.data.accessToken;
    const res = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.user.role).toBe("CUSTOMER");
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");
    expect(JSON.stringify(res.body)).not.toContain("tokenHash");
  });

  it("refresh rotates the token and reuse revokes the family", async () => {
    const email = uniqueEmail("refresh");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const login = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const firstCookie = extractRefreshCookie(login);

    const firstRefresh = await request(app).post("/api/v1/auth/refresh").set("Cookie", firstCookie);
    expect(firstRefresh.status).toBe(200);
    expect(typeof firstRefresh.body.data.accessToken).toBe("string");
    expect(JSON.stringify(firstRefresh.body)).not.toContain("tokenHash");
    const rotatedToken = extractRefreshTokenValue(firstRefresh);
    expect(JSON.stringify(firstRefresh.body)).not.toContain(rotatedToken);
    expect(firstRefresh.body).not.toHaveProperty("refreshToken");
    expect(firstRefresh.body.data).not.toHaveProperty("refreshToken");
    const secondCookie = extractRefreshCookie(firstRefresh);

    // Reuse of the first (now revoked) token must fail and revoke the family.
    const reuse = await request(app).post("/api/v1/auth/refresh").set("Cookie", firstCookie);
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe("INVALID_REFRESH_TOKEN");

    // The rotated token from the same family is now revoked as well.
    const afterReuse = await request(app).post("/api/v1/auth/refresh").set("Cookie", secondCookie);
    expect(afterReuse.status).toBe(401);
  });

  it("distinguishes expired tokens from revoked token reuse", async () => {
    const email = uniqueEmail("expired");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const user = await prisma.user.findUnique({ where: { email } });
    expect(user).not.toBeNull();

    const familyId = randomUUID();
    const expiredToken = generateRefreshToken();
    const activeToken = generateRefreshToken();
    await prisma.refreshToken.create({
      data: {
        userId: user!.id,
        tokenHash: hashRefreshToken(expiredToken),
        familyId,
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await prisma.refreshToken.create({
      data: {
        userId: user!.id,
        tokenHash: hashRefreshToken(activeToken),
        familyId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const expiredRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `rey_fashion_refresh_token=${expiredToken}`);
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body.error.code).toBe("REFRESH_TOKEN_EXPIRED");

    // The active token in the same family must still work (family not revoked).
    const activeRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `rey_fashion_refresh_token=${activeToken}`);
    expect(activeRes.status).toBe(200);
  });

  it("revokes the whole family when a revoked token is reused", async () => {
    const email = uniqueEmail("reuse-family");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const user = await prisma.user.findUnique({ where: { email } });
    expect(user).not.toBeNull();

    const familyId = randomUUID();
    const revokedToken = generateRefreshToken();
    const activeToken = generateRefreshToken();
    await prisma.refreshToken.create({
      data: {
        userId: user!.id,
        tokenHash: hashRefreshToken(revokedToken),
        familyId,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: new Date(),
      },
    });
    await prisma.refreshToken.create({
      data: {
        userId: user!.id,
        tokenHash: hashRefreshToken(activeToken),
        familyId,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });

    const reuseRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `rey_fashion_refresh_token=${revokedToken}`);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe("INVALID_REFRESH_TOKEN");

    const afterRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `rey_fashion_refresh_token=${activeToken}`);
    expect(afterRes.status).toBe(401);
  });

  it("logout revokes only the current session family", async () => {
    const email = uniqueEmail("logout");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const loginA = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const loginB = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const accessA = loginA.body.data.accessToken;
    const cookieA = extractRefreshCookie(loginA);
    const cookieB = extractRefreshCookie(loginB);

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${accessA}`)
      .set("Cookie", cookieA);
    expect(logout.status).toBe(200);

    const refreshA = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieA);
    expect(refreshA.status).toBe(401);

    const refreshB = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieB);
    expect(refreshB.status).toBe(200);
  });

  it("logout-all revokes every session family of the user", async () => {
    const email = uniqueEmail("logout-all");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const loginA = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const loginB = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const accessA = loginA.body.data.accessToken;
    const cookieA = extractRefreshCookie(loginA);
    const cookieB = extractRefreshCookie(loginB);

    const logoutAll = await request(app)
      .post("/api/v1/auth/logout-all")
      .set("Authorization", `Bearer ${accessA}`);
    expect(logoutAll.status).toBe(200);

    const refreshA = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieA);
    expect(refreshA.status).toBe(401);
    const refreshB = await request(app).post("/api/v1/auth/refresh").set("Cookie", cookieB);
    expect(refreshB.status).toBe(401);
  });

  it("concurrent refresh requests: only one rotation wins and the family is revoked afterwards", async () => {
    const email = uniqueEmail("concurrent");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    const login = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    const cookie = extractRefreshCookie(login);

    const responses = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        request(app).post("/api/v1/auth/refresh").set("Cookie", cookie),
      ),
    );
    const statuses = responses.map((r) => (r.status === "fulfilled" ? r.value.status : 0));
    expect(statuses.filter((s) => s === 200).length).toBe(1);
    expect(statuses.filter((s) => s === 401).length).toBe(4);

    // The winning rotation's new cookie must also be dead: family revoked.
    const winner = responses.find(
      (r): r is PromiseFulfilledResult<request.Response> =>
        r.status === "fulfilled" && r.value.status === 200,
    );
    if (!winner) throw new Error("no winner");
    const setCookie = winner.value.headers["set-cookie"];
    const list = Array.isArray(setCookie) ? setCookie : [setCookie];
    const match = list.find(
      (v): v is string => typeof v === "string" && v.startsWith("rey_fashion_refresh_token="),
    );
    if (match === undefined) throw new Error("no rotated cookie");
    const newCookie = match.split(";")[0];
    const after = await request(app).post("/api/v1/auth/refresh").set("Cookie", newCookie);
    expect(after.status).toBe(401);
  });

  it("rejects login for soft-deleted users", async () => {
    const email = uniqueEmail("deleted");
    emails.push(email);
    await request(app).post("/api/v1/auth/register").send(registerBody(email));
    await prisma.user.update({ where: { email }, data: { deletedAt: new Date() } });
    const res = await request(app).post("/api/v1/auth/login").send({ email, password: "Passw0rd!" });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects cross-origin requests to cookie endpoints", async () => {
    const res = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", "http://evil.example");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CORS_ORIGIN_DENIED");
  });

});
