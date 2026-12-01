import { createAiError } from "../../src/features/ai/aiErrors.js";
import { createMockTextProvider } from "./providers/mockTextProvider.js";
import { createTextService } from "./textService.js";
import { createGeminiTextProvider } from "./providers/geminiTextProvider.js";
import { createImageRuntime } from "./imageRuntime.js";

export function createAiRuntime({ env = process.env, development = false } = {}) {
  const images = createImageRuntime({ env, development });
  const enabled = env.AI_TEXT_ENABLED === "true" ||
    (development && env.AI_TEXT_ENABLED === undefined);
  const mode = env.AI_PROVIDER_MODE ?? (development ? "mock" : "live");

  let errorCode = "AI_DISABLED";
  let service = null;
  let activeMode = "disabled";

  if (enabled && mode === "mock") {
    if (development || env.AI_ALLOW_MOCK_DEMO === "true") {
      service = createTextService({
        provider: createMockTextProvider({ enabled: true }),
      });
      activeMode = "mock";
    }
  } else if (enabled && mode === "live" && (development || env.AI_ALLOW_LIVE_PRODUCTION === "true")) {
    try {
      service = createTextService({ provider: createGeminiTextProvider({
        apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL,
      }) });
      activeMode = "live";
    } catch {
      errorCode = "AI_NOT_CONFIGURED";
    }
  } else if (enabled && mode !== "live") {
    errorCode = "AI_NOT_CONFIGURED";
  }

  return {
    localOnly: activeMode === "live" && development,
    textModel: activeMode === "live" ? env.GEMINI_MODEL : activeMode === "mock" ? "mock-text-v1" : null,
    imageLocalOnly: images.localOnly,
    status: {
      text: {
        enabled: Boolean(service),
        mode: activeMode,
        message: service
          ? activeMode === "mock"
            ? "Mode simulasi: contoh tetap, bukan hasil AI dari instruksi Anda."
            : "Gemini dikonfigurasi. Koneksi dan kuota diperiksa saat Anda meminta draft."
          : createAiError(errorCode).message,
      },
      image: images.status,
    },
    async generateText(input, options) {
      if (!service) throw createAiError(errorCode);
      return service.generateText(input, options);
    },
    generateImage: images.generateImage,
  };
}
