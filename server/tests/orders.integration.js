import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import api from "../../docs/contracts/openapi.json" with { type: "json" };
import { customerListIndex } from "../src/orders/service.js";
import { startServer } from "../src/server.js";
import { developmentConnection, disconnectDatabase } from "../src/config/db.js";
import { initializeIndexes, verifyIndexes } from "../src/config/indexes.js";
import { modelsFor } from "../src/models/index.js";
import { accountStore } from "../src/auth/accounts.js";
import { provisionAccount } from "../src/auth/service.js";

const prefix = "d8_" + randomUUID().replaceAll("-", "") + "_";
const created = [],
  logs = [],
  samples = [];
const password = randomBytes(24).toString("hex");
const key = randomUUID(),
  conflictingKey = randomUUID();
const body = {
  pickupAddress: "Synthetic pickup",
  dropoffAddress: "Synthetic dropoff",
  pickup: { latitude: 12, longitude: 120 },
  dropoff: { latitude: 13, longitude: 121 },
  packageNotes: "Synthetic package",
};
let db,
  runtime,
  stage = "development replica set";
try {
  db = await developmentConnection();
  const models = modelsFor(db, prefix);
  const { Order, DeliveryPartner, Notification, RevokedSession, User } = models;
  const targets = {
    Order,
    DeliveryPartner,
    Notification,
    RevokedSession,
    User,
  };
  for (const model of Object.values(targets)) {
    const name = model.collection.name;
    assert.ok(name.startsWith(prefix));
    await db.db.createCollection(name);
    created.push(name);
  }
  await initializeIndexes(targets);
  stage = "loopback startup and authentication";
  runtime = await startServer({
    env: { ...process.env, DEMO_MODE: "true" },
    connect: async () => db,
    verify: () => verifyIndexes(targets),
    disconnect: async () => {},
    log: (e) => logs.push(e),
  });
  const base = "http://127.0.0.1:" + runtime.server.address().port + "/api/v1";
  async function call(method, path, token, payload, createKey) {
    const headers = {};
    if (token) headers.Authorization = "Bearer " + token;
    if (payload !== undefined) headers["Content-Type"] = "application/json";
    if (createKey) headers["Idempotency-Key"] = createKey;
    const r = await fetch(base + path, {
      method,
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000),
    });
    return { status: r.status, ...(await r.json()) };
  }
  const store = accountStore(db);
  async function login(label, role) {
    const email = label + "@example.invalid";
    await provisionAccount(store, {
      email,
      password,
      name: "Synthetic " + label,
      role,
      ...(role === "partner" ? { vehicleType: "bike" } : {}),
    });
    const result = await call("POST", "/auth/login", null, { email, password });
    assert.equal(result.status, 200);
    return result.data;
  }
  const a = await login("first", "customer"),
    b = await login("second", "customer"),
    admin = await login("ops", "admin"),
    partner = await login("current", "partner"),
    former = await login("former", "partner");
  const create = (account, k, payload = body) =>
    call("POST", "/orders", account.token, payload, k);
  const detail = (account, id) => call("GET", "/orders/" + id, account.token);
  const cancel = (account, id, expectedVersion = 0) =>
    call("PATCH", "/orders/" + id + "/cancel", account.token, {
      expectedVersion,
      reason: "Synthetic reason",
    });
  function sample(path, method, res) {
    const { status, ...envelope } = res;
    const schema =
      api.paths[path][method].responses[status].content["application/json"]
        .schema;
    samples.push({
      schema: { ...schema, $defs: api.components.schemas },
      envelope,
    });
  }
  stage = "concurrent identical create";
  const same = await Promise.all(
    Array.from({ length: 4 }, () => create(a, key)),
  );
  assert.deepEqual(
    same.map((r) => r.status),
    [201, 201, 201, 201],
  );
  assert.equal(new Set(same.map((r) => r.data.id)).size, 1);
  const id = same[0].data.id;
  sample("/orders", "post", same[0]);
  const saved = await Order.findById(id).lean();
  assert.deepEqual(saved.pickupLocation, {
    type: "Point",
    coordinates: [120, 12],
  });
  assert.deepEqual(saved.dropoffLocation.coordinates, [121, 13]);
  assert.equal(String(saved.customerId), a.user.id);
  assert.equal(saved.version, 0);
  assert.equal(saved.assignmentEpoch, 0);
  assert.equal(saved.trackingSeq, 0);
  assert.equal(saved.isActiveAssignment, false);
  assert.equal(saved.statusHistory.length, 1);
  assert.equal(saved.statusHistory[0].operation, "create");
  assert.equal(saved.status, "PENDING");
  assert.equal(
    await Order.countDocuments({ customerId: a.user.id, createKey: key }),
    1,
  );
  assert.equal(await Notification.countDocuments(), 0);
  console.log(
    "PASS identical create: 4 x 201, 1 order, 1 initial history entry, 0 notifications",
  );
  stage = "concurrent conflicting create";
  const variants = [body, { ...body, packageNotes: "Alternative fixture" }];
  const conflicting = await Promise.all(
    variants.map((payload) => create(a, conflictingKey, payload)),
  );
  assert.deepEqual(conflicting.map((r) => r.status).sort(), [201, 409]);
  assert.equal(
    conflicting.find((r) => !r.ok).error.code,
    "IDEMPOTENCY_CONFLICT",
  );
  const winner = await Order.findOne({
    customerId: a.user.id,
    createKey: conflictingKey,
  }).lean();
  assert.equal(
    winner.packageNotes,
    variants[conflicting.findIndex((r) => r.ok)].packageNotes,
  );
  assert.equal(
    await Order.countDocuments({
      customerId: a.user.id,
      createKey: conflictingKey,
    }),
    1,
  );
  const independent = await create(b, key);
  assert.equal(independent.status, 201);
  assert.notEqual(independent.data.id, id);
  assert.equal(await Order.countDocuments({ createKey: key }), 2);
  console.log(
    "PASS conflicting create: 201 + 409, 1 winner; shared key across customers: 2 orders",
  );
  stage = "list, sort and detail disclosure";
  const tied = new Date();
  await Order.collection.updateMany(
    { customerId: saved.customerId },
    { $set: { createdAt: tied } },
  );
  const first = await call(
    "GET",
    "/orders/my?page=1&limit=1&status=PENDING",
    a.token,
  );
  const second = await call(
    "GET",
    "/orders/my?page=2&limit=1&status=PENDING",
    a.token,
  );
  sample("/orders/my", "get", first);
  assert.equal(first.data.total, 2);
  assert.equal(second.data.total, 2);
  assert.ok(first.data.items[0].id > second.data.items[0].id);
  assert.equal(first.data.items[0].customerId, a.user.id);
  const own = await call("GET", "/orders/my", b.token);
  assert.deepEqual(
    own.data.items.map((o) => o.id),
    [independent.data.id],
  );
  assert.equal(own.data.total, 1);
  const empty = await call("GET", "/orders/my?status=FAILED", a.token);
  assert.deepEqual(empty.data, { items: [], page: 1, limit: 20, total: 0 });
  const mine = await detail(a, id);
  assert.equal(mine.status, 200);
  assert.equal(mine.data.latestLocation, null);
  sample("/orders/{id}", "get", mine);
  assert.equal((await detail(admin, id)).status, 200);
  for (const action of [detail, cancel]) {
    for (const target of [id, admin.user.id]) {
      const res = await action(b, target);
      assert.equal(res.status, 404);
      assert.deepEqual(res.error, {
        requestId: res.error.requestId,
        code: "NOT_FOUND",
        message: "Not found",
      });
    }
  }
  const plan = await Order.find({ customerId: saved.customerId })
    .hint(customerListIndex)
    .sort({ createdAt: -1, _id: -1 })
    .limit(1)
    .explain("executionStats");
  const winningPlan = JSON.stringify(plan.queryPlanner.winningPlan);
  assert.ok(winningPlan.includes("customerId_1_createdAt_-1"));
  console.log(
    "PASS list and privacy: customerId_1_createdAt_-1; sort stage: " +
      winningPlan.includes('"SORT"'),
  );
  stage = "concurrent cancellation";
  const outcomes = await Promise.all([
    cancel(a, id),
    cancel(a, id),
    cancel(admin, id),
  ]);
  assert.deepEqual(outcomes.map((r) => r.status).sort(), [200, 409, 409]);
  assert.ok(
    outcomes
      .filter((r) => !r.ok)
      .every((r) => r.error.code === "VERSION_CONFLICT"),
  );
  sample(
    "/orders/{id}/cancel",
    "patch",
    outcomes.find((r) => r.ok),
  );
  const final = await detail(a, id);
  assert.equal(final.data.status, "CANCELLED");
  assert.equal(final.data.version, 1);
  assert.equal(final.data.assignmentEpoch, 1);
  assert.equal(final.data.statusHistory.length, 2);
  assert.equal(final.data.statusHistory[1].note, "Synthetic reason");
  assert.equal(final.data.latestLocation, null);
  assert.equal(
    await Notification.countDocuments({
      orderId: id,
      userId: a.user.id,
      type: "DELIVERY_CANCELLED",
      version: 1,
    }),
    1,
  );
  assert.equal((await cancel(a, id, 1)).error.code, "INVALID_TRANSITION");
  const replay = await create(a, key);
  assert.equal(replay.status, 201);
  assert.deepEqual(replay.data, final.data);
  console.log(
    "PASS cancellation: 200 + 409 + 409, 1 transition, 1 customer notification; replay 201 CANCELLED v1",
  );
  stage = "rollback on notification failure";
  const rollbackId = independent.data.id;
  await Notification.create({
    orderId: rollbackId,
    userId: b.user.id,
    version: 1,
    type: "DELIVERY_CANCELLED",
    message: "Synthetic collision",
  });
  assert.equal((await cancel(b, rollbackId)).status, 500);
  const intact = await Order.findById(rollbackId).lean();
  assert.equal(intact.status, "PENDING");
  assert.equal(intact.version, 0);
  assert.equal(intact.statusHistory.length, 1);
  console.log(
    "PASS notification constraint failure rolled back the cancellation",
  );
  const adminCase = await create(b, randomUUID());
  assert.equal(adminCase.status, 201);
  const byAdmin = await cancel(admin, adminCase.data.id);
  assert.equal(byAdmin.status, 200);
  assert.equal(byAdmin.data.statusHistory.at(-1).changedBy, admin.user.id);
  assert.equal(
    await Notification.countDocuments({
      userId: b.user.id,
      orderId: adminCase.data.id,
    }),
    1,
  );
  stage = "partner detail and reserved-state privacy";
  const p = partner.partnerProfile.id;
  const baseEntry = {
    from: "PENDING",
    status: "ASSIGNED",
    operation: "assign",
    partnerId: p,
    assignmentEpoch: 3,
    timestamp: tied,
  };
  const previous = {
    ...baseEntry,
    partnerId: former.partnerProfile.id,
    assignmentEpoch: 1,
  };
  const released = {
    ...previous,
    from: "ASSIGNED",
    status: "PENDING",
    operation: "reject",
  };
  await db.transaction(async (session) => {
    await DeliveryPartner.updateOne(
      { _id: p },
      { $set: { activeOrderId: winner._id } },
      { session },
    );
    await Order.updateOne(
      { _id: winner._id },
      {
        $set: {
          status: "ACCEPTED",
          version: 4,
          isActiveAssignment: true,
          partnerId: p,
          assignmentEpoch: 3,
          trackingSeq: 1,
          latestLocation: {
            location: saved.pickupLocation,
            accuracy: 2,
            sampleAt: tied,
            receivedAt: tied,
            assignmentEpoch: 3,
            trackingSeq: 1,
          },
        },
        $push: {
          statusHistory: {
            $each: [
              previous,
              released,
              baseEntry,
              {
                ...baseEntry,
                from: "ASSIGNED",
                status: "ACCEPTED",
                operation: "status",
              },
            ],
          },
        },
      },
      { session },
    );
  });
  const active = await detail(a, winner._id);
  sample("/orders/{id}", "get", active);
  assert.deepEqual(active.data.partner, {
    name: "Synthetic current",
    vehicleType: "bike",
  });
  assert.equal(active.data.latestLocation.distanceMeters, 0);
  const theirs = await detail(partner, winner._id);
  assert.equal(theirs.status, 200);
  assert.equal(theirs.data.latestLocation, null);
  assert.ok(!JSON.stringify(theirs.data).includes(former.partnerProfile.id));
  assert.equal((await detail(former, winner._id)).status, 404);
  assert.equal((await cancel(admin, winner._id, 4)).status, 503);
  const reserved = await Order.findById(winner._id).lean();
  assert.equal(reserved.status, "ACCEPTED");
  assert.equal(reserved.version, 4);
  assert.equal(reserved.latestLocation.assignmentEpoch, 3);
  assert.equal(
    String((await DeliveryPartner.findById(p)).activeOrderId),
    String(winner._id),
  );
  // Simulate an inconsistent reservation only in this run-owned fixture.
  await DeliveryPartner.updateOne({ _id: p }, { $unset: { activeOrderId: 1 } });
  assert.equal((await detail(partner, winner._id)).status, 404);
  stage = "session revocation and log privacy";
  assert.equal((await call("POST", "/auth/logout", a.token)).status, 200);
  assert.equal((await detail(a, id)).status, 401);
  assert.equal((await create(a, key)).status, 401);
  const records = JSON.stringify(logs);
  for (const secret of [
    password,
    key,
    conflictingKey,
    a.token,
    b.token,
    body.pickupAddress,
    body.dropoffAddress,
    saved.createRequestHash,
    "@example.invalid",
    process.env.MONGO_URI,
  ])
    assert.ok(!records.includes(secret));
  assert.ok(
    logs.every((e) =>
      Object.keys(e).every((k) =>
        [
          "event",
          "port",
          "requestId",
          "method",
          "route",
          "status",
          "outcome",
          "durationMs",
          "code",
          "securityEvent",
        ].includes(k),
      ),
    ),
  );
  console.log(
    "PASS current-partner projection, former-partner denial, reserved-state guard, revoked session and sanitized logs",
  );
  stage = "OpenAPI validation of live responses";
  const check = `$ErrorActionPreference='Stop'
 $cases=[Console]::In.ReadToEnd() | ConvertFrom-Json -AsHashtable -Depth 80
 foreach ($case in $cases) {
  $schema=ConvertTo-Json -InputObject $case.schema -Depth 80 -Compress
  $json=ConvertTo-Json -InputObject $case.envelope -Depth 80 -Compress
  if (!(Test-Json -Json $json -Schema $schema -ErrorAction SilentlyContinue)) {exit 1}
 }`;
  const checked = spawnSync("pwsh", ["-NoProfile", "-Command", check], {
    input: JSON.stringify(samples).replaceAll(
      "#/components/schemas/",
      "#/$defs/",
    ),
    stdio: ["pipe", "ignore", "ignore"],
    timeout: 20000,
    windowsHide: true,
  });
  assert.equal(checked.status, 0);
  console.log(
    "PASS " +
      samples.length +
      " live responses validated against approved OpenAPI schemas",
  );
  console.log(
    "PASS final run-owned counts: " +
      (await Order.countDocuments()) +
      " orders, " +
      (await Notification.countDocuments()) +
      " notification rows including the injected constraint fixture",
  );
} catch (error) {
  console.error(
    "FAIL order integration at " +
      stage +
      " (" +
      (error.code === "ERR_ASSERTION" ? "assertion" : error.name) +
      ")",
  );
  process.exitCode = 1;
} finally {
  try {
    await runtime?.shutdown();
    for (const name of created) await db.db.dropCollection(name);
    if (created.length) {
      const left = await db.db
        .listCollections({}, { nameOnly: true })
        .toArray();
      assert.ok(left.every((o) => !created.includes(o.name)));
      console.log(
        "PASS cleanup confirmed for " +
          created.length +
          " run-owned collections",
      );
    }
  } catch {
    console.error("FAIL cleanup for run prefix " + prefix);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
