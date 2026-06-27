import { FORMATS } from "../translator/formats.js";

function isOpenAICompatibleProvider(provider) {
  return typeof provider === "string" && provider.startsWith("openai-compatible-");
}

const AUTO_TOOL_CHOICE_UNSUPPORTED_RE = /\\?"auto\\?"\s+tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set/i;
const MAX_TOKENS_LIMIT_RE = /max_tokens=(\d+)\s+cannot be greater than\s+max_model_len=max_total_tokens=(\d+)/i;

function hasToolCalls(message) {
  return Array.isArray(message?.tool_calls) && message.tool_calls.length > 0;
}

function hasNonEmptyContent(message) {
  const content = message?.content;
  if (typeof content === "string") return content.trim().length > 0;
  if (Array.isArray(content)) return content.some((part) => {
    if (!part || typeof part !== "object") return false;
    if (typeof part.text === "string" && part.text.trim()) return true;
    return part.type && part.type !== "text";
  });
  return content !== undefined && content !== null;
}

export function stripUnsupportedAssistantPrefill({ provider, sourceFormat, targetFormat, body, clientTool, log }) {
  if (!isOpenAICompatibleProvider(provider)) return body;
  if (targetFormat !== FORMATS.OPENAI) return body;
  if (sourceFormat !== FORMATS.CLAUDE && clientTool !== "claude") return body;
  if (!Array.isArray(body?.messages) || body.messages.length < 2) return body;

  const lastMessage = body.messages[body.messages.length - 1];
  if (lastMessage?.role !== "assistant") return body;
  if (hasToolCalls(lastMessage)) return body;

  const previousMessages = body.messages.slice(0, -1);
  if (!previousMessages.some((message) => message.role === "user")) return body;

  log?.debug?.(
    "NORMALIZE",
    `stripped trailing Claude assistant prefill for OpenAI-compatible provider${hasNonEmptyContent(lastMessage) ? "" : " (empty)"}`
  );

  return { ...body, messages: previousMessages };
}

function stripToolFields(body) {
  let changed = false;
  const next = { ...body };

  for (const key of ["tools", "tool_choice", "parallel_tool_calls"]) {
    if (Object.prototype.hasOwnProperty.call(next, key)) {
      delete next[key];
      changed = true;
    }
  }

  return changed ? next : null;
}

function parseMaxTokensLimit(errorText) {
  const match = String(errorText || "").match(MAX_TOKENS_LIMIT_RE);
  if (!match) return null;
  const limit = Number(match[2]);
  return Number.isFinite(limit) && limit > 0 ? limit : null;
}

function capMaxTokens(body, limit) {
  let changed = false;
  const next = { ...body };

  for (const key of ["max_tokens", "max_completion_tokens"]) {
    if (typeof next[key] === "number" && next[key] > limit) {
      next[key] = limit;
      changed = true;
    }
  }

  return changed ? next : null;
}

export function buildOpenAICompatibleErrorRetryBody({ provider, body, errorText }) {
  if (!isOpenAICompatibleProvider(provider) || !body) return null;

  if (AUTO_TOOL_CHOICE_UNSUPPORTED_RE.test(String(errorText || ""))) {
    const retryBody = stripToolFields(body);
    if (retryBody) return { body: retryBody, reason: "unsupported-auto-tool-choice" };
  }

  const maxTokensLimit = parseMaxTokensLimit(errorText);
  if (maxTokensLimit) {
    const retryBody = capMaxTokens(body, maxTokensLimit);
    if (retryBody) return { body: retryBody, reason: "max-tokens-over-limit" };
  }

  return null;
}
