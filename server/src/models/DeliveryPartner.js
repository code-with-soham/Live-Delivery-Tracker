import { Schema } from "mongoose";
import { options, point, ref, accuracy } from "./fields.js";
export const partnerSchema = new Schema(
  {
    userId: ref("User"),
    vehicleType: {
      type: String,
      required: true,
      enum: ["bike", "scooter", "car", "van"],
    },
    isOnline: { type: Boolean, default: false, required: true },
    isAvailable: { type: Boolean, default: false, required: true },
    activeOrderId: ref("Order", false),
    location: point,
    lastSampleAt: Date,
    lastLocationAt: Date,
    lastAccuracyMeters: accuracy,
    consentAt: Date,
    lastGpsAcceptedAt: Date,
  },
  options,
);
partnerSchema.index({ userId: 1 }, { unique: true });
partnerSchema.index({ location: "2dsphere" });
partnerSchema.index({ isOnline: 1, isAvailable: 1, lastLocationAt: -1 });
partnerSchema.index(
  { activeOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { activeOrderId: { $type: "objectId" } },
  },
);
