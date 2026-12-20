import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { assertSeedDatabaseTarget } from "./config/database-target.js";
import { catalogSeed } from "./seed/catalog.js";
import { seedCatalog } from "./seed/run.js";

const databaseUrl = assertSeedDatabaseTarget(process.env.DATABASE_URL, process.env.NODE_ENV);
const adapter = new PrismaPg({
  connectionString: databaseUrl.toString(),
  connectionTimeoutMillis: 5_000,
});
const prisma = new PrismaClient({ adapter });

try {
  const result = await prisma.$transaction(async (tx) => seedCatalog(tx, catalogSeed), {
    maxWait: 10_000,
    timeout: 60_000,
  });

  console.log(
    JSON.stringify({
      seed: "catalog",
      categories: result.categories,
      products: result.products,
      images: result.images,
    }),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : "Catalog seed failed");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
