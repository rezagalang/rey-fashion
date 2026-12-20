import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import type { ZodIssue } from "zod";
import { prisma } from "../config/prisma.js";
import { sendError } from "../utils/http.js";
import { getDummyHash, hashPassword, verifyPassword } from "./password.js";
import { loginSchema, registerSchema, validatePasswordStrength } from "./validators.js";
import { signAccessToken } from "./jwt.js";
import {
  createRefreshTokenForUser,
  hashRefreshToken,
  revokeRefreshTokenFamily,
  rotateRefreshToken,
} from "./refresh-tokens.js";
import {
  clearRefreshTokenCookie,
  getRefreshTokenFromRequest,
  setRefreshTokenCookie,
} from "./cookies.js";
import { authenticate, requireAllowedOrigin } from "./middleware.js";
import { authRateLimiter, refreshRateLimiter } from "./rate-limit.js";
import { toPublicUser } from "./types.js";

export const authRouter = Router();

function validationFailure(res: Response, issues: ZodIssue[]): void {
  sendError(res, 400, {
    code: "VALIDATION_ERROR",
    message: "Invalid request",
    details: issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
  });
}

authRouter.use(requireAllowedOrigin);

authRouter.post(
  "/register",
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = registerSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        validationFailure(res, parsed.error.issues);
        return;
      }
      const { email, password, name } = parsed.data;
      const strengthError = validatePasswordStrength(password);
      if (strengthError !== null) {
        sendError(res, 400, { code: "WEAK_PASSWORD", message: strengthError });
        return;
      }
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        sendError(res, 409, { code: "EMAIL_TAKEN", message: "Email already registered" });
        return;
      }
      const passwordHash = await hashPassword(password);
      let user;
      try {
        user = await prisma.user.create({
          data: { email, passwordHash, name, role: "CUSTOMER" },
        });
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") {
          sendError(res, 409, { code: "EMAIL_TAKEN", message: "Email already registered" });
          return;
        }
        throw error;
      }
      return res.status(201).json({
        success: true,
        data: { user: toPublicUser(user) },
      });
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post(
  "/login",
  authRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = loginSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        validationFailure(res, parsed.error.issues);
        return;
      }
      const { email, password } = parsed.data;
      const found = await prisma.user.findUnique({ where: { email } });
      // Soft-deleted users are treated like unknown accounts (same generic
      // error) while keeping the dummy bcrypt comparison for enumeration safety.
      const user = found && found.deletedAt === null ? found : null;
      const passwordMatches = user
        ? user.passwordHash !== null
          ? await verifyPassword(password, user.passwordHash)
          : false
        : await verifyPassword(password, await getDummyHash());
      if (!user || !passwordMatches) {
        sendError(res, 401, { code: "INVALID_CREDENTIALS", message: "Invalid email or password" });
        return;
      }
      const refreshToken = await createRefreshTokenForUser(user.id);
      const accessToken = signAccessToken(user.id);
      setRefreshTokenCookie(res, refreshToken);
      return res.json({
        success: true,
        data: { accessToken, user: toPublicUser(user) },
      });
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post(
  "/refresh",
  refreshRateLimiter,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawToken = getRefreshTokenFromRequest(req);
      if (!rawToken) {
        sendError(res, 401, { code: "INVALID_REFRESH_TOKEN", message: "Refresh token required" });
        return;
      }
      const result = await rotateRefreshToken(rawToken);
      if (result.status !== "rotated") {
        if (result.status === "expired") {
          sendError(res, 401, { code: "REFRESH_TOKEN_EXPIRED", message: "Refresh token expired" });
          return;
        }
        sendError(res, 401, {
          code: "INVALID_REFRESH_TOKEN",
          message: result.status === "reuse" ? "Refresh token reuse detected" : "Invalid refresh token",
        });
        return;
      }
      if (result.newRefreshToken !== null) {
        setRefreshTokenCookie(res, result.newRefreshToken);
      }
      return res.json({
        success: true,
        data: { accessToken: result.accessToken, user: result.user },
      });
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post(
  "/logout",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        sendError(res, 401, { code: "UNAUTHORIZED", message: "Authentication required" });
        return;
      }
      const rawToken = getRefreshTokenFromRequest(req);
      if (!rawToken) {
        sendError(res, 401, { code: "UNAUTHORIZED", message: "Refresh token cookie required" });
        return;
      }
      const tokenHash = hashRefreshToken(rawToken);
      const token = await prisma.refreshToken.findUnique({ where: { tokenHash } });
      if (!token || token.userId !== req.user.id || token.revokedAt !== null) {
        sendError(res, 401, { code: "INVALID_REFRESH_TOKEN", message: "Invalid refresh token" });
        return;
      }
      await revokeRefreshTokenFamily(token.familyId);
      clearRefreshTokenCookie(res);
      return res.json({ success: true, data: { message: "Logged out" } });
    } catch (error) {
      next(error);
    }
  },
);

authRouter.post(
  "/logout-all",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        sendError(res, 401, { code: "UNAUTHORIZED", message: "Authentication required" });
        return;
      }
      await prisma.refreshToken.updateMany({
        where: { userId: req.user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      clearRefreshTokenCookie(res);
      return res.json({ success: true, data: { message: "All sessions revoked" } });
    } catch (error) {
      next(error);
    }
  },
);

authRouter.get(
  "/me",
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        sendError(res, 401, { code: "UNAUTHORIZED", message: "Authentication required" });
        return;
      }
      return res.json({ success: true, data: { user: toPublicUser(req.user) } });
    } catch (error) {
      next(error);
    }
  },
);
