import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const code = readFileSync(new URL('./billing.js', import.meta.url), 'utf8');
const sandbox = { window: {}, console, Intl, URL, Date, Number, Boolean };
vm.createContext(sandbox);
vm.runInContext(code, sandbox);
const billing = sandbox.window.SweatManagerBilling;

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const service = readFileSync(new URL('./supabase-service.js', import.meta.url), 'utf8');

function t(key) {
  return key;
}

test('free gyms are unlimited on every date and the client does not block an insert', () => {
  const during = new Date('2026-12-31T23:59:59+09:00');
  const after = new Date('2027-01-01T00:00:00+09:00');
  assert.equal(billing.effectiveFreeMemberLimit(during), -1);
  assert.equal(billing.effectiveFreeMemberLimit(after), -1);
  assert.equal(billing.PLANS.free.memberLimit, -1);
  assert.equal(billing.clientBlocksMemberInsert({ hasPro: false, canAddMember: false, memberLimit: 20 }, after), false);
  assert.equal(billing.clientBlocksMemberInsert({ hasPro: true, canAddMember: false }, after), false);
  assert.equal(billing.billingSubtitleText(t, after), 'billingSubtitle');
  assert.equal(service.includes('clientBlocksMemberInsert'), true);
});

test('the app never offers subscribe or resume, and cancel only for live auto-renew', () => {
  assert.equal(billing.showsOwnerSubscribe(), false);
  assert.equal(billing.showsOwnerResume(), false);
  assert.equal(billing.showsOwnerCancel({
    hasPro: true,
    subscriptionStatus: 'active',
    canCancel: true,
    canResume: true,
    autoRenew: true,
    complimentaryPro: false
  }), true);
  assert.equal(billing.showsOwnerCancel({
    hasPro: true,
    subscriptionStatus: 'canceled',
    canCancel: false,
    canResume: true,
    autoRenew: false
  }), false);
  assert.equal(billing.showsOwnerCancel({
    hasPro: false,
    subscriptionStatus: 'past_due',
    canCancel: false,
    canResume: false,
    autoRenew: false
  }), false);
  assert.equal(billing.limitLabel({
    hasPro: false,
    memberLimit: 20,
    memberCount: 21
  }, t, new Date('2027-06-01T00:00:00+09:00')), 'planUnlimitedMembers');
  assert.equal(billing.statusLabel({
    hasPro: true,
    subscriptionStatus: 'trialing'
  }, t), 'planStatusFree');
});

test('Korean and English free copy does not state a member cap or an end date', () => {
  const koStart = html.indexOf('ko: {');
  const enStart = html.indexOf('en: {');
  const esStart = html.indexOf('es: {');
  const ko = html.slice(koStart, enStart);
  const en = html.slice(enStart, esStart);
  for (const block of [ko, en]) {
    assert.equal(block.includes('billingSubtitle:'), true);
    assert.equal(block.includes('2026년 12월 31일'), false);
    assert.equal(block.includes('Dec 31, 2026'), false);
    assert.equal(block.includes('Free 20명'), false);
    assert.equal(block.includes('20 members'), false);
    assert.equal(block.includes('20-member'), false);
  }
  assert.match(ko, /지금은 회원 수 제한 없이 무료입니다/);
  assert.match(en, /Currently free, with no member limit/);
  assert.match(html, /showsOwnerCancel/);
  assert.equal(html.includes('resumeSubscription('), false);
});

test('paid payment history and subscription/refund policy sections are hidden while every gym is free', () => {
  assert.match(html, /<div class="payment-history" id="paymentHistorySection" hidden>/);
  assert.match(html, /<div class="billing-policy" id="billingPolicySection" hidden>/);
  assert.match(html, /\.payment-history\[hidden\],\s*\.billing-policy\[hidden\] \{\s*display: none !important;/);
  // Payment logic stays in the page, only the display is hidden.
  assert.match(html, /async function refreshPaymentHistory\(\)/);
  assert.match(html, /async function handleCancelSubscription\(\)/);
  assert.match(html, /data-i18n="billingPolicyRefund1"/);
});

test('the pricing note fallback no longer shows the old monthly auto-pay price', () => {
  const note = html.match(/id="billingNote"[^>]*>([^<]*)</);
  assert.ok(note, 'billingNote element');
  assert.equal(note[1].includes('10,000'), false);
  assert.match(note[1], /지금은 회원 수 제한 없이 무료입니다/);
  assert.equal(html.includes('월 10,000원 자동결제입니다. 해지해도'), false);
});
