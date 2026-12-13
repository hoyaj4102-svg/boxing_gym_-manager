import { corsHeaders } from '../_shared/cors.ts';

// Early abuse gate for the Toss webhook.
//
// Runs before any database write and before the Toss lookup. Signature
// checking is unchanged: this function does not verify payments. Accepted
// PAYMENT_STATUS_CHANGED events still go through the Toss lookup and
// validateTossPaymentForAttempt in index.ts.
//
// The counters live in isolate memory. Supabase Edge does not share that
// memory across isolates, and a cold start drops it. That is intentional.
// A database counter would write a row for the traffic this gate is meant
// to reject. Treat this as a per-isolate burst brake, not a global quota.
// A durable limit needs a separate store and Founder approval.

export const DEFAULT_WEBHOOK_ABUSE_LIMITS = {
  maxBodyBytes: 65_536,
  dedupeWindowMs: 60_000,
  ipWindowMs: 60_000,
  ipMax: 60,
  keyWindowMs: 60_000,
  keyMax: 10,
  maxTrackedKeys: 2_000
};

export type WebhookAbuseLimits = typeof DEFAULT_WEBHOOK_ABUSE_LIMITS;

const EVENT_TYPE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;
const STATUS_PATTERN = /^[A-Z_]{1,40}$/;
const SUPPORTED_EVENT_TYPE = 'PAYMENT_STATUS_CHANGED';

export type WebhookDedupeKeys = {
  body: string;
  transmission: string;
};

export type WebhookDedupeOutcome = 'terminal' | 'retryable';

export type WebhookAbuseDecision =
  | {
    kind: 'allow';
    payload: Record<string, unknown>;
    eventType: string;
    orderId: string;
    paymentKey: string;
    transmissionId: string;
    dedupeKeys: WebhookDedupeKeys;
  }
  | {
    kind: 'reject';
    status: number;
    body: Record<string, unknown>;
    retryAfterSeconds?: number;
  };

export type WebhookAbuseInput = {
  bodyText: string;
  transmissionId: string;
  ip: string;
  now: number;
};

type DedupeSlot = {
  state: 'inflight' | 'done';
  until: number;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function cleanToken(value: unknown, maxLength: number) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return '';
  return trimmed;
}

function isSafeId(value: string) {
  if (value.length < 1 || value.length > 200) return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 32 || code === 127) return false;
    if ('<>"\'\\/`'.includes(value[i])) return false;
  }
  return true;
}

function isSafeTimestamp(value: string) {
  if (value.length < 1 || value.length > 40) return false;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 32 || code === 127) return false;
  }
  return true;
}

function fnv1a(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function bodyBytes(text: string) {
  return new TextEncoder().encode(text).byteLength;
}

export function clientIpFromHeaders(headers: { get(name: string): string | null }) {
  const candidates = [
    headers.get('cf-connecting-ip'),
    headers.get('x-real-ip')
  ];
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) candidates.push(forwarded.split(',')[0]);

  for (const candidate of candidates) {
    const ip = cleanToken(candidate, 64);
    if (ip && /^[A-Za-z0-9.:]+$/.test(ip)) return ip;
  }
  return 'unknown';
}

function reject(
  status: number,
  error: string,
  reason: string,
  retryAfterSeconds?: number
): WebhookAbuseDecision {
  const body: Record<string, unknown> = { ok: false, error, reason };
  if (retryAfterSeconds) body.retryAfterSeconds = retryAfterSeconds;
  return { kind: 'reject', status, body, retryAfterSeconds };
}

function validateShape(value: unknown):
  | {
    ok: true;
    eventType: string;
    known: boolean;
    orderId: string;
    paymentKey: string;
  }
  | { ok: false; reason: string } {
  if (!isPlainObject(value)) return { ok: false, reason: 'not_object' };

  const eventType = cleanToken(value.eventType, 64);
  if (!eventType) return { ok: false, reason: 'event_type_missing' };
  if (!EVENT_TYPE_PATTERN.test(eventType)) {
    return { ok: false, reason: 'event_type_invalid' };
  }

  if (value.createdAt !== undefined) {
    const createdAt = cleanToken(value.createdAt, 40);
    if (!createdAt || !isSafeTimestamp(createdAt)) {
      return { ok: false, reason: 'created_at_invalid' };
    }
  }

  const known = eventType === SUPPORTED_EVENT_TYPE;
  if (!known) {
    return { ok: true, eventType, known: false, orderId: '', paymentKey: '' };
  }

  if (!isPlainObject(value.data)) return { ok: false, reason: 'data_invalid' };

  const orderId = cleanToken(value.data.orderId, 200);
  if (!orderId) return { ok: false, reason: 'order_id_missing' };
  if (!isSafeId(orderId)) return { ok: false, reason: 'order_id_invalid' };

  let paymentKey = '';
  if (value.data.paymentKey !== undefined && value.data.paymentKey !== null) {
    paymentKey = cleanToken(value.data.paymentKey, 200);
    if (!paymentKey || !isSafeId(paymentKey)) {
      return { ok: false, reason: 'payment_key_invalid' };
    }
  }

  if (value.data.status !== undefined && value.data.status !== null) {
    const status = cleanToken(value.data.status, 40);
    if (!status || !STATUS_PATTERN.test(status)) {
      return { ok: false, reason: 'status_invalid' };
    }
  }

  return { ok: true, eventType, known: true, orderId, paymentKey };
}

class SlidingLimiter {
  private hits = new Map<string, number[]>();

  constructor(
    private windowMs: number,
    private maxHits: number,
    private maxKeys: number
  ) {}

  take(key: string, now: number) {
    const fresh = (this.hits.get(key) || []).filter((ts) => now - ts < this.windowMs);
    if (fresh.length >= this.maxHits) {
      this.hits.delete(key);
      this.hits.set(key, fresh);
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((fresh[0] + this.windowMs - now) / 1000)
      );
      return { ok: false, retryAfterSeconds };
    }
    fresh.push(now);
    if (this.hits.has(key)) this.hits.delete(key);
    this.hits.set(key, fresh);
    while (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (!oldest) break;
      this.hits.delete(oldest);
    }
    return { ok: true, retryAfterSeconds: 0 };
  }
}

export function createWebhookAbuseGuard(
  overrides: Partial<WebhookAbuseLimits> = {}
) {
  const limits = { ...DEFAULT_WEBHOOK_ABUSE_LIMITS, ...overrides };
  const ipLimiter = new SlidingLimiter(limits.ipWindowMs, limits.ipMax, limits.maxTrackedKeys);
  const keyLimiter = new SlidingLimiter(limits.keyWindowMs, limits.keyMax, limits.maxTrackedKeys);
  const slots = new Map<string, DedupeSlot>();

  function pruneSlots(now: number) {
    for (const [key, slot] of slots) {
      if (slot.state === 'done' && slot.until <= now) slots.delete(key);
    }
    while (slots.size > limits.maxTrackedKeys) {
      const oldest = slots.keys().next().value;
      if (!oldest) break;
      slots.delete(oldest);
    }
  }

  function blocked(key: string, now: number) {
    const slot = slots.get(key);
    if (!slot) return false;
    if (slot.state === 'inflight') return true;
    if (slot.until > now) return true;
    slots.delete(key);
    return false;
  }

  return {
    limits,
    evaluate(input: WebhookAbuseInput): WebhookAbuseDecision {
      const now = input.now;
      const ip = input.ip || 'unknown';

      if (bodyBytes(input.bodyText) > limits.maxBodyBytes) {
        const ipHit = ipLimiter.take(ip, now);
        if (!ipHit.ok) {
          return reject(429, 'rate_limited', 'ip', ipHit.retryAfterSeconds);
        }
        return reject(413, 'payload_too_large', 'body');
      }

      const ipHit = ipLimiter.take(ip, now);
      if (!ipHit.ok) {
        return reject(429, 'rate_limited', 'ip', ipHit.retryAfterSeconds);
      }

      let parsed: unknown;
      try {
        parsed = input.bodyText ? JSON.parse(input.bodyText) : null;
      } catch {
        return reject(400, 'invalid_payload', 'invalid_json');
      }

      const shape = validateShape(parsed);
      if (!shape.ok) return reject(400, 'invalid_payload', shape.reason);
      if (!shape.known) {
        return {
          kind: 'reject',
          status: 200,
          body: { ok: true, ignored: true, reason: 'unsupported_event_type' }
        };
      }

      const transmissionId = cleanToken(input.transmissionId, 200);
      if (!transmissionId) return reject(400, 'invalid_payload', 'transmission_id_missing');
      if (!isSafeId(transmissionId)) {
        return reject(400, 'invalid_payload', 'transmission_id_invalid');
      }

      const bodyKey = `b:${fnv1a(input.bodyText)}`;
      const transmissionKey = `t:${transmissionId}`;
      if (blocked(bodyKey, now) || blocked(transmissionKey, now)) {
        return {
          kind: 'reject',
          status: 200,
          body: { ok: true, duplicate: true, reason: 'duplicate_event' }
        };
      }

      const keyHit = keyLimiter.take(shape.orderId, now);
      if (!keyHit.ok) {
        return reject(429, 'rate_limited', 'key', keyHit.retryAfterSeconds);
      }

      const slot: DedupeSlot = {
        state: 'inflight',
        until: now + limits.dedupeWindowMs
      };
      slots.set(bodyKey, slot);
      slots.set(transmissionKey, slot);
      pruneSlots(now);

      return {
        kind: 'allow',
        payload: parsed as Record<string, unknown>,
        eventType: shape.eventType,
        orderId: shape.orderId,
        paymentKey: shape.paymentKey,
        transmissionId,
        dedupeKeys: { body: bodyKey, transmission: transmissionKey }
      };
    },
    finish(keys: WebhookDedupeKeys, outcome: WebhookDedupeOutcome, now: number) {
      const slot = slots.get(keys.body) || slots.get(keys.transmission);
      if (!slot) return;
      if (outcome === 'retryable') {
        slots.delete(keys.body);
        slots.delete(keys.transmission);
        return;
      }
      slot.state = 'done';
      slot.until = now + limits.dedupeWindowMs;
      pruneSlots(now);
    }
  };
}

export function responseForAbuseDecision(
  decision: Exclude<WebhookAbuseDecision, { kind: 'allow' }>
) {
  const headers = new Headers({
    ...corsHeaders,
    'Content-Type': 'application/json'
  });
  if (decision.retryAfterSeconds) {
    headers.set('Retry-After', String(decision.retryAfterSeconds));
  }
  return new Response(JSON.stringify(decision.body), {
    status: decision.status,
    headers
  });
}
