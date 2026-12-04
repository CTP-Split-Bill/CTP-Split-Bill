// Draft roster writes: who is splitting a receipt, with optional phone or email.
// Uses the same owner/DRAFT/revision lock as every other draft mutation.
// See docs/specs/receipts/participants.md.

import { z } from "zod";
import { prisma } from "@project/db";
import { ApiError } from "./errors";
import {
  lockEditableReceipt,
  lockOwnedDraft,
  receiptScope,
  requireReceiptUser,
} from "./receipt-access";
import { ExpectedRevision, presentReceipt, receiptDetail } from "./receipt";
import { normalizeEmail, normalizePhone } from "./contact";

// checks request body for 50 characters or less, no duplicate ids, and valid phone numbers.
// Returns a normalized phone number or null.
export const ReplaceParticipants = ExpectedRevision.extend({
  participants: z
    .array(
      z.object({
        id: z.string().min(1).max(64).optional(),
        displayName: z.string().max(200).optional(),
        phone: z.string().max(32).optional(),
        email: z.string().max(320).optional(),
      }),
    )
    .min(1, "Add at least one person")
    .max(50, "A receipt can have at most 50 people"),
}).superRefine((input, ctx) => {
  const ids = new Set<string>();
  input.participants.forEach((p, i) => {
    if (p.id !== undefined) {
      if (ids.has(p.id))
        ctx.addIssue({
          code: "custom",
          path: ["participants", i, "id"],
          message: "Duplicate participant id",
        });
      ids.add(p.id);
    }
    if (p.displayName !== undefined && p.displayName.trim().length > 50) {
      ctx.addIssue({
        code: "custom",
        path: ["participants", i, "displayName"],
        message: "Name must be 50 characters or fewer",
      });
    }
    // Spec wording: the message names the field, not the row.
    if (
      p.phone !== undefined &&
      p.phone.trim() !== "" &&
      normalizePhone(p.phone) === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["phone"],
        message: "Enter a valid phone number",
      });
    }
    if (
      p.email !== undefined &&
      p.email.trim() !== "" &&
      normalizeEmail(p.email) === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "Enter a valid email address",
      });
    }
  });
});
export type ReplaceParticipantsInput = z.infer<typeof ReplaceParticipants>;

export async function replaceReceiptParticipants(
  userId: string,
  receiptId: string,
  input: ReplaceParticipantsInput,
) {
  await requireReceiptUser(userId);
  const scope = receiptScope(userId, receiptId);
  return prisma.$transaction(async (tx) => {
    await lockEditableReceipt(tx, userId, receiptId, input.expectedRevision);

    const current = await tx.participant.findMany({
      where: { receiptId },
      select: {
        id: true,
        joinedAt: true,
        _count: { select: { assignedItems: true, sharedAllocations: true } },
      },
      orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
    });
    const currentIds = new Set(current.map((p) => p.id));

    // An id we don't own on this receipt looks the same as one that doesn't exist.
    for (const p of input.participants) {
      if (p.id !== undefined && !currentIds.has(p.id)) {
        throw new ApiError("NOT_FOUND", "Participant not found", 404);
      }
    }

    // Removing someone who still owns money on the receipt would orphan it.
    const kept = new Set(
      input.participants.flatMap((p) => (p.id ? [p.id] : [])),
    );
    const removed = current.filter((p) => !kept.has(p.id));
    const receipt = await tx.receipt.findFirstOrThrow({
      where: scope,
      select: { paidByParticipantId: true, organizerParticipantId: true },
    });
    for (const p of removed) {
      if (p.id === receipt.organizerParticipantId) {
        throw new ApiError(
          "CONFLICT",
          "You can't remove yourself from the roster",
          409,
        );
      }
      if (p.id === receipt.paidByParticipantId) {
        throw new ApiError(
          "CONFLICT",
          "Choose a different payer before removing this person",
          409,
        );
      }
      if (p._count.assignedItems > 0 || p._count.sharedAllocations > 0) {
        throw new ApiError(
          "CONFLICT",
          "Unassign this person's items before removing them",
          409,
        );
      }
    }
    if (removed.length) {
      await tx.participant.deleteMany({
        where: { receiptId, id: { in: removed.map((p) => p.id) } },
      });
    }

    // joinedAt is the display order, so rewrite it to match the order sent.
    const base = current[0]?.joinedAt.getTime() ?? Date.now();
    // "Guest N" counts only guests, so the first unnamed one is Guest 1
    // wherever the organizer's row sits.
    let guestNumber = 0;
    for (const [i, p] of input.participants.entries()) {
      const isOrganizer = p.id !== undefined && p.id === receipt.organizerParticipantId;
      if (!isOrganizer) guestNumber += 1;
      const displayName =
        p.displayName?.trim() || (isOrganizer ? "You" : `Guest ${guestNumber}`);
      // Omitted phone keeps what's stored; "" clears it.
      const phone =
        p.phone === undefined
          ? undefined
          : p.phone.trim() === ""
            ? null
            : normalizePhone(p.phone);
      // Same rule for email: omitted keeps it, "" clears it.
      const email =
        p.email === undefined
          ? undefined
          : p.email.trim() === ""
            ? null
            : normalizeEmail(p.email);
      const data = { displayName, phone, email, joinedAt: new Date(base + i) };
      if (p.id) await tx.participant.update({ where: { id: p.id }, data });
      else
        await tx.participant.create({
          data: { receiptId, ...data, phone: phone ?? null, email: email ?? null },
        });
    }

    // Names, phones and emails don't change what was reviewed, so reviewedAt is kept.
    // Removed participants' pick-token hashes went with their rows: the link is revoked.
    return presentReceipt(await tx.receipt.findFirstOrThrow({ where: scope, select: receiptDetail }));
  });
}

// One person appended to the roster (ADR-0021). Same field rules as the PUT.
export const AddParticipant = z
  .object({
    displayName: z.string().max(200).optional(),
    phone: z.string().max(32).optional(),
    email: z.string().max(320).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.displayName !== undefined && p.displayName.trim().length > 50) {
      ctx.addIssue({ code: "custom", path: ["displayName"], message: "Name must be 50 characters or fewer" });
    }
    if (p.phone !== undefined && p.phone.trim() !== "" && normalizePhone(p.phone) === null) {
      ctx.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid phone number" });
    }
    if (p.email !== undefined && p.email.trim() !== "" && normalizeEmail(p.email) === null) {
      ctx.addIssue({ code: "custom", path: ["email"], message: "Enter a valid email address" });
    }
  });
export type AddParticipantInput = z.infer<typeof AddParticipant>;

const MAX_PARTICIPANTS = 50;

// Appends one person in either picking mode, with no expected revision: an
// append renames, reorders and removes no one and touches no item, pick or
// done state, so it can't undo a guest's picks or an owner's fix (ADR-0021).
export async function addReceiptParticipant(userId: string, receiptId: string, input: AddParticipantInput) {
  await requireReceiptUser(userId);
  const scope = receiptScope(userId, receiptId);
  return prisma.$transaction(async (tx) => {
    // Advances the revision so polling screens see the new person.
    await lockOwnedDraft(tx, userId, receiptId, true);
    const receipt = await tx.receipt.findFirstOrThrow({
      where: scope,
      select: { organizerParticipantId: true, participants: { select: { id: true, joinedAt: true } } },
    });
    if (receipt.participants.length >= MAX_PARTICIPANTS) {
      throw new ApiError("CONFLICT", "A receipt can have at most 50 people", 409);
    }
    const guests = receipt.participants.filter((p) => p.id !== receipt.organizerParticipantId).length;
    // Last in display order even if a roster save wrote joinedAt ahead of now.
    const latest = Math.max(Date.now(), ...receipt.participants.map((p) => p.joinedAt.getTime() + 1));
    const contact = (value: string | undefined, normalize: (v: string) => string | null) =>
      value === undefined || value.trim() === "" ? null : normalize(value);
    await tx.participant.create({
      data: {
        receiptId,
        displayName: input.displayName?.trim() || `Guest ${guests + 1}`,
        phone: contact(input.phone, normalizePhone),
        email: contact(input.email, normalizeEmail),
        joinedAt: new Date(latest),
      },
    });
    return presentReceipt(await tx.receipt.findFirstOrThrow({ where: scope, select: receiptDetail }));
  });
}
