import { LIMITS } from "../activities/models.js";
import { AI_LIMITS } from "../activities/modelsV2.js";
import { validateAiInput } from "../activities/validatorsV2.js";
import { validateSteps } from "../activities/validators.js";
import { createAiError } from "./aiErrors.js";

export const TEXT_REQUEST_LIMITS = Object.freeze({
  initialBytes: 8 * 1024,
  revisionBytes: 32 * 1024,
  revisionInstruction: 1500,
});

const inputKeys = [
  "gradeLevel", "category", "instruction", "learningGoal",
  "assistanceLevel", "materialsNotes",
];
const requestKeys = ["title", ...inputKeys, "language"];
const revisionStepKeys = [
  "title", "instruction", "helpText", "visualBrief", "icon",
];

function isRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function exactKeys(value, keys) {
  return isRecord(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}

function normalize(value) {
  return typeof value === "string" ? value.trim() : value;
}

function invalid(field, message) {
  throw createAiError("INVALID_INPUT", { [field]: message });
}

function parseRevision(revision) {
  if (!exactKeys(revision, ["instruction", "steps"])) {
    invalid("revision", "Konteks revisi tidak valid.");
  }

  if (
    typeof revision.instruction !== "string" ||
    !revision.instruction.trim() ||
    revision.instruction.length > TEXT_REQUEST_LIMITS.revisionInstruction
  ) {
    invalid("revision.instruction", "Isi arahan revisi, maksimal 1500 karakter.");
  }

  if (
    !Array.isArray(revision.steps) ||
    revision.steps.length < LIMITS.minSteps ||
    revision.steps.length > LIMITS.maxSteps
  ) {
    invalid("revision.steps", "Konteks revisi harus memuat 1–20 kartu.");
  }

  const steps = Array.from(revision.steps, (step) => {
    if (!exactKeys(step, revisionStepKeys)) {
      invalid("revision.steps", "Data kartu revisi tidak valid.");
    }

    if (
      typeof step.visualBrief !== "string" ||
      step.visualBrief.length > AI_LIMITS.visualBrief
    ) {
      invalid("revision.steps", "Deskripsi visual maksimal 500 karakter.");
    }

    // Validate before trimming so oversized input cannot bypass the limits.
    const check = validateSteps([{ ...step, id: "context-step" }]);
    if (!check.valid) {
      invalid("revision.steps", "Periksa teks dan ikon pada kartu revisi.");
    }

    return Object.fromEntries(
      revisionStepKeys.map((key) => [key, normalize(step[key])]),
    );
  });

  return { instruction: revision.instruction.trim(), steps };
}

export function parseTextRequest(input) {
  const hasRevision = isRecord(input) &&
    Object.prototype.hasOwnProperty.call(input, "revision");

  if (!exactKeys(input, hasRevision ? [...requestKeys, "revision"] : requestKeys)) {
    invalid("general", "Format permintaan AI tidak valid atau memiliki field tambahan.");
  }

  let raw;
  try {
    raw = JSON.stringify(input);
  } catch {
    invalid("general", "Permintaan AI harus berupa data JSON yang valid.");
  }

  const maxBytes = hasRevision
    ? TEXT_REQUEST_LIMITS.revisionBytes
    : TEXT_REQUEST_LIMITS.initialBytes;

  if (raw.length > maxBytes || new TextEncoder().encode(raw).byteLength > maxBytes) {
    throw createAiError("PAYLOAD_TOO_LARGE");
  }

  if (
    typeof input.title !== "string" ||
    !input.title.trim() ||
    input.title.length > LIMITS.activityTitle
  ) {
    invalid("title", "Isi judul aktivitas, maksimal 100 karakter.");
  }

  if (input.language !== "id-ID") {
    invalid("language", "Bahasa yang didukung saat ini adalah Bahasa Indonesia.");
  }

  const aiInput = Object.fromEntries(inputKeys.map((key) => [key, input[key]]));
  const validation = validateAiInput(aiInput);

  if (!validation.valid) {
    throw createAiError("INVALID_INPUT", validation.errors);
  }

  return {
    title: input.title.trim(),
    ...Object.fromEntries(inputKeys.map((key) => [key, normalize(input[key])])),
    language: "id-ID",
    ...(hasRevision ? { revision: parseRevision(input.revision) } : {}),
  };
}
