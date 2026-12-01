import { activityRepository } from "./activityRepository.js";
import { validateActivityV2 } from "./validatorsV2.js";
import { mediaRepository } from "../media/mediaRepository.js";
import { assertMediaRecord } from "../media/mediaPolicy.js";

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function assetIds(activity) {
  return new Set(
    activity.steps
      .filter((step) => step.visual.kind !== "icon")
      .map((step) => step.visual.assetId),
  );
}

function matchesVisual(record, visual) {
  return record.mimeType === visual.mimeType &&
    record.width === visual.width &&
    record.height === visual.height;
}

export function createActivityPersistence({
  activities = activityRepository,
  media = mediaRepository,
} = {}) {
  let busy = false;

  function enter() {
    if (busy) {
      throw fail(
        "SAVE_BUSY",
        "Penyimpanan sedang berlangsung. Tunggu hingga selesai.",
      );
    }
    busy = true;
  }

  async function rollbackNewImages(ids) {
    const warnings = [];
    if (!ids.length) return warnings;

    let referenced;

    try {
      referenced = new Set(
        activities.listActivities().flatMap((activity) =>
          [...assetIds(activity)],
        ),
      );
    } catch {
      return [
        "Gambar sementara belum dibersihkan karena referensinya tidak dapat diperiksa.",
      ];
    }

    for (const id of ids) {
      if (referenced.has(id)) continue;

      try {
        await media.deleteImage(id);
      } catch {
        warnings.push(
          "Sebagian gambar sementara belum berhasil dibersihkan.",
        );
      }
    }

    return warnings;
  }

  async function saveActivity({
    draft,
    savedId = null,
    expectedUpdatedAt,
    pendingImages = [],
  }) {
    enter();
    const writtenIds = [];

    try {
      const validation = validateActivityV2(draft);

      if (!validation.valid) {
        throw fail(
          "VALIDATION_ERROR",
          "Periksa kembali data aktivitas dan kartu.",
        );
      }

      if (!Array.isArray(pendingImages)) {
        throw fail("MEDIA_INVALID", "Daftar gambar draft tidak valid.");
      }

      // Snapshot agar proses async tidak mengubah draft pemanggil.
      const candidate = structuredClone(draft);
      const pending = new Map();

      for (const input of pendingImages) {
        const record = { ...input };
        assertMediaRecord(record);

        if (pending.has(record.id)) {
          throw fail(
            "MEDIA_INVALID",
            "ID gambar draft tidak boleh duplikat.",
          );
        }

        pending.set(record.id, record);
      }

      // Beri kesempatan UI memperbarui status sedang menyimpan.
      await Promise.resolve();

      const stored = activities.listActivities();
      const previous = savedId === null
        ? null
        : stored.find((activity) => activity.id === savedId);

      if (savedId !== null && !previous) {
        throw fail("NOT_FOUND", "Aktivitas tidak ditemukan.");
      }

      if (
        previous &&
        previous.updatedAt !== expectedUpdatedAt
      ) {
        throw fail(
          "CONFLICT",
          "Aktivitas berubah. Buka kembali versi terbaru sebelum menyimpan.",
        );
      }

      const previousIds = previous ? assetIds(previous) : new Set();
      const foreignIds = new Set(
        stored
          .filter((activity) => activity.id !== savedId)
          .flatMap((activity) => [...assetIds(activity)]),
      );

      const usedIds = new Set();
      const imagesToWrite = [];
      const warnings = [];

      for (const step of candidate.steps) {
        const visual = step.visual;
        if (visual.kind === "icon") continue;

        const draftAssetId = visual.assetId;

        if (usedIds.has(draftAssetId)) {
          throw fail(
            "MEDIA_INVALID",
            "Setiap kartu harus memiliki referensi gambar sendiri.",
          );
        }
        usedIds.add(draftAssetId);

        const pendingRecord = pending.get(draftAssetId);

        if (pendingRecord) {
          if (!matchesVisual(pendingRecord, visual)) {
            throw fail(
              "MEDIA_INVALID",
              "Metadata kartu tidak cocok dengan gambar draft.",
            );
          }

          // ID baru untuk setiap percobaan save.
          // Jika rollback sebelumnya gagal, retry tidak menimpa orphan.
          const assetId = crypto.randomUUID();

          imagesToWrite.push({
            ...pendingRecord,
            id: assetId,
          });

          step.visual = { ...visual, assetId };
          continue;
        }

        if (
          !previousIds.has(draftAssetId) ||
          foreignIds.has(draftAssetId)
        ) {
          throw fail(
            "MEDIA_MISSING",
            "Gambar baru belum tersedia dalam draft. Unggah ulang gambar.",
          );
        }

        let existing;

        try {
          existing = await media.getImage(draftAssetId);
        } catch (error) {
          if (error.code !== "MEDIA_CORRUPT") throw error;

          warnings.push(
            "Salah satu gambar lama rusak. Gunakan ikon atau unggah ulang.",
          );
          continue;
        }

        if (!existing) {
          warnings.push(
            "Salah satu gambar lama tidak ditemukan. Gunakan ikon atau unggah ulang.",
          );
        } else if (!matchesVisual(existing, visual)) {
          throw fail(
            "MEDIA_INVALID",
            "Metadata gambar tersimpan tidak cocok dengan kartu.",
          );
        }
      }

      for (const record of imagesToWrite) {
        await media.putImage(record);
        writtenIds.push(record.id);
      }

      const saved = savedId === null
        ? activities.createActivity(candidate)
        : activities.updateActivity(savedId, candidate, {
            expectedUpdatedAt,
          });

      return { activity: saved, warnings };
    } catch (cause) {
      const error = cause instanceof Error
        ? cause
        : fail("SAVE_FAILED", "Aktivitas belum berhasil disimpan.");

      error.cleanupWarnings = await rollbackNewImages(writtenIds);
      throw error;
    } finally {
      busy = false;
    }
  }

  async function deleteActivity({ id, expectedUpdatedAt }) {
    enter();

    try {
      const deleted = activities.deleteActivity(id, {
        expectedUpdatedAt,
      });

      return { deleted };
    } finally {
      busy = false;
    }
  }

  return {
    saveActivity,
    deleteActivity,
  };
}

export const activityPersistence = createActivityPersistence();