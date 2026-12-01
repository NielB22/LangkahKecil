import { validateBuilderInput, validateSteps } from "./validators.js";
import { validateStoredDataV2 } from "./validatorsV2.js";
import { getFormConfig } from "./formConfigs.js";

function fail(message) {
  return Object.assign(new Error(message), { code: "CORRUPT_DATA" });
}

function isRecord(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function isISODate(value) {
  if (typeof value !== "string") return false;
  const date = new Date(value);

  return !Number.isNaN(date.getTime()) &&
    date.toISOString() === value;
}

export function validateStoredDataV1(data) {
  if (
    !isRecord(data) ||
    data.schemaVersion !== 1 ||
    !Array.isArray(data.activities)
  ) {
    return false;
  }

  const ids = new Set();

  for (const activity of data.activities) {
    if (
      !isRecord(activity) ||
      activity.schemaVersion !== 1 ||
      typeof activity.id !== "string" ||
      !activity.id.trim() ||
      ids.has(activity.id) ||
      activity.language !== "id-ID" ||
      !isRecord(activity.formData) ||
      !isISODate(activity.createdAt) ||
      !isISODate(activity.updatedAt) ||
      !validateBuilderInput(
        activity.type,
        activity.title,
        activity.formData,
      ).valid ||
      !validateSteps(activity.steps).valid
    ) {
      return false;
    }

    ids.add(activity.id);
  }

  return true;
}

export function migrateV1ToV2(data) {
  if (!validateStoredDataV1(data)) {
    throw fail("Data v1 tidak valid. Migrasi dihentikan.");
  }

  const activities = data.activities.map((activity) => {
    const fields = getFormConfig(activity.type);

    // Salin field formulir yang dikenal tanpa mengubah nilainya.
    const formData = Object.fromEntries(
      fields
        .filter((field) =>
          Object.hasOwn(activity.formData, field.name),
        )
        .map((field) => [
          field.name,
          activity.formData[field.name],
        ]),
    );

    return {
      id: activity.id,
      schemaVersion: 2,
      title: activity.title,
      type: activity.type,
      source: "manual",
      language: activity.language,
      formData,
      aiInput: null,
      generation: null,
      teacherNotes: [],
      reviewedAt: null,
      createdAt: activity.createdAt,
      updatedAt: activity.updatedAt,
      steps: activity.steps.map((step) => ({
        id: step.id,
        title: step.title,
        instruction: step.instruction,
        helpText: step.helpText,
        icon: step.icon,
        visualBrief: "",
        visual: { kind: "icon" },
      })),
    };
  });

  const migrated = { schemaVersion: 2, activities };
  const validation = validateStoredDataV2(migrated);

  if (!validation.valid) {
    throw fail("Hasil konversi tidak memenuhi schema v2.");
  }

  return migrated;
}