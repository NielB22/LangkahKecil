import { useState } from "react";
import ActivityCard from "./ActivityCard.jsx";
import { LIMITS } from "../features/activities/models.js";
import { AI_LIMITS } from "../features/activities/modelsV2.js";
import { validateSteps } from "../features/activities/validators.js";
import CardVisualEditor from "./CardVisualEditor.jsx";

const textFields = [
  {
    name: "title",
    label: "Judul langkah (opsional)",
    limit: LIMITS.stepTitle,
  },
  {
    name: "instruction",
    label: "Instruksi utama",
    limit: LIMITS.instruction,
  },
  {
    name: "helpText",
    label: "Bantuan tambahan (opsional)",
    limit: LIMITS.helpText,
  },
];

const inputClass =
  "mt-2 block w-full rounded-xl border border-forest/30 bg-white px-4 py-3";

const buttonClass =
  "min-h-11 rounded-lg border border-forest/30 px-4 py-2 font-semibold text-forest hover:bg-cream disabled:cursor-not-allowed disabled:opacity-40";

export default function StepListEditor({
  steps,
  onChange,
  pendingImages = [],
  onUpload,
  showVisualBrief = false,
  onGenerateImage,
  canGenerateImages = false,
}) {
  const [notice, setNotice] = useState("");
  const validation = validateSteps(steps);

  function updateStep(id, field, value) {
    onChange(
      steps.map((step) => {
        if (step.id !== id) return step;

        const next = { ...step, [field]: value };

        if (
          ["title", "instruction", "helpText", "visualBrief"].includes(field) &&
          step.visual?.kind !== "icon"
        ) {
          next.visual = {
            ...step.visual,
            needsReview: true,
          };
        }

        return next;
      }),
    );
  }

  function moveStep(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;

    const next = [...steps];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
    setNotice(`Langkah dipindahkan ke posisi ${target + 1}.`);
  }

  function removeStep(id, index) {
    if (steps.length <= LIMITS.minSteps) return;

    if (!window.confirm(`Hapus langkah ${index + 1}?`)) return;

    onChange(steps.filter((step) => step.id !== id));
    setNotice(`Langkah ${index + 1} dihapus.`);
  }

  function addStep() {
    if (steps.length >= LIMITS.maxSteps) return;

    onChange([
      ...steps,
      {
        id: crypto.randomUUID(),
        title: "",
        instruction: "",
        helpText: "",
        icon: "list-checks",
        visualBrief: "",
        visual: { kind: "icon" },
      },
    ]);

    setNotice("Kartu baru ditambahkan. Isi instruksi utamanya.");
  }

  return (
    <div className="step-editor mt-5">
      <p className="text-sm leading-relaxed">
        Buka “Edit isi kartu” untuk mengubah teks, bantuan, atau gambar.
      </p>

      <ol className="mt-4 space-y-6">
        {steps.map((step, index) => {
          const errors = {
            ...(validation.errors[index] ?? {}),
            ...(showVisualBrief && !step.visualBrief.trim()
              ? { visualBrief: "Deskripsi visual wajib diisi untuk kartu AI." }
              : {}),
          };

          return (
            <li key={step.id}>
              <ActivityCard
                step={step}
                number={index + 1}
                pendingImage={pendingImages.find(
                  (image) => image.id === step.visual?.assetId,
                )}
              />

              <details className="card-edit-details mt-2 rounded-xl border border-forest/20 bg-white p-4">
                <summary className="cursor-pointer font-semibold text-forest">
                  Edit isi kartu {index + 1}
                </summary>

                <fieldset className="mt-5 space-y-4">
                  <legend className="sr-only">
                    Isi kartu {index + 1}
                  </legend>

                  {textFields.map((field) => {
                    const id = `${step.id}-${field.name}`;

                    return (
                      <div key={field.name}>
                        <label htmlFor={id} className="font-medium">
                          {field.label}
                        </label>

                        <textarea
                          id={id}
                          value={step[field.name]}
                          rows={field.name === "title" ? 1 : 2}
                          maxLength={field.limit}
                          required={["instruction", "visualBrief"].includes(field.name)}
                          onChange={(event) =>
                            updateStep(
                              step.id,
                              field.name,
                              event.target.value,
                            )
                          }
                          aria-invalid={Boolean(errors[field.name])}
                          aria-describedby={
                            errors[field.name]
                              ? `${id}-error`
                              : undefined
                          }
                          className={inputClass}
                        />

                        {errors[field.name] && (
                          <p
                            id={`${id}-error`}
                            className="mt-2 text-sm text-red-800"
                          >
                            {errors[field.name]}
                          </p>
                        )}
                      </div>
                    );
                  })}

                  {showVisualBrief && (
                    <section aria-label={`Gambar AI kartu ${index + 1}`} className="space-y-3 rounded-xl border border-forest/20 bg-cream p-4">
                      <label htmlFor={`${step.id}-visualBrief`} className="font-medium">
                        Prompt untuk generate ulang gambar (bahasa Inggris)
                      </label>
                      <textarea
                        id={`${step.id}-visualBrief`}
                        value={step.visualBrief}
                        rows={3}
                        maxLength={AI_LIMITS.visualBrief}
                        required
                        onChange={(event) => updateStep(step.id, "visualBrief", event.target.value)}
                        aria-invalid={Boolean(errors.visualBrief)}
                        aria-describedby={errors.visualBrief ? `${step.id}-visualBrief-error` : undefined}
                        className={inputClass}
                      />
                      {errors.visualBrief && <p id={`${step.id}-visualBrief-error`} className="text-sm text-red-800">{errors.visualBrief}</p>}
                      {onGenerateImage && <button
                        type="button"
                        disabled={!canGenerateImages || !step.visualBrief.trim()}
                        onClick={() => onGenerateImage(step.id)}
                        className={buttonClass}
                      >
                        {step.visual.kind === "icon" ? "Buat gambar AI" : "Buat ulang gambar AI"}
                      </button>}
                    </section>
                  )}
                  <CardVisualEditor step={step} onUpload={onUpload} />
                </fieldset>
              </details>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => moveStep(index, -1)}
                  aria-label={`Pindahkan langkah ${index + 1} ke atas`}
                  className={buttonClass}
                >
                  Naik
                </button>

                <button
                  type="button"
                  disabled={index === steps.length - 1}
                  onClick={() => moveStep(index, 1)}
                  aria-label={`Pindahkan langkah ${index + 1} ke bawah`}
                  className={buttonClass}
                >
                  Turun
                </button>

                <button
                  type="button"
                  disabled={steps.length <= LIMITS.minSteps}
                  onClick={() => removeStep(step.id, index)}
                  aria-label={`Hapus langkah ${index + 1}`}
                  className={buttonClass}
                >
                  Hapus
                </button>
              </div>

              {Object.keys(errors).length > 0 && (
                <p className="mt-3 text-sm text-red-800">
                  Kartu ini perlu diperbaiki. Buka Edit isi kartu.
                </p>
              )}
            </li>
          );
        })}
      </ol>

      <button
        type="button"
        disabled={steps.length >= LIMITS.maxSteps}
        onClick={addStep}
        className={`${buttonClass} mt-6`}
      >
        Tambah Kartu ({steps.length}/{LIMITS.maxSteps})
      </button>

      {!validation.valid && (
        <p role="alert" className="mt-4 text-sm text-red-800">
          {validation.errors.general ??
            "Lengkapi instruksi utama pada kartu yang ditandai."}
        </p>
      )}

      <p role="status" className="mt-3 text-sm text-forest">
        {notice}
      </p>
    </div>
  );
}
