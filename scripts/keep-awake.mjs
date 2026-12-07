/**
 * Read-only keep-awake helper for the Re;Member Supabase project.
 *
 * Modes:
 *   dry-run (default) — validate the request and exit. No network.
 *   ping              — GET one allowlisted, zero-row, id-only REST path
 *                        with the publishable anon key. Never uses a
 *                        service-role key. Never logs response bodies.
 *
 * Enabling a scheduled run on main needs a separate Founder approval.
 */
import { request as httpsRequest } from "node:https";
import { request as httpRequest } from "node:http";

export const DEFAULT_SUPABASE_URL = "https://vziegzjeysteemjxgbnc.supabase.co";
export const KEEP_AWAKE_PATH = "/rest/v1/gyms";
export const KEEP_AWAKE_QUERY = "select=id&limit=0";
export const ALLOWED_HOST_SUFFIX = ".supabase.co";
export const ALLOWED_HOST = "vziegzjeysteemjxgbnc.supabase.co";

const ALLOWED_MODES = new Set(["dry-run", "ping"]);

export function resolveMode(env = process.env, argv = process.argv.slice(2)) {
  const fromArg = argv.find((part) => part.startsWith("--mode="));
  const raw = (fromArg ? fromArg.slice("--mode=".length) : env.KEEP_AWAKE_MODE || "dry-run")
    .trim()
    .toLowerCase();
  if (!ALLOWED_MODES.has(raw)) {
    throw new Error(`Unsupported mode "${raw}". Use dry-run or ping.`);
  }
  return raw;
}

export function isLoopbackTestBase(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" && parsed.hostname === "127.0.0.1" && parsed.pathname === "/";
  } catch {
    return false;
  }
}

export function resolveTargetUrl(env = process.env) {
  const testBase = (env.KEEP_AWAKE_TEST_BASE_URL || "").trim();
  if (testBase) {
    const parsed = new URL(testBase.endsWith("/") ? testBase : `${testBase}/`);
    if (!isLoopbackTestBase(parsed.origin + "/")) {
      throw new Error("KEEP_AWAKE_TEST_BASE_URL may only be http://127.0.0.1 for local tests.");
    }
    return `${parsed.origin}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`;
  }
  const raw = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, "");
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("SUPABASE_URL must be a valid https URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("SUPABASE_URL must use https.");
  }
  if (parsed.hostname !== ALLOWED_HOST && !parsed.hostname.endsWith(ALLOWED_HOST_SUFFIX)) {
    throw new Error("SUPABASE_URL host is not an allowed Supabase API host.");
  }
  if (parsed.hostname !== ALLOWED_HOST) {
    throw new Error("SUPABASE_URL host must match the Re;Member project API host.");
  }
  if (parsed.pathname !== "/" && parsed.pathname !== "") {
    throw new Error("SUPABASE_URL must not include a path.");
  }
  return `${parsed.origin}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`;
}

export function assertNoServiceRole(env = process.env) {
  const serviceRole = env.SUPABASE_SERVICE_ROLE_KEY || env.SERVICE_ROLE_KEY || "";
  if (serviceRole.trim()) {
    throw new Error("A service-role key is present. This script refuses to run when one is set.");
  }
}

export function resolveAnonKey(env = process.env) {
  const key = (env.SUPABASE_ANON_KEY || "").trim();
  if (!key) {
    throw new Error(
      "SUPABASE_ANON_KEY is missing. Do not add a secret in this trial; a publishable anon key is an approval item for a live ping.",
    );
  }
  if (key.length < 20) {
    throw new Error("SUPABASE_ANON_KEY looks too short to be a publishable key.");
  }
  return key;
}

export function buildRequest(env = process.env, mode = resolveMode(env)) {
  assertNoServiceRole(env);
  const url = resolveTargetUrl(env);
  const headers = {
    Accept: "application/json",
    "Accept-Profile": "public",
    Prefer: "count=none",
  };
  if (mode === "ping") {
    const anonKey = resolveAnonKey(env);
    headers.apikey = anonKey;
    headers.Authorization = `Bearer ${anonKey}`;
  }
  return {
    method: "GET",
    url,
    headers,
    mode,
  };
}

function requestOnce(targetUrl, headers, timeoutMs) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const transport = parsed.protocol === "https:" ? httpsRequest : httpRequest;
    const req = transport(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || undefined,
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        headers,
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          resolve({ statusCode: res.statusCode || 0 });
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error(`Request timed out after ${timeoutMs}ms.`));
    });
    req.on("error", reject);
    req.end();
  });
}

function describeStatus(status) {
  if (status === 540) {
    return "official Supabase paused-project code (540)";
  }
  if (status === 526) {
    return "Cloudflare invalid SSL certificate (526); this is not the official paused-project code";
  }
  return `HTTP ${status}`;
}

export async function runKeepAwake(env = process.env, argv = process.argv.slice(2), io = console) {
  const mode = resolveMode(env, argv);
  const request = buildRequest(env, mode);
  if (request.method !== "GET") {
    throw new Error("Only GET is allowed.");
  }
  if (mode === "dry-run") {
    io.log(`keep-awake dry-run: would GET ${request.url}`);
    io.log("No network request was sent. No key was used.");
    return { mode, url: request.url, sent: false };
  }

  const started = Date.now();
  const { statusCode } = await requestOnce(request.url, request.headers, 30_000);
  const durationMs = Date.now() - started;
  io.log(`keep-awake ping: ${describeStatus(statusCode)} in ${durationMs}ms (body discarded)`);

  if (statusCode < 200 || statusCode >= 300) {
    const error = new Error(`Keep-awake ping failed: ${describeStatus(statusCode)}`);
    error.statusCode = statusCode;
    throw error;
  }
  return { mode, url: request.url, sent: true, statusCode, durationMs };
}

const isDirectRun = import.meta.url === `file://${process.argv[1]}`;
if (isDirectRun) {
  runKeepAwake().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
