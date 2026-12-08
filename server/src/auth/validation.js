import { z } from "zod";
export const passwordSchema = z
  .string()
  .refine(
    (value) =>
      Array.from(value).length >= 8 && Buffer.byteLength(value, "utf8") <= 72,
  );
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email());
const credentials = {
  email: emailSchema,
  password: passwordSchema,
};
const name = z
  .string()
  .trim()
  .refine(
    (value) => Array.from(value).length >= 2 && Array.from(value).length <= 80,
  );
const partner = z.strictObject({
  ...credentials,
  name,
  role: z.literal("partner"),
  vehicleType: z.enum(["bike", "scooter", "car", "van"]),
});
const customer = z.strictObject({
  ...credentials,
  name,
  role: z.literal("customer"),
});
export const registrationSchema = z.discriminatedUnion("role", [
  customer,
  partner,
]);
export const provisioningSchema = z.discriminatedUnion("role", [
  customer,
  partner,
  customer.extend({ role: z.literal("admin") }),
]);
export const loginSchema = z.strictObject(credentials);
