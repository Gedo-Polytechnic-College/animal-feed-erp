import { z } from "zod";

export interface PasswordPolicy {
  minLength: number;
  requireNumber: boolean;
}

/** Username-or-email sign-in (SH-01): an "@" means the identifier is an email. */
export function isEmailLikeIdentifier(identifier: string): boolean {
  return identifier.includes("@");
}

export function normalizeIdentifier(identifier: string): string {
  return identifier.trim().toLowerCase();
}

export function validatePassword(password: string, policy: PasswordPolicy): string[] {
  const errors: string[] = [];
  if (password.length < policy.minLength) {
    errors.push(`Must be at least ${policy.minLength} characters.`);
  }
  if (policy.requireNumber && !/\d/.test(password)) {
    errors.push("Must include at least one number.");
  }
  return errors;
}

export function passwordSchema(policy: PasswordPolicy) {
  return z
    .string()
    .min(policy.minLength, `Must be at least ${policy.minLength} characters.`)
    .refine(
      (value) => !policy.requireNumber || /\d/.test(value),
      "Must include at least one number.",
    );
}

export const signInSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username or email."),
  password: z.string().min(1, "Enter your password."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

/** The "enter the code instead" fallback on /auth/confirm (recovery or email_change only). */
/**
 * Supabase Auth's email OTP length (auth.email.otp_length) is a
 * per-project setting, not a fixed constant -- DEV is configured for
 * 8, local/CI's config.jsonc declares 6, and nothing stops a future
 * project from using yet another value in between. Accept any length
 * GoTrue is realistically configured for rather than hardcoding one.
 */
export const confirmCodeSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  code: z
    .string()
    .trim()
    .regex(/^\d{6,10}$/, "Enter the code from the email."),
  type: z.enum(["recovery", "email_change"]),
  next: z.string(),
});

export function resetPasswordSchema(policy: PasswordPolicy) {
  return z
    .object({
      password: passwordSchema(policy),
      confirmPassword: z.string(),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: "Passwords do not match.",
      path: ["confirmPassword"],
    });
}
