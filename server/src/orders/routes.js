import express from "express";
import {
  authenticate,
  allowRoles,
  currentIdentity,
} from "../auth/authorization.js";
import { validateRequest, idParams } from "../middleware/validation.js";
import { createBody, createKey, listQuery, cancelBody } from "./validation.js";
export function orderRoutes(auth, orders) {
  const router = express.Router({ caseSensitive: true });
  const protectedRoute = authenticate(auth);
  const refresh = (req) => async () =>
    (await currentIdentity(auth, req)).identity;
  router.post(
    "/orders",
    protectedRoute,
    allowRoles("customer"),
    validateRequest({ body: createBody }),
    async (req, res) => {
      const data = await orders.create(
        refresh(req),
        createKey(req),
        res.locals.input.body,
      );
      res.status(201).json({ ok: true, data });
    },
  );
  router.get(
    "/orders/my",
    protectedRoute,
    allowRoles("customer"),
    validateRequest({ query: listQuery }),
    async (req, res) => {
      res.json({
        ok: true,
        data: await orders.list(req.identity, res.locals.input.query),
      });
    },
  );
  router.get(
    "/orders/:id",
    protectedRoute,
    allowRoles("customer", "partner", "admin"),
    validateRequest({ params: idParams }),
    async (req, res) => {
      res.json({
        ok: true,
        data: await orders.detail(req.identity, res.locals.input.params.id),
      });
    },
  );
  router.patch(
    "/orders/:id/cancel",
    protectedRoute,
    allowRoles("customer", "admin"),
    validateRequest({ params: idParams, body: cancelBody }),
    async (req, res) => {
      const { params, body } = res.locals.input;
      res.json({
        ok: true,
        data: await orders.cancel(refresh(req), params.id, body),
      });
    },
  );
  return router;
}
