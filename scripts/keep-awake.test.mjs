import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import {
  ALLOWED_HOST,
  DEFAULT_SUPABASE_URL,
  KEEP_AWAKE_PATH,
  KEEP_AWAKE_QUERY,
  assertNoServiceRole,
  buildRequest,
  resolveMode,
  resolveTargetUrl,
  runKeepAwake,
} from "./keep-awake.mjs";

test("defaults to dry-run and builds the allowlisted GET URL", () => {
  assert.equal(resolveMode({}), "dry-run");
  assert.equal(
    resolveTargetUrl({}),
    `${DEFAULT_SUPABASE_URL}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`,
  );
  const request = buildRequest({ KEEP_AWAKE_MODE: "dry-run" });
  assert.equal(request.method, "GET");
  assert.equal(request.url.includes("select=id"), true);
  assert.equal(request.url.includes("limit=0"), true);
  assert.equal("apikey" in request.headers, false);
});

test("rejects a service-role key and a non-allowlisted host", () => {
  assert.throws(() => assertNoServiceRole({ SUPABASE_SERVICE_ROLE_KEY: "secret" }), /service-role/);
  assert.throws(() => resolveTargetUrl({ SUPABASE_URL: "http://example.test" }), /https/);
  assert.throws(
    () => resolveTargetUrl({ SUPABASE_URL: "https://example.supabase.co" }),
    /Re;Member project API host/,
  );
  assert.throws(
    () => resolveTargetUrl({ KEEP_AWAKE_TEST_BASE_URL: "https://example.test" }),
    /127\.0\.0\.1/,
  );
  assert.throws(() => resolveMode({ KEEP_AWAKE_MODE: "live" }), /Unsupported mode/);
});

test("ping mode requires an anon key and does not run without one", async () => {
  await assert.rejects(
    () => runKeepAwake({ KEEP_AWAKE_MODE: "ping", SUPABASE_URL: DEFAULT_SUPABASE_URL }),
    /SUPABASE_ANON_KEY is missing/,
  );
});

test("dry-run logs the intended GET and does not send a request", async () => {
  const lines = [];
  const result = await runKeepAwake({ KEEP_AWAKE_MODE: "dry-run" }, [], {
    log: (line) => lines.push(line),
  });
  assert.equal(result.sent, false);
  assert.match(
    lines.join("\n"),
    /would GET https:\/\/vziegzjeysteemjxgbnc\.supabase\.co\/rest\/v1\/gyms\?select=id&limit=0/,
  );
  assert.match(lines.join("\n"), /No network request was sent/);
});

test("ping mode issues one GET to the allowlisted path and does not log the body", async () => {
  const seen = [];
  const server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, hasApiKey: Boolean(req.headers.apikey) });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify([{ id: "should-not-be-logged" }]));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const lines = [];
  try {
    const result = await runKeepAwake(
      {
        KEEP_AWAKE_MODE: "ping",
        KEEP_AWAKE_TEST_BASE_URL: `http://127.0.0.1:${port}/`,
        SUPABASE_ANON_KEY: "test-anon-key-value-123456",
      },
      [],
      { log: (line) => lines.push(line) },
    );
    assert.equal(result.sent, true);
    assert.equal(result.statusCode, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].method, "GET");
    assert.equal(seen[0].url, `${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`);
    assert.equal(seen[0].hasApiKey, true);
    assert.match(lines.join("\n"), /HTTP 200/);
    assert.equal(lines.join("\n").includes("should-not-be-logged"), false);
  } finally {
    server.close();
  }
});

test("allowed host constant matches the Re;Member API host", () => {
  assert.equal(ALLOWED_HOST, "vziegzjeysteemjxgbnc.supabase.co");
  assert.equal(DEFAULT_SUPABASE_URL, `https://${ALLOWED_HOST}`);
});
