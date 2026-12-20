import { rateLimit } from "express-rate-limit";
import { sendError } from "../utils/http.js";

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    sendError(res, 429, {
      code: "RATE_LIMITED",
      message: "Too many requests, please try again later",
    });
  },
});
