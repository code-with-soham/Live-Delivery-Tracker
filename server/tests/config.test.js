import { expect, it } from "vitest";
import { readConfig } from "../src/config/env.js";
import { env } from "./fixtures/config.js";
it("parses a synthetic environment and defaults to closed registration", () => {
  expect(readConfig(env)).toMatchObject({ PORT: 5000, DEMO_MODE: true });
  for (const flag of ["true", "false"])
    expect(readConfig({ ...env, DEMO_MODE: flag }).DEMO_MODE).toBe(
      flag === "true",
    );
  expect(readConfig({ ...env, NODE_ENV: "production" }).DEMO_MODE).toBe(true);
  expect(() =>
    readConfig({ ...env, NODE_ENV: "production", DEMO_MODE: "false" }),
  ).toThrow(/DEMO_MODE/);
});
it.each([
  ["AUTH_COUNTER_CAPACITY", "0"],
  ["AUTH_MAX_CONCURRENT", "5"],
  ["PORT", "0"],
  ["PORT", "65536"],
  ["PORT", "1e3"],
  ["NODE_ENV", "stage"],
  ["MONGO_URI", undefined],
  ["MONGO_URI", "private-value"],
  ["MONGO_URI", "mongodb+srv://example.invalid/?tls=false"],
  ["JWT_SECRET", undefined],
  ["JWT_SECRET", "private-value"],
  ["JWT_SECRET", "REPLACE_WITH_RANDOM_SECRET".repeat(2)],
  ["JWT_AUDIENCE", ""],
  ["JWT_ISSUER", undefined],
  ["CLIENT_ORIGIN", "https://user:pw@example.invalid"],
  ["CLIENT_ORIGIN", "https://example.invalid/path"],
  ["CLIENT_ORIGIN", "ftp://example.invalid"],
  ["DEMO_MODE", "0"],
])("rejects invalid %s without exposing values", (field, value) => {
  expect(() => readConfig({ ...env, [field]: value })).toThrow(
    "Invalid server configuration: " + field,
  );
});
