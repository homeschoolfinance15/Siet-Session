import "server-only";
import bcrypt from "bcryptjs";

const ROUNDS = 12;

export function hashPassword(pw: string) {
  return bcrypt.hash(pw, ROUNDS);
}

export function verifyPassword(pw: string, hash: string) {
  return bcrypt.compare(pw, hash);
}

/** A precomputed hash used to keep timing similar when the email doesn't exist. */
export const DUMMY_HASH = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO5h1oWQzpHfVdnD5ZjvpGeEAVF3E9vMu";
