import {
  databaseError,
  developmentConnection,
  disconnectDatabase,
} from "../src/config/db.js";
import { initializeIndexes, verifyIndexes } from "../src/config/indexes.js";
import { modelsFor } from "../src/models/index.js";
try {
  const connection = await developmentConnection();
  const info = await connection.db.command({ buildInfo: 1 });
  console.log(
    "Database %s, replica set, MongoDB %s",
    connection.name,
    info.version,
  );
  const models = modelsFor(connection);
  const inventory =
    process.argv[2] === "init"
      ? await initializeIndexes(models)
      : await verifyIndexes(models);
  for (const { collection, indexes } of inventory)
    console.log("%s: %s", collection, indexes.join(", "));
} catch (error) {
  console.error(databaseError(error).message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
