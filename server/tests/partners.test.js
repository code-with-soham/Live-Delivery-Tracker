import { it, expect, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app.js";
import { authService } from "../src/auth/service.js";
import { authRoutes } from "../src/auth/routes.js";
import { signToken } from "../src/auth/token.js";
import { partnerService } from "../src/partners/service.js";
import { partnerRoutes } from "../src/partners/routes.js";
import { availabilitySchema } from "../src/partners/validation.js";
import { validateSample, dispatchEligible } from "../src/gps/policy.js";
import { gpsAdmission } from "../src/gps/admission.js";
import { env } from "./fixtures/config.js";
const userId = "1".repeat(24),
  partnerId = "2".repeat(24),
  other = "3".repeat(24);
const identity = { userId, partnerId, role: "partner" };
const start = 1700000000000;
const fix = {
  latitude: 0,
  longitude: 0,
  accuracy: 0,
  timestamp: start,
  speed: null,
};
const online = (sample) => ({ isOnline: true, consent: true, fix: sample });
const fresh = {
  isOnline: true,
  isAvailable: true,
  activeOrderId: null,
  consentAt: new Date(start),
  location: { type: "Point", coordinates: [0, 0] },
  lastLocationAt: new Date(start),
  lastAccuracyMeters: 0,
};
function fixture() {
  let time = start;
  const profile = {
    _id: partnerId,
    userId,
    vehicleType: "bike",
    isOnline: false,
    isAvailable: false,
  };
  const account = {
    _id: userId,
    name: "Synthetic",
    role: "partner",
    isActive: true,
  };
  const store = {
    byId: vi.fn(async () => account),
    profile: vi.fn(async () => ({ ...profile })),
    isRevoked: vi.fn(async () => false),
  };
  const auth = authService(env, store);
  const model = {
    findOne: vi.fn(() => ({
      read: () => ({ lean: async () => ({ ...profile }) }),
    })),
    findOneAndUpdate: vi.fn((filter, update) => ({
      lean: async () => {
        for (const [k, v] of Object.entries(filter)) {
          const value = profile[k] ?? null;
          if (value?.valueOf() !== v?.valueOf()) return null;
        }
        Object.assign(profile, update.$set);
        for (const field of Object.keys(update.$unset ?? {}))
          delete profile[field];
        return { ...profile };
      },
    })),
  };
  const db = { readyState: 1, models: { DeliveryPartner: model } };
  const agent = request(
    createApp({
      log: () => {},
      router: [
        authRoutes(auth),
        partnerRoutes(
          auth,
          partnerService(db, () => time),
          gpsAdmission({ now: () => time }),
        ),
      ],
    }),
  );
  const token = signToken({ id: userId, isActive: true, role: "partner" }, env);
  const url = "/api/v1/partners/";
  const availability = (body) =>
    agent
      .patch(url + "availability")
      .set("Authorization", "Bearer " + token)
      .send(body);
  const idle = (body) =>
    agent
      .post(url + "location/idle")
      .set("Authorization", "Bearer " + token)
      .send(body);
  const me = () =>
    agent.get("/api/v1/auth/me").set("Authorization", "Bearer " + token);
  return {
    availability,
    idle,
    me,
    agent,
    model,
    store,
    account,
    profile,
    db,
    setTime: (t) => (time = t),
  };
}
it("returns the approved partner projection and default consent state", async () => {
  const { me, profile } = fixture();
  const r = await me().expect(200);
  expect(r.headers["cache-control"]).toBe("no-store");
  expect(r.body.data.partnerProfile).toEqual({
    id: partnerId,
    userId,
    name: "Synthetic",
    vehicleType: "bike",
    isOnline: false,
    isAvailable: false,
    activeOrderId: null,
    lastLocationAt: null,
  });
  expect(profile.consentAt).toBeUndefined();
});
it.each(["customer", "admin"])(
  "denies partner-only mutations to current %s",
  async (role) => {
    const { availability, idle, account, model, me } = fixture();
    account.role = role;
    expect((await me()).body.data.partnerProfile).toBeNull();
    await availability(online(fix)).set("X-Role", "partner").expect(403);
    await idle(fix).expect(403);
    expect(model.findOne).not.toHaveBeenCalled();
  },
);
it("rejects invalid authentication, unavailable profiles and revoked mutations", async () => {
  const { agent, store, availability, account, model, me } = fixture();
  const url = "/api/v1/partners/availability";
  await agent.patch(url).send(online(fix)).expect(401);
  const expired = jwt.sign(
    {
      iss: env.JWT_ISSUER,
      aud: env.JWT_AUDIENCE,
      sub: userId,
      role: "partner",
      jti: "00000000-0000-4000-8000-000000000001",
      iat: 1,
      exp: 7201,
    },
    env.JWT_SECRET,
  );
  await agent
    .patch(url)
    .set("Authorization", "Bearer " + expired)
    .send(online(fix))
    .expect(401);
  account.isActive = false;
  await availability(online(fix)).expect(401);
  account.isActive = true;
  store.profile.mockResolvedValueOnce(null);
  await me().expect(503);
  store.profile.mockResolvedValueOnce({ _id: partnerId, userId: other });
  await me().expect(503);
  store.isRevoked.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await availability(online(fix)).expect(401);
  expect(model.findOneAndUpdate).not.toHaveBeenCalled();
});
it.each([
  { isOnline: true },
  { isOnline: true, consent: false, fix },
  { isOnline: true, consent: true },
  { isOnline: false, consent: false },
  { isOnline: false, fix },
  { ...online(fix), activeOrderId: other },
  { ...online(fix), partnerId: other },
  { ...online(fix), isAvailable: true },
])("rejects forbidden availability input %#", (body) => {
  expect(availabilitySchema.safeParse(body).success).toBe(false);
});
it.each([
  [{ longitude: 181 }, "INVALID_COORDINATES"],
  [{ latitude: -91 }, "INVALID_COORDINATES"],
  [{ accuracy: -1 }, "POOR_ACCURACY"],
  [{ accuracy: 250.01 }, "POOR_ACCURACY"],
  [{ timestamp: start - 30001 }, "INVALID_TIMESTAMP"],
  [{ timestamp: start + 10001 }, "INVALID_TIMESTAMP"],
  [{ timestamp: 1.5 }, "INVALID_TIMESTAMP"],
  [{ speed: 55.01 }, "IMPLAUSIBLE_SPEED"],
  [{ speed: -0.01 }, "IMPLAUSIBLE_SPEED"],
])("rejects invalid GPS policy case %#", (patch, code) => {
  expect(() => validateSample({ ...fix, ...patch }, {}, start)).toThrow(code);
});
it.each([
  { latitude: "0" },
  { accuracy: NaN },
  { longitude: Infinity },
  { speed: -Infinity },
  { timestamp: undefined },
  { timestamp: new Date().toISOString() },
  { location: { coordinates: [0, 0] } },
  { userId },
  { receivedAt: start },
])("rejects malformed or untrusted GPS fields %#", (patch) => {
  expect(() => validateSample({ ...fix, ...patch }, {}, start)).toThrow();
});
it("accepts inclusive coordinate, age, accuracy, skew and speed boundaries", () => {
  for (const latitude of [-90, 90])
    for (const longitude of [-180, 180])
      for (const timestamp of [start - 30000, start + 10000])
        validateSample(
          { ...fix, latitude, longitude, timestamp, accuracy: 250, speed: 55 },
          {},
          start,
        );
});
it("rejects duplicate, older and implausible movement without advancing either clock", async () => {
  const f = fixture();
  await f.availability(online(fix)).expect(200);
  f.setTime(start + 3000);
  for (const timestamp of [start - 1, start])
    expect(
      (await f.idle({ ...fix, timestamp }).expect(409)).body.error.code,
    ).toBe("STALE_SAMPLE");
  expect(
    (await f.idle({ ...fix, timestamp: start + 3000, latitude: 1 }).expect(400))
      .body.error.code,
  ).toBe("IMPLAUSIBLE_SPEED");
  expect(f.profile.lastLocationAt.getTime()).toBe(start);
  expect(f.profile.lastSampleAt.getTime()).toBe(start);
});
it("shares the accepted floor, preserves consent on repeat online, clears private data on withdrawal", async () => {
  const f = fixture();
  await f.idle(fix).expect(403);
  const first = await f.availability(online(fix)).expect(200);
  expect(first.body.data.isAvailable).toBe(true);
  expect(f.profile.location.coordinates).toEqual([0, 0]);
  f.setTime(start + 2499);
  const denied = await f.idle({ ...fix, timestamp: start + 2499 }).expect(429);
  expect(denied.headers["retry-after"]).toBe("1");
  f.setTime(start + 2500);
  await f.availability(online({ ...fix, timestamp: start + 2500 })).expect(200);
  expect(f.profile.consentAt.getTime()).toBe(start);
  f.profile.isAvailable = false;
  f.setTime(start + 5000);
  const r = await f.idle({ ...fix, timestamp: start + 5000 }).expect(200);
  expect(r.body.data).toEqual({
    receivedAt: new Date(start + 5000).toISOString(),
    trackingSeq: null,
  });
  expect(f.profile.isAvailable).toBe(true);
  await f.availability({ isOnline: false }).expect(200);
  expect(f.profile.lastGpsAcceptedAt.getTime()).toBe(start + 5000);
  for (const field of [
    "lastLocationAt",
    "lastSampleAt",
    "location",
    "lastAccuracyMeters",
    "consentAt",
  ])
    expect(f.profile[field]).toBeUndefined();
  await f.idle(fix).expect(403);
  await f.availability(online(fix)).expect(429);
  f.setTime(start + 7500);
  await f.availability(online(fix)).expect(200);
});
it("preserves a reservation, detects a lost conditional write and fails closed on DB outage", async () => {
  const f = fixture();
  f.profile.activeOrderId = other;
  for (const op of [
    () => f.availability(online(fix)),
    () => f.availability({ isOnline: false }),
    () => f.idle(fix),
  ])
    expect((await op().expect(409)).body.error.code).toBe("PARTNER_BUSY");
  expect(f.profile.activeOrderId).toBe(other);
  expect(f.profile.location).toBeUndefined();
  delete f.profile.activeOrderId;
  f.model.findOneAndUpdate.mockReturnValueOnce({ lean: async () => null });
  await f.availability(online(fix)).expect(409);
  expect(f.profile.isAvailable).toBe(false);
  f.db.readyState = 0;
  await f.availability(online(fix)).expect(503);
});
it("requires explicit owner, consent, reservation, sample, receipt and online predicates on the write", async () => {
  const f = fixture();
  await f.availability(online(fix)).expect(200);
  f.setTime(start + 3000);
  await f.idle({ ...fix, timestamp: start + 3000 }).expect(200);
  expect(f.model.findOneAndUpdate.mock.calls[1][0]).toMatchObject({
    _id: partnerId,
    userId,
    isOnline: true,
    isAvailable: true,
    activeOrderId: null,
    consentAt: new Date(start),
    lastSampleAt: new Date(start),
    lastGpsAcceptedAt: new Date(start),
  });
});
it("bounds a rolling attempt window per verified partner, shares it across transports and frees capacity", () => {
  let now = 0;
  const charge = gpsAdmission({ now: () => now, capacity: 1 });
  for (let i = 0; i < 15; i++) charge(identity);
  now = 59000;
  for (let i = 0; i < 15; i++) charge(identity);
  expect(() => charge(identity)).toThrow("RATE_LIMITED");
  expect(() => charge({ ...identity, partnerId: other })).toThrow(
    "RATE_LIMITED",
  );
  now = 60000;
  for (let i = 0; i < 15; i++) charge(identity);
  expect(() => charge(identity)).toThrow("RATE_LIMITED");
  now = 120000;
  charge({ ...identity, partnerId: other });
  expect(() => charge({ ...identity, role: "customer" })).toThrow("FORBIDDEN");
  gpsAdmission()(identity);
});
it("charges malformed fix attempts on both endpoints while allowing a clean withdrawal", async () => {
  const f = fixture();
  for (let i = 0; i < 30; i++)
    await (i % 2 ? f.idle({}) : f.availability({ isOnline: true })).expect(400);
  await f.idle(fix).expect(429);
  await f.availability({ isOnline: false }).expect(200);
  expect(f.model.findOne).not.toHaveBeenCalled();
});
it("enforces the four KiB GPS byte limit before persistence", async () => {
  const f = fixture();
  await f.idle({ ...fix, extra: "a".repeat(4100) }).expect(413);
  expect(f.model.findOne).not.toHaveBeenCalled();
});
it("evaluates dispatch freshness using server time independent of the device clock", () => {
  const time = start + 120000;
  expect(dispatchEligible({ ...fresh, lastSampleAt: new Date(0) }, time)).toBe(
    true,
  );
  expect(dispatchEligible(fresh, time + 1)).toBe(false);
  for (const patch of [
    { isOnline: false },
    { isAvailable: false },
    { activeOrderId: other },
    { consentAt: null },
    { location: null },
    { location: { type: "Point", coordinates: [200, 1] } },
    { lastAccuracyMeters: 251 },
    { lastAccuracyMeters: null },
    { lastLocationAt: new Date(time + 1) },
  ])
    expect(dispatchEligible({ ...fresh, ...patch }, time)).toBe(false);
  expect(
    dispatchEligible(
      { ...fresh, lastLocationAt: new Date(time + 1) },
      time + 1,
    ),
  ).toBe(true);
});

it("rejects a fix that loses its consent during the second identity check", async () => {
  const f = fixture();
  await f.availability(online(fix)).expect(200);
  f.setTime(start + 3000);
  f.store.isRevoked
    .mockResolvedValueOnce(false)
    .mockImplementationOnce(async () => {
      f.profile.isOnline = false;
      f.profile.isAvailable = false;
      delete f.profile.consentAt;
      delete f.profile.location;
      return false;
    });
  await f.idle({ ...fix, timestamp: start + 3000 }).expect(403);
  expect(f.profile.location).toBeUndefined();
  expect(f.profile.lastGpsAcceptedAt.getTime()).toBe(start);
});
it("refuses a reservation acquired after the idle read and never releases it", async () => {
  const f = fixture();
  await f.availability(online(fix)).expect(200);
  f.setTime(start + 3000);
  f.store.isRevoked
    .mockResolvedValueOnce(false)
    .mockImplementationOnce(async () => {
      f.profile.activeOrderId = other;
      f.profile.isAvailable = false;
      return false;
    });
  const r = await f.idle({ ...fix, timestamp: start + 3000 }).expect(409);
  expect(r.body.error.code).toBe("PARTNER_BUSY");
  expect(f.profile.activeOrderId).toBe(other);
  expect(f.profile.lastGpsAcceptedAt.getTime()).toBe(start);
});
it("admits only one concurrent write on an observed baseline and blocks older arrivals", async () => {
  const f = fixture();
  await f.availability(online(fix)).expect(200);
  f.setTime(start + 3000);
  const results = await Promise.all([
    f.idle({ ...fix, timestamp: start + 3000 }),
    f.idle({ ...fix, timestamp: start + 2999 }),
  ]);
  expect(results.filter((r) => r.status === 200)).toHaveLength(1);
  expect([409, 429]).toContain(results.find((r) => r.status !== 200).status);
  f.setTime(start + 6000);
  await f.idle({ ...fix, timestamp: start + 2000 }).expect(409);
  expect(f.profile.lastLocationAt.getTime()).toBe(start + 3000);
});
it("admits distinct partners independently and shares attempts across case variants", () => {
  const charge = gpsAdmission();
  for (let i = 0; i < 30; i++)
    charge({ ...identity, partnerId: "a".repeat(24) });
  expect(() => charge({ ...identity, partnerId: "A".repeat(24) })).toThrow(
    "RATE_LIMITED",
  );
  charge(identity);
});
