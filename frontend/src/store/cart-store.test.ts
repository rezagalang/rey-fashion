import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CART_LOCALSTORAGE_KEY,
  PRODUCT_SNAPSHOT_TTL_MS,
  clearProductSnapshotCache,
  getCartFingerprint,
  setProductVariantSnapshot,
  useCartStore,
} from "./cart-store";
import type { ProductDetailDto } from "../types/product-api";
import type { CartLineExtended } from "./cart-store";
import { errorResponse, installFetchMock, jsonResponse } from "../test/fetch-mock";

function makeProduct(
  overrides: Partial<ProductDetailDto["data"]["product"]> = {},
): ProductDetailDto["data"]["product"] {
  return {
    id: "prod-1",
    slug: "shirt",
    name: "Shirt",
    description: "A shirt",
    price: 100000,
    category: { id: "cat-1", name: "Clothing", slug: "clothing" },
    gender: "MEN",
    images: [{ id: "img-1", url: "https://example.com/shirt.jpg", position: 0 }],
    featured: false,
    isNew: false,
    variants: [
      { id: "var-m-white", sku: "SKU-M-W", size: "M", color: "White", stock: 5 },
      { id: "var-l-black", sku: "SKU-L-B", size: "L", color: "Black", stock: 2 },
    ],
    ...overrides,
  };
}

function backendDetailResponse(
  product: ProductDetailDto["data"]["product"],
) {
  return jsonResponse({
    success: true,
    data: {
      product: {
        ...product,
        price: `${product.price}.00`,
      },
    },
  });
}

function seedSnapshot(product: ProductDetailDto["data"]["product"] = makeProduct()) {
  setProductVariantSnapshot(product.slug, {
    productId: product.id,
    name: product.name,
    price: product.price,
    variants: product.variants.map((variant) => ({
      variantId: variant.id,
      size: variant.size,
      color: variant.color,
      stock: variant.stock,
    })),
  });
  return product;
}

async function seedPersistedItems(items: unknown[]) {
  localStorage.setItem(
    CART_LOCALSTORAGE_KEY,
    JSON.stringify({ state: { items }, version: 1 }),
  );
  await useCartStore.persist.rehydrate();
}

beforeEach(() => {
  vi.useRealTimers();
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
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("cart store persistence and legacy migration", () => {
  it("rehydrates legacy entries without discarding or clamping invalid quantities", async () => {
    await seedPersistedItems([
      {
        id: "p-01::M::White",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 2,
      },
      {
        id: "legacy-zero",
        productId: "p-02",
        size: "S",
        color: "Black",
        quantity: 0,
      },
    ]);

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      id: "p-01::M::White",
      quantity: 2,
      reconciliationStatus: "legacy",
    });
    expect(items[1].quantity).toBe(0);
    expect(items[1].reconciliationStatus).toBe("legacy");
  });

  it("keeps the rey-fashion-cart key and persists only cart items", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);
    useCartStore.getState().startCheckoutSession();
    useCartStore.getState().acknowledgePrice("var-m-white", 100000);

    const raw = JSON.parse(
      localStorage.getItem(CART_LOCALSTORAGE_KEY) ?? "{}",
    ) as {
      version?: number;
      state?: Record<string, unknown>;
    };
    expect(raw.version).toBe(1);
    expect(Array.isArray(raw.state?.items)).toBe(true);
    expect((raw.state?.items as unknown[]).length).toBe(1);
    expect(raw.state?.checkoutSessionId).toBeUndefined();
    expect(raw.state?.checkoutSessionActive).toBeUndefined();
    expect(raw.state?.acknowledgments).toBeUndefined();
  });
});

describe("cart reconciliation", () => {
  it("creates a backend-identified entry when there are zero legacy matches", () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 2, "var-m-white", "shirt"),
    ).toBe(true);

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "var-m-white",
      variantId: "var-m-white",
      productSlug: "shirt",
      quantity: 2,
      unitPriceAtAdd: 100000,
      reconciliationStatus: "resolved",
    });
  });

  it("reconciles and merges exactly one matching legacy entry", async () => {
    const product = seedSnapshot(
      makeProduct({
        id: "prod-shirt",
        slug: "essential-oversized-shirt",
        variants: [
          { id: "var-shirt-m", sku: "S-M", size: "M", color: "White", stock: 10 },
        ],
      }),
    );
    await seedPersistedItems([
      {
        id: "p-01::M::White",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 2,
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem(product.id, "M", "White", 1, "var-shirt-m", product.slug),
    ).toBe(true);

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "var-shirt-m",
      variantId: "var-shirt-m",
      quantity: 3,
      reconciliationStatus: "resolved",
    });
  });

  it("preserves multiple matching legacy entries and marks them ambiguous", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "legacy-a",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 1,
      },
      {
        id: "legacy-b",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 1,
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.reconciliationStatus === "ambiguous")).toBe(
      true,
    );
    expect(items.some((item) => item.variantId === "var-m-white")).toBe(false);
  });
});

describe("cart snapshot freshness", () => {
  it("rejects variant-aware mutations without a fresh backend snapshot", () => {
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);

    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);

    clearProductSnapshotCache();
    expect(useCartStore.getState().updateQuantity("var-m-white", 2)).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(1);
  });

  it("rejects stale snapshots for synchronous mutations", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    seedSnapshot();

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);

    vi.setSystemTime(Date.now() + PRODUCT_SNAPSHOT_TTL_MS + 1);
    expect(useCartStore.getState().updateQuantity("var-m-white", 2)).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(1);
  });
});

describe("cart quantity validation", () => {
  it("rejects invalid quantities uniformly and never clamps to 1", async () => {
    seedSnapshot();
    const invalidQuantities = [
      0,
      -1,
      1.5,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ];

    for (const quantity of invalidQuantities) {
      expect(
        useCartStore
          .getState()
          .addItem("prod-1", "M", "White", quantity, "var-m-white", "shirt"),
      ).toBe(false);
    }
    expect(useCartStore.getState().items).toHaveLength(0);

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 2, "var-m-white", "shirt"),
    ).toBe(true);

    for (const quantity of invalidQuantities) {
      expect(useCartStore.getState().updateQuantity("var-m-white", quantity)).toBe(
        false,
      );
    }
    expect(useCartStore.getState().items[0].quantity).toBe(2);

    await seedPersistedItems([
      {
        id: "legacy-line",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 2,
      },
    ]);
    expect(useCartStore.getState().updateQuantity("legacy-line", 0)).toBe(false);
    expect(useCartStore.getState().updateQuantity("legacy-line", 1.5)).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(2);
    expect(useCartStore.getState().updateQuantity("legacy-line", 3)).toBe(true);
    expect(useCartStore.getState().items[0].quantity).toBe(3);
  });
});

describe("cart variant updates", () => {
  it("requires an exact target variant UUID and fresh snapshot", () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);

    expect(useCartStore.getState().updateVariant("var-m-white", "L")).toBe(false);
    expect(useCartStore.getState().updateVariant("var-m-white", "M")).toBe(false);
    expect(
      useCartStore.getState().updateVariant("var-m-white", "var-l-black"),
    ).toBe(true);

    const line = useCartStore.getState().items[0];
    expect(line).toMatchObject({
      id: "var-l-black",
      variantId: "var-l-black",
      size: "L",
      color: "Black",
      quantity: 1,
    });

    clearProductSnapshotCache();
    expect(
      useCartStore.getState().updateVariant("var-l-black", "var-m-white"),
    ).toBe(false);
  });

  it("rejects variant moves that exceed destination stock", () => {
    seedSnapshot(
      makeProduct({
        variants: [
          { id: "var-m-white", sku: "A", size: "M", color: "White", stock: 5 },
          { id: "var-l-black", sku: "B", size: "L", color: "Black", stock: 1 },
        ],
      }),
    );
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 2, "var-m-white", "shirt"),
    ).toBe(true);
    expect(
      useCartStore.getState().updateVariant("var-m-white", "var-l-black"),
    ).toBe(false);
    expect(useCartStore.getState().items[0].variantId).toBe("var-m-white");
  });
});

describe("checkout revalidation and price acknowledgment", () => {
  it("requires acknowledgment on price change and invalidates stale acknowledgments", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);

    let currentPrice = 120000;
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ price: currentPrice })),
    );

    const first = await useCartStore.getState().revalidateCheckoutStock();
    expect(first.allValid).toBe(false);
    expect(first.blockedItems[0]).toMatchObject({
      lineId: "var-m-white",
      reason: "price-acknowledgment-required",
      currentPrice: 120000,
      previousPrice: 100000,
    });

    expect(
      useCartStore.getState().acknowledgePrice("var-m-white", 120000),
    ).toBe(true);
    const second = await useCartStore.getState().revalidateCheckoutStock();
    expect(second.allValid).toBe(true);
    expect(second.blockedItems).toHaveLength(0);

    // Revalidating within the same session preserves the valid acknowledgment.
    const third = await useCartStore.getState().revalidateCheckoutStock();
    expect(third.allValid).toBe(true);

    // A new backend price invalidates the previous acknowledgment.
    currentPrice = 130000;
    const fourth = await useCartStore.getState().revalidateCheckoutStock();
    expect(fourth.allValid).toBe(false);
    expect(fourth.blockedItems[0]).toMatchObject({
      reason: "price-acknowledgment-required",
      currentPrice: 130000,
      previousPrice: 100000,
    });
    expect(useCartStore.getState().acknowledgments["var-m-white"]).toBeUndefined();
    mock.restore();
  });

  it("allows missing unitPriceAtAdd after explicit acknowledgment of current price", async () => {
    useCartStore.setState({
      items: [
        {
          id: "var-m-white",
          productId: "prod-1",
          size: "M",
          color: "White",
          quantity: 1,
          variantId: "var-m-white",
          productSlug: "shirt",
          reconciliationStatus: "resolved",
        },
      ],
    });

    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ price: 100000 })),
    );

    const before = await useCartStore.getState().revalidateCheckoutStock();
    expect(before.allValid).toBe(false);
    expect(before.blockedItems[0]).toMatchObject({
      reason: "price-acknowledgment-required",
      missingHistoricalPrice: true,
      currentPrice: 100000,
    });

    expect(
      useCartStore.getState().acknowledgePrice("var-m-white", 100000),
    ).toBe(true);
    const after = await useCartStore.getState().revalidateCheckoutStock();
    expect(after.allValid).toBe(true);
    expect(after.blockedItems).toHaveLength(0);
    mock.restore();
  });

  it("resets acknowledgments only on new or ended checkout sessions", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ price: 120000 })),
    );

    useCartStore.getState().startCheckoutSession();
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).allValid,
    ).toBe(false);
    useCartStore.getState().acknowledgePrice("var-m-white", 120000);
    expect(useCartStore.getState().acknowledgments["var-m-white"]).toBe(120000);

    // Starting again while the session is active preserves acknowledgments.
    useCartStore.getState().startCheckoutSession();
    expect(useCartStore.getState().acknowledgments["var-m-white"]).toBe(120000);
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).allValid,
    ).toBe(true);

    // Ending the session resets acknowledgments.
    useCartStore.getState().endCheckoutSession();
    expect(useCartStore.getState().acknowledgments).toEqual({});

    useCartStore.getState().startCheckoutSession();
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).allValid,
    ).toBe(false);
    mock.restore();
  });

  it("blocks legacy entries and backend failures instead of using static catalog data", async () => {
    await seedPersistedItems([
      {
        id: "p-01::M::White",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 1,
      },
    ]);

    const legacyFetch = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );
    const legacyResult = await useCartStore.getState().revalidateCheckoutStock();
    expect(legacyResult.allValid).toBe(false);
    expect(legacyResult.blockedItems[0].reason).toBe("legacy-entry");
    expect(legacyFetch.calls).toHaveLength(0);
    legacyFetch.restore();

    seedSnapshot();
    useCartStore.setState({
      items: [
        {
          id: "var-m-white",
          productId: "prod-1",
          size: "M",
          color: "White",
          quantity: 1,
          variantId: "var-m-white",
          productSlug: "shirt",
          reconciliationStatus: "resolved",
          unitPriceAtAdd: 100000,
        },
      ],
    });
    const failureMock = installFetchMock(() =>
      errorResponse(
        {
          success: false,
          error: { code: "PRODUCT_NOT_FOUND", message: "Product not available" },
        },
        404,
      ),
    );
    const failureResult = await useCartStore
      .getState()
      .revalidateCheckoutStock();
    expect(failureResult.allValid).toBe(false);
    expect(failureResult.blockedItems[0].reason).toBe("product-unavailable");
    failureMock.restore();
  });

  it("blocks insufficient stock and missing variants from fresh backend data", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 2, "var-m-white", "shirt"),
    ).toBe(true);

    let product = makeProduct({
      variants: [
        { id: "var-m-white", sku: "A", size: "M", color: "White", stock: 1 },
      ],
    });
    const mock = installFetchMock(() => backendDetailResponse(product));

    const stockResult = await useCartStore.getState().revalidateCheckoutStock();
    expect(stockResult.allValid).toBe(false);
    expect(stockResult.blockedItems[0]).toMatchObject({
      reason: "insufficient-stock",
      availableStock: 1,
    });

    product = makeProduct({ variants: [] });
    const variantResult = await useCartStore.getState().revalidateCheckoutStock();
    expect(variantResult.allValid).toBe(false);
    expect(variantResult.blockedItems[0].reason).toBe("variant-unavailable");
    mock.restore();
  });
});

describe("ambiguous entry barriers and explicit resolution", () => {
  it("never mutates ambiguous entries during automatic reconciliation or mutations", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 2,
        variantId: "var-m-white",
        productSlug: "shirt",
        reconciliationStatus: "ambiguous",
        unitPriceAtAdd: 100000,
      },
      {
        id: "ambiguous-2",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    useCartStore.getState().acknowledgePrice("ambiguous-1", 100000);
    useCartStore.getState().acknowledgePrice("ambiguous-2", 100000);

    const before = useCartStore.getState();
    const beforeFingerprint = getCartFingerprint(before.items);
    const resolveSpy = vi.spyOn(
      useCartStore.getState(),
      "resolveAmbiguousLineExplicit",
    );

    expect(
      before.addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);
    expect(
      before.addItem("prod-1", "M", "White", 1, undefined, "shirt"),
    ).toBe(false);
    expect(before.updateQuantity("ambiguous-1", 3)).toBe(false);
    expect(before.updateQuantity("ambiguous-2", 3)).toBe(false);
    expect(before.updateVariant("ambiguous-1", "var-l-black")).toBe(false);

    const after = useCartStore.getState();
    expect(after.items).toEqual(before.items);
    expect(after.cartRevision).toBe(before.cartRevision);
    expect(getCartFingerprint(after.items)).toBe(beforeFingerprint);
    expect(after.acknowledgments).toEqual({
      "ambiguous-1": 100000,
      "ambiguous-2": 100000,
    });
    expect(resolveSpy).not.toHaveBeenCalled();
    resolveSpy.mockRestore();
  });

  it("resolves one ambiguous line explicitly from fresh backend detail", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "ambiguous",
      },
    ]);
    useCartStore.getState().acknowledgePrice("ambiguous-1", 150000);

    const mock = installFetchMock(() =>
      backendDetailResponse(
        makeProduct({
          id: "prod-shirt",
          slug: "essential-oversized-shirt",
          price: 150000,
          variants: [
            {
              id: "var-m-white",
              sku: "SKU-M-W",
              size: "M",
              color: "White",
              stock: 5,
            },
          ],
        }),
      ),
    );

    const resolved = await useCartStore
      .getState()
      .resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "essential-oversized-shirt",
        variantId: "var-m-white",
      });

    expect(resolved).toBe(true);
    expect(mock.calls[0]?.url).toContain(
      "/api/v1/products/essential-oversized-shirt",
    );
    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({
      id: "var-m-white",
      productId: "prod-shirt",
      productSlug: "essential-oversized-shirt",
      variantId: "var-m-white",
      size: "M",
      color: "White",
      quantity: 2,
      reconciliationStatus: "resolved",
    });
    expect(state.items[0].unitPriceAtAdd).toBeUndefined();
    expect(state.acknowledgments).toEqual({});
    mock.restore();
  });

  it("leaves the ambiguous entry unchanged on any resolution failure", async () => {
    const failures: Array<{
      label: string;
      response: () => ReturnType<typeof jsonResponse>;
      productSlug?: string;
      variantId?: string;
    }> = [
      {
        label: "wrong backend product slug",
        response: () =>
          backendDetailResponse(makeProduct({ slug: "other-product" })),
      },
      {
        label: "unknown variant UUID",
        response: () => backendDetailResponse(makeProduct()),
        variantId: "var-missing",
      },
      {
        label: "insufficient stock",
        response: () =>
          backendDetailResponse(
            makeProduct({
              variants: [
                {
                  id: "var-m-white",
                  sku: "SKU-M-W",
                  size: "M",
                  color: "White",
                  stock: 1,
                },
              ],
            }),
          ),
      },
      {
        label: "invalid backend price",
        response: () =>
          jsonResponse({
            success: true,
            data: {
              product: {
                ...makeProduct(),
                price: "100000.50",
              },
            },
          }),
      },
    ];

    for (const failure of failures) {
      await seedPersistedItems([
        {
          id: "ambiguous-1",
          productId: "prod-1",
          size: "M",
          color: "White",
          quantity: 2,
          reconciliationStatus: "ambiguous",
        },
      ]);
      useCartStore.getState().acknowledgePrice("ambiguous-1", 100000);
      const before = useCartStore.getState();
      const beforeFingerprint = getCartFingerprint(before.items);
      const mock = installFetchMock(failure.response);

      const resolved = await before.resolveAmbiguousLineExplicit(
        "ambiguous-1",
        {
          productSlug: "shirt",
          variantId: failure.variantId ?? "var-m-white",
        },
      );

      expect(resolved, failure.label).toBe(false);
      const after = useCartStore.getState();
      expect(after.items, failure.label).toEqual(before.items);
      expect(after.cartRevision, failure.label).toBe(before.cartRevision);
      expect(getCartFingerprint(after.items), failure.label).toBe(
        beforeFingerprint,
      );
      expect(after.acknowledgments, failure.label).toEqual({
        "ambiguous-1": 100000,
      });
      mock.restore();
    }

    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "ambiguous",
      },
    ]);
    const before = useCartStore.getState();
    const networkMock = installFetchMock(() => {
      throw new Error("offline");
    });
    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toEqual(before.items);
    networkMock.restore();
  });

  it("requires explicit merge confirmation on collision and merges atomically", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "var-m-white",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 1,
        variantId: "var-m-white",
        productSlug: "shirt",
        reconciliationStatus: "resolved",
        unitPriceAtAdd: 100000,
      },
      {
        id: "ambiguous-1",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "ambiguous",
      },
    ]);
    useCartStore.getState().acknowledgePrice("var-m-white", 100000);
    useCartStore.getState().acknowledgePrice("ambiguous-1", 100000);
    const before = useCartStore.getState();
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ price: 100000 })),
    );

    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toEqual(before.items);
    expect(useCartStore.getState().acknowledgments).toEqual({
      "var-m-white": 100000,
      "ambiguous-1": 100000,
    });

    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
        mergeExisting: true,
      }),
    ).toBe(true);
    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({
      id: "var-m-white",
      variantId: "var-m-white",
      quantity: 3,
      reconciliationStatus: "resolved",
    });
    expect(state.items[0].unitPriceAtAdd).toBeUndefined();
    expect(state.acknowledgments).toEqual({});
    mock.restore();
  });

  it("aborts explicit resolution if the cart changes while fetching", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
      {
        id: "other-line",
        productId: "p-02",
        size: "S",
        color: "Black",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
    ]);

    let resolveFetch: (response: ReturnType<typeof jsonResponse>) => void =
      () => undefined;
    const pending = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveFetch = resolve;
    });
    const mock = installFetchMock(() => pending);

    const resolution = useCartStore
      .getState()
      .resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      });
    await vi.waitFor(() => expect(mock.calls).toHaveLength(1));

    useCartStore.getState().removeItem("other-line");
    const afterMutation = useCartStore.getState();
    const afterFingerprint = getCartFingerprint(afterMutation.items);

    resolveFetch(backendDetailResponse(makeProduct()));
    expect(await resolution).toBe(false);

    const finalState = useCartStore.getState();
    expect(finalState.items).toEqual(afterMutation.items);
    expect(finalState.cartRevision).toBe(afterMutation.cartRevision);
    expect(getCartFingerprint(finalState.items)).toBe(afterFingerprint);
    mock.restore();
  });
});

describe("variant conflict cleanup and persisted quantity integrity", () => {
  it("clears acknowledgments for both lines when merging a variant conflict", () => {
    seedSnapshot();
    const store = useCartStore.getState();
    expect(
      store.addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);
    expect(
      store.addItem("prod-1", "L", "Black", 1, "var-l-black", "shirt"),
    ).toBe(true);
    store.acknowledgePrice("var-m-white", 100000);
    store.acknowledgePrice("var-l-black", 100000);

    expect(store.updateVariant("var-m-white", "var-l-black")).toBe(true);
    const state = useCartStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0]).toMatchObject({
      id: "var-l-black",
      variantId: "var-l-black",
      quantity: 2,
    });
    expect(state.acknowledgments).toEqual({});
  });

  it("does not repair an invalid persisted variant quantity when adding", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "var-m-white",
        productId: "prod-1",
        size: "M",
        color: "White",
        quantity: 0,
        variantId: "var-m-white",
        productSlug: "shirt",
        reconciliationStatus: "resolved",
        unitPriceAtAdd: 100000,
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(0);
  });

  it("normalizes backend string snapshot prices and rejects invalid ones", () => {
    setProductVariantSnapshot("shirt", {
      productId: "prod-1",
      name: "Shirt",
      price: "289000.00",
      variants: [
        { variantId: "var-m-white", size: "M", color: "White", stock: 5 },
      ],
    });
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);
    expect(useCartStore.getState().items[0].unitPriceAtAdd).toBe(289000);

    clearProductSnapshotCache();
    setProductVariantSnapshot("shirt", {
      productId: "prod-1",
      name: "Shirt",
      price: "289000.50",
      variants: [
        { variantId: "var-m-white", size: "M", color: "White", stock: 5 },
      ],
    });
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);
  });

  it("keeps legacy addItem free of static catalog stock and price authority", () => {
    expect(
      useCartStore
        .getState()
        .addItem("p-01", "M", "White", 999),
    ).toBe(true);
    const item = useCartStore.getState().items[0];
    expect(item.quantity).toBe(999);
    expect(item.reconciliationStatus).toBe("legacy");
    expect(item.unitPriceAtAdd).toBeUndefined();
  });
});

describe("checkout session identity and failure reasons", () => {
  it("preserves acknowledgments only for the same active session token", () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);

    useCartStore.getState().startCheckoutSession("session-a");
    const firstId = useCartStore.getState().checkoutSessionId;
    useCartStore.getState().acknowledgePrice("var-m-white", 100000);

    useCartStore.getState().startCheckoutSession("session-a");
    expect(useCartStore.getState().checkoutSessionId).toBe(firstId);
    expect(useCartStore.getState().acknowledgments).toEqual({
      "var-m-white": 100000,
    });

    useCartStore.getState().startCheckoutSession("session-b");
    expect(useCartStore.getState().checkoutSessionId).toBe(firstId + 1);
    expect(useCartStore.getState().checkoutSessionToken).toBe("session-b");
    expect(useCartStore.getState().acknowledgments).toEqual({});

    useCartStore.getState().acknowledgePrice("var-m-white", 100000);
    useCartStore.getState().endCheckoutSession("session-a");
    expect(useCartStore.getState().checkoutSessionActive).toBe(true);
    expect(useCartStore.getState().acknowledgments).toEqual({
      "var-m-white": 100000,
    });

    useCartStore.getState().endCheckoutSession("session-b");
    expect(useCartStore.getState().checkoutSessionActive).toBe(false);
    expect(useCartStore.getState().checkoutSessionToken).toBeNull();
    expect(useCartStore.getState().acknowledgments).toEqual({});

    useCartStore.getState().resetCheckoutSession();
    expect(useCartStore.getState().checkoutSessionActive).toBe(true);
    expect(useCartStore.getState().checkoutSessionId).toBe(firstId + 2);
    expect(useCartStore.getState().acknowledgments).toEqual({});
  });

  it("classifies network, malformed and backend verification failures", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);

    const networkMock = installFetchMock(() => {
      throw new Error("offline");
    });
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).blockedItems[0]
        .reason,
    ).toBe("network-error");
    networkMock.restore();

    const malformedMock = installFetchMock(() =>
      jsonResponse({ success: true, data: {} }),
    );
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).blockedItems[0]
        .reason,
    ).toBe("invalid-response");
    malformedMock.restore();

    const invalidPriceMock = installFetchMock(() =>
      jsonResponse({
        success: true,
        data: { product: { ...makeProduct(), price: "100000.50" } },
      }),
    );
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).blockedItems[0]
        .reason,
    ).toBe("invalid-price");
    invalidPriceMock.restore();

    const backendMock = installFetchMock(() =>
      errorResponse(
        {
          success: false,
          error: { code: "INTERNAL_ERROR", message: "Internal server error" },
        },
        500,
      ),
    );
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).blockedItems[0]
        .reason,
    ).toBe("backend-error");
    backendMock.restore();

    const wrongSlugMock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ slug: "different-product" })),
    );
    expect(
      (await useCartStore.getState().revalidateCheckoutStock()).blockedItems[0]
        .reason,
    ).toBe("invalid-response");
    wrongSlugMock.restore();
  });

  it("blocks ambiguous, legacy and invalid-quantity lines without fetching", async () => {
    useCartStore.setState({
      items: [
        {
          id: "ambiguous-1",
          productId: "prod-1",
          size: "M",
          color: "White",
          quantity: 1,
          reconciliationStatus: "ambiguous",
        },
        {
          id: "legacy-1",
          productId: "prod-1",
          size: "M",
          color: "White",
          quantity: 1,
          reconciliationStatus: "legacy",
        },
        {
          id: "invalid-qty",
          productId: "prod-1",
          size: "M",
          color: "White",
          quantity: 0,
          variantId: "var-m-white",
          productSlug: "shirt",
          reconciliationStatus: "resolved",
          unitPriceAtAdd: 100000,
        },
      ],
    });
    const mock = installFetchMock(() => backendDetailResponse(makeProduct()));

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.blockedItems.map((item) => item.reason)).toEqual([
      "ambiguous-entry",
      "legacy-entry",
      "invalid-quantity",
    ]);
    expect(result.verifiedLines).toHaveLength(0);
    expect(mock.calls).toHaveLength(0);
    mock.restore();
  });

  it("produces a stable fingerprint independent of item ordering", () => {
    const first = {
      id: "a",
      productId: "prod-1",
      size: "M",
      color: "White",
      quantity: 1,
      variantId: "a",
      productSlug: "shirt",
      reconciliationStatus: "resolved" as const,
      unitPriceAtAdd: 100000,
    };
    const second = {
      ...first,
      id: "b",
      variantId: "b",
      quantity: 2,
    };
    expect(getCartFingerprint([first, second])).toBe(
      getCartFingerprint([second, first]),
    );
    expect(getCartFingerprint([first, { ...second, quantity: 3 }])).not.toBe(
      getCartFingerprint([first, second]),
    );
  });
});

describe("checkout saved identity and variant validation", () => {
  function resolvedLine(
    overrides: Partial<CartLineExtended> = {},
  ): CartLineExtended {
    return {
      id: "var-m-white",
      productId: "prod-1",
      size: "M",
      color: "White",
      quantity: 1,
      variantId: "var-m-white",
      productSlug: "shirt",
      reconciliationStatus: "resolved",
      unitPriceAtAdd: 100000,
      ...overrides,
    };
  }

  it("B1 blocks a wrong saved productId", async () => {
    useCartStore.setState({
      items: [resolvedLine({ productId: "prod-WRONG" })],
    });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ id: "prod-1", slug: "shirt" })),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.verifiedLines).toHaveLength(0);
    expect(result.blockedItems[0]).toMatchObject({
      lineId: "var-m-white",
      reason: "invalid-response",
    });
    mock.restore();
  });

  it("B2 blocks a wrong saved productSlug", async () => {
    useCartStore.setState({
      items: [resolvedLine({ productSlug: "other" })],
    });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct({ slug: "shirt" })),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.blockedItems[0]).toMatchObject({
      reason: "invalid-response",
    });
    mock.restore();
  });

  it("B3 blocks a wrong saved size", async () => {
    useCartStore.setState({ items: [resolvedLine({ size: "L" })] });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.blockedItems[0]).toMatchObject({
      reason: "invalid-response",
      message: expect.stringMatching(/variant/i),
    });
    mock.restore();
  });

  it("B4 blocks a wrong saved color", async () => {
    useCartStore.setState({ items: [resolvedLine({ color: "Black" })] });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.blockedItems[0]).toMatchObject({
      reason: "invalid-response",
    });
    mock.restore();
  });

  it("B5 blocks a wrong variantId", async () => {
    useCartStore.setState({
      items: [resolvedLine({ variantId: "var-missing" })],
    });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.blockedItems[0]).toMatchObject({
      reason: "variant-unavailable",
    });
    mock.restore();
  });

  it("B6 blocks unknown or conflicting saved identities without accepting fetched data", async () => {
    useCartStore.setState({
      items: [resolvedLine({ productId: "", productSlug: "shirt" })],
    });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );
    const unknownResult = await useCartStore
      .getState()
      .revalidateCheckoutStock();
    expect(unknownResult.allValid).toBe(false);
    expect(unknownResult.blockedItems[0].reason).toBe("invalid-response");
    expect(mock.calls).toHaveLength(0);
    mock.restore();

    useCartStore.setState({
      items: [
        resolvedLine({
          productId: "p-01",
          productSlug: "wrong-slug",
          variantId: "var-shirt-m",
        }),
      ],
    });
    const conflictMock = installFetchMock(() =>
      backendDetailResponse(
        makeProduct({ slug: "essential-oversized-shirt" }),
      ),
    );
    const conflictResult = await useCartStore
      .getState()
      .revalidateCheckoutStock();
    expect(conflictResult.allValid).toBe(false);
    expect(conflictResult.blockedItems[0].reason).toBe("invalid-response");
    expect(conflictMock.calls).toHaveLength(0);
    conflictMock.restore();
  });

  it("B7 blocks a conflicting static productId and supplied slug", async () => {
    useCartStore.setState({
      items: [
        resolvedLine({
          productId: "p-01",
          productSlug: "shirt",
          variantId: "var-m-white",
        }),
      ],
    });
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(false);
    expect(result.blockedItems[0].reason).toBe("invalid-response");
    expect(mock.calls).toHaveLength(0);
    mock.restore();
  });

  it("B8 accepts a valid product and matching variant", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);
    const mock = installFetchMock(() =>
      backendDetailResponse(makeProduct()),
    );

    const result = await useCartStore.getState().revalidateCheckoutStock();
    expect(result.allValid).toBe(true);
    expect(result.verifiedLines).toHaveLength(1);
    expect(result.verifiedLines[0].lineId).toBe("var-m-white");
    mock.restore();
  });
});

describe("legacy identity validation and orphan recovery", () => {
  it("C1 rejects adding an unknown product ID", () => {
    expect(
      useCartStore.getState().addItem("missing-product", "M", "White", 1),
    ).toBe(false);
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("C2 rejects increasing quantity on an orphaned legacy line", async () => {
    await seedPersistedItems([
      {
        id: "missing-product::M::White",
        productId: "missing-product",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "legacy",
      },
    ]);

    expect(
      useCartStore
        .getState()
        .updateQuantity("missing-product::M::White", 3),
    ).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(2);
  });

  it("C3 allows decrement and same-quantity no-op on an orphaned legacy line", async () => {
    await seedPersistedItems([
      {
        id: "missing-product::M::White",
        productId: "missing-product",
        size: "M",
        color: "White",
        quantity: 3,
        reconciliationStatus: "legacy",
      },
    ]);
    const state = useCartStore.getState();

    expect(
      useCartStore
        .getState()
        .updateQuantity("missing-product::M::White", 3),
    ).toBe(true);
    expect(useCartStore.getState().items[0].quantity).toBe(3);

    expect(
      useCartStore
        .getState()
        .updateQuantity("missing-product::M::White", 1),
    ).toBe(true);
    expect(useCartStore.getState().items[0].quantity).toBe(1);
    expect(state.items).toHaveLength(1);
  });

  it("C4 removes an orphaned legacy line", async () => {
    await seedPersistedItems([
      {
        id: "missing-product::M::White",
        productId: "missing-product",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "legacy",
      },
    ]);

    useCartStore.getState().removeItem("missing-product::M::White");
    expect(useCartStore.getState().items).toHaveLength(0);
  });

  it("C5 blocks a conflicting legacy static ID and slug on increase", async () => {
    await seedPersistedItems([
      {
        id: "p-01::M::White",
        productId: "p-01",
        productSlug: "wrong-slug",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
    ]);

    expect(
      useCartStore.getState().updateQuantity("p-01::M::White", 2),
    ).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(1);
  });

  it("C6 keeps valid legacy add and increase behavior", async () => {
    expect(
      useCartStore.getState().addItem("p-01", "M", "White", 1),
    ).toBe(true);
    const id = useCartStore.getState().items[0].id;
    expect(
      useCartStore.getState().updateQuantity(id, 2),
    ).toBe(true);
    expect(useCartStore.getState().items[0].quantity).toBe(2);

    expect(useCartStore.getState().updateQuantity(id, 0)).toBe(false);
    expect(useCartStore.getState().items[0].quantity).toBe(2);
  });
});
