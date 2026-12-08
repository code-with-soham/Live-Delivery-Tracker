import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import machine from "../../docs/contracts/state-machine.json" with { type: "json" };
import { summaryFields } from "../src/orders/serialization.js";

// Invoked only within the existing order suite's run-owned collection lifecycle.
export async function verifyLifecycle({
  Order,
  Notification,
  admin,
  partner,
  customer,
  call,
  sample,
  saved,
  id,
  rollbackId,
  tied,
}) {
  const committed = await Order.findById(id).lean();
  assert.deepEqual(committed.statusHistory[0], saved.statusHistory[0]);
  assert.equal(
    committed.statusHistory.filter((h) => h.operation === "cancel").length,
    1,
  );
  assert.equal(committed.trackingSeq, saved.trackingSeq);
  assert.equal(await Notification.countDocuments({ orderId: id }), 1);
  const intact = await Order.findById(rollbackId).lean();
  assert.equal(intact.assignmentEpoch, 0);
  assert.equal(intact.trackingSeq, 0);
  assert.equal(await Notification.countDocuments({ orderId: rollbackId }), 1);
  const read = async (path, token = admin.token, status = 200) => {
    const res = await call("GET", "/admin/" + path, token);
    assert.equal(res.status, status);
    sample("/admin/" + path.split("?")[0], "get", res);
    return res.data;
  };
  for (const path of ["orders", "users", "partners"]) {
    await read(path, null, 401);
    await read(path, customer.token, 403);
    await read(path, partner.token, 403);
  }
  const initial = await read("orders");
  assert.equal(initial.stats.FAILED, 0);
  assert.equal(initial.orders.total, 4);
  assert.deepEqual((await read("orders?status=FAILED")).orders.items, []);
  // Read-only state projections. These fixtures never invoke a reservation operation.
  const docs = machine.states.map((status) => {
    const reserved = machine.reserved.includes(status);
    return {
      ...saved,
      _id: new Types.ObjectId(),
      createKey: randomUUID(),
      createdAt: tied,
      updatedAt: tied,
      status,
      isActiveAssignment: reserved,
      partnerId: reserved ? new Types.ObjectId() : null,
      assignmentEpoch: reserved ? 1 : 0,
      offerExpiresAt:
        status === "ASSIGNED" ? new Date(tied.getTime() + 120000) : null,
    };
  });
  await Order.insertMany(docs, { timestamps: false });
  const all = await read("orders");
  assert.equal(all.orders.total, 13);
  const sorted = await Order.find({}, "_id")
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  assert.deepEqual(
    all.orders.items.map((x) => x.id),
    sorted.map((r) => String(r._id)),
  );
  for (const status of machine.states) {
    const actual = await Order.countDocuments({ status });
    const page = await read("orders?status=" + status + "&limit=1");
    assert.equal(page.orders.total, actual);
    assert.equal(page.orders.items.length, 1);
    assert.equal(page.orders.items[0].status, status);
    assert.deepEqual(page.stats, all.stats);
    assert.equal(page.stats[status], actual);
  }
  const second = await read("orders?limit=2&page=2");
  assert.deepEqual(second.orders.items, all.orders.items.slice(2, 4));
  assert.deepEqual((await read("orders?page=2&limit=100")).orders.items, []);
  await read("orders?status=unknown", admin.token, 400);
  const users = await read("users?role=partner");
  assert.equal(users.total, 2);
  assert.ok(
    users.items.every(
      (u) => u.role === "partner" && !Object.hasOwn(u, "email"),
    ),
  );
  const profiles = await read("partners");
  assert.equal(profiles.total, 2);
  assert.ok(profiles.items.every((p) => !Object.hasOwn(p, "location")));
  for (const filter of [{ status: "PENDING" }, {}]) {
    const plan = await Order.find(filter, summaryFields)
      .sort({ createdAt: -1, _id: -1 })
      .limit(20)
      .maxTimeMS(5000)
      .explain("executionStats");
    const winning = JSON.stringify(plan.queryPlanner.winningPlan);
    console.log(
      "PLAN",
      filter.status ?? "all",
      "status index",
      winning.includes("status_1_createdAt_-1"),
      "scan",
      winning.includes("COLLSCAN"),
      "sort",
      winning.includes('"SORT"'),
      "examined",
      plan.executionStats.totalDocsExamined,
    );
  }
  assert.equal((await call("POST", "/auth/logout", admin.token)).status, 200);
  for (const path of ["orders", "users", "partners"])
    await read(path, admin.token, 401);
  console.log(
    "PASS all nine states, global counts, filtered pages, safe user and partner lists, denied roles and revoked admin, intact rollback and single cancellation",
  );
}
