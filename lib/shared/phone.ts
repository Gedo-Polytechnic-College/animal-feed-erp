import { z } from "zod";

/** S-06: "phone format +251…" — Ethiopian mobile numbers, country code plus 9 digits. */
const ETHIOPIAN_PHONE_REGEX = /^\+251\d{9}$/;

export function isValidEthiopianPhone(phone: string): boolean {
  return ETHIOPIAN_PHONE_REGEX.test(phone.trim());
}

export const requiredPhoneSchema = z
  .string()
  .trim()
  .min(1, "Enter a full phone number.")
  .refine(isValidEthiopianPhone, "Enter a full phone number.");

export const optionalPhoneSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((value) => !value || isValidEthiopianPhone(value), "Enter a full phone number.");
