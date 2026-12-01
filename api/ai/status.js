import { createAiHandlers } from "../../server/ai/http.js";
import { createAiRuntime } from "../../server/ai/runtime.js";

export default function handler(req, res) {
  return createAiHandlers(createAiRuntime()).status(req, res);
}
