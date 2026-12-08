import { Schema } from "mongoose";
import { options } from "./fields.js";
export const revokedSessionSchema = new Schema(
  {
    _id: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  options,
);
revokedSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
