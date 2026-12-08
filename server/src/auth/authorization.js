import { AppError } from "../middleware/errors.js";
import { objectId, role } from "../middleware/validation.js";

export function bearerHeader(req) {
  if ((req.headersDistinct.authorization?.length ?? 0) > 1)
    throw new AppError("INVALID_TOKEN");
  return req.get("authorization");
}
export function authenticate(service, onVerified) {
  return async (req, res, next) => {
    const dto = await service.me(bearerHeader(req));
    req.identity = Object.freeze({
      userId: dto.user.id,
      role: dto.user.role,
      partnerId: dto.partnerProfile?.id ?? null,
    });
    if (onVerified) return onVerified(req, res, dto);
    next();
  };
}
export function requireRole(identity, ...allowed) {
  if (!identity || !objectId.safeParse(identity.userId).success)
    throw new AppError("AUTH_REQUIRED");
  if (
    !role.safeParse(identity.role).success ||
    !allowed.includes(identity.role)
  )
    throw new AppError("FORBIDDEN");
}
export function allowRoles(...allowed) {
  return (req, res, next) => {
    requireRole(req.identity, ...allowed);
    next();
  };
}
