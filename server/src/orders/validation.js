import { z } from "zod";
import { pagination, status } from "../middleware/validation.js";
import { AppError } from "../middleware/errors.js";

const boundedText = (min, max) =>
  z.string().refine((value) => {
    const length = Array.from(value).length;
    return length >= min && length <= max;
  });
const address = boundedText(1, 200)
  .transform((value) => value.trim())
  .pipe(z.string().min(1));
const point = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const createBody = z.strictObject({
  pickupAddress: address,
  dropoffAddress: address,
  pickup: point,
  dropoff: point,
  packageNotes: boundedText(0, 300).optional(),
});
export const listQuery = pagination()
  .extend({ status: status.optional() })
  .refine(({ page, limit }) => Number.isSafeInteger((page - 1) * limit));
export const cancelBody = z.strictObject({
  expectedVersion: z.int().nonnegative(),
  reason: boundedText(1, 300).optional(),
});
export function createKey(req) {
  const values = req.headersDistinct["idempotency-key"];
  if (values?.length !== 1) throw new AppError("VALIDATION_ERROR");
  return boundedText(16, 80)
    .transform((value) => value.trim())
    .pipe(boundedText(16, 80))
    .parse(values[0]);
}
