import test from "node:test";
import assert from "node:assert/strict";
import { migrateV1ToV2 } from "../src/features/activities/migrations.js";
import { createActivityStoreV2 } from "../src/features/activities/activityStoreV2.js";
import { STORAGE_KEY as V1 } from "../src/features/activities/models.js";
import { STORAGE_KEY_V2 as V2 } from "../src/features/activities/modelsV2.js";

function makeStorage() {
  const values = new Map();

  return {
    writes: 0,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key, value) {
      this.writes += 1;
      values.set(key, String(value));
    },
  };
}

function legacyData() {
  return {
    schemaVersion: 1,
    activities: [{
      id: "activity-lama",
      schemaVersion: 1,
      title: "Latihan Matematika",
      type: "book",
      language: "id-ID",
      formData: {
        subjectOrBook: "Matematika",
        page: "15",
        questionRange: "1–5",
        collectionInstruction: "",
      },
      steps: [
        {
          id: "step-lama-1",
          title: "Siapkan buku",
          instruction: "Siapkan buku Matematika.",
          helpText: "Cari buku di meja.",
          icon: "book",
        },
        {
          id: "step-lama-2",
          title: "Buka halaman",
          instruction: "Buka halaman 15.",
          helpText: "",
          icon: "book-open",
        },
      ],
      createdAt: "2026-11-26T01:00:00.000Z",
      updatedAt: "2026-11-26T02:00:00.000Z",
    }],
  };
}

test("migrasi mempertahankan data dan tidak mengubah input", () => {
  const original = legacyData();
  const before = structuredClone(original);
  const migrated = migrateV1ToV2(original);

  const oldActivity = original.activities[0];
  const activity = migrated.activities[0];

  assert.deepEqual(original, before);
  assert.equal(migrated.schemaVersion, 2);
  assert.equal(activity.id, oldActivity.id);
  assert.equal(activity.createdAt, oldActivity.createdAt);
  assert.equal(activity.updatedAt, oldActivity.updatedAt);
  assert.deepEqual(activity.formData, oldActivity.formData);
  assert.equal(activity.source, "manual");
  assert.equal(activity.reviewedAt, null);

  activity.steps.forEach((step, index) => {
    const { visual, visualBrief, ...oldFields } = step;
    assert.deepEqual(oldFields, oldActivity.steps[index]);
    assert.deepEqual(visual, { kind: "icon" });
    assert.equal(visualBrief, "");
  });
});

test("migrasi hanya sekali dan backup v1 tetap identik", () => {
  const storage = makeStorage();
  const raw = JSON.stringify(legacyData());
  storage.setItem(V1, raw);

  const store = createActivityStoreV2({
    getStorage: () => storage,
  });

  const first = store.load();
  const writesAfterMigration = storage.writes;
  const second = store.load();

  assert.equal(storage.getItem(V1), raw);
  assert.equal(storage.writes, writesAfterMigration);
  assert.deepEqual(second.data, first.data);
  assert.equal(second.data.activities.length, 1);
});

test("v2 yang sudah ada dipakai meskipun v1 rusak", () => {
  const storage = makeStorage();
  const current = migrateV1ToV2(legacyData());
  current.activities[0].title = "Versi terbaru";

  storage.setItem(V1, "{rusak");
  storage.setItem(V2, JSON.stringify(current));

  const store = createActivityStoreV2({
    getStorage: () => storage,
  });

  assert.equal(
    store.load().data.activities[0].title,
    "Versi terbaru",
  );
});

test("v2 rusak tidak ditimpa dari backup v1", () => {
  const storage = makeStorage();
  const rawV1 = JSON.stringify(legacyData());

  storage.setItem(V1, rawV1);
  storage.setItem(V2, "{rusak");

  const store = createActivityStoreV2({
    getStorage: () => storage,
  });

  assert.throws(() => store.load(), { code: "CORRUPT_DATA" });
  assert.equal(storage.getItem(V2), "{rusak");
  assert.equal(storage.getItem(V1), rawV1);
});

test("data v1 invalid tidak menghasilkan koleksi kosong palsu", () => {
  const invalidCases = [
    "{rusak",
    JSON.stringify({ schemaVersion: 99, activities: [] }),
  ];

  const duplicate = legacyData();
  duplicate.activities.push(
    structuredClone(duplicate.activities[0]),
  );
  invalidCases.push(JSON.stringify(duplicate));

  const invalidDate = legacyData();
  invalidDate.activities[0].createdAt = "tanggal-salah";
  invalidCases.push(JSON.stringify(invalidDate));

  for (const raw of invalidCases) {
    const storage = makeStorage();
    storage.setItem(V1, raw);

    const store = createActivityStoreV2({
      getStorage: () => storage,
    });

    assert.throws(() => store.load(), { code: "CORRUPT_DATA" });
    assert.equal(storage.getItem(V1), raw);
    assert.equal(storage.getItem(V2), null);
  }
});

test("kuota penuh mempertahankan backup v1", () => {
  const storage = makeStorage();
  const raw = JSON.stringify(legacyData());
  storage.setItem(V1, raw);

  storage.setItem = () => {
    throw Object.assign(new Error("Quota"), {
      name: "QuotaExceededError",
    });
  };

  const store = createActivityStoreV2({
    getStorage: () => storage,
  });

  assert.throws(() => store.load(), { code: "STORAGE_FULL" });
  assert.equal(storage.getItem(V1), raw);
  assert.equal(storage.getItem(V2), null);
});

test("instalasi baru mendapatkan envelope v2 kosong yang valid", () => {
  const storage = makeStorage();
  const store = createActivityStoreV2({
    getStorage: () => storage,
  });

  assert.deepEqual(store.load().data, {
    schemaVersion: 2,
    activities: [],
  });
  assert.equal(storage.getItem(V1), null);
});

test("perubahan eksternal yang terdeteksi tidak ditimpa", () => {
  const storage = makeStorage();
  storage.setItem(V1, JSON.stringify(legacyData()));

  const store = createActivityStoreV2({
    getStorage: () => storage,
  });
  const snapshot = store.load();

  const otherTab = structuredClone(snapshot.data);
  otherTab.activities[0].title = "Edit dari tab lain";

  const otherRaw = JSON.stringify(otherTab);
  storage.setItem(V2, otherRaw);

  assert.throws(
    () => store.commit(snapshot.data, snapshot.raw),
    { code: "STORAGE_CHANGED" },
  );

  assert.equal(storage.getItem(V2), otherRaw);
});

test("penyimpanan yang diblokir menghasilkan error", () => {
  const store = createActivityStoreV2({
    getStorage: () => {
      throw new Error("Blocked");
    },
  });

  assert.throws(
    () => store.load(),
    { code: "STORAGE_UNAVAILABLE" },
  );
});