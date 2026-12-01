import { createActivityStoreV2 } from "./activityStoreV2.js";
import { validateActivityV2 } from "./validatorsV2.js";
import { validateBuilderInput } from "./validators.js";
import { SCHEMA_VERSION_V2 } from "./modelsV2.js";

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function isRecord(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function prepareActivity(input, id, createdAt, updatedAt) {
  if (!isRecord(input)) {
    throw fail("VALIDATION_ERROR", "Data aktivitas tidak valid.");
  }

  const source = input.source ?? "manual";
  let title = input.title;
  let formData = input.formData ?? null;

  if (source === "manual") {
    const form = validateBuilderInput(
      input.type,
      input.title,
      input.formData,
    );

    if (!form.valid) {
      throw fail(
        "VALIDATION_ERROR",
        "Periksa judul dan isian formulir manual.",
      );
    }

    title = form.data.title;
    formData = form.data.formData;
  } else if (typeof title === "string") {
    title = title.trim();
  }

  const activity = {
    id,
    schemaVersion: SCHEMA_VERSION_V2,
    title,
    type: input.type,
    source,
    language: input.language ?? "id-ID",
    formData,
    aiInput: input.aiInput ?? null,
    generation: input.generation ?? null,
    teacherNotes: input.teacherNotes ?? [],
    reviewedAt: input.reviewedAt ?? null,
    steps: input.steps,
    createdAt,
    updatedAt,
  };

  const validation = validateActivityV2(activity);

  if (!validation.valid) {
    const error = fail(
      "VALIDATION_ERROR",
      "Periksa data aktivitas, instruksi, dan metadata visual kartu.",
    );
    error.fieldErrors = validation.errors;
    throw error;
  }

  // Pisahkan objek yang disimpan dari objek draft pemanggil.
  return structuredClone(activity);
}

function checkExpectedVersion(activity, expectedUpdatedAt) {
  if (
    expectedUpdatedAt !== undefined &&
    activity.updatedAt !== expectedUpdatedAt
  ) {
    throw fail(
      "CONFLICT",
      "Aktivitas berubah di tab lain. Buka kembali versi terbaru sebelum mengedit.",
    );
  }
}

export function createActivityRepository({
  getStorage = () => globalThis.localStorage,
  now = () => new Date().toISOString(),
} = {}) {
  const store = createActivityStoreV2({ getStorage });

  function listActivities() {
    return store.load().data.activities.sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
  }

  function getActivity(id) {
    return store.load().data.activities.find(
      (activity) => activity.id === id,
    ) ?? null;
  }

  function createActivity(input) {
    const snapshot = store.load();
    const activities = snapshot.data.activities;

    let id;
    do {
      id = crypto.randomUUID();
    } while (activities.some((activity) => activity.id === id));

    const timestamp = now();
    const activity = prepareActivity(
      input,
      id,
      timestamp,
      timestamp,
    );

    store.commit({
      schemaVersion: SCHEMA_VERSION_V2,
      activities: [...activities, activity],
    }, snapshot.raw);

    return activity;
  }

  function updateActivity(
    id,
    changes,
    { expectedUpdatedAt } = {},
  ) {
    const snapshot = store.load();
    const activities = snapshot.data.activities;
    const index = activities.findIndex((activity) => activity.id === id);

    if (index === -1) {
      throw fail("NOT_FOUND", "Aktivitas tidak ditemukan.");
    }

    if (!isRecord(changes)) {
      throw fail("VALIDATION_ERROR", "Perubahan aktivitas tidak valid.");
    }

    const previous = activities[index];
    checkExpectedVersion(previous, expectedUpdatedAt);

    const currentTime = Date.parse(now());

    if (!Number.isFinite(currentTime)) {
      throw fail("VALIDATION_ERROR", "Waktu penyimpanan tidak valid.");
    }

    // Pastikan versi waktu berubah meskipun dua save terjadi sangat cepat.
    const updatedAt = new Date(
      Math.max(currentTime, Date.parse(previous.updatedAt) + 1),
    ).toISOString();

    const activity = prepareActivity({
      ...previous,
      ...changes,
      reviewedAt: Object.hasOwn(changes, "reviewedAt")
        ? changes.reviewedAt
        : null,
    }, previous.id, previous.createdAt, updatedAt);

    activities[index] = activity;

    store.commit({
      schemaVersion: SCHEMA_VERSION_V2,
      activities,
    }, snapshot.raw);

    return activity;
  }

  function deleteActivity(id, { expectedUpdatedAt } = {}) {
    const snapshot = store.load();
    const activities = snapshot.data.activities;
    const activity = activities.find((item) => item.id === id);

    if (!activity) return false;

    checkExpectedVersion(activity, expectedUpdatedAt);

    store.commit({
      schemaVersion: SCHEMA_VERSION_V2,
      activities: activities.filter((item) => item.id !== id),
    }, snapshot.raw);

    return true;
  }

  return {
    listActivities,
    getActivity,
    createActivity,
    updateActivity,
    deleteActivity,
  };
}

export const activityRepository = createActivityRepository();