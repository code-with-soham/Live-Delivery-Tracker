import { Schema } from "mongoose";
import { options, ref, text, counter } from "./fields.js";
export const notificationSchema = new Schema(
  {
    userId: ref("User"),
    orderId: ref("Order"),
    version: counter,
    type: {
      type: String,
      required: true,
      enum: [
        "ORDER_ASSIGNED",
        "STATUS_CHANGED",
        "DELIVERY_COMPLETED",
        "DELIVERY_CANCELLED",
        "DELIVERY_FAILED",
        "ORDER_RELEASED",
      ],
    },
    message: text,
    isRead: { type: Boolean, default: false, required: true },
  },
  { ...options, timestamps: true },
);
notificationSchema.index(
  { userId: 1, orderId: 1, version: 1, type: 1 },
  { unique: true },
);
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
