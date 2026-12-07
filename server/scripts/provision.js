import { pathToFileURL } from "node:url";
import { developmentConnection, disconnectDatabase } from "../src/config/db.js";
import { modelsFor } from "../src/models/index.js";
import { verifyIndexes } from "../src/config/indexes.js";
import { accountStore } from "../src/auth/accounts.js";
import { provisionAccount } from "../src/auth/service.js";
import { provisioningSchema } from "../src/auth/validation.js";

export async function provision({
  role,
  env = process.env,
  input = process.stdin,
  connect = developmentConnection,
  disconnect = disconnectDatabase,
  bindModels = modelsFor,
}) {
  if (!["customer", "partner", "admin"].includes(role))
    throw new Error("Select exactly one provisioning role.");
  if (!["development", "test"].includes(env.NODE_ENV))
    throw new Error("Provisioning requires development or test.");
  let fields;
  if (role === "admin")
    fields = {
      name: "Demo administrator",
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
    };
  else {
    if (input.isTTY)
      throw new Error("Pipe a private JSON object to standard input.");
    let data = "",
      size = 0;
    input.setEncoding("utf8");
    for await (const chunk of input) {
      size += Buffer.byteLength(chunk);
      if (size > 4096) throw new Error("Invalid provisioning input.");
      data += chunk;
    }
    fields = JSON.parse(data);
  }
  if (
    !fields ||
    typeof fields !== "object" ||
    Array.isArray(fields) ||
    Object.hasOwn(fields, "role")
  )
    throw new Error("Invalid provisioning input.");
  const account = provisioningSchema.parse({ ...fields, role });
  try {
    const db = await connect();
    const { User, DeliveryPartner } = bindModels(db);
    await verifyIndexes({ User, DeliveryPartner });
    return await provisionAccount(accountStore(db), account);
  } finally {
    await disconnect();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (process.argv.length !== 3)
      throw new Error("Select exactly one provisioning role.");
    const result = await provision({ role: process.argv[2] });
    console.log("Demo account " + result + ".");
  } catch (error) {
    const safe = [
      "Provisioning role conflict.",
      "Existing partner profile is missing.",
      "Select exactly one provisioning role.",
      "Provisioning requires development or test.",
      "Pipe a private JSON object to standard input.",
    ];
    console.error(
      safe.includes(error.message)
        ? error.message
        : "Provisioning failed. Check the private inputs, development target and database indexes.",
    );
    process.exitCode = 1;
  }
}
