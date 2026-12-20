import type { Response } from "express";

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export function sendError(
  res: Response,
  statusCode: number,
  error: ErrorBody,
): void {
  res.status(statusCode).json({
    success: false,
    error: {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    },
  });
}
