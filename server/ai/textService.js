import {
  parseTextOutput,
  TEXT_OUTPUT_SCHEMA,
} from "../../src/features/ai/textContract.js";
import { createAiError } from "../../src/features/ai/aiErrors.js";
import { buildTextPrompt } from "./textPrompt.js";

export function createTextService({ provider = null, timeoutMs = 25_000 } = {}) {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new RangeError("Text service timeout must be between 1 and 60000 ms.");
  }

  async function generateText(input, { signal } = {}) {
    // Validate before any provider call; no activities or images are persisted here.
    const prompt = buildTextPrompt(input);

    if (
      !provider ||
      typeof provider.generate !== "function" ||
      !["live", "mock"].includes(provider.mode) ||
      typeof provider.model !== "string" ||
      !provider.model.trim() ||
      provider.model.length > 200
    ) {
      throw createAiError("AI_NOT_CONFIGURED");
    }

    if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");

    const controller = new AbortController();
    let timeout;
    let handleAbort;

    const interrupted = new Promise((_, reject) => {
      function stop(code) {
        const error = createAiError(code);
        controller.abort(error);
        reject(error);
      }

      handleAbort = () => stop("REQUEST_CANCELLED");
      signal?.addEventListener("abort", handleAbort, { once: true });
      timeout = setTimeout(() => stop("PROVIDER_TIMEOUT"), timeoutMs);
    });

    try {
      const raw = await Promise.race([
        Promise.resolve().then(() => {
          if (controller.signal.aborted) throw controller.signal.reason;

          return provider.generate({
            systemPrompt: prompt.systemPrompt,
            userMessage: prompt.userMessage,
            responseSchema: structuredClone(TEXT_OUTPUT_SCHEMA),
            signal: controller.signal,
          });
        }),
        interrupted,
      ]);

      if (controller.signal.aborted) throw controller.signal.reason;

      return {
        output: parseTextOutput(raw),
        generation: {
          textModel: provider.model,
          textPromptVersion: prompt.promptVersion,
        },
        mode: provider.mode,
      };
    } catch (error) {
      // Rebuild errors from an allowlist; raw provider messages never reach the UI.
      const code = controller.signal.aborted
        ? controller.signal.reason?.code
        : error?.code;
      throw createAiError(code);
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", handleAbort);
    }
  }

  return { generateText };
}
