import { Prisma } from "../../generated/prisma/client.js";
import type { CatalogSeed } from "./catalog.js";

const SEED_LOCK_KEY = "rey-fashion-catalog-seed";
const PRICE_PATTERN = /^(0|[1-9]\d*)\.\d{2}$/;

export class SeedConflictError extends Error {
  override name = "SeedConflictError";
}

export interface SeedResult {
  categories: { created: number; updated: number; unchanged: number };
  products: { created: number; updated: number; unchanged: number };
  images: { created: number; updated: number; unchanged: number };
}

function validateSeed(data: CatalogSeed): void {
  const categorySlugs = new Set<string>();
  for (const category of data.categories) {
    if (categorySlugs.has(category.slug)) {
      throw new SeedConflictError(`Duplicate category slug in seed: ${category.slug}`);
    }
    categorySlugs.add(category.slug);
  }

  const productSlugs = new Set<string>();
  for (const product of data.products) {
    if (productSlugs.has(product.slug)) {
      throw new SeedConflictError(`Duplicate product slug in seed: ${product.slug}`);
    }
    productSlugs.add(product.slug);

    if (!categorySlugs.has(product.categorySlug)) {
      throw new SeedConflictError(
        `Product "${product.slug}" references unknown category "${product.categorySlug}"`,
      );
    }
    if (!PRICE_PATTERN.test(product.price)) {
      throw new SeedConflictError(`Product "${product.slug}" has invalid price "${product.price}"`);
    }
    if (product.compareAtPrice !== null && !PRICE_PATTERN.test(product.compareAtPrice)) {
      throw new SeedConflictError(
        `Product "${product.slug}" has invalid compareAtPrice "${product.compareAtPrice}"`,
      );
    }
    if (product.images.length === 0 || product.images.some((url) => url.trim() === "")) {
      throw new SeedConflictError(`Product "${product.slug}" has an invalid image URL`);
    }
  }
}

function sameDecimal(current: Prisma.Decimal, expected: string): boolean {
  return current.equals(new Prisma.Decimal(expected));
}

function sameNullableDecimal(
  current: Prisma.Decimal | null,
  expected: string | null,
): boolean {
  if (current === null || expected === null) return current === null && expected === null;
  return current.equals(new Prisma.Decimal(expected));
}

export async function seedCatalog(
  tx: Prisma.TransactionClient,
  data: CatalogSeed,
): Promise<SeedResult> {
  validateSeed(data);

  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${SEED_LOCK_KEY}))`;

  const deletedProducts = await tx.product.findMany({
    where: {
      slug: { in: data.products.map((product) => product.slug) },
      deletedAt: { not: null },
    },
    select: { slug: true },
    orderBy: { slug: "asc" },
  });

  if (deletedProducts.length > 0) {
    throw new SeedConflictError(
      `Soft-deleted product conflict: ${deletedProducts.map((product) => product.slug).join(", ")}`,
    );
  }

  const result: SeedResult = {
    categories: { created: 0, updated: 0, unchanged: 0 },
    products: { created: 0, updated: 0, unchanged: 0 },
    images: { created: 0, updated: 0, unchanged: 0 },
  };

  const categoryIds = new Map<string, string>();

  for (const category of data.categories) {
    const existing = await tx.category.findUnique({ where: { slug: category.slug } });

    if (!existing) {
      const created = await tx.category.create({
        data: { name: category.name, slug: category.slug },
      });
      categoryIds.set(category.slug, created.id);
      result.categories.created += 1;
    } else {
      categoryIds.set(category.slug, existing.id);
      if (existing.name !== category.name) {
        await tx.category.update({
          where: { id: existing.id },
          data: { name: category.name },
        });
        result.categories.updated += 1;
      } else {
        result.categories.unchanged += 1;
      }
    }
  }

  for (const product of data.products) {
    const categoryId = categoryIds.get(product.categorySlug);
    if (!categoryId) {
      throw new SeedConflictError(`Missing category id for "${product.categorySlug}"`);
    }

    const existing = await tx.product.findUnique({ where: { slug: product.slug } });

    if (!existing) {
      const created = await tx.product.create({
        data: {
          name: product.name,
          slug: product.slug,
          description: product.description,
          categoryId,
          gender: product.gender,
          price: product.price,
          compareAtPrice: product.compareAtPrice,
          status: product.status,
          featured: product.featured,
          isNew: product.isNew,
        },
      });
      result.products.created += 1;
      await seedImages(tx, created.id, product.images, result);
      continue;
    }

    const needsUpdate =
      existing.name !== product.name ||
      existing.description !== product.description ||
      existing.categoryId !== categoryId ||
      existing.gender !== product.gender ||
      !sameDecimal(existing.price, product.price) ||
      !sameNullableDecimal(existing.compareAtPrice, product.compareAtPrice) ||
      existing.status !== product.status ||
      existing.featured !== product.featured ||
      existing.isNew !== product.isNew;

    if (needsUpdate) {
      await tx.product.update({
        where: { id: existing.id },
        data: {
          name: product.name,
          description: product.description,
          categoryId,
          gender: product.gender,
          price: product.price,
          compareAtPrice: product.compareAtPrice,
          status: product.status,
          featured: product.featured,
          isNew: product.isNew,
        },
      });
      result.products.updated += 1;
    } else {
      result.products.unchanged += 1;
    }

    await seedImages(tx, existing.id, product.images, result);
  }

  return result;
}

async function seedImages(
  tx: Prisma.TransactionClient,
  productId: string,
  urls: readonly string[],
  result: SeedResult,
): Promise<void> {
  const existingImages = await tx.productImage.findMany({
    where: { productId },
    orderBy: { position: "asc" },
  });

  const targetPositions = new Set(urls.map((_, index) => index));
  const byPosition = new Map<number, (typeof existingImages)[number]>();

  for (const image of existingImages) {
    if (!targetPositions.has(image.position)) continue;
    if (byPosition.has(image.position)) {
      throw new SeedConflictError(
        `Duplicate image position ${image.position} for product ${productId}`,
      );
    }
    byPosition.set(image.position, image);
  }

  for (const [position, url] of urls.entries()) {
    const existing = byPosition.get(position);

    if (!existing) {
      await tx.productImage.create({
        data: { productId, url, position },
      });
      result.images.created += 1;
    } else if (existing.url !== url) {
      await tx.productImage.update({
        where: { id: existing.id },
        data: { url },
      });
      result.images.updated += 1;
    } else {
      result.images.unchanged += 1;
    }
  }
}
