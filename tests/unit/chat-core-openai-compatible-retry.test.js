import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  appendRequestLog: vi.fn(() => Promise.resolve()),
  saveRequestDetail: vi.fn(() => Promise.resolve()),
  trackPendingRequest: vi.fn(),
}));

vi.mock("../../open-sse/executors/index.js", () => ({
  getExecutor: vi.fn(() => ({
    noAuth: true,
    execute: mocks.execute,
  })),
  hasSpecializedExecutor: vi.fn(() => false),
}));

vi.mock("@/lib/usageDb.js", () => ({
  appendRequestLog: mocks.appendRequestLog,
  saveRequestDetail: mocks.saveRequestDetail,
  trackPendingRequest: mocks.trackPendingRequest,
}));

vi.mock("../../open-sse/utils/requestLogger.js", () => ({
  createRequestLogger: vi.fn(async () => ({
    logClientRawRequest() {},
    logRawRequest() {},
    logOpenAIRequest() {},
    logTargetRequest() {},
    logProviderResponse() {},
    logConvertedResponse() {},
    logError() {},
  })),
}));

import { handleChatCore } from "../../open-sse/handlers/chatCore.js";

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeOptions(body) {
  return {
    body,
    modelInfo: { provider: "openai-compatible-chat-test", model: "cipher" },
    credentials: { apiKey: "sk-test", providerSpecificData: {} },
    log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    clientRawRequest: {
      endpoint: "/v1/chat/completions",
      headers: { accept: "application/json" },
      body,
    },
  };
}

describe("chat core OpenAI-compatible retry normalization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("retries vLLM auto tool-choice errors without tool fields", async () => {
    mocks.execute
      .mockResolvedValueOnce({
        response: jsonResponse({ error: { message: '"auto" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set' } }, 400),
        url: "https://upstream.test/v1/chat/completions",
        headers: {},
        transformedBody: {},
      })
      .mockResolvedValueOnce({
        response: jsonResponse({ choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }] }),
        url: "https://upstream.test/v1/chat/completions",
        headers: {},
        transformedBody: {},
      });

    const body = {
      model: "cipher",
      stream: false,
      messages: [{ role: "user", content: "hello" }],
      tools: [{ type: "function", function: { name: "read", parameters: { type: "object" } } }],
      tool_choice: "auto",
      parallel_tool_calls: true,
    };

    const result = await handleChatCore(makeOptions(body));

    expect(result.success).toBe(true);
    expect(mocks.execute).toHaveBeenCalledTimes(2);
    expect(mocks.execute.mock.calls[0][0].body.tools).toBeDefined();
    expect(mocks.execute.mock.calls[1][0].body).not.toHaveProperty("tools");
    expect(mocks.execute.mock.calls[1][0].body).not.toHaveProperty("tool_choice");
    expect(mocks.execute.mock.calls[1][0].body).not.toHaveProperty("parallel_tool_calls");
  });

  it("can apply tool stripping and max_tokens capping across retries", async () => {
    mocks.execute
      .mockResolvedValueOnce({
        response: jsonResponse({ error: { message: '"auto" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set' } }, 400),
        url: "https://upstream.test/v1/chat/completions",
        headers: {},
        transformedBody: {},
      })
      .mockResolvedValueOnce({
        response: jsonResponse({ error: { message: "max_tokens=32000 cannot be greater than max_model_len=max_total_tokens=16384" } }, 400),
        url: "https://upstream.test/v1/chat/completions",
        headers: {},
        transformedBody: {},
      })
      .mockResolvedValueOnce({
        response: jsonResponse({ choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }] }),
        url: "https://upstream.test/v1/chat/completions",
        headers: {},
        transformedBody: {},
      });

    const body = {
      model: "cipher",
      stream: false,
      max_tokens: 32000,
      messages: [{ role: "user", content: "hello" }],
      tools: [{ type: "function", function: { name: "read", parameters: { type: "object" } } }],
      tool_choice: "auto",
    };

    const result = await handleChatCore(makeOptions(body));

    expect(result.success).toBe(true);
    expect(mocks.execute).toHaveBeenCalledTimes(3);
    expect(mocks.execute.mock.calls[1][0].body).not.toHaveProperty("tools");
    expect(mocks.execute.mock.calls[1][0].body.max_tokens).toBe(32000);
    expect(mocks.execute.mock.calls[2][0].body).not.toHaveProperty("tools");
    expect(mocks.execute.mock.calls[2][0].body.max_tokens).toBe(16384);
  });
});
