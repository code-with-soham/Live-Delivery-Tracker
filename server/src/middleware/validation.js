import { z } from "zod";
import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
export const objectId = z.string().regex(/^[a-f\d]{24}$/i);
export const role = z.enum(["customer", "partner", "admin"]);
export const status = z.enum(machine.states);
export const idParams = z.strictObject({ id: objectId });
const positiveInteger = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().positive());
export function pagination(maximum = 100, defaultLimit = 20) {
  return z.strictObject({
    page: positiveInteger.default(1),
    limit: positiveInteger.pipe(z.number().max(maximum)).default(defaultLimit),
  });
}
export function validateRequest(schemas) {
  return (req, res, next) => {
    const input = {};
    for (const [part, schema] of Object.entries(schemas)) {
      if (!["params", "body", "query"].includes(part))
        throw new Error("Unknown request component");
      input[part] = schema.parse(req[part]);
    }
    res.locals.input = input;
    next();
  };
}
