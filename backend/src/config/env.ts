import "dotenv/config";
import { randomBytes } from "node:crypto";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) => /^postgres(?:ql)?:\/\//.test(value),
      "DATABASE_URL must be a PostgreSQL connection URL",
    ),
  CORS_ORIGIN: z.string().trim().optional(),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .optional(),
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  JWT_ACCESS_SECRET: z.string().min(1).optional(),
  JWT_ISSUER: z.string().min(1).optional(),
  JWT_AUDIENCE: z.string().min(1).optional(),
  COOKIE_SECURE: z.string().optional(),
  AUTH_RATE_LIMIT: z.string().optional(),
  AUTH_REFRESH_RATE_LIMIT: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");

  throw new Error(`Invalid environment configuration: ${details}`);
}

const raw = parsed.data;

if (raw.NODE_ENV === "production" && (!raw.CORS_ORIGIN || raw.CORS_ORIGIN === "*")) {
  throw new Error("CORS_ORIGIN must be set to an explicit origin in production");
}

const corsOrigins = (raw.CORS_ORIGIN ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

if (corsOrigins.length === 0) {
  throw new Error("CORS_ORIGIN must contain at least one origin");
}

const isProduction = raw.NODE_ENV === "production";

function requireProductionSecret(name: "JWT_ACCESS_SECRET", value: string | undefined): string {
  if (!value) {
    throw new Error(`${name} is required in production`);
  }
  if (Buffer.byteLength(value, "utf8") < 32) {
    throw new Error(`${name} must contain at least 32 bytes of entropy in production`);
  }
  return value;
}

function requireProductionString(name: "JWT_ISSUER" | "JWT_AUDIENCE", value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(`${name} is required in production`);
  }
  return value;
}

if (isProduction) {
  requireProductionSecret("JWT_ACCESS_SECRET", raw.JWT_ACCESS_SECRET);
  requireProductionString("JWT_ISSUER", raw.JWT_ISSUER);
  requireProductionString("JWT_AUDIENCE", raw.JWT_AUDIENCE);
}

// Refresh tokens are opaque (never JWTs), so no refresh signing secret exists.
const accessSecret = raw.JWT_ACCESS_SECRET ?? randomBytes(32).toString("base64");
const issuer = raw.JWT_ISSUER ?? "rey-fashion-api";
const audience = raw.JWT_AUDIENCE ?? "rey-fashion-api";
const cookieSecure = raw.COOKIE_SECURE === "true" || isProduction;

function parseRateLimitEnv(name: "AUTH_RATE_LIMIT" | "AUTH_REFRESH_RATE_LIMIT", fallback: number): number {
  const parsed = Number.parseInt(raw[name] ?? String(fallback), 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return parsed;
}

const authRateLimit = parseRateLimitEnv("AUTH_RATE_LIMIT", 10);
const authRefreshRateLimit = parseRateLimitEnv("AUTH_REFRESH_RATE_LIMIT", 30);

const defaultLogLevel =
  raw.NODE_ENV === "production" ? "info" : raw.NODE_ENV === "test" ? "silent" : "debug";

export const env = Object.freeze({
  NODE_ENV: raw.NODE_ENV,
  PORT: raw.PORT,
  DATABASE_URL: raw.DATABASE_URL,
  CORS_ORIGINS: corsOrigins,
  LOG_LEVEL: raw.LOG_LEVEL ?? defaultLogLevel,
  TRUST_PROXY: raw.TRUST_PROXY,
  JWT_ACCESS_SECRET: accessSecret,
  JWT_ISSUER: issuer,
  JWT_AUDIENCE: audience,
  COOKIE_SECURE: cookieSecure,
  AUTH_RATE_LIMIT: authRateLimit,
  AUTH_REFRESH_RATE_LIMIT: authRefreshRateLimit,
});

export type Env = typeof env;

export const jwtConfig = Object.freeze({
  accessSecret,
  issuer,
  audience,
});

export const authTokenConfig = Object.freeze({
  accessTokenTtlSeconds: 15 * 60,
  refreshTokenTtlSeconds: 7 * 24 * 60 * 60,
  bcryptCost: 12,
  refreshTokenByteLength: 32,
});
