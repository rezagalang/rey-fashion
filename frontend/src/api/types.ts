export type UserRole = "CUSTOMER" | "ADMIN";

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  name: string;
  password: string;
}

export interface RegisterResponse {
  success: true;
  data: { user: PublicUser };
}

export interface LoginResponse {
  success: true;
  data: { accessToken: string; user: PublicUser };
}

export interface RefreshResponse {
  success: true;
  data: { accessToken: string; user: PublicUser };
}

export interface MeResponse {
  success: true;
  data: { user: PublicUser };
}

export interface LogoutResponse {
  success: true;
  data: { message: string };
}

export interface AuthSession {
  user: PublicUser;
  accessToken: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const API_BASE_PATH = "/api/v1";

export const TERMINAL_REFRESH_ERROR_CODES: ReadonlySet<string> = new Set([
  "INVALID_REFRESH_TOKEN",
  "REFRESH_TOKEN_EXPIRED",
]);
