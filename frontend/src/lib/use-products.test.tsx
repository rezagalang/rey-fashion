import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { useProducts, useRelatedProducts } from "./use-products";
import {
  backendListResponse,
  rawListItem,
} from "../test/product-fixtures";
import {
  errorResponse,
  installFetchMock,
  jsonResponse,
} from "../test/fetch-mock";

function categoriesResponse() {
  return jsonResponse({
    success: true,
    data: {
      categories: [{ id: "cat-1", name: "Clothing", slug: "clothing" }],
    },
  });
}

function useProductsWithLocation() {
  return {
    products: useProducts(),
    location: useLocation(),
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter
      initialEntries={["/shop?category=clothing&page=2&limit=10"]}
    >
      {children}
    </MemoryRouter>
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useProducts", () => {
  it("normalizes list prices and composes URL filter updates atomically", async () => {
    const mock = installFetchMock((url) => {
      if (url.includes("/api/v1/categories")) return categoriesResponse();
      return jsonResponse(
        backendListResponse([
          rawListItem({ price: "150000.00" }),
        ]),
      );
    });

    const { result } = renderHook(() => useProductsWithLocation(), { wrapper });
    await waitFor(() => {
      expect(result.current.products.products).toHaveLength(1);
    });
    expect(result.current.products.products[0].price).toBe(150000);
    expect(result.current.products.page).toBe(2);
    expect(result.current.products.limit).toBe(10);

    const initialSetters = {
      setCategory: result.current.products.setCategory,
      setGender: result.current.products.setGender,
      setInStock: result.current.products.setInStock,
      setPage: result.current.products.setPage,
      setSearch: result.current.products.setSearch,
      setSort: result.current.products.setSort,
      setLimit: result.current.products.setLimit,
      clearAllFilters: result.current.products.clearAllFilters,
    };

    act(() => {
      result.current.products.setGender("Men");
      result.current.products.setInStock("true");
      result.current.products.setPage(3);
    });

    await waitFor(() => {
      const params = new URLSearchParams(result.current.location.search);
      expect(params.get("category")).toBe("clothing");
      expect(params.get("gender")).toBe("Men");
      expect(params.get("in_stock")).toBe("true");
      expect(params.get("page")).toBe("3");
      expect(params.get("limit")).toBe("10");
    });

    expect(result.current.products.setCategory).toBe(initialSetters.setCategory);
    expect(result.current.products.setGender).toBe(initialSetters.setGender);
    expect(result.current.products.setInStock).toBe(initialSetters.setInStock);
    expect(result.current.products.setPage).toBe(initialSetters.setPage);
    expect(result.current.products.setSearch).toBe(initialSetters.setSearch);
    expect(result.current.products.setSort).toBe(initialSetters.setSort);
    expect(result.current.products.setLimit).toBe(initialSetters.setLimit);
    expect(result.current.products.clearAllFilters).toBe(
      initialSetters.clearAllFilters,
    );

    act(() => {
      result.current.products.clearAllFilters();
    });
    await waitFor(() => {
      expect(result.current.location.search).toBe("");
    });
    expect(result.current.products.category).toBe("");
    expect(result.current.products.page).toBe(1);
    expect(mock.calls.some((call) => call.url.includes("category=clothing"))).toBe(
      true,
    );
    mock.restore();
  });

  it("isolates related product failures as an empty list", async () => {
    const mock = installFetchMock(() =>
      errorResponse(
        {
          success: false,
          error: { code: "INTERNAL_ERROR", message: "Backend unavailable" },
        },
        500,
      ),
    );

    const { result } = renderHook(
      () => useRelatedProducts("clothing", "shirt"),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.relatedLoading).toBe(false);
      expect(result.current.products).toEqual([]);
    });
    expect(mock.calls[0]?.url).toContain("category=clothing");
    mock.restore();
  });
});
