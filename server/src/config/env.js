import { z } from "zod";
import { selectDatabase } from "./db.js";

function validUri(value) {
  if (/<|>|REPLACE_WITH|YOUR_PASSWORD/i.test(value)) return false;
  try {
    selectDatabase(value);
    return true;
  } catch {
    return false;
  }
}
function validOrigin(value) {
  try {
    const url = new URL(value);
    return ["https:", "http:"].includes(url.protocol) && value === url.origin;
  } catch {
    return false;
  }
}
const boundedCount = (max, fallback) =>
  z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().min(1).max(max))
    .default(fallback);
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(65535)),
    AUTH_COUNTER_CAPACITY: boundedCount(16384, 4096),
    AUTH_MAX_CONCURRENT: boundedCount(4, 2),
    MONGO_URI: z.string().refine(validUri),
    JWT_SECRET: z
      .string()
      .refine(
        (value) =>
          Buffer.byteLength(value.trim()) >= 32 &&
          !/REPLACE_WITH|CHANGE.?ME|PLACEHOLDER|^<.*>$|^(.)\1+$/i.test(value),
      ),
    JWT_ISSUER: z.string().trim().min(1),
    JWT_AUDIENCE: z.string().trim().min(1),
    CLIENT_ORIGIN: z.string().refine(validOrigin),
    DEMO_MODE: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  })
  .refine((env) => env.NODE_ENV !== "production" || env.DEMO_MODE, {
    path: ["DEMO_MODE"],
  });
export class ConfigurationError extends Error {}
export function readConfig(source) {
  const result = schema.safeParse(source);
  if (!result.success) {
    const fields = new Set(result.error.issues.map((issue) => issue.path[0]));
    throw new ConfigurationError(
      "Invalid server configuration: " + [...fields].join(", "),
    );
  }
  return Object.freeze(result.data);
}
