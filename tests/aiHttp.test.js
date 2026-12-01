import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createAiRuntime } from "../server/ai/runtime.js";
import { createAiHandlers } from "../server/ai/http.js";

function input() {
  return {
    title: "Menggambar mobil", gradeLevel: "tk-b", category: "drawing",
    instruction: "Siapkan kertas dan pensil. Gambar mobil.", learningGoal: "",
    assistanceLevel: "step-by-step", materialsNotes: "", language: "id-ID",
  };
}

async function start(t, runtime = createAiRuntime({ env: {}, development: true }), log = () => {}) {
  const handlers = createAiHandlers(runtime, { log });
  const server = createServer((req, res) => {
    if (req.url === "/parsed-body") req.body = input();
    if (req.url === "/bad-parsed-body") {
      Object.defineProperty(req, "body", { get() { throw new Error("private parser error"); } });
    }
    return req.url === "/api/ai/status" ? handlers.status(req, res) : handlers.text(req, res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  }));
  return `http://127.0.0.1:${server.address().port}`;
}

function post(body = input()) {
  return {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

test("runtime production tertutup secara default dan tidak mengganti live dengan mock", async () => {
  for (const env of [
    {},
    { AI_TEXT_ENABLED: "true", AI_PROVIDER_MODE: "live", GEMINI_API_KEY: "secret" },
    { AI_TEXT_ENABLED: "true", AI_PROVIDER_MODE: "mock" },
  ]) {
    const runtime = createAiRuntime({ env });
    assert.equal(runtime.status.text.enabled, false);
    assert.ok(!JSON.stringify(runtime.status).includes("secret"));
    await assert.rejects(runtime.generateText(input()));
  }
  const demo = createAiRuntime({ env: {
    AI_TEXT_ENABLED: "true", AI_PROVIDER_MODE: "mock", AI_ALLOW_MOCK_DEMO: "true",
  } });
  assert.equal(demo.status.text.mode, "mock");
});

test("status API menjelaskan simulasi tanpa mengirim konfigurasi rahasia", async (t) => {
  const base = await start(t);
  const response = await fetch(`${base}/api/ai/status`);
  const status = await response.json();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(status.text.mode, "mock");
  assert.equal(status.image.enabled, false);
  assert.match(status.text.message, /contoh tetap/u);
});

test("POST teks menghasilkan output tervalidasi dan provenance mock", async (t) => {
  const base = await start(t);
  const response = await fetch(`${base}/api/ai/generate-text`, post());
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.mode, "mock");
  assert.equal(result.generation.textModel, "mock-text-v1");
  assert.equal(result.output.steps.length, 2);
  assert.match(result.output.teacherNotes[0], /bukan hasil AI/u);
  assert.ok(!("id" in result.output.steps[0]));
});

test("handler menolak metode, content type, JSON rusak, dan field tambahan", async (t) => {
  const base = await start(t);
  const cases = [
    [{ method: "GET" }, 405, "METHOD_NOT_ALLOWED"],
    [{ method: "POST", body: "teks" }, 415, "UNSUPPORTED_MEDIA_TYPE"],
    [{ ...post(), body: "{" }, 400, "INVALID_INPUT"],
    [post({ ...input(), apiKey: "private" }), 400, "INVALID_INPUT"],
  ];
  for (const [options, status, code] of cases) {
    const response = await fetch(`${base}/api/ai/generate-text`, options);
    const result = await response.json();
    assert.equal(response.status, status);
    assert.equal(result.error.code, code);
    assert.ok(!JSON.stringify(result).includes("private"));
  }
});

test("payload terlalu besar ditolak termasuk request tanpa Content-Length", async (t) => {
  const base = await start(t);
  const raw = JSON.stringify({ ...input(), instruction: "a".repeat(40_000) });
  const normal = await fetch(`${base}/api/ai/generate-text`, { ...post(), body: raw });
  assert.equal(normal.status, 413);
  assert.equal((await normal.json()).error.code, "PAYLOAD_TOO_LARGE");

  const streamed = await fetch(`${base}/api/ai/generate-text`, {
    ...post(),
    duplex: "half",
    body: new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode(raw));
      controller.close();
    } }),
  });
  assert.equal(streamed.status, 413);
  assert.equal((await streamed.json()).error.code, "PAYLOAD_TOO_LARGE");
});

test("handler mendukung body parser Vercel dan menyembunyikan error parser", async (t) => {
  const base = await start(t);
  const valid = await fetch(`${base}/parsed-body`, post());
  assert.equal(valid.status, 200);

  const invalid = await fetch(`${base}/bad-parsed-body`, post());
  assert.equal(invalid.status, 400);
  assert.ok(!(await invalid.text()).includes("private parser error"));
});

test("endpoint disabled tetap ditolak meskipun frontend tidak digunakan", async (t) => {
  const base = await start(t, createAiRuntime({ env: {} }));
  const response = await fetch(`${base}/api/ai/generate-text`, post());
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "AI_DISABLED");
});

test("error internal HTTP tidak mengungkap stack atau respons provider", async (t) => {
  const base = await start(t, { async generateText() { throw new Error("private-provider-body"); } });
  const response = await fetch(`${base}/api/ai/generate-text`, post());
  const result = await response.json();
  assert.equal(response.status, 502);
  assert.equal(result.error.code, "PROVIDER_ERROR");
  assert.deepEqual(Object.keys(result.error).sort(), ["code", "message", "retryable"]);
  assert.ok(!JSON.stringify(result).includes("private-provider-body"));
});

test("mode live lokal menolak Origin asing sebelum menghubungi provider", async (t) => {
  let calls = 0;
  const base = await start(t, {
    localOnly: true,
    async generateText() { calls += 1; return { mode: "live" }; },
  });
  for (const origin of ["https://example.com", "not-an-origin"]) {
    const response = await fetch(`${base}/api/ai/generate-text`, {
      ...post(), headers: { ...post().headers, Origin: origin },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, "AI_DISABLED");
  }
  assert.equal(calls, 0);
  const valid = await fetch(`${base}/api/ai/generate-text`, {
    ...post(), headers: { ...post().headers, Origin: base },
  });
  assert.equal(valid.status, 200);
  assert.equal(calls, 1);
});

test("log request mencatat sukses dan limit dengan ID yang cocok pada response header", async (t) => {
  const records = [];
  let calls = 0;
  const base = await start(t, {
    status: { text: { mode: "live" } }, textModel: "gemini-test",
    async generateText() {
      calls += 1;
      if (calls === 2) throw Object.assign(new Error("private provider body"), { code: "RATE_LIMITED" });
      return { mode: "live", generation: { textModel: "gemini-test" }, output: { steps: [{ instruction: "private task" }] } };
    },
  }, (record) => records.push(record));

  const success = await fetch(`${base}/api/ai/generate-text`, post());
  await success.json();
  const limited = await fetch(`${base}/api/ai/generate-text`, post());
  await limited.json();

  assert.equal(records.length, 4);
  assert.equal(records[0].event, "ai.text.started");
  assert.equal(records[1].event, "ai.text.succeeded");
  assert.equal(records[1].status, 200);
  assert.equal(records[1].stepCount, 1);
  assert.equal(records[1].requestId, success.headers.get("x-request-id"));
  assert.equal(records[3].event, "ai.text.failed");
  assert.equal(records[3].status, 429);
  assert.equal(records[3].code, "RATE_LIMITED");
  assert.equal(records[3].requestId, limited.headers.get("x-request-id"));
  assert.ok(records[3].durationMs >= 0);
  assert.ok(!JSON.stringify(records).includes("private"));
});
