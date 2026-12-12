/**
 * Read-only keep-awake helper for the Re;Member Supabase project.
 *
 * Modes:
 *   dry-run (default) — validate the request and exit. No network.
 *   ping              — GET one allowlisted, zero-row, id-only REST path
 *                        with the publishable anon key. Never uses a
 *                        privileged key. Never logs response bodies.
 *
 * DEC-188 approved the scheduled ping. The only accepted project origin is
 * https://vziegzjeysteemjxgbnc.supabase.co.
 */
import { readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_SUPABASE_URL = "https://vziegzjeysteemjxgbnc.supabase.co";
export const KEEP_AWAKE_PATH = "/rest/v1/gyms";
export const KEEP_AWAKE_QUERY = "select=id&limit=0";
export const ALLOWED_HOST = "vziegzjeysteemjxgbnc.supabase.co";
export const PROJECT_REF = "vziegzjeysteemjxgbnc";

const SERVICE_SOURCE_PATH = "js/supabase-service.js";
const CONFIG_SOURCE_PATH = "js/config.js";
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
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

function authorityHasPort(raw) {
  const match = String(raw).trim().match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i);
  if (!match) return false;
  const authority = match[1];
  const at = authority.lastIndexOf("@");
  const host = at === -1 ? authority : authority.slice(at + 1);
  return host.includes(":");
}

export function resolveTargetUrl(env = process.env) {
  const testBase = (env.KEEP_AWAKE_TEST_BASE_URL || "").trim();
  if (testBase) {
    if (process.env.GITHUB_ACTIONS === "true" || process.env.CI === "true") {
      throw new Error("KEEP_AWAKE_TEST_BASE_URL is disabled when GITHUB_ACTIONS or CI is set.");
    }
    const parsed = new URL(testBase.endsWith("/") ? testBase : `${testBase}/`);
    if (!isLoopbackTestBase(`${parsed.origin}/`)) {
      throw new Error("KEEP_AWAKE_TEST_BASE_URL may only be http://127.0.0.1 for local tests.");
    }
    return `${parsed.origin}${KEEP_AWAKE_PATH}?${KEEP_AWAKE_QUERY}`;
  }

  const raw = (env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim();
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("SUPABASE_URL must be a valid https URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("SUPABASE_URL must use https.");
  }
  if (parsed.username || parsed.password) {
    throw new Error("SUPABASE_URL must not include a username or password.");
  }
  if (parsed.port || authorityHasPort(raw)) {
    throw new Error("SUPABASE_URL must not include a port.");
  }
  if (parsed.search || parsed.hash) {
    throw new Error("SUPABASE_URL must not include a query or hash.");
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

export function assertPublishableAnonKey(key) {
  const trimmed = String(key || "").trim();
  if (!trimmed) {
    throw new Error("A publishable anon key is missing.");
  }
  if (/^sb_secret_/i.test(trimmed) || trimmed.includes("service_role")) {
    throw new Error("Refusing a service-role key.");
  }
  if (trimmed.startsWith("sb_publishable_")) {
    if (trimmed.length < 20) {
      throw new Error("SUPABASE_ANON_KEY looks too short to be a publishable key.");
    }
    return trimmed;
  }
  const parts = trimmed.split(".");
  if (!trimmed.startsWith("eyJ") || parts.length !== 3) {
    throw new Error("SUPABASE_ANON_KEY must be a publishable anon JWT or sb_publishable_ key.");
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    throw new Error("SUPABASE_ANON_KEY payload is not valid JSON.");
  }
  if (!payload || payload.role !== "anon") {
    throw new Error("SUPABASE_ANON_KEY must have the anon role.");
  }
  if (payload.ref !== PROJECT_REF) {
    throw new Error("SUPABASE_ANON_KEY project ref does not match the Re;Member project.");
  }
  return trimmed;
}

function readRepoAnonKey() {
  const service = readFileSync(join(REPO_ROOT, SERVICE_SOURCE_PATH), "utf8");
  if (!service.includes("SWEAT_MANAGER_SUPABASE") || !service.includes("config.anonKey")) {
    throw new Error("js/supabase-service.js does not read SWEAT_MANAGER_SUPABASE.anonKey.");
  }
  const config = readFileSync(join(REPO_ROOT, CONFIG_SOURCE_PATH), "utf8");
  const urlMatch = config.match(/url:\s*['"]([^'"]+)['"]/);
  if (!urlMatch || urlMatch[1] !== DEFAULT_SUPABASE_URL) {
    throw new Error("js/config.js URL must be the Re;Member project origin.");
  }
  const keyMatch = config.match(/anonKey:\s*['"]([^'"]+)['"]/);
  if (!keyMatch) {
    throw new Error(
      "js/supabase-service.js has no embedded key. js/config.js has no anonKey for SWEAT_MANAGER_SUPABASE.",
    );
  }
  return assertPublishableAnonKey(keyMatch[1]);
}

export function resolveAnonKey(env = process.env) {
  const explicit = (env.SUPABASE_ANON_KEY || "").trim();
  if (explicit) return assertPublishableAnonKey(explicit);
  // js/supabase-service.js does not embed a key. It reads
  // global.SWEAT_MANAGER_SUPABASE.anonKey, defined in js/config.js.
  return readRepoAnonKey();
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

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  runKeepAwake().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
