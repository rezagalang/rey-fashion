import "dotenv/config";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      NODE_ENV: "test",
      PORT: "4000",
      DATABASE_URL:
        process.env.DATABASE_URL ?? "postgresql://test:test@localhost:5432/rey_fashion_test",
      CORS_ORIGIN: "http://localhost:5173",
      LOG_LEVEL: "silent",
      TRUST_PROXY: "0",
      JWT_ACCESS_SECRET: "test-access-secret-with-at-least-32-chars",
      JWT_ISSUER: "test-issuer",
      JWT_AUDIENCE: "test-audience",
      COOKIE_SECURE: "false",
      AUTH_RATE_LIMIT: "100",
      AUTH_REFRESH_RATE_LIMIT: "100",
    },
  },
});
