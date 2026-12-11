import {
  clientIpFromHeaders,
  createWebhookAbuseGuard,
  DEFAULT_WEBHOOK_ABUSE_LIMITS,
  responseForAbuseDecision,
  type WebhookAbuseDecision,
} from "./abuse_guard.ts";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${
        JSON.stringify(actual)
      }`,
    );
  }
}

function guard() {
  return createWebhookAbuseGuard({
    ipMax: 5,
    keyMax: 3,
    dedupeWindowMs: 60_000,
    ipWindowMs: 60_000,
    keyWindowMs: 60_000,
  });
}

function payload(overrides: Record<string, unknown> = {}) {
  return {
    eventType: "PAYMENT_STATUS_CHANGED",
    createdAt: "2024-01-01T00:00:00.000000",
    data: {
      orderId: "toss_renew_attempt_1",
      paymentKey: "pay_example_1",
      status: "DONE",
    },
    ...overrides,
  };
}

function allowInput(
  body: unknown,
  extras: { transmissionId?: string; ip?: string; now?: number } = {},
) {
  return {
    bodyText: typeof body === "string" ? body : JSON.stringify(body),
    transmissionId: extras.transmissionId ?? "whk_test_1",
    ip: extras.ip ?? "203.0.113.10",
    now: extras.now ?? 1_000_000,
  };
}

function asReject(decision: WebhookAbuseDecision) {
  assertEquals(decision.kind, "reject", "expected a rejection");
  if (decision.kind !== "reject") throw new Error("expected a rejection");
  return decision;
}

Deno.test("default limits stay small enough for a per-isolate burst brake", () => {
  assertEquals(DEFAULT_WEBHOOK_ABUSE_LIMITS.maxBodyBytes, 65_536, "body cap");
  assertEquals(DEFAULT_WEBHOOK_ABUSE_LIMITS.dedupeWindowMs, 60_000, "dedupe window");
  assertEquals(DEFAULT_WEBHOOK_ABUSE_LIMITS.ipMax, 60, "per-IP cap");
  assertEquals(DEFAULT_WEBHOOK_ABUSE_LIMITS.keyMax, 10, "per-key cap");
});

Deno.test("strict shape rejects junk before it can be treated as a payment event", () => {
  const cases: Array<{ body: unknown; reason: string }> = [
    { body: "{", reason: "invalid_json" },
    { body: "null", reason: "not_object" },
    { body: "[]", reason: "not_object" },
    { body: "{}", reason: "event_type_missing" },
    {
      body: { event_type: "PAYMENT_STATUS_CHANGED", data: { orderId: "order_1" } },
      reason: "event_type_missing",
    },
    {
      body: { eventType: "payment_status_changed", data: { orderId: "order_1" } },
      reason: "event_type_invalid",
    },
    {
      body: { eventType: "PAYMENT_STATUS_CHANGED", data: [] },
      reason: "data_invalid",
    },
    {
      body: { eventType: "PAYMENT_STATUS_CHANGED", data: {} },
      reason: "order_id_missing",
    },
    {
      body: {
        eventType: "PAYMENT_STATUS_CHANGED",
        data: { orderId: "order<script>" },
      },
      reason: "order_id_invalid",
    },
    {
      body: {
        eventType: "PAYMENT_STATUS_CHANGED",
        data: { orderId: "order_1", paymentKey: "bad key" },
      },
      reason: "payment_key_invalid",
    },
    {
      body: {
        eventType: "PAYMENT_STATUS_CHANGED",
        data: { orderId: "order_1", status: "done" },
      },
      reason: "status_invalid",
    },
    {
      body: {
        eventType: "PAYMENT_STATUS_CHANGED",
        createdAt: 123,
        data: { orderId: "order_1" },
      },
      reason: "created_at_invalid",
    },
  ];

  for (const entry of cases) {
    const decision = asReject(
      guard().evaluate(allowInput(entry.body, { transmissionId: "whk_test_1" })),
    );
    assertEquals(decision.status, 400, entry.reason);
    assertEquals(decision.body.reason, entry.reason, entry.reason);
    assertEquals(
      JSON.stringify(decision.body).includes("order<script>"),
      false,
      "rejection must not echo the payload",
    );
  }
});

Deno.test("unknown event types are ignored without an allow decision", () => {
  const decision = asReject(guard().evaluate(allowInput({
    eventType: "DEPOSIT_CALLBACK",
    createdAt: "2024-01-01T00:00:00.000000",
    data: { orderId: "toss_renew_attempt_1" },
  })));

  assertEquals(decision.status, 200, "unknown events are not retried as errors");
  assertEquals(decision.body, {
    ok: true,
    ignored: true,
    reason: "unsupported_event_type",
  }, "unknown event body");
});

Deno.test("a strict PAYMENT_STATUS_CHANGED payload is allowed", () => {
  const decision = guard().evaluate(allowInput(payload()));
  assertEquals(decision.kind, "allow", "valid Toss shape should pass");
  if (decision.kind !== "allow") return;
  assertEquals(decision.eventType, "PAYMENT_STATUS_CHANGED", "event type");
  assertEquals(decision.orderId, "toss_renew_attempt_1", "order id");
  assertEquals(decision.paymentKey, "pay_example_1", "payment key");
  assertEquals(decision.transmissionId, "whk_test_1", "transmission id");
});

Deno.test("missing or unsafe transmission ids are rejected", () => {
  const missing = asReject(guard().evaluate(allowInput(payload(), {
    transmissionId: " ",
  })));
  assertEquals(missing.body.reason, "transmission_id_missing", "blank header");

  const unsafe = asReject(guard().evaluate(allowInput(payload(), {
    transmissionId: "whk test",
  })));
  assertEquals(unsafe.body.reason, "transmission_id_invalid", "unsafe header");
});

Deno.test("oversized bodies are rejected before JSON parsing", () => {
  const decision = asReject(guard().evaluate({
    bodyText: "가".repeat(30_000),
    transmissionId: "whk_test_1",
    ip: "203.0.113.10",
    now: 1_000_000,
  }));
  assertEquals(decision.status, 413, "multibyte body over the byte cap");
  assertEquals(decision.body.reason, "body", "size reason");
});

Deno.test("identical events dedupe inside the window and a retryable failure can run again", () => {
  const abuse = guard();
  const first = abuse.evaluate(allowInput(payload(), { transmissionId: "whk_test_1" }));
  assertEquals(first.kind, "allow", "first delivery");
  if (first.kind !== "allow") return;

  const replay = asReject(abuse.evaluate(allowInput(payload(), {
    transmissionId: "whk_test_1",
    now: 1_000_500,
  })));
  assertEquals(replay.body.reason, "duplicate_event", "same transmission is a duplicate");

  const sameBody = asReject(abuse.evaluate(allowInput(payload(), {
    transmissionId: "whk_test_2",
    now: 1_001_000,
  })));
  assertEquals(sameBody.body.reason, "duplicate_event", "identical body is a duplicate");

  abuse.finish(first.dedupeKeys, "retryable", 1_002_000);
  const retry = abuse.evaluate(allowInput(payload(), {
    transmissionId: "whk_test_1",
    now: 1_002_000,
  }));
  assertEquals(retry.kind, "allow", "retryable failure must not stick");
  if (retry.kind !== "allow") return;

  abuse.finish(retry.dedupeKeys, "terminal", 1_003_000);
  const held = asReject(abuse.evaluate(allowInput(payload(), {
    transmissionId: "whk_test_3",
    now: 1_003_000 + 59_000,
  })));
  assertEquals(held.body.reason, "duplicate_event", "terminal result stays for the window");

  const later = abuse.evaluate(allowInput(payload(), {
    transmissionId: "whk_test_4",
    now: 1_003_000 + 60_000,
  }));
  assertEquals(later.kind, "allow", "window expiry allows a new delivery");
});

Deno.test("per-IP and per-order throttles reject before another allow", () => {
  const byIp = guard();
  for (let i = 0; i < 5; i += 1) {
    const decision = byIp.evaluate(allowInput("{", {
      transmissionId: `whk_ip_${i}`,
      now: 1_000_000 + i,
    }));
    assertEquals(decision.kind, "reject", "invalid json is still counted");
  }
  const ipLimited = asReject(byIp.evaluate(allowInput(payload(), {
    transmissionId: "whk_ip_over",
    now: 1_000_010,
  })));
  assertEquals(ipLimited.status, 429, "sixth request from one IP");
  assertEquals(ipLimited.body.reason, "ip", "IP bucket");

  const otherIp = byIp.evaluate(allowInput(payload(), {
    transmissionId: "whk_other_ip",
    ip: "203.0.113.11",
    now: 1_000_010,
  }));
  assertEquals(otherIp.kind, "allow", "a different IP has its own bucket");

  const byOrder = guard();
  for (let i = 0; i < 3; i += 1) {
    const decision = byOrder.evaluate(allowInput(payload({
      createdAt: `2024-01-01T00:00:0${i}.000000`,
    }), {
      transmissionId: `whk_order_${i}`,
      now: 2_000_000 + i,
    }));
    assertEquals(decision.kind, "allow", "distinct events for one order");
    if (decision.kind === "allow") {
      byOrder.finish(decision.dedupeKeys, "terminal", 2_000_000 + i);
    }
  }
  const keyLimited = asReject(byOrder.evaluate(allowInput(payload({
    createdAt: "2024-01-01T00:00:09.000000",
  }), {
    transmissionId: "whk_order_over",
    now: 2_000_010,
  })));
  assertEquals(keyLimited.status, 429, "per-order cap");
  assertEquals(keyLimited.body.reason, "key", "order bucket");

  const otherOrder = byOrder.evaluate(allowInput(payload({
    data: {
      orderId: "toss_renew_attempt_2",
      paymentKey: "pay_example_2",
      status: "DONE",
    },
  }), {
    transmissionId: "whk_order_other",
    now: 2_000_010,
  }));
  assertEquals(otherOrder.kind, "allow", "another order has its own bucket");
});

Deno.test("abuse responses stay free of payload echoes", async () => {
  const decision = asReject(guard().evaluate(allowInput(payload(), {
    transmissionId: "",
  })));
  const response = responseForAbuseDecision(decision);
  assertEquals(response.status, 400, "status");
  const text = await response.text();
  assertEquals(text.includes("pay_example_1"), false, "no payment key echo");
  assertEquals(response.headers.get("Retry-After"), null, "no retry header");

  const abuse = createWebhookAbuseGuard({ ipMax: 1 });
  abuse.evaluate(allowInput("{", { now: 5_000 }));
  const second = asReject(abuse.evaluate(allowInput("{", { now: 5_100 })));
  const limitedResponse = responseForAbuseDecision(second);
  assertEquals(limitedResponse.status, 429, "rate limit status");
  assertEquals(limitedResponse.headers.get("Retry-After"), "60", "retry header");
  const limitedText = await limitedResponse.text();
  assertEquals(limitedText.includes("203.0.113.10"), false, "no IP echo");
});

Deno.test("client IP prefers the edge header and otherwise shares an unknown bucket", () => {
  assertEquals(
    clientIpFromHeaders(new Headers({ "cf-connecting-ip": "203.0.113.8" })),
    "203.0.113.8",
    "cf-connecting-ip",
  );
  assertEquals(
    clientIpFromHeaders(new Headers({
      "x-forwarded-for": "203.0.113.9, 198.51.100.2",
    })),
    "203.0.113.9",
    "first forwarded hop",
  );
  assertEquals(
    clientIpFromHeaders(new Headers({ "x-forwarded-for": "not an ip" })),
    "unknown",
    "unsafe forwarded value",
  );
  assertEquals(clientIpFromHeaders(new Headers()), "unknown", "missing IP");
});
