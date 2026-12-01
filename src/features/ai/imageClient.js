import { createAiError } from "./aiErrors.js";
import { parseImageRequest, MAX_GENERATED_IMAGE_BYTES, IMAGE_STYLE_VERSION } from "./imageContract.js";

export function createImageClient({ fetchImpl = (...args) => fetch(...args) } = {}) {
  return {
    async generateImage(input, { signal } = {}) {
      const request = parseImageRequest(input);
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      try {
        const response = await fetchImpl("/api/ai/generate-image", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(request), signal, cache: "no-store",
        });
        if (!response.ok) {
          const error = await response.json();
          throw createAiError(error?.error?.code);
        }
        const mimeType = response.headers.get("content-type")?.split(";")[0].trim();
        const model = response.headers.get("x-ai-model");
        const styleVersion = response.headers.get("x-ai-style-version");
        const mode = response.headers.get("x-ai-mode");
        if (
          !["image/png", "image/jpeg", "image/webp"].includes(mimeType) ||
          !["mock", "live"].includes(mode) || styleVersion !== IMAGE_STYLE_VERSION ||
          !["fal-ai/flux-1/schnell", "mock-image-v1"].includes(model) ||
          (mode === "mock") !== model.startsWith("mock-")
        ) throw createAiError("INVALID_MODEL_OUTPUT");
        if (Number(response.headers.get("content-length")) > MAX_GENERATED_IMAGE_BYTES) {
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
            if (size > MAX_GENERATED_IMAGE_BYTES) {
              await reader.cancel();
              throw createAiError("INVALID_MODEL_OUTPUT");
            }
            chunks.push(value);
          }
        } finally { reader.releaseLock(); }
        if (!size) throw createAiError("INVALID_MODEL_OUTPUT");
        const seedHeader = response.headers.get("x-ai-seed");
        const seed = seedHeader === null ? undefined : Number(seedHeader);
        if (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0)) throw createAiError("INVALID_MODEL_OUTPUT");
        return { blob: new Blob(chunks, { type: mimeType }), model, styleVersion, mode, ...(seed !== undefined ? { seed } : {}) };
      } catch (error) {
        if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
        throw createAiError(error?.code ?? "PROVIDER_UNAVAILABLE");
      }
    },
  };
}

export const imageClient = createImageClient();
