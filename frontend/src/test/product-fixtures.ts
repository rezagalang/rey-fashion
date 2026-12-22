export const rawVariants = [
  {
    id: "var-m-white",
    sku: "SKU-M-W",
    size: "M",
    color: "White",
    stock: 5,
  },
  {
    id: "var-l-black",
    sku: "SKU-L-B",
    size: "L",
    color: "Black",
    stock: 2,
  },
];

export function rawProduct(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: "prod-1",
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
    variants: rawVariants,
    ...overrides,
  };
}

export function backendDetailResponse(
  overrides: Record<string, unknown> = {},
): { success: true; data: { product: Record<string, unknown> } } {
  return {
    success: true,
    data: { product: rawProduct(overrides) },
  };
}

export function rawListItem(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  const product = rawProduct(overrides);
  const { variants: _variants, ...listItem } = product;
  return listItem;
}

export function backendListResponse(
  products: Array<Record<string, unknown>> = [rawListItem()],
  pagination: Record<string, unknown> = {},
): {
  success: true;
  data: {
    products: Array<Record<string, unknown>>;
    pagination: Record<string, unknown>;
  };
} {
  return {
    success: true,
    data: {
      products,
      pagination: {
        page: 1,
        limit: 20,
        total: products.length,
        totalPages: products.length > 0 ? 1 : 0,
        ...pagination,
      },
    },
  };
}
