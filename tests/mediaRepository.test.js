import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory } from "fake-indexeddb";
import { createMediaRepository } from "../src/features/media/mediaRepository.js";

function imageRecord(id = "asset-1") {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
    "base64",
  );
  const blob = new Blob([png], { type: "image/png" });

  return {
    id,
    blob,
    mimeType: blob.type,
    width: 1,
    height: 1,
    bytes: blob.size,
    createdAt: "2026-11-30T08:00:00.000Z",
  };
}

function setup() {
  const factory = new IDBFactory();

  return {
    factory,
    repo: createMediaRepository({
      getIndexedDB: () => factory,
    }),
  };
}

test("gambar tetap terbaca melalui instance repository baru", async () => {
  const { factory, repo } = setup();
  const record = imageRecord();

  assert.equal(await repo.putImage(record), record.id);

  const reopened = createMediaRepository({
    getIndexedDB: () => factory,
  });
  const saved = await reopened.getImage(record.id);

  assert.equal(saved.id, record.id);
  assert.equal(saved.mimeType, record.mimeType);
  assert.equal(saved.bytes, record.bytes);
  assert.equal(saved.width, record.width);
  assert.deepEqual(
    new Uint8Array(await saved.blob.arrayBuffer()),
    new Uint8Array(await record.blob.arrayBuffer()),
  );
});

test("ID duplikat ditolak tanpa menimpa gambar lama", async () => {
  const { repo } = setup();
  const original = imageRecord();
  await repo.putImage(original);

  await assert.rejects(
    repo.putImage({ ...original, width: 2 }),
    { code: "MEDIA_DUPLICATE" },
  );

  assert.equal((await repo.getImage(original.id)).width, 1);
});

test("hapus satu gambar tidak memengaruhi gambar lain", async () => {
  const { repo } = setup();
  await repo.putImage(imageRecord("asset-1"));
  await repo.putImage(imageRecord("asset-2"));

  await repo.deleteImage("asset-1");

  assert.equal(await repo.getImage("asset-1"), null);
  assert.ok(await repo.getImage("asset-2"));
  assert.deepEqual(await repo.listImageIds(), ["asset-2"]);
});

test("metadata tidak valid ditolak sebelum ditulis", async () => {
  const { repo } = setup();
  const record = imageRecord();

  for (const changes of [
    { bytes: 999 },
    { mimeType: "image/svg+xml" },
    { width: 0 },
    { width: 4096 },
    { createdAt: "tanggal-salah" },
    { blobUrl: "blob:bukan-data-permanen" },
  ]) {
    await assert.rejects(
      repo.putImage({ ...record, ...changes }),
      { code: "MEDIA_INVALID" },
    );
  }

  assert.deepEqual(await repo.listImageIds(), []);
});

test("IndexedDB tidak tersedia menghasilkan error", async () => {
  const repo = createMediaRepository({
    getIndexedDB: () => undefined,
  });

  await assert.rejects(
    repo.getImage("asset-1"),
    { code: "MEDIA_UNAVAILABLE" },
  );
});

test("request sukses tetapi transaksi abort tetap dianggap gagal", async () => {
  const factory = new IDBFactory();

  // Simulasikan kegagalan setelah request add berhasil,
  // tetapi sebelum transaksi benar-benar commit.
  const abortingFactory = {
    open(...args) {
      const request = factory.open(...args);

      request.addEventListener("success", () => {
        const db = request.result;
        const originalTransaction = db.transaction.bind(db);

        db.transaction = (...transactionArgs) => {
          const tx = originalTransaction(...transactionArgs);

          if (transactionArgs[1] === "readwrite") {
            const store = tx.objectStore("images");
            const originalAdd = store.add.bind(store);

            store.add = (record) => {
              const addRequest = originalAdd(record);
              addRequest.addEventListener("success", () => tx.abort());
              return addRequest;
            };

            tx.objectStore = () => store;
          }

          return tx;
        };
      });

      return request;
    },
  };

  const failingRepo = createMediaRepository({
    getIndexedDB: () => abortingFactory,
  });

  await assert.rejects(
    failingRepo.putImage(imageRecord()),
    { code: "MEDIA_TRANSACTION_FAILED" },
  );

  const normalRepo = createMediaRepository({
    getIndexedDB: () => factory,
  });

  assert.equal(await normalRepo.getImage("asset-1"), null);
});