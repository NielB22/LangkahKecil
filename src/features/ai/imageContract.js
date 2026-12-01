import { AI_LIMITS } from "../activities/modelsV2.js";
import { createAiError } from "./aiErrors.js";

export const IMAGE_STYLE_VERSION = "image-style-v1";
export const MAX_GENERATED_IMAGE_BYTES = 2 * 1024 * 1024;

export function parseImageRequest(value) {
  if (
    !value || typeof value !== "object" || Array.isArray(value) ||
    Object.keys(value).length !== 2 ||
    !Object.hasOwn(value, "visualBrief") || !Object.hasOwn(value, "styleVersion") ||
    value.styleVersion !== IMAGE_STYLE_VERSION ||
    typeof value.visualBrief !== "string" || !value.visualBrief.trim() ||
    value.visualBrief.length > AI_LIMITS.visualBrief ||
    /[<>]|```|https?:\/\/|www\.|data:/iu.test(value.visualBrief)
  ) throw createAiError("INVALID_INPUT");

  return { visualBrief: value.visualBrief.trim(), styleVersion: IMAGE_STYLE_VERSION };
}
