import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Buffer } from "node:buffer";
import { parseImageRequest, IMAGE_STYLE_VERSION } from "../src/features/ai/imageContract.js";
import { buildImagePrompt } from "../server/ai/imagePrompt.js";
import { createFalImageProvider, FAL_IMAGE_MODEL } from "../server/ai/providers/falImageProvider.js";
import { createImageService } from "../server/ai/imageService.js";
import { createImageRuntime } from "../server/ai/imageRuntime.js";
import { createAiRuntime } from "../server/ai/runtime.js";
import { createAiHandlers } from "../server/ai/http.js";
import { createImageClient } from "../src/features/ai/imageClient.js";
import { imageTarget, attachGeneratedImage } from "../src/features/ai/imageDraft.js";
import { createActivityRepository } from "../src/features/activities/activityRepository.js";
import { createActivityPersistence } from "../src/features/activities/activityPersistence.js";
import { generateActivity } from "../test-support/legacyGenerators.js";
import { createRequestLogger } from "../server/ai/requestLogger.js";

const input = { visualBrief: "A student taking a book OUT of a bag.", styleVersion: IMAGE_STYLE_VERSION };
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==", "base64");
function result(url = `data:image/png;base64,${png.toString("base64")}`) {
  return { images: [{ url, width: 512, height: 512, content_type: "image/png" }], has_nsfw_concepts: [false], seed: 42 };
}
function manual() {
  return generateActivity({ type: "book", title: "Uji gambar", formData: {
    subjectOrBook: "Matematika", page: "15", questionRange: "1–3", collectionInstruction: "",
  } });
}

test("prompt gambar menjaga tindakan dan menambahkan gaya tetap dengan satu titik", () => {
  assert.deepEqual(parseImageRequest({ ...input, visualBrief: `  ${input.visualBrief}  ` }), input);
  const prompt = buildImagePrompt(input);
  assert.ok(prompt.includes("taking a book OUT of a bag."));
  assert.ok(prompt.includes("Flat 2D vector art"));
  assert.ok(prompt.includes("plain cream"));
  assert.ok(prompt.includes("no watermark"));
  assert.ok(!prompt.includes("bag.."));
});

test("kontrak gambar menolak field tambahan, style asing, teks kosong, URL dan markup", () => {
  for (const value of [
    null, { ...input, model: "other" }, { ...input, seed: 1 },
    { ...input, styleVersion: "unknown" }, { ...input, visualBrief: " " },
    { ...input, visualBrief: "a".repeat(501) }, { ...input, visualBrief: "https://example.com" },
    { ...input, visualBrief: "<script>" },
  ]) assert.throws(() => parseImageRequest(value), { code: "INVALID_INPUT" });
});

test("fal meminta tepat satu FLUX 512x512, safety aktif, key hanya di header", async () => {
  let calls = 0;
  const controller = new AbortController();
  const provider = createFalImageProvider({ apiKey: "test-only-secret", fetchImpl: async (url, options) => {
    calls += 1;
    assert.equal(url, `https://fal.run/${FAL_IMAGE_MODEL}`);
    assert.ok(!url.includes("test-only-secret"));
    assert.equal(options.headers.Authorization, "Key test-only-secret");
    assert.equal(options.headers["X-Fal-No-Retry"], "1");
    assert.equal(options.redirect, "error");
    assert.equal(options.signal, controller.signal);
    const body = JSON.parse(options.body);
    assert.equal(body.prompt, "server-owned prompt");
    assert.deepEqual(body.image_size, { width: 512, height: 512 });
    assert.equal(body.num_images, 1);
    assert.equal(body.enable_safety_checker, true);
    assert.equal(body.sync_mode, true);
    return Response.json(result());
  } });
  const generated = await provider.generate({ prompt: "server-owned prompt", signal: controller.signal });
  assert.deepEqual(Buffer.from(await generated.blob.arrayBuffer()), png);
  assert.equal(generated.seed, 42);
  assert.equal(calls, 1);
});

test("fal menolak saldo, limit, dan key bermasalah tanpa retry atau membocorkan error", async () => {
  for (const [status, code] of [[402, "IMAGE_CREDITS_REQUIRED"], [429, "RATE_LIMITED"], [401, "IMAGE_AUTH_ERROR"], [504, "PROVIDER_TIMEOUT"]]) {
    let calls = 0;
    const provider = createFalImageProvider({ apiKey: "test-key", fetchImpl: async () => {
      calls += 1;
      return new Response("private provider body", { status });
    } });
    await assert.rejects(provider.generate({ prompt: "test" }), (error) => {
      assert.equal(error.code, code);
      assert.ok(!error.message.includes("private"));
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("fal menolak hasil unsafe, gambar ganda, dan format binary palsu", async () => {
  for (const [value, code] of [
    [{ ...result(), has_nsfw_concepts: [true] }, "CONTENT_BLOCKED"],
    [{ ...result(), has_nsfw_concepts: [] }, "INVALID_MODEL_OUTPUT"],
    [{ ...result(), images: [...result().images, ...result().images] }, "INVALID_MODEL_OUTPUT"],
    [result("data:image/png;base64,aHRtbA=="), "INVALID_MODEL_OUTPUT"],
  ]) {
    const provider = createFalImageProvider({ apiKey: "test-key", fetchImpl: async () => Response.json(value) });
    await assert.rejects(provider.generate({ prompt: "test" }), { code });
  }
});

test("download hanya dari HTTPS fal.media tanpa token atau redirect", async () => {
  let calls = 0;
  const provider = createFalImageProvider({ apiKey: "test-secret", fetchImpl: async (url, options) => {
    calls += 1;
    if (calls === 1) return Response.json(result("https://v3.fal.media/files/example.png"));
    assert.equal(url, "https://v3.fal.media/files/example.png");
    assert.equal(options.headers, undefined);
    assert.equal(options.redirect, "error");
    return new Response(png, { headers: { "Content-Type": "image/png" } });
  } });
  await provider.generate({ prompt: "test" });
  assert.equal(calls, 2);

  for (const url of ["http://fal.media/a", "https://fal.media.evil.test/a", "https://127.0.0.1/a", "https://user:pass@fal.media/a", "https://fal.media:8080/a"]) {
    let attempts = 0;
    const blocked = createFalImageProvider({ apiKey: "test-key", fetchImpl: async () => {
      attempts += 1;
      return Response.json(result(url));
    } });
    await assert.rejects(blocked.generate({ prompt: "test" }), { code: "INVALID_MODEL_OUTPUT" });
    assert.equal(attempts, 1);
  }
});

test("service gambar memiliki timeout dan meneruskan pembatalan", async () => {
  let providerSignal;
  const service = createImageService({ timeoutMs: 10, provider: {
    mode: "mock", model: "mock-image-v1", generate({ signal }) {
      providerSignal = signal;
      return new Promise(() => {});
    },
  } });
  await assert.rejects(service.generateImage(input), { code: "PROVIDER_TIMEOUT" });
  assert.equal(providerSignal.aborted, true);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(service.generateImage(input, { signal: controller.signal }), { code: "REQUEST_CANCELLED" });
});

test("runtime gambar tidak aktif tanpa key dan production tidak membuka provider berbayar", () => {
  assert.equal(createImageRuntime({ env: {}, development: true }).status.enabled, false);
  const env = { AI_IMAGE_ENABLED: "true", AI_IMAGE_PROVIDER_MODE: "live", FAL_KEY: "test-secret" };
  const local = createImageRuntime({ env, development: true });
  assert.equal(local.status.mode, "live");
  assert.ok(!JSON.stringify(local.status).includes("test-secret"));
  assert.equal(createImageRuntime({ env }).status.enabled, false);
  assert.equal(createImageRuntime({ env: { ...env, FAL_KEY: "" }, development: true }).status.enabled, false);
});

test("gambar mengikuti ID kartu saat reorder dan hasil stale ditolak", () => {
  const draft = manual();
  const stepId = draft.steps[0].id;
  const target = imageTarget(draft, stepId);
  const record = { id: "new-asset", mimeType: "image/png", width: 1, height: 1 };
  const metadata = { model: FAL_IMAGE_MODEL, styleVersion: IMAGE_STYLE_VERSION, seed: 42 };
  const reordered = { ...draft, steps: [...draft.steps].reverse() };
  const next = attachGeneratedImage(reordered, target, record, metadata);
  assert.equal(next.steps.at(-1).visual.assetId, "new-asset");
  assert.equal(next.steps.at(-1).visual.needsReview, true);
  assert.equal(draft.steps[0].visual.kind, "icon");
  assert.equal(attachGeneratedImage({ ...draft, id: "other-draft" }, target, record, metadata), null);
  assert.equal(attachGeneratedImage({ ...draft, steps: draft.steps.slice(1) }, target, record, metadata), null);
  const edited = structuredClone(draft);
  edited.steps[0].instruction = "Instruksi berubah.";
  assert.equal(attachGeneratedImage(edited, target, record, metadata), null);
});

test("gambar generated dapat disimpan setelah review dan dibuka ulang tanpa inference", async () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const activities = createActivityRepository({ getStorage: () => storage });
  const images = new Map();
  const media = { putImage: async (record) => images.set(record.id, record), deleteImage: async (id) => images.delete(id) };
  const record = { id: "draft-asset", blob: new Blob([png], { type: "image/png" }), mimeType: "image/png", width: 1, height: 1, bytes: png.length, createdAt: new Date().toISOString() };
  const draft = manual();
  const next = attachGeneratedImage(draft, imageTarget(draft, draft.steps[0].id), record, { model: FAL_IMAGE_MODEL, styleVersion: IMAGE_STYLE_VERSION });
  next.steps[0].visual.altText = "Anak membuka buku.";
  next.steps[0].visual.needsReview = false;
  next.reviewedAt = new Date().toISOString();
  const { activity } = await createActivityPersistence({ activities, media }).saveActivity({ draft: next, pendingImages: [record] });
  assert.equal(activity.steps[0].visual.kind, "generated");
  assert.equal(activity.steps[0].visual.model, FAL_IMAGE_MODEL);
  assert.ok(images.has(activity.steps[0].visual.assetId));
  assert.equal(activities.getActivity(activity.id).steps[0].visual.assetId, activity.steps[0].visual.assetId);
});

test("HTTP dan client gambar menerima binary, metadata aman, dan error JSON", async (t) => {
  const runtime = createAiRuntime({ env: { AI_IMAGE_ENABLED: "true", AI_IMAGE_PROVIDER_MODE: "mock" }, development: true });
  const handlers = createAiHandlers(runtime, { log: () => {} });
  const server = createServer((req, res) => handlers.image(req, res));
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = createImageClient({ fetchImpl: (url, options) => fetch(`${base}${url}`, options) });
  const generated = await client.generateImage(input);
  assert.equal(generated.mode, "mock");
  assert.equal(generated.styleVersion, IMAGE_STYLE_VERSION);
  assert.equal(generated.blob.type, "image/png");
  assert.deepEqual(Buffer.from(await generated.blob.arrayBuffer()), png);
  const bad = await fetch(`${base}/api/ai/generate-image`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"visualBrief":"bad"}' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, "INVALID_INPUT");
  assert.equal((await fetch(`${base}/api/ai/generate-image`)).status, 405);
});

test("client gambar menolak metadata asing, payload besar, dan pembatalan", async () => {
  const headers = { "Content-Type": "image/png", "X-AI-Model": FAL_IMAGE_MODEL, "X-AI-Style-Version": IMAGE_STYLE_VERSION, "X-AI-Mode": "live" };
  for (const response of [
    new Response(png, { headers: { ...headers, "X-AI-Model": "other" } }),
    new Response(png, { headers: { ...headers, "X-AI-Style-Version": "other" } }),
    new Response(new Uint8Array(2 * 1024 * 1024 + 1), { headers }),
  ]) {
    const client = createImageClient({ fetchImpl: async () => response });
    await assert.rejects(client.generateImage(input), { code: "INVALID_MODEL_OUTPUT" });
  }
  const controller = new AbortController();
  controller.abort();
  const client = createImageClient({ fetchImpl: async () => { throw new Error("must not be called"); } });
  await assert.rejects(client.generateImage(input, { signal: controller.signal }), { code: "REQUEST_CANCELLED" });
});

test("log gambar mencatat model dan status tanpa prompt, key, atau binary", () => {
  const lines = [];
  createRequestLogger({ write: (line) => lines.push(line) })({
    event: "ai.image.succeeded", requestId: crypto.randomUUID(), mode: "live", model: FAL_IMAGE_MODEL,
    status: 200, code: "OK", durationMs: 1000, prompt: "private-prompt", blob: png, apiKey: "private-key",
  });
  assert.ok(lines[0].startsWith("[AI IMAGE] "));
  assert.ok(lines[0].includes(FAL_IMAGE_MODEL));
  assert.ok(!lines[0].includes("private"));
});
