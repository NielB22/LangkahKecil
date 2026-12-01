# Deploy LangkahKecil ke Vercel

## Dashboard

1. Commit dan push perubahan ke GitHub. Jangan sertakan `.env.local`.
2. Vercel → Add New → Project → import `NielB22/LangkahKecil`.
3. Framework: **Vite**, Root Directory: **./**, Build Command: **npm run build**,
   Output Directory: **dist**. Gunakan Node.js **22.x** di Project Settings.
4. Tambahkan environment variables berikut untuk Production (dan Preview jika diperlukan).
5. Klik Deploy. Jika variabel diubah sesudah deployment, lakukan Redeploy.

| Nama | Nilai |
| --- | --- |
| AI_TEXT_ENABLED | true |
| AI_PROVIDER_MODE | live |
| AI_ALLOW_LIVE_PRODUCTION | true |
| AI_ALLOW_MOCK_DEMO | false |
| GEMINI_API_KEY | Key milik sendiri, masukkan langsung di Vercel |
| GEMINI_MODEL | Nama model yang sudah berhasil dipakai di lokal |
| AI_IMAGE_ENABLED | true |
| AI_IMAGE_PROVIDER_MODE | live |
| FAL_KEY | Key milik sendiri, masukkan langsung di Vercel |

Jangan gunakan awalan `VITE_` untuk variabel rahasia. Key hanya dibaca fungsi server.
Frontend dan endpoint `/api/ai/*` berada di satu deployment; tidak perlu hosting backend terpisah.
`vercel.json` menyediakan fallback React Router tanpa mengubah rute API atau aset.
Fungsi generate mendapat batas 60 detik; timeout internal teks 25 detik, gambar 55 detik.

## Verifikasi

- Buka `/api/ai/status`: teks dan gambar menunjukkan `enabled: true`, `mode: live`.
  Ini memeriksa konfigurasi, belum memanggil provider atau memvalidasi kuota/key.
- Buka dan refresh `/activities/new`: halaman tetap terbuka, tanpa 404.
- Buat satu draft untuk memeriksa Gemini. Buat satu gambar jika ingin menguji FLUX;
  pengujian gambar live memakai saldo fal.ai.
- Log request ada di Project → Logs, dengan penanda `[AI TEXT]` dan `[AI IMAGE]`.
- Data lokal pada localhost tidak otomatis pindah ke domain Vercel. Aktivitas tersimpan
  per origin browser; gunakan ekspor/impor aktivitas untuk memindahkannya.

## Akses dan biaya

API belum memiliki login atau pembatas kuota per pengguna. Saat live diaktifkan pada
deployment publik, pengunjung dapat menggunakan kuota Gemini dan saldo fal.ai milik proyek.
Untuk uji internal, gunakan Deployment Protection yang tersedia pada akun Vercel.
Matikan `AI_IMAGE_ENABLED` lalu redeploy untuk menonaktifkan pembuatan gambar.
Pemakaian Vercel mengikuti batas paket akun; konfigurasi ini tidak menjamin biaya nol
untuk trafik atau pemakaian di luar batas paket.

Dokumentasi resmi: [Vite](https://vercel.com/docs/frameworks/frontend/vite),
[environment variables](https://vercel.com/docs/environment-variables),
[durasi Functions](https://vercel.com/docs/functions/configuring-functions/duration).
