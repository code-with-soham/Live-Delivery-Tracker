import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  connectDatabase,
  databaseError,
  developmentConnection,
  disconnectDatabase,
} from "../src/config/db.js";
import { modelsFor } from "../src/models/index.js";
import { initializeIndexes } from "../src/config/indexes.js";

const prefix = "d4_" + randomUUID().replaceAll("-", "") + "_";
const created = [];
let connection;
let stage = "replica-set connection";
async function check(label, run) {
  stage = label;
  await run();
  console.log("PASS " + label);
}
function user(label) {
  return {
    name: "Synthetic fixture",
    email: label + "@example.invalid",
    passwordHash: "synthetic-placeholder",
    role: "customer",
  };
}
async function transaction(run) {
  const session = await connection.startSession();
  try {
    session.startTransaction({
      readPreference: "primary",
      writeConcern: { w: "majority", wtimeoutMS: 6000 },
      maxCommitTimeMS: 6000,
    });
    await run(session);
    await session.commitTransaction();
  } catch (error) {
    if (session.inTransaction()) await session.abortTransaction();
    throw error;
  } finally {
    await session.endSession();
  }
}
try {
  connection = await developmentConnection();
  await check("connection reuse", async () =>
    assert.equal(await connectDatabase(), connection),
  );
  const models = modelsFor(connection, prefix);
  const { User, DeliveryPartner } = models;
  await check(
    "isolated collection creation and verified index metadata",
    async () => {
      const existing = await connection.db
        .listCollections({}, { nameOnly: true })
        .toArray();
      assert.ok(existing.every(({ name }) => !name.startsWith(prefix)));
      for (const model of Object.values(models)) {
        const name = model.collection.name;
        assert.ok(name.startsWith(prefix));
        // Only a successful, exclusive create gives this run cleanup ownership.
        await connection.db.createCollection(name);
        created.push(name);
      }
      const indexes = await initializeIndexes(models);
      assert.deepEqual(
        indexes.map((row) => row.indexes.length),
        [3, 5, 7, 4, 3, 2],
      );
    },
  );
  await check("email uniqueness and password hash projection", async () => {
    await User.create(user("duplicate"));
    await assert.rejects(User.create(user("DUPLICATE")), { code: 11000 });
    assert.equal(
      (await User.findOne({ email: "duplicate@example.invalid" }).lean())
        .passwordHash,
      undefined,
    );
  });
  await check("partner uniqueness and nearby query", async () => {
    const near = await DeliveryPartner.create({
      userId: new mongoose.Types.ObjectId(),
      vehicleType: "bike",
      location: { type: "Point", coordinates: [0.001, 0] },
    });
    await DeliveryPartner.create({
      userId: new mongoose.Types.ObjectId(),
      vehicleType: "bike",
      location: { type: "Point", coordinates: [0.1, 0] },
    });
    await assert.rejects(
      DeliveryPartner.create({ userId: near.userId, vehicleType: "van" }),
      { code: 11000 },
    );
    const matches = await DeliveryPartner.find({
      location: {
        $near: {
          $geometry: { type: "Point", coordinates: [0, 0] },
          $maxDistance: 1000,
        },
      },
    });
    assert.deepEqual(
      matches.map((p) => p.id),
      [near.id],
    );
  });
  await check(
    "order idempotency and partial reservation constraints",
    async () => {
      const customerId = new mongoose.Types.ObjectId();
      const partnerId = new mongoose.Types.ObjectId();
      const point = { type: "Point", coordinates: [0, 0] };
      const order = {
        customerId,
        partnerId,
        pickupLocation: point,
        dropoffLocation: point,
        pickupAddress: "A",
        dropoffAddress: "B",
        createKey: "a",
        createRequestHash: "synthetic",
        statusHistory: [
          {
            status: "PENDING",
            operation: "create",
            assignmentEpoch: 0,
            timestamp: new Date(),
          },
        ],
      };
      const first = await models.Order.create(order);
      await assert.rejects(models.Order.create(order), { code: 11000 });
      const second = await models.Order.create({ ...order, createKey: "b" });
      await models.Order.updateOne(
        { _id: first._id },
        { $set: { isActiveAssignment: true } },
      );
      await assert.rejects(
        models.Order.updateOne(
          { _id: second._id },
          { $set: { isActiveAssignment: true } },
        ).exec(),
        { code: 11000 },
      );
      const profile = {
        userId: new mongoose.Types.ObjectId(),
        vehicleType: "bike",
        activeOrderId: first._id,
      };
      await DeliveryPartner.create(profile);
      await assert.rejects(
        DeliveryPartner.create({
          ...profile,
          userId: new mongoose.Types.ObjectId(),
        }),
        { code: 11000 },
      );
    },
  );
  await check("trail sequence and notification deduplication", async () => {
    const orderId = new mongoose.Types.ObjectId();
    const partnerId = new mongoose.Types.ObjectId();
    const trail = {
      orderId,
      partnerId,
      assignmentEpoch: 1,
      trackingSeq: 1,
      location: { type: "Point", coordinates: [0, 0] },
      sampleAt: new Date(),
      accuracyMeters: 1,
    };
    const notice = {
      orderId,
      userId: new mongoose.Types.ObjectId(),
      version: 1,
      type: "ORDER_ASSIGNED",
      message: "Synthetic notification",
    };
    await models.LocationHistory.create(trail);
    await assert.rejects(models.LocationHistory.create(trail), { code: 11000 });
    await models.Notification.create(notice);
    await assert.rejects(models.Notification.create(notice), { code: 11000 });
  });
  for (const mode of ["commit", "rollback", "constraint failure"]) {
    await check("transaction " + mode, async () => {
      const id = new mongoose.Types.ObjectId();
      const profileId = new mongoose.Types.ObjectId();
      const abort = new Error("Intentional synthetic rollback");
      const run = () =>
        transaction(async (session) => {
          await User.create([{ _id: id, ...user(id.toString()) }], { session });
          await DeliveryPartner.create(
            [{ _id: profileId, userId: id, vehicleType: "van" }],
            { session },
          );
          if (mode === "rollback") throw abort;
          if (mode === "constraint failure")
            await User.create([user("duplicate")], { session });
        });
      if (mode === "commit") await run();
      if (mode === "rollback")
        await assert.rejects(run, (error) => error === abort);
      if (mode === "constraint failure")
        await assert.rejects(run, { code: 11000 });
      assert.equal(
        await User.countDocuments({ _id: id }),
        Number(mode === "commit"),
      );
      assert.equal(
        await DeliveryPartner.countDocuments({ _id: profileId }),
        Number(mode === "commit"),
      );
    });
  }
} catch (error) {
  console.error("FAIL " + stage + ". " + databaseError(error).message);
  process.exitCode = 1;
} finally {
  try {
    for (const name of created) await connection.db.dropCollection(name);
    if (created.length) {
      const collections = await connection.db
        .listCollections({}, { nameOnly: true })
        .toArray();
      assert.ok(collections.every(({ name }) => !created.includes(name)));
      console.log(
        "PASS cleanup of " + created.length + " run-owned collections",
      );
    }
  } catch {
    console.error("FAIL cleanup. Inspect run prefix " + prefix);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
