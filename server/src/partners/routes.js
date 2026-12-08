import express from "express";
import {
  authenticate,
  allowRoles,
  currentIdentity,
} from "../auth/authorization.js";
import { validateRequest } from "../middleware/validation.js";
import { fixSchema } from "../gps/policy.js";
import { availabilitySchema } from "./validation.js";
export function partnerRoutes(auth, partners, charge) {
  const router = express.Router({ caseSensitive: true });
  const protect = [authenticate(auth), allowRoles("partner")];
  const refresh = (req) => () => currentIdentity(auth, req);
  router.patch(
    "/partners/availability",
    protect,
    (req, res, next) => {
      // A valid withdrawal must remain possible even after exhausting the fix budget.
      if (req.body?.isOnline !== false || Object.keys(req.body).length !== 1)
        charge(req.identity);
      next();
    },
    validateRequest({ body: availabilitySchema }),
    async (req, res) => {
      const data = await partners.availability(
        req.identity,
        refresh(req),
        res.locals.input.body,
      );
      res.json({ ok: true, data });
    },
  );
  router.post(
    "/partners/location/idle",
    protect,
    (req, res, next) => {
      charge(req.identity);
      next();
    },
    validateRequest({ body: fixSchema }),
    async (req, res) => {
      const data = await partners.idle(
        req.identity,
        refresh(req),
        res.locals.input.body,
      );
      res.json({ ok: true, data });
    },
  );
  return router;
}
