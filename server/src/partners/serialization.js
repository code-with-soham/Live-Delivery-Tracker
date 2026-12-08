export function partnerDto(partner, name) {
  return {
    id: String(partner._id),
    userId: String(partner.userId),
    name,
    vehicleType: partner.vehicleType,
    isOnline: partner.isOnline,
    isAvailable: partner.isAvailable,
    activeOrderId: partner.activeOrderId ? String(partner.activeOrderId) : null,
    lastLocationAt: partner.lastLocationAt?.toISOString() ?? null,
  };
}
