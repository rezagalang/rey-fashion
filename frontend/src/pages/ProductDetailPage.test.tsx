import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ProductDetailPage from "./ProductDetailPage";
import {
  clearProductSnapshotCache,
  useCartStore,
} from "../store/cart-store";
import {
  backendDetailResponse,
  backendListResponse,
  rawListItem,
} from "../test/product-fixtures";
import {
  errorResponse,
  installFetchMock,
  jsonResponse,
} from "../test/fetch-mock";

function renderDetail() {
  return render(
    <MemoryRouter initialEntries={["/product/shirt"]}>
      <Routes>
        <Route path="/product/:slug" element={<ProductDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ProductDetailPage", () => {
  it("keeps product detail and Add to Cart working when related products fail", async () => {
    const mock = installFetchMock((url) => {
      if (url.includes("/api/v1/products?")) {
        throw new Error("related products offline");
      }
      return jsonResponse(backendDetailResponse({ price: "289000.00" }));
    });

    renderDetail();

    expect(
      await screen.findByRole("heading", { name: "Shirt" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.getAllByText(/289\.000/).length).toBeGreaterThan(0);
    await waitFor(() => {
      expect(
        mock.calls.some(
          (call) =>
            call.url.includes("/api/v1/products?") &&
            call.url.includes("category=clothing"),
        ),
      ).toBe(true);
    });

    fireEvent.click(screen.getByRole("button", { name: /add to bag/i }));
    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(1);
    });
    expect(useCartStore.getState().items[0]).toMatchObject({
      id: "var-m-white",
      productId: "prod-1",
      productSlug: "shirt",
      variantId: "var-m-white",
      quantity: 1,
      unitPriceAtAdd: 289000,
      reconciliationStatus: "resolved",
    });
    expect(screen.queryByText(/Error loading product/i)).not.toBeInTheDocument();
    mock.restore();
  });

  it("renders related products returned by the backend", async () => {
    installFetchMock((url) => {
      if (url.includes("/api/v1/products?")) {
        return jsonResponse(
          backendListResponse([
            rawListItem(),
            rawListItem({
              id: "prod-2",
              slug: "jacket",
              name: "Jacket",
              price: "175000.00",
            }),
          ]),
        );
      }
      return jsonResponse(backendDetailResponse());
    });

    renderDetail();

    expect(
      await screen.findByRole("heading", { name: "Shirt" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "You may also like" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Jacket")).toBeInTheDocument();
    const jacketLinks = screen.getAllByRole("link", { name: "Jacket" });
    expect(jacketLinks.length).toBeGreaterThan(0);
    for (const link of jacketLinks) {
      expect(link).toHaveAttribute("href", "/product/jacket");
    }
  });

  it("retries the main detail request with a button instead of navigating away", async () => {
    let failDetail = true;
    const mock = installFetchMock((url) => {
      if (url.includes("/api/v1/products?")) {
        return jsonResponse(backendListResponse([]));
      }
      if (failDetail) {
        return errorResponse(
          {
            success: false,
            error: { code: "INTERNAL_ERROR", message: "Temporary failure" },
          },
          500,
        );
      }
      return jsonResponse(backendDetailResponse());
    });

    renderDetail();

    expect(await screen.findByText(/Error loading product/i)).toBeInTheDocument();
    expect(screen.getByText("Temporary failure")).toBeInTheDocument();
    const retry = screen.getByRole("button", { name: /try again/i });
    expect(retry).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /try again/i })).toBeNull();

    failDetail = false;
    fireEvent.click(retry);

    expect(
      await screen.findByRole("heading", { name: "Shirt" }),
    ).toBeInTheDocument();
    const detailCalls = mock.calls.filter(
      (call) => call.url === "/api/v1/products/shirt",
    );
    expect(detailCalls.length).toBeGreaterThanOrEqual(2);
    mock.restore();
  });
});
