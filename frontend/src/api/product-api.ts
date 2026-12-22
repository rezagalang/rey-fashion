import { apiFetch } from "./client";
import { ApiError } from "./types";
import type {
  CategoryDto,
  ProductDetailDto,
  ProductListDto,
  ProductListItemDto,
  ProductVariantDto,
  RawProduct,
} from "../types/product-api";
import {
  isValidStock,
  normalizeBackendIdrPrice,
} from "../utils/price";

export type {
  CategoryDto,
  ProductDetailDto,
  ProductListDto,
  ProductListItemDto,
  ProductVariantDto,
};

// Compatibility aliases for older imports using the DTO suffix.
export type CategoryDTO = CategoryDto;
export type ProductListItemDTO = ProductListItemDto;
export type ProductVariantDTO = ProductVariantDto;

export interface ApiProductError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ProductApiError extends ApiError {
  code: string;
}

const invalidResponse = (message: string): ApiError =>
  new ApiError(502, "INVALID_PRODUCT_RESPONSE", message);

const invalidPrice = (): ApiError =>
  new ApiError(502, "INVALID_PRODUCT_PRICE", "Product has an invalid price");

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireString(
  value: unknown,
  field: string,
): string {
  if (typeof value !== "string" || value.length === 0) {
    throw invalidResponse(`Invalid product response: ${field} is missing`);
  }
  return value;
}

function requirePresentString(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw invalidResponse(`Invalid product response: ${field} is invalid`);
  }
  return value;
}

function normalizeCategory(value: unknown): CategoryDto {
  if (!isRecord(value)) {
    throw invalidResponse("Invalid product response: category is missing");
  }
  return {
    id: requireString(value.id, "category.id"),
    name: requireString(value.name, "category.name"),
    slug: requireString(value.slug, "category.slug"),
  };
}

function normalizeImages(value: unknown): ProductListItemDto["images"] {
  if (!Array.isArray(value)) {
    throw invalidResponse("Invalid product response: images must be an array");
  }
  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw invalidResponse(`Invalid product response: image ${index} is malformed`);
    }
    const position = item.position;
    if (
      typeof position !== "number" ||
      !Number.isSafeInteger(position) ||
      position < 0
    ) {
      throw invalidResponse(`Invalid product response: image ${index} position is invalid`);
    }
    if (item.alt !== undefined && typeof item.alt !== "string") {
      throw invalidResponse(`Invalid product response: image ${index} alt is invalid`);
    }
    return {
      id: requireString(item.id, "image.id"),
      url: requireString(item.url, "image.url"),
      ...(item.alt !== undefined ? { alt: item.alt } : {}),
      position,
    };
  });
}

function normalizeGender(value: unknown): ProductListItemDto["gender"] {
  if (value === "MEN" || value === "WOMEN" || value === "UNISEX") {
    return value;
  }
  throw invalidResponse("Invalid product response: gender is invalid");
}

function normalizeProduct(raw: unknown): ProductListItemDto {
  if (!isRecord(raw)) {
    throw invalidResponse("Invalid product response: product is malformed");
  }
  const product = raw as RawProduct;

  const normalizedPrice = normalizeBackendIdrPrice(product.price);
  if (normalizedPrice === null) {
    throw invalidPrice();
  }

  if (typeof product.featured !== "boolean" || typeof product.isNew !== "boolean") {
    throw invalidResponse("Invalid product response: flags are malformed");
  }

  return {
    id: requireString(product.id, "product.id"),
    slug: requireString(product.slug, "product.slug"),
    name: requireString(product.name, "product.name"),
    description: requirePresentString(product.description, "product.description"),
    price: normalizedPrice,
    category: normalizeCategory(product.category),
    gender: normalizeGender(product.gender),
    images: normalizeImages(product.images),
    featured: product.featured,
    isNew: product.isNew,
  };
}

function normalizeVariant(raw: unknown, index: number): ProductVariantDto {
  if (!isRecord(raw)) {
    throw invalidResponse(`Invalid product response: variant ${index} is malformed`);
  }
  const stock = raw.stock;
  if (!isValidStock(stock)) {
    throw invalidResponse(`Invalid product response: variant ${index} stock is invalid`);
  }
  return {
    id: requireString(raw.id, "variant.id"),
    sku: requireString(raw.sku, "variant.sku"),
    size: requireString(raw.size, "variant.size"),
    color: requireString(raw.color, "variant.color"),
    stock,
  };
}

// Backend schema constraints:
// - Product.id is a primary key (unique per response).
// - Product.slug is @unique (unique per response).
// - ProductVariant.id is a primary key (globally unique).
// - ProductVariant.sku is NOT NULL @unique (globally unique; nullable SKUs are
//   not permitted by the current schema).
// - (productId, size, color) is unique per product; the same size/color may
//   appear on different products.
function assertUniqueVariants(
  variants: ProductVariantDto[],
  seenIds: Set<string>,
  seenSkus: Set<string>,
  scope: string,
): void {
  const seenCombos = new Set<string>();
  for (const variant of variants) {
    if (seenIds.has(variant.id)) {
      throw invalidResponse(`Invalid ${scope} response: duplicate variant id`);
    }
    if (seenSkus.has(variant.sku)) {
      throw invalidResponse(`Invalid ${scope} response: duplicate variant sku`);
    }
    const combo = JSON.stringify([variant.size, variant.color]);
    if (seenCombos.has(combo)) {
      throw invalidResponse(
        `Invalid ${scope} response: duplicate variant size/color`,
      );
    }
    seenIds.add(variant.id);
    seenSkus.add(variant.sku);
    seenCombos.add(combo);
  }
}

function assertUniqueProductList(products: ProductListItemDto[]): void {
  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const product of products) {
    if (ids.has(product.id)) {
      throw invalidResponse("Invalid product list response: duplicate product id");
    }
    if (slugs.has(product.slug)) {
      throw invalidResponse("Invalid product list response: duplicate product slug");
    }
    ids.add(product.id);
    slugs.add(product.slug);
  }
}

function normalizePagination(
  raw: unknown,
): ProductListDto["data"]["pagination"] {
  if (!isRecord(raw)) {
    throw invalidResponse("Invalid product response: pagination is malformed");
  }
  const fields = ["page", "limit", "total", "totalPages"] as const;
  for (const field of fields) {
    const value = raw[field];
    const minimum = field === "page" || field === "limit" ? 1 : 0;
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < minimum
    ) {
      throw invalidResponse(`Invalid product response: pagination.${field} is invalid`);
    }
  }
  return {
    page: raw.page as number,
    limit: raw.limit as number,
    total: raw.total as number,
    totalPages: raw.totalPages as number,
  };
}

export async function fetchCategories(): Promise<{
  success: true;
  data: { categories: CategoryDto[] };
}> {
  const body = await apiFetch<unknown>("/categories");
  if (
    !isRecord(body) ||
    body.success !== true ||
    !isRecord(body.data) ||
    !Array.isArray(body.data.categories)
  ) {
    throw invalidResponse("Invalid categories response");
  }
  const categories = body.data.categories.map((item) => {
    if (!isRecord(item)) {
      throw invalidResponse("Invalid categories response: category is malformed");
    }
    return {
      id: requireString(item.id, "category.id"),
      name: requireString(item.name, "category.name"),
      slug: requireString(item.slug, "category.slug"),
    };
  });
  return { success: true, data: { categories } };
}

export async function fetchProducts(params: {
  page?: number;
  limit?: number;
  search?: string;
  category?: string;
  gender?: string;
  sort?: string;
  in_stock?: string;
}): Promise<ProductListDto> {
  const query = new URLSearchParams();

  if (params.page !== undefined) query.set("page", String(params.page));
  if (params.limit !== undefined) query.set("limit", String(params.limit));
  if (params.search !== undefined && params.search.trim()) query.set("search", params.search.trim());
  if (params.category !== undefined && params.category.trim()) query.set("category", params.category.trim());
  if (params.gender !== undefined && params.gender.trim()) query.set("gender", params.gender.trim());
  if (params.sort !== undefined && params.sort.trim()) query.set("sort", params.sort.trim());
  if (params.in_stock !== undefined && params.in_stock.trim()) query.set("in_stock", params.in_stock.trim());

  const body = await apiFetch<unknown>(`/products?${query.toString()}`);
  if (
    !isRecord(body) ||
    body.success !== true ||
    !isRecord(body.data) ||
    !Array.isArray(body.data.products)
  ) {
    throw invalidResponse("Invalid product list response");
  }

  const products = body.data.products.map(normalizeProduct);
  assertUniqueProductList(products);

  // The current list endpoint does not include variants. If variants ever
  // appear in a list response, enforce the same schema-backed uniqueness:
  // variant IDs/SKUs unique across the whole response, size/color unique per
  // product.
  const variantIds = new Set<string>();
  const variantSkus = new Set<string>();
  body.data.products.forEach((rawProduct) => {
    if (!isRecord(rawProduct) || rawProduct.variants === undefined) return;
    if (!Array.isArray(rawProduct.variants)) {
      throw invalidResponse(
        "Invalid product list response: variants must be an array",
      );
    }
    const variants = rawProduct.variants.map((variant, index) =>
      normalizeVariant(variant, index),
    );
    assertUniqueVariants(variants, variantIds, variantSkus, "product list");
  });

  return {
    success: true,
    data: {
      products,
      pagination: normalizePagination(body.data.pagination),
    },
  };
}

export async function fetchProductBySlug(
  slug: string,
  options: { signal?: AbortSignal } = {},
): Promise<ProductDetailDto> {
  const body = await apiFetch<unknown>(
    `/products/${encodeURIComponent(slug)}`,
    options.signal ? { signal: options.signal } : {},
  );
  if (
    !isRecord(body) ||
    body.success !== true ||
    !isRecord(body.data) ||
    !isRecord(body.data.product)
  ) {
    throw invalidResponse("Invalid product detail response");
  }

  const rawProduct = body.data.product;
  const product = normalizeProduct(rawProduct);
  if (!Array.isArray(rawProduct.variants)) {
    throw invalidResponse("Invalid product detail response: variants must be an array");
  }
  const variants = rawProduct.variants.map((variant, index) =>
    normalizeVariant(variant, index),
  );
  assertUniqueVariants(variants, new Set(), new Set(), "product detail");

  return {
    success: true,
    data: {
      product: { ...product, variants },
    },
  };
}

export function isProductApiError(error: unknown): error is ProductApiError {
  return (
    error instanceof ApiError ||
    (typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof (error as { code?: unknown }).code === "string")
  );
}
