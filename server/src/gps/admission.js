import { performance } from "node:perf_hooks";
import policy from "../../../docs/contracts/gps-policy.json" with { type: "json" };
import { AppError } from "../middleware/errors.js";
import { requireRole } from "../auth/authorization.js";
import { objectId } from "../middleware/validation.js";

const minute = 60000;
// Keep entries ordered by most recent charge. Never evict a live budget for a new identity.
export function gpsAdmission({
  now = () => performance.now(),
  capacity = 4096,
} = {}) {
  if (!Number.isSafeInteger(capacity) || capacity < 1)
    throw new Error("Invalid GPS budget capacity");
  const entries = new Map();
  let timer;
  function prune(time) {
    for (const [key, times] of entries) {
      if (times.at(-1) > time - minute) break;
      entries.delete(key);
    }
  }
  function schedule() {
    if (timer || !entries.size) return;
    const expires = entries.values().next().value.at(-1) + minute;
    timer = setTimeout(
      () => {
        timer = undefined;
        prune(now());
        schedule();
      },
      Math.max(1, Math.ceil(expires - now())),
    ).unref();
  }
  function reject(ms) {
    const err = new AppError("RATE_LIMITED");
    err.retryAfter = Math.max(1, Math.ceil(ms / 1000));
    throw err;
  }
  return function charge(identity) {
    requireRole(identity, "partner");
    if (!objectId.safeParse(identity.partnerId).success)
      throw new AppError("FORBIDDEN");
    const key = identity.partnerId.toLowerCase(),
      time = now();
    prune(time);
    const times = entries.get(key) ?? [];
    while (times.length && times[0] <= time - minute) times.shift();
    if (times.length >= policy.attemptLimitPerMinutePerPartner)
      reject(times[0] + minute - time);
    if (!entries.has(key) && entries.size >= capacity)
      reject(entries.values().next().value.at(-1) + minute - time);
    times.push(time);
    entries.delete(key);
    entries.set(key, times);
    schedule();
  };
}
