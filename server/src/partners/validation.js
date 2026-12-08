import { z } from "zod";
import { fixSchema } from "../gps/policy.js";
export const availabilitySchema = z.discriminatedUnion("isOnline", [
  z.strictObject({ isOnline: z.literal(false) }),
  z.strictObject({
    isOnline: z.literal(true),
    consent: z.literal(true),
    fix: fixSchema,
  }),
]);
