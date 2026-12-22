import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { explicitResolutionRuntime } from "./cart-resolution";
import {
  CART_LOCALSTORAGE_KEY,
  clearProductSnapshotCache,
  getCartFingerprint,
  setProductVariantSnapshot,
  useCartStore,
} from "./cart-store";
import type { ProductDetailDto } from "../types/product-api";
import { installFetchMock, jsonResponse } from "../test/fetch-mock";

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

function backendDetailResponse(product = makeProduct()) {
  return jsonResponse({
    success: true,
    data: { product: { ...product, price: `${product.price}.00` } },
  });
}

function seedSnapshot(product = makeProduct()) {
  setProductVariantSnapshot(product.slug, {
    productId: product.id,
    price: product.price,
    variants: product.variants.map((variant) => ({
      variantId: variant.id,
      size: variant.size,
      color: variant.color,
      stock: variant.stock,
    })),
  });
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("semantic variant collisions", () => {
  it.each([
    ["ambiguous without variantId", "ambiguous", undefined],
    ["ambiguous with stale variantId", "ambiguous", "var-l-black"],
    ["unresolved with stale variantId", "unresolved", "var-l-black"],
  ])(
    "blocks updateVariant for a %s entry matching product and size/color",
    async (_label, reconciliationStatus, variantId) => {
      seedSnapshot();
      await seedPersistedItems([
        {
          id: "var-l-black",
          productId: "prod-1",
          productSlug: "shirt",
          variantId: "var-l-black",
          size: "L",
          color: "Black",
          quantity: 1,
          reconciliationStatus: "resolved",
        },
        {
          id: "saved-m-white",
          productId: "prod-1",
          productSlug: "shirt",
          ...(variantId ? { variantId } : {}),
          size: "M",
          color: "White",
          quantity: 1,
          reconciliationStatus,
        },
      ]);
      const before = useCartStore.getState();
      const fingerprint = getCartFingerprint(before.items);

      expect(
        useCartStore.getState().updateVariant("var-l-black", "var-m-white"),
      ).toBe(false);

      const after = useCartStore.getState();
      expect(after.items).toEqual(before.items);
      expect(after.cartRevision).toBe(before.cartRevision);
      expect(getCartFingerprint(after.items)).toBe(fingerprint);
    },
  );

  it("blocks resolution when another non-resolved entry has a semantic match", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
      {
        id: "other-ambiguous",
        productId: "prod-1",
        productSlug: "shirt",
        variantId: "var-l-black",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "ambiguous",
      },
    ]);
    const before = useCartStore.getState();
    installFetchMock(() => backendDetailResponse());

    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toEqual(before.items);
    expect(useCartStore.getState().items[1]).toMatchObject({
      id: "other-ambiguous",
      variantId: "var-l-black",
      reconciliationStatus: "ambiguous",
    });
  });

  it("blocks resolution on a legacy semantic collision without variantId", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
      {
        id: "legacy-match",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
    ]);
    const before = useCartStore.getState();
    installFetchMock(() => backendDetailResponse());

    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toEqual(before.items);
  });

  it("rejects an explicit merge whose combined quantity exceeds fresh stock", async () => {
    await seedPersistedItems([
      {
        id: "var-m-white",
        productId: "prod-1",
        productSlug: "shirt",
        variantId: "var-m-white",
        size: "M",
        color: "White",
        quantity: 4,
        reconciliationStatus: "resolved",
      },
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "ambiguous",
      },
    ]);
    const before = useCartStore.getState();
    installFetchMock(() => backendDetailResponse());

    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
        mergeExisting: true,
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toEqual(before.items);
  });

  it("fails closed when another non-resolved entry has insufficient identity", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
      {
        id: "unknown-entry",
        productId: "",
        size: "S",
        color: "Black",
        quantity: 1,
        reconciliationStatus: "unresolved",
      },
    ]);
    installFetchMock(() => backendDetailResponse());

    expect(
      await useCartStore.getState().resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toHaveLength(2);
  });
});

describe("explicit resolution product identity", () => {
  it("rejects a valid unrelated backend product and leaves the cart unchanged", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 2,
        reconciliationStatus: "ambiguous",
      },
    ]);
    useCartStore.getState().acknowledgePrice("ambiguous-1", 100000);
    const before = useCartStore.getState();
    installFetchMock(() =>
      backendDetailResponse(
        makeProduct({
          id: "prod-2",
          slug: "other-product",
          name: "Other",
        }),
      ),
    );

    expect(
      await before.resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "other-product",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    const after = useCartStore.getState();
    expect(after.items).toEqual(before.items);
    expect(after.cartRevision).toBe(before.cartRevision);
    expect(after.acknowledgments).toEqual({ "ambiguous-1": 100000 });
  });

  it("rejects conflicting static-catalog and saved slug identity", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "p-01",
        productSlug: "other-product",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    installFetchMock(() => backendDetailResponse(makeProduct()));

    expect(
      await useCartStore.getState().resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(false);
    expect(useCartStore.getState().items).toHaveLength(1);
  });

  it("maps a static catalog ID through its slug without comparing it to a backend UUID", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    installFetchMock(() =>
      backendDetailResponse(
        makeProduct({
          id: "prod-shirt",
          slug: "essential-oversized-shirt",
        }),
      ),
    );

    expect(
      await useCartStore.getState().resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "essential-oversized-shirt",
        variantId: "var-m-white",
      }),
    ).toBe(true);
  });
});

describe("automatic path isolation", () => {
  it("never invokes explicit resolution from automatic paths", async () => {
    seedSnapshot();
    const spy = vi.spyOn(explicitResolutionRuntime, "run");
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    installFetchMock(() => backendDetailResponse());

    const state = useCartStore.getState();
    state.addItem("prod-1", "M", "White", 1, "var-m-white", "shirt");
    state.addItem("prod-1", "M", "White", 1);
    state.updateQuantity("ambiguous-1", 2);
    state.updateVariant("ambiguous-1", "var-l-black");
    await state.revalidateCheckoutStock();

    expect(spy).not.toHaveBeenCalled();
  });
});

describe("explicit resolution cancellation", () => {
  it("aborts a pending request through the caller signal without mutating the cart", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    let resolveFetch: (value: ReturnType<typeof jsonResponse>) => void = () =>
      undefined;
    const pending = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveFetch = resolve;
    });
    installFetchMock(() => pending);
    const controller = new AbortController();
    const before = useCartStore.getState();

    const result = before.resolveAmbiguousLineExplicit(
      "ambiguous-1",
      { productSlug: "shirt", variantId: "var-m-white" },
      { signal: controller.signal },
    );
    controller.abort();
    resolveFetch(backendDetailResponse());

    expect(await result).toBe(false);
    expect(useCartStore.getState().items).toEqual(before.items);
    expect(useCartStore.getState().cartRevision).toBe(before.cartRevision);
  });

  it("prevents an older superseded attempt from committing after a newer one starts", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    let resolveFirst: (value: ReturnType<typeof jsonResponse>) => void = () =>
      undefined;
    let resolveSecond: (value: ReturnType<typeof jsonResponse>) => void = () =>
      undefined;
    let calls = 0;
    const first = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveFirst = resolve;
    });
    const second = new Promise<ReturnType<typeof jsonResponse>>((resolve) => {
      resolveSecond = resolve;
    });
    installFetchMock(() => {
      calls += 1;
      return calls === 1 ? first : second;
    });
    const before = useCartStore.getState();

    const firstAttempt = before.resolveAmbiguousLineExplicit("ambiguous-1", {
      productSlug: "shirt",
      variantId: "var-m-white",
    });
    await vi.waitFor(() => expect(calls).toBe(1));
    const secondAttempt = useCartStore.getState().resolveAmbiguousLineExplicit(
      "ambiguous-1",
      { productSlug: "shirt", variantId: "var-m-white" },
    );
    await vi.waitFor(() => expect(calls).toBe(2));

    resolveSecond(backendDetailResponse());
    expect(await secondAttempt).toBe(true);
    resolveFirst(backendDetailResponse());
    expect(await firstAttempt).toBe(false);
    expect(useCartStore.getState().items).toHaveLength(1);
    expect(useCartStore.getState().items[0].id).toBe("var-m-white");
  });

  it("does not undo a successful commit during cleanup", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    installFetchMock(() => backendDetailResponse());

    expect(
      await useCartStore.getState().resolveAmbiguousLineExplicit("ambiguous-1", {
        productSlug: "shirt",
        variantId: "var-m-white",
      }),
    ).toBe(true);
    await Promise.resolve();
    expect(useCartStore.getState().items[0]).toMatchObject({
      id: "var-m-white",
      reconciliationStatus: "resolved",
    });
  });

  it("blocks commit when cancellation occurs immediately before the guard", async () => {
    await seedPersistedItems([
      {
        id: "ambiguous-1",
        productId: "prod-1",
        productSlug: "shirt",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "ambiguous",
      },
    ]);
    const controller = new AbortController();
    installFetchMock(() => {
      controller.abort();
      return backendDetailResponse();
    });

    expect(
      await useCartStore.getState().resolveAmbiguousLineExplicit(
        "ambiguous-1",
        { productSlug: "shirt", variantId: "var-m-white" },
        { signal: controller.signal },
      ),
    ).toBe(false);
    expect(useCartStore.getState().items[0].reconciliationStatus).toBe(
      "ambiguous",
    );
  });
});

describe("addItem shared collision semantics", () => {
  it("A1 blocks an unresolved stale-variantId semantic collision", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "legacy-unresolved",
        productId: "prod-1",
        productSlug: "shirt",
        variantId: "var-l-black",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "unresolved",
      },
    ]);
    const before = useCartStore.getState().items;

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);

    const after = useCartStore.getState().items;
    expect(after).toEqual(before);
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe("legacy-unresolved");
  });

  it("A2 blocks a different resolved line whose id equals the target variant id", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "var-m-white",
        productId: "prod-other",
        productSlug: "other",
        variantId: "var-other",
        size: "S",
        color: "Blue",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
    ]);
    const before = useCartStore.getState().items;

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);

    const after = useCartStore.getState().items;
    expect(after).toEqual(before);
    expect(after.filter((item) => item.id === "var-m-white")).toHaveLength(1);
  });

  it("A3 blocks merging a resolved line with a conflicting product identity", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "var-m-white",
        productId: "prod-WRONG",
        productSlug: "wrong",
        variantId: "var-m-white",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);

    const [item] = useCartStore.getState().items;
    expect(item.productId).toBe("prod-WRONG");
    expect(item.productSlug).toBe("wrong");
    expect(item.quantity).toBe(1);
  });

  it("A4 merges an exact resolved line with matching id and variantId", async () => {
    seedSnapshot();
    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(true);
    useCartStore.getState().acknowledgePrice("var-m-white", 100000);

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
      productId: "prod-1",
      productSlug: "shirt",
      quantity: 3,
      reconciliationStatus: "resolved",
    });
    expect(useCartStore.getState().acknowledgments["var-m-white"]).toBeUndefined();
  });

  it("A5 merges an exact resolved line with a single legacy semantic match", async () => {
    const product = makeProduct({
      id: "prod-shirt",
      slug: "essential-oversized-shirt",
      variants: [
        { id: "var-shirt-m", sku: "S-M", size: "M", color: "White", stock: 10 },
      ],
    });
    seedSnapshot(product);
    await seedPersistedItems([
      {
        id: "var-shirt-m",
        productId: "prod-shirt",
        productSlug: "essential-oversized-shirt",
        variantId: "var-shirt-m",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
      {
        id: "p-01::M::White",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem(
          "prod-shirt",
          "M",
          "White",
          2,
          "var-shirt-m",
          "essential-oversized-shirt",
        ),
    ).toBe(true);

    const items = useCartStore.getState().items;
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: "var-shirt-m",
      quantity: 4,
      reconciliationStatus: "resolved",
    });
  });

  it("A6 blocks combined stock overflow without mutating state", async () => {
    const product = makeProduct({
      id: "prod-shirt",
      slug: "essential-oversized-shirt",
      variants: [
        { id: "var-shirt-m", sku: "S-M", size: "M", color: "White", stock: 3 },
      ],
    });
    seedSnapshot(product);
    await seedPersistedItems([
      {
        id: "var-shirt-m",
        productId: "prod-shirt",
        productSlug: "essential-oversized-shirt",
        variantId: "var-shirt-m",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
      {
        id: "p-01::M::White",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
    ]);
    useCartStore.getState().acknowledgePrice("var-shirt-m", 100000);
    useCartStore.getState().acknowledgePrice("p-01::M::White", 100000);
    const before = useCartStore.getState();

    expect(
      useCartStore
        .getState()
        .addItem(
          "prod-shirt",
          "M",
          "White",
          2,
          "var-shirt-m",
          "essential-oversized-shirt",
        ),
    ).toBe(false);

    const after = useCartStore.getState();
    expect(after.items).toEqual(before.items);
    expect(after.acknowledgments).toEqual(before.acknowledgments);
    expect(after.cartRevision).toBe(before.cartRevision);
  });

  it("A7 fails closed on duplicate resolved candidates and multiple legacy matches", async () => {
    seedSnapshot();
    await seedPersistedItems([
      {
        id: "var-m-white",
        productId: "prod-1",
        productSlug: "shirt",
        variantId: "var-m-white",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
      {
        id: "dup-line",
        productId: "prod-1",
        productSlug: "shirt",
        variantId: "var-m-white",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
    ]);
    const duplicateBefore = useCartStore.getState().items;

    expect(
      useCartStore
        .getState()
        .addItem("prod-1", "M", "White", 1, "var-m-white", "shirt"),
    ).toBe(false);
    expect(useCartStore.getState().items).toEqual(duplicateBefore);

    const product = makeProduct({
      id: "prod-shirt",
      slug: "essential-oversized-shirt",
      variants: [
        { id: "var-shirt-m", sku: "S-M", size: "M", color: "White", stock: 5 },
      ],
    });
    seedSnapshot(product);
    await seedPersistedItems([
      {
        id: "p-01::M::White",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
      {
        id: "p-01::M::White-2",
        productId: "p-01",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "legacy",
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem(
          "prod-shirt",
          "M",
          "White",
          1,
          "var-shirt-m",
          "essential-oversized-shirt",
        ),
    ).toBe(false);
    const legacyItems = useCartStore.getState().items;
    expect(legacyItems).toHaveLength(2);
    expect(
      legacyItems.every((item) => item.reconciliationStatus === "ambiguous"),
    ).toBe(true);
  });

  it("A8 maps a static catalog ID through its slug without comparing it to a backend UUID", async () => {
    const product = makeProduct({
      id: "prod-shirt",
      slug: "essential-oversized-shirt",
      variants: [
        { id: "var-shirt-m", sku: "S-M", size: "M", color: "White", stock: 5 },
      ],
    });
    seedSnapshot(product);
    await seedPersistedItems([
      {
        id: "var-shirt-m",
        productId: "p-01",
        productSlug: "essential-oversized-shirt",
        variantId: "var-shirt-m",
        size: "M",
        color: "White",
        quantity: 1,
        reconciliationStatus: "resolved",
      },
    ]);

    expect(
      useCartStore
        .getState()
        .addItem(
          "prod-shirt",
          "M",
          "White",
          1,
          "var-shirt-m",
          "essential-oversized-shirt",
        ),
    ).toBe(true);
    expect(useCartStore.getState().items[0]).toMatchObject({
      id: "var-shirt-m",
      productId: "p-01",
      quantity: 2,
    });
  });
});
