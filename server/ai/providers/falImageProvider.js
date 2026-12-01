import { Buffer } from "node:buffer";
import { createAiError } from "../../../src/features/ai/aiErrors.js";
import { MAX_GENERATED_IMAGE_BYTES } from "../../../src/features/ai/imageContract.js";
import { assertImageBytes, readLimitedBytes } from "../imageBytes.js";

export const FAL_IMAGE_MODEL = "fal-ai/flux-1/schnell";

export function createFalImageProvider({ apiKey, fetchImpl = (...args) => fetch(...args) } = {}) {
  if (typeof apiKey !== "string" || !apiKey.trim() || /\s/u.test(apiKey.trim())) {
    throw createAiError("AI_NOT_CONFIGURED");
  }

  return {
    mode: "live", model: FAL_IMAGE_MODEL,
    async generate({ prompt, signal }) {
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      const response = await fetchImpl(`https://fal.run/${FAL_IMAGE_MODEL}`, {
        method: "POST", redirect: "error", signal,
        headers: {
          Authorization: `Key ${apiKey.trim()}`, "Content-Type": "application/json",
          "X-Fal-No-Retry": "1", "X-Fal-Store-IO": "0",
        },
        body: JSON.stringify({
          prompt, image_size: { width: 512, height: 512 }, num_images: 1,
          num_inference_steps: 4, enable_safety_checker: true,
          output_format: "png", sync_mode: true,
        }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw createAiError(response.status === 429 ? "RATE_LIMITED"
          : [401, 403].includes(response.status) ? "IMAGE_AUTH_ERROR"
          : response.status === 402 ? "IMAGE_CREDITS_REQUIRED"
          : response.status === 503 ? "PROVIDER_UNAVAILABLE"
          : [408, 504].includes(response.status) ? "PROVIDER_TIMEOUT" : "PROVIDER_ERROR");
      }

      let data;
      try { data = JSON.parse((await readLimitedBytes(response, 3 * 1024 * 1024)).toString("utf8")); }
      catch (error) { throw createAiError(error?.code ?? "INVALID_MODEL_OUTPUT"); }
      if (
        !Array.isArray(data?.has_nsfw_concepts) || data.has_nsfw_concepts.length !== 1 ||
        typeof data.has_nsfw_concepts[0] !== "boolean"
      ) throw createAiError("INVALID_MODEL_OUTPUT");
      if (data.has_nsfw_concepts[0]) throw createAiError("CONTENT_BLOCKED");
      if (!Array.isArray(data.images) || data.images.length !== 1) throw createAiError("INVALID_MODEL_OUTPUT");
      const image = data.images[0];
      if (typeof image?.url !== "string" || !["image/png", "image/jpeg", "image/webp"].includes(image.content_type)) {
        throw createAiError("INVALID_MODEL_OUTPUT");
      }

      let bytes;
      let mimeType = image.content_type;
      if (image.url.startsWith("data:")) {
        const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/u.exec(image.url);
        if (!match || match[1] !== mimeType) throw createAiError("INVALID_MODEL_OUTPUT");
        bytes = Buffer.from(match[2], "base64");
        if (bytes.toString("base64") !== match[2]) throw createAiError("INVALID_MODEL_OUTPUT");
      } else {
        let url;
        try { url = new URL(image.url); } catch { throw createAiError("INVALID_MODEL_OUTPUT"); }
        if (
          url.protocol !== "https:" || url.username || url.password || url.port ||
          !(url.hostname === "fal.media" || url.hostname.endsWith(".fal.media"))
        ) throw createAiError("INVALID_MODEL_OUTPUT");
        // No authorization header on downloads; never follow redirects or arbitrary URLs.
        const download = await fetchImpl(url.href, { signal, redirect: "error" });
        if (!download.ok) throw createAiError("PROVIDER_UNAVAILABLE");
        mimeType = download.headers.get("content-type")?.split(";")[0].trim();
        if (mimeType !== image.content_type) throw createAiError("INVALID_MODEL_OUTPUT");
        bytes = await readLimitedBytes(download, MAX_GENERATED_IMAGE_BYTES);
      }
      assertImageBytes(bytes, mimeType);
      return {
        blob: new Blob([bytes], { type: mimeType }),
        ...(Number.isSafeInteger(data.seed) && data.seed >= 0 ? { seed: data.seed } : {}),
      };
    },
  };
}
