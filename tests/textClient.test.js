import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTextClient } from "../src/features/ai/textClient.js";

function input() {
  return {
    title: "Menggambar mobil", gradeLevel: "tk-b", category: "drawing",
    instruction: "Gambar mobil.", learningGoal: "", assistanceLevel: "step-by-step",
    materialsNotes: "", language: "id-ID",
  };
}

function response() {
  return {
    output: JSON.parse(readFileSync(new URL("./fixtures/mockTextOutput.json", import.meta.url), "utf8")),
    generation: { textModel: "mock-text-v1", textPromptVersion: "text-v1" },
    mode: "mock",
  };
}

test("client mengirim JSON ke endpoint same-origin dan meneruskan pembatalan", async () => {
  const controller = new AbortController();
  let calls = 0;
  const client = createTextClient({ fetchImpl: async (url, options) => {
    calls += 1;
    assert.equal(url, "/api/ai/generate-text");
    assert.equal(options.signal, controller.signal);
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(options.body), input());
    return Response.json(response());
  } });
  const result = await client.generateText(input(), { signal: controller.signal });
  assert.equal(result.mode, "mock");
  assert.equal(result.output.steps.length, 2);
  assert.equal(calls, 1);
});

test("input invalid tidak dikirim ke backend", async () => {
  let calls = 0;
  const client = createTextClient({ fetchImpl: async () => { calls += 1; } });
  await assert.rejects(client.generateText({ ...input(), instruction: "" }), { code: "INVALID_INPUT" });
  assert.equal(calls, 0);
});

test("client menolak respons atau provenance yang rusak", async () => {
  for (const value of [
    { ...response(), mode: "unknown" },
    { ...response(), generation: null },
    { ...response(), output: { steps: [], teacherNotes: [] } },
  ]) {
    const client = createTextClient({ fetchImpl: async () => Response.json(value) });
    await assert.rejects(client.generateText(input()), { code: "INVALID_MODEL_OUTPUT" });
  }
});

test("error API, jaringan, dan pembatalan menggunakan pesan aman", async () => {
  const api = createTextClient({ fetchImpl: async () => Response.json({ error: {
    code: "RATE_LIMITED", message: "private-provider-error",
  } }, { status: 429 }) });
  await assert.rejects(api.generateText(input()), (error) => {
    assert.equal(error.code, "RATE_LIMITED");
    assert.ok(!error.message.includes("private-provider-error"));
    return true;
  });

  const network = createTextClient({ fetchImpl: async () => { throw new Error("private-network-error"); } });
  await assert.rejects(network.generateText(input()), { code: "PROVIDER_UNAVAILABLE" });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(network.generateText(input(), { signal: controller.signal }), { code: "REQUEST_CANCELLED" });
});

test("status client menolak halaman HTML atau status yang tidak dikenal", async () => {
  const html = createTextClient({ fetchImpl: async () => new Response("<html></html>") });
  await assert.rejects(html.getStatus(), { code: "AI_NOT_CONFIGURED" });
  const unknown = createTextClient({ fetchImpl: async () => Response.json({ text: { enabled: true, mode: "unknown" } }) });
  await assert.rejects(unknown.getStatus(), { code: "AI_NOT_CONFIGURED" });
});
