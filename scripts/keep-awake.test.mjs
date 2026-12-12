import assert from "node:assert/strict";
import { createServer } from "node:http";
import { describe, test } from "node:test";
import {
  ALLOWED_HOST,
  DEFAULT_SUPABASE_URL,
  KEEP_AWAKE_PATH,
  KEEP_AWAKE_QUERY,
  PROJECT_REF,
  assertNoServiceRole,
  assertPublishableAnonKey,
  buildRequest,
  resolveAnonKey,
  resolveMode,
  resolveTargetUrl,
  runKeepAwake,
} from "./keep-awake.mjs";

let envGate = Promise.resolve();

function withEnvLock(fn) {
  const run = envGate.then(fn, fn);
  envGate = run.then(
    () => {},
    () => {},
  );
  return run;
}

function jwt(payload) {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

const anonJwt = jwt({ role: "anon", ref: PROJECT_REF, iss: "supabase" });

function restoreEnv(name, previous) {
  if (previous === undefined) delete process.env[name];
  else process.env[name] = previous;
}

test("defaults to dry-run and builds the allowlisted GET URL", () => {
  assert.equal(resolveMode({}), "dry-run");
  assert.equal(resolveMode({}, ["--mode=ping"]), "ping");
  assert.equal(
    resolveTargetUrl({}),
    `${DEFAULT_SUPABASE_URL}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`,
  );
  assert.equal(
    resolveTargetUrl({ SUPABASE_URL: `${DEFAULT_SUPABASE_URL}/` }),
    `${DEFAULT_SUPABASE_URL}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`,
  );
  const request = buildRequest({ KEEP_AWAKE_MODE: "dry-run" });
  assert.equal(request.method, "GET");
  assert.equal(request.url, `${DEFAULT_SUPABASE_URL}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`);
  assert.equal(request.headers.Prefer, "count=none");
  assert.equal("apikey" in request.headers, false);
});

test("accepts only the exact Re;Member origin", () => {
  const rejected = [
    ["https://example.supabase.co", /Re;Member project API host/],
    ["https://evilvziegzjeysteemjxgbnc.supabase.co", /Re;Member project API host/],
    ["https://vziegzjeysteemjxgbnc.supabase.co.evil.example", /Re;Member project API host/],
    ["http://vziegzjeysteemjxgbnc.supabase.co", /https/],
    ["http://example.test", /https/],
    [`https://${ALLOWED_HOST}:443`, /port/],
    [`https://${ALLOWED_HOST}:8443`, /port/],
    [`https://user:pass@${ALLOWED_HOST}`, /username or password/],
    [`https://user@${ALLOWED_HOST}`, /username or password/],
    [`https://${ALLOWED_HOST}?x=1`, /query or hash/],
    [`https://${ALLOWED_HOST}#frag`, /query or hash/],
    [`https://${ALLOWED_HOST}/rest/v1/gyms`, /path/],
  ];
  for (const [url, pattern] of rejected) {
    assert.throws(() => resolveTargetUrl({ SUPABASE_URL: url }), pattern, url);
  }
  assert.throws(() => resolveMode({ KEEP_AWAKE_MODE: "live" }), /Unsupported mode/);
});

describe("process environment guards", { concurrency: 1 }, () => {
test("rejects the loopback test base in GitHub Actions and CI", async () => {
  await withEnvLock(() => {
    const previousActions = process.env.GITHUB_ACTIONS;
    const previousCi = process.env.CI;
    try {
      delete process.env.CI;
      process.env.GITHUB_ACTIONS = "true";
      assert.throws(
        () => resolveTargetUrl({ KEEP_AWAKE_TEST_BASE_URL: "http://127.0.0.1:9/" }),
        /disabled when GITHUB_ACTIONS or CI is set/,
      );
      delete process.env.GITHUB_ACTIONS;
      process.env.CI = "true";
      assert.throws(
        () => resolveTargetUrl({ KEEP_AWAKE_TEST_BASE_URL: "http://127.0.0.1:9/" }),
        /disabled when GITHUB_ACTIONS or CI is set/,
      );
    } finally {
      restoreEnv("GITHUB_ACTIONS", previousActions);
      restoreEnv("CI", previousCi);
    }
  });
});

test("rejects a service-role key and a non-loopback test base", async () => {
  await withEnvLock(() => {
    const previousActions = process.env.GITHUB_ACTIONS;
    const previousCi = process.env.CI;
    delete process.env.GITHUB_ACTIONS;
    delete process.env.CI;
    try {
      assert.throws(
        () => assertNoServiceRole({ SUPABASE_SERVICE_ROLE_KEY: "secret" }),
        /service-role/,
      );
      assert.throws(() => assertNoServiceRole({ SERVICE_ROLE_KEY: "secret" }), /service-role/);
      assert.throws(
        () => resolveTargetUrl({ KEEP_AWAKE_TEST_BASE_URL: "https://example.supabase.co" }),
        /127\.0\.0\.1/,
      );
      assert.throws(
        () => assertPublishableAnonKey(jwt({ role: "service_role", ref: PROJECT_REF })),
        /anon role/,
      );
      assert.throws(() => assertPublishableAnonKey(`sb_secret_${"a".repeat(24)}`), /service-role/);
      assert.throws(() => assertPublishableAnonKey("short"), /publishable anon JWT/);
      assert.equal(assertPublishableAnonKey(anonJwt), anonJwt);
      assert.equal(
        assertPublishableAnonKey(`sb_publishable_${"a".repeat(24)}`).startsWith("sb_publishable_"),
        true,
      );
    } finally {
      restoreEnv("GITHUB_ACTIONS", previousActions);
      restoreEnv("CI", previousCi);
    }
  });
});

test("ping uses an explicit anon key or the publishable key the service already reads", () => {
  const explicit = buildRequest({ KEEP_AWAKE_MODE: "ping", SUPABASE_ANON_KEY: anonJwt });
  assert.equal(explicit.method, "GET");
  assert.equal(explicit.headers.Prefer, "count=none");
  assert.equal(explicit.headers.apikey, anonJwt);
  assert.ok(
    explicit.headers.Authorization === `Bearer ${explicit.headers.apikey}`,
    "Authorization must be the bearer anon key",
  );

  const fromRepo = resolveAnonKey({});
  const payload = JSON.parse(Buffer.from(fromRepo.split(".")[1], "base64url").toString("utf8"));
  assert.equal(payload.role, "anon");
  assert.equal(payload.ref, PROJECT_REF);
  assert.equal(fromRepo.startsWith("eyJ"), true);
  assert.equal(fromRepo.includes("service_role"), false);

  const request = buildRequest({ KEEP_AWAKE_MODE: "ping" });
  assert.equal(request.url, `${DEFAULT_SUPABASE_URL}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`);
  assert.equal(request.headers.Prefer, "count=none");
  assert.ok(request.headers.apikey === fromRepo, "ping must use the repo publishable anon key");
  assert.ok(
    request.headers.Authorization === `Bearer ${fromRepo}`,
    "Authorization must be the bearer anon key",
  );
});

test("a privileged key blocks ping before any request", async () => {
  await assert.rejects(
    () =>
      runKeepAwake({
        KEEP_AWAKE_MODE: "ping",
        SUPABASE_ANON_KEY: anonJwt,
        SUPABASE_SERVICE_ROLE_KEY: "secret",
      }),
    /service-role/,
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
  assert.equal(lines.join("\n").includes("eyJ"), false);
});

test("ping mode issues one GET to the allowlisted path and does not log the body", async (t) => {
  if (process.env.CI === "true" || process.env.GITHUB_ACTIONS === "true") {
    t.skip("loopback ping stays off when CI or GITHUB_ACTIONS is set");
    return;
  }
  await withEnvLock(async () => {
    const seen = [];
    const server = createServer((req, res) => {
      seen.push({
        method: req.method,
        url: req.url,
        prefer: req.headers.prefer,
        hasApiKey: Boolean(req.headers.apikey),
      });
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
          SUPABASE_ANON_KEY: anonJwt,
        },
        [],
        { log: (line) => lines.push(line) },
      );
      assert.equal(result.sent, true);
      assert.equal(result.statusCode, 200);
      assert.equal(seen.length, 1);
      assert.equal(seen[0].method, "GET");
      assert.equal(seen[0].url, `${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`);
      assert.equal(seen[0].prefer, "count=none");
      assert.equal(seen[0].hasApiKey, true);
      assert.match(lines.join("\n"), /HTTP 200/);
      assert.match(lines.join("\n"), /body discarded/);
      assert.equal(lines.join("\n").includes("should-not-be-logged"), false);
      assert.equal(lines.join("\n").includes(anonJwt), false);
    } finally {
      server.close();
    }
  });
});
});

test("allowed host constant matches the Re;Member API host", () => {
  assert.equal(ALLOWED_HOST, "vziegzjeysteemjxgbnc.supabase.co");
  assert.equal(DEFAULT_SUPABASE_URL, `https://${ALLOWED_HOST}`);
  assert.equal(PROJECT_REF, "vziegzjeysteemjxgbnc");
});
