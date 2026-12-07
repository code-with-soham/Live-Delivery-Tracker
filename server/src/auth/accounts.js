import { DatabaseError } from "../config/db.js";
export function accountStore(connection) {
  function models() {
    if (connection.readyState !== 1)
      throw new DatabaseError("Database unavailable.");
    return connection.models;
  }
  return {
    byId(id) {
      return models().User.findById(id).lean();
    },
    byEmail(email) {
      return models().User.findOne({ email }).lean();
    },
    forLogin(email) {
      return models().User.findOne({ email }).select("+passwordHash").lean();
    },
    profile(userId) {
      return models().DeliveryPartner.findOne({ userId }).lean();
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
