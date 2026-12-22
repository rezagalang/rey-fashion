import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CheckoutPage from "./CheckoutPage";
import {
  clearProductSnapshotCache,
  setProductVariantSnapshot,
  useCartStore,
} from "../store/cart-store";
import type { ProductDetailDto } from "../types/product-api";
import { installFetchMock, jsonResponse } from "../test/fetch-mock";

const product: ProductDetailDto["data"]["product"] = {
  id: "prod-1",
  slug: "shirt",
  name: "Shirt",
  description: "A shirt",
  price: 120000,
  category: { id: "cat-1", name: "Clothing", slug: "clothing" },
  gender: "MEN",
  images: [{ id: "img-1", url: "https://example.com/shirt.jpg", position: 0 }],
  featured: false,
  isNew: false,
  variants: [
    { id: "var-m-white", sku: "SKU-1", size: "M", color: "White", stock: 5 },
  ],
};

function backendProductResponse(
  overrides: Partial<ProductDetailDto["data"]["product"]> = {},
) {
  const next = { ...product, ...overrides };
  return jsonResponse({
    success: true,
    data: {
      product: {
        ...next,
        price: `${next.price}.00`,
      },
    },
  });
}

function renderCheckout(strict = false) {
  const page = (
    <MemoryRouter>
      <CheckoutPage />
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{page}</StrictMode> : page);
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
  setProductVariantSnapshot("shirt", {
    productId: "prod-1",
    name: "Shirt",
    price: "100000.00",
    variants: [
      { variantId: "var-m-white", size: "M", color: "White", stock: 5 },
    ],
  });
  useCartStore
    .getState()
    .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt");
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
});

describe("CheckoutPage", () => {
  it("revalidates and unlocks payment after price acknowledgment", async () => {
    const mock = installFetchMock(() => backendProductResponse());

    renderCheckout();

    const acknowledge = await screen.findByRole("button", {
      name: /acknowledge price/i,
    });
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    expect(proceed).toBeDisabled();

    fireEvent.click(acknowledge);

    await waitFor(() => {
      expect(proceed).toBeEnabled();
    });
    expect(
      screen.queryByRole("button", { name: /acknowledge price/i }),
    ).not.toBeInTheDocument();
    expect(mock.calls).toHaveLength(2);
    mock.restore();
  });

  it("performs a fresh backend verification every time Proceed is clicked", async () => {
    const mock = installFetchMock(() => backendProductResponse());
    renderCheckout();

    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    const callsBeforeProceed = mock.calls.length;
    fireEvent.click(proceed);

    expect(
      await screen.findByText(/checkout verified/i),
    ).toBeInTheDocument();
    expect(mock.calls).toHaveLength(callsBeforeProceed + 1);
    mock.restore();
  });

  it("blocks authorization when a fresh Proceed verification finds a new price", async () => {
    let currentPrice = 120000;
    const mock = installFetchMock(() =>
      backendProductResponse({ price: currentPrice }),
    );
    renderCheckout();

    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    currentPrice = 130000;
    fireEvent.click(proceed);

    const acknowledgeNewPrice = await screen.findByRole("button", {
      name: /acknowledge price.*130\.000/i,
    });
    expect(acknowledgeNewPrice).toBeInTheDocument();
    expect(screen.queryByText(/checkout verified/i)).not.toBeInTheDocument();
    expect(proceed).toBeDisabled();
    mock.restore();
  });

  it("aborts authorization if the cart changes while Proceed is verifying", async () => {
    let fetchCount = 0;
    let resolvePending: (response: ReturnType<typeof jsonResponse>) => void =
      () => undefined;
    const pending = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolvePending = resolve;
    });
    const mock = installFetchMock(() => {
      fetchCount += 1;
      if (fetchCount <= 2) return backendProductResponse();
      return pending;
    });

    renderCheckout();
    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    fireEvent.click(proceed);
    await waitFor(() => expect(fetchCount).toBe(3));

    act(() => {
      expect(useCartStore.getState().updateQuantity("var-m-white", 2)).toBe(
        true,
      );
    });
    act(() => {
      resolvePending(backendProductResponse());
    });

    expect(
      await screen.findByText(/bag changed during verification/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/checkout verified/i)).not.toBeInTheDocument();
    mock.restore();
  });

  it("keeps an older verification result from overwriting the newer cart state", async () => {
    let fetchCount = 0;
    let resolveOlder: (response: ReturnType<typeof jsonResponse>) => void =
      () => undefined;
    let resolveNewer: (response: ReturnType<typeof jsonResponse>) => void =
      () => undefined;
    const older = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveOlder = resolve;
    });
    const newer = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveNewer = resolve;
    });
    const mock = installFetchMock(() => {
      fetchCount += 1;
      if (fetchCount <= 2) return backendProductResponse();
      return fetchCount === 3 ? older : newer;
    });

    renderCheckout();
    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    fireEvent.click(proceed);
    await waitFor(() => expect(fetchCount).toBe(3));
    act(() => {
      expect(useCartStore.getState().updateQuantity("var-m-white", 2)).toBe(
        true,
      );
    });
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /proceed to payment|verifying/i }),
      ).toBeDisabled();
    });

    await act(async () => {
      resolveOlder(backendProductResponse());
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(fetchCount).toBe(4));
    expect(
      await screen.findByText(/bag changed during verification/i),
    ).toBeInTheDocument();
    await act(async () => {
      resolveNewer(backendProductResponse());
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(
      () => {
        expect(
          screen.getByRole("button", { name: /proceed to payment/i }),
        ).toBeEnabled();
      },
      { timeout: 3000 },
    );
    expect(screen.queryByText(/checkout verified/i)).not.toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    mock.restore();
  });

  it("prevents duplicate concurrent Proceed verification requests", async () => {
    let fetchCount = 0;
    let resolvePending: (response: ReturnType<typeof jsonResponse>) => void =
      () => undefined;
    const pending = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolvePending = resolve;
    });
    const mock = installFetchMock(() => {
      fetchCount += 1;
      if (fetchCount <= 2) return backendProductResponse();
      return pending;
    });

    renderCheckout();
    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    fireEvent.click(proceed);
    await waitFor(() => expect(fetchCount).toBe(3));
    expect(proceed).toBeDisabled();
    fireEvent.click(proceed);

    act(() => {
      resolvePending(backendProductResponse());
    });
    await screen.findByText(/checkout verified/i);
    expect(fetchCount).toBe(3);
    mock.restore();
  });

  it("blocks Proceed on malformed or failed backend verification", async () => {
    let fetchCount = 0;
    const mock = installFetchMock(() => {
      fetchCount += 1;
      if (fetchCount <= 2) return backendProductResponse();
      return jsonResponse({ success: true, data: {} });
    });

    renderCheckout();
    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    fireEvent.click(proceed);
    expect(
      await screen.findByText(/invalid response while verifying/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/checkout verified/i)).not.toBeInTheDocument();
    expect(proceed).toBeDisabled();
    mock.restore();
  });

  it("blocks on network failure during verification", async () => {
    let fetchCount = 0;
    const mock = installFetchMock(() => {
      fetchCount += 1;
      if (fetchCount <= 2) return backendProductResponse();
      throw new Error("offline");
    });

    renderCheckout();
    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    fireEvent.click(proceed);
    expect(
      await screen.findByText(/server could not be reached/i),
    ).toBeInTheDocument();
    expect(screen.queryByText(/checkout verified/i)).not.toBeInTheDocument();
    expect(proceed).toBeDisabled();
    mock.restore();
  });

  it("preserves valid acknowledgments under React StrictMode without looping", async () => {
    const mock = installFetchMock(() => backendProductResponse());
    renderCheckout(true);

    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(proceed).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: /acknowledge price/i }),
    ).not.toBeInTheDocument();
    expect(mock.calls).toHaveLength(3);
    mock.restore();
  });

  it("invalidates the rendered verified result immediately when the session resets", async () => {
    const mock = installFetchMock(() => backendProductResponse());
    renderCheckout();

    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());

    act(() => {
      useCartStore.getState().resetCheckoutSession();
    });

    expect(proceed).toBeDisabled();
    expect(screen.queryByText(/checkout verified/i)).not.toBeInTheDocument();
    mock.restore();
  });

  it("verifies every line during fresh Proceed verification", async () => {
    const secondProduct: ProductDetailDto["data"]["product"] = {
      ...product,
      id: "prod-2",
      slug: "jacket",
      name: "Jacket",
      variants: [
        { id: "var-l-black", sku: "SKU-2", size: "L", color: "Black", stock: 5 },
      ],
    };
    setProductVariantSnapshot("jacket", {
      productId: "prod-2",
      name: "Jacket",
      price: "120000.00",
      variants: [
        { variantId: "var-l-black", size: "L", color: "Black", stock: 5 },
      ],
    });
    useCartStore
      .getState()
      .addItem("prod-2", "L", "Black", 1, "var-l-black", "jacket");
    const mock = installFetchMock((url) =>
      url.includes("/jacket")
        ? backendProductResponse({
            ...secondProduct,
            variants: secondProduct.variants,
          })
        : backendProductResponse(),
    );
    renderCheckout();

    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());
    const callsBefore = mock.calls.length;
    fireEvent.click(proceed);

    expect(
      await screen.findByText(/checkout verified/i),
    ).toBeInTheDocument();
    const proceedCalls = mock.calls.slice(callsBefore).map((call) => call.url);
    expect(proceedCalls.some((url) => url.includes("/products/shirt"))).toBe(
      true,
    );
    expect(proceedCalls.some((url) => url.includes("/products/jacket"))).toBe(
      true,
    );
    expect(proceedCalls).toHaveLength(2);
    mock.restore();
  });

  it("resets checkout acknowledgments when the checkout session ends", async () => {
    const mock = installFetchMock(() => backendProductResponse());
    const { unmount } = renderCheckout();

    fireEvent.click(
      await screen.findByRole("button", { name: /acknowledge price/i }),
    );
    const proceed = screen.getByRole("button", {
      name: /proceed to payment/i,
    });
    await waitFor(() => expect(proceed).toBeEnabled());
    expect(useCartStore.getState().acknowledgments["var-m-white"]).toBe(120000);

    unmount();
    await waitFor(() => {
      expect(useCartStore.getState().acknowledgments).toEqual({});
      expect(useCartStore.getState().checkoutSessionActive).toBe(false);
    });
    mock.restore();
  });
});
