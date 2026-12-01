import { isActivityType } from "./activityTypes.js";

// Rules for validating archived activities and v1 migration; no form UI uses these.

function text(name, label, required = true, maxLength = 120) {
  return { name, label, type: "text", required, maxLength };
}

function select(name, label, options) {
  return { name, label, type: "select", required: true, options };
}

const collectionField = text(
  "collectionInstruction",
  "Arahan pengumpulan",
  false,
  300,
);

export const FORM_CONFIGS = {
  book: [
    text("subjectOrBook", "Nama buku / pelajaran"),
    text("page", "Halaman", true, 30),
    text("questionRange", "Nomor soal", true, 80),
    collectionField,
  ],

  drawing: [
    select("taskMode", "Jenis kegiatan", [
      { value: "drawing", label: "Menggambar" },
      { value: "coloring", label: "Mewarnai" },
    ]),
    text("object", "Objek gambar"),
    text("tools", "Alat dan bahan"),
    text("referenceNote", "Arahan / referensi dari guru", false, 300),
    collectionField,
  ],

  writing: [
    select("writingMode", "Jenis tulisan", [
      { value: "copy", label: "Menyalin" },
      { value: "short-story", label: "Cerita pendek" },
      { value: "summary", label: "Ringkasan" },
    ]),
    text("topic", "Topik / teks yang ditugaskan"),
    text("lengthTarget", "Target panjang tulisan"),
    {
      ...text("writingMedium", "Media menulis", false),
      defaultValue: "Buku tulis",
    },
    collectionField,
  ],
};

export function getFormConfig(type) {
  return isActivityType(type) ? FORM_CONFIGS[type] : null;
}

