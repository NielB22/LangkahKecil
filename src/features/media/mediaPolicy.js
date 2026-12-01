import { IMAGE_MIME_TYPES } from "../activities/modelsV2.js";

export const MEDIA_LIMITS = Object.freeze({
  maxInputBytes: 5 * 1024 * 1024,
  maxInputSide: 4096,
  maxStoredBytes: 1024 * 1024,
  maxStoredSide: 768,
  targetBytes: 300 * 1024,
});

export function assertMediaRecord(record) {
  const allowedFields = [
    "id",
    "blob",
    "mimeType",
    "width",
    "height",
    "bytes",
    "createdAt",
  ];

  const date = typeof record?.createdAt === "string"
    ? new Date(record.createdAt)
    : null;

  const valid =
    record !== null &&
    typeof record === "object" &&
    !Array.isArray(record) &&
    Object.keys(record).every((key) => allowedFields.includes(key)) &&
    typeof record.id === "string" &&
    Boolean(record.id.trim()) &&
    record.blob instanceof Blob &&
    IMAGE_MIME_TYPES.includes(record.mimeType) &&
    record.blob.type === record.mimeType &&
    record.bytes === record.blob.size &&
    record.bytes > 0 &&
    record.bytes <= MEDIA_LIMITS.maxStoredBytes &&
    Number.isSafeInteger(record.width) &&
    record.width > 0 &&
    record.width <= MEDIA_LIMITS.maxStoredSide &&
    Number.isSafeInteger(record.height) &&
    record.height > 0 &&
    record.height <= MEDIA_LIMITS.maxStoredSide &&
    date !== null &&
    !Number.isNaN(date.getTime()) &&
    date.toISOString() === record.createdAt;

  if (!valid) {
    throw Object.assign(
      new Error("Data gambar tidak valid atau melebihi batas penyimpanan."),
      { code: "MEDIA_INVALID" },
    );
  }
}