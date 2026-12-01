import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { createAiError, serializeAiError } from "../../src/features/ai/aiErrors.js";
import { TEXT_REQUEST_LIMITS } from "../../src/features/ai/textRequest.js";
import { logTextRequest } from "./requestLogger.js";

function sendJson(res, status, value) {
  if (res.destroyed || res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(value));
}

async function readJson(req, limit = TEXT_REQUEST_LIMITS.revisionBytes) {
  if (Number(req.headers["content-length"]) > limit) {
    throw createAiError("PAYLOAD_TOO_LARGE");
  }

  try {
    // Vercel supplies a parsed body; Vite supplies the native request stream.
    const body = req.body;
    if (body !== undefined) {
      const raw = typeof body === "string" ? body : JSON.stringify(body);
      if (Buffer.byteLength(raw) > limit) throw createAiError("PAYLOAD_TOO_LARGE");
      return typeof body === "string" ? JSON.parse(body) : body;
    }

    const chunks = [];
    let bytes = 0;
    const stream = req.iterator ? req.iterator({ destroyOnReturn: false }) : req;
    for await (const chunk of stream) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      bytes += buffer.length;
      if (bytes > limit) throw createAiError("PAYLOAD_TOO_LARGE");
      chunks.push(buffer);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    req.resume?.();
    throw createAiError(
      error?.code === "PAYLOAD_TOO_LARGE" ? "PAYLOAD_TOO_LARGE" : "INVALID_INPUT",
    );
  }
}

function assertLocalRequest(req) {
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket?.remoteAddress)) {
    throw createAiError("AI_DISABLED");
  }
  if (req.headers.origin) {
    let sameOrigin = false;
    try { sameOrigin = new URL(req.headers.origin).host === req.headers.host; } catch { /* invalid origin */ }
    if (!sameOrigin) throw createAiError("AI_DISABLED");
  }
}

export function createAiHandlers(runtime, { log = logTextRequest } = {}) {
  async function status(req, res) {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return sendJson(res, 405, serializeAiError(createAiError("METHOD_NOT_ALLOWED")));
    }
    sendJson(res, 200, runtime.status);
  }

  async function text(req, res) {
    const requestId = randomUUID();
    const startedAt = performance.now();
    const context = {
      requestId,
      mode: runtime.status?.text?.mode ?? "disabled",
      model: runtime.textModel,
    };
    function record(fields) {
      try { log({ ...context, ...fields, durationMs: performance.now() - startedAt }); }
      catch { /* Logging must not interrupt the request. */ }
    }
    res.setHeader("X-Request-Id", requestId);
    record({ event: "ai.text.started", code: "START" });
    const controller = new AbortController();
    const handleClose = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", handleClose);

    try {
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        throw createAiError("METHOD_NOT_ALLOWED");
      }
      if (runtime.localOnly) {
        assertLocalRequest(req);
      }
      const contentType = req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") {
        throw createAiError("UNSUPPORTED_MEDIA_TYPE");
      }

      const input = await readJson(req);
      const result = await runtime.generateText(input, { signal: controller.signal });
      if (controller.signal.aborted) throw createAiError("REQUEST_CANCELLED");
      sendJson(res, 200, result);
      record({
        event: "ai.text.succeeded", status: 200, code: "OK",
        mode: result.mode, model: result.generation?.textModel,
        stepCount: result.output?.steps?.length,
      });
    } catch (error) {
      const safe = createAiError(error?.code);
      sendJson(res, safe.status, serializeAiError(safe));
      record({ event: "ai.text.failed", status: safe.status, code: safe.code });
    } finally {
      res.removeListener("close", handleClose);
    }
  }

  async function image(req, res) {
    const requestId = randomUUID();
    const startedAt = performance.now();
    function record(fields) {
      try { log({ requestId, mode: runtime.status?.image?.mode, ...fields, durationMs: performance.now() - startedAt }); }
      catch { /* best effort */ }
    }
    res.setHeader("X-Request-Id", requestId);
    record({ event: "ai.image.started", code: "START" });
    const controller = new AbortController();
    const handleClose = () => { if (!res.writableEnded) controller.abort(); };
    res.on("close", handleClose);
    try {
      if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        throw createAiError("METHOD_NOT_ALLOWED");
      }
      if (runtime.imageLocalOnly) assertLocalRequest(req);
      if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw createAiError("UNSUPPORTED_MEDIA_TYPE");
      }
      const input = await readJson(req, 8 * 1024);
      const result = await runtime.generateImage(input, { signal: controller.signal });
      if (controller.signal.aborted || res.destroyed) throw createAiError("REQUEST_CANCELLED");
      const bytes = Buffer.from(await result.blob.arrayBuffer());
      res.statusCode = 200;
      res.setHeader("Content-Type", result.blob.type);
      res.setHeader("Content-Length", bytes.length);
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-AI-Model", result.model);
      res.setHeader("X-AI-Style-Version", result.styleVersion);
      res.setHeader("X-AI-Mode", result.mode);
      if (result.seed !== undefined) res.setHeader("X-AI-Seed", String(result.seed));
      res.end(bytes);
      record({ event: "ai.image.succeeded", status: 200, code: "OK", model: result.model });
    } catch (error) {
      const safe = createAiError(error?.code);
      sendJson(res, safe.status, serializeAiError(safe));
      record({ event: "ai.image.failed", status: safe.status, code: safe.code });
    } finally { res.removeListener("close", handleClose); }
  }

  return { status, text, image };
}
