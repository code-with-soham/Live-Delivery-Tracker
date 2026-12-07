import jwt from "jsonwebtoken";
import { AppError } from "../middleware/errors.js";
const lifetime = 7200;
export function signToken(user, config) {
  if (!user.isActive) throw new AppError("INVALID_CREDENTIALS");
  return jwt.sign({ role: user.role }, config.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: lifetime,
    subject: user.id,
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
  });
}
export function verifiedSubject(header, config) {
  if (header === undefined) throw new AppError("AUTH_REQUIRED");
  const match =
    /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
  if (!match) throw new AppError("INVALID_TOKEN");
  try {
    const claims = jwt.verify(match[1], config.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: config.JWT_ISSUER,
      audience: config.JWT_AUDIENCE,
    });
    if (
      typeof claims.sub === "string" &&
      /^[a-f\d]{24}$/i.test(claims.sub) &&
      claims.aud === config.JWT_AUDIENCE &&
      Number.isSafeInteger(claims.iat) &&
      claims.iat > 0 &&
      claims.iat <= Math.floor(Date.now() / 1000) &&
      Number.isSafeInteger(claims.exp) &&
      claims.exp - claims.iat === lifetime &&
      ["customer", "partner", "admin"].includes(claims.role)
    )
      return claims.sub;
  } catch {
    /* Every verification failure has the same public response. */
  }
  throw new AppError("INVALID_TOKEN");
}
