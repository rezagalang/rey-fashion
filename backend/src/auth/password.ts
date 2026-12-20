import bcrypt from "bcrypt";
import { authTokenConfig } from "../config/env.js";
import { AppError } from "../utils/app-error.js";
import {
  validatePasswordByteLimit,
  validatePasswordStrength,
} from "./validators.js";

const BCRYPT_MAX_BYTES = 72;

export async function hashPassword(password: string): Promise<string> {
  const strengthError = validatePasswordStrength(password);
  if (strengthError !== null) {
    throw new AppError(400, "WEAK_PASSWORD", strengthError);
  }
  const byteLimitError = validatePasswordByteLimit(password);
  if (byteLimitError !== null) {
    throw new AppError(400, "PASSWORD_TOO_LONG", byteLimitError);
  }
  return bcrypt.hash(password, authTokenConfig.bcryptCost);
}

export async function verifyPassword(password: string, passwordHash: string): Promise<boolean> {
  return bcrypt.compare(password, passwordHash);
}

let dummyHashPromise: Promise<string> | null = null;

export function getDummyHash(): Promise<string> {
  dummyHashPromise ??= bcrypt.hash("dummy-password-for-timing-equalization", authTokenConfig.bcryptCost);
  return dummyHashPromise;
}
