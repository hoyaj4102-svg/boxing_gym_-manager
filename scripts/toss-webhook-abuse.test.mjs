import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync('supabase/functions/toss-webhook/index.ts', 'utf8');

test('webhook abuse checks run before the database write and the Toss lookup', () => {
  const evaluateAt = source.indexOf('webhookAbuseGuard.evaluate');
  const rejectAt = source.indexOf("decision.kind !== 'allow'");
  const adminAt = source.indexOf('getAdminClient()');
  const lookupAt = source.indexOf('await lookupTossPaymentByOrderId');
  const finishAt = source.indexOf('webhookAbuseGuard.finish');

  assert.ok(evaluateAt > 0, 'missing abuse evaluation');
  assert.ok(rejectAt > evaluateAt, 'rejection must follow evaluation');
  assert.ok(adminAt > rejectAt, 'admin client must be created after the early rejection');
  assert.ok(lookupAt > adminAt, 'Toss lookup stays after the early rejection');
  assert.ok(finishAt > lookupAt, 'dedupe slot is finished after processing');
  assert.match(source, /validateTossPaymentForAttempt/);
  assert.match(source, /responseForAbuseDecision/);
});
