import "dotenv/config";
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

const defaultLogLevel =
  raw.NODE_ENV === "production" ? "info" : raw.NODE_ENV === "test" ? "silent" : "debug";

export const env = Object.freeze({
  NODE_ENV: raw.NODE_ENV,
  PORT: raw.PORT,
  DATABASE_URL: raw.DATABASE_URL,
  CORS_ORIGINS: corsOrigins,
  LOG_LEVEL: raw.LOG_LEVEL ?? defaultLogLevel,
  TRUST_PROXY: raw.TRUST_PROXY,
});

export type Env = typeof env;
