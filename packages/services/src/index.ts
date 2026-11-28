// Re-exports the three service adapters: queue (background jobs), storage (blobs),
// and notify (live database events). Import from @project/services, never from the SDK directly.
// Boilerplate — generic queue helpers (enqueue, encode/decode). Example branches
// add typed helpers (enqueueItemCreated, enqueueThumbnail).
export { queueClient, enqueue, type JobMessage, encodeJobMessage, decodeJobMessage } from "./queue";
export {
  uploadAttachment,
  deleteAttachment,
  downloadAttachment,
  storageAvailable,
  safeBlobName,
  MAX_ATTACHMENT_BYTES,
} from "./storage";
export { stagePayload, onStage } from "./notify";
export { recognizeReceipt } from "./ocr";
export { parseReceiptWithVision, requestReceiptVisionRaw } from "./vision";
