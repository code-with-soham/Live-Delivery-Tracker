import mongoose from "mongoose";

export class DatabaseError extends Error {}
export function databaseError(error) {
  if (error instanceof DatabaseError) return error;
  const code = Number.isInteger(error?.code) ? error.code : undefined;
  if (code === 18) return new DatabaseError("Database authentication failed.");
  if (code === 13)
    return new DatabaseError("Database operation is unauthorized.");
  if (code === 11000)
    return new DatabaseError("Database uniqueness constraint failed.");
  if ([85, 86].includes(code))
    return new DatabaseError(
      "Existing database index conflicts with the required definition.",
    );
  if (error?.name === "MongooseServerSelectionError")
    return new DatabaseError(
      "Database server selection failed within the connection deadline.",
    );
  return new DatabaseError(
    "Database operation failed" +
      (code === undefined ? "." : " (server code " + code + ")."),
  );
}
export function selectDatabase(uri) {
  if (!uri) throw new DatabaseError("MONGO_URI is required.");
  try {
    const parsed = new mongoose.mongo.MongoClient(uri);
    const options = parsed.options;
    if (
      options.tlsInsecure ||
      options.tlsAllowInvalidCertificates ||
      options.tlsAllowInvalidHostnames ||
      (uri.startsWith("mongodb+srv://") && !options.tls)
    ) {
      throw new DatabaseError("Secure MongoDB transport options are required.");
    }
    const hasName = /^mongodb(?:\+srv)?:\/\/[^/?]+\/[^/?]+/.test(uri);
    return hasName ? options.dbName : "live_delivery";
  } catch (error) {
    if (error instanceof DatabaseError) throw error;
    throw new DatabaseError("MONGO_URI is invalid.");
  }
}

let active;
let activeUri;
let queue = Promise.resolve();
function serialized(fn) {
  const result = queue.then(fn);
  queue = result.catch(() => {});
  return result;
}
export function connectDatabase(uri = process.env.MONGO_URI) {
  return serialized(async () => {
    const dbName = selectDatabase(uri);
    if (active) {
      if (activeUri !== uri || active.readyState !== 1)
        throw new DatabaseError(
          "Database connection is already owned by this process. Disconnect before reconnecting.",
        );
      return active;
    }
    const connection = mongoose.createConnection();
    try {
      await connection.openUri(uri, {
        dbName,
        autoCreate: false,
        autoIndex: false,
        bufferCommands: false,
        serverSelectionTimeoutMS: 6000,
        connectTimeoutMS: 6000,
        socketTimeoutMS: 15000,
        waitQueueTimeoutMS: 6000,
        maxPoolSize: 5,
      });
      const hello = await connection.db.command({ hello: 1 });
      if (!hello.setName || hello.logicalSessionTimeoutMinutes == null)
        throw new DatabaseError(
          "A session-capable MongoDB replica set is required.",
        );
      active = connection;
      activeUri = uri;
      return active;
    } catch (error) {
      await connection.destroy();
      throw databaseError(error);
    }
  });
}
export function disconnectDatabase() {
  return serialized(async () => {
    if (active) await active.destroy();
    active = undefined;
    activeUri = undefined;
  });
}
export function isDevelopmentDatabase(name) {
  return /^(live_delivery|live_delivery_dev|live_delivery_test_[A-Za-z0-9_-]+)$/.test(
    name,
  );
}
export async function developmentConnection() {
  const name = selectDatabase(process.env.MONGO_URI);
  if (
    !["test", "development"].includes(process.env.NODE_ENV ?? "development") ||
    !isDevelopmentDatabase(name)
  ) {
    throw new DatabaseError(
      "Day 4 commands require an isolated Live Delivery development or test database.",
    );
  }
  return connectDatabase();
}
