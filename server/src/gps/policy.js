import { z } from "zod";
import policy from "../../../docs/contracts/gps-policy.json" with { type: "json" };
import { validCoordinates } from "../models/fields.js";
import { AppError } from "../middleware/errors.js";
import { distanceMeters } from "./distance.js";
export const fixSchema = z.strictObject({
  latitude: z.number(),
  longitude: z.number(),
  accuracy: z.number(),
  timestamp: z.number(),
  speed: z.number().nullable().optional(),
});
export function validateSample(fix, profile, now) {
  fixSchema.parse(fix);
  const coords = [fix.longitude, fix.latitude];
  if (!validCoordinates(coords)) throw new AppError("INVALID_COORDINATES");
  if (fix.accuracy < 0 || fix.accuracy > policy.maxAccuracyMeters)
    throw new AppError("POOR_ACCURACY");
  if (
    !Number.isSafeInteger(fix.timestamp) ||
    fix.timestamp < 0 ||
    now - fix.timestamp > policy.maxSampleAgeMs ||
    fix.timestamp - now > policy.maxFutureSkewMs
  )
    throw new AppError("INVALID_TIMESTAMP");
  if (
    fix.speed != null &&
    (fix.speed < 0 || fix.speed > policy.maxSpeedMetersPerSecond)
  )
    throw new AppError("IMPLAUSIBLE_SPEED");
  if (profile.lastSampleAt) {
    const elapsed = fix.timestamp - profile.lastSampleAt.getTime();
    if (elapsed <= 0) throw new AppError("STALE_SAMPLE");
    if (!validCoordinates(profile.location?.coordinates))
      throw new AppError("SERVICE_UNAVAILABLE");
    const [longitude, latitude] = profile.location.coordinates;
    if (
      distanceMeters({ longitude, latitude }, fix) >
      (policy.maxSpeedMetersPerSecond * elapsed) / 1000
    )
      throw new AppError("IMPLAUSIBLE_SPEED");
  }
  if (profile.lastGpsAcceptedAt) {
    const left =
      profile.lastGpsAcceptedAt.getTime() + policy.serverMinIntervalMs - now;
    if (left > 0) {
      const err = new AppError("RATE_LIMITED");
      err.retryAfter = Math.ceil(left / 1000);
      throw err;
    }
  }
}
export function dispatchEligible(profile, now = Date.now()) {
  const age =
    profile?.lastLocationAt instanceof Date
      ? now - profile.lastLocationAt.getTime()
      : NaN;
  return (
    profile?.isOnline === true &&
    profile.isAvailable === true &&
    profile.activeOrderId == null &&
    profile.consentAt instanceof Date &&
    Number.isFinite(profile.consentAt.getTime()) &&
    profile.consentAt <= profile.lastLocationAt &&
    profile.location?.type === "Point" &&
    validCoordinates(profile.location.coordinates) &&
    Number.isFinite(profile.lastAccuracyMeters) &&
    profile.lastAccuracyMeters >= 0 &&
    profile.lastAccuracyMeters <= policy.maxAccuracyMeters &&
    age >= 0 &&
    age <= policy.dispatchFreshnessMs
  );
}
