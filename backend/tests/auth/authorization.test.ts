import { describe, expect, it } from "vitest";
import request from "supertest";
import express from "express";
import { requireRole } from "../../src/auth/middleware.js";
import type { UserRole } from "../../generated/prisma/enums.js";

function makeApp(role: UserRole | undefined) {
  const app = express();
  app.get(
    "/admin",
    (req, _res, next) => {
      if (role !== undefined) {
        req.user = { id: "1", email: "a@b.c", name: "n", role };
      }
      next();
    },
    requireRole("ADMIN"),
    (_req, res) => {
      res.status(200).json({ ok: true });
    },
  );
  return app;
}

describe("requireRole", () => {
  it("allows an ADMIN", async () => {
    const res = await request(makeApp("ADMIN")).get("/admin");
    expect(res.status).toBe(200);
  });

  it("rejects a CUSTOMER with 403", async () => {
    const res = await request(makeApp("CUSTOMER")).get("/admin");
    expect(res.status).toBe(403);
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await request(makeApp(undefined)).get("/admin");
    expect(res.status).toBe(401);
  });
});
