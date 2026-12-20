process.env.AUTH_RATE_LIMIT = "2";
process.env.AUTH_REFRESH_RATE_LIMIT = "2";

import request from "supertest";
import { describe, expect, it } from "vitest";

const { app } = await import("../../src/app.js");

describe("auth rate limiting", () => {
  it("limits login and registration to 2 requests per window", async () => {
    let tooMany = 0;
    for (let i = 0; i < 4; i++) {
      const res = await request(app).post("/api/v1/auth/login").send({ email: "x@example.test", password: "whatever" });
      if (res.status === 429) {
        tooMany += 1;
      }
    }
    expect(tooMany).toBe(2);
  });

  it("limits refresh to 2 requests per window", async () => {
    let tooMany = 0;
    for (let i = 0; i < 4; i++) {
      const res = await request(app).post("/api/v1/auth/refresh").send({});
      if (res.status === 429) {
        tooMany += 1;
      }
    }
    expect(tooMany).toBe(2);
  });
});
