# LangkahKecil

*Create Once, Teach Anywhere*

LangkahKecil adalah website untuk membantu guru dan pendamping TK hingga SD kelas awal untuk menyusun tugas menjadi kartu instruksi visual berbahasa Indonesia. Guru memberikan konteks kegiatan, meninjau draft dari AI, lalu menyesuaikan materi untuk kebutuhan kelas. Proyek ini dibuat untuk HORIZON 2026 dengan fokus **SDG 4 — Quality Education**, khususnya subtema minimnya akses pendidikan inklusif bagi anak berkebutuhan khusus.

**[Live Demo](https://langkah-kecil-horizon26.vercel.app/)**

## Background & Problem

Instruksi kegiatan kelas dapat terasa sulit diikuti ketika memuat banyak tindakan sekaligus. Sebagian anak membutuhkan arahan yang lebih konkret, urutan yang jelas, bantuan tambahan, atau ilustrasi visual untuk memahami kegiatan. Kebutuhan tersebut berbeda pada setiap anak; satu bentuk materi tidak selalu sesuai untuk seluruh kelas.

Guru membutuhkan sarana untuk mengubah arahan menjadi langkah yang dapat diperiksa dan disesuaikan. LangkahKecil menyediakan ruang persiapan tersebut: AI membantu menyusun draft, sedangkan guru menentukan kelayakan isi, urutan, dan gambarnya. Kartu dapat ditampilkan bersama di kelas (melalui proyektor) atau dicetak sehingga penggunaannya tidak mengharuskan setiap murid memiliki perangkat.

## Project Objectives

- Membantu guru menyusun instruksi visual yang bertahap dari konteks tugas sehari-hari.
- Memberikan kendali kepada guru untuk menyunting hasil AI sesuai kebutuhan dan kemampuan murid.
- Mendukung penggunaan ulang materi melalui presentasi digital dan kartu cetak, sejalan dengan tujuan pendidikan yang inklusif dalam SDG 4.

LangkahKecil merupakan alat bantu persiapan mengajar. Hasil AI tetap memerlukan pemeriksaan guru, aplikasi tidak menilai kondisi atau kebutuhan individual anak secara otomatis.

## Key Features

- **Pembuatan kartu visual aktivitas dengan AI.** Formulir mencakup judul, jenjang, jenis aktivitas, instruksi guru, tujuan belajar, tingkat bantuan, dan perlengkapan. Pilihan aktivitas meliputi tugas buku, menggambar/mewarnai, menulis, serta lainnya. Gemini menyusun draft kartu dan arahan ilustrasinya.
- **Editor dan revisi draft.** Guru dapat mengubah judul langkah, instruksi, bantuan, serta menambah, menghapus, dan mengurutkan kartu. Revisi melalui AI mengirimkan kembali konteks awal, isi draft saat ini, dan arahan tambahan guru. Pembuatan aktivitas baru menggunakan AI; penyuntingan hasilnya tetap dapat dilakukan langsung.
- **Ilustrasi per kartu.** FLUX.1 [schnell] melalui fal.ai membuat gambar atas permintaan. Prompt gambar dan tombol pembuatan ulang berada dalam panel kartu yang sama. Tersedia unggah gambar sendiri serta pembuatan gambar untuk kartu yang belum bergambar, maksimal enam per proses. Panggilan gambar live menggunakan saldo fal.ai.
- **Koleksi aktivitas lokal.** Aktivitas dapat disimpan, dicari berdasarkan judul, dibuka kembali, diedit, dan dihapus. Metadata tersimpan dalam `localStorage`, sedangkan berkas gambar tersimpan di IndexedDB. Data tidak otomatis tersinkron antarperangkat atau domain dan dapat hilang jika data situs dihapus.
- **Presentasi minim distraksi.** Guru dapat memilih satu kartu per langkah dengan navigasi manual atau seluruh kartu dalam grid. Bantuan langsung terlihat, tanpa header dan footer situs, dengan kontrol guru terkumpul di pojok bawah.
- **Cetak dan simpan PDF.** Halaman cetak menyediakan pilihan menyertakan bantuan tambahan dan membuka dialog cetak browser. Materi dapat dicetak pada kertas A4 atau disimpan sebagai PDF.

## How to Use

1. Buka **Live Demo**, lalu pilih **Buat aktivitas**.
2. Isi konteks tugas dan pilih **Buat langkah dengan AI**. Hindari memasukkan informasi pribadi murid.
3. Buka **Edit isi kartu** untuk memperbaiki teks, bantuan, atau urutannya. Untuk revisi draft dengan AI, isi arahan tambahan lalu pilih **Revisi draft dengan AI**.
4. Untuk generate ilustrasi, ubah **Prompt gambar (bahasa Inggris)** lalu klik **Buat gambar AI** atau **Buat ulang gambar AI** tepat di bawahnya. Alternatifnya, unggah gambar dari perangkat.
5. Periksa seluruh kartu dan gambar, centang persetujuan pada **Pemeriksaan akhir**, lalu pilih **Simpan Aktivitas**. Perubahan berikutnya memerlukan pemeriksaan ulang.
6. Buka materi melalui **Aktivitas Saya**, kemudian pilih **Presentasikan** atau **Cetak Kartu**. Pada halaman cetak, pilih **Cetak / Simpan PDF** dan gunakan pengaturan A4 Portrait.

## Tech Stack

| Teknologi | Fungsi |
| --- | --- |
| JavaScript, React, React Router | Antarmuka, komponen kartu, dan navigasi halaman |
| Vite, Tailwind CSS, Lucide React | Development server, build, styling, dan ikon |
| Node.js, Vercel Functions | Endpoint server untuk status dan permintaan AI |
| Gemini API | Penyusunan teks, revisi draft, dan arahan ilustrasi; model melalui `GEMINI_MODEL` |
| FLUX.1 [schnell] melalui fal.ai | Pembuatan ilustrasi kartu |
| localStorage, IndexedDB | Penyimpanan metadata aktivitas dan berkas gambar di browser |
| Browser Print | Cetak kartu dan simpan PDF |
| Node.js Test Runner, fake-indexeddb | Pengujian logika, API, dan penyimpanan |

## Installation & Local Setup

Gunakan **Node.js 22.12 atau lebih baru** dan npm. Clone repository, instal dependensi, lalu jalankan server pengembangan:

```bash
git clone https://github.com/NielB22/LangkahKecil.git
cd LangkahKecil
npm install
npm run dev
```

Buka alamat yang ditampilkan terminal. Tanpa environment lokal tambahan, development menggunakan simulasi teks berlabel **SIMULASI**, bukan hasil model asli. Endpoint AI lokal disediakan oleh plugin Vite, sehingga tidak perlu menjalankan backend terpisah.

Untuk konfigurasi sendiri, salin [.env.example](.env.example) menjadi `.env.local`. Aktifkan Gemini dengan `AI_TEXT_ENABLED=true`, `AI_PROVIDER_MODE=live`, lalu isi `GEMINI_API_KEY` dan `GEMINI_MODEL` yang tersedia pada akun. Untuk gambar, atur `AI_IMAGE_ENABLED=true`, `AI_IMAGE_PROVIDER_MODE=live`, serta isi `FAL_KEY`. Restart development server setelah mengubah konfigurasi. Gunakan mode provider gambar `mock` untuk pengujian simulasi tanpa panggilan berbayar.

Jangan commit `.env.local` atau memberi awalan `VITE_` pada API key. Rahasia hanya dibaca di server. Koneksi, kuota, dan biaya provider mengikuti akun yang digunakan; status konfigurasi aktif belum membuktikan permintaan ke provider berhasil.

Jalankan pemeriksaan dan build produksi dengan:

```bash
npm test
npm run build
npm run preview
```

Hasil build berada di `dist/`. Preview hanya melayani frontend hasil build dan tidak menjalankan endpoint AI. Deployment Vercel menggunakan fungsi dalam `api/ai/`, dengan aktivasi live produksi yang eksplisit melalui `AI_ALLOW_LIVE_PRODUCTION=true`. Lihat [panduan deployment](DEPLOYMENT.md) untuk pengaturan lengkap, batasan akses, dan pemeriksaan layanan.
