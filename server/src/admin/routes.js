import express from "express";
import { authenticate, allowRoles } from "../auth/authorization.js";
import { pagination, role, validateRequest } from "../middleware/validation.js";
import { listQuery } from "../orders/validation.js";

export function adminRoutes(auth, service) {
  const router = express.Router({ caseSensitive: true });
  function list(path, query, read) {
    router.get(
      path,
      authenticate(auth),
      allowRoles("admin"),
      validateRequest({ query }),
      async (req, res) => {
        const data = await read(req.identity, res.locals.input.query);
        res.json({ ok: true, data });
      },
    );
  }
  list("/admin/orders", listQuery, service.orders);
  list(
    "/admin/users",
    pagination().extend({ role: role.optional() }).refine(safeOffset),
    service.users,
  );
  list("/admin/partners", pagination().refine(safeOffset), service.partners);
  return router;
}
function safeOffset({ page, limit }) {
  return Number.isSafeInteger((page - 1) * limit);
}
