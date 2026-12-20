import { z } from "zod";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((value) => EMAIL_PATTERN.test(value), "Invalid email address");

const nameSchema = z.string().trim().min(1).max(200);

export const registerSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
  name: nameSchema,
}).strict();

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
}).strict();

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long";
  }
  if (
    !/[A-Z]/.test(password) ||
    !/[a-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9]/.test(password)
  ) {
    return "Password must contain an uppercase letter, a lowercase letter, a digit, and a symbol";
  }
  return null;
}

export function validatePasswordByteLimit(password: string): string | null {
  if (Buffer.byteLength(password, "utf8") > 72) {
    return "Password must not exceed 72 bytes";
  }
  return null;
}
