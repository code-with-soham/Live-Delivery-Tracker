import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { developmentConnection, disconnectDatabase } from "../src/config/db.js";
import { modelsFor } from "../src/models/index.js";
import { initializeIndexes, verifyIndexes } from "../src/config/indexes.js";
import { accountStore } from "../src/auth/accounts.js";
import { provisionAccount } from "../src/auth/service.js";
import { startServer } from "../src/server.js";
import { dispatchEligible } from "../src/gps/policy.js";
import { validateResponses } from "./fixtures/openapi.js";
import api from "../../docs/contracts/openapi.json" with { type: "json" };

const prefix = "d9_" + randomUUID().replaceAll("-", "") + "_";
const created = [],
  logs = [],
  samples = [];
const password = randomBytes(24).toString("hex");
const email = "idle@example.invalid";
let db,
  models,
  runtime,
  token,
  stage = "isolated startup",
  time = Date.now();
const fix = (timestamp = time) => ({
  latitude: 17.234561,
  longitude: 97.234562,
  accuracy: 12,
  timestamp,
});
async function start(initial) {
  db = await developmentConnection();
  models = modelsFor(db, prefix);
  if (initial) {
    for (const model of Object.values(models)) {
      const name = model.collection.name;
      assert.ok(name.startsWith(prefix));
      assert.equal(await db.db.listCollections({ name }).hasNext(), false);
      await db.db.createCollection(name);
      created.push(name);
    }
    await initializeIndexes(models);
  }
  runtime = await startServer({
    env: { ...process.env, DEMO_MODE: "true" },
    gpsNow: () => time,
    connect: async () => db,
    verify: () => verifyIndexes(models),
    disconnect: async () => {},
    log: (e) => logs.push(e),
  });
}
async function call(method, path, body) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(
    "http://127.0.0.1:" + runtime.server.address().port + "/api/v1" + path,
    {
      method,
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    },
  );
  const envelope = await response.json();
  assert.equal(response.headers.get("cache-control"), "no-store");
  if (path !== "/auth/login" && path !== "/auth/logout") {
    const schema =
      api.paths[path][method.toLowerCase()].responses[response.status].content[
        "application/json"
      ].schema;
    samples.push({
      schema: { ...schema, $defs: api.components.schemas },
      envelope,
    });
  }
  return { status: response.status, ...envelope };
}
const me = () => call("GET", "/auth/me");
const availability = (body) => call("PATCH", "/partners/availability", body);
const online = () =>
  availability({ isOnline: true, consent: true, fix: fix() });
const offline = () => availability({ isOnline: false });
const idle = (sample = fix()) =>
  call("POST", "/partners/location/idle", sample);

try {
  await start(true);
  stage = "private partner and controls";
  const store = accountStore(db);
  await provisionAccount(store, {
    role: "partner",
    email,
    password,
    name: "Fixture Partner",
    vehicleType: "bike",
  });
  const login = await call("POST", "/auth/login", { email, password });
  assert.equal(login.status, 200);
  token = login.data.token;
  const partnerId = login.data.partnerProfile.id;
  const read = () => models.DeliveryPartner.findById(partnerId).lean();
  const initial = await read();
  assert.equal(initial.consentAt, undefined);
  assert.equal(initial.location, undefined);
  assert.deepEqual((await me()).data.partnerProfile, login.data.partnerProfile);
  assert.equal((await idle()).status, 403);
  assert.equal(
    (await availability({ isOnline: true, fix: fix() })).status,
    400,
  );
  assert.equal(
    (await availability({ isOnline: false, userId: partnerId })).status,
    400,
  );
  const point = { type: "Point", coordinates: [0, 0] };
  const control = await models.Order.create({
    customerId: initial.userId,
    pickupAddress: "Synthetic A",
    dropoffAddress: "Synthetic B",
    pickupLocation: point,
    dropoffLocation: point,
    createKey: randomUUID(),
    createRequestHash: "fixture",
    statusHistory: [
      {
        status: "PENDING",
        assignmentEpoch: 0,
        operation: "create",
        timestamp: new Date(),
      },
    ],
  });
  const before = await models.Order.findById(control._id).lean();
  stage = "consented online and persisted fields";
  const started = await online();
  assert.equal(started.status, 200);
  assert.equal(started.data.isAvailable, true);
  const first = await read();
  assert.ok(dispatchEligible(first, time));
  assert.deepEqual(first.location.coordinates, [
    fix().longitude,
    fix().latitude,
  ]);
  assert.equal(first.lastAccuracyMeters, 12);
  assert.equal(first.lastGpsAcceptedAt.getTime(), time);
  assert.equal(first.consentAt.getTime(), time);
  assert.equal(first.lastSampleAt.getTime(), time);
  time += 2499;
  assert.equal((await idle()).status, 429);
  time++;
  const ack = await idle(fix(time - 100));
  assert.equal(ack.status, 200);
  assert.deepEqual(ack.data, {
    receivedAt: new Date(time).toISOString(),
    trackingSeq: null,
  });
  const accepted = await read();
  assert.equal(accepted.lastSampleAt.getTime(), time - 100);
  assert.equal(accepted.lastLocationAt.getTime(), time);
  assert.equal(
    (await me()).data.partnerProfile.lastLocationAt,
    ack.data.receivedAt,
  );
  assert.equal((await online()).status, 429);
  console.log(
    "PASS own profile, consent, GeoJSON, 2499 ms rejected and 2500 ms accepted",
  );
  stage = "listener and connection restart";
  await runtime.shutdown();
  await disconnectDatabase();
  await start(false);
  time += 2499;
  assert.equal((await idle()).status, 429);
  time++;
  assert.equal(
    (await idle(fix(accepted.lastSampleAt.getTime() - 1))).error.code,
    "STALE_SAMPLE",
  );
  assert.equal(
    (await idle(fix(accepted.lastSampleAt.getTime()))).error.code,
    "STALE_SAMPLE",
  );
  assert.equal((await idle(fix(time + 10001))).error.code, "INVALID_TIMESTAMP");
  assert.equal(
    (await idle({ ...fix(), accuracy: 251 })).error.code,
    "POOR_ACCURACY",
  );
  assert.deepEqual(await read(), accepted);
  assert.equal((await online()).status, 200);
  assert.equal((await read()).consentAt.getTime(), first.consentAt.getTime());
  console.log(
    "PASS restart floor, rejected samples preserved all fields, repeat online retained consent",
  );
  stage = "simultaneous competing fixes";
  time += 3000;
  const outcomes = await Promise.all([idle(fix(time - 1)), idle(fix(time))]);
  const winner = outcomes.findIndex((r) => r.status === 200);
  assert.equal(outcomes.filter((r) => r.status === 200).length, 1);
  const rejected = outcomes[1 - winner];
  assert.ok(["RATE_LIMITED", "STALE_SAMPLE"].includes(rejected.error.code));
  const committed = await read();
  assert.equal(committed.lastSampleAt.getTime(), time - 1 + winner);
  assert.equal(committed.lastLocationAt.getTime(), time);
  assert.equal(committed.lastGpsAcceptedAt.getTime(), time);
  console.log(
    "PASS competing fixes: 200 and " +
      rejected.status +
      " " +
      rejected.error.code +
      ", one winner",
  );
  stage = "withdrawal versus idle";
  time += 3000;
  const [pending, withdrawn] = await Promise.all([idle(), offline()]);
  assert.equal(withdrawn.status, 200);
  assert.ok([200, 403].includes(pending.status));
  const cleared = await read();
  for (const field of [
    "consentAt",
    "location",
    "lastSampleAt",
    "lastLocationAt",
    "lastAccuracyMeters",
  ])
    assert.equal(cleared[field], undefined);
  assert.equal(cleared.isOnline, false);
  assert.equal(cleared.isAvailable, false);
  assert.equal(
    cleared.lastGpsAcceptedAt.getTime(),
    pending.status === 200 ? time : time - 3000,
  );
  assert.equal((await idle()).status, 403);
  assert.ok(!dispatchEligible(cleared, time));
  console.log(
    "PASS withdrawal race: offline 200, idle " +
      pending.status +
      ", cleared and subsequent idle 403",
  );
  stage = "freshness and reservation";
  time += 3000;
  assert.equal((await online()).status, 200);
  const eligible = await read();
  assert.ok(dispatchEligible(eligible, time + 120000));
  assert.ok(!dispatchEligible(eligible, time + 120001));
  time += 120001;
  assert.equal((await idle()).status, 200);
  assert.ok(dispatchEligible(await read(), time));
  await models.DeliveryPartner.updateOne(
    { _id: partnerId },
    { $set: { activeOrderId: control._id, isAvailable: false } },
  );
  const reserved = await read();
  time += 3000;
  const attempts = await Promise.all([online(), offline(), idle()]);
  for (const r of attempts) {
    assert.equal(r.status, 409);
    assert.equal(r.error.code, "PARTNER_BUSY");
  }
  assert.deepEqual(await read(), reserved);
  assert.deepEqual(await models.Order.findById(control._id).lean(), before);
  assert.equal(await models.LocationHistory.countDocuments(), 0);
  assert.equal(await models.Notification.countDocuments(), 0);
  console.log(
    "PASS freshness recovery, reserved online/offline/idle 409, unchanged control order, zero history and notifications",
  );
  stage = "revocation and privacy";
  assert.equal((await call("POST", "/auth/logout")).status, 200);
  assert.equal((await idle()).status, 401);
  assert.deepEqual(await read(), reserved);
  const output = JSON.stringify(logs);
  for (const sensitive of [
    password,
    token,
    email,
    partnerId,
    initial.userId.toString(),
    process.env.JWT_SECRET,
    process.env.MONGO_URI,
    String(fix().latitude),
    String(fix().longitude),
  ])
    assert.ok(!output.includes(sensitive));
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
  stage = "live OpenAPI response validation";
  validateResponses(samples);
  console.log("PASS revocation denial and sanitized logs");
} catch (error) {
  console.error(
    "FAIL partner integration at " + stage + " (" + error.name + ")",
  );
  process.exitCode = 1;
} finally {
  try {
    await runtime?.shutdown();
    if (created.length) {
      if (db?.readyState !== 1) db = await developmentConnection();
      for (const name of created) await db.db.dropCollection(name);
      const remaining = await db.db
        .listCollections({}, { nameOnly: true })
        .toArray();
      assert.ok(remaining.every(({ name }) => !created.includes(name)));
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
