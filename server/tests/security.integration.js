import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import { developmentConnection, disconnectDatabase } from "../src/config/db.js";
import { readConfig } from "../src/config/env.js";
import { initializeIndexes } from "../src/config/indexes.js";
import { modelsFor } from "../src/models/index.js";
import { createApp } from "../src/app.js";
import { accountStore } from "../src/auth/accounts.js";
import { authService, provisionAccount } from "../src/auth/service.js";
import { authRoutes } from "../src/auth/routes.js";
import { authenticate, allowRoles } from "../src/auth/authorization.js";
import { requireNotification } from "../src/auth/resources.js";

const child = process.argv[2] === "logout";
const created = [],
  logs = [];
let db,
  stage = "establish isolated connection";
try {
  const input = child ? JSON.parse(readFileSync(0, "utf8")) : {};
  const prefix = child
    ? input.prefix
    : "d7_" + randomUUID().replaceAll("-", "") + "_";
  assert.match(prefix, /^d7_[a-f0-9]{32}_$/);
  db = await developmentConnection();
  const models = modelsFor(db, prefix);
  const { User, DeliveryPartner, RevokedSession, Notification } = models;
  const store = accountStore(db);
  const service = authService(readConfig(process.env), store);
  const router = authRoutes(service);
  router.get(
    "/ops-fixture",
    authenticate(service),
    allowRoles("admin"),
    (req, res) => res.sendStatus(204),
  );
  router.get(
    "/security-fixture/:id",
    authenticate(service),
    allowRoles("customer", "admin"),
    async (req, res) => {
      requireNotification(
        req.identity,
        await Notification.findById(req.params.id).lean(),
      );
      res.sendStatus(204);
    },
  );
  const agent = request(
    createApp({ router, log: (record) => logs.push(record) }),
  );
  const me = (token) =>
    agent.get("/api/v1/auth/me").set("Authorization", "Bearer " + token);
  if (child) {
    // Input travels through a private pipe. The parent owns cleanup.
    await agent
      .post("/api/v1/auth/logout")
      .set("Authorization", "Bearer " + input.token)
      .expect(200, { ok: true, data: { revoked: true } });
  } else {
    const targets = { User, DeliveryPartner, RevokedSession, Notification };
    for (const model of Object.values(targets)) {
      const name = model.collection.name;
      assert.ok(name.startsWith(prefix));
      assert.equal(await db.db.listCollections({ name }).hasNext(), false);
      await db.db.createCollection(name);
      created.push(name);
    }
    await initializeIndexes(targets);
    stage = "authenticate three fixture roles";
    const accounts = {};
    const password = randomBytes(24).toString("hex");
    for (const role of ["customer", "admin", "partner"]) {
      const email = role + "@example.invalid";
      await provisionAccount(store, {
        name: "Fixture " + role,
        email,
        password,
        role,
        ...(role === "partner" ? { vehicleType: "bike" } : {}),
      });
      const login = await agent
        .post("/api/v1/auth/login")
        .send({ email, password })
        .expect(200);
      accounts[role] = login.body.data;
      const res = await me(login.body.data.token).expect(200);
      assert.equal(res.body.data.user.role, role);
      assert.deepEqual(Object.keys(res.body.data.user).sort(), [
        "id",
        "isActive",
        "name",
        "role",
      ]);
    }
    console.log(
      "PASS three Atlas identities, real login and protected identity",
    );
    stage = "ownership and current role";
    const { admin, customer, partner } = accounts;
    const notice = await Notification.create({
      userId: customer.user.id,
      orderId: admin.user.id,
      version: 1,
      type: "STATUS_CHANGED",
      message: "Synthetic",
    });
    const read = (id, token) =>
      agent
        .get("/api/v1/security-fixture/" + id)
        .set("Authorization", "Bearer " + token);
    await read(notice.id, customer.token).expect(204);
    for (const id of [notice.id, admin.user.id]) {
      const r = await read(id, admin.token).expect(404);
      assert.equal(r.body.error.code, "NOT_FOUND");
    }
    await read(notice.id, partner.token).expect(403);
    const ops = () =>
      agent
        .get("/api/v1/ops-fixture")
        .set("Authorization", "Bearer " + customer.token)
        .set("X-Role", "admin");
    await ops().expect(403);
    await User.updateOne(
      { _id: customer.user.id },
      { $set: { role: "admin" } },
    );
    await ops().expect(204);
    assert.equal(
      (await me(customer.token).expect(200)).body.data.user.role,
      "admin",
    );
    await User.updateOne(
      { _id: partner.user.id },
      { $set: { isActive: false } },
    );
    await me(partner.token).expect(401);
    console.log("PASS persisted ownership, role change and deactivation");
    stage = "process restart and session isolation";
    const fresh = await agent
      .post("/api/v1/auth/login")
      .send({ email: "admin@example.invalid", password })
      .expect(200);
    const logout = spawnSync(
      process.execPath,
      [fileURLToPath(import.meta.url), "logout"],
      {
        input: JSON.stringify({ prefix, token: admin.token }),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
        timeout: 30000,
      },
    );
    assert.equal(logout.status, 0);
    await me(admin.token).expect(401);
    await me(fresh.body.data.token).expect(200);
    await agent
      .post("/api/v1/auth/logout")
      .set("Authorization", "Bearer " + admin.token)
      .expect(200);
    assert.equal(await RevokedSession.countDocuments(), 1);
    const row = await RevokedSession.findOne().lean();
    const issued = JSON.parse(
      Buffer.from(admin.token.split(".")[1], "base64url").toString(),
    );
    assert.equal(row.expiresAt.getTime(), issued.exp * 1000 + 300000);
    assert.deepEqual(Object.keys(row).sort(), ["_id", "expiresAt"]);
    console.log(
      "PASS revoking process exited, replay rejected, retry idempotent and second session active",
    );
    stage = "TTL expiry";
    const expired = randomUUID();
    await RevokedSession.create({
      _id: expired,
      expiresAt: new Date(Date.now() - 3600000),
    });
    const deadline = Date.now() + 180000;
    while (await RevokedSession.exists({ _id: expired })) {
      assert.ok(Date.now() < deadline);
      await delay(2000);
    }
    assert.ok(await RevokedSession.exists({ _id: row._id }));
    await me(admin.token).expect(401);
    console.log(
      "PASS TTL removed expired fixture and retained active revocation",
    );
    stage = "log privacy";
    const serialized = JSON.stringify(logs);
    for (const secret of [
      password,
      admin.token,
      row._id,
      "@example.invalid",
      process.env.MONGO_URI,
      process.env.JWT_SECRET,
    ])
      assert.ok(!serialized.includes(secret));
    console.log("PASS allowlisted request logs");
    stage = "missing required revocation index";
    assert.ok(created.includes(RevokedSession.collection.name));
    await RevokedSession.collection.dropIndex("expiresAt_1");
    const unavailable = await me(fresh.body.data.token).expect(503);
    assert.equal(unavailable.body.error.code, "SERVICE_UNAVAILABLE");
    await agent
      .post("/api/v1/auth/logout")
      .set("Authorization", "Bearer " + fresh.body.data.token)
      .expect(503);
    console.log(
      "PASS unavailable revocation index fails closed for reads and logout",
    );
  }
} catch {
  console.error("FAIL security integration at " + stage);
  process.exitCode = 1;
} finally {
  try {
    for (const name of created) await db.db.dropCollection(name);
    if (created.length) {
      const remaining = await db.db
        .listCollections({}, { nameOnly: true })
        .toArray();
      assert.ok(remaining.every(({ name }) => !created.includes(name)));
      console.log(
        "PASS cleanup of " + created.length + " run-owned collections",
      );
    }
  } catch {
    console.error("FAIL security fixture cleanup: " + created.join(", "));
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
