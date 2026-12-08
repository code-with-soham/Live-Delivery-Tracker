import { createHash } from "node:crypto";
export function fingerprint({
  pickupAddress,
  dropoffAddress,
  pickup,
  dropoff,
  packageNotes,
}) {
  const fields = [
    pickupAddress,
    dropoffAddress,
    [pickup.longitude, pickup.latitude],
    [dropoff.longitude, dropoff.latitude],
  ];
  if (packageNotes !== undefined) fields.push(packageNotes);
  return createHash("sha256")
    .update(JSON.stringify(fields), "utf8")
    .digest("hex");
}
export function isCreateCollision(error) {
  const pattern = error.keyPattern;
  return (
    error.code === 11000 &&
    pattern?.customerId === 1 &&
    pattern.createKey === 1 &&
    Object.keys(pattern).length === 2
  );
}
