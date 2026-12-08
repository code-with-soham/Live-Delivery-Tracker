import { isDeepStrictEqual } from "node:util";
import { DatabaseError } from "./db.js";

export async function verifyIndexes(models) {
  const inventory = [];
  for (const model of Object.values(models)) {
    const existing = await model.collection.listIndexes().toArray();
    for (const [key, options] of model.schema.indexes()) {
      const idx = existing.find((index) =>
        isDeepStrictEqual(Object.entries(index.key), Object.entries(key)),
      );
      if (
        !idx ||
        Boolean(idx.unique) !== Boolean(options.unique) ||
        idx.expireAfterSeconds !== options.expireAfterSeconds ||
        !isDeepStrictEqual(
          idx.partialFilterExpression,
          options.partialFilterExpression,
        ) ||
        idx.sparse ||
        idx.hidden ||
        idx.collation
      ) {
        throw new DatabaseError(
          "Missing or incompatible index on " +
            model.collection.name +
            " (" +
            Object.keys(key).join(", ") +
            ").",
        );
      }
    }
    inventory.push({
      collection: model.collection.name,
      indexes: existing.map((index) => index.name),
    });
  }
  return inventory;
}
export async function initializeIndexes(models) {
  for (const model of Object.values(models)) {
    await model.createCollection();
    // Adding a TTL index to populated history could expire pre-existing data.
    if (model.modelName === "LocationHistory" && (await model.exists({}))) {
      const current = await model.collection.listIndexes().toArray();
      if (
        !current.some(
          (idx) =>
            idx.key.recordedAt === 1 &&
            Object.keys(idx.key).length === 1 &&
            idx.expireAfterSeconds === 604800,
        )
      ) {
        throw new DatabaseError(
          "Review retention before adding TTL to populated location history.",
        );
      }
    }
    if (model.modelName === "RevokedSession" && (await model.exists({}))) {
      // Never introduce retention retroactively to an unverified populated collection.
      await verifyIndexes({ RevokedSession: model });
    }
    await model.createIndexes();
  }
  return verifyIndexes(models);
}
