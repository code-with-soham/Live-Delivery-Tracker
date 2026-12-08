import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import request from "supertest";
import { developmentConnection, disconnectDatabase } from "../src/config/db.js";
import { readConfig } from "../src/config/env.js";
import { modelsFor } from "../src/models/index.js";
import { initializeIndexes } from "../src/config/indexes.js";
import { accountStore } from "../src/auth/accounts.js";
import { authService } from "../src/auth/service.js";
import { authRoutes } from "../src/auth/routes.js";
import { createApp } from "../src/app.js";
import { comparePassword } from "../src/auth/password.js";
import { provision } from "../scripts/provision.js";

const prefix = "d6_" + randomUUID().replaceAll("-", "") + "_";
const created = [];
let db,
  stage = "connect";
const log = [];
async function check(label, fn) {
  stage = label;
  await fn();
  console.log("PASS " + label);
}
try {
  const config = readConfig(process.env);
  db = await developmentConnection();
  const models = modelsFor(db, prefix);
  const { User, DeliveryPartner } = models;
  const targets = {
    User,
    DeliveryPartner,
    RevokedSession: models.RevokedSession,
  };
  for (const model of Object.values(targets)) {
    const name = model.collection.name;
    assert.ok(name.startsWith(prefix));
    assert.equal(
      (await db.db.listCollections({ name }, { nameOnly: true }).toArray())
        .length,
      0,
    );
    // Reject one valid vehicle only in this owned collection to prove user rollback after a DB write.
    const options =
      model === DeliveryPartner
        ? { validator: { vehicleType: { $ne: "van" } } }
        : {};
    await db.db.createCollection(name, options);
    created.push(name);
  }
  await initializeIndexes(targets);
  const store = accountStore(db);
  const makeAgent = (demo) =>
    request(
      createApp({
        router: authRoutes(
          authService({ ...config, NODE_ENV: "test", DEMO_MODE: demo }, store),
        ),
        log: (entry) => log.push(entry),
      }),
    );
  const agent = makeAgent(false),
    demo = makeAgent(true);
  const password = randomBytes(24).toString("hex");
  const fixture = (role, label) => ({
    role,
    name: "Synthetic " + role,
    email: label + "@example.invalid",
    password,
    ...(role === "partner" ? { vehicleType: "bike" } : {}),
  });
  const signup = (body) => agent.post("/api/v1/auth/register").send(body);
  const login = (email, pw = password) =>
    demo.post("/api/v1/auth/login").send({ email, password: pw });
  const identity = (token) =>
    demo.get("/api/v1/auth/me").set("Authorization", "Bearer " + token);
  async function provisionFixture(account) {
    const { role, ...fields } = account;
    return provision({
      role,
      env: {
        NODE_ENV: "test",
        SEED_ADMIN_EMAIL: fields.email,
        SEED_ADMIN_PASSWORD: fields.password,
      },
      input: Readable.from([JSON.stringify(fields)]),
      connect: async () => db,
      disconnect: async () => {},
      bindModels: () => models,
    });
  }
  await check("private closure and public admin denial", async () => {
    const closed = await demo
      .post("/api/v1/auth/register")
      .send(fixture("customer", "closed"));
    assert.equal(closed.status, 403);
    assert.equal(closed.body.error.code, "REGISTRATION_CLOSED");
    assert.equal((await signup(fixture("admin", "admin"))).status, 400);
    assert.equal(await User.countDocuments({}), 0);
  });
  await check(
    "concurrent normalized registration and native hash persistence",
    async () => {
      const body = fixture("customer", "Customer");
      const responses = await Promise.all([
        signup(body),
        signup({ ...body, email: body.email.toUpperCase() }),
      ]);
      assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
      assert.equal(
        responses.find((r) => r.status === 409).body.error.code,
        "DUPLICATE_EMAIL",
      );
      assert.equal(
        await User.countDocuments({ email: "customer@example.invalid" }),
        1,
      );
      const plain = await User.findOne({
        email: "customer@example.invalid",
      }).lean();
      assert.equal(plain.passwordHash, undefined);
      const doc = await store.forLogin("customer@example.invalid");
      assert.ok(
        doc.passwordHash !== password && doc.passwordHash.startsWith("$2b$12$"),
      );
      assert.ok(await comparePassword(password, doc.passwordHash));
      const { user, partnerProfile } = responses.find((r) => r.status === 201)
        .body.data;
      assert.deepEqual(Object.keys(user).sort(), [
        "id",
        "isActive",
        "name",
        "role",
      ]);
      assert.equal(partnerProfile, null);
    },
  );
  await check(
    "committed partner and profile, empty initial location",
    async () => {
      const res = await signup(fixture("partner", "partner"));
      assert.equal(res.status, 201);
      const profile = await DeliveryPartner.findOne({
        userId: res.body.data.user.id,
      }).lean();
      assert.ok(profile);
      assert.equal(profile.location, undefined);
      assert.equal(profile.isOnline, false);
      assert.equal(profile.isAvailable, false);
      assert.equal(String(profile._id), res.body.data.partnerProfile.id);
    },
  );
  await check(
    "partner profile database rejection rolls back registration and provisioning",
    async () => {
      const bad = { ...fixture("partner", "rollback"), vehicleType: "van" };
      assert.equal((await signup(bad)).status, 500);
      await assert.rejects(provisionFixture(bad));
      assert.equal(await User.countDocuments({ email: bad.email }), 0);
      assert.equal(
        await DeliveryPartner.countDocuments({ vehicleType: "van" }),
        0,
      );
    },
  );
  await check(
    "trusted provisioning for all roles, repeat and conflict safety",
    async () => {
      for (const role of ["admin", "partner", "customer"]) {
        const account = fixture(role, "seed-" + role);
        assert.equal(await provisionFixture(account), "created");
        assert.equal(
          await provisionFixture({
            ...account,
            password: randomBytes(24).toString("hex"),
          }),
          "already exists",
        );
        const res = await login(account.email);
        assert.equal(res.status, 200);
        assert.equal(res.body.data.user.role, role);
        const me = await identity(res.body.data.token);
        assert.equal(me.status, 200);
        assert.deepEqual(me.body.data.user, res.body.data.user);
        assert.deepEqual(
          me.body.data.partnerProfile,
          res.body.data.partnerProfile,
        );
        assert.ok(!JSON.stringify(log).includes(res.body.data.token));
      }
      await assert.rejects(
        provisionFixture({ ...fixture("admin", "seed-customer") }),
        /role conflict/,
      );
      assert.equal(
        (await store.byEmail("seed-customer@example.invalid")).role,
        "customer",
      );
    },
  );
  await check(
    "generic login failures, deactivated/deleted bearer subjects and sanitized logs",
    async () => {
      const email = "customer@example.invalid";
      const valid = await login(email);
      assert.equal(valid.status, 200);
      const token = valid.body.data.token;
      await User.updateOne({ email }, { $set: { isActive: false } });
      for (const res of [
        await login(email),
        await login("missing@example.invalid"),
        await login("partner@example.invalid", password + "a"),
      ]) {
        assert.equal(res.status, 401);
        assert.equal(res.body.error.code, "INVALID_CREDENTIALS");
      }
      assert.equal((await identity(token)).status, 401);
      await User.deleteOne({ email });
      assert.equal((await identity(token)).status, 401);
      const logs = JSON.stringify(log);
      assert.ok(
        !logs.includes(password) &&
          !logs.includes(token) &&
          !logs.includes(email),
      );
    },
  );
} catch {
  console.error("FAIL authentication integration: " + stage);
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
    console.error("FAIL cleanup; inspect run prefix " + prefix);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
