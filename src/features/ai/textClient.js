import { createAiError } from "./aiErrors.js";
import { parseTextRequest } from "./textRequest.js";
import { parseTextOutput } from "./textContract.js";

export function createTextClient({ fetchImpl = (...args) => fetch(...args) } = {}) {
  async function getStatus({ signal } = {}) {
    try {
      const response = await fetchImpl("/api/ai/status", { signal, cache: "no-store" });
      if (!response.ok) throw createAiError("PROVIDER_UNAVAILABLE");
      const value = await response.json();
      if (
        typeof value?.text?.enabled !== "boolean" ||
        !["mock", "live", "disabled"].includes(value.text.mode)
      ) {
        throw createAiError("AI_NOT_CONFIGURED");
      }
      return value;
    } catch (error) {
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      throw createAiError(error?.code ?? "AI_NOT_CONFIGURED");
    }
  }

  async function generateText(input, { signal } = {}) {
    const request = parseTextRequest(input);

    try {
      const response = await fetchImpl("/api/ai/generate-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal,
        cache: "no-store",
      });
      const value = await response.json();
      if (!response.ok) throw createAiError(value?.error?.code);

      if (
        !["mock", "live"].includes(value?.mode) ||
        typeof value.generation?.textModel !== "string" ||
        !value.generation.textModel.trim() ||
        value.generation.textModel.length > 200 ||
        typeof value.generation?.textPromptVersion !== "string" ||
        !value.generation.textPromptVersion.trim() ||
        value.generation.textPromptVersion.length > 100
      ) {
        throw createAiError("INVALID_MODEL_OUTPUT");
      }

      return {
        output: parseTextOutput(JSON.stringify(value.output)),
        generation: {
          textModel: value.generation.textModel,
          textPromptVersion: value.generation.textPromptVersion,
        },
        mode: value.mode,
      };
    } catch (error) {
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      throw createAiError(error?.code ?? "PROVIDER_UNAVAILABLE");
    }
  }

  return { getStatus, generateText };
}

export const textClient = createTextClient();
