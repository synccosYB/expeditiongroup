import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, Response } from "express";
import { createImproveTextHandler, writingProviderConfig } from "../ai-writing";

type Complete = NonNullable<Parameters<typeof createImproveTextHandler>[0]>;
const original = "we recieved the documnt and will sent it tomorow.";
const corrected = "We received the document and will send it tomorrow.";

async function invoke(complete: Complete, body: unknown = { text: original }, env: NodeJS.ProcessEnv = {}) {
  let status = 200;
  let json: any;
  const req = { body } as Request;
  const res = {
    status(value: number) { status = value; return this; },
    json(value: unknown) { json = value; return this; },
  } as unknown as Response;
  await createImproveTextHandler(complete, env)(req, res, () => {});
  return { status, json };
}

test("AI Fix sends text to the editor and returns its complete corrected response", async () => {
  const result = await invoke(async params => {
    assert.equal(params.model, "gpt-5.4-mini");
    assert.equal(params.reasoning_effort, undefined);
    assert.equal(params.max_completion_tokens, 8192);
    assert.equal(params.messages[1].content, original);
    return { choices: [{ finish_reason: "stop", message: { content: corrected } }] };
  });
  assert.deepEqual(result, { status: 200, json: { improved: corrected } });
});

test("explicit deployment model override does not send GPT-5-specific reasoning parameters", async () => {
  const result = await invoke(async params => {
    assert.equal(params.model, "gpt-4.1-mini");
    assert.equal(params.reasoning_effort, undefined);
    return { choices: [{ finish_reason: "stop", message: { content: corrected } }] };
  }, { text: original }, { AI_WRITING_OPENAI_MODEL: "gpt-4.1-mini" });
  assert.equal(result.status, 200);
});

test("does not contact the provider for invalid or whitespace-only text", async () => {
  for (const text of [undefined, "", "   ", "x".repeat(10001)]) {
    const result = await invoke(async () => { assert.fail("Provider must not run"); }, { text });
    assert.equal(result.status, 400);
    assert.equal(result.json.code, "invalid_text");
  }
});

test("never reports empty, refused, missing, or truncated output as success", async () => {
  for (const choices of [
    [],
    [{ finish_reason: "stop", message: { content: "" } }],
    [{ finish_reason: "length", message: { content: "Partial text" } }],
    [{ finish_reason: "stop", message: { content: null, refusal: "refused" } }],
  ]) {
    const result = await invoke(async () => ({ choices }));
    assert.equal(result.status, 502);
    assert.equal(result.json.code, "incomplete_response");
    assert.equal(result.json.improved, undefined);
  }
});

test("provider errors give actionable safe messages without returning provider bodies", async () => {
  for (const [status, code] of [[401, "provider_auth"], [403, "provider_auth"], [429, "provider_quota"], [404, "provider_configuration"], [400, "provider_configuration"], [500, "provider_unavailable"]] as const) {
    const result = await invoke(async () => { throw { status, message: "private provider data" }; });
    assert.equal(result.status, status === 500 ? 502 : 503);
    assert.equal(result.json.code, code);
    assert.ok(!JSON.stringify(result.json).includes("private provider data"));
    assert.equal(result.json.improved, undefined);
  }
});

test("preserves Replit proxy configuration and supports a deliberately configured direct key", () => {
  const proxy = { AI_INTEGRATIONS_OPENAI_API_KEY: "proxy-key", AI_INTEGRATIONS_OPENAI_BASE_URL: "https://example.test/v1" };
  assert.deepEqual(writingProviderConfig({ ...proxy, OPENAI_API_KEY: "direct-key" }), { apiKey: "proxy-key", baseURL: "https://example.test/v1" });
  assert.deepEqual(writingProviderConfig({ ...proxy, AI_WRITING_OPENAI_API_KEY: "dedicated-key" }), { apiKey: "dedicated-key", baseURL: "https://api.openai.com/v1" });
  assert.deepEqual(writingProviderConfig({ OPENAI_API_KEY: "direct-key" }), { apiKey: "direct-key", baseURL: "https://api.openai.com/v1" });
  assert.throws(() => writingProviderConfig({ AI_INTEGRATIONS_OPENAI_API_KEY: "orphaned-proxy-key" }), /not configured/);
  assert.throws(() => writingProviderConfig({}), /not configured/);
});

test("missing configuration is reported without pretending the original text was edited", async () => {
  const result = await invoke(async () => { writingProviderConfig({}); assert.fail("No request should be made"); });
  assert.equal(result.status, 503);
  assert.equal(result.json.code, "not_configured");
});
