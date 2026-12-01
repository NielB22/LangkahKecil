import { Buffer } from "node:buffer";
import { createAiError } from "../../../src/features/ai/aiErrors.js";

export function createMockImageProvider({ enabled = false } = {}) {
  if (!enabled) throw createAiError("AI_DISABLED");
  return {
    mode: "mock", model: "mock-image-v1",
    async generate({ signal } = {}) {
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      // A one-pixel fixture, visibly labeled as a simulation in the editor.
      const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==", "base64");
      return { blob: new Blob([bytes], { type: "image/png" }), seed: 0 };
    },
  };
}
