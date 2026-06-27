import { describe, expect, it } from "vitest";
import { DefaultExecutor } from "../../open-sse/executors/default.js";
import { openaiResponsesToOpenAIRequest } from "../../open-sse/translator/request/openai-responses.js";
import { buildOpenAICompatibleErrorRetryBody } from "../../open-sse/utils/requestNormalization.js";

describe("OpenAI-compatible request sanitization", () => {
  it("strips Codex-only client_metadata from chat-compatible providers", () => {
    const executor = new DefaultExecutor("openai-compatible-chat-test");
    const body = {
      model: "deepseek-v4-pro",
      messages: [{ role: "user", content: "hello" }],
      client_metadata: { source: "codex" },
    };

    const transformed = executor.transformRequest("deepseek-v4-pro", body);

    expect(transformed).not.toHaveProperty("client_metadata");
    expect(transformed.messages).toEqual(body.messages);
  });

  it("keeps client_metadata for responses-compatible providers", () => {
    const executor = new DefaultExecutor("openai-compatible-responses-test");
    const body = {
      model: "test-model",
      input: "hello",
      client_metadata: { source: "codex" },
    };

    const transformed = executor.transformRequest("test-model", body);

    expect(transformed.client_metadata).toEqual({ source: "codex" });
  });

  it("strips client_metadata when translating Responses requests to Chat Completions", () => {
    const translated = openaiResponsesToOpenAIRequest("deepseek-v4-pro", {
      model: "deepseek-v4-pro",
      input: "hello",
      client_metadata: { source: "codex-cli" },
    }, true);

    expect(translated).not.toHaveProperty("client_metadata");
    expect(translated.messages).toEqual([{ role: "user", content: [{ type: "text", text: "hello" }] }]);
  });

  it("removes tool fields for vLLM backends without auto tool choice", () => {
    const body = {
      model: "cipher",
      messages: [{ role: "user", content: "hello" }],
      tools: [{ type: "function", function: { name: "read", parameters: { type: "object" } } }],
      tool_choice: "auto",
      parallel_tool_calls: true,
    };

    const retry = buildOpenAICompatibleErrorRetryBody({
      provider: "openai-compatible-chat-test",
      body,
      errorText: '"auto" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set',
    });

    expect(retry.reason).toBe("unsupported-auto-tool-choice");
    expect(retry.body).not.toHaveProperty("tools");
    expect(retry.body).not.toHaveProperty("tool_choice");
    expect(retry.body).not.toHaveProperty("parallel_tool_calls");
    expect(body).toHaveProperty("tools");
  });

  it("caps max_tokens for OpenAI-compatible model length errors", () => {
    const retry = buildOpenAICompatibleErrorRetryBody({
      provider: "openai-compatible-chat-test",
      body: { model: "cipher", messages: [{ role: "user", content: "hello" }], max_tokens: 32000 },
      errorText: "max_tokens=32000 cannot be greater than max_model_len=max_total_tokens=16384",
    });

    expect(retry.reason).toBe("max-tokens-over-limit");
    expect(retry.body.max_tokens).toBe(16384);
  });
});
