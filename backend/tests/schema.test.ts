import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";

const DEV_DIRECT_HOST = "ep-long-queen-bixugp0j.c-5.ap-southeast-1.aws.neon.tech";
const DEV_POOLED_HOST = "ep-long-queen-bixugp0j-pooler.c-5.ap-southeast-1.aws.neon.tech";
const SHADOW_DATABASE = "rey_fashion_shadow";
const FORBIDDEN_HOSTS = new Set([
  "ep-ancient-morning-bilznrtg.c-5.ap-southeast-1.aws.neon.tech",
  "ep-ancient-morning-bilznrtg-pooler.c-5.ap-southeast-1.aws.neon.tech",
]);

function parseEnvUrl(name: string): URL | null {
  const value = process.env[name];
  if (!value) return null;

  const url = new URL(value);

  if (FORBIDDEN_HOSTS.has(url.hostname)) {
    throw new Error(`${name} points to production; refusing to run tests`);
  }

  return url;
}

const databaseUrl = parseEnvUrl("DATABASE_URL");
const directUrl = parseEnvUrl("DIRECT_URL");
const shadowUrl = parseEnvUrl("SHADOW_DATABASE_URL");

const missingEnv = !databaseUrl || !directUrl || !shadowUrl;

if (!missingEnv) {
  if (databaseUrl.hostname !== DEV_POOLED_HOST) {
    throw new Error("DATABASE_URL is not the development pooled endpoint; refusing to run tests");
  }
  if (directUrl.hostname !== DEV_DIRECT_HOST) {
    throw new Error("DIRECT_URL is not the development direct endpoint; refusing to run tests");
  }
  if (shadowUrl.hostname !== DEV_DIRECT_HOST) {
    throw new Error("SHADOW_DATABASE_URL is not on the development branch; refusing to run tests");
  }
  if (shadowUrl.pathname.replace(/^\//, "") !== SHADOW_DATABASE) {
    throw new Error("SHADOW_DATABASE_URL must point to rey_fashion_shadow; refusing to run tests");
  }
  if (shadowUrl.username !== directUrl.username) {
    throw new Error("SHADOW_DATABASE_URL user must match DIRECT_URL user; refusing to run tests");
  }
  if (shadowUrl.pathname === databaseUrl.pathname || shadowUrl.pathname === directUrl.pathname) {
    throw new Error("SHADOW_DATABASE_URL must differ from the main database; refusing to run tests");
  }
}

class Rollback extends Error {}

async function inRolledBackTransaction(fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>) {
  await expect(
    prisma.$transaction(async (tx) => {
      await fn(tx);
      throw new Rollback();
    }),
  ).rejects.toThrow(Rollback);
}

async function expectDbReject(promise: Promise<unknown>) {
  let rejected = false;
  try {
    await promise;
  } catch {
    rejected = true;
  }
  expect(rejected).toBe(true);
}

async function expectTxReject(
  fn: (tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0]) => Promise<void>,
) {
  let rejected = false;
  try {
    await prisma.$transaction(async (tx) => {
      await fn(tx);
    });
  } catch {
    rejected = true;
  }
  expect(rejected).toBe(true);
}

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const describeDb = missingEnv ? describe.skip : describe;

describeDb("database schema", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("generates UUIDv7 primary keys", async () => {
    const email = `uuid-${randomUUID()}@example.test`;
    let id = "";

    await inRolledBackTransaction(async (tx) => {
      const user = await tx.user.create({
        data: { email, name: "UUID Test" },
      });
      id = user.id;
      expect(user.id).toMatch(UUID_V7);
    });

    expect(await prisma.user.count({ where: { id } })).toBe(0);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it("rolls back writes so no test data remains", async () => {
    const slug = `rollback-${randomUUID()}`;

    await inRolledBackTransaction(async (tx) => {
      await tx.category.create({ data: { name: "Rollback", slug } });
      expect(await tx.category.count({ where: { slug } })).toBe(1);
    });

    expect(await prisma.category.count({ where: { slug } })).toBe(0);
  });

  it("enforces case-insensitive unique email", async () => {
    const local = `case-${randomUUID()}`;
    await expectTxReject(async (tx) => {
      await tx.user.create({ data: { email: `${local}@example.test`, name: "A" } });
      await tx.user.create({ data: { email: `${local.toUpperCase()}@example.test`, name: "B" } });
    });
    expect(await prisma.user.count({ where: { email: { startsWith: local } } })).toBe(0);
  });

  it("enforces one default address per user", async () => {
    const email = `addr-${randomUUID()}@example.test`;
    await expectTxReject(async (tx) => {
      const user = await tx.user.create({ data: { email, name: "Addr" } });
      const base = {
        userId: user.id,
        recipientName: "A",
        phone: "1",
        line1: "L",
        city: "C",
        province: "P",
        postalCode: "1",
        isDefault: true,
      };
      await tx.userAddress.create({ data: base });
      await tx.userAddress.create({ data: base });
    });
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  it("allows non-default addresses alongside one default", async () => {
    const email = `addr-ok-${randomUUID()}@example.test`;
    await inRolledBackTransaction(async (tx) => {
      const user = await tx.user.create({ data: { email, name: "Addr OK" } });
      const base = {
        userId: user.id,
        recipientName: "A",
        phone: "1",
        line1: "L",
        city: "C",
        province: "P",
        postalCode: "1",
      };
      await tx.userAddress.create({ data: { ...base, isDefault: true } });
      await tx.userAddress.create({ data: { ...base, isDefault: false } });
      expect(await tx.userAddress.count({ where: { userId: user.id } })).toBe(2);
    });
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  });

  async function seedProduct(
    tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
    suffix = randomUUID(),
  ) {
    const category = await tx.category.create({
      data: { name: `Cat ${suffix}`, slug: `cat-${suffix}` },
    });
    const product = await tx.product.create({
      data: {
        name: "Test Product",
        slug: `product-${suffix}`,
        description: "desc",
        categoryId: category.id,
        gender: "UNISEX",
        price: "100.00",
      },
    });
    const variant = await tx.productVariant.create({
      data: { productId: product.id, sku: `SKU-${suffix}`, size: "M", color: "Black", stock: 5 },
    });
    return { category, product, variant, suffix };
  }

  it("rejects negative product price and compareAtPrice", async () => {
    await expectTxReject(async (tx) => {
      const { category, suffix } = await seedProduct(tx);
      await tx.product.create({
        data: {
          name: "Bad Price",
          slug: `bad-price-${suffix}`,
          description: "d",
          categoryId: category.id,
          gender: "MEN",
          price: "-1.00",
        },
      });
    });
    await expectTxReject(async (tx) => {
      const { product, suffix } = await seedProduct(tx);
      await tx.product.update({
        where: { id: product.id },
        data: { compareAtPrice: "-0.01" },
      });
      expect(suffix).toBeTruthy();
    });
  });

  it("rejects negative variant stock", async () => {
    await expectTxReject(async (tx) => {
      const { variant } = await seedProduct(tx);
      await tx.productVariant.update({ where: { id: variant.id }, data: { stock: -1 } });
    });
  });

  it("rejects duplicate product slug, sku and variant combination", async () => {
    await expectTxReject(async (tx) => {
      const { category, suffix } = await seedProduct(tx);
      await tx.product.create({
        data: {
          name: "Dup",
          slug: `product-${suffix}`,
          description: "d",
          categoryId: category.id,
          gender: "MEN",
          price: "1.00",
        },
      });
    });
    await expectTxReject(async (tx) => {
      const { product, suffix } = await seedProduct(tx);
      await tx.productVariant.create({
        data: { productId: product.id, sku: `SKU-${suffix}`, size: "L", color: "Blue" },
      });
    });
    await expectTxReject(async (tx) => {
      const { product } = await seedProduct(tx);
      await tx.productVariant.create({
        data: { productId: product.id, sku: `SKU-${randomUUID()}`, size: "M", color: "Black" },
      });
    });
  });

  async function seedOrder(
    tx: Parameters<Parameters<typeof prisma.$transaction>[0]>[0],
    suffix = randomUUID(),
  ) {
    const base = await seedProduct(tx, suffix);
    const order = await tx.order.create({
      data: {
        orderNumber: `ORD-${suffix}`,
        subtotal: "100.00",
        shippingFee: "25.00",
        total: "125.00",
        recipientName: "R",
        phone: "1",
        line1: "L",
        city: "C",
        province: "P",
        postalCode: "1",
      },
    });
    const orderItem = await tx.orderItem.create({
      data: {
        orderId: order.id,
        variantId: base.variant.id,
        productName: "Test Product",
        productSlug: base.product.slug,
        sku: base.variant.sku,
        size: "M",
        color: "Black",
        unitPrice: "100.00",
        quantity: 1,
        lineTotal: "100.00",
      },
    });
    return { ...base, order, orderItem };
  }

  it("rejects invalid order totals and order item values", async () => {
    await expectTxReject(async (tx) => {
      const { suffix } = await seedProduct(tx);
      await tx.order.create({
        data: {
          orderNumber: `ORD-bad-${suffix}`,
          subtotal: "100.00",
          shippingFee: "25.00",
          total: "999.00",
          recipientName: "R",
          phone: "1",
          line1: "L",
          city: "C",
          province: "P",
          postalCode: "1",
        },
      });
    });
    await expectTxReject(async (tx) => {
      const { order, variant, product } = await seedOrder(tx);
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          variantId: variant.id,
          productName: "P",
          productSlug: product.slug,
          sku: variant.sku,
          size: "M",
          color: "Black",
          unitPrice: "100.00",
          quantity: 0,
          lineTotal: "0.00",
        },
      });
    });
    await expectTxReject(async (tx) => {
      const { order, variant, product } = await seedOrder(tx);
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          variantId: variant.id,
          productName: "P",
          productSlug: product.slug,
          sku: variant.sku,
          size: "M",
          color: "Black",
          unitPrice: "100.00",
          quantity: 2,
          lineTotal: "100.00",
        },
      });
    });
  });

  it("rejects duplicate order number and payment provider reference", async () => {
    await expectTxReject(async (tx) => {
      const { suffix } = await seedOrder(tx);
      await tx.order.create({
        data: {
          orderNumber: `ORD-${suffix}`,
          subtotal: "0.00",
          shippingFee: "0.00",
          total: "0.00",
          recipientName: "R",
          phone: "1",
          line1: "L",
          city: "C",
          province: "P",
          postalCode: "1",
        },
      });
    });
    await expectTxReject(async (tx) => {
      const { order, suffix } = await seedOrder(tx);
      const data = {
        orderId: order.id,
        provider: "manual",
        providerRef: `REF-${suffix}`,
        amount: "125.00",
      };
      await tx.payment.create({ data });
      await tx.payment.create({ data });
    });
  });

  it("rejects negative payment amount", async () => {
    await expectTxReject(async (tx) => {
      const { order, suffix } = await seedOrder(tx);
      await tx.payment.create({
        data: {
          orderId: order.id,
          provider: "manual",
          providerRef: `REF-neg-${suffix}`,
          amount: "-1.00",
        },
      });
    });
  });

  it("rejects deleting a category that still has products", async () => {
    const suffix = randomUUID();
    await expectTxReject(async (tx) => {
      const { category } = await seedProduct(tx, suffix);
      await tx.category.delete({ where: { id: category.id } });
    });
    expect(await prisma.category.count({ where: { slug: `cat-${suffix}` } })).toBe(0);
  });

  it("keeps order history when user and variant are deleted", async () => {
    const suffix = randomUUID();
    const email = `order-${suffix}@example.test`;

    await inRolledBackTransaction(async (tx) => {
      const user = await tx.user.create({ data: { email, name: "Buyer" } });
      const { product, variant } = await seedProduct(tx, suffix);
      const order = await tx.order.create({
        data: {
          orderNumber: `ORD-hist-${suffix}`,
          userId: user.id,
          subtotal: "100.00",
          shippingFee: "25.00",
          total: "125.00",
          recipientName: "R",
          phone: "1",
          line1: "L",
          city: "C",
          province: "P",
          postalCode: "1",
        },
      });
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          variantId: variant.id,
          productName: product.name,
          productSlug: product.slug,
          sku: variant.sku,
          size: variant.size,
          color: variant.color,
          unitPrice: "100.00",
          quantity: 1,
          lineTotal: "100.00",
        },
      });

      await tx.user.delete({ where: { id: user.id } });
      await tx.productVariant.delete({ where: { id: variant.id } });

      const savedOrder = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
      expect(savedOrder.userId).toBeNull();

      const savedItem = await tx.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
      expect(savedItem.variantId).toBeNull();
      expect(savedItem.productName).toBe("Test Product");
      expect(savedItem.sku).toBe(variant.sku);
      expect(savedItem.unitPrice.toString()).toBe("100");
      expect(savedItem.lineTotal.toString()).toBe("100");
    });

    expect(await prisma.user.count({ where: { email } })).toBe(0);
    expect(await prisma.order.count({ where: { orderNumber: `ORD-hist-${suffix}` } })).toBe(0);
  });
});
