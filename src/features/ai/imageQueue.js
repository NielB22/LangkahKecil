import { createAiError } from "./aiErrors.js";
import { IMAGE_STYLE_VERSION } from "./imageContract.js";
import { imageTarget } from "./imageDraft.js";

export const IMAGE_BATCH_LIMIT = 6;
const stopCodes = new Set([
  "RATE_LIMITED", "QUOTA_EXCEEDED", "IMAGE_CREDITS_REQUIRED", "IMAGE_AUTH_ERROR",
  "AI_DISABLED", "AI_NOT_CONFIGURED",
]);

export function planImageBatch(activity, { stepIds } = {}) {
  if (!activity) return [];
  const selected = stepIds ? new Set(stepIds) : null;
  return activity.steps
    .filter((step) => (!selected || selected.has(step.id)) && step.visual.kind === "icon" && step.visualBrief.trim())
    .slice(0, IMAGE_BATCH_LIMIT)
    .map((step) => imageTarget(activity, step.id));
}

function progress(jobs, running, stopCode = null) {
  const count = (status) => jobs.filter((job) => job.status === status).length;
  return {
    jobs: jobs.map((job) => ({ ...job })),
    total: jobs.length,
    completed: jobs.filter((job) => !["queued", "loading"].includes(job.status)).length,
    succeeded: count("success"), failed: count("error"), canceled: count("canceled"),
    stale: count("stale"), running, stopCode,
  };
}

export function cancelImageProgress(current) {
  if (!current) return null;
  return progress(current.jobs.map((job) => ["queued", "loading"].includes(job.status)
    ? { ...job, status: "canceled", message: "Dibatalkan; gambar yang sudah selesai tetap ada." }
    : job), false, "REQUEST_CANCELLED");
}

export async function runImageQueue({
  targets, getActivity, generate, prepare, commit, signal, onProgress = () => {},
}) {
  const list = Array.isArray(targets) ? Array.from(targets) : [];
  if (
    !Array.isArray(targets) || list.length < 1 || list.length > IMAGE_BATCH_LIMIT ||
    new Set(list.map((target) => target?.stepId)).size !== list.length ||
    list.some((target) => typeof target?.draftId !== "string" || !target.draftId ||
      typeof target.stepId !== "string" || !target.stepId || typeof target.fingerprint !== "string")
  ) throw createAiError("INVALID_INPUT");

  const planned = list.map((target) => ({ ...target }));
  const jobs = planned.map((target) => {
    const activity = getActivity();
    const index = activity?.steps.findIndex((step) => step.id === target.stepId) ?? -1;
    return { stepId: target.stepId, number: index + 1, status: "queued", message: "Menunggu giliran." };
  });
  let stopCode = null;
  function emit(running = true) {
    const value = progress(jobs, running, stopCode);
    try { onProgress(value); } catch { /* Observers must not break generation. */ }
    return value;
  }
  function currentStep(target) {
    const activity = getActivity();
    if (!activity || activity.id !== target.draftId) return null;
    const step = activity.steps.find((item) => item.id === target.stepId);
    return step && JSON.stringify(step) === target.fingerprint ? step : null;
  }
  function cancelRemaining() {
    for (const job of jobs) {
      if (["queued", "loading"].includes(job.status)) {
        job.status = "canceled";
        job.message = stopCode === "REQUEST_CANCELLED" ? "Dibatalkan." : "Antrean dihentikan. Periksa layanan sebelum mencoba lagi.";
      }
    }
  }

  emit();
  for (let index = 0; index < planned.length; index += 1) {
    if (signal?.aborted) { stopCode = "REQUEST_CANCELLED"; cancelRemaining(); break; }
    const target = planned[index];
    const job = jobs[index];
    const step = currentStep(target);
    if (!step) {
      Object.assign(job, { status: "stale", message: "Kartu sudah berubah; permintaan dilewati." });
      emit();
      continue;
    }
    Object.assign(job, { status: "loading", message: "Membuat gambar…" });
    emit();
    try {
      const result = await generate({ visualBrief: step.visualBrief, styleVersion: IMAGE_STYLE_VERSION }, { signal });
      if (signal?.aborted) { stopCode = "REQUEST_CANCELLED"; cancelRemaining(); break; }
      if (!currentStep(target)) {
        Object.assign(job, { status: "stale", message: "Kartu sudah berubah; hasil lama diabaikan." });
        emit();
        continue;
      }
      const record = await prepare(result.blob);
      if (signal?.aborted) { stopCode = "REQUEST_CANCELLED"; cancelRemaining(); break; }
      if (!currentStep(target) || !await commit({ target, record, result })) {
        Object.assign(job, { status: "stale", message: "Kartu sudah berubah; hasil lama diabaikan." });
      } else {
        Object.assign(job, { status: "success", message: "Gambar siap; periksa kartu dan centang persetujuan akhir sebelum menyimpan." });
      }
    } catch (error) {
      if (signal?.aborted || error?.code === "REQUEST_CANCELLED") {
        stopCode = "REQUEST_CANCELLED";
        cancelRemaining();
        break;
      }
      const safe = createAiError(error?.code?.startsWith("MEDIA_") ? "IMAGE_PROCESSING_FAILED" : error?.code);
      Object.assign(job, { status: "error", code: safe.code, message: safe.message });
      if (stopCodes.has(safe.code)) {
        stopCode = safe.code;
        cancelRemaining();
        break;
      }
    }
    emit();
  }
  return emit(false);
}
