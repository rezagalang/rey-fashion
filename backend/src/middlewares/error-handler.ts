import type { ErrorRequestHandler } from "express";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { AppError } from "../utils/app-error.js";
import { sendError } from "../utils/http.js";

function isInvalidJson(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    "status" in error &&
    error.status === 400
  );
}

function sanitizeMessage(message: string): string {
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[REDACTED_DATABASE_URL]");
}

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  if (error instanceof AppError) {
    const log = {
      method: req.method,
      path: req.path,
      statusCode: error.statusCode,
      code: error.code,
    };

    if (error.statusCode >= 500) {
      logger.error(log, "Request failed");
    } else {
      logger.warn(log, "Request failed");
    }

    sendError(res, error.statusCode, {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    });
    return;
  }

  if (isInvalidJson(error)) {
    logger.warn(
      { method: req.method, path: req.path, code: "INVALID_JSON" },
      "Request failed",
    );
    sendError(res, 400, {
      code: "INVALID_JSON",
      message: "Invalid JSON payload",
    });
    return;
  }

  const errorName = error instanceof Error ? error.name : "UnknownError";
  const errorCode =
    error instanceof Error && "code" in error && typeof error.code === "string"
      ? error.code
      : undefined;
  const safeMessage =
    error instanceof Error ? sanitizeMessage(error.message) : undefined;

  logger.error(
    {
      method: req.method,
      path: req.path,
      statusCode: 500,
      code: "INTERNAL_ERROR",
      errorName,
      errorCode,
      errorMessage: env.NODE_ENV === "production" ? undefined : safeMessage,
    },
    "Unhandled error",
  );

  sendError(res, 500, {
    code: "INTERNAL_ERROR",
    message: "Internal server error",
  });
};
