import { parseImageRequest } from "../../src/features/ai/imageContract.js";

export function buildImagePrompt(input) {
  const request = parseImageRequest(input);
  const brief = request.visualBrief.replace(/^[\s.!?,;:]+|[\s.!?,;:]+$/gu, "");
  if (!brief) throw Object.assign(new Error("Deskripsi visual wajib diisi."), { code: "INVALID_INPUT" });
  return `A child-friendly instructional illustration showing ${brief}.
Flat 2D vector art, clean dark outline style, soft pastel colors, one main action
clearly visible, simple school-task theme, neat centered composition, plain cream
background, square 1:1 format, suitable for inclusive learning visual cards,
no text, no extra objects, no watermark.`;
}
