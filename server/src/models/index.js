import { userSchema } from "./User.js";
import { partnerSchema } from "./DeliveryPartner.js";
import { orderSchema } from "./Order.js";
import { locationSchema } from "./LocationHistory.js";
import { notificationSchema } from "./Notification.js";

import { revokedSessionSchema } from "./RevokedSession.js";

export function modelsFor(connection, prefix = "") {
  return Object.fromEntries(
    [
      ["User", userSchema, "users"],
      ["DeliveryPartner", partnerSchema, "deliveryPartners"],
      ["Order", orderSchema, "orders"],
      ["LocationHistory", locationSchema, "locationHistory"],
      ["Notification", notificationSchema, "notifications"],
      ["RevokedSession", revokedSessionSchema, "revokedSessions"],
    ].map(([name, schema, collection]) => [
      name,
      connection.model(name, schema, prefix + collection),
    ]),
  );
}
