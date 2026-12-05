import { Schema } from "mongoose";

export const options = {
  bufferCommands: false,
  autoCreate: false,
  autoIndex: false,
  versionKey: false,
  strict: "throw",
};
export const embedded = { _id: false, strict: "throw" };
export const ref = (model, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: model,
  required,
});
export const text = { type: String, required: true, trim: true };
export const counter = {
  type: Number,
  required: true,
  min: 0,
  validate: Number.isSafeInteger,
};
export const accuracy = {
  type: Number,
  min: 0,
  max: 250,
  validate: Number.isFinite,
};
export function validCoordinates(pair) {
  return (
    Array.isArray(pair) &&
    pair.length === 2 &&
    Number.isFinite(pair[0]) &&
    Math.abs(pair[0]) <= 180 &&
    Number.isFinite(pair[1]) &&
    Math.abs(pair[1]) <= 90
  );
}
export const point = new Schema(
  {
    type: { type: String, required: true, enum: ["Point"] },
    coordinates: {
      type: [Schema.Types.Mixed],
      default: undefined,
      required: true,
      castNonArrays: false,
      validate: validCoordinates,
    },
  },
  embedded,
);
