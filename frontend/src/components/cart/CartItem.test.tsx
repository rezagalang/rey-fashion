import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import CartItem from "./CartItem";
import {
  clearProductSnapshotCache,
  getCartFingerprint,
  setProductVariantSnapshot,
  useCartStore,
  type CartLineExtended,
} from "../../store/cart-store";
import type { CartProduct } from "../../types/product";
import { installFetchMock, jsonResponse } from "../../test/fetch-mock";

const backendProduct: CartProduct = {
  id: "prod-backend",
  slug: "shirt",
  name: "Shirt",
  price: 150000,
  category: "Clothing",
  gender: "Men",
  images: ["https://example.com/shirt.jpg"],
  availableSizes: ["M", "L"],
  availableColors: ["White", "Black"],
  stock: 5,
  variants: [
    { id: "var-1", size: "M", color: "White", stock: 5 },
    { id: "var-2", size: "L", color: "Black", stock: 2 },
  ],
  source: "backend",
};

const staticProduct: CartProduct = {
  id: "p-01",
  slug: "essential-oversized-shirt",
  name: "Essential Oversized Shirt",
  price: 289000,
  category: "Clothing",
  gender: "Men",
  images: ["https://example.com/static.jpg"],
  availableSizes: ["M"],
  availableColors: ["White"],
  stock: 1,
  variants: [],
  source: "static",
};

function resolvedLine(
  overrides: Partial<CartLineExtended> = {},
): CartLineExtended {
  return {
    id: "var-1",
    productId: "prod-backend",
    size: "M",
    color: "White",
    quantity: 4,
    variantId: "var-1",
    productSlug: "shirt",
    reconciliationStatus: "resolved",
    unitPriceAtAdd: 150000,
    ...overrides,
  };
}

function QuantityHarness({ product }: { product: CartProduct }) {
  const line = useCartStore((state) => state.items[0]);
  if (!line) return null;
  return <CartItem line={line} product={product} />;
}

function renderItem(ui: ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

function rawDetailResponse() {
  return jsonResponse({
    success: true,
    data: {
      product: {
        id: "prod-backend",
        slug: "shirt",
        name: "Shirt",
        description: "A shirt",
        price: "150000.00",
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
        isNew: false,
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

describe("CartItem", () => {
  it("uses backend variant stock as the quantity cap for resolved lines", async () => {
    setProductVariantSnapshot("shirt", {
      productId: "prod-backend",
      name: "Shirt",
      price: "150000.00",
      variants: [
        { variantId: "var-1", size: "M", color: "White", stock: 5 },
      ],
    });
    useCartStore.setState({ items: [resolvedLine()] });

    renderItem(<QuantityHarness product={backendProduct} />);
    const increase = screen.getByRole("button", { name: /increase quantity/i });
    expect(increase).toBeEnabled();

    fireEvent.click(increase);
    await waitFor(() => {
      expect(useCartStore.getState().items[0].quantity).toBe(5);
    });
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /increase quantity/i }),
      ).toBeDisabled();
    });
  });

  it("does not cap static fallback lines with static catalog stock and discloses fallback pricing", () => {
    const onRetry = vi.fn();
    const legacyLine: CartLineExtended = {
      id: "p-01::M::White",
      productId: "p-01",
      size: "M",
      color: "White",
      quantity: 2,
      reconciliationStatus: "legacy",
    };
    useCartStore.setState({ items: [legacyLine] });

    renderItem(
      <CartItem line={legacyLine} product={staticProduct} onRetry={onRetry} />,
    );

    expect(
      screen.getByText(/Saved catalog price \(unverified\)/i),
    ).toBeInTheDocument();
    expect(screen.getByRole("note").textContent).toMatch(
      /Unverified estimate.*excluded from the verified subtotal/i,
    );
    const increase = screen.getByRole("button", {
      name: /increase quantity/i,
    });
    expect(increase).toBeEnabled();
    fireEvent.click(increase);
    expect(useCartStore.getState().items[0].quantity).toBe(3);
    fireEvent.click(
      screen.getByRole("button", { name: /retry backend verification/i }),
    );
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps an ambiguous entry unchanged when the user chooses keep as separate entry", () => {
    const ambiguous = resolvedLine({
      id: "ambiguous-1",
      quantity: 2,
      variantId: undefined,
      productId: "p-01",
      productSlug: "shirt",
      reconciliationStatus: "ambiguous",
      unitPriceAtAdd: 150000,
    });
    useCartStore.setState({ items: [ambiguous] });
    useCartStore.getState().acknowledgePrice("ambiguous-1", 150000);
    const before = useCartStore.getState();
    const beforeFingerprint = getCartFingerprint(before.items);

    renderItem(<CartItem line={ambiguous} product={backendProduct} />);
    expect(
      screen.getByRole("button", { name: /increase quantity/i }),
    ).toBeDisabled();
    fireEvent.click(
      screen.getByRole("button", { name: /resolve saved item/i }),
    );
    expect(
      screen.getByRole("button", { name: /keep as separate entry/i }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: /keep as separate entry/i }),
    );
    expect(
      screen.getByRole("button", { name: /resolve saved item/i }),
    ).toBeInTheDocument();

    const after = useCartStore.getState();
    expect(after.items).toEqual(before.items);
    expect(after.cartRevision).toBe(before.cartRevision);
    expect(getCartFingerprint(after.items)).toBe(beforeFingerprint);
    expect(after.acknowledgments).toEqual({ "ambiguous-1": 150000 });
  });

  it("cancels a pending explicit resolution without changing the cart", async () => {
    const ambiguous = resolvedLine({
      id: "ambiguous-1",
      quantity: 2,
      variantId: undefined,
      productId: "prod-backend",
      productSlug: "shirt",
      reconciliationStatus: "ambiguous",
    });
    useCartStore.setState({ items: [ambiguous] });
    let resolveFetch: (value: ReturnType<typeof jsonResponse>) => void = () =>
      undefined;
    const pending = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveFetch = resolve;
    });
    const mock = installFetchMock(() => pending);
    const before = useCartStore.getState();

    renderItem(<CartItem line={ambiguous} product={backendProduct} />);
    fireEvent.click(
      screen.getByRole("button", { name: /resolve saved item/i }),
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: /select exact variant/i }),
      { target: { value: "var-1" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: /confirm resolution/i }),
    );
    fireEvent.click(await screen.findByRole("button", { name: /^cancel$/i }));
    resolveFetch(rawDetailResponse());

    await waitFor(() => {
      expect(screen.getByText(/resolution cancelled/i)).toBeInTheDocument();
    });
    expect(useCartStore.getState().items).toEqual(before.items);
    expect(useCartStore.getState().cartRevision).toBe(before.cartRevision);
    mock.restore();
  });

  it("aborts a pending explicit resolution on unmount", async () => {
    const ambiguous = resolvedLine({
      id: "ambiguous-1",
      quantity: 2,
      variantId: undefined,
      productId: "prod-backend",
      productSlug: "shirt",
      reconciliationStatus: "ambiguous",
    });
    useCartStore.setState({ items: [ambiguous] });
    let resolveFetch: (value: ReturnType<typeof jsonResponse>) => void = () =>
      undefined;
    const pending = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveFetch = resolve;
    });
    const mock = installFetchMock(() => pending);
    const before = useCartStore.getState();

    const view = renderItem(
      <CartItem line={ambiguous} product={backendProduct} />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: /resolve saved item/i }),
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: /select exact variant/i }),
      { target: { value: "var-1" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: /confirm resolution/i }),
    );
    view.unmount();
    resolveFetch(rawDetailResponse());
    await Promise.resolve();
    await Promise.resolve();

    expect(useCartStore.getState().items).toEqual(before.items);
    expect(useCartStore.getState().cartRevision).toBe(before.cartRevision);
    mock.restore();
  });

  it("requires explicit merge confirmation for a colliding explicit resolution", async () => {
    const existing = resolvedLine({ quantity: 1 });
    const ambiguous = resolvedLine({
      id: "ambiguous-1",
      quantity: 2,
      variantId: undefined,
      productId: "prod-backend",
      reconciliationStatus: "ambiguous",
      unitPriceAtAdd: 150000,
    });
    useCartStore.setState({ items: [existing, ambiguous] });
    useCartStore.getState().acknowledgePrice("var-1", 150000);
    useCartStore.getState().acknowledgePrice("ambiguous-1", 150000);
    const mock = installFetchMock(() => rawDetailResponse());

    renderItem(<CartItem line={ambiguous} product={backendProduct} />);
    fireEvent.click(
      screen.getByRole("button", { name: /resolve saved item/i }),
    );
    fireEvent.change(
      screen.getByRole("combobox", { name: /select exact variant/i }),
      { target: { value: "var-1" } },
    );
    const checkbox = await screen.findByRole("checkbox");
    expect(checkbox).not.toBeChecked();

    fireEvent.click(
      screen.getByRole("button", { name: /confirm resolution/i }),
    );
    expect(
      await screen.findByText(/already exists in your bag/i),
    ).toBeInTheDocument();
    expect(useCartStore.getState().items).toHaveLength(2);

    fireEvent.click(checkbox);
    fireEvent.click(
      screen.getByRole("button", { name: /confirm resolution/i }),
    );

    await waitFor(() => {
      expect(useCartStore.getState().items).toHaveLength(1);
    });
    const state = useCartStore.getState();
    expect(state.items[0]).toMatchObject({
      id: "var-1",
      variantId: "var-1",
      quantity: 3,
      reconciliationStatus: "resolved",
    });
    expect(state.items[0].unitPriceAtAdd).toBeUndefined();
    expect(state.acknowledgments).toEqual({});
    mock.restore();
  });
});
