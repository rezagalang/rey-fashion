import { vi } from "vitest";

export interface MockResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

export interface FetchCall {
  url: string;
  init?: RequestInit;
}

export function jsonResponse(body: unknown, status = 200): MockResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

export function errorResponse(body: unknown, status: number): MockResponse {
  return {
    ok: false,
    status,
    json: async () => body,
  };
}

export function installFetchMock(
  handler: (url: string, init?: RequestInit) => MockResponse | Promise<MockResponse>,
): { calls: FetchCall[]; restore: () => void } {
  const calls: FetchCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : String(input);
    calls.push({ url, init });
    return handler(url, init);
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    calls,
    restore: () => {
      vi.unstubAllGlobals();
    },
  };
}
