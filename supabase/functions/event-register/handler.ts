import { corsHeaders, jsonResponse } from "./cors.ts";

// Keep this single label aligned with api/e.js and supabase/p1_36_gym_events.sql.
// When the privacy policy takes effect, change it to that policy's version.
// The draft policy uses privacy-[시행일] until the effective date is set.
export const CONSENT_VERSION = "event-registration-2026-12-13";
export const CLOSED_ERROR = "EVENTS_CLOSED";

const DEFAULT_ORIGINS = [
  "https://boxing-gym-manager.vercel.app",
  "https://remember-gym.vercel.app",
];

const IP_LIMIT = 30;
const IP_WINDOW_SECONDS = 600;
const PHONE_LIMIT = 5;
const PHONE_WINDOW_SECONDS = 3600;

const KNOWN_ERRORS = [
  "EVENT_NOT_FOUND",
  "EVENT_CLOSED",
  "EVENT_FULL",
  "CONSENT_REQUIRED",
  "INVALID_INPUT",
  "DUPLICATE_REGISTRATION",
  "HEALTH_NOTE_REJECTED",
  "IDEMPOTENCY_CONFLICT",
  "INVALID_BUCKET",
  "NOT_FOUND",
];

export type RpcResult = {
  data: unknown;
  error: { message: string } | null;
};

export type EventRegisterDeps = {
  getEnv: (name: string) => string | undefined;
  rpc: (name: string, args: Record<string, unknown>) => Promise<RpcResult>;
  log?: (message: string) => void;
};

type RegistrationBody = {
  slug: string;
  applicantName: string;
  applicantPhone: string;
  participantName: string;
  affiliation: string;
  note: string;
  attending: boolean;
  under14: boolean;
  feePaidReported: boolean;
  idempotencyKey: string;
};

export function createSupabaseRpc(deps: {
  getEnv: (name: string) => string | undefined;
  fetch: typeof fetch;
}): EventRegisterDeps["rpc"] {
  return async (name, args) => {
    const base = deps.getEnv("SUPABASE_URL") || "";
    const key = deps.getEnv("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!base || !key) {
      return { data: null, error: { message: CLOSED_ERROR } };
    }
    const response = await deps.fetch(`${base.replace(/\/$/, "")}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
    });
    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }
    if (!response.ok) {
      const message = payload && typeof payload === "object" && payload !== null &&
          "message" in payload
        ? String((payload as { message: unknown }).message)
        : "REQUEST_REJECTED";
      return { data: null, error: { message } };
    }
    return { data: payload, error: null };
  };
}

function logCode(deps: EventRegisterDeps, code: string) {
  if (deps.log) deps.log(`event-register ${code}`);
}

function originAllowed(origin: string, getEnv: EventRegisterDeps["getEnv"]): boolean {
  const allowed = new Set(DEFAULT_ORIGINS);
  for (const name of ["APP_URL", "EVENTS_ALLOWED_ORIGINS"]) {
    const raw = getEnv(name) || "";
    for (const part of raw.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        // Ignore a malformed allow-list entry.
      }
    }
  }
  return allowed.has(origin);
}

function closedResponse(): Response {
  return jsonResponse({ ok: false, error: CLOSED_ERROR }, 503, null);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function phoneDigits(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("82") && digits.length >= 10) return `0${digits.slice(2)}`;
  return digits;
}

function clientAddress(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0]?.trim() || "";
  if (first && first.length <= 64 && !/[\r\n]/.test(first)) return first;
  return "unknown";
}

function readString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length > max) return null;
  return trimmed;
}

function noteHasHealth(note: string): boolean {
  return /알레르기|복용약|복용|부상|질병|지병|allergy|medication|injury/i.test(note);
}

function parseRegistration(body: Record<string, unknown>): RegistrationBody | string {
  const slug = readString(body.slug, 64);
  const applicantName = readString(body.applicant_name, 40);
  const applicantPhone = readString(body.applicant_phone, 20);
  const participantName = readString(body.participant_name, 40);
  const affiliation = readString(body.affiliation ?? "", 80);
  const note = readString(body.note ?? "", 500);
  const idempotencyKey = readString(body.idempotency_key, 80);
  if (!slug || !/^[a-f0-9]{10,64}$/.test(slug)) return "EVENT_NOT_FOUND";
  if (!applicantName || !participantName || affiliation === null || note === null) {
    return "INVALID_INPUT";
  }
  if (!applicantPhone || !/^0[0-9]{8,14}$/.test(phoneDigits(applicantPhone))) {
    return "INVALID_INPUT";
  }
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,80}$/.test(idempotencyKey)) {
    return "INVALID_INPUT";
  }
  if (noteHasHealth(note)) return "HEALTH_NOTE_REJECTED";
  return {
    slug,
    applicantName,
    applicantPhone,
    participantName,
    affiliation,
    note,
    attending: body.attending !== false,
    under14: body.is_under_14_guardian_confirmed === true,
    feePaidReported: body.fee_paid_reported === true,
    idempotencyKey,
  };
}

function statusForCode(code: string): number {
  if (code === "EVENT_NOT_FOUND" || code === "NOT_FOUND") return 404;
  if (
    code === "EVENT_CLOSED" || code === "EVENT_FULL" || code === "DUPLICATE_REGISTRATION" ||
    code === "IDEMPOTENCY_CONFLICT"
  ) return 409;
  return 400;
}

function codeFromMessage(message: string): string {
  for (const code of KNOWN_ERRORS) {
    if (message === code || message.includes(code)) return code;
  }
  return "REQUEST_REJECTED";
}

function successPayload(data: unknown): Record<string, unknown> | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (row.ok !== true || typeof row.bank_account !== "string") return null;
  return {
    ok: true,
    registration_id: row.registration_id,
    bank_account: row.bank_account,
    fee_amount: row.fee_amount,
    title: row.title,
    fee_paid_reported: row.fee_paid_reported === true,
    replayed: row.replayed === true,
  };
}

export async function handleEventRegister(
  req: Request,
  deps: EventRegisterDeps,
): Promise<Response> {
  if (deps.getEnv("EVENTS_ENABLED") !== "true") {
    logCode(deps, CLOSED_ERROR);
    return closedResponse();
  }

  const originHeader = req.headers.get("origin");
  const origin = originHeader && originAllowed(originHeader, deps.getEnv) ? originHeader : null;

  if (req.method === "OPTIONS") {
    if (!origin) return jsonResponse({ ok: false, error: "ORIGIN_REJECTED" }, 403, null);
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, origin);
  }
  if (!origin) {
    logCode(deps, "ORIGIN_REJECTED");
    return jsonResponse({ ok: false, error: "ORIGIN_REJECTED" }, 403, null);
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ ok: false, error: "INVALID_INPUT" }, 400, origin);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, error: "INVALID_INPUT" }, 400, origin);
  }

  if (typeof body.website === "string" && body.website.trim() !== "") {
    logCode(deps, "REJECTED");
    return jsonResponse({ ok: false, error: "REJECTED" }, 400, origin);
  }

  if (body.consent !== true || body.consent_version !== CONSENT_VERSION) {
    logCode(deps, "CONSENT_REQUIRED");
    return jsonResponse({ ok: false, error: "CONSENT_REQUIRED" }, 400, origin);
  }

  const registration = parseRegistration(body);
  if (typeof registration === "string") {
    logCode(deps, registration);
    return jsonResponse({ ok: false, error: registration }, statusForCode(registration), origin);
  }

  const salt = deps.getEnv("EVENTS_RATE_SALT") || "";
  if (salt.length < 16) {
    logCode(deps, CLOSED_ERROR);
    return closedResponse();
  }

  const ipHash = await sha256Hex(`${salt}\nip:${clientAddress(req)}`);
  const phoneHash = await sha256Hex(`${salt}\nphone:${phoneDigits(registration.applicantPhone)}`);
  for (const bucket of [
    { key: ipHash, limit: IP_LIMIT, window: IP_WINDOW_SECONDS },
    { key: phoneHash, limit: PHONE_LIMIT, window: PHONE_WINDOW_SECONDS },
  ]) {
    let result: RpcResult;
    try {
      result = await deps.rpc("check_gym_event_rate_limit", {
        p_bucket_key: bucket.key,
        p_limit: bucket.limit,
        p_window_seconds: bucket.window,
      });
    } catch {
      logCode(deps, "RATE_UNAVAILABLE");
      return jsonResponse({ ok: false, error: "RATE_UNAVAILABLE" }, 503, origin);
    }
    if (result.error || result.data !== true) {
      logCode(deps, "RATE_LIMITED");
      return jsonResponse({ ok: false, error: "RATE_LIMITED" }, 429, origin);
    }
  }

  let submitted: RpcResult;
  try {
    submitted = await deps.rpc("submit_gym_event_registration", {
      p_slug: registration.slug,
      p_applicant_name: registration.applicantName,
      p_applicant_phone: registration.applicantPhone,
      p_participant_name: registration.participantName,
      p_affiliation: registration.affiliation,
      p_note: registration.note,
      p_attending: registration.attending,
      p_is_under_14_guardian_confirmed: registration.under14,
      p_fee_paid_reported: registration.feePaidReported,
      p_idempotency_key: registration.idempotencyKey,
      p_consent_version: CONSENT_VERSION,
    });
  } catch {
    logCode(deps, "REQUEST_REJECTED");
    return jsonResponse({ ok: false, error: "REQUEST_REJECTED" }, 400, origin);
  }

  if (submitted.error) {
    const code = codeFromMessage(submitted.error.message);
    logCode(deps, code);
    return jsonResponse({ ok: false, error: code }, statusForCode(code), origin);
  }

  const payload = successPayload(submitted.data);
  if (!payload) {
    logCode(deps, "REQUEST_REJECTED");
    return jsonResponse({ ok: false, error: "REQUEST_REJECTED" }, 400, origin);
  }
  logCode(deps, "REGISTERED");
  return jsonResponse(payload, 200, origin);
}
