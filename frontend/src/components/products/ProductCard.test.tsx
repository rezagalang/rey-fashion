import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProductCard from "./ProductCard";
import {
  clearProductSnapshotCache,
  getProductVariantSnapshot,
  useCartStore,
} from "../../store/cart-store";
import type { ProductListItemDto } from "../../types/product-api";
import {
  errorResponse,
  installFetchMock,
  jsonResponse,
} from "../../test/fetch-mock";

const listProduct: ProductListItemDto = {
  id: "prod-1",
  slug: "shirt",
  name: "Shirt",
  description: "A shirt",
  price: 150000,
  category: { id: "cat-1", name: "Clothing", slug: "clothing" },
  gender: "MEN",
  images: [
    {
      id: "img-1",
      url: "https://example.com/shirt.jpg",
      alt: "Shirt",
      position: 0,
    },
  ],
  featured: false,
  isNew: true,
};

function detailResponse(price = "150000.00") {
  return jsonResponse({
    success: true,
    data: {
      product: {
        id: "prod-1",
        slug: "shirt",
        name: "Shirt",
        description: "A shirt",
        price,
        category: { id: "cat-1", name: "Clothing", slug: "clothing" },
        gender: "MEN",
        images: [
          {
            id: "img-1",
            url: "https://example.com/shirt.jpg",
            alt: "Shirt",
            position: 0,
          },
        ],
        featured: false,
        isNew: true,
        variants: [
          {
            id: "var-1",
            sku: "SKU-1",
            size: "M",
            color: "White",
            stock: 5,
          },
        ],
      },
    },
  });
}

function renderCard() {
  return render(
    <MemoryRouter>
      <ProductCard product={listProduct} />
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

describe("ProductCard quick add", () => {
  it("uses fresh backend detail price and variant snapshot for quick add", async () => {
    const mock = installFetchMock(() => detailResponse("175000.00"));
    renderCard();

    fireEvent.click(
      screen.getByRole("button", { name: /quick add shirt to bag/i }),
    );
    const submit = await screen.findByRole("button", {
      name: /add to bag/i,
    });
    expect(submit).toHaveTextContent(/175\.000/);
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(1);
    });
    const item = useCartStore.getState().items[0];
    expect(item).toMatchObject({
      id: "var-1",
      productId: "prod-1",
      productSlug: "shirt",
      variantId: "var-1",
      size: "M",
      color: "White",
      quantity: 1,
      reconciliationStatus: "resolved",
      unitPriceAtAdd: 175000,
    });
    expect(getProductVariantSnapshot("shirt")?.price).toBe(175000);
    expect(mock.calls[0]?.url).toContain("/api/v1/products/shirt");
    mock.restore();
  });

  it("refetches backend detail when quick add is reopened", async () => {
    let price = "150000.00";
    const mock = installFetchMock(() => detailResponse(price));
    renderCard();

    const quickAdd = screen.getByRole("button", {
      name: /quick add shirt to bag/i,
    });
    fireEvent.click(quickAdd);
    await screen.findByRole("button", { name: /add to bag/i });
    fireEvent.click(quickAdd);

    price = "175000.00";
    fireEvent.click(quickAdd);
    const submit = await screen.findByRole("button", {
      name: /add to bag/i,
    });
    await waitFor(() => {
      expect(submit).toHaveTextContent(/175\.000/);
    });
    expect(mock.calls).toHaveLength(2);
    mock.restore();
  });

  it("shows backend errors and does not add when detail fetch fails", async () => {
    const mock = installFetchMock(() =>
      errorResponse(
        {
          success: false,
          error: { code: "INTERNAL_ERROR", message: "Backend unavailable" },
        },
        500,
      ),
    );
    renderCard();

    fireEvent.click(
      screen.getByRole("button", { name: /quick add shirt to bag/i }),
    );
    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent(/Backend unavailable/i);
    expect(screen.getByRole("button", { name: /add to bag/i })).toBeDisabled();
    expect(useCartStore.getState().items).toHaveLength(0);
    mock.restore();
  });
});
