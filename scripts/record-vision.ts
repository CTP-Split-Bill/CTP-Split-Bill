import { mkdir, readFile, writeFile } from "node:fs/promises";
import { requestReceiptVisionRaw } from "../packages/services/src/vision";

const sourceDir = "tmp/issue-83-receipts";
const outputDir = "packages/domain/tests/fixtures/vision-results";
const images = ["r1.jpg", "r2.jpg", "r3.jpg", "r4.jpg", "r5.jpg", "r6.jpg"];
const mimeType = (filename: string) => filename.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

if (!process.env.CLASSROOM_AI_URL || !process.env.CLASSROOM_AI_KEY) {
  throw new Error("CLASSROOM_AI_URL and CLASSROOM_AI_KEY must be set in the environment");
}

await mkdir(outputDir, { recursive: true });
for (const [index, filename] of images.entries()) {
  if (index > 0) await wait(10_000); // Gateway limit is shared across the team.
  const bytes = new Uint8Array(await readFile(`${sourceDir}/${filename}`));
  const raw = await requestReceiptVisionRaw(bytes, mimeType(filename));
  const output = `${outputDir}/${filename.replace(/\.(?:jpe?g|png)$/i, ".txt")}`;
  await writeFile(output, raw, "utf8");
  process.stdout.write(`${filename} -> ${output} (${raw.length} chars)\n`);
}
