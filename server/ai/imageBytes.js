import { Buffer } from "node:buffer";
import { createAiError } from "../../src/features/ai/aiErrors.js";
import { MAX_GENERATED_IMAGE_BYTES } from "../../src/features/ai/imageContract.js";

export async function readLimitedBytes(response, limit) {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw createAiError("INVALID_MODEL_OUTPUT");
  }
  const reader = response.body?.getReader();
  if (!reader) throw createAiError("INVALID_MODEL_OUTPUT");
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw createAiError("INVALID_MODEL_OUTPUT");
      }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  } finally { reader.releaseLock(); }
}

export function assertImageBytes(bytes, mimeType) {
  const matches = (signature, offset = 0) => signature.every((v, i) => bytes[offset + i] === v);
  const valid = mimeType === "image/png" ? matches([137, 80, 78, 71, 13, 10, 26, 10])
    : mimeType === "image/jpeg" ? matches([255, 216, 255])
    : mimeType === "image/webp" && matches([82, 73, 70, 70]) && matches([87, 69, 66, 80], 8);
  if (!bytes.length || bytes.length > MAX_GENERATED_IMAGE_BYTES || !valid) {
    throw createAiError("INVALID_MODEL_OUTPUT");
  }
}
