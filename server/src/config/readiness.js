import { modelsFor } from "../models/index.js";
import { verifyIndexes } from "./indexes.js";

export async function verifyStartup(connection) {
  await verifyIndexes(modelsFor(connection));
  const session = await connection.startSession();
  try {
    session.startTransaction({
      readConcern: { level: "snapshot" },
      maxCommitTimeMS: 2000,
    });
    await connection.db
      .collection("users")
      .findOne({}, { projection: { _id: 1 }, session, maxTimeMS: 2000 });
    await session.commitTransaction();
  } finally {
    await session.endSession();
  }
}

export function createReadiness({ timeoutMs = 1000, cacheMs = 500 } = {}) {
  let connection,
    pending,
    cached = false,
    expires = 0;
  return {
    enable(db) {
      connection = db;
      expires = 0;
    },
    stop() {
      connection = undefined;
      expires = 0;
    },
    async check() {
      if (connection?.readyState !== 1) return false;
      if (Date.now() < expires) return cached;
      if (!pending) {
        const db = connection;
        const signal = AbortSignal.timeout(timeoutMs);
        let timeout;
        const operation = Promise.resolve()
          .then(() =>
            db.db.command({ ping: 1 }, { signal, maxTimeMS: timeoutMs }),
          )
          .then(
            (result) => result.ok === 1,
            () => false,
          );
        const deadline = new Promise((resolve) => {
          timeout = setTimeout(() => resolve(false), timeoutMs);
        });
        pending = Promise.race([operation, deadline]).then((result) => {
          cached = result;
          expires = Date.now() + cacheMs;
          return result;
        });
        // Keep the slot until the driver has actually released the previous command.
        Promise.all([operation, pending]).then(() => {
          clearTimeout(timeout);
          pending = undefined;
        });
      }
      const result = await pending;
      return connection?.readyState === 1 && result;
    },
  };
}
