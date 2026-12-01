import { createAiError } from "../../src/features/ai/aiErrors.js";
import { createFalImageProvider } from "./providers/falImageProvider.js";
import { createMockImageProvider } from "./providers/mockImageProvider.js";
import { createImageService } from "./imageService.js";

export function createImageRuntime({ env = process.env, development = false } = {}) {
  let provider = null;
  let code = "AI_DISABLED";
  if (env.AI_IMAGE_ENABLED === "true") {
    try {
      if (env.AI_IMAGE_PROVIDER_MODE === "mock" && (development || env.AI_ALLOW_MOCK_DEMO === "true")) {
        provider = createMockImageProvider({ enabled: true });
      } else if ((development || env.AI_ALLOW_LIVE_PRODUCTION === "true") && (env.AI_IMAGE_PROVIDER_MODE ?? "live") === "live") {
        provider = createFalImageProvider({ apiKey: env.FAL_KEY });
      }
    } catch { code = "AI_NOT_CONFIGURED"; }
  }
  const service = provider ? createImageService({ provider }) : null;
  return {
    localOnly: provider?.mode === "live" && development,
    status: {
      enabled: Boolean(service), mode: provider?.mode ?? "disabled",
      message: service
        ? provider.mode === "mock"
          ? "Gambar simulasi: fixture satu piksel, bukan ilustrasi AI."
          : "FLUX dikonfigurasi. Gambar dibuat hanya saat Anda memintanya; setiap generate menggunakan saldo fal.ai."
        : "Gambar AI belum tersedia. Periksa AI_IMAGE_ENABLED dan FAL_KEY, atau gunakan unggah gambar / ikon.",
    },
    async generateImage(input, options) {
      if (!service) throw createAiError(code);
      return service.generateImage(input, options);
    },
  };
}
