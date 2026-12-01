import test from "node:test";
import assert from "node:assert/strict";
import { createAiRuntime } from "../server/ai/runtime.js";

const config = {
  AI_TEXT_ENABLED: "true", AI_PROVIDER_MODE: "live",
  GEMINI_API_KEY: "test-gemini-key", GEMINI_MODEL: "gemini-test-model",
  AI_IMAGE_ENABLED: "true", AI_IMAGE_PROVIDER_MODE: "live", FAL_KEY: "test-fal-key",
};

test("provider production memerlukan aktivasi eksplisit dan tidak membuka key ke status", () => {
  const closed = createAiRuntime({ env: config });
  assert.equal(closed.status.text.enabled, false);
  assert.equal(closed.status.image.enabled, false);
  const active = createAiRuntime({ env: { ...config, AI_ALLOW_LIVE_PRODUCTION: "true" } });
  assert.equal(active.status.text.enabled, true);
  assert.equal(active.status.image.enabled, true);
  assert.equal(active.status.text.mode, "live");
  assert.equal(active.status.image.mode, "live");
  assert.equal(active.localOnly, false);
  assert.equal(active.imageLocalOnly, false);
  assert.ok(!JSON.stringify(active.status).includes(config.GEMINI_API_KEY));
  assert.ok(!JSON.stringify(active.status).includes(config.FAL_KEY));
});

test("production dengan key kosong tetap tertutup tanpa fallback simulasi", () => {
  const runtime = createAiRuntime({ env: {
    ...config, AI_ALLOW_LIVE_PRODUCTION: "true", GEMINI_API_KEY: "", FAL_KEY: "",
  } });
  assert.equal(runtime.status.text.enabled, false);
  assert.equal(runtime.status.image.enabled, false);
  assert.equal(runtime.status.text.mode, "disabled");
  assert.equal(runtime.status.image.mode, "disabled");
});
