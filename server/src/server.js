import { createServer } from "node:http";
import { pathToFileURL } from "node:url";
import { accountStore } from "./auth/accounts.js";
import { authLimits } from "./auth/limits.js";
import { adminRoutes } from "./admin/routes.js";
import { adminService } from "./admin/service.js";
import { orderRoutes } from "./orders/routes.js";
import { orderService } from "./orders/service.js";
import { gpsAdmission } from "./gps/admission.js";
import { partnerRoutes } from "./partners/routes.js";
import { partnerService } from "./partners/service.js";
import { authRoutes } from "./auth/routes.js";
import { authService } from "./auth/service.js";
import { createApp } from "./app.js";
import { readConfig, ConfigurationError } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";
import { createReadiness, verifyStartup } from "./config/readiness.js";
import { writeLog } from "./middleware/logging.js";

function startupFailure(error) {
  return new Error(
    error?.code === "EADDRINUSE"
      ? "Listener port is already in use."
      : "Database or listener initialization failed.",
  );
}
function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
}
async function drain(server, ms) {
  if (!server?.listening) return;
  const deadline = setTimeout(() => server.closeAllConnections(), ms);
  try {
    await new Promise((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  } finally {
    clearTimeout(deadline);
  }
}
export async function startServer({
  env = process.env,
  connect = connectDatabase,
  disconnect = disconnectDatabase,
  verify = verifyStartup,
  signals = process,
  log = writeLog,
  drainMs = 5000,
  gpsNow = Date.now,
} = {}) {
  const config = readConfig(env);
  const ready = createReadiness();
  const server = createServer();
  let stopping = false,
    cleanup;
  function shutdown() {
    stopping = true;
    ready.stop();
    cleanup ??= (async () => {
      try {
        await drain(server, drainMs);
      } finally {
        await disconnect();
      }
    })().finally(() => {
      signals.off("SIGINT", onSignal);
      signals.off("SIGTERM", onSignal);
    });
    return cleanup;
  }
  function onSignal() {
    stopping = true;
    ready.stop();
    // Initialization owns its resources until it either finishes or fails.
    if (server.listening)
      shutdown().then(
        () => log({ event: "stopped" }),
        () => {
          log({ event: "shutdown_failed" });
          process.exitCode = 1;
        },
      );
  }
  signals.on("SIGINT", onSignal);
  signals.on("SIGTERM", onSignal);
  try {
    const db = await connect(config.MONGO_URI);
    if (!stopping) await verify(db);
    if (!stopping) {
      const auth = authService(config, accountStore(db));
      const chargeGps = gpsAdmission();
      server.on(
        "request",
        createApp({
          clientOrigin: config.CLIENT_ORIGIN,
          isReady: ready.check,
          log,
          limits: authLimits({
            capacity: config.AUTH_COUNTER_CAPACITY,
            concurrent: config.AUTH_MAX_CONCURRENT,
          }),
          router: [
            authRoutes(auth),
            orderRoutes(auth, orderService(db)),
            adminRoutes(auth, adminService(db)),
            partnerRoutes(auth, partnerService(db, gpsNow), chargeGps),
          ],
        }),
      );
      ready.enable(db);
      await listen(server, config.PORT);
    }
    if (stopping) await shutdown();
    else log({ event: "listening", port: server.address().port });
    return { server, shutdown };
  } catch (error) {
    await shutdown();
    throw startupFailure(error);
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await startServer();
  } catch (error) {
    writeLog({
      event: "startup_failed",
      reason:
        error instanceof ConfigurationError
          ? error.message
          : error.message === "Listener port is already in use."
            ? error.message
            : "Database or listener initialization failed.",
    });
    process.exitCode = 1;
  }
}
