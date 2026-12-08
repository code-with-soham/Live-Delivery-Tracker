import express from "express";
import { z } from "zod";
import { authenticate, bearerHeader } from "./authorization.js";
import { validateRequest } from "../middleware/validation.js";
export function authRoutes(service) {
  const router = express.Router({ caseSensitive: true });
  function credentialRoute(operation, status) {
    return async (req, res) => {
      const data = await res.locals.authLimits.run(req.body, () =>
        operation(req.body),
      );
      res.status(status).json({ ok: true, data });
    };
  }
  router.post("/auth/register", credentialRoute(service.register, 201));
  router.post("/auth/login", credentialRoute(service.login, 200));
  router.get(
    "/auth/me",
    authenticate(service, (req, res, data) => res.json({ ok: true, data })),
  );
  router.post(
    "/auth/logout",
    validateRequest({ body: z.strictObject({}).optional() }),
    async (req, res) => {
      const data = await service.logout(bearerHeader(req));
      res.locals.securityEvent = "session_revoked";
      res.json({ ok: true, data });
    },
  );
  return router;
}
