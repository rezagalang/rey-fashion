import { Router } from "express";
import { logger } from "../config/logger.js";
import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";

export const healthRouter = Router();

healthRouter.get("/health", async (_req, res, next) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.status(200).json({
      success: true,
      data: {
        status: "ok",
        database: "connected",
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    logger.warn(
      {
        database: "unavailable",
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "Health check failed",
    );
    next(
      new AppError(
        503,
        "SERVICE_UNAVAILABLE",
        "Service temporarily unavailable",
      ),
    );
  }
});
