import { assertMediaRecord } from "./mediaPolicy.js";

const STORE_NAME = "images";

function fail(code, message) {
  return Object.assign(new Error(message), { code });
}

function mapError(error, fallbackCode = "MEDIA_TRANSACTION_FAILED") {
  if (typeof error?.code === "string" &&
      error.code.startsWith("MEDIA_")) {
    return error;
  }

  if (error?.name === "QuotaExceededError") {
    return fail("MEDIA_FULL", "Penyimpanan gambar browser penuh.");
  }

  if (error?.name === "ConstraintError") {
    return fail(
      "MEDIA_DUPLICATE",
      "ID gambar sudah digunakan. Buat ID baru untuk gambar pengganti.",
    );
  }

  if (error?.name === "SecurityError") {
    return fail(
      "MEDIA_UNAVAILABLE",
      "Akses penyimpanan gambar diblokir browser.",
    );
  }

  return fail(
    fallbackCode,
    "Operasi penyimpanan gambar belum berhasil. Silakan coba lagi.",
  );
}

export function createMediaRepository({
  getIndexedDB = () => globalThis.indexedDB,
  databaseName = "langkahkecil-media",
  databaseVersion = 1,
} = {}) {
  function openDatabase() {
    return new Promise((resolve, reject) => {
      let request;
      let abandoned = false;

      try {
        const factory = getIndexedDB();

        if (!factory) {
          throw fail(
            "MEDIA_UNAVAILABLE",
            "IndexedDB tidak tersedia pada browser ini.",
          );
        }

        request = factory.open(databaseName, databaseVersion);
      } catch (error) {
        reject(mapError(error, "MEDIA_OPEN_FAILED"));
        return;
      }

      request.onblocked = () => {
        abandoned = true;
        reject(fail(
          "MEDIA_BLOCKED",
          "Penyimpanan gambar sedang diblokir tab lain. Tutup tab aplikasi lama dan coba lagi.",
        ));
      };

      request.onupgradeneeded = () => {
        // Request yang sudah ditinggalkan tidak boleh lanjut mengubah DB.
        if (abandoned) {
          request.transaction.abort();
          return;
        }

        const db = request.result;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };

      request.onerror = () => {
        if (!abandoned) {
          reject(mapError(request.error, "MEDIA_OPEN_FAILED"));
        }
      };

      request.onsuccess = () => {
        const db = request.result;

        if (abandoned) {
          db.close();
          return;
        }

        db.onversionchange = () => db.close();
        resolve(db);
      };
    });
  }

  async function run(mode, operation) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
      let transaction;
      let result;
      let failure;

      try {
        transaction = db.transaction(STORE_NAME, mode);

        transaction.oncomplete = () => {
          db.close();

          if (failure) {
            reject(mapError(failure));
          } else {
            resolve(result);
          }
        };

        transaction.onabort = () => {
          db.close();
          reject(mapError(failure ?? transaction.error));
        };

        transaction.onerror = (event) => {
          failure = event.target.error ?? transaction.error;
        };

        const request = operation(
          transaction.objectStore(STORE_NAME),
        );

        request.onsuccess = () => {
          result = request.result;
        };

        request.onerror = () => {
          failure = request.error;
        };
      } catch (error) {
        if (transaction) {
          try {
            transaction.abort();
          } catch {
            // Transaksi mungkin sudah selesai atau dibatalkan.
          }
        }

        db.close();
        reject(mapError(error));
      }
    });
  }

  async function putImage(input) {
    const record = { ...input };
    assertMediaRecord(record);

    // Gunakan add agar gambar lama tidak tertimpa dengan ID yang sama.
    return run("readwrite", (store) => store.add(record));
  }

  async function getImage(id) {
    const record = await run("readonly", (store) => store.get(id));

    if (record === undefined) return null;

    try {
      assertMediaRecord(record);
    } catch {
      throw fail(
        "MEDIA_CORRUPT",
        "Gambar tersimpan tidak dapat digunakan. Unggah ulang atau gunakan ikon.",
      );
    }

    return record;
  }

  async function deleteImage(id) {
    await run("readwrite", (store) => store.delete(id));
  }

  async function listImageIds() {
    const ids = await run("readonly", (store) => store.getAllKeys());

    if (!ids.every((id) => typeof id === "string" && id.trim())) {
      throw fail("MEDIA_CORRUPT", "Daftar ID gambar tidak valid.");
    }

    return ids;
  }

  return {
    putImage,
    getImage,
    deleteImage,
    listImageIds,
  };
}

export const mediaRepository = createMediaRepository();