export type Category = "Clothing" | "Shoes" | "Bags" | "Accessories";

export type Gender = "Men" | "Women" | "Unisex";

export type ReconciliationStatus =
  | "legacy"
  | "resolved"
  | "ambiguous"
  | "unresolved";

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  category: Category;
  gender: Gender;
  images: string[];
  availableSizes: string[];
  availableColors: string[];
  stock: number;
  featured: boolean;
  isNew: boolean;
}

export type SortOption = "featured:desc" | "newest:desc" | "price:asc" | "price:desc";

export const mapBackendGender = (gender: "MEN" | "WOMEN" | "UNISEX"): "Men" | "Women" | "Unisex" => {
  const map: Record<"MEN" | "WOMEN" | "UNISEX", "Men" | "Women" | "Unisex"> = {
    MEN: "Men",
    WOMEN: "Women",
    UNISEX: "Unisex",
  };
  return map[gender];
};

export interface CartLine {
  id: string;
  productId: string;
  size: string;
  color: string;
  quantity: number;
  /** Exact backend variant UUID once reconciled with the backend catalog. */
  variantId?: string;
  /** Backend product slug used for backend-first resolution. */
  productSlug?: string;
  /** Legacy reconciliation state for persisted cart entries. */
  reconciliationStatus?: ReconciliationStatus;
  /** Backend price when the line was added (used to detect price changes). */
  unitPriceAtAdd?: number;
}

export interface CartVariantOption {
  id: string;
  size: string;
  color: string;
  stock: number;
}

/** Display shape for a resolved cart line. */
export interface CartProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
  category: string;
  gender: string;
  images: string[];
  availableSizes: string[];
  availableColors: string[];
  stock: number;
  variants: CartVariantOption[];
  /** "backend" is authoritative; "static" is display-only fallback. */
  source: "backend" | "static";
}
