import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
import { requireOrder } from "../auth/resources.js";
import { distanceMeters } from "../gps/distance.js";
const id = (value) => (value == null ? null : String(value));
const point = ({ coordinates: [longitude, latitude] }) => ({
  latitude,
  longitude,
});
export const summaryFields =
  "customerId partnerId pickupAddress dropoffAddress status version assignmentEpoch createdAt updatedAt";
export const detailFields =
  summaryFields +
  " pickupLocation dropoffLocation packageNotes isActiveAssignment trackingSeq offerExpiresAt statusHistory";
export function orderSummary(order) {
  return {
    id: String(order._id),
    customerId: String(order.customerId),
    partnerId: order.status === "PENDING" ? null : id(order.partnerId),
    pickupAddress: order.pickupAddress,
    dropoffAddress: order.dropoffAddress,
    status: order.status,
    version: order.version,
    assignmentEpoch: order.assignmentEpoch,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
  };
}
function liveLocation(actor, order) {
  const fix = order.latestLocation;
  if (
    actor.role === "partner" ||
    !fix ||
    !order.partnerId ||
    !order.isActiveAssignment ||
    !machine.live.includes(order.status) ||
    fix.assignmentEpoch !== order.assignmentEpoch ||
    fix.trackingSeq !== order.trackingSeq
  )
    return null;
  requireOrder(actor, order, "liveRead", fix.assignmentEpoch);
  const position = point(fix.location);
  const pickup = order.status === "ACCEPTED";
  return {
    ...position,
    accuracy: fix.accuracy,
    sampleAt: fix.sampleAt.toISOString(),
    receivedAt: fix.receivedAt.toISOString(),
    assignmentEpoch: fix.assignmentEpoch,
    trackingSeq: fix.trackingSeq,
    distanceTarget: pickup ? "PICKUP" : "DROPOFF",
    distanceMeters: distanceMeters(
      position,
      point(pickup ? order.pickupLocation : order.dropoffLocation),
    ),
  };
}
export function orderDetail(actor, order, partner) {
  requireOrder(actor, order, "detail");
  const history =
    actor.role === "partner"
      ? order.statusHistory.filter(
          (entry) =>
            entry.assignmentEpoch === order.assignmentEpoch &&
            String(entry.partnerId) === actor.partnerId,
        )
      : order.statusHistory;
  return {
    ...orderSummary(order),
    pickup: point(order.pickupLocation),
    dropoff: point(order.dropoffLocation),
    packageNotes: order.packageNotes ?? null,
    trackingSeq: order.trackingSeq,
    latestLocation: liveLocation(actor, order),
    partner: order.status === "PENDING" ? null : partner,
    offerExpiresAt:
      order.status === "ASSIGNED"
        ? (order.offerExpiresAt?.toISOString() ?? null)
        : null,
    statusHistory: history.map((entry) => ({
      status: entry.status,
      from: entry.from ?? null,
      changedBy: id(entry.changedBy),
      partnerId: id(entry.partnerId),
      timestamp: entry.timestamp.toISOString(),
      note: entry.note ?? null,
    })),
  };
}
