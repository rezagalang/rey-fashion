import { apiFetch } from "./client";
import type {
  LoginRequest,
  LoginResponse,
  LogoutResponse,
  MeResponse,
  RegisterRequest,
  RegisterResponse,
  RefreshResponse,
} from "./types";

function bearerHeaders(accessToken: string | null | undefined): HeadersInit | undefined {
  if (accessToken === null || accessToken === undefined || accessToken === "") {
    return undefined;
  }
  return { Authorization: `Bearer ${accessToken}` };
}

export const authApi = {
  register: (body: RegisterRequest) =>
    apiFetch<RegisterResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: LoginRequest) =>
    apiFetch<LoginResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  refresh: () =>
    apiFetch<RefreshResponse>("/auth/refresh", {
      method: "POST",
    }),
  me: (accessToken: string) =>
    apiFetch<MeResponse>("/auth/me", {
      headers: bearerHeaders(accessToken),
    }),
  logout: (accessToken: string) =>
    apiFetch<LogoutResponse>("/auth/logout", {
      method: "POST",
      headers: bearerHeaders(accessToken),
    }),
  logoutAll: (accessToken: string) =>
    apiFetch<LogoutResponse>("/auth/logout-all", {
      method: "POST",
      headers: bearerHeaders(accessToken),
    }),
};
