import { STORAGE_KEY as STORAGE_KEY_V1 } from "./models.js";
import { STORAGE_KEY_V2 } from "./modelsV2.js";
import { migrateV1ToV2 } from "./migrations.js";
import { validateStoredDataV2 } from "./validatorsV2.js";

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function parseJSON(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    throw fail(
      "CORRUPT_DATA",
      "Data tersimpan tidak dapat dibaca. Data lama tidak diubah.",
    );
  }
}

function assertV2(data) {
  if (!validateStoredDataV2(data).valid) {
    throw fail(
      "CORRUPT_DATA",
      "Format data v2 tidak valid atau tidak didukung.",
    );
  }
}

export function createActivityStoreV2({
  getStorage = () => globalThis.localStorage,
} = {}) {
  function readRaw(key) {
    try {
      return getStorage().getItem(key);
    } catch {
      throw fail(
        "STORAGE_UNAVAILABLE",
        "Penyimpanan browser tidak dapat diakses.",
      );
    }
  }

  function commit(data, expectedRaw) {
    assertV2(data);

    const serialized = JSON.stringify(data);

    // Tolak jika perubahan eksternal sudah terdeteksi.
    if (readRaw(STORAGE_KEY_V2) !== expectedRaw) {
      throw fail(
        "STORAGE_CHANGED",
        "Data berubah di tab lain. Muat ulang sebelum menyimpan.",
      );
    }

    try {
      getStorage().setItem(STORAGE_KEY_V2, serialized);
    } catch (error) {
      if (error?.name === "QuotaExceededError") {
        throw fail(
          "STORAGE_FULL",
          "Penyimpanan penuh. Data v1 tetap tersedia.",
        );
      }

      throw fail(
        "WRITE_FAILED",
        "Data v2 belum berhasil ditulis. Data v1 tidak diubah.",
      );
    }

    return serialized;
  }

  function load() {
    const rawV2 = readRaw(STORAGE_KEY_V2);

    // V2 adalah sumber utama jika key-nya sudah ada.
    // V2 rusak tidak menyebabkan fallback diam-diam ke v1.
    if (rawV2 !== null) {
      const data = parseJSON(rawV2);
      assertV2(data);
      return { data, raw: rawV2 };
    }

    const rawV1 = readRaw(STORAGE_KEY_V1);

    const data = rawV1 === null
      ? { schemaVersion: 2, activities: [] }
      : migrateV1ToV2(parseJSON(rawV1));

    // Hanya tulis jika v2 masih belum ada.
    const writtenRaw = commit(data, null);
    const verifiedRaw = readRaw(STORAGE_KEY_V2);

    if (verifiedRaw !== writtenRaw) {
      throw fail(
        "MIGRATION_VERIFY_FAILED",
        "Hasil migrasi berubah atau belum dapat diverifikasi. Data v1 tetap tersedia.",
      );
    }

    const verifiedData = parseJSON(verifiedRaw);
    assertV2(verifiedData);

    return { data: verifiedData, raw: verifiedRaw };
  }

  return { load, commit };
}