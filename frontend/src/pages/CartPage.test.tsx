import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CartPage from "./CartPage";
import {
  clearProductSnapshotCache,
  setProductVariantSnapshot,
  useCartStore,
} from "../store/cart-store";
import type { ProductDetailDto } from "../types/product-api";
import {
  errorResponse,
  installFetchMock,
  jsonResponse,
} from "../test/fetch-mock";

const backendProduct: ProductDetailDto["data"]["product"] = {
  id: "prod-backend",
  slug: "essential-oversized-shirt",
  name: "Essential Oversized Shirt",
  description: "A shirt",
  price: 150000,
  category: { id: "cat-1", name: "Clothing", slug: "clothing" },
  gender: "MEN",
  images: [{ id: "img-1", url: "https://example.com/shirt.jpg", position: 0 }],
  featured: false,
  isNew: false,
  variants: [
    { id: "var-1", sku: "SKU-1", size: "M", color: "White", stock: 5 },
  ],
};

function backendProductResponse() {
  return jsonResponse({
    success: true,
    data: {
      product: {
        ...backendProduct,
        price: `${backendProduct.price}.00`,
      },
    },
  });
}

beforeEach(() => {
  localStorage.clear();
  clearProductSnapshotCache();
  useCartStore.setState({
    items: [],
    cartRevision: 0,
    checkoutSessionId: 0,
    checkoutSessionActive: false,
    checkoutSessionToken: null,
    acknowledgments: {},
  });
  setProductVariantSnapshot("essential-oversized-shirt", {
    productId: backendProduct.id,
    name: backendProduct.name,
    price: `${backendProduct.price}.00`,
    variants: [
      { variantId: "var-1", size: "M", color: "White", stock: 5 },
    ],
  });
  useCartStore
    .getState()
    .addItem(
      "prod-backend",
      "M",
      "White",
      2,
      "var-1",
      "essential-oversized-shirt",
    );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CartPage", () => {
  it("resolves product price from the backend first instead of the static catalog", async () => {
    const mock = installFetchMock(() => backendProductResponse());

    render(
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("Essential Oversized Shirt"),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/150\.000/).length).toBeGreaterThan(0);
    // Static catalog price for this slug is 289000 and must not be used.
    expect(screen.queryByText(/289\.000/)).not.toBeInTheDocument();
    expect(mock.calls[0]?.url).toContain(
      "/api/v1/products/essential-oversized-shirt",
    );
    expect(
      screen.queryByText(/Unverified estimate/i),
    ).not.toBeInTheDocument();
    mock.restore();
  });

  it("excludes a backend line whose quantity exceeds fresh variant stock", async () => {
    const mock = installFetchMock(() =>
      jsonResponse({
        success: true,
        data: {
          product: {
            ...backendProduct,
            price: "150000.00",
            variants: [
              {
                id: "var-1",
                sku: "SKU-1",
                size: "M",
                color: "White",
                stock: 1,
              },
            ],
          },
        },
      }),
    );

    render(
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText("Essential Oversized Shirt"),
    ).toBeInTheDocument();
    const summary = document.querySelector(".cart-summary");
    expect(summary?.textContent).toContain("Verified subtotal");
    expect(summary?.textContent).not.toContain("300.000");
    mock.restore();
  });

  it("discloses fallback prices, excludes them from verified totals, and retries", async () => {
    let shouldFail = true;
    const mock = installFetchMock(() =>
      shouldFail
        ? errorResponse(
            {
              success: false,
              error: { code: "INTERNAL_ERROR", message: "Backend unavailable" },
            },
            500,
          )
        : backendProductResponse(),
    );

    render(
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/Unverified estimate from saved catalog information/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Saved catalog price \(unverified\)/i),
    ).toBeInTheDocument();

    const summary = document.querySelector(".cart-summary");
    expect(summary).not.toBeNull();
    expect(summary?.textContent).not.toContain("289.000");
    expect(summary?.textContent).not.toContain("300.000");
    expect(summary?.textContent).toContain("Verified subtotal");

    shouldFail = false;
    fireEvent.click(
      screen.getByRole("button", { name: /retry backend verification/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByText(/Unverified estimate from saved catalog information/i),
      ).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(
        document.querySelector(".cart-summary")?.textContent,
      ).toContain("300.000");
    });
    expect(
      screen.queryByText(/Saved catalog price \(unverified\)/i),
    ).not.toBeInTheDocument();
    expect(mock.calls.length).toBeGreaterThanOrEqual(2);
    mock.restore();
  });
});
