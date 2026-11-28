import OpenAI from "openai";
import { MAX_ATTACHMENT_BYTES } from "./storage";

const MAX_RESPONSE_CHARS = 100_000;
const PROMPT = `Read this restaurant receipt and reply with ONLY minified JSON (no markdown or explanation) in exactly this shape:
{"merchantName":string|null,"address":string|null,"purchasedAt":"YYYY-MM-DD"|null,"subtotal":"0.00"|null,"tax":"0.00"|null,"tip":"0.00"|null,"total":"0.00"|null,"items":[{"name":string,"quantity":"1"|null,"unitPrice":"0.00"|null,"totalPrice":"0.00"}]}
Rules:
- Include only food and drink lines. Skip subtotal, tax, tip, total, payment, card, cash and change lines. Never turn suggested-tip tables or handwriting into items.
- Copy every amount exactly as printed. Never multiply or calculate: if "3 MARTINI 39.00" is printed, use quantity "3" and totalPrice "39.00".
- Money values are plain numbers with two decimals, with no currency symbol or comma.
- purchasedAt must be YYYY-MM-DD. Use null when uncertain; never guess.
- tax is only a line labeled tax. A service fee or percentage fee goes in tip.
- Use printed receipt fields as authoritative. A clearly handwritten tip may be recorded as tip, but do not use a handwritten total calculation to replace the printed receipt total.
- Ignore suggested-tip tables.`;

function contentText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => typeof part === "string" ? part : (part as { text?: string } | null)?.text ?? "").join("");
  if (content && typeof content === "object" && typeof (content as { text?: unknown }).text === "string") return (content as { text: string }).text;
  return "";
}

function extractJsonObject(text: string): unknown {
  const cleaned = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    // Allow brief surrounding prose while extracting exactly one balanced
    // top-level object. Domain parsing remains responsible for its contents.
  }
  const start = cleaned.indexOf("{");
  if (start < 0) throw new Error("Vision API output did not contain a JSON object");
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let i = start; i < cleaned.length; i++) {
    const char = cleaned[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) {
      try { return JSON.parse(cleaned.slice(start, i + 1)); }
      catch { throw new Error("Vision API output contained invalid JSON"); }
    }
  }
  throw new Error("Vision API output contained incomplete JSON");
}

export async function requestReceiptVisionRaw(data: Uint8Array, contentType: string): Promise<string> {
  if (!data.byteLength || data.byteLength > MAX_ATTACHMENT_BYTES) throw new Error("Receipt image size is invalid");
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(contentType)) {
    throw new Error("Receipt image type is unsupported");
  }
  const baseURL = process.env.CLASSROOM_AI_URL;
  const apiKey = process.env.CLASSROOM_AI_KEY;
  if (!baseURL || !apiKey) throw new Error("Vision API is not configured");

  const client = new OpenAI({ baseURL, apiKey, timeout: 25_000, maxRetries: 0 });
  const image = `data:${contentType};base64,${Buffer.from(data).toString("base64")}`;
  const response = await client.chat.completions.create({
    model: "vision",
    temperature: 0,
    messages: [{ role: "user", content: [
      { type: "text", text: PROMPT },
      { type: "image_url", image_url: { url: image } },
    ] }],
  });
  const choice = response.choices[0];
  if (!choice) throw new Error("Vision API returned no choices");
  if (choice.finish_reason === "length") throw new Error("Vision API output was truncated at its token limit");
  const text = contentText(choice.message.content);
  if (typeof text !== "string" || !text.trim() || text.length > MAX_RESPONSE_CHARS) {
    throw new Error("Vision API returned no usable receipt data");
  }
  return text;
}

export async function parseReceiptWithVision(data: Uint8Array, contentType: string): Promise<unknown> {
  const text = await requestReceiptVisionRaw(data, contentType);
  const decoded = extractJsonObject(text);
  return decoded;
}
