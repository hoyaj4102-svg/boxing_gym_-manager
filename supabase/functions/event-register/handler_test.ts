import { CLOSED_ERROR, CONSENT_VERSION, handleEventRegister } from "./handler.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

const ORIGIN = "https://boxing-gym-manager.vercel.app";
const SALT = "test-salt-dec-194-value";
const PII = {
  name: "홍길동",
  phone: "010-1234-5678",
  note: "특이 메모",
  ip: "203.0.113.10",
};

function enabledEnv(name: string): string | undefined {
  if (name === "EVENTS_ENABLED") return "true";
  if (name === "EVENTS_RATE_SALT") return SALT;
  return undefined;
}

function registrationBody(extra: Record<string, unknown> = {}) {
  return {
    slug: "a".repeat(32),
    applicant_name: PII.name,
    applicant_phone: PII.phone,
    participant_name: "김참가",
    affiliation: "서울클럽",
    note: PII.note,
    attending: true,
    is_under_14_guardian_confirmed: true,
    fee_paid_reported: false,
    idempotency_key: "idem-key-01",
    consent: true,
    consent_version: CONSENT_VERSION,
    website: "",
    ...extra,
  };
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://example.test/functions/v1/event-register", {
    method: "POST",
    headers: {
      origin: ORIGIN,
      "content-type": "application/json",
      "x-forwarded-for": PII.ip,
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

Deno.test("switch off returns closed before any database call", async () => {
  let rpcCalls = 0;
  const req = post(registrationBody());
  const response = await handleEventRegister(req, {
    getEnv: (name) => (name === "EVENTS_ENABLED" ? "false" : "true"),
    rpc: async () => {
      rpcCalls += 1;
      throw new Error("database must not be called");
    },
  });

  assertEquals(response.status, 503, "closed switch should be unavailable");
  assertEquals(rpcCalls, 0, "closed switch should not call the database");
  assertEquals(req.bodyUsed, false, "closed switch should not read the body");
  const payload = await response.json();
  assertEquals(payload.error, CLOSED_ERROR, "closed switch should be machine-readable");
  assertEquals(payload.bank_account, undefined, "closed switch should not include an account");
});

Deno.test("honeypot is rejected before any database call", async () => {
  let rpcCalls = 0;
  const response = await handleEventRegister(post(registrationBody({ website: "https://spam.example" })), {
    getEnv: enabledEnv,
    rpc: async () => {
      rpcCalls += 1;
      throw new Error("database must not be called");
    },
  });
  assertEquals(response.status, 400, "honeypot should be rejected");
  assertEquals(rpcCalls, 0, "honeypot should not call the database");
  const payload = await response.json();
  assertEquals(payload.error, "REJECTED", "honeypot error should stay generic");
  assertEquals(payload.bank_account, undefined, "honeypot should not include an account");
});

Deno.test("missing consent is rejected before any database call", async () => {
  let rpcCalls = 0;
  const response = await handleEventRegister(post(registrationBody({ consent: false })), {
    getEnv: enabledEnv,
    rpc: async () => {
      rpcCalls += 1;
      throw new Error("database must not be called");
    },
  });
  assertEquals(response.status, 400, "missing consent should be rejected");
  assertEquals(rpcCalls, 0, "missing consent should not call the database");
  const payload = await response.json();
  assertEquals(payload.error, "CONSENT_REQUIRED", "consent error code");
});

Deno.test("invalid origin is rejected before any database call", async () => {
  let rpcCalls = 0;
  const response = await handleEventRegister(
    post(registrationBody(), { origin: "https://evil.example" }),
    {
      getEnv: enabledEnv,
      rpc: async () => {
        rpcCalls += 1;
        throw new Error("database must not be called");
      },
    },
  );
  assertEquals(response.status, 403, "invalid origin should be rejected");
  assertEquals(rpcCalls, 0, "invalid origin should not call the database");
  const payload = await response.json();
  assertEquals(payload.error, "ORIGIN_REJECTED", "origin error code");
  assertEquals(response.headers.get("access-control-allow-origin"), null, "bad origin is not reflected");
});

Deno.test("rate limit blocks registration before submit", async () => {
  const calls: string[] = [];
  const response = await handleEventRegister(post(registrationBody()), {
    getEnv: enabledEnv,
    rpc: async (name, args) => {
      calls.push(name);
      assertEquals(typeof args.p_bucket_key, "string", "bucket key should be a string");
      assert(/^[a-f0-9]{64}$/.test(String(args.p_bucket_key)), "bucket key should be a hash");
      assert(String(args.p_bucket_key).includes(PII.ip) === false, "raw IP must not be stored");
      assert(String(args.p_bucket_key).includes("01012345678") === false, "raw phone must not be stored");
      return { data: false, error: null };
    },
  });
  assertEquals(response.status, 429, "rate limit should reject");
  assertEquals(calls, ["check_gym_event_rate_limit"], "submit should not run");
  const payload = await response.json();
  assertEquals(payload.error, "RATE_LIMITED", "rate limit code");
  assertEquals(payload.bank_account, undefined, "limited response has no account");
});

Deno.test("happy path returns the bank account and does not log personal data", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const logs: string[] = [];
  const response = await handleEventRegister(post(registrationBody()), {
    getEnv: enabledEnv,
    log: (message) => logs.push(message),
    rpc: async (name, args) => {
      calls.push({ name, args });
      if (name === "check_gym_event_rate_limit") return { data: true, error: null };
      if (name === "submit_gym_event_registration") {
        return {
          data: {
            ok: true,
            registration_id: "reg-1",
            bank_account: "KB-DEC194-778899",
            fee_amount: 30000,
            title: "봄 스파링",
            fee_paid_reported: false,
            replayed: false,
            applicant_phone: PII.phone,
          },
          error: null,
        };
      }
      throw new Error(`unexpected rpc ${name}`);
    },
  });

  assertEquals(response.status, 200, "registration should succeed");
  const payload = await response.json();
  assertEquals(payload.ok, true, "success flag");
  assertEquals(payload.bank_account, "KB-DEC194-778899", "account is returned only after success");
  assertEquals(payload.applicant_phone, undefined, "applicant phone is not echoed");
  assertEquals(
    calls.map((call) => call.name),
    ["check_gym_event_rate_limit", "check_gym_event_rate_limit", "submit_gym_event_registration"],
    "rate limit runs for address and phone before submit",
  );
  const submit = calls[2].args;
  assertEquals(submit.p_consent_version, CONSENT_VERSION, "consent version is recorded");
  assertEquals(submit.p_is_under_14_guardian_confirmed, true, "guardian confirmation is recorded");
  const logged = logs.join("\n");
  for (const secret of [PII.name, PII.phone, PII.note, PII.ip, "01012345678", "KB-DEC194-778899"]) {
    assert(logged.includes(secret) === false, `log leaked ${secret}`);
  }
  assert(logged.includes("REGISTERED"), "success is logged as a code");
});

Deno.test("failed registration does not return a bank account", async () => {
  const response = await handleEventRegister(post(registrationBody()), {
    getEnv: enabledEnv,
    rpc: async (name) => {
      if (name === "check_gym_event_rate_limit") return { data: true, error: null };
      return {
        data: { ok: false, bank_account: "SHOULD-NOT-LEAK" },
        error: { message: "EVENT_CLOSED" },
      };
    },
  });
  assertEquals(response.status, 409, "closed event");
  const text = await response.text();
  assert(text.includes("SHOULD-NOT-LEAK") === false, "error body must not include the account");
  assert(text.includes("EVENT_CLOSED"), "closed code is returned");
});
