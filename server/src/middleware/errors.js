import { ZodError } from "zod";
import mongoose from "mongoose";
import { DatabaseError } from "../config/db.js";

const catalogue = {
  REGISTRATION_CLOSED: [403, "Registration is closed"],
  INVALID_CREDENTIALS: [401, "Invalid credentials"],
  AUTH_REQUIRED: [401, "Authentication required"],
  INVALID_TOKEN: [401, "Invalid token"],
  INVALID_COORDINATES: [400, "Invalid coordinates"],
  INVALID_TIMESTAMP: [400, "Invalid sample time"],
  POOR_ACCURACY: [400, "Unacceptable accuracy"],
  IMPLAUSIBLE_SPEED: [400, "Implausible speed"],
  STALE_SAMPLE: [409, "Stale sample"],
  ASSIGNMENT_LIMIT_REACHED: [409, "Assignment limit reached"],
  OFFER_EXPIRED: [409, "Offer expired"],
  PARTNER_BUSY: [409, "Partner is reserved"],
  VALIDATION_ERROR: [400, "Invalid input"],
  FORBIDDEN: [403, "Forbidden"],
  NOT_FOUND: [404, "Not found"],
  VERSION_CONFLICT: [409, "Version conflict"],
  IDEMPOTENCY_CONFLICT: [
    409,
    "Idempotency key already used for a different request",
  ],
  INVALID_TRANSITION: [409, "Invalid transition"],
  DUPLICATE_EMAIL: [409, "Email already registered"],
  PAYLOAD_TOO_LARGE: [413, "Payload too large"],
  RATE_LIMITED: [429, "Too many requests"],
  INTERNAL_ERROR: [500, "Internal server error"],
  SERVICE_UNAVAILABLE: [503, "Service unavailable"],
};
export class AppError extends Error {
  constructor(code, securityEvent) {
    super(code);
    this.code = code;
    this.securityEvent = securityEvent;
  }
}
function classify(err) {
  if (err instanceof AppError && Object.hasOwn(catalogue, err.code))
    return err.code;
  if (err.type === "entity.too.large") return "PAYLOAD_TOO_LARGE";
  if (
    [
      "entity.parse.failed",
      "encoding.unsupported",
      "charset.unsupported",
      "request.size.invalid",
      "request.aborted",
    ].includes(err.type) ||
    err instanceof ZodError ||
    err instanceof mongoose.Error.ValidationError ||
    err instanceof mongoose.Error.CastError
  )
    return "VALIDATION_ERROR";
  if (err.code === 11000 && err.keyPattern?.email === 1)
    return "DUPLICATE_EMAIL";
  if (
    err.code === 50 ||
    err.hasErrorLabel?.("UnknownTransactionCommitResult") ||
    err instanceof mongoose.mongo.MongoWriteConcernError ||
    err instanceof mongoose.mongo.MongoOperationTimeoutError ||
    err instanceof DatabaseError ||
    err instanceof mongoose.mongo.MongoNetworkError ||
    err instanceof mongoose.mongo.MongoServerSelectionError ||
    err instanceof mongoose.Error.MongooseServerSelectionError
  )
    return "SERVICE_UNAVAILABLE";
  return "INTERNAL_ERROR";
}
export function errorHandler(err, req, res, next) {
  void next; // Express identifies error handlers by their four arguments.
  const code = classify(err);
  res.locals.errorCode = code;
  const category = {
    INVALID_CREDENTIALS: "authentication_failed",
    AUTH_REQUIRED: "authentication_failed",
    INVALID_TOKEN:
      err.securityEvent === "account_inactive"
        ? "account_inactive"
        : "invalid_token",
    FORBIDDEN: "authorization_denied",
    RATE_LIMITED: "rate_limited",
    NOT_FOUND:
      err.securityEvent === "authorization_denied"
        ? "authorization_denied"
        : undefined,
  }[code];
  if (category) res.locals.securityEvent = category;
  if (code === "RATE_LIMITED" && Number.isSafeInteger(err.retryAfter))
    res.set("Retry-After", String(err.retryAfter));
  if (res.headersSent) {
    res.destroy();
    return;
  }
  const [status, message] = catalogue[code];
  res.status(status).json({
    ok: false,
    error: { code, message, requestId: res.locals.requestId },
  });
}
