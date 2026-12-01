import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createGeminiTextProvider } from "../server/ai/providers/geminiTextProvider.js";
import { createTextService } from "../server/ai/textService.js";
import { createAiRuntime } from "../server/ai/runtime.js";
import { TEXT_OUTPUT_SCHEMA } from "../src/features/ai/textContract.js";

const raw = readFileSync(new URL("./fixtures/mockTextOutput.json", import.meta.url), "utf8");
const model = "gemini-3.5-flash-lite";
const config = { apiKey: "fake-test-key", model };
const args = {
  systemPrompt: "trusted-system", userMessage: '{"instruction":"untrusted task"}',
  responseSchema: TEXT_OUTPUT_SCHEMA,
};
function success(parts = [{ text: raw }], finishReason = "STOP") {
  return { candidates: [{ content: { role: "model", parts }, finishReason }] };
}
function input() {
  return {
    title: "Menggambar mobil", gradeLevel: "tk-b", category: "drawing",
    instruction: "Siapkan kertas dan gambar mobil.", learningGoal: "",
    assistanceLevel: "step-by-step", materialsNotes: "", language: "id-ID",
  };
}

test("Gemini menggunakan endpoint tetap, key di header, system terpisah, dan JSON schema", async () => {
  const controller = new AbortController();
  let calls = 0;
  const provider = createGeminiTextProvider({ ...config, fetchImpl: async (url, options) => {
    calls += 1;
    assert.equal(url, `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
    assert.ok(!url.includes(config.apiKey));
    assert.equal(options.headers["x-goog-api-key"], config.apiKey);
    assert.equal(options.redirect, "error");
    assert.equal(options.signal, controller.signal);
    const body = JSON.parse(options.body);
    assert.deepEqual(body.systemInstruction.parts, [{ text: args.systemPrompt }]);
    assert.deepEqual(body.contents, [{ role: "user", parts: [{ text: args.userMessage }] }]);
    assert.deepEqual(body.generationConfig.responseJsonSchema, TEXT_OUTPUT_SCHEMA);
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.equal(body.generationConfig.candidateCount, 1);
    return Response.json(success());
  } });
  assert.equal(await provider.generate({ ...args, signal: controller.signal }), raw);
  assert.equal(provider.mode, "live");
  assert.equal(calls, 1);
});

test("konfigurasi kosong dan model berisi path atau URL ditolak sebelum request", () => {
  for (const value of [
    {}, { ...config, apiKey: "" }, { ...config, apiKey: "invalid key" },
    { ...config, model: "https://example.com" },
    { ...config, model: "gemini-test/../../other" },
  ]) assert.throws(() => createGeminiTextProvider(value), { code: "AI_NOT_CONFIGURED" });
});

test("error HTTP diterjemahkan tanpa mengirim ulang atau membocorkan body provider", async () => {
  for (const [status, code] of [
    [401, "PROVIDER_AUTH_ERROR"], [403, "PROVIDER_AUTH_ERROR"],
    [404, "MODEL_UNAVAILABLE"], [429, "RATE_LIMITED"],
    [503, "PROVIDER_UNAVAILABLE"], [504, "PROVIDER_TIMEOUT"], [400, "PROVIDER_ERROR"],
  ]) {
    let calls = 0;
    const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => {
      calls += 1;
      return new Response("private-provider-body fake-test-key", { status });
    } });
    await assert.rejects(provider.generate(args), (error) => {
      assert.equal(error.code, code);
      assert.ok(!error.message.includes("fake-test-key"));
      assert.ok(!error.message.includes("private-provider-body"));
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("safety refusal dan prompt block menghasilkan CONTENT_BLOCKED", async () => {
  for (const body of [
    { promptFeedback: { blockReason: "SAFETY" } },
    success([], "SAFETY"), success([], "PROHIBITED_CONTENT"),
  ]) {
    const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => Response.json(body) });
    await assert.rejects(provider.generate(args), { code: "CONTENT_BLOCKED" });
  }
});

test("menolak hasil terpotong, tool call, respons kosong, dan JSON envelope rusak", async () => {
  for (const body of [
    success([{ text: raw }], "MAX_TOKENS"),
    success([{ functionCall: { name: "tool" } }]),
    success([{ text: " " }]),
    success([{ text: raw, inlineData: {} }]),
    { candidates: [] }, null,
  ]) {
    const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => Response.json(body) });
    await assert.rejects(provider.generate(args), { code: "INVALID_MODEL_OUTPUT" });
  }
  const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => new Response("not-json") });
  await assert.rejects(provider.generate(args), { code: "INVALID_MODEL_OUTPUT" });
});

test("thought parts tidak diteruskan sebagai isi kartu", async () => {
  const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => Response.json(success([
    { text: "private thought", thought: true }, { text: raw },
  ])) });
  assert.equal(await provider.generate(args), raw);
});

test("respons sangat besar ditolak dengan dan tanpa Content-Length", async () => {
  for (const headers of [{}, { "Content-Length": "200000" }]) {
    const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => new Response(
      "a".repeat(140000), { headers },
    ) });
    await assert.rejects(provider.generate(args), { code: "INVALID_MODEL_OUTPUT" });
  }
});

test("request yang sudah dibatalkan tidak memanggil Gemini", async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => { calls += 1; } });
  await assert.rejects(provider.generate({ ...args, signal: controller.signal }), { code: "REQUEST_CANCELLED" });
  assert.equal(calls, 0);
});

test("adapter Gemini melewati post-validation service dan mencatat model asli", async () => {
  const provider = createGeminiTextProvider({ ...config, fetchImpl: async () => Response.json(success()) });
  const result = await createTextService({ provider }).generateText(input());
  assert.equal(result.mode, "live");
  assert.equal(result.generation.textModel, model);
  assert.equal(result.output.steps.length, 2);

  const invalid = createGeminiTextProvider({ ...config, fetchImpl: async () => Response.json(success([
    { text: '{"steps":[],"teacherNotes":[]}' },
  ])) });
  await assert.rejects(createTextService({ provider: invalid }).generateText(input()), {
    code: "INVALID_MODEL_OUTPUT",
  });
});

test("live hanya aktif lokal setelah key dan model lengkap, tanpa fallback mock", () => {
  const env = { AI_TEXT_ENABLED: "true", AI_PROVIDER_MODE: "live", GEMINI_API_KEY: config.apiKey, GEMINI_MODEL: model };
  const local = createAiRuntime({ env, development: true });
  assert.equal(local.status.text.enabled, true);
  assert.equal(local.status.text.mode, "live");
  assert.equal(local.localOnly, true);
  assert.ok(!JSON.stringify(local.status).includes(config.apiKey));
  assert.equal(createAiRuntime({ env }).status.text.enabled, false);
  const missing = createAiRuntime({ env: { ...env, GEMINI_API_KEY: "" }, development: true });
  assert.equal(missing.status.text.enabled, false);
  assert.equal(missing.status.text.mode, "disabled");
});
