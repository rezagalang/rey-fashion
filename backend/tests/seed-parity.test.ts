import { describe, expect, it } from "vitest";
import { catalogSeed } from "../src/seed/catalog.js";

interface FrontendProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price: number;
  category: "Clothing" | "Shoes" | "Bags" | "Accessories";
  gender: "Men" | "Women" | "Unisex";
  images: string[];
  featured: boolean;
  isNew: boolean;
}

interface FrontendCatalog {
  categories: string[];
  products: FrontendProduct[];
}

const frontendUrl = new URL("../../frontend/src/data/products.ts", import.meta.url);

async function loadFrontendCatalog(): Promise<FrontendCatalog> {
  return (await import(/* @vite-ignore */ frontendUrl.href)) as FrontendCatalog;
}

const genderMap = {
  Men: "MEN",
  Women: "WOMEN",
  Unisex: "UNISEX",
} as const;

describe("catalog seed snapshot parity", () => {
  it("matches every source product, image URL, image order and price", async () => {
    const frontend = await loadFrontendCatalog();

    expect(catalogSeed.categories).toEqual(
      frontend.categories.map((name) => ({ name, slug: name.toLowerCase() })),
    );
    expect(catalogSeed.products).toHaveLength(16);
    expect(catalogSeed.products).toHaveLength(frontend.products.length);

    for (const source of frontend.products) {
      const seeded = catalogSeed.products.find((product) => product.slug === source.slug);
      expect(seeded, source.slug).toBeDefined();
      expect(seeded).toEqual({
        slug: source.slug,
        name: source.name,
        description: source.description,
        categorySlug: source.category.toLowerCase(),
        gender: genderMap[source.gender],
        price: `${source.price}.00`,
        compareAtPrice: null,
        status: "ACTIVE",
        featured: source.featured,
        isNew: source.isNew,
        images: source.images,
      });
    }

    const imageCount = catalogSeed.products.reduce(
      (total, product) => total + product.images.length,
      0,
    );
    expect(imageCount).toBe(32);
    expect(catalogSeed.products.every((product) => product.images.length === 2)).toBe(true);
  });
});
