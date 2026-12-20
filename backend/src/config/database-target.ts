export const DEV_DIRECT_HOST =
  "ep-long-queen-bixugp0j.c-5.ap-southeast-1.aws.neon.tech";
export const DEV_POOLED_HOST =
  "ep-long-queen-bixugp0j-pooler.c-5.ap-southeast-1.aws.neon.tech";

const PRODUCTION_HOSTS = new Set([
  "ep-ancient-morning-bilznrtg.c-5.ap-southeast-1.aws.neon.tech",
  "ep-ancient-morning-bilznrtg-pooler.c-5.ap-southeast-1.aws.neon.tech",
]);

export function assertDevelopmentDatabaseUrl(
  name: string,
  value: string | undefined,
  expectedHost: string,
): URL {
  if (!value || value.trim() === "") {
    throw new Error(`${name} is required and must not be empty`);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} is not a valid URL`);
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(`${name} must be a PostgreSQL connection URL`);
  }

  if (PRODUCTION_HOSTS.has(url.hostname)) {
    throw new Error(`${name} must not point to the production Neon endpoint`);
  }

  if (url.hostname !== expectedHost) {
    throw new Error(
      `${name} hostname "${url.hostname}" does not match expected development hostname "${expectedHost}"`,
    );
  }

  return url;
}

export function assertSeedDatabaseTarget(
  value: string | undefined,
  nodeEnv: string | undefined,
): URL {
  if (nodeEnv === "production") {
    throw new Error("Refusing to seed with NODE_ENV=production");
  }

  return assertDevelopmentDatabaseUrl("DATABASE_URL", value, DEV_POOLED_HOST);
}
