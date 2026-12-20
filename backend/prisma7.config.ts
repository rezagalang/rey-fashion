// Fail-closed database configuration for Prisma CLI / migrations.
// Runtime app (src/config/prisma.ts) keeps using DATABASE_URL only.
import "dotenv/config";
import { defineConfig } from "prisma/config";

const DEV_DIRECT_HOST = "ep-long-queen-bixugp0j.c-5.ap-southeast-1.aws.neon.tech";
const DEV_POOLED_HOST = "ep-long-queen-bixugp0j-pooler.c-5.ap-southeast-1.aws.neon.tech";
const SHADOW_DATABASE_NAME = "rey_fashion_shadow";
const FORBIDDEN_HOSTS = new Set([
  "ep-ancient-morning-bilznrtg.c-5.ap-southeast-1.aws.neon.tech",
  "ep-ancient-morning-bilznrtg-pooler.c-5.ap-southeast-1.aws.neon.tech",
]);

function requirePostgresUrl(name: string): URL {
  const value = process.env[name];

  if (!value || value.trim() === "") {
    throw new Error(`${name} is required and must not be empty`);
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error(`${name} must be a PostgreSQL connection URL`);
  }

  return parsed;
}

function assertHost(name: string, url: URL, expectedHost: string): void {
  if (FORBIDDEN_HOSTS.has(url.hostname)) {
    throw new Error(`${name} must not point to the production Neon endpoint`);
  }

  if (url.hostname !== expectedHost) {
    throw new Error(
      `${name} hostname "${url.hostname}" does not match expected development hostname "${expectedHost}"`,
    );
  }
}

const databaseUrl = requirePostgresUrl("DATABASE_URL");
const directUrl = requirePostgresUrl("DIRECT_URL");
const shadowUrl = requirePostgresUrl("SHADOW_DATABASE_URL");

assertHost("DATABASE_URL", databaseUrl, DEV_POOLED_HOST);
assertHost("DIRECT_URL", directUrl, DEV_DIRECT_HOST);
assertHost("SHADOW_DATABASE_URL", shadowUrl, DEV_DIRECT_HOST);

if (shadowUrl.pathname.replace(/^\//, "") !== SHADOW_DATABASE_NAME) {
  throw new Error(
    `SHADOW_DATABASE_URL must point to database "${SHADOW_DATABASE_NAME}" on the development branch`,
  );
}

if (shadowUrl.username !== directUrl.username) {
  throw new Error("SHADOW_DATABASE_URL user must match DIRECT_URL user");
}

function connectionKey(url: URL): string {
  const port = url.port || "5432";
  const database = url.pathname.replace(/^\//, "");
  return `${url.hostname}:${port}/${database}@${url.username}`;
}

if (connectionKey(shadowUrl) === connectionKey(databaseUrl)) {
  throw new Error("SHADOW_DATABASE_URL must differ from DATABASE_URL");
}

if (connectionKey(shadowUrl) === connectionKey(directUrl)) {
  throw new Error("SHADOW_DATABASE_URL must differ from DIRECT_URL");
}

if (connectionKey(directUrl) === connectionKey(databaseUrl)) {
  throw new Error("DIRECT_URL must differ from DATABASE_URL");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: directUrl.toString(),
    shadowDatabaseUrl: shadowUrl.toString(),
  },
});
