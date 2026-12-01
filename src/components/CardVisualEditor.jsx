import { AI_LIMITS } from "../features/activities/modelsV2.js";

export default function CardVisualEditor({
  step,
  onChange,
  onUpload,
}) {
  const visual = step.visual ?? { kind: "icon" };
  const hasImage = visual.kind !== "icon";
  const inputId = `${step.id}-upload`;

  return (
    <div className="space-y-4 border-t border-forest/20 pt-4">
      <div>
        <label htmlFor={inputId} className="font-semibold">
          Unggah gambar
        </label>

        <input
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";

            if (file) onUpload(step.id, file);
          }}
          className="mt-2 block w-full text-sm"
          aria-describedby={`${inputId}-hint`}
        />

        <p
          id={`${inputId}-hint`}
          className="mt-2 text-sm text-ink/75"
        >
          PNG, JPEG, atau WebP. Maksimal 5 MiB dan 4096 piksel
          pada setiap sisi.
        </p>
      </div>

      {hasImage && (
        <>
          {visual.kind === "generated" && visual.model?.startsWith("mock-") && (
            <p className="text-sm font-semibold">SIMULASI — fixture satu piksel, bukan ilustrasi AI.</p>
          )}
          <div>
            <label
              htmlFor={`${step.id}-alt`}
              className="font-medium"
            >
              Deskripsi gambar
            </label>

            <textarea
              id={`${step.id}-alt`}
              value={visual.altText}
              maxLength={AI_LIMITS.altText}
              rows={2}
              onChange={(event) => {
                onChange({
                  ...visual,
                  altText: event.target.value,
                  needsReview: true,
                });
              }}
              className="mt-2 block w-full rounded-xl border border-forest/30 px-4 py-3"
              placeholder="Contoh: Anak membuka buku di atas meja."
            />

            <p className="mt-2 text-sm text-ink/75">
              Jelaskan isi gambar secara singkat untuk pembaca layar.
            </p>
          </div>

          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              checked={!visual.needsReview}
              disabled={!visual.altText.trim()}
              onChange={(event) => {
                onChange({
                  ...visual,
                  needsReview: !event.target.checked,
                });
              }}
              className="mt-1 size-5 shrink-0 accent-forest"
            />

            <span>
              Saya sudah memeriksa gambar dan deskripsinya,
              serta memastikan sesuai dengan instruksi kartu.
            </span>
          </label>

          <button
            type="button"
            onClick={() => onChange({ kind: "icon" })}
            className="min-h-11 rounded-lg border border-forest/30 px-4 py-2 font-semibold text-forest"
          >
            Gunakan ikon saja
          </button>
        </>
      )}
    </div>
  );
}
