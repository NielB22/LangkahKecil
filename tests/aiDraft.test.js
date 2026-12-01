import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createAiDraft, requestFromActivity, revisionFromSteps, reviewAiDraft } from "../src/features/ai/aiDraft.js";
import { validateActivityV2 } from "../src/features/activities/validatorsV2.js";
import { createActivityRepository } from "../src/features/activities/activityRepository.js";
import { createActivityPersistence } from "../src/features/activities/activityPersistence.js";

function request() {
  return {
    title: "Menggambar mobil", gradeLevel: "tk-b", category: "custom",
    instruction: "Siapkan kertas dan pensil. Gambar mobil.", learningGoal: "",
    assistanceLevel: "step-by-step", materialsNotes: "", language: "id-ID",
  };
}

function result() {
  return {
    output: JSON.parse(readFileSync(new URL("./fixtures/mockTextOutput.json", import.meta.url), "utf8")),
    generation: { textModel: "mock-text-v1", textPromptVersion: "text-v1" },
    mode: "mock",
  };
}

function draftWithImages() {
  const draft = createAiDraft({ request: request(), result: result() });
  draft.steps.forEach((step, index) => {
    step.visual = {
      kind: index === 0 ? "uploaded" : "generated",
      assetId: `image-${index + 1}`,
      altText: `Gambar untuk langkah ${index + 1}.`,
      mimeType: "image/png", width: 512, height: 512, needsReview: true,
      ...(index === 0 ? {} : { model: "mock-image-v1", styleVersion: "image-style-v1" }),
    };
  });
  return draft;
}

test("persetujuan akhir mengesahkan semua gambar sekaligus tanpa mengubah draft asli", () => {
  const draft = draftWithImages();
  draft.steps.push({ ...structuredClone(draft.steps[0]), id: crypto.randomUUID(), visual: { kind: "icon" } });
  const before = structuredClone(draft);
  const reviewed = reviewAiDraft({ activity: draft, approved: true, title: "  Materi kelas  " });

  assert.equal(reviewed.title, "Materi kelas");
  assert.equal(new Date(reviewed.reviewedAt).toISOString(), reviewed.reviewedAt);
  assert.ok(reviewed.steps.slice(0, 2).every((step) => step.visual.needsReview === false));
  assert.deepEqual(reviewed.steps[2].visual, { kind: "icon" });
  assert.equal(validateActivityV2(reviewed).valid, true);
  assert.deepEqual(draft, before);
});

test("gambar tidak disahkan tanpa persetujuan akhir guru", () => {
  const draft = draftWithImages();
  const before = structuredClone(draft);
  for (const approved of [undefined, false, "true"]) {
    assert.throws(() => reviewAiDraft({ activity: draft, approved }), /centang persetujuan akhir/);
  }
  assert.deepEqual(draft, before);
});

test("gambar tanpa deskripsi manual tetap dapat disimpan dengan teks alternatif dari instruksi", () => {
  for (const index of [0, 1]) {
    const draft = draftWithImages();
    draft.steps[index].visual.altText = "   ";
    const before = structuredClone(draft);
    const reviewed = reviewAiDraft({ activity: draft, approved: true });
    assert.equal(reviewed.steps[index].visual.altText, `Ilustrasi untuk langkah: ${draft.steps[index].instruction}`);
    assert.equal(reviewed.steps[index].visual.needsReview, false);
    assert.equal(validateActivityV2(reviewed).valid, true);
    assert.deepEqual(draft, before);
  }
});

test("output AI dipetakan menjadi draft v2 dengan ID lokal dan ikon tanpa gambar otomatis", () => {
  const response = result();
  const before = structuredClone(response);
  const draft = createAiDraft({ request: request(), result: response });
  assert.equal(validateActivityV2(draft).valid, true);
  assert.equal(draft.source, "ai");
  assert.equal(draft.formData, null);
  assert.equal(draft.reviewedAt, null);
  assert.equal(new Set(draft.steps.map((step) => step.id)).size, 2);
  assert.ok(draft.steps.every((step) => step.visual.kind === "icon"));
  assert.deepEqual(requestFromActivity(draft), request());
  assert.deepEqual(response, before);
});

test("regenerate menjaga identitas aktivitas tetapi mengganti kartu dan membatalkan review", () => {
  const previous = createAiDraft({ request: request(), result: result() });
  previous.reviewedAt = new Date().toISOString();
  const next = createAiDraft({ request: request(), result: result(), previous });
  assert.equal(next.id, previous.id);
  assert.equal(next.createdAt, previous.createdAt);
  assert.equal(next.reviewedAt, null);
  assert.ok(next.steps.every((step) => !previous.steps.some((old) => old.id === step.id)));
});

test("konteks revisi hanya menyertakan isi kartu, tanpa ID atau metadata gambar", () => {
  const draft = createAiDraft({ request: request(), result: result() });
  draft.steps[0].visual = { kind: "uploaded", assetId: "private-local-asset" };
  const revision = revisionFromSteps("Beri bantuan tambahan.", draft.steps);
  assert.equal(revision.steps[0].instruction, draft.steps[0].instruction);
  assert.ok(!("id" in revision.steps[0]));
  assert.ok(!("visual" in revision.steps[0]));
  assert.ok(!JSON.stringify(revision).includes("private-local-asset"));
});

test("draft AI dapat disimpan, dibaca ulang, dan diperbarui lewat koordinator", async () => {
  const values = new Map();
  const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const activities = createActivityRepository({ getStorage: () => storage });
  const persistence = createActivityPersistence({ activities, media: {} });
  const draft = createAiDraft({ request: request(), result: result() });
  draft.reviewedAt = new Date().toISOString();
  const { activity: saved } = await persistence.saveActivity({ draft });
  const reopened = createActivityRepository({ getStorage: () => storage }).getActivity(saved.id);
  assert.deepEqual(reopened.aiInput, saved.aiInput);
  assert.equal(reopened.source, "ai");
  assert.equal(reopened.formData, null);

  reopened.steps[0].instruction = "Letakkan alat di meja kecil.";
  const { activity: updated } = await persistence.saveActivity({
    draft: reopened, savedId: reopened.id, expectedUpdatedAt: reopened.updatedAt,
  });
  assert.equal(updated.id, saved.id);
  assert.equal(updated.steps[0].instruction, "Letakkan alat di meja kecil.");
});
