import { createAiError } from "../../src/features/ai/aiErrors.js";

export function createRequestLogger({ write = (line) => console.info(line) } = {}) {
  return function logRequest(record) {
    // Only operational metadata is allowed; never serialize the request or error.
    const event = ["ai.text.started", "ai.text.succeeded", "ai.text.failed", "ai.image.started", "ai.image.succeeded", "ai.image.failed"].includes(record.event)
      ? record.event : "ai.text.failed";
    const safe = {
      timestamp: new Date().toISOString(),
      event,
      requestId: typeof record.requestId === "string" && /^[a-f0-9-]{36}$/iu.test(record.requestId)
        ? record.requestId : "unknown",
      mode: ["mock", "live", "disabled"].includes(record.mode) ? record.mode : "disabled",
    };
    if (Number.isInteger(record.status) && record.status >= 100 && record.status <= 599) {
      safe.status = record.status;
    }
    if (record.code) {
      safe.code = ["OK", "START"].includes(record.code)
        ? record.code : createAiError(record.code).code;
    }
    if (Number.isFinite(record.durationMs) && record.durationMs >= 0) {
      safe.durationMs = Math.round(record.durationMs);
    }
    if (typeof record.model === "string" && /^(?:(?:gemini|mock)-[a-z0-9._-]{1,120}|fal-ai\/[a-z0-9/._-]{1,120})$/iu.test(record.model)) {
      safe.model = record.model;
    }
    if (Number.isInteger(record.stepCount) && record.stepCount >= 1 && record.stepCount <= 6) {
      safe.stepCount = record.stepCount;
    }

    // A logging failure must never turn a successful generation into a failure.
    try { write(`[AI ${event.startsWith("ai.image.") ? "IMAGE" : "TEXT"}] ${JSON.stringify(safe)}`); } catch { /* best effort */ }
  };
}

export const logTextRequest = createRequestLogger();
