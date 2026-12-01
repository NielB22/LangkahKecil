import test from "node:test";
import assert from "node:assert/strict";
import { createActivityRepository } from "../src/features/activities/activityRepository.js";
import {
  createActivityRepository as createLegacyRepository,
} from "../test-support/legacyActivityRepository.js";
import { generateActivity } from "../test-support/legacyGenerators.js";
import { validateActivityV2 } from "../src/features/activities/validatorsV2.js";
import { STORAGE_KEY as V1 } from "../src/features/activities/models.js";
import { STORAGE_KEY_V2 as V2 } from "../src/features/activities/modelsV2.js";

function makeStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.has(key) ? data.get(key) : null,
    setItem: (key, value) => data.set(key, String(value)),
  };
}

function draft() {
  return generateActivity({
    type: "book",
    title: "Latihan Matematika",
    formData: {
      subjectOrBook: "Matematika",
      page: "15",
      questionRange: "1–5",
      collectionInstruction: "",
    },
  });
}

test("generator manual menghasilkan aktivitas v2 yang valid", () => {
  const result = validateActivityV2(draft());
  assert.equal(result.valid, true, JSON.stringify(result.errors));
});

test("repository aktif memigrasikan data lama dan menjaga backup", () => {
  const storage = makeStorage();
  const legacy = createLegacyRepository({ getStorage: () => storage });
  const old = legacy.createActivity(draft());
  const backup = storage.getItem(V1);

  const repo = createActivityRepository({ getStorage: () => storage });
  const migrated = repo.getActivity(old.id);

  assert.equal(migrated.schemaVersion, 2);
  assert.equal(migrated.source, "manual");
  assert.equal(migrated.createdAt, old.createdAt);
  assert.equal(migrated.updatedAt, old.updatedAt);
  assert.equal(storage.getItem(V1), backup);
  assert.equal(repo.listActivities().length, 1);

  repo.updateActivity(old.id, { title: "Judul Baru" });
  assert.equal(storage.getItem(V1), backup);
  assert.equal(repo.getActivity(old.id).title, "Judul Baru");
});

test("create dan reload memakai v2 tanpa membuat key v1", () => {
  const storage = makeStorage();
  const repo = createActivityRepository({ getStorage: () => storage });
  const created = repo.createActivity(draft());

  const reopened = createActivityRepository({
    getStorage: () => storage,
  });

  assert.deepEqual(reopened.getActivity(created.id), created);
  assert.equal(storage.getItem(V1), null);
  assert.ok(storage.getItem(V2));
});

test("update mempertahankan ID, tanggal awal, urutan, dan metadata kartu", () => {
  const storage = makeStorage();
  const repo = createActivityRepository({ getStorage: () => storage });
  const original = repo.createActivity(draft());
  const steps = structuredClone(original.steps).reverse();

  steps[0].instruction = "Letakkan buku di rak kelas.";
  steps[0].visualBrief = "A book being placed on a classroom shelf.";

  const updated = repo.updateActivity(original.id, {
    id: "tidak-boleh-mengganti",
    createdAt: "2026-01-01T00:00:00.000Z",
    steps,
  }, {
    expectedUpdatedAt: original.updatedAt,
  });

  assert.equal(updated.id, original.id);
  assert.equal(updated.createdAt, original.createdAt);
  assert.notEqual(updated.updatedAt, original.updatedAt);
  assert.deepEqual(repo.getActivity(original.id).steps, steps);
  assert.equal(repo.listActivities().length, 1);
});

test("update dan delete menolak versi editor yang tertinggal", () => {
  const storage = makeStorage();
  const repo = createActivityRepository({ getStorage: () => storage });
  const original = repo.createActivity(draft());

  const latest = repo.updateActivity(original.id, {
    title: "Edit dari tab lain",
  });

  assert.throws(
    () => repo.updateActivity(original.id, {
      title: "Edit lama",
    }, {
      expectedUpdatedAt: original.updatedAt,
    }),
    { code: "CONFLICT" },
  );

  assert.throws(
    () => repo.deleteActivity(original.id, {
      expectedUpdatedAt: original.updatedAt,
    }),
    { code: "CONFLICT" },
  );

  assert.equal(repo.getActivity(original.id).title, latest.title);
});

test("delete hanya menghapus aktivitas yang dituju", () => {
  const storage = makeStorage();
  const repo = createActivityRepository({ getStorage: () => storage });
  const first = repo.createActivity(draft());
  const second = repo.createActivity(draft());

  assert.equal(repo.deleteActivity(first.id), true);
  assert.equal(repo.getActivity(first.id), null);
  assert.ok(repo.getActivity(second.id));
  assert.equal(repo.deleteActivity("tidak-ada"), false);
});

test("update yang gagal ditulis mempertahankan data sebelumnya", () => {
  const storage = makeStorage();
  const repo = createActivityRepository({ getStorage: () => storage });
  const original = repo.createActivity(draft());
  const before = storage.getItem(V2);

  storage.setItem = () => {
    throw Object.assign(new Error("Quota"), {
      name: "QuotaExceededError",
    });
  };

  assert.throws(
    () => repo.updateActivity(original.id, { title: "Gagal Disimpan" }),
    { code: "STORAGE_FULL" },
  );

  assert.equal(storage.getItem(V2), before);
});

test("data AI memakai cabang AI tanpa formulir manual", () => {
  const storage = makeStorage();
  const repo = createActivityRepository({ getStorage: () => storage });
  const input = draft();

  input.source = "ai";
  input.type = "custom";
  input.formData = null;
  input.aiInput = {
    gradeLevel: "tk-b",
    category: "custom",
    instruction: "Siapkan buku.",
    learningGoal: "",
    assistanceLevel: "step-by-step",
    materialsNotes: "",
  };
  input.generation = {
    textModel: "mock-test",
    textPromptVersion: "text-v1",
  };
  input.steps = [{
    ...input.steps[0],
    visualBrief: "A child preparing a book.",
  }];

  const saved = repo.createActivity(input);

  assert.equal(saved.source, "ai");
  assert.equal(saved.formData, null);
  assert.deepEqual(repo.getActivity(saved.id), saved);
});
