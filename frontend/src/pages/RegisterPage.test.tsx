import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RegisterPage from "./RegisterPage";
import { useAuthStore } from "../store/auth-store";
import type { PublicUser } from "../api/types";
import { errorResponse, installFetchMock, jsonResponse } from "../test/fetch-mock";

const testUser: PublicUser = {
  id: "u1",
  email: "a@b.co",
  name: "Test User",
  role: "CUSTOMER",
};

function renderRegister() {
  return render(
    <MemoryRouter initialEntries={["/register"]}>
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<div data-testid="login">Login Page</div>} />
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

describe("RegisterPage", () => {
  it("shows a validation error for a weak password without calling the API", () => {
    renderRegister();
    const form = document.getElementsByTagName("form")[0];
    fireEvent.change(screen.getByLabelText(/EMAIL/i), { target: { value: "a@b.co" } });
    fireEvent.change(screen.getByLabelText(/PASSWORD/i), { target: { value: "weak" } });
    fireEvent.change(screen.getByLabelText(/NAME/i), { target: { value: "A" } });
    fireEvent.submit(form);
    expect(
      screen.getByText(/Password must be at least 8 characters/),
    ).toBeInTheDocument();
  });

  it("does not create a session and redirects to /login after registration", async () => {
    const mock = installFetchMock(() =>
      jsonResponse({ success: true, data: { user: testUser } }),
    );
    renderRegister();
    const form = document.getElementsByTagName("form")[0];
    fireEvent.change(screen.getByLabelText(/EMAIL/i), { target: { value: "a@b.co" } });
    fireEvent.change(screen.getByLabelText(/PASSWORD/i), { target: { value: "Passw0rd!" } });
    fireEvent.change(screen.getByLabelText(/NAME/i), { target: { value: "A" } });
    fireEvent.submit(form);
    expect(await screen.findByText("Login Page")).toBeInTheDocument();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().accessToken).toBeNull();
    expect(mock.calls[0]?.url).toBe("/api/v1/auth/register");
    mock.restore();
  });

  it("shows the backend error for a duplicate email", async () => {
    const mock = installFetchMock(() =>
      errorResponse(
        { success: false, error: { code: "EMAIL_TAKEN", message: "Email already registered" } },
        409,
      ),
    );
    renderRegister();
    const form = document.getElementsByTagName("form")[0];
    fireEvent.change(screen.getByLabelText(/EMAIL/i), { target: { value: "a@b.co" } });
    fireEvent.change(screen.getByLabelText(/PASSWORD/i), { target: { value: "Passw0rd!" } });
    fireEvent.change(screen.getByLabelText(/NAME/i), { target: { value: "A" } });
    fireEvent.submit(form);
    expect(await screen.findByText("Email already registered")).toBeInTheDocument();
    mock.restore();
  });
});
