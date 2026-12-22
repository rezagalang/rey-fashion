import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchCategories,
  fetchProductBySlug,
  fetchProducts,
} from "./product-api";
import { ApiError } from "./types";
import {
  backendDetailResponse,
  backendListResponse,
  rawListItem,
  rawProduct,
} from "../test/product-fixtures";
import {
  errorResponse,
  installFetchMock,
  jsonResponse,
} from "../test/fetch-mock";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("product API boundary normalization", () => {
  it("normalizes backend Decimal string prices in product lists", async () => {
    const mock = installFetchMock((url) => {
      expect(url).toMatch(/^\/api\/v1\/products\?/);
      expect(url).toContain("search=shirt");
      expect(url).toContain("category=clothing");
      expect(url).toContain("gender=MEN");
      expect(url).toContain("sort=price%3Aasc");
      expect(url).toContain("in_stock=true");
      return jsonResponse(
        backendListResponse([
          rawListItem({ price: "289000.00" }),
          rawListItem({ id: "prod-2", slug: "jacket", price: "150000.0" }),
        ]),
      );
    });

    const result = await fetchProducts({
      page: 1,
      limit: 20,
      search: "  shirt  ",
      category: " clothing ",
      gender: " MEN ",
      sort: "price:asc",
      in_stock: "true",
    });

    expect(result.success).toBe(true);
    expect(result.data.products.map((product) => product.price)).toEqual([
      289000, 150000,
    ]);
    expect(result.data.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 2,
      totalPages: 1,
    });
    expect(mock.calls).toHaveLength(1);
  });

  it("normalizes backend Decimal string prices and variants in product detail", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendDetailResponse({
          price: "289000.00",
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

    const result = await fetchProductBySlug("essential-oversized-shirt");
    expect(result.success).toBe(true);
    expect(result.data.product.price).toBe(289000);
    expect(result.data.product.variants).toEqual([
      {
        id: "var-m-white",
        sku: "SKU-M-W",
        size: "M",
        color: "White",
        stock: 5,
      },
    ]);
  });

  it.each([
    "289000.50",
    "0289000.00",
    "-1",
    "1e5",
    "289000.",
    " 289000",
    "9007199254740992.00",
  ])("rejects invalid backend price %s without rounding", async (price) => {
    installFetchMock(() =>
      jsonResponse(backendDetailResponse({ price })),
    );

    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_PRICE",
    });
  });

  it("rejects malformed product envelopes and fields", async () => {
    const malformedResponses: unknown[] = [
      null,
      {},
      { success: true, data: {} },
      { success: true, data: { product: rawProduct({ images: "nope" }) } },
      { success: true, data: { product: rawProduct({ variants: "nope" }) } },
      {
        success: true,
        data: {
          product: rawProduct({
            variants: [
              { id: "v1", sku: "S", size: "M", color: "White", stock: -1 },
            ],
          }),
        },
      },
      {
        success: true,
        data: {
          product: rawProduct({
            variants: [
              { id: "v1", sku: "S", size: "M", color: "White", stock: 1.5 },
            ],
          }),
        },
      },
      { success: true, data: { product: rawProduct({ category: null }) } },
      {
        success: true,
        data: { product: rawProduct({ description: undefined }) },
      },
      {
        success: true,
        data: { product: rawProduct({ description: 42 }) },
      },
      {
        success: true,
        data: {
          product: rawProduct({
            images: [
              {
                id: "img-1",
                url: "https://example.com/shirt.jpg",
                alt: 42,
                position: 0,
              },
            ],
          }),
        },
      },
    ];

    for (const body of malformedResponses) {
      const mock = installFetchMock(() => jsonResponse(body));
      await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
        status: 502,
        code: "INVALID_PRODUCT_RESPONSE",
      });
      mock.restore();
    }
  });

  it("rejects malformed list pagination", async () => {
    for (const pagination of [{ total: -1 }, { page: 0 }, { limit: 0 }]) {
      const mock = installFetchMock(() =>
        jsonResponse(backendListResponse([rawListItem()], pagination)),
      );

      await expect(fetchProducts({})).rejects.toMatchObject({
        status: 502,
        code: "INVALID_PRODUCT_RESPONSE",
      });
      mock.restore();
    }
  });

  it("rejects numeric raw backend prices", async () => {
    const mock = installFetchMock(() =>
      jsonResponse(backendDetailResponse({ price: 150000 })),
    );

    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_PRICE",
    });
    mock.restore();
  });

  it("preserves backend PRODUCT_NOT_FOUND errors", async () => {
    installFetchMock(() =>
      errorResponse(
        {
          success: false,
          error: { code: "PRODUCT_NOT_FOUND", message: "Product not available" },
        },
        404,
      ),
    );

    const error = await fetchProductBySlug("missing").catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 404,
      code: "PRODUCT_NOT_FOUND",
      message: "Product not available",
    });
  });

  it("maps network failures to ApiError NETWORK_ERROR", async () => {
    installFetchMock(() => {
      throw new Error("offline");
    });

    await expect(fetchProducts({})).rejects.toMatchObject({
      status: 0,
      code: "NETWORK_ERROR",
    });
  });

  it("validates category responses", async () => {
    installFetchMock(() =>
      jsonResponse({
        success: true,
        data: {
          categories: [
            { id: "cat-1", name: "Clothing", slug: "clothing" },
          ],
        },
      }),
    );

    const result = await fetchCategories();
    expect(result.data.categories).toEqual([
      { id: "cat-1", name: "Clothing", slug: "clothing" },
    ]);

    installFetchMock(() => jsonResponse({ success: true, data: {} }));
    await expect(fetchCategories()).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });
});

describe("schema-backed product and variant uniqueness", () => {
  const variant = (overrides: Record<string, unknown> = {}) => ({
    id: "var-1",
    sku: "SKU-1",
    size: "M",
    color: "White",
    stock: 1,
    ...overrides,
  });

  it("D1 rejects duplicate variant ids in product detail", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendDetailResponse({
          variants: [
            variant(),
            variant({ sku: "SKU-2", size: "L", color: "Black" }),
          ],
        }),
      ),
    );

    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });

  it("D2 rejects duplicate variant SKUs in product detail", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendDetailResponse({
          variants: [
            variant(),
            variant({ id: "var-2", size: "L", color: "Black" }),
          ],
        }),
      ),
    );

    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });

  it("D3 rejects duplicate size/color combinations in one product", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendDetailResponse({
          variants: [
            variant(),
            variant({ id: "var-2", sku: "SKU-2" }),
          ],
        }),
      ),
    );

    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });

  it("D4 allows the same size/color across different products but rejects duplicate variant id/sku across the list response", async () => {
    const productA = rawProduct({
      id: "prod-1",
      slug: "shirt",
      variants: [variant()],
    });
    const productB = rawProduct({
      id: "prod-2",
      slug: "jacket",
      variants: [variant({ id: "var-2", sku: "SKU-2" })],
    });
    installFetchMock(() =>
      jsonResponse(backendListResponse([productA, productB])),
    );

    const accepted = await fetchProducts({});
    expect(accepted.success).toBe(true);
    expect(accepted.data.products).toHaveLength(2);

    installFetchMock(() =>
      jsonResponse(
        backendListResponse([
          productA,
          rawProduct({
            id: "prod-2",
            slug: "jacket",
            variants: [variant({ sku: "SKU-2" })],
          }),
        ]),
      ),
    );
    await expect(fetchProducts({})).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });

    installFetchMock(() =>
      jsonResponse(
        backendListResponse([
          productA,
          rawProduct({
            id: "prod-2",
            slug: "jacket",
            variants: [variant({ id: "var-2" })],
          }),
        ]),
      ),
    );
    await expect(fetchProducts({})).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });

  it("D5 rejects duplicate product ids and slugs in a product list", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendListResponse([
          rawListItem({ id: "prod-1", slug: "shirt" }),
          rawListItem({ id: "prod-1", slug: "jacket" }),
        ]),
      ),
    );
    await expect(fetchProducts({})).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });

    installFetchMock(() =>
      jsonResponse(
        backendListResponse([
          rawListItem({ id: "prod-1", slug: "shirt" }),
          rawListItem({ id: "prod-2", slug: "shirt" }),
        ]),
      ),
    );
    await expect(fetchProducts({})).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });

  it("D6 rejects missing or null SKU because the schema requires a non-null unique SKU", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendDetailResponse({
          variants: [variant({ sku: null })],
        }),
      ),
    );
    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });

    installFetchMock(() =>
      jsonResponse(
        backendDetailResponse({
          variants: [variant({ sku: undefined })],
        }),
      ),
    );
    await expect(fetchProductBySlug("shirt")).rejects.toMatchObject({
      status: 502,
      code: "INVALID_PRODUCT_RESPONSE",
    });
  });

  it("D7 accepts a valid unique list and detail response", async () => {
    installFetchMock(() =>
      jsonResponse(
        backendListResponse([
          rawListItem({ id: "prod-1", slug: "shirt" }),
          rawListItem({ id: "prod-2", slug: "jacket" }),
        ]),
      ),
    );
    await expect(fetchProducts({})).resolves.toMatchObject({ success: true });

    installFetchMock(() => jsonResponse(backendDetailResponse()));
    const detail = await fetchProductBySlug("shirt");
    expect(detail.data.product.variants).toHaveLength(2);
  });
});
