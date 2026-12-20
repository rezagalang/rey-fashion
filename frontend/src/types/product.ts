export type Category = "Clothing" | "Shoes" | "Bags" | "Accessories";

export type Gender = "Men" | "Women" | "Unisex";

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

export type SortOption = "featured" | "newest" | "price-asc" | "price-desc";

export interface CartLine {
  id: string;
  productId: string;
  size: string;
  color: string;
  quantity: number;
}
