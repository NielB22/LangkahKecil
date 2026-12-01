import test from "node:test";
import assert from "node:assert/strict";
import { createImagePreparer } from "../src/features/media/prepareImage.js";
import { MEDIA_LIMITS } from "../src/features/media/mediaPolicy.js";

function pngInput() {
  return new Blob([
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    ),
  ], { type: "image/png" });
}

function setup({
  width = 1600,
  height = 800,
  outputSize = () => 100 * 1024,
} = {}) {
  const state = {
    decoded: 0,
    closed: 0,
    canvas: null,
    drawnSize: null,
  };

  const prepare = createImagePreparer({
    decode: async () => {
      state.decoded += 1;

      return {
        width,
        height,
        close() {
          state.closed += 1;
        },
      };
    },

    createCanvas: () => {
      const canvas = {
        width: 0,
        height: 0,

        getContext() {
          return {
            fillStyle: "",
            fillRect() {},
            drawImage(bitmap, x, y, drawWidth, drawHeight) {
              state.drawnSize = [drawWidth, drawHeight];
            },
          };
        },

        toBlob(callback, mimeType, quality) {
          callback(new Blob([
            new Uint8Array(outputSize(mimeType, quality)),
          ], { type: mimeType }));
        },
      };

      state.canvas = canvas;
      return canvas;
    },
  });

  return { prepare, state };
}

test("menjaga rasio dan membatasi sisi panjang ke 768 px", async () => {
  const { prepare, state } = setup();
  const result = await prepare(pngInput());

  assert.equal(result.width, 768);
  assert.equal(result.height, 384);
  assert.deepEqual(state.drawnSize, [768, 384]);
  assert.equal(result.bytes, result.blob.size);
  assert.equal(result.mimeType, "image/webp");
  assert.equal(state.closed, 1);
});

test("tidak memperbesar gambar kecil dan membuat ID baru", async () => {
  const { prepare } = setup({ width: 100, height: 50 });

  const first = await prepare(pngInput());
  const second = await prepare(pngInput());

  assert.equal(first.width, 100);
  assert.equal(first.height, 50);
  assert.notEqual(first.id, second.id);
});

test("menolak file terlalu besar sebelum decode", async () => {
  const { prepare, state } = setup();

  const input = new Blob([
    new Uint8Array(MEDIA_LIMITS.maxInputBytes + 1),
  ], { type: "image/png" });

  await assert.rejects(
    prepare(input),
    { code: "MEDIA_INPUT_TOO_LARGE" },
  );

  assert.equal(state.decoded, 0);
});

test("menolak isi file yang tidak cocok dengan MIME", async () => {
  const { prepare, state } = setup();

  await assert.rejects(
    prepare(new Blob(["<html>bukan gambar</html>"], {
      type: "image/png",
    })),
    { code: "MEDIA_INVALID_FORMAT" },
  );

  assert.equal(state.decoded, 0);
});

test("menolak SVG", async () => {
  const { prepare } = setup();

  await assert.rejects(
    prepare(new Blob(["<svg></svg>"], {
      type: "image/svg+xml",
    })),
    { code: "MEDIA_INVALID_FORMAT" },
  );
});

test("dimensi berlebihan ditolak dan bitmap dibersihkan", async () => {
  const { prepare, state } = setup({ width: 4097, height: 100 });

  await assert.rejects(
    prepare(pngInput()),
    { code: "MEDIA_DIMENSIONS_INVALID" },
  );

  assert.equal(state.closed, 1);
});

test("beralih ke JPEG jika kandidat WebP masih besar", async () => {
  const { prepare } = setup({
    outputSize: (type) =>
      type === "image/webp" ? 600 * 1024 : 200 * 1024,
  });

  const result = await prepare(pngInput());

  assert.equal(result.mimeType, "image/jpeg");
  assert.equal(result.bytes, 200 * 1024);
});

test("target 300 KiB tidak menolak hasil yang masih di bawah 1 MiB", async () => {
  const { prepare } = setup({
    outputSize: () => 400 * 1024,
  });

  const result = await prepare(pngInput());

  assert.equal(result.bytes, 400 * 1024);
});

test("hasil di atas batas keras ditolak", async () => {
  const { prepare, state } = setup({
    outputSize: () => 2 * 1024 * 1024,
  });

  await assert.rejects(
    prepare(pngInput()),
    { code: "MEDIA_OUTPUT_TOO_LARGE" },
  );

  assert.equal(state.closed, 1);
});