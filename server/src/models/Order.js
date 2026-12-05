import { Schema } from "mongoose";
import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
import {
  options,
  embedded,
  ref,
  point,
  text,
  counter,
  accuracy,
} from "./fields.js";

const state = { type: String, enum: machine.states, required: true };
const history = new Schema(
  {
    status: state,
    from: { ...state, required: false },
    operation: text,
    assignmentEpoch: counter,
    changedBy: ref("User", false),
    partnerId: ref("DeliveryPartner", false),
    timestamp: { type: Date, required: true },
    note: String,
  },
  embedded,
);
const snapshot = new Schema(
  {
    location: { type: point, required: true },
    accuracy: { ...accuracy, required: true },
    sampleAt: { type: Date, required: true },
    receivedAt: { type: Date, required: true },
    assignmentEpoch: counter,
    trackingSeq: counter,
  },
  embedded,
);
function countAssignments(entries) {
  return entries.filter(
    (entry) => entry?.from === "PENDING" && entry.status === "ASSIGNED",
  ).length;
}
export const orderSchema = new Schema(
  {
    customerId: ref("User"),
    partnerId: ref("DeliveryPartner", false),
    pickupAddress: text,
    dropoffAddress: text,
    pickupLocation: { type: point, required: true },
    dropoffLocation: { type: point, required: true },
    packageNotes: String,
    status: { ...state, default: machine.initial },
    version: { ...counter, default: 0 },
    assignmentEpoch: { ...counter, default: 0 },
    trackingSeq: { ...counter, default: 0 },
    statusHistory: {
      type: [history],
      required: true,
      validate: (entries) =>
        entries.length > 0 &&
        entries.every((entry) => entry != null) &&
        countAssignments(entries) <= machine.maxAssignmentsPerOrder,
    },
    latestLocation: snapshot,
    offerExpiresAt: Date,
    isActiveAssignment: { type: Boolean, required: true, default: false },
    createKey: text,
    createRequestHash: text,
    rejectedPartnerIds: [ref("DeliveryPartner")],
  },
  { ...options, timestamps: true },
);
orderSchema.virtual("assignmentCount").get(function () {
  return countAssignments(this.statusHistory);
});
orderSchema.index({ customerId: 1, createKey: 1 }, { unique: true });
orderSchema.index(
  { partnerId: 1 },
  { unique: true, partialFilterExpression: { isActiveAssignment: true } },
);
orderSchema.index({ customerId: 1, createdAt: -1 });
orderSchema.index({ partnerId: 1, status: 1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ status: 1, offerExpiresAt: 1 });
