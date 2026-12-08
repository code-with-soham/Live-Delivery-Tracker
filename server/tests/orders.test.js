import { it, expect, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { authService } from "../src/auth/service.js";
import { signToken } from "../src/auth/token.js";
import { orderRoutes } from "../src/orders/routes.js";
import { orderService } from "../src/orders/service.js";
import { createBody, cancelBody, listQuery } from "../src/orders/validation.js";
import { fingerprint, isCreateCollision } from "../src/orders/idempotency.js";
import { orderDetail } from "../src/orders/serialization.js";
import { env } from "./fixtures/config.js";
const owner = "a".repeat(24),
  other = "b".repeat(24),
  orderId = "c".repeat(24),
  profile = "d".repeat(24),
  key = "synthetic-order-01";
const at = new Date("2026-01-01T00:00:00Z");
const actor = { userId: owner, role: "customer" };
const input = {
  pickupAddress: "Fixture A",
  dropoffAddress: "Fixture B",
  pickup: { latitude: 12, longitude: 120 },
  dropoff: { latitude: 13, longitude: 121 },
};
const row = {
  _id: orderId,
  customerId: owner,
  pickupAddress: input.pickupAddress,
  dropoffAddress: input.dropoffAddress,
  pickupLocation: { coordinates: [120, 12] },
  dropoffLocation: { coordinates: [121, 13] },
  status: "PENDING",
  statusHistory: [
    { status: "PENDING", timestamp: at, changedBy: owner, assignmentEpoch: 0 },
  ],
  version: 0,
  assignmentEpoch: 0,
  trackingSeq: 0,
  isActiveAssignment: false,
  createdAt: at,
  updatedAt: at,
};
function query(result) {
  const q = { lean: vi.fn(async () => result) };
  for (const method of [
    "session",
    "read",
    "readConcern",
    "hint",
    "limit",
    "skip",
    "sort",
    "maxTimeMS",
  ])
    q[method] = vi.fn(() => q);
  return q;
}
function fixture() {
  const model = {
    create: vi.fn(async ([data]) => [{ ...row, ...data }]),
    findOne: vi.fn(() => query(row)),
    findOneAndUpdate: vi.fn(),
    countDocuments: vi.fn(),
    find: vi.fn(),
  };
  const notify = vi.fn(),
    db = {
      readyState: 1,
      models: {
        Order: model,
        Notification: { create: notify },
        DeliveryPartner: { exists: () => ({ session: async () => null }) },
      },
      transaction: (fn) => fn({}),
    };
  const account = {
    byId: vi.fn(async () => ({
      _id: owner,
      role: "customer",
      name: "Owner",
      isActive: true,
    })),
    isRevoked: vi.fn(async () => false),
  };
  const service = orderService(db);
  const agent = request(
    createApp({
      router: orderRoutes(authService(env, account), service),
      log: () => {},
    }),
  );
  const token = signToken({ id: owner, role: "customer", isActive: true }, env);
  const post = (body, header = key) =>
    agent
      .post("/api/v1/orders")
      .set("Authorization", "Bearer " + token)
      .set("Idempotency-Key", header)
      .send(body);
  return { agent, post, token, service, account, model, db, notify };
}
it("creates a PENDING order from verified identity and serializes the wire fields", async () => {
  const { post, model } = fixture();
  const res = await post({ ...input, pickupAddress: "  Fixture A  " }).expect(
    201,
  );
  expect(res.body.data).toMatchObject({
    ...input,
    id: orderId,
    customerId: owner,
    partnerId: null,
    partner: null,
    version: 0,
    assignmentEpoch: 0,
    trackingSeq: 0,
    status: "PENDING",
    latestLocation: null,
    statusHistory: [
      {
        from: null,
        status: "PENDING",
        note: null,
        changedBy: owner,
        partnerId: null,
        timestamp: expect.any(String),
      },
    ],
  });
  expect(res.body.data.createRequestHash).toBeUndefined();
  expect(res.body.data.createKey).toBeUndefined();
  expect(model.create.mock.calls[0][0][0]).toMatchObject({
    customerId: owner,
    pickupLocation: { type: "Point", coordinates: [120, 12] },
    createKey: key,
    createRequestHash: fingerprint(input),
  });
});
it.each([
  { pickup: { latitude: 120, longitude: 12 } },
  { dropoff: { latitude: 3, longitude: -181 } },
  { pickup: [120, 12] },
  { dropoff: { latitude: NaN, longitude: 0 } },
  { pickup: { latitude: 1, longitude: "1" } },
  { pickup: { latitude: 0, longitude: 0, x: 3 } },
  { pickupAddress: "  " },
  { dropoffAddress: "a".repeat(201) },
  { packageNotes: "a".repeat(301) },
  { packageNotes: null },
  { dropoff: undefined },
  ...[
    "customerId",
    "partnerId",
    "version",
    "status",
    "assignmentEpoch",
    "trackingSeq",
    "statusHistory",
    "isActiveAssignment",
    "createKey",
    "$set",
  ].map((k) => ({ [k]: 1 })),
])("rejects invalid input %#", (patch) => {
  expect(createBody.safeParse({ ...input, ...patch }).success).toBe(false);
});
it("accepts geographic and Unicode length boundaries", () => {
  expect(
    createBody.parse({
      ...input,
      pickup: { longitude: -180, latitude: 90 },
      dropoffAddress: "😀".repeat(200),
      packageNotes: "",
    }).packageNotes,
  ).toBe("");
});
it("hashes semantic values independent of key order and includes all creation fields", () => {
  const base = fingerprint(createBody.parse(input));
  expect(
    fingerprint(
      createBody.parse({
        ...input,
        pickup: { longitude: 120, latitude: 12 },
        pickupAddress: " Fixture A ",
      }),
    ),
  ).toBe(base);
  for (const patch of [
    { pickupAddress: "X" },
    { dropoffAddress: "X" },
    { packageNotes: "" },
    { packageNotes: " " },
    { pickup: { latitude: 12, longitude: 122 } },
    { dropoff: { latitude: 14, longitude: 121 } },
  ])
    expect(fingerprint({ ...input, ...patch })).not.toBe(base);
});
it("rejects missing, short, long and repeated idempotency headers before persistence", async () => {
  const { post, agent, token, model } = fixture();
  await agent
    .post("/api/v1/orders")
    .set("Authorization", "Bearer " + token)
    .send(input)
    .expect(400);
  for (const value of ["short", "X".repeat(81), [key, key]])
    await post(input, value).expect(400);
  expect(model.create).not.toHaveBeenCalled();
});
it("rechecks current role and session on mutation and refuses expired or absent bearers", async () => {
  const { agent, account, post, model } = fixture();
  await agent.post("/api/v1/orders").send(input).expect(401);
  account.isRevoked.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await post(input).expect(401);
  account.byId.mockResolvedValue({
    _id: owner,
    role: "admin",
    isActive: true,
    name: "Admin",
  });
  await post(input).expect(403);
  const old = jwt.sign(
    {
      role: "customer",
      sub: owner,
      iat: 1,
      exp: 7201,
      jti: "00000000-0000-4000-8000-000000000001",
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
    },
    env.JWT_SECRET,
  );
  await agent
    .post("/api/v1/orders")
    .set("Authorization", "Bearer " + old)
    .send(input)
    .expect(401);
  expect(model.create).not.toHaveBeenCalled();
});
it("recovers only the compound create collision and requires a verifiable scoped winner", async () => {
  const { post, model } = fixture();
  const duplicate = {
    code: 11000,
    keyPattern: { customerId: 1, createKey: 1 },
  };
  for (const err of [
    { ...duplicate, keyPattern: { partnerId: 1 } },
    { ...duplicate, keyPattern: { ...duplicate.keyPattern, x: 1 } },
    { code: 11000 },
  ])
    expect(isCreateCollision(err)).toBe(false);
  model.create.mockRejectedValue(duplicate);
  model.findOne.mockReturnValueOnce(
    query({
      ...row,
      status: "CANCELLED",
      version: 1,
      createRequestHash: fingerprint(input),
    }),
  );
  expect((await post(input).expect(201)).body.data.status).toBe("CANCELLED");
  expect(model.findOne.mock.calls[0][0]).toEqual({
    customerId: owner,
    createKey: key,
  });
  model.findOne.mockReturnValueOnce(
    query({ ...row, createRequestHash: "0".repeat(64) }),
  );
  expect((await post(input).expect(409)).body.error.code).toBe(
    "IDEMPOTENCY_CONFLICT",
  );
  model.findOne.mockReturnValueOnce(
    query({ ...row, createRequestHash: "damaged" }),
  );
  await post(input).expect(503);
  model.findOne.mockReturnValueOnce(query(null));
  await post(input).expect(503);
  model.findOne.mockImplementationOnce(() => {
    throw new Error("unreadable winner");
  });
  await post(input).expect(503);
  model.create.mockRejectedValue({
    code: 64,
    hasErrorLabel: (label) => label === "UnknownTransactionCommitResult",
  });
  await post(input).expect(503);
  model.create.mockRejectedValue({ code: 11000, keyPattern: { partnerId: 1 } });
  await post(input).expect(500);
});
it("validates pagination, scopes rows and count identically, and skips out-of-range pages", async () => {
  for (const params of [
    { page: "0" },
    { limit: "101" },
    { page: "1e4" },
    { status: "X" },
    { "status[$ne]": "x" },
    { customerId: other },
    { page: "9007199254740991", limit: "100" },
  ])
    expect(listQuery.safeParse(params).success).toBe(false);
  expect(listQuery.parse({})).toEqual({ page: 1, limit: 20 });
  expect(listQuery.parse({ limit: "100" }).limit).toBe(100);
  const { model, service } = fixture(),
    rows = query([row]);
  model.countDocuments.mockReturnValue({
    hint: () => ({ maxTimeMS: async () => 1 }),
  });
  model.find.mockReturnValue(rows);
  const data = await service.list(actor, {
    page: 1,
    limit: 20,
    status: "PENDING",
  });
  const filter = { customerId: owner, status: "PENDING" };
  expect(model.find.mock.calls[0][0]).toEqual(filter);
  expect(model.countDocuments).toHaveBeenCalledWith(filter);
  expect(rows.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  expect(data.items[0].statusHistory).toBeUndefined();
  expect((await service.list(actor, { page: 2, limit: 20 })).items).toEqual([]);
  expect(model.find).toHaveBeenCalledTimes(1);
});
it("scopes missing and foreign details and cancellations identically", async () => {
  const { service, model } = fixture();
  model.findOne.mockImplementation(() => query(null));
  for (const id of [orderId, other]) {
    await expect(service.detail(actor, id)).rejects.toThrow("NOT_FOUND");
    await expect(
      service.cancel(async () => actor, id, { expectedVersion: 0 }),
    ).rejects.toThrow("NOT_FOUND");
  }
  expect(model.findOne.mock.calls[0][0]).toEqual({
    _id: orderId,
    customerId: owner,
  });
});
it("fences live snapshots by role, epoch, sequence and state", () => {
  const fix = {
    location: { coordinates: [120, 12] },
    accuracy: 5,
    sampleAt: at,
    receivedAt: at,
    assignmentEpoch: 1,
    trackingSeq: 4,
  };
  const active = {
    ...row,
    status: "ACCEPTED",
    isActiveAssignment: true,
    partnerId: profile,
    assignmentEpoch: 1,
    trackingSeq: 4,
    latestLocation: fix,
  };
  for (const a of [actor, { ...actor, role: "admin" }])
    expect(orderDetail(a, active, null).latestLocation).toMatchObject({
      distanceTarget: "PICKUP",
      distanceMeters: 0,
    });
  expect(
    orderDetail(actor, { ...active, status: "IN_TRANSIT" }, null).latestLocation
      .distanceTarget,
  ).toBe("DROPOFF");
  for (const patch of [
    { status: "ASSIGNED" },
    { status: "PENDING" },
    { status: "DELIVERED" },
    { assignmentEpoch: 3 },
    { trackingSeq: 5 },
    { isActiveAssignment: false },
  ])
    expect(
      orderDetail(actor, { ...active, ...patch }, null).latestLocation,
    ).toBeNull();
  const partner = { userId: other, role: "partner", partnerId: profile };
  expect(orderDetail(partner, active, null).latestLocation).toBeNull();
  expect(() =>
    orderDetail({ ...partner, partnerId: orderId }, active, null),
  ).toThrow("NOT_FOUND");
});
it("checks cancellation input, version, ownership, state and reservation before writing", async () => {
  for (const body of [
    {},
    { expectedVersion: -1 },
    { expectedVersion: "0" },
    { expectedVersion: 0, reason: "" },
    { expectedVersion: 0, reason: "x".repeat(301) },
  ])
    expect(cancelBody.safeParse(body).success).toBe(false);
  const { model, service } = fixture();
  for (const [patch, code] of [
    [{ version: 1 }, "VERSION_CONFLICT"],
    [{ customerId: other }, "NOT_FOUND"],
    [{ status: "DELIVERED" }, "INVALID_TRANSITION"],
    [{ status: "ASSIGNED" }, "SERVICE_UNAVAILABLE"],
    [{ isActiveAssignment: true }, "SERVICE_UNAVAILABLE"],
  ]) {
    model.findOne.mockReturnValueOnce(query({ ...row, ...patch }));
    await expect(
      service.cancel(async () => actor, orderId, { expectedVersion: 0 }),
    ).rejects.toThrow(code);
  }
  expect(model.findOneAndUpdate).not.toHaveBeenCalled();
});
it("uses the same transaction for conditional cancellation and its notification", async () => {
  const { model, service, notify } = fixture();
  model.findOneAndUpdate.mockReturnValue(
    query({ ...row, status: "CANCELLED", version: 1, assignmentEpoch: 1 }),
  );
  const result = await service.cancel(async () => actor, orderId, {
    expectedVersion: 0,
    reason: "fixture",
  });
  expect(result.status).toBe("CANCELLED");
  const [filter, update, options] = model.findOneAndUpdate.mock.calls[0];
  expect(filter).toMatchObject({
    customerId: owner,
    status: "PENDING",
    version: 0,
    isActiveAssignment: false,
    partnerId: null,
    assignmentEpoch: 0,
  });
  expect(update.$push.statusHistory).toMatchObject({
    changedBy: owner,
    from: "PENDING",
    status: "CANCELLED",
    note: "fixture",
  });
  expect(update.$inc).toEqual({ version: 1, assignmentEpoch: 1 });
  expect(notify.mock.calls[0][1].session).toBe(options.session);
  model.findOneAndUpdate.mockReturnValue(query(null));
  await expect(
    service.cancel(async () => actor, orderId, { expectedVersion: 0 }),
  ).rejects.toThrow("VERSION_CONFLICT");
  expect(notify).toHaveBeenCalledTimes(1);
});

it("resolves simulated competing create results per customer and key", async () => {
  const { model, service } = fixture();
  const records = new Map(),
    otherActor = { userId: other, role: "customer" };
  model.create.mockImplementation(async ([data]) => {
    const k = data.customerId + data.createKey;
    if (records.has(k))
      throw { code: 11000, keyPattern: { customerId: 1, createKey: 1 } };
    const order = { ...row, ...data };
    records.set(k, order);
    return [order];
  });
  model.findOne.mockImplementation(({ customerId, createKey }) =>
    query(records.get(customerId + createKey)),
  );
  const calls = [
    service.create(async () => actor, key, input),
    service.create(async () => actor, key, input),
    service.create(async () => actor, key, { ...input, packageNotes: "other" }),
    service.create(async () => otherActor, key, input),
  ];
  const results = await Promise.allSettled(calls);
  expect(results.map((r) => r.status)).toEqual([
    "fulfilled",
    "fulfilled",
    "rejected",
    "fulfilled",
  ]);
  expect(results[2].reason.code).toBe("IDEMPOTENCY_CONFLICT");
  expect(results[3].value.customerId).toBe(other);
  expect(records.size).toBe(2);
});
it("returns one conditional cancellation when two synthetic writes contend", async () => {
  const { model, service, notify } = fixture();
  let writes = 0;
  model.findOneAndUpdate.mockImplementation(() =>
    query(
      writes++ === 0
        ? { ...row, status: "CANCELLED", version: 1, assignmentEpoch: 1 }
        : null,
    ),
  );
  const run = () =>
    service.cancel(async () => actor, orderId, { expectedVersion: 0 });
  const both = await Promise.allSettled([run(), run()]);
  expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(both.find((r) => r.status === "rejected").reason.code).toBe(
    "VERSION_CONFLICT",
  );
  expect(notify).toHaveBeenCalledTimes(1);
});

it("rechecks authorization on transaction retry and fails closed on a reverse reservation", async () => {
  const { db, service, model, notify } = fixture();
  const admin = { userId: other, role: "admin" };
  const refresh = vi
    .fn()
    .mockResolvedValueOnce(admin)
    .mockRejectedValueOnce(new Error("INVALID_TOKEN"));
  db.transaction = async (fn) => {
    await fn({});
    return fn({});
  };
  model.findOneAndUpdate.mockReturnValue(
    query({ ...row, status: "CANCELLED", version: 1, assignmentEpoch: 1 }),
  );
  await expect(
    service.cancel(refresh, orderId, { expectedVersion: 0 }),
  ).rejects.toThrow("INVALID_TOKEN");
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(
    model.findOneAndUpdate.mock.calls[0][1].$push.statusHistory.changedBy,
  ).toBe(other);
  db.models.DeliveryPartner.exists = () => ({
    session: async () => ({ _id: profile }),
  });
  await expect(
    service.cancel(async () => actor, orderId, { expectedVersion: 0 }),
  ).rejects.toThrow("SERVICE_UNAVAILABLE");
  expect(notify).toHaveBeenCalledTimes(1);
});
it("propagates notification failure to the transaction without publishing staged changes", async () => {
  const { db, service, model, notify } = fixture();
  let committed = row;
  const staged = {
    ...row,
    status: "CANCELLED",
    version: 1,
    assignmentEpoch: 1,
  };
  db.transaction = async (fn) => {
    const result = await fn({});
    committed = staged;
    return result;
  };
  model.findOneAndUpdate.mockReturnValue(query(staged));
  notify.mockRejectedValue(new Error("collision"));
  await expect(
    service.cancel(async () => actor, orderId, { expectedVersion: 0 }),
  ).rejects.toThrow("collision");
  expect(committed).toBe(row);
  expect(model.findOneAndUpdate.mock.calls[0][1].$inc).not.toHaveProperty(
    "trackingSeq",
  );
});
