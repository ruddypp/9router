import { describe, expect, it } from "vitest";
import { buildOpenCodeModelConfig, supportsVisionInput } from "@/shared/utils/opencodeModelConfig.js";

describe("OpenCode model config", () => {
  it("does not advertise image input for DeepSeek text models", () => {
    expect(buildOpenCodeModelConfig("vc/deepseek-v4-pro").modalities.input).toEqual(["text"]);
  });

  it("advertises image input for known vision model names", () => {
    expect(supportsVisionInput("qwen/qwen3-vl-plus")).toBe(true);
    expect(buildOpenCodeModelConfig("gemini/gemini-3-flash").modalities.input).toEqual(["text", "image"]);
  });
});
