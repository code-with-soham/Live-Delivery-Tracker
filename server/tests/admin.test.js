import { authService } from "../src/auth/service.js";
import { signToken } from "../src/auth/token.js";
import { env } from "./fixtures/config.js";
import request from "supertest";
import { it, expect, vi } from "vitest";
import { createApp } from "../src/app.js";
import { adminRoutes } from "../src/admin/routes.js";
import { adminService } from "../src/admin/service.js";
import machine from "../../docs/contracts/state-machine.json" with { type: "json" };

const id = "1".repeat(24),
  at = new Date("2026-12-08T00:00:00Z");
function fixture(role = "admin") {
  const row = {
    _id: id,
    customerId: id,
    createdAt: at,
    updatedAt: at,
    status: "PENDING",
    version: 0,
    assignmentEpoch: 0,
    pickupAddress: "A",
    dropoffAddress: "B",
    latestLocation: {},
    createKey: "private",
    packageNotes: "private",
    statusHistory: [],
  };
  const cursor = {
    sort: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    maxTimeMS: vi.fn().mockReturnThis(),
    lean: vi.fn(async () => [row]),
  };
  const Order = {
    aggregate: vi.fn(() => ({
      option: async () => [
        { _id: "PENDING", count: 2 },
        { _id: "DELIVERED", count: 1 },
      ],
    })),
    find: vi.fn(() => cursor),
  };
  const db = { readyState: 1, models: { Order } };
  const auth = {
    me: vi.fn(async () => ({
      user: { id, role },
      partnerProfile: role === "partner" ? { id } : null,
    })),
  };
  const agent = request(
    createApp({ log: () => {}, router: adminRoutes(auth, adminService(db)) }),
  );
  return {
    db,
    Order,
    cursor,
    auth,
    get: (path = "orders") =>
      agent.get("/api/v1/admin/" + path).set("Authorization", "Bearer fixture"),
  };
}
it("returns global zero-filled counts, a filtered total, stable ties and only summary fields", async () => {
  const { Order, cursor, get } = fixture();
  const {
    body: { data },
  } = await get("orders?status=PENDING&page=2&limit=1")
    .expect("Cache-Control", "no-store")
    .expect(200);
  expect(Object.keys(data.stats)).toEqual(machine.states);
  expect(data.stats).toMatchObject({ PENDING: 2, FAILED: 0, DELIVERED: 1 });
  expect(data.orders).toMatchObject({ page: 2, limit: 1, total: 2 });
  expect(Object.keys(data.orders.items[0]).sort()).toEqual(
    [
      "id",
      "customerId",
      "partnerId",
      "pickupAddress",
      "dropoffAddress",
      "status",
      "version",
      "assignmentEpoch",
      "createdAt",
      "updatedAt",
    ].sort(),
  );
  expect(Order.find.mock.calls[0][0]).toEqual({ status: "PENDING" });
  expect(cursor.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  expect(cursor.skip).toHaveBeenCalledWith(1);
  expect(cursor.limit).toHaveBeenCalledWith(1);
  expect(cursor.maxTimeMS).toHaveBeenCalledWith(5000);
});
it("supports defaults and max limit and skips empty pages", async () => {
  const { get, Order } = fixture();
  expect((await get().expect(200)).body.data.orders).toMatchObject({
    page: 1,
    limit: 20,
    total: 3,
  });
  expect(
    (await get("orders?limit=100&page=3").expect(200)).body.data.orders.items,
  ).toEqual([]);
  expect(
    (await get("orders?status=FAILED").expect(200)).body.data.orders.total,
  ).toBe(0);
  expect(Order.find).toHaveBeenCalledTimes(1);
});
it.each(["customer", "partner"])(
  "denies the current %s role on every admin list before query validation",
  async (role) => {
    const { get, Order } = fixture(role);
    for (const path of ["orders", "users", "partners"])
      await get(path + "?unknown=1")
        .expect("Cache-Control", "no-store")
        .expect(403);
    expect(Order.aggregate).not.toHaveBeenCalled();
  },
);
it.each([
  "orders?sort=status",
  "orders?status=UNKNOWN",
  "orders?status[$ne]=PENDING",
  "orders?page=0",
  "orders?limit=101",
  "orders?limit=1&limit=2",
  "orders?userId=x",
  "orders?page=9007199254740991",
  "orders?status=PENDING&status=DELIVERED",
  "users?role=root",
  "partners?role=admin",
])("rejects %s before persistence", async (path) => {
  const { get, Order } = fixture();
  await get(path).expect(400);
  expect(Order.aggregate).not.toHaveBeenCalled();
});
it("fails closed when the database is unavailable", async () => {
  const { get, db } = fixture();
  db.readyState = 0;
  for (const path of ["orders", "users", "partners"])
    await get(path).expect(503);
});

it("rejects absent and revoked tokens before admin reads", async () => {
  const store = {
    isRevoked: vi.fn(async () => true),
    byId: vi.fn(async () => ({ _id: id, role: "admin", isActive: true })),
  };
  const agent = request(
    createApp({
      router: adminRoutes(
        authService(env, store),
        adminService({ readyState: 0 }),
      ),
      log: () => {},
    }),
  );
  const token = signToken({ id, role: "admin", isActive: true }, env);
  await agent.get("/api/v1/admin/orders").expect(401);
  await agent
    .get("/api/v1/admin/orders")
    .set("Authorization", "Bearer " + token)
    .expect(401);
  expect(store.isRevoked).toHaveBeenCalled();
});
