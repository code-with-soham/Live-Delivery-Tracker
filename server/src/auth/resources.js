import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
import { AppError } from "../middleware/errors.js";
import { requireRole } from "./authorization.js";
import { objectId } from "../middleware/validation.js";

function sameId(left, right) {
  const a = left?.toString(),
    b = right?.toString();
  return objectId.safeParse(a).success && a.toLowerCase() === b?.toLowerCase();
}
function hidden() {
  throw new AppError("NOT_FOUND", "authorization_denied");
}
export function requireNotification(identity, notification) {
  requireRole(identity, "customer", "partner", "admin");
  if (!notification || !sameId(identity.userId, notification.userId)) hidden();
}
export function requirePartnerProfile(identity, profile) {
  requireRole(identity, "partner");
  if (
    !profile ||
    !sameId(identity.userId, profile.userId) ||
    !sameId(identity.partnerId, profile._id)
  )
    hidden();
}
export function requireOrder(identity, order, action, epoch) {
  const roles = {
    detail: ["customer", "admin", "partner"],
    history: ["customer", "admin"],
    cancel: ["customer", "admin"],
    liveRead: ["customer", "admin"],
    liveWrite: ["partner"],
    operational: ["admin"],
  };
  requireRole(identity, ...(Object.hasOwn(roles, action) ? roles[action] : []));
  if (!order || !machine.states.includes(order.status)) hidden();
  if (
    identity.role === "customer" &&
    !sameId(order.customerId, identity.userId)
  )
    hidden();
  if (
    identity.role === "partner" &&
    (!sameId(order.partnerId, identity.partnerId) ||
      order.isActiveAssignment !== true ||
      !machine.reserved.includes(order.status))
  )
    hidden();
  if (
    action === "cancel" &&
    !machine.transitions.some(
      (edge) =>
        edge.operation === "cancel" &&
        edge.from === order.status &&
        edge.actors.includes(
          identity.role === "customer" ? "customer_owner" : identity.role,
        ),
    )
  )
    throw new AppError("INVALID_TRANSITION");
  // These checks authorize access. Mutation services must also enforce transition/version CAS.
  if (action === "liveWrite" || action === "liveRead") {
    if (
      !machine.live.includes(order.status) ||
      order.isActiveAssignment !== true ||
      !Number.isSafeInteger(epoch) ||
      epoch < 1 ||
      epoch !== order.assignmentEpoch
    )
      hidden();
  }
}
const releaseOutcomes = new Map([
  ["reject", "REJECTED"],
  ["expire", "EXPIRED"],
  ["unassign", "UNASSIGNED"],
]);
// Read only this partner's completed assignment segment. A new assignment ends any incomplete segment.
export function partnerHistory(identity, order) {
  requireRole(identity, "partner");
  if (
    !order ||
    !objectId.safeParse(order._id?.toString()).success ||
    !identity.partnerId
  )
    return [];
  const rows = [];
  let start;
  for (const entry of order.statusHistory ?? []) {
    if (entry.from === "PENDING" && entry.status === "ASSIGNED") {
      start = sameId(identity.partnerId, entry.partnerId) ? entry : null;
      continue;
    }
    if (!start) continue;
    if (entry.status !== "PENDING" && !machine.terminal.includes(entry.status))
      continue;
    const outcome =
      entry.status === "PENDING"
        ? releaseOutcomes.get(entry.operation)
        : entry.status;
    if (
      outcome &&
      sameId(start.partnerId, entry.partnerId) &&
      Number.isSafeInteger(start.assignmentEpoch) &&
      start.assignmentEpoch > 0 &&
      entry.assignmentEpoch === start.assignmentEpoch
    )
      rows.push({
        orderId: String(order._id),
        assignmentEpoch: start.assignmentEpoch,
        assignedAt: start.timestamp.toISOString(),
        endedAt: entry.timestamp.toISOString(),
        outcome,
      });
    start = null;
  }
  return rows.reverse();
}
