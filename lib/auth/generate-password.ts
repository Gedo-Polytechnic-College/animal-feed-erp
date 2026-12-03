import { randomInt } from "node:crypto";
import { validatePassword, type PasswordPolicy } from "./validators";

const LETTERS = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ"; // no ambiguous i/l/o/0/1
const DIGITS = "23456789";

/** MM-25: a random temporary credential that always satisfies the password policy. */
export function generateTemporaryPassword(policy: PasswordPolicy): string {
  const length = Math.max(policy.minLength, 10);
  const chars: string[] = [];

  // Guarantee at least one digit when the policy requires it.
  if (policy.requireNumber) {
    chars.push(DIGITS[randomInt(DIGITS.length)]);
  }
  while (chars.length < length) {
    chars.push(LETTERS[randomInt(LETTERS.length)]);
  }

  // Shuffle so the guaranteed digit isn't always first.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  const password = chars.join("");
  if (validatePassword(password, policy).length > 0) {
    // Should be unreachable given the construction above; regenerate defensively.
    return generateTemporaryPassword(policy);
  }
  return password;
}
