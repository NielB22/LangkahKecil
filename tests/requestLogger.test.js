import test from "node:test";
import assert from "node:assert/strict";
import { createRequestLogger } from "../server/ai/requestLogger.js";

test("logger hanya menulis metadata operasional tanpa prompt, output, key, atau error mentah", () => {
  const lines = [];
  const log = createRequestLogger({ write: (line) => lines.push(line) });
  log({
    event: "ai.text.succeeded", requestId: crypto.randomUUID(), mode: "live",
    model: "gemini-3.5-flash-lite", status: 200, code: "OK", durationMs: 1423.4,
    stepCount: 4, apiKey: "private-key", input: "private-task", output: "private-response",
    error: new Error("private-provider-message"),
  });
  assert.equal(lines.length, 1);
  assert.ok(lines[0].startsWith("[AI TEXT] "));
  assert.ok(!lines[0].includes("private"));
  const record = JSON.parse(lines[0].slice("[AI TEXT] ".length));
  assert.equal(record.durationMs, 1423);
  assert.equal(record.stepCount, 4);
  assert.equal(record.model, "gemini-3.5-flash-lite");
  assert.equal(record.code, "OK");
});

test("logger membatasi nilai tidak valid dan kegagalan logger tidak dilempar ke pemanggil", () => {
  const lines = [];
  const log = createRequestLogger({ write: (line) => lines.push(line) });
  log({ event: "private", requestId: "private", mode: "private", code: "private", model: "private", durationMs: -1, stepCount: 100 });
  assert.ok(!lines[0].includes("private"));
  assert.equal(JSON.parse(lines[0].slice("[AI TEXT] ".length)).code, "PROVIDER_ERROR");
  const broken = createRequestLogger({ write: () => { throw new Error("disk unavailable"); } });
  assert.doesNotThrow(() => broken({ event: "ai.text.started" }));
});
