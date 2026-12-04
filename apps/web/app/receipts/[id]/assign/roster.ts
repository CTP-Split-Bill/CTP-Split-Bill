// Contact fields on the Assign step's person sheets
// (docs/specs/bills/split-screen.md, "Adding people"): checks that share the
// API's rules and messages, and the contact line. Pure.
import { normalizeEmail, normalizePhone } from "@project/domain/contact";

export const MAX_PARTICIPANTS = 50;

export type FieldErrors = { phone?: string; email?: string };

type Contact = { phone: string; email: string };

// Same rules and messages as the API (docs/specs/receipts/participants.md).
export function fieldErrors(row: Contact): FieldErrors {
  const errors: FieldErrors = {};
  if (row.phone.trim() !== "" && normalizePhone(row.phone) === null) {
    errors.phone = "Enter a valid phone number";
  }
  if (row.email.trim() !== "" && normalizeEmail(row.email) === null) {
    errors.email = "Enter a valid email address";
  }
  return errors;
}

export function hasErrors(errors: FieldErrors): boolean {
  return errors.phone !== undefined || errors.email !== undefined;
}

// "+12125550101" → "(212) 555-0101"; other numbers and unparsed input as typed.
export function formatPhone(phone: string): string {
  const normalized = normalizePhone(phone);
  const us = normalized?.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  return us ? `(${us[1]}) ${us[2]}-${us[3]}` : (normalized ?? phone.trim());
}

// A person's contact line: whichever details are filled in.
export function contactSummary(row: Contact): string {
  const parts = [row.phone.trim() && formatPhone(row.phone), row.email.trim()].filter(Boolean);
  return parts.length ? parts.join(" · ") : "No phone or email";
}
