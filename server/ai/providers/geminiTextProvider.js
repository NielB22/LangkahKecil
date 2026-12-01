import { createAiError } from "../../../src/features/ai/aiErrors.js";

const MAX_RESPONSE_BYTES = 128 * 1024;
const blockedReasons = new Set([
  "SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "IMAGE_SAFETY",
]);

async function readResponse(response) {
  if (Number(response.headers.get("content-length")) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    throw createAiError("INVALID_MODEL_OUTPUT");
  }
  const reader = response.body?.getReader();
  if (!reader) throw createAiError("INVALID_MODEL_OUTPUT");
  const decoder = new TextDecoder();
  let bytes = 0;
  let raw = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw createAiError("INVALID_MODEL_OUTPUT");
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
    try { return JSON.parse(raw); }
    catch { throw createAiError("INVALID_MODEL_OUTPUT"); }
  } finally {
    reader.releaseLock();
  }
}

export function createGeminiTextProvider({
  apiKey,
  model,
  fetchImpl = (...args) => fetch(...args),
} = {}) {
  if (
    typeof apiKey !== "string" || !apiKey.trim() || /\s/u.test(apiKey.trim()) ||
    typeof model !== "string" || !/^gemini-[a-z0-9][a-z0-9._-]{0,100}$/iu.test(model)
  ) {
    throw createAiError("AI_NOT_CONFIGURED");
  }

  return {
    mode: "live",
    model,
    async generate({ systemPrompt, userMessage, responseSchema, signal }) {
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");

      const response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          redirect: "error",
          signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey.trim() },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userMessage }] }],
            generationConfig: {
              candidateCount: 1,
              maxOutputTokens: 8192,
              responseMimeType: "application/json",
              responseJsonSchema: responseSchema,
            },
          }),
        },
      );

      if (!response.ok) {
        await response.body?.cancel();
        const code = response.status === 429 ? "RATE_LIMITED"
          : [401, 403].includes(response.status) ? "PROVIDER_AUTH_ERROR"
          : response.status === 404 ? "MODEL_UNAVAILABLE"
          : response.status === 503 ? "PROVIDER_UNAVAILABLE"
          : [408, 504].includes(response.status) ? "PROVIDER_TIMEOUT"
          : "PROVIDER_ERROR";
        throw createAiError(code);
      }

      const data = await readResponse(response);
      if (data?.promptFeedback?.blockReason && data.promptFeedback.blockReason !== "BLOCK_REASON_UNSPECIFIED") {
        throw createAiError("CONTENT_BLOCKED");
      }
      const candidate = data?.candidates?.[0];
      if (blockedReasons.has(candidate?.finishReason)) throw createAiError("CONTENT_BLOCKED");
      if (data?.candidates?.length !== 1 || candidate?.finishReason !== "STOP") {
        throw createAiError("INVALID_MODEL_OUTPUT");
      }

      const parts = candidate.content?.parts;
      if (!Array.isArray(parts) || !parts.length || parts.some(
        (part) => typeof part?.text !== "string" || part.functionCall || part.inlineData,
      )) throw createAiError("INVALID_MODEL_OUTPUT");

      const text = parts.filter((part) => part.thought !== true).map((part) => part.text).join("");
      if (!text.trim()) throw createAiError("INVALID_MODEL_OUTPUT");
      return text;
    },
  };
}
