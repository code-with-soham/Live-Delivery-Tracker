import { it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { authRoutes } from "../src/auth/routes.js";
import { authService } from "../src/auth/service.js";
import { signToken } from "../src/auth/token.js";
import { authLimits } from "../src/auth/limits.js";
import {
  allowRoles,
  authenticate,
  requireRole,
} from "../src/auth/authorization.js";
import {
  requireOrder,
  requirePartnerProfile,
  partnerHistory,
  requireNotification,
} from "../src/auth/resources.js";
import {
  validateRequest,
  idParams,
  pagination,
  role,
  status,
} from "../src/middleware/validation.js";
import { DatabaseError } from "../src/config/db.js";
import { env } from "./fixtures/config.js";
const id = "1".repeat(24),
  other = "2".repeat(24),
  profile = "3".repeat(24);
const customer = { userId: id, role: "customer" },
  admin = { userId: other, role: "admin" },
  partner = { userId: other, role: "partner", partnerId: profile };
const order = {
  _id: other,
  customerId: id,
  partnerId: profile,
  status: "ASSIGNED",
  isActiveAssignment: true,
  assignmentEpoch: 1,
};
function fixture() {
  const user = { _id: id, role: "customer", name: "Fixture", isActive: true };
  const revoked = new Set();
  const store = {
    byId: vi.fn(async () => user),
    isRevoked: vi.fn(async (key) => revoked.has(key)),
    revoke: vi.fn(async (key) => revoked.add(key)),
  };
  const notified = vi.fn();
  const service = authService(env, store, notified);
  const router = authRoutes(service);
  router.get(
    "/probe/:id",
    authenticate(service),
    allowRoles("admin", "customer"),
    validateRequest({
      params: idParams,
      query: pagination().extend({
        role: role.optional(),
        status: status.optional(),
      }),
    }),
    (req, res) => {
      requireOrder(
        req.identity,
        req.params.id === other
          ? null
          : req.params.id === profile
            ? { ...order, customerId: other }
            : order,
        "detail",
      );
      res.json({ identity: req.identity, input: res.locals.input });
    },
  );
  const log = vi.fn();
  const agent = request(createApp({ router, log }));
  const token = () =>
    "Bearer " + signToken({ id, role: "admin", isActive: true }, env);
  return { agent, token, user, store, log, notified };
}
it.each(["customer", "partner", "admin"])(
  "checks every role allowlist for %s",
  (current) => {
    const identity = { userId: id, role: current };
    for (const required of ["customer", "partner", "admin"]) {
      if (current === required)
        expect(() => requireRole(identity, required)).not.toThrow();
      else expect(() => requireRole(identity, required)).toThrow("FORBIDDEN");
    }
    expect(() => requireRole(identity)).toThrow("FORBIDDEN");
    expect(() =>
      requireRole(identity, "customer", "admin", "partner"),
    ).not.toThrow();
  },
);
it("rejects duplicate authorization headers on both protected routes", async () => {
  const { agent, token, store } = fixture();
  const headers = [token(), token()];
  await agent.get("/api/v1/auth/me").set("Authorization", headers).expect(401);
  await agent
    .post("/api/v1/auth/logout")
    .set("Authorization", headers)
    .expect(401);
  expect(store.byId).not.toHaveBeenCalled();
});
it("rejects absent or unrecognized principals", () => {
  expect(() => requireRole(null, "customer")).toThrow("AUTH_REQUIRED");
  expect(() => requireRole({ userId: id, role: "unknown" }, "unknown")).toThrow(
    "FORBIDDEN",
  );
});
it("attaches only DB-derived identities, validates Express 5 query and params", async () => {
  const { agent, token } = fixture();
  const get = (path) =>
    agent
      .get("/api/v1/probe/" + path)
      .set("Authorization", token())
      .set("X-Role", "admin");
  const res = await get(id + "?limit=10&status=ASSIGNED").expect(200);
  expect(res.body).toEqual({
    identity: { ...customer, partnerId: null },
    input: {
      params: { id },
      query: { page: 1, limit: 10, status: "ASSIGNED" },
    },
  });
  for (const path of [
    "invalid",
    id + "?limit=101",
    id + "?page=0",
    id + "?status=BAD",
    id + "?role=other",
    id + "?userId=" + id,
    id + "?limit%5B%24gt%5D=1",
  ])
    await get(path).expect(400);
  const foreign = await get(profile).expect(404),
    missing = await get(other).expect(404);
  for (const response of [foreign, missing])
    expect(response.body).toEqual({
      ok: false,
      error: {
        code: "NOT_FOUND",
        message: "Not found",
        requestId: response.headers["x-request-id"],
      },
    });
});
it("permits only validated body fields and bounds history pagination", () => {
  const mw = validateRequest({
    body: z.strictObject({ id: idParams.shape.id }),
  });
  expect(() =>
    mw({ body: { id, role: "admin" } }, { locals: {} }, vi.fn()),
  ).toThrow();
  expect(pagination(500, 100).parse({})).toEqual({ page: 1, limit: 100 });
  expect(pagination(500, 100).safeParse({ limit: "501" }).success).toBe(false);
});
it("enforces ownership before state checks and fences active reads and writes", () => {
  requireOrder(customer, order, "cancel");
  requireOrder(admin, order, "operational");
  requireOrder(partner, order, "detail");
  requireOrder(admin, { ...order, status: "ACCEPTED" }, "cancel");
  expect(() =>
    requireOrder(customer, { ...order, status: "ACCEPTED" }, "cancel"),
  ).toThrow("INVALID_TRANSITION");
  for (const r of [null, { ...order, customerId: other }])
    expect(() => requireOrder(customer, r, "history")).toThrow("NOT_FOUND");
  expect(() => requireOrder(partner, order, "history")).toThrow("FORBIDDEN");
  expect(() => requireOrder(admin, order, "liveWrite", 1)).toThrow("FORBIDDEN");
  expect(() =>
    requireOrder(partner, { ...order, partnerId: id }, "detail"),
  ).toThrow("NOT_FOUND");
  for (const actor of [customer, admin, partner]) {
    const action = actor === partner ? "liveWrite" : "liveRead";
    for (const state of [
      "PENDING",
      "ASSIGNED",
      "DELIVERED",
      "CANCELLED",
      "FAILED",
    ])
      expect(() =>
        requireOrder(actor, { ...order, status: state }, action, 1),
      ).toThrow("NOT_FOUND");
    for (const state of ["ACCEPTED", "PICKED_UP", "IN_TRANSIT", "ARRIVING"])
      requireOrder(actor, { ...order, status: state }, action, 1);
    expect(() =>
      requireOrder(actor, { ...order, status: "ACCEPTED" }, action, 2),
    ).toThrow("NOT_FOUND");
  }
  requireNotification(admin, { userId: other });
  for (const actor of [partner, admin])
    expect(() => requireNotification(actor, { userId: id })).toThrow(
      "NOT_FOUND",
    );
  expect(() => requireNotification(customer, null)).toThrow("NOT_FOUND");
  requirePartnerProfile(partner, { _id: profile, userId: other });
  expect(() =>
    requirePartnerProfile(partner, { _id: profile, userId: id }),
  ).toThrow("NOT_FOUND");
});
it("projects only a former partner's own completed epoch", () => {
  const at = new Date(),
    start = {
      timestamp: at,
      partnerId: profile,
      assignmentEpoch: 1,
      from: "PENDING",
      status: "ASSIGNED",
    };
  const successor = {
    ...order,
    partnerId: id,
    status: "ACCEPTED",
    assignmentEpoch: 3,
    statusHistory: [
      start,
      {
        ...start,
        from: "ASSIGNED",
        status: "PENDING",
        assignmentEpoch: 1,
        operation: "reject",
      },
      { ...start, partnerId: id, assignmentEpoch: 3 },
      {
        ...start,
        partnerId: id,
        assignmentEpoch: 3,
        from: "ASSIGNED",
        status: "ACCEPTED",
      },
    ],
  };
  expect(partnerHistory(partner, successor)).toEqual([
    {
      orderId: other,
      assignmentEpoch: 1,
      assignedAt: at.toISOString(),
      endedAt: at.toISOString(),
      outcome: "REJECTED",
    },
  ]);
  for (const patch of [
    { partnerId: null },
    { partnerId: id },
    { assignmentEpoch: 2 },
  ])
    expect(
      partnerHistory(partner, {
        ...successor,
        statusHistory: [start, { ...successor.statusHistory[1], ...patch }],
      }),
    ).toEqual([]);
  expect(() => requireOrder(partner, successor, "detail")).toThrow("NOT_FOUND");
  expect(partnerHistory({ ...partner, partnerId: id }, successor)).toEqual([]);
});
it("revokes one session durably before notification, tolerates retries and isolates logs", async () => {
  const { agent, token, log, store, notified } = fixture();
  const a = token(),
    b = token();
  expect(a).not.toBe(b);
  for (let i = 0; i < 2; i++)
    await agent
      .post("/api/v1/auth/logout")
      .set("Authorization", a)
      .expect(200, { ok: true, data: { revoked: true } });
  expect(store.revoke.mock.invocationCallOrder[0]).toBeLessThan(
    notified.mock.invocationCallOrder[0],
  );
  expect(notified.mock.calls[0][0]).toEqual({
    userId: id,
    sessionId: expect.any(String),
  });
  await agent.get("/api/v1/auth/me").set("Authorization", a).expect(401);
  await agent.get("/api/v1/auth/me").set("Authorization", b).expect(200);
  expect(
    log.mock.calls.some(([e]) => e.securityEvent === "session_revoked"),
  ).toBe(true);
  expect(JSON.stringify(log.mock.calls)).not.toContain(
    notified.mock.calls[0][0].sessionId,
  );
  expect(JSON.stringify(log.mock.calls)).not.toContain(a.slice(7));
});
it("fails closed on revocation and account lookup outages and logs safe categories", async () => {
  const { agent, token, store, user, log, notified } = fixture();
  const header = token();
  const me = () => agent.get("/api/v1/auth/me").set("Authorization", header);
  store.isRevoked.mockRejectedValueOnce(new DatabaseError("private"));
  await me().expect(503);
  store.isRevoked.mockResolvedValueOnce(undefined);
  await me().expect(503);
  store.byId.mockRejectedValueOnce(new DatabaseError("private"));
  await me().expect(503);
  store.revoke.mockRejectedValueOnce(new DatabaseError("private"));
  await agent
    .post("/api/v1/auth/logout")
    .set("Authorization", header)
    .expect(503);
  expect(notified).not.toHaveBeenCalled();
  user.isActive = false;
  await me().expect(401);
  expect(log.mock.calls.at(-1)[0].securityEvent).toBe("account_inactive");
});
it.each([undefined, "invalid", randomUUID()])(
  "rejects legacy, malformed or expired sessions even with empty storage %#",
  async (jti) => {
    const { agent, store } = fixture();
    const now = Math.floor(Date.now() / 1000);
    const iat = jti?.length === 36 ? now - 7201 : now;
    const value = jwt.sign(
      {
        role: "admin",
        sub: id,
        iss: env.JWT_ISSUER,
        aud: env.JWT_AUDIENCE,
        iat,
        exp: iat + 7200,
        jti,
      },
      env.JWT_SECRET,
    );
    await agent
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer " + value)
      .expect(401);
    expect(store.isRevoked).not.toHaveBeenCalled();
  },
);
function admission(options = {}) {
  let time = 0;
  const limits = authLimits({ now: () => time, ...options });
  const peer = (address) =>
    limits.peer({ socket: { remoteAddress: address } }, {}, () => {});
  const login = (email) => limits.run({ email }, async () => true);
  return { advance: (ms) => (time += ms), peer, login, limits };
}
it("counts case-normalized account attempts across peers, including success, then expires", async () => {
  const { peer, login, advance } = admission();
  for (let i = 0; i < 10; i++) {
    peer("192.0.2." + i);
    await login(i % 2 ? " A@Example.invalid " : "a@example.invalid");
  }
  peer("192.0.2.15");
  await expect(login("a@example.invalid")).rejects.toMatchObject({
    code: "RATE_LIMITED",
    retryAfter: 900,
  });
  advance(900000);
  await login("a@example.invalid");
});
it("admits only the configured account budget during concurrent attempts from distinct peers", async () => {
  const { limits, peer } = admission({ attempts: 3, concurrent: 8 });
  const operation = vi.fn(async () => {
    throw new Error("generic credentials failure");
  });
  const calls = Array.from({ length: 5 }, (_, i) => {
    peer("192.0.2." + i);
    return limits.run(
      { email: i % 2 ? "X@example.invalid" : "x@example.invalid" },
      operation,
    );
  });
  const results = await Promise.allSettled(calls);
  expect(operation).toHaveBeenCalledTimes(3);
  expect(results.filter((r) => r.reason.code === "RATE_LIMITED")).toHaveLength(
    2,
  );
});
it("limits one peer across changing identities before credential lookup", async () => {
  const lookup = vi.fn(async () => {
    throw new DatabaseError("private");
  });
  const service = authService(env, { forLogin: lookup });
  const log = vi.fn();
  const agent = request(
    createApp({
      router: authRoutes(service),
      log,
      limits: authLimits({ attempts: 2 }),
    }),
  );
  for (let i = 0; i < 3; i++) {
    const r = await agent
      .post("/api/v1/auth/login")
      .send({ email: i + "@example.invalid", password: "fixture-only" })
      .expect(i === 2 ? 429 : 503);
    if (i === 2) expect(r.body.error.code).toBe("RATE_LIMITED");
  }
  expect(lookup).toHaveBeenCalledTimes(2);
});
it("fails closed at counter capacity then reclaims expired keys", async () => {
  const { peer, login, advance } = admission({ capacity: 1 });
  peer("192.0.2.1");
  expect(() => peer("192.0.2.2")).toThrow("RATE_LIMITED");
  await login("a@example.invalid");
  await expect(login("b@example.invalid")).rejects.toThrow("RATE_LIMITED");
  advance(900000);
  peer("192.0.2.2");
  await login("b@example.invalid");
});
it("bounds concurrent expensive operations and releases slots on failure", async () => {
  const { limits } = admission();
  let release;
  const work = vi.fn(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const first = limits.run({}, work);
  const second = limits.run({}, async () => {
    throw new Error("fixture");
  });
  await expect(limits.run({}, work)).rejects.toThrow("RATE_LIMITED");
  await expect(second).rejects.toThrow("fixture");
  release();
  await first;
  expect(work).toHaveBeenCalledTimes(1);
  await limits.run({}, async () => true);
});
it("shares IP admission across registration and login before parsing and ignores forwarding headers", async () => {
  const log = vi.fn(),
    agent = request(createApp({ router: express.Router(), log }));
  for (let i = 0; i < 11; i++) {
    const r = await agent
      .post("/api/v1/auth/" + (i % 2 ? "login" : "register"))
      .set("X-Forwarded-For", "192.0.2." + i)
      .set("Content-Type", "application/json")
      .send("{");
    expect(r.status).toBe(i === 10 ? 429 : 400);
    if (i === 10) {
      expect(r.headers["retry-after"]).toBeDefined();
      expect(r.body.error.code).toBe("RATE_LIMITED");
    }
  }
  expect(log.mock.calls.at(-1)[0].securityEvent).toBe("rate_limited");
});
