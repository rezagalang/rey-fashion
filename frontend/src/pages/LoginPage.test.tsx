import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import LoginPage from "./LoginPage";
import { useAuthStore } from "../store/auth-store";
import type { PublicUser } from "../api/types";
import { errorResponse, installFetchMock, jsonResponse } from "../test/fetch-mock";

const testUser: PublicUser = {
  id: "u1",
  email: "a@b.co",
  name: "Test User",
  role: "CUSTOMER",
};

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<div data-testid="home">Home Page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ user: null, accessToken: null, initialized: false });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LoginPage", () => {
  it("shows validation errors without calling the API", async () => {
    renderLogin();
    const form = document.getElementsByTagName("form")[0];
    fireEvent.change(screen.getByLabelText(/EMAIL/i), { target: { value: "not-an-email" } });
    fireEvent.change(screen.getByLabelText(/PASSWORD/i), { target: { value: "x" } });
    fireEvent.submit(form);
    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
  });

  it("logs in, stores the session and navigates home", async () => {
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { accessToken: "at", user: testUser } }),
    );
    renderLogin();
    const form = document.getElementsByTagName("form")[0];
    fireEvent.change(screen.getByLabelText(/EMAIL/i), { target: { value: "a@b.co" } });
    fireEvent.change(screen.getByLabelText(/PASSWORD/i), { target: { value: "Passw0rd!" } });
    fireEvent.submit(form);
    await vi.waitFor(() => {
      expect(useAuthStore.getState().accessToken).toBe("at");
      expect(useAuthStore.getState().user).toEqual(testUser);
    });
    expect(screen.getByTestId("home")).toBeInTheDocument();
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/login");
    mock.restore();
  });

  it("shows the backend error message on invalid credentials", async () => {
    const mock = installFetchMock(() =>
      errorResponse(
        { success: false, error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } },
        401,
      ),
    );
    renderLogin();
    const form = document.getElementsByTagName("form")[0];
    fireEvent.change(screen.getByLabelText(/EMAIL/i), { target: { value: "a@b.co" } });
    fireEvent.change(screen.getByLabelText(/PASSWORD/i), { target: { value: "wrong" } });
    fireEvent.submit(form);
    expect(await screen.findByText(/Invalid email or password/)).toBeInTheDocument();
    mock.restore();
  });
});
