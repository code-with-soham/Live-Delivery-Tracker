import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { AppError, errorHandler } from "./middleware/errors.js";
import { requestLog, writeLog } from "./middleware/logging.js";

import { authLimits } from "./auth/limits.js";

export function createApp({
  clientOrigin,
  isReady = async () => false,
  log = writeLog,
  router,
  limits = authLimits(),
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.disable("etag");
  app.enable("case sensitive routing");
  app.use(requestLog(log), helmet());
  app.use(
    ["/api/v1/auth", "/api/v1/orders", "/api/v1/partners", "/api/v1/admin"],
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
  );
  app.use(
    cors({
      origin(origin, done) {
        if (!origin) return done(null, false);
        if (origin === clientOrigin) return done(null, true);
        done(new AppError("FORBIDDEN"));
      },
      methods: ["GET", "POST", "PATCH", "OPTIONS"],
      allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key"],
      exposedHeaders: ["X-Request-Id"],
    }),
  );
  app.use(
    rateLimit({
      // Local requests are keyed by the socket address. Ignore forwarding headers.
      validate: { xForwardedForHeader: false, forwardedHeader: false },
      windowMs: 60000,
      limit: 120,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (req, res, next) => next(new AppError("RATE_LIMITED")),
    }),
  );
  app.post(
    ["/api/v1/auth/login", "/api/v1/auth/register"],
    limits.peer,
    (req, res, next) => {
      res.locals.authLimits = limits;
      next();
    },
  );
  app.use((req, res, next) => {
    if (
      (Number(req.headers["content-length"]) > 0 ||
        req.headers["transfer-encoding"]) &&
      !req.is("application/json")
    )
      return next(new AppError("VALIDATION_ERROR"));
    next();
  });
  const gpsJson = express.json({ limit: "4kb" });
  app.patch("/api/v1/partners/availability", gpsJson);
  app.post("/api/v1/partners/location/idle", gpsJson);
  app.use(express.json({ limit: "20kb" }));
  app.get("/health", (req, res) =>
    res
      .set("Cache-Control", "no-store")
      .json({ ok: true, data: { status: "ok" } }),
  );
  app.get("/ready", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!(await isReady())) throw new AppError("SERVICE_UNAVAILABLE");
    res.json({ ok: true, data: { status: "ok" } });
  });
  if (router) app.use("/api/v1", router);
  app.use((req, res, next) => next(new AppError("NOT_FOUND")));
  app.use(errorHandler);
  return app;
}
export const app = createApp();
