export const SCHEMA_VERSION_V2 = 2;
export const STORAGE_KEY_V2 = "langkahkecil:activities:v2";

export const GRADE_LEVELS = Object.freeze([
  "tk-a",
  "tk-b",
  "sd-1",
  "sd-2",
  "sd-3",
]);

export const AI_CATEGORIES = Object.freeze([
  "book",
  "drawing",
  "writing",
  "custom",
]);

export const ASSISTANCE_LEVELS = Object.freeze([
  "concise",
  "step-by-step",
]);

export const IMAGE_MIME_TYPES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

export const AI_LIMITS = Object.freeze({
  instruction: 1500,
  learningGoal: 300,
  materialsNotes: 300,
  visualBrief: 500,
  altText: 200,
  teacherNotes: 5,
  teacherNote: 300,
  generatedSteps: 6,
});

/**
 * Visual:
 *
 * Ikon:
 * { kind: "icon" }
 *
 * Gambar:
 * {
 *   kind: "generated" | "uploaded",
 *   assetId: string,
 *   altText: string,
 *   mimeType: string,
 *   width: number,
 *   height: number,
 *   needsReview: boolean
 * }
 *
 * Generated juga memiliki model dan styleVersion.
 * Seed bersifat opsional.
 *
 * Blob gambar disimpan terpisah di IndexedDB.
 */

/**
 * Activity v2 mempertahankan field inti v1:
 * id, title, type, language, steps, createdAt, updatedAt.
 *
 * Field tambahan:
 * - schemaVersion: 2
 * - source: "manual" | "ai"
 * - formData: object untuk manual, null untuk AI
 * - aiInput: null untuk manual, object untuk AI
 * - generation: null untuk manual, metadata model teks untuk AI
 * - teacherNotes: string[]
 * - reviewedAt: ISO timestamp | null
 *
 * Setiap step juga memiliki:
 * - visualBrief: string
 * - visual: metadata visual
 *
 * Source menjelaskan asal teks aktivitas.
 * Aktivitas manual tetap dapat memakai gambar hasil AI.
 */