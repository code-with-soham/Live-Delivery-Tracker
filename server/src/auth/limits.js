import { createHmac, randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
import { ipKeyGenerator } from "express-rate-limit";
import { AppError } from "../middleware/errors.js";
import { emailSchema } from "./validation.js";

function limited(seconds) {
  const error = new AppError("RATE_LIMITED");
  error.retryAfter = Math.max(1, Math.ceil(seconds));
  throw error;
}
// Equal-length fixed windows keep expiry order identical to insertion order.
function budget(limit, windowMs, capacity, now) {
  const entries = new Map();
  let timer;
  function prune(time) {
    for (const [old, entry] of entries) {
      if (entry.until > time) break;
      entries.delete(old);
    }
  }
  function scheduleCleanup() {
    const first = entries.values().next().value;
    if (timer || !first) return;
    timer = setTimeout(
      () => {
        timer = undefined;
        prune(now());
        scheduleCleanup();
      },
      Math.max(1, Math.ceil(first.until - now())),
    ).unref();
  }
  return (key) => {
    const time = now();
    prune(time);
    let entry = entries.get(key);
    if (!entry) {
      if (entries.size >= capacity)
        limited((entries.values().next().value.until - time) / 1000);
      entry = { count: 0, until: time + windowMs };
      entries.set(key, entry);
      scheduleCleanup();
    }
    if (entry.count >= limit) limited((entry.until - time) / 1000);
    entry.count++;
  };
}
export function authLimits({
  attempts = 10,
  windowMs = 900000,
  capacity = 4096,
  concurrent = 2,
  now = () => performance.now(),
} = {}) {
  for (const value of [attempts, windowMs, capacity, concurrent])
    if (!Number.isSafeInteger(value) || value < 1)
      throw new Error("Invalid authentication budget");
  const secret = randomBytes(32);
  const key = (value) =>
    createHmac("sha256", secret).update(value).digest("base64url");
  const peerBudget = budget(attempts, windowMs, capacity, now);
  const accountBudget = budget(attempts, windowMs, capacity, now);
  let active = 0;
  return {
    peer(req, res, next) {
      const address = req.socket.remoteAddress;
      if (!address) throw new AppError("SERVICE_UNAVAILABLE");
      peerBudget(key(ipKeyGenerator(address)));
      next();
    },
    async run(body, operation) {
      const email = emailSchema.safeParse(body?.email);
      if (email.success) accountBudget(key(email.data));
      if (active >= concurrent) limited(1);
      active++;
      try {
        return await operation();
      } finally {
        active--;
      }
    },
  };
}
