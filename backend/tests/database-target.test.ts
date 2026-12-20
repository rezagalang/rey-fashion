import { describe, expect, it } from "vitest";
import {
  assertDevelopmentDatabaseUrl,
  assertSeedDatabaseTarget,
  DEV_DIRECT_HOST,
  DEV_POOLED_HOST,
} from "../src/config/database-target.js";

const productionHost = "ep-ancient-morning-bilznrtg.c-5.ap-southeast-1.aws.neon.tech";

function urlFor(host: string): string {
  return `postgresql://seed:secret@${host}/rey_fashion?sslmode=require`;
}

describe("seed database target guard", () => {
  it("accepts only the development pooled endpoint", () => {
    expect(assertSeedDatabaseTarget(urlFor(DEV_POOLED_HOST), "development").hostname).toBe(
      DEV_POOLED_HOST,
    );
    expect(() => assertSeedDatabaseTarget(urlFor(DEV_DIRECT_HOST), "development")).toThrow(
      /does not match expected development hostname/,
    );
  });

  it("rejects production hosts, unknown hosts, missing values and non-Postgres URLs", () => {
    expect(() => assertSeedDatabaseTarget(urlFor(productionHost), "development")).toThrow(
      /must not point to the production Neon endpoint/,
    );
    expect(() => assertSeedDatabaseTarget(urlFor("db.example.com"), "development")).toThrow(
      /does not match expected development hostname/,
    );
    expect(() => assertSeedDatabaseTarget(undefined, "development")).toThrow(/is required/);
    expect(() => assertSeedDatabaseTarget("https://example.com", "development")).toThrow(
      /must be a PostgreSQL connection URL/,
    );
  });

  it("rejects seeding in production even when the URL is the development endpoint", () => {
    expect(() => assertSeedDatabaseTarget(urlFor(DEV_POOLED_HOST), "production")).toThrow(
      /Refusing to seed with NODE_ENV=production/,
    );
  });

  it("does not expose credentials in guard errors", () => {
    try {
      assertDevelopmentDatabaseUrl(
        "DATABASE_URL",
        urlFor(productionHost),
        DEV_POOLED_HOST,
      );
      throw new Error("Expected guard to reject the production host");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      expect(message).not.toContain("secret");
      expect(message).not.toContain("seed:");
      expect(message).not.toContain("sslmode");
    }
  });
});
