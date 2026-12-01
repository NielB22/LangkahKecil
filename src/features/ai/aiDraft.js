import { parseTextRequest } from "./textRequest.js";
import { parseTextOutput } from "./textContract.js";
import { validateActivityV2 } from "../activities/validatorsV2.js";
import { createAiError } from "./aiErrors.js";

export function requestFromActivity(activity) {
  return {
    title: activity.title,
    ...activity.aiInput,
    language: "id-ID",
  };
}

export function revisionFromSteps(instruction, steps) {
  return {
    instruction,
    steps: steps.map((step) => ({
      title: step.title,
      instruction: step.instruction,
      helpText: step.helpText,
      visualBrief: step.visualBrief,
      icon: step.icon,
    })),
  };
}

export function createAiDraft({ request, result, previous = null }) {
  const normalized = parseTextRequest(request);
  const output = parseTextOutput(JSON.stringify(result.output));
  const { title, language, revision: _revision, ...aiInput } = normalized;
  const timestamp = new Date().toISOString();

  const activity = {
    id: previous?.id ?? crypto.randomUUID(),
    schemaVersion: 2,
    title,
    type: aiInput.category,
    source: "ai",
    language,
    formData: null,
    aiInput,
    generation: {
      textModel: result.generation?.textModel,
      textPromptVersion: result.generation?.textPromptVersion,
    },
    teacherNotes: output.teacherNotes,
    reviewedAt: null,
    steps: output.steps.map(({ altText: _altText, ...step }) => ({
      ...step,
      id: crypto.randomUUID(),
      visual: { kind: "icon" },
    })),
    createdAt: previous?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };

  if (!validateActivityV2(activity).valid) {
    throw createAiError("INVALID_MODEL_OUTPUT");
  }

  return activity;
}
