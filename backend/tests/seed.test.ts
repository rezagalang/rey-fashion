import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import {
  assertDevelopmentDatabaseUrl,
  DEV_POOLED_HOST,
} from "../src/config/database-target.js";
import { prisma } from "../src/config/prisma.js";
import { catalogSeed, type CatalogSeed } from "../src/seed/catalog.js";
import { seedCatalog } from "../src/seed/run.js";

const rawDatabaseUrl = process.env.DATABASE_URL;
const databaseUrl = rawDatabaseUrl
  ? assertDevelopmentDatabaseUrl("DATABASE_URL", rawDatabaseUrl, DEV_POOLED_HOST)
  : null;
const describeDb = databaseUrl ? describe : describe.skip;
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

class Rollback extends Error {}

async function inRolledBackTransaction(
  fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>,
) {
  await expect(
    prisma.$transaction(
      async (tx) => {
        await fn(tx);
        throw new Rollback();
      },
      { maxWait: 10_000, timeout: 60_000 },
    ),
  ).rejects.toThrow(Rollback);
}

function makeSeed(suffix: string): CatalogSeed {
  return {
    categories: [{ name: "Seed Test Category", slug: `seed-cat-${suffix}` }],
    products: [
      {
        slug: `seed-product-${suffix}`,
        name: "Seed Test Product",
        description: "Seed test description",
        categorySlug: `seed-cat-${suffix}`,
        gender: "UNISEX",
        price: "125000.00",
        compareAtPrice: null,
        status: "ACTIVE",
        featured: true,
        isNew: false,
        images: [
          `https://example.test/${suffix}/front.jpg?w=900&q=85`,
          `https://example.test/${suffix}/back.jpg?w=900&q=85`,
        ],
      },
    ],
  };
}

describeDb("catalog seed", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("creates catalog rows once and leaves them untouched on the second run", async () => {
    const suffix = randomUUID();
    const data = makeSeed(suffix);
    const slug = `seed-product-${suffix}`;

    await inRolledBackTransaction(async (tx) => {
      const first = await seedCatalog(tx, data);
      expect(first).toEqual({
        categories: { created: 1, updated: 0, unchanged: 0 },
        products: { created: 1, updated: 0, unchanged: 0 },
        images: { created: 2, updated: 0, unchanged: 0 },
      });

      const created = await tx.product.findUniqueOrThrow({
        where: { slug },
        include: { category: true, images: { orderBy: { position: "asc" } } },
      });
      expect(created.id).toMatch(UUID_V7);
      expect(created.price.toFixed(2)).toBe("125000.00");
      expect(created.compareAtPrice).toBeNull();
      expect(created.category.slug).toBe(data.products[0]?.categorySlug);
      expect(created.images.map((image) => ({ url: image.url, position: image.position }))).toEqual([
        { url: data.products[0]?.images[0], position: 0 },
        { url: data.products[0]?.images[1], position: 1 },
      ]);
      expect(created.images.every((image) => image.alt === null)).toBe(true);

      const updatedAt = created.updatedAt.toISOString();
      const imageIds = created.images.map((image) => image.id);

      const second = await seedCatalog(tx, data);
      expect(second).toEqual({
        categories: { created: 0, updated: 0, unchanged: 1 },
        products: { created: 0, updated: 0, unchanged: 1 },
        images: { created: 0, updated: 0, unchanged: 2 },
      });

      const unchanged = await tx.product.findUniqueOrThrow({
        where: { slug },
        include: { images: { orderBy: { position: "asc" } } },
      });
      expect(unchanged.id).toBe(created.id);
      expect(unchanged.updatedAt.toISOString()).toBe(updatedAt);
      expect(unchanged.images.map((image) => image.id)).toEqual(imageIds);
    });

    expect(await prisma.product.count({ where: { slug } })).toBe(0);
  });

  it("runs the full snapshot twice without changing IDs, values or updatedAt", async () => {
    const categorySlugs = catalogSeed.categories.map((category) => category.slug);
    const productSlugs = catalogSeed.products.map((product) => product.slug);

    await inRolledBackTransaction(async (tx) => {
      await seedCatalog(tx, catalogSeed);

      const snapshot = async () => {
        const categories = await tx.category.findMany({
          where: { slug: { in: categorySlugs } },
          orderBy: { slug: "asc" },
        });
        const products = await tx.product.findMany({
          where: { slug: { in: productSlugs } },
          orderBy: { slug: "asc" },
          include: { images: { orderBy: { position: "asc" } } },
        });

        return {
          categories: categories.map((category) => ({
            id: category.id,
            name: category.name,
            slug: category.slug,
            description: category.description,
            updatedAt: category.updatedAt.toISOString(),
          })),
          products: products.map((product) => ({
            id: product.id,
            slug: product.slug,
            name: product.name,
            description: product.description,
            categoryId: product.categoryId,
            gender: product.gender,
            price: product.price.toFixed(2),
            compareAtPrice: product.compareAtPrice?.toFixed(2) ?? null,
            status: product.status,
            featured: product.featured,
            isNew: product.isNew,
            deletedAt: product.deletedAt?.toISOString() ?? null,
            createdAt: product.createdAt.toISOString(),
            updatedAt: product.updatedAt.toISOString(),
            images: product.images.map((image) => ({
              id: image.id,
              url: image.url,
              position: image.position,
            })),
          })),
        };
      };

      const before = await snapshot();
      expect(before.categories).toHaveLength(4);
      expect(before.products).toHaveLength(16);
      expect(before.products.flatMap((product) => product.images)).toHaveLength(32);

      const second = await seedCatalog(tx, catalogSeed);
      expect(second).toEqual({
        categories: { created: 0, updated: 0, unchanged: 4 },
        products: { created: 0, updated: 0, unchanged: 16 },
        images: { created: 0, updated: 0, unchanged: 32 },
      });

      expect(await snapshot()).toEqual(before);
    });
  }, 30_000);

  it("preserves variants, orders, payments, extra images and extra catalog rows", async () => {
    const suffix = randomUUID();
    const data = makeSeed(suffix);
    const source = data.products[0];
    if (!source) throw new Error("Test seed product missing");
    const targetSlug = source.slug;
    const extraCategorySlug = `extra-cat-${suffix}`;
    const extraProductSlug = `extra-product-${suffix}`;
    const sku = `EXTRA-SKU-${suffix}`;

    await inRolledBackTransaction(async (tx) => {
      await seedCatalog(tx, data);

      const product = await tx.product.findUniqueOrThrow({ where: { slug: targetSlug } });
      const variant = await tx.productVariant.create({
        data: { productId: product.id, sku, size: "M", color: "Black", stock: 3 },
      });
      const extraImage = await tx.productImage.create({
        data: {
          productId: product.id,
          url: `https://example.test/${suffix}/extra.jpg?q=85`,
          position: 99,
        },
      });
      const extraCategory = await tx.category.create({
        data: { name: "Extra Category", slug: extraCategorySlug },
      });
      const extraProduct = await tx.product.create({
        data: {
          name: "Extra Product",
          slug: extraProductSlug,
          description: "Not part of the seed snapshot",
          categoryId: extraCategory.id,
          gender: "MEN",
          price: "10000.00",
        },
      });
      const order = await tx.order.create({
        data: {
          orderNumber: `SEED-ORDER-${suffix}`,
          subtotal: "125000.00",
          shippingFee: "0.00",
          total: "125000.00",
          recipientName: "Seed Test",
          phone: "1",
          line1: "Line",
          city: "City",
          province: "Province",
          postalCode: "1",
        },
      });
      const orderItem = await tx.orderItem.create({
        data: {
          orderId: order.id,
          variantId: variant.id,
          productName: source.name,
          productSlug: source.slug,
          sku,
          size: "M",
          color: "Black",
          unitPrice: "125000.00",
          quantity: 1,
          lineTotal: "125000.00",
        },
      });
      const payment = await tx.payment.create({
        data: {
          orderId: order.id,
          provider: "manual",
          providerRef: `SEED-REF-${suffix}`,
          amount: "125000.00",
        },
      });

      const updatedData: CatalogSeed = {
        ...data,
        products: [
          {
            ...source,
            name: "Updated Seed Product",
            images: [
              `https://example.test/${suffix}/front-updated.jpg?w=1200&q=85`,
              source.images[1] ?? "",
            ],
          },
        ],
      };

      const result = await seedCatalog(tx, updatedData);
      expect(result.products.updated).toBe(1);
      expect(result.images.updated).toBe(1);

      const savedVariant = await tx.productVariant.findUniqueOrThrow({
        where: { id: variant.id },
      });
      expect(savedVariant.sku).toBe(sku);
      expect(savedVariant.stock).toBe(3);

      expect(await tx.productImage.findUnique({ where: { id: extraImage.id } })).not.toBeNull();
      expect(
        await tx.product.findUnique({ where: { id: extraProduct.id } }),
      ).not.toBeNull();
      expect(
        await tx.category.findUnique({ where: { slug: extraCategorySlug } }),
      ).not.toBeNull();

      const savedOrder = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true, payments: true },
      });
      expect(savedOrder.total.toFixed(2)).toBe("125000.00");
      expect(savedOrder.items[0]?.id).toBe(orderItem.id);
      expect(savedOrder.items[0]?.sku).toBe(sku);
      expect(savedOrder.items[0]?.variantId).toBe(variant.id);
      expect(savedOrder.payments[0]?.id).toBe(payment.id);
      expect(savedOrder.payments[0]?.amount.toFixed(2)).toBe("125000.00");
    });
  });

  it("stops on a soft-deleted product slug and rolls back earlier writes", async () => {
    const suffix = randomUUID();
    const data = makeSeed(suffix);
    const source = data.products[0];
    if (!source) throw new Error("Test seed product missing");
    const existingCategorySlug = `existing-cat-${suffix}`;
    const seedCategorySlug = source.categorySlug;

    await expect(
      prisma.$transaction(async (tx) => {
        const category = await tx.category.create({
          data: { name: "Existing Category", slug: existingCategorySlug },
        });
        await tx.product.create({
          data: {
            name: "Soft Deleted Product",
            slug: source.slug,
            description: "Deleted",
            categoryId: category.id,
            gender: "UNISEX",
            price: "125000.00",
            deletedAt: new Date(),
          },
        });

        await seedCatalog(tx, data);
      }),
    ).rejects.toThrow(/Soft-deleted product conflict/);

    expect(await prisma.category.count({ where: { slug: seedCategorySlug } })).toBe(0);
    expect(await prisma.category.count({ where: { slug: existingCategorySlug } })).toBe(0);
  });
});
