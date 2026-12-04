// PUT /api/receipts/:id/participants - Save the draft roster's names and contacts, preserving retained participant IDs.
// POST /api/receipts/:id/participants - Add one person, in either picking mode (ADR-0021).
import { currentUserId } from "@project/auth";
import { revalidatePath } from "next/cache";
import {
  AddParticipant,
  addReceiptParticipant,
  apiError,
  invalidInput,
  ReplaceParticipants,
  replaceReceiptParticipants,
  toApiError,
} from "@project/domain";

export const dynamic = "force-dynamic";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await currentUserId();
    const { id: receiptId } = await params;
    const body = await req.json().catch(() => null);
    if (body === null) return apiError("INVALID_INPUT", "Body must be valid JSON", 400);
    const parsed = ReplaceParticipants.safeParse(body);
    if (!parsed.success) return invalidInput(parsed.error);
    const receipt = await replaceReceiptParticipants(me, receiptId, parsed.data);
    revalidatePath(`/api/receipts/${receiptId}`);
    return Response.json(receipt);
  } catch (e) {
    return toApiError(e);
  }
}
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await currentUserId();
    const { id: receiptId } = await params;
    const body = await req.json().catch(() => null);
    if (body === null) return apiError("INVALID_INPUT", "Body must be valid JSON", 400);
    const parsed = AddParticipant.safeParse(body);
    if (!parsed.success) return invalidInput(parsed.error);
    const receipt = await addReceiptParticipant(me, receiptId, parsed.data);
    revalidatePath(`/api/receipts/${receiptId}`);
    return Response.json(receipt, { status: 201 });
  } catch (e) {
    return toApiError(e);
  }
}
