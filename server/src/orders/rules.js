import machine from "../../../docs/contracts/state-machine.json" with { type: "json" };

// The catalog is the sole source of allowed edges. Never infer an edge from state order.
export function findRule(from, operation, role, to) {
  const actor =
    role === "customer"
      ? "customer_owner"
      : role === "partner"
        ? "assigned_partner"
        : role;
  return machine.transitions.find(
    (edge) =>
      edge.from === from &&
      edge.operation === operation &&
      (to === undefined || edge.to === to) &&
      edge.actors.includes(actor),
  );
}

export function countAssignments(entries) {
  return entries.filter(
    (entry) => entry?.from === machine.initial && entry.status === "ASSIGNED",
  ).length;
}
