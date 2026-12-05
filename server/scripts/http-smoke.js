import assert from "node:assert/strict";
import { startServer } from "../src/server.js";
import { developmentConnection, disconnectDatabase } from "../src/config/db.js";

// Uses the Day 4 development target guard. All DB operations are read-only.
let runtime;
try {
  runtime = await startServer({ connect: developmentConnection });
  const base = "http://127.0.0.1:" + runtime.server.address().port;
  async function probe(path, status, code) {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(3000) });
    const body = await res.json();
    assert.equal(res.status, status);
    if (code)
      assert.deepEqual(body, {
        ok: false,
        error: {
          code,
          message: code === "NOT_FOUND" ? "Not found" : "Service unavailable",
          requestId: res.headers.get("x-request-id"),
        },
      });
    else assert.deepEqual(body, { ok: true, data: { status: "ok" } });
    console.log("PASS GET " + path + " " + status);
  }
  await probe("/health", 200);
  await probe("/ready", 200);
  await probe("/day5-unmapped", 404, "NOT_FOUND");
  await disconnectDatabase();
  await probe("/ready", 503, "SERVICE_UNAVAILABLE");
  await probe("/health", 200);
} catch {
  console.error(
    "HTTP smoke failed. Check configuration, loopback port and db:verify.",
  );
  process.exitCode = 1;
} finally {
  if (runtime) {
    await runtime.shutdown();
    assert.equal(runtime.server.listening, false);
    console.log("PASS HTTP shutdown");
  }
}
