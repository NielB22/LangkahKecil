export function textFingerprint(activity) {
  return JSON.stringify([activity.title, activity.steps.map((step) => [
    step.id, step.title, step.instruction, step.helpText, step.visualBrief,
  ])]);
}

export function imageTarget(activity, stepId) {
  const step = activity.steps.find((item) => item.id === stepId);
  return step ? { draftId: activity.id, stepId, fingerprint: JSON.stringify(step) } : null;
}

export function attachGeneratedImage(activity, target, record, metadata) {
  if (!activity || activity.id !== target.draftId) return null;
  const step = activity.steps.find((item) => item.id === target.stepId);
  if (!step || JSON.stringify(step) !== target.fingerprint) return null;
  return {
    ...activity, reviewedAt: null,
    steps: activity.steps.map((item) => item.id !== target.stepId ? item : {
      ...item,
      visual: {
        kind: "generated", assetId: record.id, altText: "", mimeType: record.mimeType,
        width: record.width, height: record.height, needsReview: true,
        model: metadata.model, styleVersion: metadata.styleVersion,
        ...(metadata.seed !== undefined ? { seed: metadata.seed } : {}),
      },
    }),
  };
}
