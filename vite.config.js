import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { aiDevPlugin } from "./server/ai/vitePlugin.js";

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    aiDevPlugin({ ...loadEnv(mode, process.cwd(), ""), ...process.env }),
  ],
}));
