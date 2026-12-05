import mongoose from "mongoose";
import { afterAll, expect, it } from "vitest";
import api from "../../docs/contracts/openapi.json" with { type: "json" };
import machine from "../../docs/contracts/state-machine.json" with { type: "json" };
import { connectDatabase } from "../src/config/db.js";
import { modelsFor } from "../src/models/index.js";
const connection = mongoose.createConnection();
const models = modelsFor(connection);
afterAll(() => connection.destroy());
const id = new mongoose.Types.ObjectId();
const point = { type: "Point", coordinates: [120, -30] };
const order = {
  customerId: id,
  pickupAddress: "A",
  dropoffAddress: "B",
  pickupLocation: point,
  dropoffLocation: point,
  createKey: "fixture",
  createRequestHash: "fixture",
  statusHistory: [
    {
      status: "PENDING",
      operation: "create",
      assignmentEpoch: 0,
      timestamp: new Date(),
    },
  ],
};
for (const [name, fields] of Object.entries({
  User: ["name", "email", "passwordHash", "role"],
  DeliveryPartner: ["userId", "vehicleType"],
  Order: [
    "customerId",
    "pickupAddress",
    "dropoffAddress",
    "pickupLocation",
    "dropoffLocation",
    "createKey",
    "createRequestHash",
    "statusHistory",
  ],
  LocationHistory: [
    "orderId",
    "partnerId",
    "assignmentEpoch",
    "trackingSeq",
    "location",
    "accuracyMeters",
    "sampleAt",
  ],
  Notification: ["userId", "orderId", "version", "type", "message"],
})) {
  it(name + " rejects missing required fields", async () => {
    const err = await new models[name]().validate().catch((e) => e);
    expect(Object.keys(err.errors).sort()).toEqual([...fields].sort());
  });
}
it("normalizes identity and constrains roles", async () => {
  for (const role of ["admin", "partner", "customer"]) {
    const doc = new models.User({
      name: "Example",
      email: "  A@EXAMPLE.INVALID ",
      passwordHash: "synthetic",
      role,
    });
    await doc.validate();
    expect(doc.email).toBe("a@example.invalid");
    expect(doc.isActive).toBe(true);
    doc.role = "other";
    await expect(doc.validate()).rejects.toThrow();
  }
});
it("keeps unknown location absent and validates vehicles", async () => {
  const doc = new models.DeliveryPartner({ userId: id, vehicleType: "bike" });
  await doc.validate();
  expect(doc.location).toBeUndefined();
  expect(doc.isAvailable).toBe(false);
  expect(models.DeliveryPartner.schema.path("vehicleType").enumValues).toEqual(
    api.components.schemas.Partner.properties.vehicleType.enum,
  );
  doc.vehicleType = "invalid";
  await expect(doc.validate()).rejects.toThrow();
});
it.each([
  [],
  [0],
  [0, 0, 0],
  ["1", 2],
  [NaN, 0],
  [Infinity, 0],
  [181, 0],
  [0, -91],
  [null, 1],
])("rejects malformed coordinate pair %#", async (...values) => {
  const doc = new models.Order({
    ...order,
    pickupLocation: { type: "Point", coordinates: values },
  });
  await expect(doc.validate()).rejects.toThrow();
});
it("accepts valid limits and rejects other geometries or missing coordinates", async () => {
  for (const coordinates of [
    [-180, -90],
    [180, 90],
    [0, 0],
  ])
    await new models.Order({
      ...order,
      pickupLocation: { type: "Point", coordinates },
    }).validate();
  for (const pickupLocation of [
    { type: "Point" },
    { type: "LineString", coordinates: [1, 2] },
  ])
    await expect(
      new models.Order({ ...order, pickupLocation }).validate(),
    ).rejects.toThrow();
});
it("validates all contract states and committed assignment limit", async () => {
  for (const status of machine.states)
    await new models.Order({ ...order, status }).validate();
  await expect(
    new models.Order({ ...order, status: "UNKNOWN" }).validate(),
  ).rejects.toThrow();
  const entry = {
    status: "ASSIGNED",
    from: "PENDING",
    operation: "assign",
    assignmentEpoch: 1,
    partnerId: id,
    timestamp: new Date(),
  };
  const doc = new models.Order({
    ...order,
    statusHistory: Array(20).fill(entry),
  });
  await doc.validate();
  expect(doc.assignmentCount).toBe(20);
  doc.statusHistory.push(entry);
  await expect(doc.validate()).rejects.toThrow();
});
it("validates notification types against OpenAPI", () => {
  expect(models.Notification.schema.path("type").enumValues).toEqual(
    api.components.schemas.Notification.properties.type.enum,
  );
});
it("rejects invalid database configuration without echoing input", async () => {
  await expect(connectDatabase("")).rejects.toThrow(
    /^MONGO_URI is required\.$/,
  );
  await expect(
    connectDatabase("synthetic invalid configuration"),
  ).rejects.toThrow(/^MONGO_URI is invalid\.$/);
  await expect(
    connectDatabase("mongodb+srv://example.invalid/app?tls=false"),
  ).rejects.toThrow(/^Secure MongoDB transport options are required\.$/);
});
