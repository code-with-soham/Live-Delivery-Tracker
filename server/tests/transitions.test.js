import { expect, it } from "vitest";
import machine from "../../docs/contracts/state-machine.json" with { type: "json" };
import api from "../../docs/contracts/openapi.json" with { type: "json" };
import {
  evaluateTransition as evaluate,
  expiryWorker,
} from "../src/orders/stateMachine.js";

const now = Date.UTC(2026, 11, 8),
  customerId = "a".repeat(24),
  partnerId = "b".repeat(24),
  id = "c".repeat(24);
const actors = {
  customer_owner: { role: "customer", userId: customerId },
  admin: { role: "admin", userId: "d".repeat(24) },
  assigned_partner: { role: "partner", userId: "e".repeat(24), partnerId },
  system: expiryWorker,
};
const candidate = {
  _id: partnerId,
  userId: actors.assigned_partner.userId,
  isOnline: true,
  isAvailable: true,
  consentAt: new Date(now),
  lastLocationAt: new Date(now),
  lastAccuracyMeters: 1,
  location: { type: "Point", coordinates: [0, 0] },
};
function input({ from, operation, to }, who) {
  const reserved = machine.reserved.includes(from);
  return {
    actor: actors[who],
    operation,
    to,
    expectedVersion: 7,
    now,
    expectedEpoch: 3,
    reason:
      ["unassign", "fail"].includes(operation) ||
      (operation === "cancel" && from === "ACCEPTED")
        ? "Fixture reason"
        : undefined,
    order: {
      _id: id,
      customerId,
      status: from,
      version: 7,
      assignmentEpoch: reserved ? 3 : 0,
      trackingSeq: 18,
      statusHistory: [],
      isActiveAssignment: reserved,
      partnerId: reserved ? partnerId : null,
      offerExpiresAt:
        from === "ASSIGNED"
          ? new Date(operation === "expire" ? now : now + 1)
          : null,
    },
    association: reserved
      ? { _id: partnerId, userId: candidate.userId, activeOrderId: id }
      : operation === "assign"
        ? candidate
        : null,
  };
}
const fails = (args, code) => expect(() => evaluate(args)).toThrow(code);
const rules = machine.transitions;
it("pins the nine wire states, 17 unique edges and all actor names", () => {
  expect(machine.states).toEqual(
    api.components.schemas.OrderSummary.properties.status.enum,
  );
  expect(
    new Set(rules.map((r) => [r.from, r.operation, r.to].join("/"))).size,
  ).toBe(17);
  expect(new Set(rules.flatMap((r) => r.actors))).toEqual(
    new Set(Object.keys(actors)),
  );
});
for (const [i, rule] of rules.entries()) {
  const { from, to, operation } = rule;
  it(
    "T11 R" +
      String(i + 1).padStart(2, "0") +
      " " +
      from +
      " " +
      operation +
      " → " +
      to,
    () => {
      for (const who of Object.keys(actors)) {
        const args = input(rule, who);
        if (!rule.actors.includes(who)) {
          const possible = rules.some(
            (r) => r.operation === operation && r.actors.includes(who),
          );
          fails(args, possible ? "INVALID_TRANSITION" : "FORBIDDEN");
          continue;
        }
        const before = structuredClone({
          ...args,
          actor: who === "system" ? null : args.actor,
        });
        const plan = evaluate(args);
        expect({
          ...args,
          actor: who === "system" ? null : args.actor,
        }).toEqual(before);
        expect(plan.history).toEqual({
          from,
          status: to,
          operation,
          assignmentEpoch:
            operation === "assign" ? 1 : args.order.assignmentEpoch,
          timestamp: new Date(now),
          changedBy: who === "system" ? null : args.actor.userId,
          ...(args.association ? { partnerId } : {}),
          ...(args.reason ? { note: args.reason } : {}),
        });
        const terminal = machine.terminal.includes(to),
          release = from !== "PENDING" && (terminal || to === "PENDING");
        expect(plan.effects).toMatchObject({
          executable: i === 1,
          advanceEpoch: terminal || to === "PENDING" || to === "ASSIGNED",
          clearSnapshot: terminal || to === "PENDING" || to === "ASSIGNED",
          reservation: release
            ? "release"
            : operation === "assign"
              ? "reserve"
              : "unchanged",
          excludePartner: ["reject", "expire"].includes(operation),
          notifyPartner: i !== 1,
          notification:
            {
              PENDING: "ORDER_RELEASED",
              ASSIGNED: "ORDER_ASSIGNED",
              CANCELLED: "DELIVERY_CANCELLED",
              FAILED: "DELIVERY_FAILED",
              DELIVERED: "DELIVERY_COMPLETED",
            }[to] ?? "STATUS_CHANGED",
        });
        if (i !== 1)
          fails({ ...args, executableOnly: true }, "SERVICE_UNAVAILABLE");
        fails({ ...args, expectedVersion: 6 }, "VERSION_CONFLICT");
        fails({ ...args, expectedVersion: undefined }, "VALIDATION_ERROR");
        if (args.reason)
          fails({ ...args, reason: undefined }, "VALIDATION_ERROR");
        if (operation === "status")
          fails({ ...args, to: undefined }, "VALIDATION_ERROR");
        if (who === "customer_owner")
          fails(
            {
              ...args,
              actor: { ...args.actor, userId: id },
              expectedVersion: 0,
            },
            "NOT_FOUND",
          );
        if (who === "assigned_partner")
          fails(
            {
              ...args,
              actor: { ...args.actor, partnerId: id },
              expectedVersion: 0,
            },
            "NOT_FOUND",
          );
        if (who === "assigned_partner") {
          fails(
            { ...args, expectedVersion: 0, association: null },
            "NOT_FOUND",
          );
          fails(
            {
              ...args,
              expectedVersion: 0,
              association: { ...args.association, userId: id },
            },
            "NOT_FOUND",
          );
        }
        if (machine.reserved.includes(from)) {
          fails({ ...args, expectedEpoch: 2 }, "VERSION_CONFLICT");
          fails(
            {
              ...args,
              association: { ...args.association, activeOrderId: partnerId },
            },
            who === "assigned_partner" ? "NOT_FOUND" : "SERVICE_UNAVAILABLE",
          );
        } else if (operation === "cancel")
          fails({ ...args, association: candidate }, "SERVICE_UNAVAILABLE");
        else
          fails(
            { ...args, association: { ...candidate, isAvailable: false } },
            "PARTNER_BUSY",
          );
      }
    },
  );
}
it("rejects every uncatalogued state pair for each actor and operation including terminal sources", () => {
  for (const from of machine.states)
    for (const to of machine.states)
      for (const who of Object.keys(actors))
        for (const operation of new Set(rules.map((r) => r.operation))) {
          if (
            !rules.some(
              (r) =>
                r.from === from &&
                r.to === to &&
                r.operation === operation &&
                r.actors.includes(who),
            )
          )
            expect(() => evaluate(input({ from, to, operation }, who))).toThrow(
              /INVALID_TRANSITION|NOT_FOUND|FORBIDDEN/,
            );
        }
});
it("guards expiry at the exact server deadline and rejects a fabricated system actor", () => {
  const accept = input(rules[2], "assigned_partner"),
    expire = input(rules[5], "system");
  fails({ ...accept, now: now + 1 }, "OFFER_EXPIRED");
  fails({ ...expire, now: now - 1 }, "INVALID_TRANSITION");
  fails({ ...expire, actor: { role: "system", userId: id } }, "FORBIDDEN");
  expect(evaluate(expire).history.changedBy).toBeNull();
});
it("distinguishes custody, delivery, manual recovery and forbidden post-pickup cancellation", () => {
  for (const [i, custody] of [
    [7, "take"],
    [10, "unchanged"],
    [11, "manual-resolution"],
    [13, "deliver"],
  ])
    expect(evaluate(input(rules[i], "assigned_partner")).effects.custody).toBe(
      custody,
    );
  for (const from of ["PICKED_UP", "IN_TRANSIT", "ARRIVING"])
    fails(
      input({ from, to: "CANCELLED", operation: "cancel" }, "admin"),
      "INVALID_TRANSITION",
    );
});
it("counts only committed assignments, allows number 20 and cancellation at cap, denies 21", () => {
  const a = input(rules[0], "admin");
  a.order.statusHistory = [
    { status: "PENDING" },
    ...Array(19).fill({ from: "PENDING", status: "ASSIGNED" }),
  ];
  expect(evaluate(a).offerExpiresAt).toEqual(new Date(now + 120000));
  fails(
    { ...a, order: { ...a.order, rejectedPartnerIds: [partnerId] } },
    "PARTNER_BUSY",
  );
  a.order.statusHistory.push({ from: "PENDING", status: "ASSIGNED" });
  fails(a, "ASSIGNMENT_LIMIT_REACHED");
  fails({ ...a, expectedVersion: 6 }, "VERSION_CONFLICT");
  expect(evaluate({ ...input(rules[1], "admin"), order: a.order }).to).toBe(
    "CANCELLED",
  );
  a.order.statusHistory.push({ from: "PENDING", status: "ASSIGNED" });
  fails(a, "ASSIGNMENT_LIMIT_REACHED");
});
it("rejects unknown states, operations, invalid numbers and counter overflow", () => {
  const a = input(rules[1], "admin");
  fails({ ...a, operation: "override" }, "INVALID_TRANSITION");
  fails({ ...a, order: { ...a.order, status: "OTHER" } }, "NOT_FOUND");
  for (const expectedVersion of [
    -1,
    0.1,
    NaN,
    Infinity,
    "7",
    Number.MAX_SAFE_INTEGER + 1,
  ])
    fails({ ...a, expectedVersion }, "VALIDATION_ERROR");
  for (const key of ["version", "assignmentEpoch"])
    fails(
      {
        ...a,
        order: { ...a.order, [key]: Number.MAX_SAFE_INTEGER },
        expectedVersion: key === "version" ? Number.MAX_SAFE_INTEGER : 7,
      },
      "SERVICE_UNAVAILABLE",
    );
  fails({ ...a, now: NaN }, "VALIDATION_ERROR");
});
