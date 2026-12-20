import { rateLimit } from "express-rate-limit";
import { sendError } from "../utils/http.js";
import { env } from "../config/env.js";

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_RATE_LIMIT,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(res, 429, {
      code: "RATE_LIMITED",
      message: "Too many requests, please try again later",
    });
  },
});

export const refreshRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.AUTH_REFRESH_RATE_LIMIT,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(res, 429, {
      code: "RATE_LIMITED",
      message: "Too many requests, please try again later",
    });
  },
});
