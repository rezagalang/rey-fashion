import { app } from "./app.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { prisma } from "./config/prisma.js";

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, nodeEnv: env.NODE_ENV },
    "Rey Fashion API started",
  );
});

server.on("error", (error) => {
  logger.fatal({ errorName: error.name }, "HTTP server error");
  process.exit(1);
});

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  logger.info({ signal }, "Shutdown signal received");

  const forceExit = setTimeout(() => {
    logger.fatal("Forced shutdown due to timeout");
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  try {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });
    await prisma.$disconnect();
    clearTimeout(forceExit);
    logger.info("Shutdown complete");
  } catch (error) {
    clearTimeout(forceExit);
    logger.error(
      { errorName: error instanceof Error ? error.name : "UnknownError" },
      "Shutdown failed",
    );
    process.exitCode = 1;
  }
}

process.on("SIGINT", (signal) => {
  void shutdown(signal);
});
process.on("SIGTERM", (signal) => {
  void shutdown(signal);
});
