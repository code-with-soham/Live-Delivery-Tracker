import {
  registrationSchema,
  loginSchema,
  provisioningSchema,
} from "./validation.js";
import { comparePassword, hashPassword } from "./password.js";
import { signToken, verifiedSubject } from "./token.js";
import { selectDatabase, isDevelopmentDatabase } from "../config/db.js";
import { AppError } from "../middleware/errors.js";

function identity(user, partner) {
  if (user.role === "partner" && !partner)
    throw new AppError("SERVICE_UNAVAILABLE");
  return {
    user: {
      id: String(user._id),
      name: user.name,
      role: user.role,
      isActive: user.isActive,
    },
    partnerProfile: partner
      ? {
          id: String(partner._id),
          userId: String(partner.userId),
          name: user.name,
          vehicleType: partner.vehicleType,
          isOnline: partner.isOnline,
          isAvailable: partner.isAvailable,
          activeOrderId: partner.activeOrderId
            ? String(partner.activeOrderId)
            : null,
          lastLocationAt: partner.lastLocationAt?.toISOString() ?? null,
        }
      : null,
  };
}
async function createAccount(store, { password, ...fields }) {
  const passwordHash = await hashPassword(password);
  return store.create(fields, passwordHash);
}
export function authService(config, store) {
  async function current(user) {
    const profile =
      user.role === "partner" ? await store.profile(user._id) : null;
    return identity(user, profile);
  }
  function authenticated(dto) {
    return { ...dto, token: signToken(dto.user, config) };
  }
  return {
    async register(body) {
      if (
        config.DEMO_MODE !== false ||
        !["test", "development"].includes(config.NODE_ENV) ||
        !isDevelopmentDatabase(selectDatabase(config.MONGO_URI))
      )
        throw new AppError("REGISTRATION_CLOSED");
      const { user, partner } = await createAccount(
        store,
        registrationSchema.parse(body),
      );
      return authenticated(identity(user, partner));
    },
    async login(body) {
      const { email, password } = loginSchema.parse(body);
      const user = await store.forLogin(email);
      const matches = await comparePassword(password, user?.passwordHash);
      if (!user?.isActive || !matches || !user.passwordHash)
        throw new AppError("INVALID_CREDENTIALS");
      return authenticated(await current(user));
    },
    async me(header) {
      const user = await store.byId(verifiedSubject(header, config));
      if (!user?.isActive) throw new AppError("INVALID_TOKEN");
      return current(user);
    },
  };
}
export async function provisionAccount(store, body) {
  const input = provisioningSchema.parse(body);
  async function checkExisting(user) {
    if (user.role !== input.role)
      throw new Error("Provisioning role conflict.");
    if (input.role === "partner" && !(await store.profile(user._id)))
      throw new Error("Existing partner profile is missing.");
    return "already exists";
  }
  const user = await store.byEmail(input.email);
  if (user) return checkExisting(user);
  try {
    await createAccount(store, input);
    return "created";
  } catch (error) {
    if (error.code !== 11000 || error.keyPattern?.email !== 1) throw error;
    const winner = await store.byEmail(input.email);
    if (!winner) throw error;
    return checkExisting(winner);
  }
}
