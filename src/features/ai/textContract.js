import { ICON_OPTIONS } from "../activities/activityTypes.js";
import { LIMITS } from "../activities/models.js";
import { AI_LIMITS } from "../activities/modelsV2.js";

const MAX_OUTPUT_BYTES = 32 * 1024;

const textFields = {
  title: { max: LIMITS.stepTitle, required: false },
  instruction: { max: LIMITS.instruction, required: true },
  helpText: { max: LIMITS.helpText, required: false },
  visualBrief: { max: AI_LIMITS.visualBrief, required: true },
  altText: { max: AI_LIMITS.altText, required: true },
};

const allowedIcons = ICON_OPTIONS.map((icon) => icon.id);
const stepKeys = [...Object.keys(textFields), "icon"];

function invalidOutput() {
  return Object.assign(
    new Error(
      "Respons AI belum sesuai format. Isian tetap tersedia; coba buat draft lagi.",
    ),
    { code: "INVALID_MODEL_OUTPUT" },
  );
}

function isRecord(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  return isRecord(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) =>
      Object.prototype.hasOwnProperty.call(value, key),
    );
}

function cleanText(value, { max, required }) {
  if (typeof value !== "string" || value.length > max) {
    throw invalidOutput();
  }

  const text = value.trim();

  if (required && !text) throw invalidOutput();

  // Model output is plain text, never markup, code fences, or media URLs.
  if (
    /[<>]/u.test(text) ||
    /```/u.test(text) ||
    /(?:https?:\/\/|www\.|data:|javascript:)/iu.test(text)
  ) {
    throw invalidOutput();
  }

  return text;
}

// Provider-facing schema. Always run parseTextOutput after receiving a response;
// whitespace, duplicate steps, and plain-text rules need independent validation.
export const TEXT_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["steps", "teacherNotes"],
  properties: {
    steps: {
      type: "array",
      minItems: 1,
      maxItems: AI_LIMITS.generatedSteps,
      items: {
        type: "object",
        additionalProperties: false,
        required: stepKeys,
        properties: {
          ...Object.fromEntries(
            Object.entries(textFields).map(([name, rule]) => [
              name,
              {
                type: "string",
                minLength: rule.required ? 1 : 0,
                maxLength: rule.max,
              },
            ]),
          ),
          icon: {
            type: "string",
            enum: allowedIcons,
          },
        },
      },
    },
    teacherNotes: {
      type: "array",
      maxItems: AI_LIMITS.teacherNotes,
      items: {
        type: "string",
        minLength: 1,
        maxLength: AI_LIMITS.teacherNote,
      },
    },
  },
};

export function parseTextOutput(raw) {
  if (
    typeof raw !== "string" ||
    raw.length > MAX_OUTPUT_BYTES ||
    new TextEncoder().encode(raw).byteLength > MAX_OUTPUT_BYTES
  ) {
    throw invalidOutput();
  }

  let output;

  try {
    output = JSON.parse(raw);
  } catch {
    throw invalidOutput();
  }

  if (
    !hasExactKeys(output, ["steps", "teacherNotes"]) ||
    !Array.isArray(output.steps) ||
    output.steps.length < 1 ||
    output.steps.length > AI_LIMITS.generatedSteps ||
    !Array.isArray(output.teacherNotes) ||
    output.teacherNotes.length > AI_LIMITS.teacherNotes
  ) {
    throw invalidOutput();
  }

  const seenSteps = new Set();

  const steps = output.steps.map((step) => {
    if (
      !hasExactKeys(step, stepKeys) ||
      !allowedIcons.includes(step.icon)
    ) {
      throw invalidOutput();
    }

    const normalized = Object.fromEntries(
      Object.entries(textFields).map(([name, rule]) => [
        name,
        cleanText(step[name], rule),
      ]),
    );

    normalized.icon = step.icon;

    const signature = JSON.stringify(normalized);

    if (seenSteps.has(signature)) throw invalidOutput();
    seenSteps.add(signature);

    return normalized;
  });

  const teacherNotes = output.teacherNotes.map((note) =>
    cleanText(note, {
      max: AI_LIMITS.teacherNote,
      required: true,
    }),
  );

  return { steps, teacherNotes };
}
