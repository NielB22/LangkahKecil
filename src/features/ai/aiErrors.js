const errors = {
  METHOD_NOT_ALLOWED: [405, false, "Metode permintaan tidak didukung."],
  UNSUPPORTED_MEDIA_TYPE: [415, false, "Permintaan harus menggunakan format JSON."],
  INVALID_INPUT: [400, false, "Periksa kembali isian aktivitas AI."],
  PAYLOAD_TOO_LARGE: [413, false, "Konteks terlalu panjang. Ringkas isian atau draft sebelum mencoba lagi."],
  INVALID_MODEL_OUTPUT: [422, true, "Respons AI belum sesuai format. Isian tetap tersedia; coba buat draft lagi."],
  CONTENT_BLOCKED: [422, false, "Permintaan belum dapat diproses. Periksa instruksi dan gunakan tugas yang sesuai untuk anak."],
  RATE_LIMITED: [429, true, "Batas penggunaan AI tercapai. Isian tetap tersedia; coba lagi nanti."],
  QUOTA_EXCEEDED: [429, true, "Kuota AI sedang tidak tersedia. Isian tetap tersedia; coba lagi nanti."],
  PROVIDER_ERROR: [502, true, "Layanan AI belum berhasil memproses permintaan. Draft tetap tersedia; coba lagi."],
  PROVIDER_UNAVAILABLE: [503, true, "Layanan AI sedang tidak tersedia. Draft tetap tersedia; coba lagi nanti."],
  AI_NOT_CONFIGURED: [503, false, "Layanan AI belum dikonfigurasi. Periksa pengaturan layanan untuk membuat draft."],
  PROVIDER_AUTH_ERROR: [503, false, "API key Gemini tidak dapat digunakan. Periksa key dan izin proyek di Google AI Studio."],
  MODEL_UNAVAILABLE: [503, false, "Model Gemini tidak tersedia untuk proyek ini. Periksa GEMINI_MODEL dan akses model di Google AI Studio."],
  IMAGE_AUTH_ERROR: [503, false, "API key fal.ai tidak dapat digunakan. Periksa FAL_KEY dan izin akses model."],
  IMAGE_CREDITS_REQUIRED: [503, false, "Saldo fal.ai belum mencukupi. Isi saldo atau gunakan unggah gambar / ikon."],
  IMAGE_PROCESSING_FAILED: [422, true, "Gambar belum dapat diproses browser. Coba ulang secara manual, unggah gambar, atau gunakan ikon."],
  AI_DISABLED: [403, false, "Layanan AI belum diaktifkan. Aktivitas tersimpan tetap dapat digunakan."],
  PROVIDER_TIMEOUT: [504, true, "AI membutuhkan waktu terlalu lama. Draft tetap tersedia; coba lagi."],
  REQUEST_CANCELLED: [499, false, "Permintaan AI dibatalkan. Draft sebelumnya tetap tersedia."],
};

export function createAiError(code, fieldErrors) {
  const safeCode = Object.prototype.hasOwnProperty.call(errors, code)
    ? code
    : "PROVIDER_ERROR";
  const [status, retryable, message] = errors[safeCode];

  return Object.assign(new Error(message), {
    code: safeCode,
    status,
    retryable,
    ...(fieldErrors ? { fieldErrors } : {}),
  });
}

export function serializeAiError(error) {
  const safe = createAiError(error?.code);

  return {
    error: {
      code: safe.code,
      message: safe.message,
      retryable: safe.retryable,
    },
  };
}
