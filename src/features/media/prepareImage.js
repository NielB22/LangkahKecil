import { IMAGE_MIME_TYPES } from "../activities/modelsV2.js";
import { assertMediaRecord, MEDIA_LIMITS } from "./mediaPolicy.js";

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

async function checkSignature(input) {
  const bytes = new Uint8Array(
    await input.slice(0, 12).arrayBuffer(),
  );

  const matches = (signature, offset = 0) =>
    signature.every((value, index) => bytes[offset + index] === value);

  let detectedType = null;

  if (matches([137, 80, 78, 71, 13, 10, 26, 10])) {
    detectedType = "image/png";
  } else if (matches([255, 216, 255])) {
    detectedType = "image/jpeg";
  } else if (
    matches([82, 73, 70, 70]) &&
    matches([87, 69, 66, 80], 8)
  ) {
    detectedType = "image/webp";
  }

  if (!detectedType || detectedType !== input.type) {
    throw fail(
      "MEDIA_INVALID_FORMAT",
      "Isi file tidak sesuai format PNG, JPEG, atau WebP yang dinyatakan.",
    );
  }
}

async function decodeInBrowser(input) {
  if (typeof globalThis.createImageBitmap !== "function") {
    throw fail(
      "MEDIA_UNSUPPORTED",
      "Browser ini belum mendukung pemrosesan gambar yang diperlukan.",
    );
  }

  try {
    return await globalThis.createImageBitmap(input);
  } catch {
    throw fail(
      "MEDIA_DECODE_FAILED",
      "Gambar tidak dapat dibaca. Coba file lain.",
    );
  }
}

function encode(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(resolve, mimeType, quality);
    } catch {
      reject(fail(
        "MEDIA_ENCODING_FAILED",
        "Gambar belum berhasil diproses.",
      ));
    }
  });
}

async function compress(canvas) {
  let smallest = null;

  for (const mimeType of ["image/webp", "image/jpeg"]) {
    for (const quality of [0.9, 0.8, 0.7]) {
      const blob = await encode(canvas, mimeType, quality);

      if (
        !blob ||
        blob.size === 0 ||
        !IMAGE_MIME_TYPES.includes(blob.type)
      ) {
        continue;
      }

      if (!smallest || blob.size < smallest.size) {
        smallest = blob;
      }

      if (blob.size <= MEDIA_LIMITS.targetBytes) {
        return blob;
      }
    }
  }

  // Target 300 KiB bersifat lunak; batas keras tetap 1 MiB.
  if (smallest && smallest.size <= MEDIA_LIMITS.maxStoredBytes) {
    return smallest;
  }

  throw fail(
    "MEDIA_OUTPUT_TOO_LARGE",
    "Gambar masih terlalu besar setelah diproses. Gunakan gambar yang lebih sederhana.",
  );
}

export function createImagePreparer({
  decode = decodeInBrowser,
  createCanvas = () => document.createElement("canvas"),
} = {}) {
  return async function prepareImage(input) {
    if (
      !(input instanceof Blob) ||
      !IMAGE_MIME_TYPES.includes(input.type) ||
      input.size === 0
    ) {
      throw fail(
        "MEDIA_INVALID_FORMAT",
        "Pilih gambar PNG, JPEG, atau WebP.",
      );
    }

    if (input.size > MEDIA_LIMITS.maxInputBytes) {
      throw fail(
        "MEDIA_INPUT_TOO_LARGE",
        "Ukuran file maksimal 5 MiB.",
      );
    }

    await checkSignature(input);

    let bitmap;

    try {
      bitmap = await decode(input);

      if (
        !Number.isSafeInteger(bitmap.width) ||
        !Number.isSafeInteger(bitmap.height) ||
        bitmap.width <= 0 ||
        bitmap.height <= 0 ||
        bitmap.width > MEDIA_LIMITS.maxInputSide ||
        bitmap.height > MEDIA_LIMITS.maxInputSide
      ) {
        throw fail(
          "MEDIA_DIMENSIONS_INVALID",
          "Dimensi gambar maksimal 4096 piksel pada setiap sisi.",
        );
      }

      const scale = Math.min(
        1,
        MEDIA_LIMITS.maxStoredSide / bitmap.width,
        MEDIA_LIMITS.maxStoredSide / bitmap.height,
      );

      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = createCanvas();
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext("2d");

      if (!context) {
        throw fail(
          "MEDIA_UNSUPPORTED",
          "Browser tidak dapat memproses gambar.",
        );
      }

      // Latar putih menjaga hasil tetap jelas ketika memakai JPEG.
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);

      const blob = await compress(canvas);

      const record = {
        id: crypto.randomUUID(),
        blob,
        mimeType: blob.type,
        width,
        height,
        bytes: blob.size,
        createdAt: new Date().toISOString(),
      };

      assertMediaRecord(record);
      return record;
    } finally {
      bitmap?.close?.();
    }
  };
}

export const prepareImage = createImagePreparer();