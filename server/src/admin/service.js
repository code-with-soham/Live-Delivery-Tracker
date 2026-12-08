import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };
import { requireRole } from "../auth/authorization.js";
import { AppError } from "../middleware/errors.js";
import { orderSummary, summaryFields } from "../orders/serialization.js";
import { partnerDto } from "../partners/serialization.js";

const timeout = 5000;
const orderSort = { createdAt: -1, _id: -1 };
async function pageOf(
  model,
  filter,
  fields,
  { page, limit },
  total,
  sort = { _id: -1 },
) {
  const offset = (page - 1) * limit;
  const items =
    offset >= total
      ? []
      : await model
          .find(filter, fields)
          .sort(sort)
          .skip(offset)
          .limit(limit)
          .maxTimeMS(timeout)
          .lean();
  return { items, page, limit, total };
}
export function adminService(db) {
  function models(actor) {
    requireRole(actor, "admin");
    if (db.readyState !== 1) throw new AppError("SERVICE_UNAVAILABLE");
    return db.models;
  }
  return {
    async orders(actor, query) {
      const { Order } = models(actor);
      // The histogram is global, including when the requested page has a filter.
      const counts = await Order.aggregate([
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]).option({ maxTimeMS: timeout });
      const stats = Object.fromEntries(
        machine.states.map((state) => [state, 0]),
      );
      for (const { _id, count } of counts) {
        if (!machine.states.includes(_id))
          throw new AppError("SERVICE_UNAVAILABLE");
        stats[_id] = count;
      }
      const filter = query.status ? { status: query.status } : {};
      const total = query.status
        ? stats[query.status]
        : Object.values(stats).reduce((sum, count) => sum + count, 0);
      const orders = await pageOf(
        Order,
        filter,
        summaryFields,
        query,
        total,
        orderSort,
      );
      orders.items = orders.items.map(orderSummary);
      return { orders, stats };
    },
    async users(actor, query) {
      const { User } = models(actor);
      const filter = query.role ? { role: query.role } : {};
      const total = await User.countDocuments(filter).maxTimeMS(timeout);
      const page = await pageOf(
        User,
        filter,
        "name role isActive",
        query,
        total,
      );
      page.items = page.items.map(({ _id, name, role, isActive }) => ({
        id: String(_id),
        name,
        role,
        isActive,
      }));
      return page;
    },
    async partners(actor, query) {
      const { DeliveryPartner, User } = models(actor);
      const total = await DeliveryPartner.countDocuments({}).maxTimeMS(timeout);
      const page = await pageOf(
        DeliveryPartner,
        {},
        "userId vehicleType isOnline isAvailable activeOrderId lastLocationAt",
        query,
        total,
      );
      if (!page.items.length) return page;
      const ids = page.items.map((p) => p.userId);
      const users = await User.find(
        { _id: { $in: ids }, role: "partner" },
        "name",
      )
        .limit(ids.length)
        .maxTimeMS(timeout)
        .lean();
      const names = new Map(users.map((user) => [String(user._id), user.name]));
      page.items = page.items.map((p) => {
        const name = names.get(String(p.userId));
        if (!name) throw new AppError("SERVICE_UNAVAILABLE");
        return partnerDto(p, name);
      });
      return page;
    },
  };
}
