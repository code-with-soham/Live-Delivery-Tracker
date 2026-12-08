import { AppError } from "../middleware/errors.js";
import { requireRole } from "../auth/authorization.js";
import { requirePartnerProfile } from "../auth/resources.js";
import { validateSample } from "../gps/policy.js";
import { partnerDto } from "./serialization.js";
const publicFields =
  "userId vehicleType isOnline isAvailable activeOrderId lastLocationAt";
const baselineFields =
  publicFields + " consentAt lastSampleAt lastGpsAcceptedAt location updatedAt";
// Match the exact accepted baseline. A lost comparison cannot cross withdrawal or a reservation.
const writeOptions = {
  returnDocument: "after",
  projection: publicFields,
  runValidators: true,
  writeConcern: { w: "majority", wtimeoutMS: 6000 },
};
function checkIdle(profile, onlineRequest) {
  if (profile.activeOrderId != null) throw new AppError("PARTNER_BUSY");
  if (!onlineRequest && (!profile.isOnline || !profile.consentAt))
    throw new AppError("FORBIDDEN");
}
export function partnerService(db, now = Date.now) {
  function model() {
    if (db.readyState !== 1) throw new AppError("SERVICE_UNAVAILABLE");
    return db.models.DeliveryPartner;
  }
  async function owned(identity) {
    requireRole(identity, "partner");
    const profile = await model()
      .findOne(
        { _id: identity.partnerId, userId: identity.userId },
        baselineFields,
      )
      .read("primary")
      .lean();
    if (!profile) throw new AppError("SERVICE_UNAVAILABLE");
    requirePartnerProfile(identity, profile);
    return profile;
  }
  async function accept(identity, refresh, fix, onlineRequest) {
    const profile = await owned(identity);
    checkIdle(profile, onlineRequest);
    const verified = await refresh();
    requirePartnerProfile(verified.identity, profile);
    const time = now();
    validateSample(fix, profile, time);
    const receipt = new Date(time);
    const guard = {
      _id: profile._id,
      userId: identity.userId,
      activeOrderId: null,
      isOnline: profile.isOnline,
      isAvailable: profile.isAvailable,
      consentAt: profile.consentAt ?? null,
      lastSampleAt: profile.lastSampleAt ?? null,
      lastGpsAcceptedAt: profile.lastGpsAcceptedAt ?? null,
      lastLocationAt: profile.lastLocationAt ?? null,
      updatedAt: profile.updatedAt ?? null,
    };
    const fields = {
      location: { type: "Point", coordinates: [fix.longitude, fix.latitude] },
      lastSampleAt: new Date(fix.timestamp),
      lastLocationAt: receipt,
      lastGpsAcceptedAt: receipt,
      lastAccuracyMeters: fix.accuracy,
      isAvailable: true,
    };
    if (onlineRequest) {
      fields.isOnline = true;
      fields.consentAt =
        profile.isOnline && profile.consentAt ? profile.consentAt : receipt;
    }
    const updated = await model()
      .findOneAndUpdate(guard, { $set: fields }, writeOptions)
      .lean();
    if (!updated) {
      // Diagnose once. Never retry a fix across a consent or reservation change.
      const current = await owned(identity);
      checkIdle(current, onlineRequest);
      validateSample(fix, current, now());
      throw new AppError("VERSION_CONFLICT");
    }
    return onlineRequest
      ? partnerDto(updated, verified.dto.user.name)
      : { receivedAt: receipt.toISOString(), trackingSeq: null };
  }
  return {
    async availability(identity, refresh, input) {
      if (input.isOnline) return accept(identity, refresh, input.fix, true);
      const verified = await refresh();
      requireRole(verified.identity, "partner");
      if (
        verified.identity.partnerId !== identity.partnerId ||
        verified.identity.userId !== identity.userId
      )
        throw new AppError("FORBIDDEN");
      const profile = await model()
        .findOneAndUpdate(
          {
            _id: identity.partnerId,
            userId: identity.userId,
            activeOrderId: null,
          },
          {
            $set: { isOnline: false, isAvailable: false },
            $unset: {
              location: 1,
              lastSampleAt: 1,
              lastLocationAt: 1,
              lastAccuracyMeters: 1,
              consentAt: 1,
            },
          },
          writeOptions,
        )
        .lean();
      if (!profile) {
        const current = await owned(identity);
        checkIdle(current, true);
        throw new AppError("VERSION_CONFLICT");
      }
      return partnerDto(profile, verified.dto.user.name);
    },
    idle(identity, refresh, fix) {
      return accept(identity, refresh, fix, false);
    },
  };
}
