import { createAiError } from "../../src/features/ai/aiErrors.js";
import { parseImageRequest, IMAGE_STYLE_VERSION } from "../../src/features/ai/imageContract.js";
import { buildImagePrompt } from "./imagePrompt.js";
import { assertImageBytes } from "./imageBytes.js";

export function createImageService({ provider, timeoutMs = 55_000 } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) throw new RangeError("Invalid image timeout.");
  return {
    async generateImage(input, { signal } = {}) {
      const request = parseImageRequest(input);
      const prompt = buildImagePrompt(request);
      if (!provider || !["live", "mock"].includes(provider.mode) || typeof provider.generate !== "function") {
        throw createAiError("AI_NOT_CONFIGURED");
      }
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      const controller = new AbortController();
      let timeout;
      let onAbort;
      const interrupted = new Promise((_, reject) => {
        function stop(code) {
          const error = createAiError(code);
          controller.abort(error);
          reject(error);
        }
        onAbort = () => stop("REQUEST_CANCELLED");
        signal?.addEventListener("abort", onAbort, { once: true });
        timeout = setTimeout(() => stop("PROVIDER_TIMEOUT"), timeoutMs);
      });
      try {
        const result = await Promise.race([
          Promise.resolve().then(() => {
            if (controller.signal.aborted) throw controller.signal.reason;
            return provider.generate({ prompt, signal: controller.signal });
          }), interrupted,
        ]);
        if (controller.signal.aborted) throw controller.signal.reason;
        if (!(result?.blob instanceof Blob)) throw createAiError("INVALID_MODEL_OUTPUT");
        assertImageBytes(new Uint8Array(await result.blob.arrayBuffer()), result.blob.type);
        return {
          blob: result.blob, model: provider.model, styleVersion: IMAGE_STYLE_VERSION,
          mode: provider.mode,
          ...(Number.isSafeInteger(result.seed) && result.seed >= 0 ? { seed: result.seed } : {}),
        };
      } catch (error) {
        throw createAiError(controller.signal.aborted ? controller.signal.reason?.code : error?.code);
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", onAbort);
      }
    },
  };
}
