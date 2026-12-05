import { Schema } from "mongoose";
import policy from "../../../docs/contracts/gps-policy.json" with { type: "json" };
import { options, ref, counter, point, accuracy } from "./fields.js";
export const locationSchema = new Schema(
  {
    orderId: ref("Order"),
    partnerId: ref("DeliveryPartner"),
    assignmentEpoch: counter,
    trackingSeq: counter,
    location: { type: point, required: true },
    accuracyMeters: { ...accuracy, required: true },
    sampleAt: { type: Date, required: true },
    recordedAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true,
    },
  },
  options,
);
locationSchema.index({ orderId: 1, trackingSeq: 1 }, { unique: true });
locationSchema.index({ orderId: 1, recordedAt: 1 });
locationSchema.index(
  { recordedAt: 1 },
  { expireAfterSeconds: policy.historyRetentionSeconds },
);
