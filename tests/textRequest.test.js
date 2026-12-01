import test from "node:test";
import assert from "node:assert/strict";
import { parseTextRequest } from "../src/features/ai/textRequest.js";

function input() {
  return {
    title: "Latihan Matematika",
    gradeLevel: "sd-1",
    category: "book",
    instruction: "Buka buku halaman 15. Kerjakan soal 1–3.",
    learningGoal: "Mengikuti urutan tugas",
    assistanceLevel: "step-by-step",
    materialsNotes: "Buku dan pensil",
    language: "id-ID",
  };
}

function revision() {
  return {
    instruction: "Tambahkan bantuan sebelum mengerjakan soal.",
    steps: [{
      title: "Buka buku",
      instruction: "Buka buku halaman 15.",
      helpText: "Cari nomor halaman di bagian bawah.",
      visualBrief: "A student opening a school book on a desk.",
      icon: "book-open",
    }],
  };
}

test("input AI dirapikan tanpa mengubah fakta atau data asal", () => {
  const value = input();
  value.title = "  Latihan Matematika  ";
  const original = structuredClone(value);
  const result = parseTextRequest(value);

  assert.equal(result.title, "Latihan Matematika");
  assert.equal(result.instruction, value.instruction);
  assert.deepEqual(value, original);
});

test("menolak root tidak valid, field tambahan, dan field wajib hilang", () => {
  for (const value of [null, [], "teks", { ...input(), apiKey: "forbidden" }]) {
    assert.throws(() => parseTextRequest(value), { code: "INVALID_INPUT" });
  }

  for (const key of Object.keys(input())) {
    const value = input();
    delete value[key];
    assert.throws(() => parseTextRequest(value), { code: "INVALID_INPUT" });
  }
});

test("memvalidasi judul, bahasa, enum, dan batas isian", () => {
  const cases = [
    ["title", "   "], ["title", "a".repeat(101)],
    ["language", "en-US"], ["gradeLevel", "sd-6"],
    ["category", "unknown"], ["assistanceLevel", "unknown"],
    ["instruction", ""], ["instruction", "a".repeat(1501)],
    ["learningGoal", "a".repeat(301)], ["materialsNotes", null],
  ];

  for (const [key, value] of cases) {
    assert.throws(
      () => parseTextRequest({ ...input(), [key]: value }),
      { code: "INVALID_INPUT" },
    );
  }
});

test("revisi membawa input awal, arahan tambahan, dan edit kartu terbaru", () => {
  const value = { ...input(), revision: revision() };
  const original = structuredClone(value);
  value.revision.steps[0].instruction = "Buka buku halaman 15 dengan pembatas biru.";
  const result = parseTextRequest(value);

  assert.equal(result.instruction, original.instruction);
  assert.equal(result.revision.instruction, original.revision.instruction);
  assert.equal(result.revision.steps[0].instruction, value.revision.steps[0].instruction);
  assert.notStrictEqual(result.revision.steps, value.revision.steps);
});

test("konteks revisi boleh berisi hingga 20 kartu tersimpan", () => {
  const value = { ...input(), revision: revision() };
  value.revision.steps = Array.from({ length: 20 }, (_, index) => ({
    ...revision().steps[0],
    instruction: `Kerjakan langkah ${index + 1}.`,
  }));
  assert.equal(parseTextRequest(value).revision.steps.length, 20);

  value.revision.steps.push(revision().steps[0]);
  assert.throws(() => parseTextRequest(value), { code: "INVALID_INPUT" });
});

test("menolak revisi kosong, format salah, dan metadata gambar atau ID lokal", () => {
  const invalidRevisions = [
    null, {}, { ...revision(), instruction: "  " },
    { ...revision(), instruction: "a".repeat(1501) },
    { ...revision(), steps: [] },
    { ...revision(), steps: [null] },
    { ...revision(), steps: new Array(2) },
    { ...revision(), steps: [{ ...revision().steps[0], id: "local-id" }] },
    { ...revision(), steps: [{ ...revision().steps[0], visual: { kind: "icon" } }] },
    { ...revision(), steps: [{ ...revision().steps[0], icon: "unknown" }] },
    { ...revision(), steps: [{ ...revision().steps[0], visualBrief: "a".repeat(501) }] },
  ];

  for (const value of invalidRevisions) {
    assert.throws(
      () => parseTextRequest({ ...input(), revision: value }),
      { code: "INVALID_INPUT" },
    );
  }
});

test("membatasi payload awal dan revisi dalam byte UTF-8", () => {
  const large = input();
  large.instruction = "字".repeat(1500);
  large.learningGoal = "字".repeat(300);
  large.materialsNotes = "字".repeat(300);
  large.title = "字".repeat(100);
  // Whitespace is measured before normalization and cannot bypass the byte cap.
  large.gradeLevel = " ".repeat(8192);
  assert.throws(() => parseTextRequest(large), { code: "PAYLOAD_TOO_LARGE" });

  const largeRevision = { ...input(), revision: revision() };
  largeRevision.revision.steps = Array.from({ length: 20 }, () => ({
    title: "字".repeat(100),
    instruction: "字".repeat(300),
    helpText: "字".repeat(300),
    visualBrief: "字".repeat(500),
    icon: "pencil",
  }));
  assert.throws(
    () => parseTextRequest(largeRevision),
    { code: "PAYLOAD_TOO_LARGE" },
  );
});
