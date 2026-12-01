import { useRef } from "react";
import { Upload } from "lucide-react";

export default function CardVisualEditor({
  step,
  onUpload,
}) {
  const visual = step.visual ?? { kind: "icon" };
  const hasImage = visual.kind !== "icon";
  const inputId = `${step.id}-upload`;
  const fileInputRef = useRef(null);

  return (
    <div className="space-y-4 border-t border-forest/20 pt-4">
      <div>
        <p id={`${inputId}-label`} className="font-semibold">
          Unggah gambar custom
        </p>

        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";

            if (file) onUpload(step.id, file);
          }}
          aria-labelledby={`${inputId}-label`}
          aria-describedby={`${inputId}-hint`}
        />

        <div className="image-upload mt-2">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => fileInputRef.current?.click()}
            aria-controls={inputId}
            aria-describedby={`${inputId}-hint`}
          >
            <Upload size={20} aria-hidden="true" />
            {hasImage ? "Ganti gambar" : "Pilih gambar"}
          </button>
          <p>{hasImage
            ? "Pilih gambar lain dari perangkat untuk mengganti gambar kartu ini."
            : "Pilih gambar dari perangkat untuk ditampilkan pada kartu ini."}</p>
        </div>

        <p
          id={`${inputId}-hint`}
          className="mt-2 text-sm text-ink/75"
        >
          PNG, JPEG, atau WebP. Maksimal 5 MiB dan 4096 piksel
          pada setiap sisi.
        </p>
      </div>

      {visual.kind === "generated" && visual.model?.startsWith("mock-") && (
        <p className="text-sm font-semibold">SIMULASI — fixture satu piksel, bukan ilustrasi AI.</p>
      )}
    </div>
  );
}
