import { createAiError } from "../../../src/features/ai/aiErrors.js";

// Deliberately fixed examples: this provider tests the pipeline, not AI quality.
const example = {
  steps: [
    {
      title: "Siapkan alat",
      instruction: "Letakkan kertas dan pensil di meja.",
      helpText: "Ambil alat satu per satu.",
      visualBrief: "A student placing a sheet of paper and a pencil on a desk.",
      altText: "Anak meletakkan kertas dan pensil di meja.",
      icon: "pencil",
    },
    {
      title: "Gambar mobil",
      instruction: "Gambar sebuah mobil di kertas.",
      helpText: "Mulailah dari badan mobil.",
      visualBrief: "A student drawing a simple car on paper with a pencil.",
      altText: "Anak menggambar mobil menggunakan pensil.",
      icon: "pencil",
    },
  ],
  teacherNotes: [
    "Mode simulasi: ini contoh tetap, bukan hasil AI dari instruksi Anda. Revisi AI belum dijalankan oleh model asli.",
  ],
};

export function createMockTextProvider({ enabled = false } = {}) {
  if (!enabled) throw createAiError("AI_DISABLED");

  return {
    mode: "mock",
    model: "mock-text-v1",
    async generate({ signal } = {}) {
      if (signal?.aborted) throw createAiError("REQUEST_CANCELLED");
      return JSON.stringify(example);
    },
  };
}
