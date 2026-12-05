import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import {
  databaseError,
  developmentConnection,
  disconnectDatabase,
} from "../src/config/db.js";
import { locationSchema } from "../src/models/LocationHistory.js";
import { Types } from "mongoose";

const name = "d4_ttl_" + randomUUID().replaceAll("-", "");
let connection,
  owned = false;
try {
  connection = await developmentConnection();
  const db = connection.db;
  assert.equal(
    (await db.listCollections({ name }, { nameOnly: true }).toArray()).length,
    0,
  );
  await db.createCollection(name);
  owned = true;
  const History = connection.model("RetentionFixture", locationSchema, name);
  await History.createIndexes();
  const fixture = {
    orderId: new Types.ObjectId(),
    partnerId: new Types.ObjectId(),
    assignmentEpoch: 1,
    location: { type: "Point", coordinates: [0, 0] },
    accuracyMeters: 1,
  };
  const expired = new Date(Date.now() - 8 * 86400000);
  const [old, fresh] = await History.create([
    { ...fixture, trackingSeq: 1, sampleAt: expired, recordedAt: expired },
    { ...fixture, trackingSeq: 2, sampleAt: new Date() },
  ]);
  const deadline = Date.now() + 120000;
  while (await History.exists({ _id: old._id })) {
    if (Date.now() >= deadline) throw new Error("deadline");
    await delay(2000);
  }
  assert.ok(await History.exists({ _id: fresh._id }));
  console.log(
    "PASS TTL removed the eight-day-old fixture and retained the fresh fixture",
  );
} catch (error) {
  console.error(
    error.message === "deadline"
      ? "TTL deletion was not observed within 120 seconds."
      : databaseError(error).message,
  );
  process.exitCode = 1;
} finally {
  try {
    if (owned) {
      await connection.db.dropCollection(name);
      assert.equal(
        (
          await connection.db
            .listCollections({ name }, { nameOnly: true })
            .toArray()
        ).length,
        0,
      );
      console.log("PASS isolated TTL collection cleanup");
    }
  } catch {
    console.error("TTL cleanup failed for " + name);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}
