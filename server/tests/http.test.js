import { expect, it, vi } from "vitest";
import request from "supertest";
import express from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { AppError } from "../src/middleware/errors.js";
import { DatabaseError } from "../src/config/db.js";
import { requestLog } from "../src/middleware/logging.js";
import { EventEmitter } from "node:events";
import { env } from "./fixtures/config.js";

const fresh = (options) =>
  createApp({ clientOrigin: env.CLIENT_ORIGIN, log: () => {}, ...options });
const success = { ok: true, data: { status: "ok" } };
function checkError(response, status, code) {
  expect(response.status).toBe(status);
  expect(response.body).toEqual({
    ok: false,
    error: {
      code,
      message: expect.any(String),
      requestId: response.headers["x-request-id"],
    },
  });
  expect(response.body.error.requestId).toMatch(/^[a-f0-9-]{36}$/);
}
it("serves liveness with security headers and database-independent status", async () => {
  const res = await request(fresh()).get("/health");
  expect(res.status).toBe(200);
  expect(res.body).toEqual(success);
  expect(res.headers["cache-control"]).toBe("no-store");
  expect(res.headers["x-content-type-options"]).toBe("nosniff");
  expect(res.headers["content-security-policy"]).toBeTruthy();
  expect(res.headers["x-powered-by"]).toBeUndefined();
});
it("serves the ready envelope and fails closed", async () => {
  const app = fresh({ isReady: async () => true });
  expect((await request(app).get("/ready").expect(200)).body).toEqual(success);
  const failure = await request(fresh()).get("/ready");
  checkError(failure, 503, "SERVICE_UNAVAILABLE");
  expect(failure.headers["cache-control"]).toBe("no-store");
  checkError(await request(app).get("/api/v1/ready"), 404, "NOT_FOUND");
});
it("restricts browser origins, supports bearer preflight and accepts originless requests", async () => {
  const agent = request(fresh());
  const ok = await agent.get("/health").set("Origin", env.CLIENT_ORIGIN);
  expect(ok.headers["access-control-allow-origin"]).toBe(env.CLIENT_ORIGIN);
  expect(ok.headers["access-control-allow-credentials"]).toBeUndefined();
  const pre = await agent
    .options("/api/v1/orders")
    .set("Origin", env.CLIENT_ORIGIN)
    .set("Access-Control-Request-Method", "POST")
    .set(
      "Access-Control-Request-Headers",
      "Authorization,Content-Type,Idempotency-Key",
    )
    .expect(204);
  expect(pre.headers["access-control-allow-headers"]).toContain(
    "Idempotency-Key",
  );
  const denied = await agent
    .get("/health")
    .set("Origin", env.CLIENT_ORIGIN + ".invalid");
  checkError(denied, 403, "FORBIDDEN");
  expect(denied.headers["access-control-allow-origin"]).toBeUndefined();
  expect(
    (await agent.get("/health").expect(200)).headers[
      "access-control-allow-origin"
    ],
  ).toBeUndefined();
});
it.each([
  ["application/json", "{bad", 400, "VALIDATION_ERROR"],
  ["text/plain", "hello", 400, "VALIDATION_ERROR"],
  [
    "application/json",
    JSON.stringify({ value: "x".repeat(20480) }),
    413,
    "PAYLOAD_TOO_LARGE",
  ],
])(
  "rejects malformed, unsupported or oversized bodies %#",
  async (type, body, status, code) => {
    checkError(
      await request(fresh())
        .post("/unknown")
        .set("Content-Type", type)
        .send(body),
      status,
      code,
    );
  },
);
it("generates independent IDs and emits only allowlisted fields", async () => {
  const log = vi.fn();
  const agent = request(fresh({ log }));
  const secret = "fixture-private-value";
  const r = await agent
    .post("/" + secret + "?token=" + secret)
    .set("Authorization", "Bearer " + secret)
    .set("Cookie", "key=" + secret)
    .set("X-Request-ID", secret)
    .send({ address: secret, latitude: 45.6789 });
  checkError(r, 404, "NOT_FOUND");
  expect(log).toHaveBeenCalledTimes(1);
  expect(log.mock.calls[0][0]).toEqual({
    event: "http",
    route: "unmatched",
    method: "POST",
    requestId: r.headers["x-request-id"],
    status: 404,
    code: "NOT_FOUND",
    outcome: "finished",
    durationMs: expect.any(Number),
  });
  expect(JSON.stringify([log.mock.calls, r.body])).not.toContain(secret);
  const second = await agent.get("/health");
  expect(second.headers["x-request-id"]).not.toBe(r.headers["x-request-id"]);
});
it("logs an aborted response only once", () => {
  const res = Object.assign(new EventEmitter(), {
    locals: {},
    set: vi.fn(),
    writableFinished: false,
  });
  const log = vi.fn();
  requestLog(log)({ method: "GET" }, res, () => {});
  res.emit("close");
  res.emit("finish");
  expect(log).toHaveBeenCalledTimes(1);
  expect(log.mock.calls[0][0]).toMatchObject({
    status: null,
    outcome: "aborted",
  });
});
it.each([
  ["explicit", new AppError("FORBIDDEN"), 403, "FORBIDDEN"],
  ["zod", z.string().safeParse(10).error, 400, "VALIDATION_ERROR"],
  [
    "cast",
    new mongoose.Error.CastError("ObjectId", "private-value", "key"),
    400,
    "VALIDATION_ERROR",
  ],
  ["schema", new mongoose.Error.ValidationError(), 400, "VALIDATION_ERROR"],
  [
    "unique",
    Object.assign(new Error("private-value"), {
      code: 11000,
      keyPattern: { email: 1 },
    }),
    409,
    "DUPLICATE_EMAIL",
  ],
  ["database", new DatabaseError("private-value"), 503, "SERVICE_UNAVAILABLE"],
  ["sync", new Error("private-value"), 500, "INTERNAL_ERROR"],
  ["async", new Error("private-value"), 500, "INTERNAL_ERROR"],
])(
  "maps %s errors to a sanitized envelope",
  async (label, error, status, code) => {
    const router = express.Router();
    if (label === "async")
      router.get("/fixture", async () => {
        throw error;
      });
    else
      router.get("/fixture", () => {
        throw error;
      });
    const res = await request(fresh({ router })).get("/api/v1/fixture");
    checkError(res, status, code);
    expect(res.text).not.toContain("private-value");
  },
);

it("enforces the documented per-IP budget and returns the error envelope", async () => {
  const agent = request(fresh());
  for (let i = 0; i < 120; i++) await agent.get("/health").expect(200);
  const rejected = await agent
    .get("/health")
    .set("X-Forwarded-For", "192.0.2.1");
  checkError(rejected, 429, "RATE_LIMITED");
  expect(Number(rejected.headers["retry-after"])).toBeGreaterThan(0);
});
it("ends a partially sent response without writing a second body", async () => {
  const router = express.Router();
  router.get("/fixture", (req, res) => {
    res.write("partial");
    throw new Error("private-value");
  });
  const log = vi.fn();
  await expect(
    request(fresh({ router, log })).get("/api/v1/fixture"),
  ).rejects.toThrow();
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
  expect(log.mock.calls[0][0]).toMatchObject({
    outcome: "aborted",
    code: "INTERNAL_ERROR",
  });
});
