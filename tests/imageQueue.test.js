import test from "node:test";
import assert from "node:assert/strict";
import {
  IMAGE_BATCH_LIMIT, planImageBatch, runImageQueue, cancelImageProgress,
} from "../src/features/ai/imageQueue.js";
import { attachGeneratedImage } from "../src/features/ai/imageDraft.js";

function activity(count = 3) {
  return {
    id: "draft-1", title: "Uji antrean", reviewedAt: null,
    steps: Array.from({ length: count }, (_, index) => ({
      id: `step-${index + 1}`, title: `Langkah ${index + 1}`,
      instruction: `Kerjakan langkah ${index + 1}.`, helpText: "", icon: "pencil",
      visualBrief: `A student performing action ${index + 1}.`, visual: { kind: "icon" },
    })),
  };
}

function harness({ draft = activity(), generate, prepare, commit, signal, onProgress } = {}) {
  const state = { activity: draft, calls: [], prepared: [], committed: [], progress: [] };
  const options = {
    targets: planImageBatch(draft), getActivity: () => state.activity, signal,
    generate: async (request, options) => {
      state.calls.push(request);
      return generate ? generate(request, options) : {
        blob: new Blob(["mock"]), model: "mock-image-v1", styleVersion: "image-style-v1", mode: "mock",
      };
    },
    prepare: async (blob) => {
      state.prepared.push(blob);
      return prepare ? prepare(blob) : { id: crypto.randomUUID(), mimeType: "image/png", width: 1, height: 1 };
    },
    commit: async (job) => {
      if (commit) return commit(job, state);
      const next = attachGeneratedImage(state.activity, job.target, job.record, job.result);
      if (!next) return false;
      state.activity = next;
      state.committed.push(job.target.stepId);
      return true;
    },
    onProgress: (value) => { state.progress.push(value); onProgress?.(value); },
  };
  return { state, options, run: () => runImageQueue(options) };
}

test("batch memilih maksimal enam kartu kosong dan tidak mengubah input", () => {
  const draft = activity(10);
  draft.steps[0].visual = { kind: "uploaded", assetId: "existing-upload" };
  draft.steps[1].visual = { kind: "generated", assetId: "existing-generated", needsReview: true };
  draft.steps[2].visualBrief = "";
  const before = structuredClone(draft);
  assert.equal(IMAGE_BATCH_LIMIT, 6);
  assert.deepEqual(planImageBatch(draft).map((target) => target.stepId), [
    "step-4", "step-5", "step-6", "step-7", "step-8", "step-9",
  ]);
  assert.deepEqual(draft, before);
});

test("batch berjalan berurutan dengan tepat satu request aktif dan progres nyata", async () => {
  let active = 0;
  let maxActive = 0;
  const h = harness({ generate: async () => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    await Promise.resolve();
    active -= 1;
    return { blob: new Blob(["mock"]), model: "mock-image-v1", styleVersion: "image-style-v1" };
  } });
  const summary = await h.run();
  assert.equal(maxActive, 1);
  assert.deepEqual(h.state.committed, ["step-1", "step-2", "step-3"]);
  assert.equal(summary.succeeded, 3);
  assert.equal(summary.completed, 3);
  assert.equal(summary.running, false);
  assert.deepEqual(h.state.progress[0].jobs.map((job) => job.status), ["queued", "queued", "queued"]);
  assert.ok(h.state.progress.some((value) => value.succeeded === 1 && value.completed === 1));
  assert.ok(h.state.calls.every((request) => request.styleVersion === "image-style-v1"));
  assert.equal(planImageBatch(h.state.activity).length, 0);
});

test("satu kegagalan kartu tidak menghapus hasil sukses atau mengulang otomatis", async () => {
  const h = harness({ generate: async (request) => {
    if (request.visualBrief.includes("action 2")) throw Object.assign(new Error("private-provider-body"), { code: "PROVIDER_ERROR" });
    return { blob: new Blob(["mock"]), model: "mock-image-v1", styleVersion: "image-style-v1" };
  } });
  const summary = await h.run();
  assert.equal(h.state.calls.length, 3);
  assert.deepEqual(h.state.committed, ["step-1", "step-3"]);
  assert.equal(summary.succeeded, 2);
  assert.equal(summary.failed, 1);
  assert.ok(!JSON.stringify(summary).includes("private-provider-body"));
  const failedIds = summary.jobs.filter((job) => job.status === "error").map((job) => job.stepId);
  assert.deepEqual(planImageBatch(h.state.activity, { stepIds: failedIds }).map((target) => target.stepId), ["step-2"]);
});

test("limit, saldo, key dan konfigurasi menghentikan request berikutnya", async () => {
  for (const code of ["RATE_LIMITED", "QUOTA_EXCEEDED", "IMAGE_CREDITS_REQUIRED", "IMAGE_AUTH_ERROR", "AI_DISABLED", "AI_NOT_CONFIGURED"]) {
    const h = harness({ generate: async () => { throw Object.assign(new Error("private"), { code }); } });
    const summary = await h.run();
    assert.equal(h.state.calls.length, 1);
    assert.equal(summary.failed, 1);
    assert.equal(summary.canceled, 2);
    assert.equal(summary.stopCode, code);
  }
});

test("cancel sebelum mulai tidak membuat request", async () => {
  const controller = new AbortController();
  controller.abort();
  const h = harness({ signal: controller.signal });
  const summary = await h.run();
  assert.equal(h.state.calls.length, 0);
  assert.equal(summary.canceled, 3);
  assert.equal(summary.stopCode, "REQUEST_CANCELLED");
});

test("cancel saat request mengabaikan hasil terlambat dan tidak menjalankan kartu berikutnya", async () => {
  const controller = new AbortController();
  let finish;
  let notifyStarted;
  const started = new Promise((resolve) => { notifyStarted = resolve; });
  const h = harness({ signal: controller.signal, generate: async (_, { signal }) => {
    assert.equal(signal, controller.signal);
    notifyStarted();
    return new Promise((resolve) => { finish = resolve; });
  } });
  const running = h.run();
  await started;
  controller.abort();
  finish({ blob: new Blob(["late"]), model: "mock-image-v1", styleVersion: "image-style-v1" });
  const summary = await running;
  assert.equal(h.state.calls.length, 1);
  assert.equal(h.state.prepared.length, 0);
  assert.equal(h.state.committed.length, 0);
  assert.equal(summary.canceled, 3);
});

test("cancel saat kompresi mempertahankan sukses sebelumnya tanpa menerapkan hasil baru", async () => {
  const controller = new AbortController();
  let count = 0;
  const h = harness({ signal: controller.signal, prepare: async () => {
    count += 1;
    if (count === 2) controller.abort();
    return { id: crypto.randomUUID(), mimeType: "image/png", width: 1, height: 1 };
  } });
  const summary = await h.run();
  assert.deepEqual(h.state.committed, ["step-1"]);
  assert.equal(summary.succeeded, 1);
  assert.equal(summary.canceled, 2);
  assert.equal(h.state.calls.length, 2);
});

test("kartu yang berubah atau dihapus sebelum giliran tidak dikirim ke provider", async () => {
  const h = harness();
  h.state.activity = structuredClone(h.state.activity);
  h.state.activity.steps[0].instruction = "Instruksi baru.";
  h.state.activity.steps = h.state.activity.steps.filter((step) => step.id !== "step-2");
  const summary = await h.run();
  assert.equal(h.state.calls.length, 1);
  assert.equal(summary.stale, 2);
  assert.deepEqual(h.state.committed, ["step-3"]);
});

test("perubahan draft ketika provider berjalan menolak hasil dan semua kartu draft lama", async () => {
  const h = harness({ generate: async () => {
    h.state.activity = { ...h.state.activity, id: "new-draft" };
    return { blob: new Blob(["mock"]), model: "mock-image-v1", styleVersion: "image-style-v1" };
  } });
  const summary = await h.run();
  assert.equal(h.state.calls.length, 1);
  assert.equal(h.state.prepared.length, 0);
  assert.equal(summary.stale, 3);
});

test("penolakan commit diperlakukan sebagai hasil stale", async () => {
  const h = harness({ commit: async () => false });
  const summary = await h.run();
  assert.equal(summary.stale, 3);
  assert.equal(summary.succeeded, 0);
});

test("gagal decode menghasilkan pesan aman dan kartu lain tetap diproses", async () => {
  let count = 0;
  const h = harness({ prepare: async () => {
    count += 1;
    if (count === 1) throw Object.assign(new Error("private-decoder-error"), { code: "MEDIA_DECODE_FAILED" });
    return { id: crypto.randomUUID(), mimeType: "image/png", width: 1, height: 1 };
  } });
  const summary = await h.run();
  assert.equal(summary.failed, 1);
  assert.equal(summary.succeeded, 2);
  assert.equal(summary.jobs[0].code, "IMAGE_PROCESSING_FAILED");
  assert.ok(!JSON.stringify(summary).includes("private-decoder-error"));
});

test("rencana kosong, duplikat, sparse, dan lebih dari enam ditolak tanpa request", async () => {
  const h = harness();
  const first = h.options.targets[0];
  for (const targets of [[], [first, first], new Array(1), Array.from({ length: 7 }, (_, index) => ({ ...first, stepId: `step-${index}` }))]) {
    await assert.rejects(runImageQueue({ ...h.options, targets }), { code: "INVALID_INPUT" });
  }
  assert.equal(h.state.calls.length, 0);
});

test("snapshot pembatalan mempertahankan hasil sukses dan tidak mengubah snapshot lama", () => {
  const current = {
    jobs: [
      { stepId: "a", status: "success", message: "Siap" },
      { stepId: "b", status: "loading", message: "Memuat" },
      { stepId: "c", status: "queued", message: "Menunggu" },
    ],
  };
  const result = cancelImageProgress(current);
  assert.deepEqual(result.jobs.map((job) => job.status), ["success", "canceled", "canceled"]);
  assert.equal(result.succeeded, 1);
  assert.equal(result.canceled, 2);
  assert.equal(result.running, false);
  assert.equal(current.jobs[1].status, "loading");
});
