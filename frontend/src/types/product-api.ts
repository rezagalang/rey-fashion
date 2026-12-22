export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
}

export interface ProductVariantDto {
  id: string;
  sku: string;
  size: string;
  color: string;
  stock: number;
}

export interface ProductListItemDto {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** Normalized non-negative safe integer IDR price. */
  price: number;
  category: { id: string; name: string; slug: string };
  gender: "MEN" | "WOMEN" | "UNISEX";
  images: Array<{ id: string; url: string; alt?: string; position: number }>;
  featured: boolean;
  isNew: boolean;
}

export interface ProductListDto {
  success: true;
  data: {
    products: ProductListItemDto[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  };
}

export interface ProductDetailDto {
  success: true;
  data: {
    product: ProductListItemDto & {
      variants: ProductVariantDto[];
    };
  };
}

export interface ProductListError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface ProductDetailError {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/** Raw backend shapes: Prisma Decimal prices serialize as strings. */
export interface RawProductVariant {
  id?: unknown;
  sku?: unknown;
  size?: unknown;
  color?: unknown;
  stock?: unknown;
}

export interface RawProduct {
  id?: unknown;
  slug?: unknown;
  name?: unknown;
  description?: unknown;
  price?: unknown;
  category?: unknown;
  gender?: unknown;
  images?: unknown;
  featured?: unknown;
  isNew?: unknown;
  variants?: unknown;
}
