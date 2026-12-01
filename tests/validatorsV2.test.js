import test from "node:test";
import assert from "node:assert/strict";
import { generateActivity } from "../test-support/legacyGenerators.js";
import {
  validateActivityV2,
  validateAiInput,
  validateStoredDataV2,
} from "../src/features/activities/validatorsV2.js";

function manual() {
  const activity = generateActivity({
    type: "book",
    title: "Latihan Matematika",
    formData: {
      subjectOrBook: "Matematika",
      page: "15",
      questionRange: "1–5",
      collectionInstruction: "",
    },
  });

  return {
    ...activity,
    schemaVersion: 2,
    source: "manual",
    aiInput: null,
    generation: null,
    teacherNotes: [],
    reviewedAt: null,
    steps: activity.steps.map((step) => ({
      ...step,
      visualBrief: "",
      visual: { kind: "icon" },
    })),
  };
}

function ai() {
  const activity = manual();

  return {
    ...activity,
    source: "ai",
    type: "custom",
    formData: null,
    aiInput: {
      gradeLevel: "tk-b",
      category: "custom",
      instruction: "Siapkan kertas dan gambar mobil.",
      learningGoal: "",
      assistanceLevel: "step-by-step",
      materialsNotes: "",
    },
    generation: {
      textModel: "mock-test-model",
      textPromptVersion: "text-v1",
    },
    steps: [{
      ...activity.steps[0],
      instruction: "Siapkan kertas.",
      visualBrief: "A child placing paper on a desk.",
    }],
  };
}

test("menerima manual dan AI dalam envelope yang sama", () => {
  const result = validateStoredDataV2({
    schemaVersion: 2,
    activities: [manual(), ai()],
  });

  assert.equal(result.valid, true, JSON.stringify(result.errors));
});

test("AI custom tidak memerlukan formulir buku", () => {
  const activity = ai();
  assert.equal(validateActivityV2(activity).valid, true);

  activity.aiInput.category = "book";
  assert.equal(validateActivityV2(activity).valid, false);

  const customManual = manual();
  customManual.type = "custom";
  assert.equal(validateActivityV2(customManual).valid, false);
});

test("menolak jenjang, panjang input, dan field AI yang salah", () => {
  const input = ai().aiInput;

  assert.equal(
    validateAiInput({ ...input, gradeLevel: "sd-6" }).valid,
    false,
  );
  assert.equal(
    validateAiInput({ ...input, instruction: "a".repeat(1501) }).valid,
    false,
  );
  assert.equal(
    validateAiInput({ ...input, apiKey: "tidak-boleh-di-sini" }).valid,
    false,
  );
});

test("batas enam hasil AI tidak menjadi batas aktivitas tersimpan", () => {
  const activity = ai();
  const template = activity.steps[0];

  activity.steps = Array.from({ length: 8 }, (_, index) => ({
    ...template,
    id: `step-${index}`,
  }));

  assert.equal(validateActivityV2(activity).valid, true);

  activity.steps = Array.from({ length: 21 }, (_, index) => ({
    ...template,
    id: `step-${index}`,
  }));

  assert.equal(validateActivityV2(activity).valid, false);
});

test("manual dapat mempunyai gambar upload, tetapi metadata harus valid", () => {
  const activity = manual();

  activity.steps[0].visual = {
    kind: "uploaded",
    assetId: "asset-1",
    altText: "Buku di atas meja.",
    mimeType: "image/webp",
    width: 512,
    height: 512,
    needsReview: true,
  };

  assert.equal(validateActivityV2(activity).valid, true);

  activity.steps[0].visual.altText = "";
  assert.equal(validateActivityV2(activity).valid, false);

  activity.steps[0].visual.altText = "Buku.";
  activity.steps[0].visual.blobUrl = "blob:tidak-permanen";
  assert.equal(validateActivityV2(activity).valid, false);
});

test("gambar generated memerlukan model dan versi gaya", () => {
  const activity = ai();

  activity.steps[0].visual = {
    kind: "generated",
    assetId: "asset-generated",
    altText: "Anak menyiapkan kertas.",
    mimeType: "image/png",
    width: 512,
    height: 512,
    needsReview: false,
  };

  assert.equal(validateActivityV2(activity).valid, false);

  activity.steps[0].visual.model = "mock-image-model";
  activity.steps[0].visual.styleVersion = "image-style-v1";

  assert.equal(validateActivityV2(activity).valid, true);
});

test("menolak ID duplikat, versi salah, dan tanggal tidak valid", () => {
  const activity = manual();

  assert.equal(
    validateStoredDataV2({
      schemaVersion: 2,
      activities: [activity, structuredClone(activity)],
    }).valid,
    false,
  );

  activity.steps[1].id = activity.steps[0].id;
  assert.equal(validateActivityV2(activity).valid, false);

  const invalidDate = manual();
  invalidDate.updatedAt = "bukan-tanggal";
  assert.equal(validateActivityV2(invalidDate).valid, false);

  assert.equal(
    validateStoredDataV2({ schemaVersion: 99, activities: [] }).valid,
    false,
  );
});

test("validasi tidak mengubah data dan tidak mengesahkan review otomatis", () => {
  const activity = manual();
  const before = structuredClone(activity);

  validateActivityV2(activity);

  assert.deepEqual(activity, before);
  assert.equal(activity.reviewedAt, null);
});
