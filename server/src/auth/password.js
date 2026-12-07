import bcrypt from "bcrypt";
import { passwordSchema } from "./validation.js";
export const hashPassword = async (password) =>
  bcrypt.hash(passwordSchema.parse(password), 12);
// A valid cost-12 salt/checksum for comparison work when the email is absent.
// This value is never persisted or accepted as an account credential.
const dummyHash = "$2b$12$" + ".".repeat(53);
export async function comparePassword(password, storedHash) {
  return bcrypt.compare(
    passwordSchema.parse(password),
    storedHash ?? dummyHash,
  );
}
