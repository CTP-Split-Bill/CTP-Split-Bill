import { currentUserId } from "@project/auth";
import { revalidatePath } from "next/cache";
import { log } from "@project/log";
import {
  ApiError, apiError, extractReceiptText, invalidInput, ParseReceipt, parseReceiptExtraction, requireReceiptUser, toApiError,
  startReceiptParsing, completeReceiptParsing, failReceiptParsing,
} from "@project/domain";
import { downloadAttachment, recognizeReceipt, parseReceiptWithVision } from "@project/services";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 90;

function safeVisionFailure(error: unknown) {
  const value = error as {
    status?: unknown; code?: unknown; param?: unknown; type?: unknown;
    error?: { message?: unknown };
  } | null;
  const message = typeof value?.error?.message === "string"
    ? value.error.message
    : error instanceof Error ? error.message : "Unknown vision API error";
  return {
    status: typeof value?.status === "number" ? value.status : undefined,
    code: typeof value?.code === "string" ? value.code.slice(0, 100) : undefined,
    param: typeof value?.param === "string" ? value.param.slice(0, 100) : undefined,
    type: typeof value?.type === "string" ? value.type.slice(0, 100) : undefined,
    message: message.replace(/Bearer\s+\S+/gi, "Bearer [redacted]").replace(/sk-[A-Za-z0-9_-]+/g, "[redacted]").slice(0, 500),
  };
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const me = await currentUserId();
    await requireReceiptUser(me);
    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (body === null) return apiError("INVALID_INPUT", "Body must be valid JSON", 400);
    const parsed = ParseReceipt.safeParse(body);
    if (!parsed.success) return invalidInput(parsed.error);
    const attempt = await startReceiptParsing(me, id, parsed.data.expectedRevision);
    let receipt;
    try {
      const image = await downloadAttachment(attempt.imageBlobName).catch(() => {
        throw new ApiError("INTERNAL", "Image storage is unavailable; try again later", 503);
      });
      if (!image) throw new ApiError("NOT_FOUND", "Receipt image not found", 404);
      let input: unknown;
      let source: "text" | "structured";
      try {
        input = parseReceiptExtraction(await parseReceiptWithVision(image.data, image.contentType));
        source = "structured";
      } catch (error) {
        log.warn({ receiptId: id, parser: "vision", ...safeVisionFailure(error) }, "vision receipt parsing failed; trying OCR fallback");
        try {
          input = await recognizeReceipt(image.data);
          source = "text";
        } catch (fallbackError) {
          log.warn({ receiptId: id, parser: "ocr", errorName: fallbackError instanceof Error ? fallbackError.name : "UnknownError" }, "receipt OCR fallback failed");
          throw new ApiError("INTERNAL", "Receipt parsing is unavailable; try again later", 503);
        }
      }
      receipt = await completeReceiptParsing(me, id, attempt.revision, input, source);
    } catch (error) {
      // Failure recording is guarded too: an expired attempt cannot touch a retry.
      await failReceiptParsing(me, id, attempt.revision).catch(() => {
        log.error({ receiptId: id }, "could not record receipt parsing failure");
      });
      throw error;
    }
    try {
      revalidatePath(`/api/receipts/${id}`);
      revalidatePath("/api/receipts");
    } catch {
      log.error({ receiptId: id }, "could not revalidate parsed receipt");
    }
    return Response.json(receipt);
  } catch (error) {
    return toApiError(error);
  }
}
