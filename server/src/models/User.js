import { Schema } from "mongoose";
import { options, text } from "./fields.js";
export const userSchema = new Schema(
  {
    name: text,
    email: { ...text, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      required: true,
      enum: ["customer", "partner", "admin"],
    },
    isActive: { type: Boolean, required: true, default: true },
  },
  { ...options, timestamps: true },
);
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ role: 1 });
