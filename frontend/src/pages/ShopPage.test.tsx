import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import ShopPage from "./ShopPage";
import {
  backendListResponse,
  rawListItem,
} from "../test/product-fixtures";
import {
  errorResponse,
  installFetchMock,
  jsonResponse,
} from "../test/fetch-mock";

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function categoriesResponse() {
  return jsonResponse({
    success: true,
    data: {
      categories: [
        { id: "cat-1", name: "Clothing", slug: "clothing" },
        { id: "cat-2", name: "Shoes", slug: "shoes" },
      ],
    },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ShopPage", () => {
  it("clears all filters in one atomic update and closes the filter drawer", async () => {
    const mock = installFetchMock((url) => {
      if (url.includes("/api/v1/categories")) return categoriesResponse();
      return jsonResponse(backendListResponse());
    });

    render(
      <MemoryRouter
        initialEntries={[
          "/shop?search=shirt&category=clothing&gender=Men&in_stock=true&sort=price:asc&page=2",
        ]}
      >
        <ShopPage />
        <LocationDisplay />
      </MemoryRouter>,
    );

    expect(await screen.findByText("Shirt")).toBeInTheDocument();
    expect(screen.getByTestId("location").textContent).toContain("page=2");
    fireEvent.click(screen.getByRole("button", { name: /filters \(5\)/i }));

    const drawer = document.querySelector(".filter-drawer");
    expect(drawer).not.toBeNull();
    fireEvent.click(
      within(drawer as HTMLElement).getByRole("button", {
        name: /clear all filters/i,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("location").textContent).toBe("");
    });
    expect(document.querySelector(".filter-drawer")).toBeNull();
    expect(
      screen.getByRole("searchbox", { name: /search products by name/i }),
    ).toHaveValue("");
    expect(screen.getByRole("combobox")).toHaveValue("featured:desc");

    await waitFor(() => {
      const productCalls = mock.calls.filter((call) =>
        call.url.includes("/api/v1/products?"),
      );
      const lastUrl = productCalls[productCalls.length - 1]?.url ?? "";
      expect(lastUrl).not.toContain("search=");
      expect(lastUrl).not.toContain("category=");
      expect(lastUrl).not.toContain("gender=");
      expect(lastUrl).not.toContain("in_stock=");
      expect(lastUrl).not.toContain("page=2");
    });
    mock.restore();
  });

  it("updates the URL after debounced search input", async () => {
    const mock = installFetchMock((url) => {
      if (url.includes("/api/v1/categories")) return categoriesResponse();
      return jsonResponse(backendListResponse());
    });

    render(
      <MemoryRouter initialEntries={["/shop"]}>
        <ShopPage />
        <LocationDisplay />
      </MemoryRouter>,
    );
    await screen.findByText("Shirt");

    const search = screen.getByRole("searchbox", {
      name: /search products by name/i,
    });
    fireEvent.change(search, { target: { value: "jacket" } });

    await waitFor(
      () => {
        expect(screen.getByTestId("location").textContent).toContain(
          "search=jacket",
        );
      },
      { timeout: 1500 },
    );
    await waitFor(() => {
      expect(
        mock.calls.some((call) => call.url.includes("search=jacket")),
      ).toBe(true);
    });
    mock.restore();
  });

  it("retries a failed product request", async () => {
    let failProducts = true;
    const mock = installFetchMock((url) => {
      if (url.includes("/api/v1/categories")) return categoriesResponse();
      if (failProducts) {
        return errorResponse(
          {
            success: false,
            error: { code: "INTERNAL_ERROR", message: "Backend unavailable" },
          },
          500,
        );
      }
      return jsonResponse(
        backendListResponse([
          rawListItem({ id: "prod-2", slug: "jacket", name: "Jacket" }),
        ]),
      );
    });

    render(
      <MemoryRouter initialEntries={["/shop"]}>
        <ShopPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Could not load products/i),
    ).toBeInTheDocument();
    failProducts = false;
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    expect(await screen.findByText("Jacket")).toBeInTheDocument();
    mock.restore();
  });
});
