import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
import gps from "../../../docs/contracts/gps-policy.json" with { type: "json" };
import { requireRole } from "../auth/authorization.js";
import { requireOrder, sameId } from "../auth/resources.js";
import { dispatchEligible } from "../gps/policy.js";
import { AppError } from "../middleware/errors.js";
import { objectId } from "../middleware/validation.js";
import { countAssignments, findRule } from "./rules.js";

// Internal capability for the future expiry worker. A JSON role cannot impersonate it.
export const expiryWorker = Symbol("expiry");
const validCounter = (n) => Number.isSafeInteger(n) && n >= 0;
const unavailable = () => {
  throw new AppError("SERVICE_UNAVAILABLE");
};
const invalid = () => {
  throw new AppError("VALIDATION_ERROR");
};

function authorize(actor, operation, order, association) {
  if (actor === expiryWorker) {
    if (operation !== "expire") throw new AppError("FORBIDDEN");
    if (!order) throw new AppError("NOT_FOUND");
    return "system";
  }
  const roles = [
    ...new Set(
      machine.transitions
        .filter((edge) => edge.operation === operation)
        .flatMap((edge) => edge.actors)
        .map((a) =>
          a === "customer_owner"
            ? "customer"
            : a === "assigned_partner"
              ? "partner"
              : a,
        ),
    ),
  ];
  if (!roles.length) throw new AppError("INVALID_TRANSITION");
  requireRole(actor, ...roles);
  requireOrder(actor, order, "detail");
  // A stale or broken reverse link must not reveal a version to a former partner.
  if (
    actor.role === "partner" &&
    (!sameId(association?._id, order.partnerId) ||
      !sameId(association?.activeOrderId, order._id) ||
      !sameId(association?.userId, actor.userId))
  )
    throw new AppError("NOT_FOUND", "authorization_denied");
  return actor.role;
}

function effectsFor({ from, to, operation }) {
  const reserve = operation === "assign";
  const terminal = machine.terminal.includes(to);
  const release =
    machine.reserved.includes(from) && (terminal || to === machine.initial);
  const advanceEpoch = reserve || release || terminal;
  const notification =
    {
      ASSIGNED: "ORDER_ASSIGNED",
      PENDING: "ORDER_RELEASED",
      CANCELLED: "DELIVERY_CANCELLED",
      DELIVERED: "DELIVERY_COMPLETED",
      FAILED: "DELIVERY_FAILED",
    }[to] ?? "STATUS_CHANGED";
  return {
    executable: from === machine.initial && operation === "cancel",
    reservation: reserve ? "reserve" : release ? "release" : "unchanged",
    advanceEpoch,
    clearSnapshot: advanceEpoch,
    excludePartner: operation === "expire" || operation === "reject",
    offer: reserve ? "start" : from === "ASSIGNED" ? "clear" : "unchanged",
    notification,
    notifyPartner: reserve || machine.reserved.includes(from),
    custody:
      to === "PICKED_UP"
        ? "take"
        : to === "FAILED"
          ? "manual-resolution"
          : to === "DELIVERED"
            ? "deliver"
            : "unchanged",
  };
}

// 'association' is trusted server context: the selected candidate on assign,
// the current reverse reservation on reserved edges, or explicit null on PENDING cancel.
// expectedEpoch is captured by the server, never an additional REST field.
export function evaluateTransition({
  order,
  actor,
  operation,
  to,
  expectedVersion,
  expectedEpoch,
  association,
  reason,
  now,
  executableOnly = false,
}) {
  const role = authorize(actor, operation, order, association);
  if (
    !validCounter(expectedVersion) ||
    !Number.isSafeInteger(now) ||
    !Number.isFinite(new Date(now).getTime())
  )
    invalid();
  if (!validCounter(order.version) || !validCounter(order.assignmentEpoch))
    unavailable();
  if (expectedVersion !== order.version) throw new AppError("VERSION_CONFLICT");
  if (operation === "status" && to === undefined) invalid();
  const edge = findRule(order.status, operation, role, to);
  if (!edge) throw new AppError("INVALID_TRANSITION");
  const effects = effectsFor(edge);
  if (executableOnly && !effects.executable) unavailable();
  if (
    order.version === Number.MAX_SAFE_INTEGER ||
    (effects.advanceEpoch && order.assignmentEpoch === Number.MAX_SAFE_INTEGER)
  )
    unavailable();
  const needsReason =
    operation === "unassign" ||
    operation === "fail" ||
    (operation === "cancel" && edge.from === "ACCEPTED");
  if (
    (needsReason || reason !== undefined) &&
    (typeof reason !== "string" ||
      !reason.length ||
      (needsReason && !reason.trim()) ||
      Array.from(reason).length > 300)
  )
    invalid();
  if (machine.reserved.includes(edge.from)) {
    if (
      order.isActiveAssignment !== true ||
      !order.assignmentEpoch ||
      !sameId(association?._id, order.partnerId) ||
      !sameId(association?.activeOrderId, order._id)
    ) {
      if (role === "partner")
        throw new AppError("NOT_FOUND", "authorization_denied");
      unavailable();
    }
    if (expectedEpoch !== order.assignmentEpoch)
      throw new AppError("VERSION_CONFLICT");
    if (edge.from === "ASSIGNED") {
      const expires = order.offerExpiresAt?.getTime?.();
      if (!Number.isFinite(expires)) unavailable();
      if (edge.to === "ACCEPTED" && now >= expires)
        throw new AppError("OFFER_EXPIRED");
      if (operation === "expire" && now < expires)
        throw new AppError("INVALID_TRANSITION");
    }
  } else {
    if (
      order.isActiveAssignment !== false ||
      order.partnerId != null ||
      order.offerExpiresAt != null
    )
      unavailable();
    if (operation === "assign") {
      if (!Array.isArray(order.statusHistory)) unavailable();
      if (
        countAssignments(order.statusHistory) >= machine.maxAssignmentsPerOrder
      )
        throw new AppError("ASSIGNMENT_LIMIT_REACHED");
      if (
        !objectId.safeParse(association?._id?.toString()).success ||
        !dispatchEligible(association, now) ||
        order.rejectedPartnerIds?.some((id) => sameId(id, association._id))
      )
        throw new AppError("PARTNER_BUSY");
    } else if (association !== null) unavailable();
  }
  return {
    from: edge.from,
    to: edge.to,
    operation,
    effects,
    offerExpiresAt:
      operation === "assign" ? new Date(now + gps.offerExpiryMs) : null,
    history: {
      from: edge.from,
      status: edge.to,
      operation,
      changedBy: actor === expiryWorker ? null : actor.userId,
      timestamp: new Date(now),
      assignmentEpoch:
        operation === "assign"
          ? order.assignmentEpoch + 1
          : order.assignmentEpoch,
      ...(association ? { partnerId: association._id } : {}),
      ...(reason !== undefined ? { note: reason } : {}),
    },
  };
}
