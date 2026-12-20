import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryRawMock } = vi.hoisted(() => ({ queryRawMock: vi.fn() }));

vi.mock("../src/config/prisma.js", () => ({
  prisma: { $queryRaw: queryRawMock },
}));

import { app } from "../src/app.js";

describe("GET /api/v1/health", () => {
  beforeEach(() => {
    queryRawMock.mockReset();
  });

  it("returns 200 when the database is reachable", async () => {
    queryRawMock.mockResolvedValueOnce([{ "?column?": 1 }]);

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toMatchObject({
      success: true,
      data: {
        status: "ok",
        database: "connected",
      },
    });
    expect(typeof res.body.data.uptime).toBe("number");
    expect(typeof res.body.data.timestamp).toBe("string");
    expect(queryRawMock).toHaveBeenCalledTimes(1);
  });

  it("returns 503 without leaking database errors when the database is unreachable", async () => {
    queryRawMock.mockRejectedValueOnce(
      new Error("connect failed for postgresql://user:secret@db.internal/rey"),
    );

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Service temporarily unavailable",
      },
    });
    expect(JSON.stringify(res.body)).not.toContain("secret");
  });
});

describe("error handling", () => {
  it("returns 404 with a consistent error shape for unknown routes", async () => {
    const res = await request(app).get("/api/v1/unknown-route");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "NOT_FOUND",
        message: "Route GET /api/v1/unknown-route not found",
      },
    });
  });

  it("returns 400 for malformed JSON bodies", async () => {
    const res = await request(app)
      .post("/api/v1/health")
      .set("Content-Type", "application/json")
      .send('{"broken"');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "INVALID_JSON",
        message: "Invalid JSON payload",
      },
    });
  });

  it("returns 403 for disallowed CORS origins", async () => {
    const res = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://not-allowed.example");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: "CORS_ORIGIN_DENIED",
        message: "Origin not allowed",
      },
    });
  });
});
