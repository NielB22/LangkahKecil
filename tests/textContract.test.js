import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseTextOutput,
  TEXT_OUTPUT_SCHEMA,
} from "../src/features/ai/textContract.js";
import { ICON_OPTIONS } from "../src/features/activities/activityTypes.js";
import { LIMITS } from "../src/features/activities/models.js";
import { AI_LIMITS } from "../src/features/activities/modelsV2.js";

// Static mock fixture, not a live AI inference result.
const mockRaw = readFileSync(
  new URL("./fixtures/mockTextOutput.json", import.meta.url),
  "utf8",
);

function mockTextOutput() {
  return JSON.parse(mockRaw);
}

function rejectsRaw(raw) {
  assert.throws(
    () => parseTextOutput(raw),
    { code: "INVALID_MODEL_OUTPUT" },
  );
}

function rejects(output) {
  rejectsRaw(JSON.stringify(output));
}

test("menerima respons valid dan mempertahankan fakta serta urutan", () => {
  assert.deepEqual(parseTextOutput(mockRaw), mockTextOutput());
});

test("merapikan whitespace tanpa mengubah data asal", () => {
  const output = mockTextOutput();
  output.steps[0].instruction = "  Siapkan pensil.  ";
  output.teacherNotes = ["  Di mana tugas dikumpulkan?  "];

  const result = parseTextOutput(JSON.stringify(output));

  assert.equal(result.steps[0].instruction, "Siapkan pensil.");
  assert.deepEqual(result.teacherNotes, ["Di mana tugas dikumpulkan?"]);
  assert.equal(output.steps[0].instruction, "  Siapkan pensil.  ");
});

test("menolak JSON rusak, pembungkus markdown, dan root bukan object", () => {
  for (const raw of ["{", "```json\n{}\n```", "null", "[]", '"teks"']) {
    rejectsRaw(raw);
  }
});

test("menolak input bukan string tanpa membocorkan isinya ke error", () => {
  for (const raw of [null, undefined, 12, {}, []]) rejectsRaw(raw);

  const privateText = "private-provider-response";
  assert.throws(
    () => parseTextOutput(privateText),
    (error) => error.code === "INVALID_MODEL_OUTPUT" &&
      !error.message.includes(privateText),
  );
});

test("menolak field tambahan termasuk ID, metadata model, dan tool call", () => {
  const root = mockTextOutput();
  root.model = "model-palsu";
  rejects(root);

  for (const key of ["assetId", "id", "visual", "tool_calls"]) {
    const output = mockTextOutput();
    output.steps[0][key] = "tidak-dipercaya";
    rejects(output);
  }
});

test("menolak setiap field wajib yang hilang", () => {
  for (const key of ["steps", "teacherNotes"]) {
    const output = mockTextOutput();
    delete output[key];
    rejects(output);
  }

  for (const key of Object.keys(mockTextOutput().steps[0])) {
    const output = mockTextOutput();
    delete output.steps[0][key];
    rejects(output);
  }
});

test("menerima hanya ikon dari allowlist aplikasi", () => {
  for (const icon of ICON_OPTIONS) {
    const output = mockTextOutput();
    output.steps[0].icon = icon.id;
    assert.equal(
      parseTextOutput(JSON.stringify(output)).steps[0].icon,
      icon.id,
    );
  }

  for (const icon of ["unknown", "", null, {}]) {
    const output = mockTextOutput();
    output.steps[0].icon = icon;
    rejects(output);
  }
});

test("menerima satu sampai enam kartu, menolak nol dan tujuh", () => {
  for (const count of [0, 1, 6, 7]) {
    const output = mockTextOutput();
    output.steps = Array.from({ length: count }, (_, index) => ({
      ...mockTextOutput().steps[0],
      instruction: `Kerjakan langkah ${index + 1}.`,
    }));

    if (count === 0 || count === 7) {
      rejects(output);
    } else {
      assert.equal(
        parseTextOutput(JSON.stringify(output)).steps.length,
        count,
      );
    }
  }
});

test("menolak struktur array dan data kartu yang tidak valid", () => {
  for (const steps of [null, {}, [null], [[]], ["langkah"]]) {
    const output = mockTextOutput();
    output.steps = steps;
    rejects(output);
  }

  const output = mockTextOutput();
  output.teacherNotes = {};
  rejects(output);
});

test("judul dan bantuan boleh kosong, instruksi dan deskripsi wajib berisi", () => {
  const output = mockTextOutput();
  output.steps[0].title = "";
  output.steps[0].helpText = "   ";

  const result = parseTextOutput(JSON.stringify(output));
  assert.equal(result.steps[0].title, "");
  assert.equal(result.steps[0].helpText, "");

  for (const field of ["instruction", "visualBrief", "altText"]) {
    const invalid = mockTextOutput();
    invalid.steps[0][field] = "   ";
    rejects(invalid);
  }
});

test("memvalidasi tipe dan batas panjang setiap field teks", () => {
  const limits = {
    title: LIMITS.stepTitle,
    instruction: LIMITS.instruction,
    helpText: LIMITS.helpText,
    visualBrief: AI_LIMITS.visualBrief,
    altText: AI_LIMITS.altText,
  };

  for (const [field, max] of Object.entries(limits)) {
    const valid = mockTextOutput();
    valid.steps[0][field] = "a".repeat(max);
    assert.equal(
      parseTextOutput(JSON.stringify(valid)).steps[0][field].length,
      max,
    );

    for (const value of ["a".repeat(max + 1), null, 42, {}]) {
      const invalid = mockTextOutput();
      invalid.steps[0][field] = value;
      rejects(invalid);
    }
  }
});

test("menolak markup, code fence, dan URL pada semua field teks", () => {
  for (const field of ["title", "instruction", "helpText", "visualBrief", "altText"]) {
    for (const value of [
      "<b>Ambil pensil.</b>",
      "```teks```",
      "https://example.com/gambar.png",
      "HTTP://example.com",
      "www.example.com",
      "data:image/png;base64,AAA",
      "javascript:alert(1)",
    ]) {
      const output = mockTextOutput();
      output.steps[0][field] = value;
      rejects(output);
    }
  }
});

test("menolak kartu identik setelah whitespace dirapikan", () => {
  const output = mockTextOutput();
  output.steps.push({
    ...output.steps[0],
    instruction: `  ${output.steps[0].instruction}  `,
  });
  rejects(output);
});

test("memvalidasi jumlah, isi, dan panjang catatan guru", () => {
  const valid = mockTextOutput();
  valid.teacherNotes = Array(5).fill("a".repeat(300));
  assert.deepEqual(
    parseTextOutput(JSON.stringify(valid)).teacherNotes,
    valid.teacherNotes,
  );

  for (const notes of [
    [""], ["   "], [null], [{}], ["a".repeat(301)],
    Array(6).fill("Catatan"), ["<b>Catatan</b>"],
    ["https://example.com"],
  ]) {
    const output = mockTextOutput();
    output.teacherNotes = notes;
    rejects(output);
  }
});

test("batas respons dihitung dalam byte UTF-8, bukan hanya karakter", () => {
  const boundary = mockRaw.padEnd(32 * 1024, " ");
  assert.equal(new TextEncoder().encode(boundary).byteLength, 32 * 1024);
  assert.deepEqual(parseTextOutput(boundary), mockTextOutput());
  rejectsRaw(`${boundary} `);

  const output = mockTextOutput();
  output.steps = Array.from({ length: 6 }, (_, index) => ({
    title: "字".repeat(100),
    instruction: `${index}${"字".repeat(299)}`,
    helpText: "字".repeat(300),
    visualBrief: "字".repeat(500),
    altText: "字".repeat(200),
    icon: "pencil",
  }));
  output.teacherNotes = Array(5).fill("字".repeat(300));
  // Trailing JSON whitespace keeps the payload valid while crossing the byte cap.
  const raw = `${JSON.stringify(output)}${" ".repeat(4096)}`;

  assert.ok(raw.length < 32 * 1024);
  assert.ok(new TextEncoder().encode(raw).byteLength > 32 * 1024);
  rejectsRaw(raw);
});

test("schema provider memakai batas dan ikon aplikasi yang sama", () => {
  assert.deepEqual(
    TEXT_OUTPUT_SCHEMA.properties.steps.items.properties.icon.enum,
    ICON_OPTIONS.map((icon) => icon.id),
  );
  assert.equal(TEXT_OUTPUT_SCHEMA.additionalProperties, false);
  assert.equal(TEXT_OUTPUT_SCHEMA.properties.steps.items.additionalProperties, false);
  assert.equal(TEXT_OUTPUT_SCHEMA.properties.steps.maxItems, AI_LIMITS.generatedSteps);
  assert.equal(
    TEXT_OUTPUT_SCHEMA.properties.steps.items.properties.visualBrief.maxLength,
    AI_LIMITS.visualBrief,
  );
  assert.equal(TEXT_OUTPUT_SCHEMA.properties.teacherNotes.maxItems, AI_LIMITS.teacherNotes);
});
