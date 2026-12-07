import express from "express";
export function authRoutes(service) {
  const router = express.Router();
  router.post("/auth/register", async (req, res) =>
    res.status(201).json({ ok: true, data: await service.register(req.body) }),
  );
  router.post("/auth/login", async (req, res) =>
    res.json({ ok: true, data: await service.login(req.body) }),
  );
  router.get("/auth/me", async (req, res) =>
    res.json({ ok: true, data: await service.me(req.get("authorization")) }),
  );
  return router;
}
