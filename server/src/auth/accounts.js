import { DatabaseError } from "../config/db.js";
import { verifyIndexes } from "../config/indexes.js";

export function accountStore(connection) {
  function models() {
    if (connection.readyState !== 1)
      throw new DatabaseError("Database unavailable.");
    return connection.models;
  }
  async function readOrWriteSession(operation) {
    try {
      return await operation();
    } catch {
      throw new DatabaseError("Session revocation store unavailable.");
    }
  }
  async function revocationStore() {
    const model = models().RevokedSession;
    try {
      await verifyIndexes({ RevokedSession: model });
    } catch {
      throw new DatabaseError("Session revocation store unavailable.");
    }
    return model;
  }
  return {
    async isRevoked(sessionId) {
      const row = await readOrWriteSession(() =>
        models().RevokedSession.exists({ _id: sessionId }).read("primary"),
      );
      // A find on a missing MongoDB collection can appear to be a valid miss.
      if (!row) await revocationStore();
      return Boolean(row);
    },
    async revoke(sessionId, expiresAt) {
      const model = await revocationStore();
      return readOrWriteSession(() =>
        model.updateOne(
          { _id: sessionId },
          {
            $setOnInsert: {
              expiresAt: new Date(expiresAt.getTime() + 300_000),
            },
          },
          { upsert: true, writeConcern: { w: "majority", wtimeoutMS: 6000 } },
        ),
      );
    },
    byId(id) {
      return models()
        .User.findById(id)
        .select("_id name role isActive")
        .read("primary")
        .lean();
    },
    byEmail(email) {
      return models().User.findOne({ email }).lean();
    },
    forLogin(email) {
      return models().User.findOne({ email }).select("+passwordHash").lean();
    },
    profile(userId) {
      return models()
        .DeliveryPartner.findOne({ userId })
        .select(
          "_id userId vehicleType isOnline isAvailable activeOrderId lastLocationAt",
        )
        .read("primary")
        .lean();
    },
    async create({ name, email, role, vehicleType }, passwordHash) {
      const { User, DeliveryPartner } = models();
      const fields = { name, email, role, passwordHash };
      if (role !== "partner")
        return { user: await User.create(fields), partner: null };
      return connection.transaction(
        async (session) => {
          const [user] = await User.create([fields], { session });
          const [partner] = await DeliveryPartner.create(
            [{ userId: user._id, vehicleType }],
            { session },
          );
          return { user, partner };
        },
        {
          readPreference: "primary",
          writeConcern: { w: "majority" },
          maxCommitTimeMS: 6000,
        },
      );
    },
  };
}
