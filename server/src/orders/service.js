import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
import { requireRole } from "../auth/authorization.js";
import { requireOrder } from "../auth/resources.js";
import { AppError } from "../middleware/errors.js";
import { fingerprint, isCreateCollision } from "./idempotency.js";
import {
  summaryFields,
  detailFields,
  orderDetail,
  orderSummary,
} from "./serialization.js";

export const customerListIndex = { customerId: 1, createdAt: -1 };
const writeConcern = { w: "majority", wtimeoutMS: 6000 };
const geo = ({ longitude, latitude }) => ({
  type: "Point",
  coordinates: [longitude, latitude],
});
function scope(actor, id) {
  switch (actor.role) {
    case "customer":
      return { _id: id, customerId: actor.userId };
    case "admin":
      return { _id: id };
    case "partner":
      return {
        _id: id,
        partnerId: actor.partnerId,
        isActiveAssignment: true,
        status: { $in: machine.reserved },
      };
    default:
      throw new AppError("FORBIDDEN");
  }
}
export function orderService(db) {
  function models() {
    if (db.readyState !== 1) throw new AppError("SERVICE_UNAVAILABLE");
    return db.models;
  }
  async function serialize(actor, order) {
    requireOrder(actor, order, "detail");
    let partner = null;
    if (order.partnerId && order.status !== "PENDING") {
      const { DeliveryPartner, User } = models();
      const association = { _id: order.partnerId };
      if (actor.role === "partner") {
        association.userId = actor.userId;
        association.activeOrderId = order._id;
      }
      const profile = await DeliveryPartner.findOne(
        association,
        "userId vehicleType",
      )
        .read("primary")
        .lean();
      if (actor.role === "partner" && !profile)
        throw new AppError("NOT_FOUND", "authorization_denied");
      const user =
        profile &&
        (await User.findById(profile.userId, "name").read("primary").lean());
      if (user) partner = { name: user.name, vehicleType: profile.vehicleType };
    }
    return orderDetail(actor, order, partner);
  }
  return {
    async create(refresh, key, input) {
      const actor = await refresh();
      requireRole(actor, "customer");
      const { Order } = models();
      const customerId = actor.userId,
        hash = fingerprint(input);
      const data = {
        customerId,
        createKey: key,
        createRequestHash: hash,
        pickupAddress: input.pickupAddress,
        dropoffAddress: input.dropoffAddress,
        pickupLocation: geo(input.pickup),
        dropoffLocation: geo(input.dropoff),
        packageNotes: input.packageNotes,
        status: "PENDING",
        statusHistory: [
          {
            status: "PENDING",
            operation: "create",
            assignmentEpoch: 0,
            changedBy: customerId,
            timestamp: new Date(),
          },
        ],
      };
      let created;
      try {
        [created] = await Order.create([data], { writeConcern });
      } catch (error) {
        if (!isCreateCollision(error)) throw error;
        let winner;
        try {
          winner = await Order.findOne(
            { customerId, createKey: key },
            detailFields + " latestLocation createRequestHash",
          )
            .read("primary")
            .readConcern("majority")
            .maxTimeMS(5000)
            .lean();
        } catch {
          throw new AppError("SERVICE_UNAVAILABLE");
        }
        if (!winner || !/^[a-f0-9]{64}$/.test(winner.createRequestHash ?? ""))
          throw new AppError("SERVICE_UNAVAILABLE");
        if (winner.createRequestHash !== hash)
          throw new AppError("IDEMPOTENCY_CONFLICT");
        return serialize(actor, winner);
      }
      return serialize(actor, created);
    },
    async list(actor, { page, limit, status }) {
      requireRole(actor, "customer");
      const { Order } = models();
      const filter = { customerId: actor.userId };
      if (status) filter.status = status;
      const total = await Order.countDocuments(filter)
        .hint(customerListIndex)
        .maxTimeMS(5000);
      const offset = (page - 1) * limit;
      const rows =
        offset >= total
          ? []
          : await Order.find(filter, summaryFields)
              .hint(customerListIndex)
              .sort({ createdAt: -1, _id: -1 })
              .skip(offset)
              .limit(limit)
              .maxTimeMS(5000)
              .lean();
      return { items: rows.map(orderSummary), page, limit, total };
    },
    async detail(actor, id) {
      const fields =
        actor.role === "partner"
          ? detailFields
          : detailFields + " latestLocation";
      const order = await models()
        .Order.findOne(scope(actor, id), fields)
        .read("primary")
        .lean();
      return serialize(actor, order);
    },
    async cancel(refresh, id, { expectedVersion, reason }) {
      const { Order, Notification, DeliveryPartner } = models();
      return db.transaction(
        async (session) => {
          const actor = await refresh();
          requireRole(actor, "customer", "admin");
          const target = scope(actor, id);
          const current = await Order.findOne(
            target,
            "customerId status version isActiveAssignment partnerId assignmentEpoch offerExpiresAt",
          )
            .session(session)
            .lean();
          requireOrder(actor, current, "detail");
          if (current.version !== expectedVersion)
            throw new AppError("VERSION_CONFLICT");
          requireOrder(actor, current, "cancel");
          if (current.status !== "PENDING")
            throw new AppError("SERVICE_UNAVAILABLE");
          if (
            current.isActiveAssignment !== false ||
            current.partnerId ||
            current.offerExpiresAt ||
            (await DeliveryPartner.exists({ activeOrderId: id }).session(
              session,
            ))
          )
            throw new AppError("SERVICE_UNAVAILABLE");
          const guard = {
            ...target,
            status: "PENDING",
            version: expectedVersion,
            partnerId: null,
            isActiveAssignment: false,
            offerExpiresAt: null,
            assignmentEpoch: current.assignmentEpoch,
          };
          const entry = {
            from: "PENDING",
            status: "CANCELLED",
            operation: "cancel",
            assignmentEpoch: current.assignmentEpoch,
            changedBy: actor.userId,
            timestamp: new Date(),
            note: reason,
          };
          const order = await Order.findOneAndUpdate(
            guard,
            {
              $set: { status: "CANCELLED" },
              $inc: { version: 1, assignmentEpoch: 1 },
              $push: { statusHistory: entry },
              $unset: { latestLocation: 1 },
            },
            {
              session,
              returnDocument: "after",
              projection: detailFields,
              runValidators: true,
            },
          ).lean();
          if (!order) throw new AppError("VERSION_CONFLICT");
          await Notification.create(
            [
              {
                userId: order.customerId,
                orderId: order._id,
                version: order.version,
                type: "DELIVERY_CANCELLED",
                message: "Delivery cancelled",
              },
            ],
            { session },
          );
          return orderDetail(actor, order, null);
        },
        {
          readPreference: "primary",
          readConcern: { level: "snapshot" },
          writeConcern,
          maxCommitTimeMS: 6000,
          timeoutMS: 15000,
        },
      );
    },
  };
}
