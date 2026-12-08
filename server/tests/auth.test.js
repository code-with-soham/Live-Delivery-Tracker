import { it, expect, vi } from "vitest";
import request from "supertest";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { Readable } from "node:stream";
import { createApp } from "../src/app.js";
import { authRoutes } from "../src/auth/routes.js";
import { authService, provisionAccount } from "../src/auth/service.js";
import { hashPassword, comparePassword } from "../src/auth/password.js";
import { signToken, verifiedSubject } from "../src/auth/token.js";
import { DatabaseError } from "../src/config/db.js";
import { provision } from "../scripts/provision.js";
import { env } from "./fixtures/config.js";
const config = { ...env, DEMO_MODE: false },
  id = "0123456789abcdef01234567";
const password = randomBytes(18).toString("hex");
const customer = {
  role: "customer",
  name: "Fixture",
  email: "Case@Example.invalid",
  password,
};
const partner = { ...customer, role: "partner", vehicleType: "bike" };
const user = { _id: id, name: customer.name, isActive: true, role: "customer" };
function setup(overrides = {}, settings = config) {
  const store = {
    create: vi.fn(async (input, hash) => ({
      user: { ...user, ...input, passwordHash: hash },
      partner:
        input.role === "partner"
          ? {
              _id: id,
              userId: id,
              vehicleType: "bike",
              isOnline: false,
              isAvailable: false,
            }
          : null,
    })),
    isRevoked: vi.fn().mockResolvedValue(false),
    byId: vi.fn().mockResolvedValue(user),
    forLogin: vi.fn(),
    byEmail: vi.fn(),
    profile: vi.fn(),
    ...overrides,
  };
  const log = vi.fn();
  const agent = request(
    createApp({ router: authRoutes(authService(settings, store)), log }),
  );
  return { store, agent, log };
}
const register = (agent, body) =>
  agent.post("/api/v1/auth/register").send(body);
it.each([customer, partner])(
  "registers authorized $role and serializes only contract fields",
  async (input) => {
    const { agent, store, log } = setup();
    const res = await register(agent, input);
    expect(res.status).toBe(201);
    const data = res.body.data;
    expect(data.user).toEqual({
      id,
      name: "Fixture",
      role: input.role,
      isActive: true,
    });
    expect(Object.keys(data).sort()).toEqual([
      "partnerProfile",
      "token",
      "user",
    ]);
    expect(data.partnerProfile).toEqual(
      input.role === "partner"
        ? {
            id,
            userId: id,
            name: "Fixture",
            vehicleType: "bike",
            isOnline: false,
            isAvailable: false,
            activeOrderId: null,
            lastLocationAt: null,
          }
        : null,
    );
    expect(store.create.mock.calls[0][0].email).toBe("case@example.invalid");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(JSON.stringify(log.mock.calls).includes(data.token)).toBe(false);
    expect(JSON.stringify([res.body, log.mock.calls]).includes(password)).toBe(
      false,
    );
  },
);
it.each([
  { DEMO_MODE: true },
  { NODE_ENV: "production" },
  { MONGO_URI: "mongodb://localhost/other" },
])("enforces closed policy before database access", async (overrides) => {
  const { agent, store } = setup({}, { ...config, ...overrides });
  const res = await register(agent, customer);
  expect(res.status).toBe(403);
  expect(res.body.error.code).toBe("REGISTRATION_CLOSED");
  expect(store.create).not.toHaveBeenCalled();
});
it.each([
  { role: "admin" },
  { role: "invalid" },
  { role: "partner" },
  { vehicleType: "bike" },
  { passwordHash: "redacted" },
  { isActive: true },
  { status: "active" },
  { email: "bad" },
  { name: "a" },
  { password: "short" },
  { email: null },
  { name: undefined },
  { password: "界".repeat(25) },
])("rejects invalid registration %# without insertion", async (patch) => {
  const { agent, store } = setup();
  const r = await register(agent, { ...customer, ...patch });
  expect(r.status).toBe(400);
  expect(r.body.error.code).toBe("VALIDATION_ERROR");
  expect(store.create).not.toHaveBeenCalled();
});
it("enforces bcrypt bytes, independent salts, significant spaces and Unicode", async () => {
  const value = "界".repeat(24);
  const a = await hashPassword(value),
    b = await hashPassword(value);
  expect(a !== b && a.startsWith("$2b$12$")).toBe(true);
  expect(await comparePassword(value, a)).toBe(true);
  expect(await comparePassword(" " + password, b)).toBe(false);
  await expect(hashPassword(value + "a")).rejects.toThrow();
  await expect(comparePassword("short", a)).rejects.toThrow();
  const spaced = " " + password + " ";
  expect(await comparePassword(password, await hashPassword(spaced))).toBe(
    false,
  );
});
it("gives indistinguishable public failures for absent, wrong-password and inactive accounts", async () => {
  const { agent, store, log } = setup();
  const hash = await hashPassword(password);
  for (const found of [
    null,
    { ...user, passwordHash: hash },
    { ...user, isActive: false, passwordHash: hash },
  ]) {
    store.forLogin.mockResolvedValue(found);
    const res = await agent.post("/api/v1/auth/login").send({
      email: customer.email,
      password: found?.isActive === false ? password : password + "x",
    });
    expect(res.status).toBe(401);
    expect(res.body.error).toEqual({
      code: "INVALID_CREDENTIALS",
      message: "Invalid credentials",
      requestId: res.headers["x-request-id"],
    });
  }
  expect(JSON.stringify(log.mock.calls).includes(hash)).toBe(false);
});
it("validates login fields and returns a sanitized database outage", async () => {
  const { agent, store } = setup();
  await agent
    .post("/api/v1/auth/login")
    .send({ ...customer })
    .expect(400);
  expect(store.forLogin).not.toHaveBeenCalled();
  store.forLogin.mockRejectedValue(new DatabaseError("private"));
  const res = await agent
    .post("/api/v1/auth/login")
    .send({ email: customer.email, password });
  expect(res.status).toBe(503);
  expect(res.body.error.code).toBe("SERVICE_UNAVAILABLE");
});
it("reloads current identity, rejects deleted or inactive subjects", async () => {
  const { agent, store } = setup();
  const header =
    "Bearer " + signToken({ id, isActive: true, role: "partner" }, config);
  const res = await agent
    .get("/api/v1/auth/me")
    .set("Authorization", header)
    .expect(200);
  expect(res.body.data).toEqual({
    user: { id, name: "Fixture", role: "customer", isActive: true },
    partnerProfile: null,
  });
  for (const record of [null, { ...user, isActive: false }]) {
    store.byId.mockResolvedValue(record);
    const r = await agent.get("/api/v1/auth/me").set("Authorization", header);
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("INVALID_TOKEN");
  }
  const missing = await agent.get("/api/v1/auth/me");
  expect(missing.status).toBe(401);
  expect(missing.body.error.code).toBe("AUTH_REQUIRED");
});
const now = Math.floor(Date.now() / 1000);
const claims = {
  jti: "00000000-0000-4000-8000-000000000001",
  sub: id,
  iat: now,
  exp: now + 7200,
  iss: env.JWT_ISSUER,
  aud: env.JWT_AUDIENCE,
  role: "customer",
};
it.each([
  { exp: now - 1, iat: now - 7201 },
  { exp: now + 7201 },
  { iss: "foreign" },
  { aud: "foreign" },
  { aud: [env.JWT_AUDIENCE] },
  { iat: now + 50, exp: now + 7250 },
  { sub: "bad" },
  { sub: undefined },
  { exp: undefined },
  { role: "other" },
])("rejects invalid signed claims %#", (patch) => {
  const payload = { ...claims, ...patch };
  for (const key of Object.keys(patch))
    if (payload[key] === undefined) delete payload[key];
  const token = jwt.sign(payload, env.JWT_SECRET, {
    algorithm: "HS256",
  });
  expect(() => verifiedSubject("Bearer " + token, config)).toThrow(
    "INVALID_TOKEN",
  );
});
it("enforces bearer syntax, signature and HS256", () => {
  const good = signToken({ id, isActive: true, role: "customer" }, config);
  expect(verifiedSubject("Bearer " + good, config)).toBe(id);
  const parts = good.split(".");
  parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
  for (const header of [
    "Basic " + good,
    "Bearer  " + good,
    "Bearer invalid",
    "Bearer " + parts.join("."),
    "Bearer " + jwt.sign(claims, "foreign"),
    "Bearer " + jwt.sign(claims, env.JWT_SECRET, { algorithm: "HS384" }),
    "Bearer " + jwt.sign(claims, null, { algorithm: "none" }),
  ])
    expect(() => verifiedSubject(header, config)).toThrow("INVALID_TOKEN");
  expect(() =>
    signToken({ id, role: "customer", isActive: false }, config),
  ).toThrow("INVALID_CREDENTIALS");
});
it("provisions explicitly, never updates or promotes an existing account", async () => {
  const { store } = setup();
  expect(await provisionAccount(store, { ...customer, role: "admin" })).toBe(
    "created",
  );
  store.byEmail.mockResolvedValue(user);
  expect(
    await provisionAccount(store, { ...customer, password: password + "z" }),
  ).toBe("already exists");
  await expect(
    provisionAccount(store, { ...customer, role: "admin" }),
  ).rejects.toThrow("role conflict");
  expect(store.create).toHaveBeenCalledTimes(1);
});
it("rejects invalid provisioning environment or input before connecting", async () => {
  const connect = vi.fn();
  await expect(
    provision({ role: "admin", env: { NODE_ENV: "production" }, connect }),
  ).rejects.toThrow();
  await expect(
    provision({
      role: "customer",
      env,
      input: Readable.from([JSON.stringify({ ...customer, role: "admin" })]),
      connect,
    }),
  ).rejects.toThrow();
  expect(connect).not.toHaveBeenCalled();
});
