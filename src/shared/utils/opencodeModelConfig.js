const VISION_MODEL_PATTERNS = [
  /(^|[-_/.:])vision($|[-_/.:])/i,
  /(^|[-_/.:])vl($|[-_/.:])/i,
  /(^|[-_/.:])multimodal($|[-_/.:])/i,
  /(^|[-_/.:])omni($|[-_/.:])/i,
  /(^|[-_/.:])gpt-4o($|[-_/.:])/i,
  /(^|[-_/.:])gpt-4\.1($|[-_/.:])/i,
  /(^|[-_/.:])o4($|[-_/.:])/i,
  /(^|[-_/.:])claude($|[-_/.:])/i,
  /(^|[-_/.:])gemini($|[-_/.:])/i,
  /(^|[-_/.:])llava($|[-_/.:])/i,
  /(^|[-_/.:])pixtral($|[-_/.:])/i,
  /(^|[-_/.:])molmo($|[-_/.:])/i,
];

export function supportsVisionInput(modelName) {
  if (typeof modelName !== "string") return false;
  return VISION_MODEL_PATTERNS.some((pattern) => pattern.test(modelName));
}

export function buildOpenCodeModelConfig(modelName) {
  return {
    name: modelName,
    modalities: {
      input: supportsVisionInput(modelName) ? ["text", "image"] : ["text"],
      output: ["text"],
    },
  };
}
