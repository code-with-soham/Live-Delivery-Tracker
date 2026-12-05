import { it, expect, vi } from "vitest";
import { EventEmitter, once } from "node:events";
import net from "node:net";
import { createReadiness } from "../src/config/readiness.js";
import { startServer } from "../src/server.js";
import { env } from "./fixtures/config.js";
const mockDb = () => ({
  readyState: 1,
  db: { command: vi.fn().mockResolvedValue({ ok: 1 }) },
});
const options = (overrides) => ({
  env,
  connect: vi.fn().mockResolvedValue(mockDb()),
  disconnect: vi.fn(),
  verify: vi.fn(),
  log: vi.fn(),
  signals: new EventEmitter(),
  ...overrides,
});
async function portLease() {
  const socket = net.createServer();
  socket.listen(0, "127.0.0.1");
  await once(socket, "listening");
  return {
    port: String(socket.address().port),
    release: () => new Promise((resolve) => socket.close(resolve)),
  };
}
it("bounds probes, caches and shares in-flight requests", async () => {
  const db = mockDb();
  const ready = createReadiness({ timeoutMs: 30, cacheMs: 0 });
  expect(await ready.check()).toBe(false);
  ready.enable(db);
  expect(await ready.check()).toBe(true);
  db.db.command.mockRejectedValueOnce(new Error("private"));
  expect(await ready.check()).toBe(false);
  db.db.command.mockImplementation(() => new Promise(() => {}));
  expect(await Promise.all([ready.check(), ready.check()])).toEqual([
    false,
    false,
  ]);
  expect(await ready.check()).toBe(false);
  expect(db.db.command).toHaveBeenCalledTimes(3);
  ready.stop();
  expect(await ready.check()).toBe(false);
});
it("rechecks disconnected state even within the ping cache", async () => {
  const db = mockDb(),
    ready = createReadiness();
  ready.enable(db);
  expect(await ready.check()).toBe(true);
  expect(await ready.check()).toBe(true);
  expect(db.db.command).toHaveBeenCalledTimes(1);
  db.readyState = 0;
  expect(await ready.check()).toBe(false);
});
it("rejects invalid config before opening resources", async () => {
  const deps = options({ env: {} });
  await expect(startServer(deps)).rejects.toThrow(/configuration/);
  expect(deps.connect).not.toHaveBeenCalled();
  expect(deps.signals.listenerCount("SIGINT")).toBe(0);
});
it.each(["connect", "verify"])(
  "cleans up failed %s before serving",
  async (stage) => {
    const deps = options({
      [stage]: vi.fn().mockRejectedValue(new Error("private")),
    });
    await expect(startServer(deps)).rejects.toThrow(
      "Database or listener initialization failed.",
    );
    expect(deps.disconnect).toHaveBeenCalledTimes(1);
    expect(deps.signals.listenerCount("SIGINT")).toBe(0);
  },
);
it("cleans up after port conflict", async () => {
  const lease = await portLease();
  const deps = options({ env: { ...env, PORT: lease.port } });
  try {
    await expect(startServer(deps)).rejects.toThrow(
      "Listener port is already in use.",
    );
    expect(deps.disconnect).toHaveBeenCalledTimes(1);
  } finally {
    await lease.release();
  }
});
it("starts, serves, drains an incomplete request within a deadline and releases signal handlers", async () => {
  const lease = await portLease();
  await lease.release();
  const deps = options({ env: { ...env, PORT: lease.port }, drainMs: 25 });
  const runtime = await startServer(deps);
  const client = net.connect(Number(lease.port), "127.0.0.1");
  try {
    await once(client, "connect");
    client.write("GET /health HTTP/1.1\r\nHost: localhost\r\n");
    const res = await fetch("http://127.0.0.1:" + lease.port + "/ready");
    expect(res.status).toBe(200);
    await res.text();
    deps.signals.emit("SIGTERM");
    await Promise.all([runtime.shutdown(), runtime.shutdown()]);
    expect(runtime.server.listening).toBe(false);
    expect(deps.disconnect).toHaveBeenCalledTimes(1);
    expect(deps.signals.listenerCount("SIGTERM")).toBe(0);
  } finally {
    client.destroy();
    await runtime.shutdown();
  }
});

it("a shutdown requested during DB initialization prevents listener startup", async () => {
  let release;
  const deps = options({
    verify: vi.fn(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    ),
  });
  const starting = startServer(deps);
  await vi.waitFor(() => expect(deps.verify).toHaveBeenCalled());
  deps.signals.emit("SIGINT");
  release();
  const runtime = await starting;
  expect(runtime.server.listening).toBe(false);
  expect(deps.disconnect).toHaveBeenCalledTimes(1);
});
it("rejects a ping that finishes after shutdown starts", async () => {
  let finish;
  const ready = createReadiness();
  const db = mockDb();
  db.db.command.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  ready.enable(db);
  const check = ready.check();
  await Promise.resolve();
  ready.stop();
  finish({ ok: 1 });
  expect(await check).toBe(false);
});
