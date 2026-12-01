import test from "node:test";
import assert from "node:assert/strict";
import { createActivityPersistence } from "../src/features/activities/activityPersistence.js";
import { createActivityRepository } from "../src/features/activities/activityRepository.js";
import { generateActivity } from "../test-support/legacyGenerators.js";
import { STORAGE_KEY_V2 } from "../src/features/activities/modelsV2.js";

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

function image(id = "draft-image-1") {
  const blob = new Blob([
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  ], { type: "image/png" });

  return {
    id,
    blob,
    mimeType: blob.type,
    width: 1,
    height: 1,
    bytes: blob.size,
    createdAt: "2026-11-30T08:00:00.000Z",
  };
}

function attach(activity, record, index = 0) {
  activity.steps[index].visual = {
    kind: "uploaded",
    assetId: record.id,
    altText: "Buku di atas meja.",
    mimeType: record.mimeType,
    width: record.width,
    height: record.height,
    needsReview: true,
  };
}

function setup() {
  const values = new Map();
  const images = new Map();

  const storage = {
    getItem: (key) => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, String(value)),
  };

  const activities = createActivityRepository({
    getStorage: () => storage,
  });

  // Inisialisasi metadata sebelum skenario kegagalan penulisan.
  activities.listActivities();

  const media = {
    async putImage(record) {
      if (images.has(record.id)) {
        throw Object.assign(new Error("Duplicate"), {
          code: "MEDIA_DUPLICATE",
        });
      }
      images.set(record.id, structuredClone(record));
      return record.id;
    },
    async getImage(id) {
      return images.get(id) ?? null;
    },
    async deleteImage(id) {
      images.delete(id);
    },
  };

  const persistence = createActivityPersistence({
    activities,
    media,
  });

  return { activities, storage, media, images, persistence };
}

test("save menyimpan gambar dan metadata tanpa mengubah draft", async () => {
  const { persistence, activities, images } = setup();
  const activity = draft();
  const record = image();
  attach(activity, record);

  const before = structuredClone(activity);

  const result = await persistence.saveActivity({
    draft: activity,
    pendingImages: [record],
  });

  const assetId = result.activity.steps[0].visual.assetId;

  assert.notEqual(assetId, record.id);
  assert.ok(images.has(assetId));
  assert.deepEqual(
    activities.getActivity(result.activity.id),
    result.activity,
  );
  assert.deepEqual(activity, before);
  assert.deepEqual(result.warnings, []);
});

test("kegagalan gambar kedua membatalkan save metadata", async () => {
  const { persistence, activities, storage, media, images } = setup();

  const activity = draft();
  const first = image("draft-1");
  const second = image("draft-2");
  attach(activity, first, 0);
  attach(activity, second, 1);

  const before = storage.getItem(STORAGE_KEY_V2);
  const originalPut = media.putImage;
  let calls = 0;

  media.putImage = async (record) => {
    calls += 1;
    if (calls === 2) {
      throw Object.assign(new Error("Storage full"), {
        code: "MEDIA_FULL",
      });
    }
    return originalPut(record);
  };

  await assert.rejects(
    persistence.saveActivity({
      draft: activity,
      pendingImages: [first, second],
    }),
    { code: "MEDIA_FULL" },
  );

  assert.equal(storage.getItem(STORAGE_KEY_V2), before);
  assert.equal(activities.listActivities().length, 0);
  assert.equal(images.size, 0);
});

test("metadata gagal: data dan gambar lama tetap utuh", async () => {
  const { persistence, storage, images } = setup();

  const originalDraft = draft();
  const originalImage = image("original-draft-image");
  attach(originalDraft, originalImage);

  const first = await persistence.saveActivity({
    draft: originalDraft,
    pendingImages: [originalImage],
  });

  const oldAssetId = first.activity.steps[0].visual.assetId;
  const edited = structuredClone(first.activity);
  const replacement = image("replacement");
  attach(edited, replacement);

  const beforeDraft = structuredClone(edited);
  const beforeStorage = storage.getItem(STORAGE_KEY_V2);

  storage.setItem = () => {
    throw new Error("Write failed");
  };

  await assert.rejects(
    persistence.saveActivity({
      draft: edited,
      savedId: first.activity.id,
      expectedUpdatedAt: first.activity.updatedAt,
      pendingImages: [replacement],
    }),
    { code: "WRITE_FAILED" },
  );

  assert.equal(storage.getItem(STORAGE_KEY_V2), beforeStorage);
  assert.ok(images.has(oldAssetId));
  assert.equal(images.size, 1);
  assert.deepEqual(edited, beforeDraft);
});

test("retry tetap bisa berhasil jika cleanup sebelumnya gagal", async () => {
  const { persistence, storage, media, images } = setup();
  const activity = draft();
  const record = image();
  attach(activity, record);

  const originalSet = storage.setItem;
  const originalDelete = media.deleteImage;

  storage.setItem = () => {
    throw new Error("Write failed");
  };
  media.deleteImage = async () => {
    throw new Error("Cleanup failed");
  };

  await assert.rejects(
    persistence.saveActivity({
      draft: activity,
      pendingImages: [record],
    }),
    (error) => {
      assert.equal(error.code, "WRITE_FAILED");
      assert.ok(error.cleanupWarnings.length > 0);
      return true;
    },
  );

  assert.equal(images.size, 1);

  storage.setItem = originalSet;
  media.deleteImage = originalDelete;

  const result = await persistence.saveActivity({
    draft: activity,
    pendingImages: [record],
  });

  assert.ok(images.has(result.activity.steps[0].visual.assetId));
  // Satu orphan lama dan satu gambar sukses dengan ID berbeda.
  assert.equal(images.size, 2);
});

test("save bersamaan pada koordinator yang sama ditolak", async () => {
  const { persistence, activities } = setup();

  const first = persistence.saveActivity({ draft: draft() });

  await assert.rejects(
    persistence.saveActivity({ draft: draft() }),
    { code: "SAVE_BUSY" },
  );

  await first;
  assert.equal(activities.listActivities().length, 1);
});

test("gambar baru tanpa Blob draft ditolak", async () => {
  const { persistence, activities } = setup();
  const activity = draft();
  attach(activity, image());

  await assert.rejects(
    persistence.saveActivity({ draft: activity }),
    { code: "MEDIA_MISSING" },
  );

  assert.equal(activities.listActivities().length, 0);
});

test("gambar lama yang hilang menghasilkan peringatan", async () => {
  const { persistence, activities } = setup();
  const activity = draft();

  attach(activity, image("missing-asset"));

  // Simulasikan metadata lama yang Blob-nya sudah hilang.
  const saved = activities.createActivity(activity);

  const result = await persistence.saveActivity({
    draft: saved,
    savedId: saved.id,
    expectedUpdatedAt: saved.updatedAt,
  });

  assert.ok(result.warnings.length > 0);
  assert.equal(
    result.activity.steps[0].visual.assetId,
    "missing-asset",
  );
});

test("delete metadata gagal tidak menghapus gambar", async () => {
  const { persistence, storage, images } = setup();
  const activity = draft();
  const record = image();
  attach(activity, record);

  const saved = await persistence.saveActivity({
    draft: activity,
    pendingImages: [record],
  });

  const before = storage.getItem(STORAGE_KEY_V2);

  storage.setItem = () => {
    throw new Error("Write failed");
  };

  await assert.rejects(
    persistence.deleteActivity({
      id: saved.activity.id,
      expectedUpdatedAt: saved.activity.updatedAt,
    }),
    { code: "WRITE_FAILED" },
  );

  assert.equal(storage.getItem(STORAGE_KEY_V2), before);
  assert.equal(images.size, 1);
});
