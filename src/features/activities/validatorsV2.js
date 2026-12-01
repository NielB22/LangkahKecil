import {
  AI_CATEGORIES,
  AI_LIMITS,
  ASSISTANCE_LEVELS,
  GRADE_LEVELS,
  IMAGE_MIME_TYPES,
  SCHEMA_VERSION_V2,
} from "./modelsV2.js";

import { LIMITS } from "./models.js";
import { isActivityType } from "./activityTypes.js";
import { getFormConfig } from "./formConfigs.js";
import { validateBuilderInput, validateSteps } from "./validators.js";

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

function createChecks() {
  const errors = {};

  function check(condition, path, message) {
    if (!condition) errors[path] = message;
  }

  function text(value, path, max, required = true) {
    check(
      typeof value === "string" &&
        value.length <= max &&
        (!required || Boolean(value.trim())),
      path,
      required
        ? `Wajib berupa teks, maksimal ${max} karakter.`
        : `Harus berupa teks, maksimal ${max} karakter.`,
    );
  }

  function keys(value, allowed, path) {
    check(
      Object.keys(value).every((key) => allowed.includes(key)),
      `${path}.fields`,
      "Terdapat field yang tidak didukung.",
    );
  }

  function result() {
    return { valid: Object.keys(errors).length === 0, errors };
  }

  return { errors, check, text, keys, result };
}

export function validateAiInput(input) {
  const c = createChecks();

  if (!isRecord(input)) {
    c.check(false, "aiInput", "Input AI tidak valid.");
    return c.result();
  }

  c.keys(input, [
    "gradeLevel",
    "category",
    "instruction",
    "learningGoal",
    "assistanceLevel",
    "materialsNotes",
  ], "aiInput");

  c.check(
    GRADE_LEVELS.includes(input.gradeLevel),
    "gradeLevel",
    "Pilih jenjang yang tersedia.",
  );

  c.check(
    AI_CATEGORIES.includes(input.category),
    "category",
    "Pilih kategori AI yang tersedia.",
  );

  c.check(
    ASSISTANCE_LEVELS.includes(input.assistanceLevel),
    "assistanceLevel",
    "Pilih tingkat bantuan yang tersedia.",
  );

  c.text(input.instruction, "instruction", AI_LIMITS.instruction);
  c.text(input.learningGoal, "learningGoal", AI_LIMITS.learningGoal, false);
  c.text(input.materialsNotes, "materialsNotes", AI_LIMITS.materialsNotes, false);

  return c.result();
}

function validateVisual(visual, path, c) {
  if (!isRecord(visual)) {
    c.check(false, path, "Metadata visual tidak valid.");
    return;
  }

  if (visual.kind === "icon") {
    c.keys(visual, ["kind"], path);
    return;
  }

  if (!["generated", "uploaded"].includes(visual.kind)) {
    c.check(false, `${path}.kind`, "Jenis visual tidak valid.");
    return;
  }

  c.keys(visual, [
    "kind",
    "assetId",
    "altText",
    "mimeType",
    "width",
    "height",
    "needsReview",
    "model",
    "styleVersion",
    "seed",
  ], path);

  c.check(
    typeof visual.assetId === "string" &&
      Boolean(visual.assetId.trim()),
    `${path}.assetId`,
    "Referensi gambar wajib diisi.",
  );

  c.text(visual.altText, `${path}.altText`, AI_LIMITS.altText);

  c.check(
    IMAGE_MIME_TYPES.includes(visual.mimeType),
    `${path}.mimeType`,
    "Format gambar tidak didukung.",
  );

  for (const dimension of ["width", "height"]) {
    c.check(
      Number.isSafeInteger(visual[dimension]) &&
        visual[dimension] > 0,
      `${path}.${dimension}`,
      "Dimensi harus berupa bilangan bulat positif.",
    );
  }

  c.check(
    typeof visual.needsReview === "boolean",
    `${path}.needsReview`,
    "Status review visual harus berupa boolean.",
  );

  if (visual.kind === "generated") {
    c.text(visual.model, `${path}.model`, 200);
    c.text(visual.styleVersion, `${path}.styleVersion`, 100);

    if (visual.seed !== undefined) {
      c.check(
        Number.isSafeInteger(visual.seed) && visual.seed >= 0,
        `${path}.seed`,
        "Seed harus berupa bilangan bulat nonnegatif.",
      );
    }
  } else {
    c.check(
      visual.model == null &&
        visual.styleVersion == null &&
        visual.seed === undefined,
      `${path}.provenance`,
      "Gambar upload tidak boleh memiliki metadata model generatif.",
    );
  }
}

export function validateActivityV2(activity) {
  const c = createChecks();

  if (!isRecord(activity)) {
    c.check(false, "activity", "Aktivitas harus berupa object.");
    return c.result();
  }

  c.keys(activity, [
    "id",
    "schemaVersion",
    "title",
    "type",
    "source",
    "language",
    "formData",
    "aiInput",
    "generation",
    "teacherNotes",
    "reviewedAt",
    "steps",
    "createdAt",
    "updatedAt",
  ], "activity");

  c.check(
    activity.schemaVersion === SCHEMA_VERSION_V2,
    "schemaVersion",
    "Versi aktivitas harus 2.",
  );

  c.check(
    typeof activity.id === "string" && Boolean(activity.id.trim()),
    "id",
    "ID aktivitas wajib diisi.",
  );

  c.text(
    typeof activity.title === "string"
      ? activity.title.trim()
      : activity.title,
    "title",
    LIMITS.activityTitle,
  );

  c.check(
    activity.language === "id-ID",
    "language",
    "Bahasa yang didukung saat ini adalah id-ID.",
  );

  c.check(
    ["manual", "ai"].includes(activity.source),
    "source",
    "Sumber aktivitas harus manual atau ai.",
  );

  for (const field of ["createdAt", "updatedAt"]) {
    c.check(isISODate(activity[field]), field, "Tanggal ISO tidak valid.");
  }

  c.check(
    activity.reviewedAt === null || isISODate(activity.reviewedAt),
    "reviewedAt",
    "Tanggal review harus null atau tanggal ISO.",
  );

  if (
    !Array.isArray(activity.teacherNotes) ||
    activity.teacherNotes.length > AI_LIMITS.teacherNotes
  ) {
    c.check(false, "teacherNotes", "Catatan guru maksimal 5 item.");
  } else {
    for (const [index, note] of activity.teacherNotes.entries()) {
      c.text(note, `teacherNotes.${index}`, AI_LIMITS.teacherNote);
    }
  }

  if (activity.source === "manual") {
    c.check(
      isActivityType(activity.type),
      "type",
      "Jenis tugas manual tidak didukung.",
    );

    if (!isRecord(activity.formData)) {
      c.check(false, "formData", "Formulir manual wajib tersedia.");
    } else {
      const form = validateBuilderInput(
        activity.type,
        activity.title,
        activity.formData,
      );

      c.check(form.valid, "formData", "Isian formulir manual tidak valid.");

      const fields = getFormConfig(activity.type);

      if (fields) {
        c.keys(
          activity.formData,
          fields.map((field) => field.name),
          "formData",
        );
      }
    }

    c.check(
      activity.aiInput === null && activity.generation === null,
      "sourceData",
      "Aktivitas manual harus memiliki aiInput dan generation null.",
    );
  }

  if (activity.source === "ai") {
    c.check(
      AI_CATEGORIES.includes(activity.type),
      "type",
      "Kategori aktivitas AI tidak valid.",
    );

    c.check(
      activity.formData === null,
      "formData",
      "Aktivitas AI menggunakan formData null.",
    );

    const ai = validateAiInput(activity.aiInput);

    for (const [field, message] of Object.entries(ai.errors)) {
      c.errors[`aiInput.${field}`] = message;
    }

    c.check(
      activity.aiInput?.category === activity.type,
      "aiInput.category",
      "Kategori input AI harus sama dengan jenis aktivitas.",
    );

    if (!isRecord(activity.generation)) {
      c.check(false, "generation", "Metadata generation wajib tersedia.");
    } else {
      c.keys(
        activity.generation,
        ["textModel", "textPromptVersion"],
        "generation",
      );
      c.text(activity.generation.textModel, "generation.textModel", 200);
      c.text(
        activity.generation.textPromptVersion,
        "generation.textPromptVersion",
        100,
      );
    }
  }

  c.check(
    validateSteps(activity.steps).valid,
    "steps",
    "Jumlah, isi, ikon, atau ID kartu tidak valid.",
  );

  if (Array.isArray(activity.steps)) {
    for (const [index, step] of activity.steps.entries()) {
      const path = `steps.${index}`;

      if (!isRecord(step)) {
        c.check(false, path, "Data kartu tidak valid.");
        continue;
      }

      c.keys(step, [
        "id",
        "title",
        "instruction",
        "helpText",
        "icon",
        "visualBrief",
        "visual",
      ], path);

      c.text(
        step.visualBrief,
        `${path}.visualBrief`,
        AI_LIMITS.visualBrief,
        activity.source === "ai",
      );

      validateVisual(step.visual, `${path}.visual`, c);
    }
  }

  return c.result();
}

export function validateStoredDataV2(data) {
  const c = createChecks();

  if (!isRecord(data)) {
    c.check(false, "storage", "Data penyimpanan tidak valid.");
    return c.result();
  }

  c.keys(data, ["schemaVersion", "activities"], "storage");

  c.check(
    data.schemaVersion === SCHEMA_VERSION_V2,
    "schemaVersion",
    "Versi penyimpanan harus 2.",
  );

  if (!Array.isArray(data.activities)) {
    c.check(false, "activities", "Daftar aktivitas harus berupa array.");
    return c.result();
  }

  const ids = new Set();

  for (const [index, activity] of data.activities.entries()) {
    const result = validateActivityV2(activity);

    for (const [field, message] of Object.entries(result.errors)) {
      c.errors[`activities.${index}.${field}`] = message;
    }

    if (typeof activity?.id === "string") {
      c.check(
        !ids.has(activity.id),
        `activities.${index}.id`,
        "ID aktivitas duplikat.",
      );
      ids.add(activity.id);
    }
  }

  return c.result();
}