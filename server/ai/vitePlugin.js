import { createAiRuntime } from "./runtime.js";
import { createAiHandlers } from "./http.js";

export function aiDevPlugin(env) {
  return {
    name: "langkahkecil-ai-dev",
    configureServer(server) {
      const handlers = createAiHandlers(createAiRuntime({ env, development: true }));

      server.middlewares.use((req, res, next) => {
        const path = req.url?.split("?")[0];
        if (path === "/api/ai/status") return handlers.status(req, res);
        if (path === "/api/ai/generate-text") return handlers.text(req, res);
        if (path === "/api/ai/generate-image") return handlers.image(req, res);
        next();
      });
    },
  };
}
