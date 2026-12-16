import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page = readFileSync('index.html', 'utf8');

function translations() {
  const start = page.indexOf('    const TRANSLATIONS = ');
  const end = page.indexOf('    let currentLanguage');
  assert.ok(start > 0 && end > start);
  const context = {};
  vm.runInNewContext(`${page.slice(start, end)}\nthis.TRANSLATIONS = TRANSLATIONS;`, vm.createContext(context));
  return context.TRANSLATIONS;
}

function lookup(dictionaries, language, key) {
  const dictionary = dictionaries[language] || dictionaries.en || dictionaries.ko;
  return (dictionary && dictionary[key])
    || (dictionaries.en && dictionaries.en[key])
    || (dictionaries.ko && dictionaries.ko[key])
    || key;
}

const dictionaries = translations();
const addedKeys = [
  'registerHint',
  'memberListHint',
  'authPhonePlaceholder',
  'phonePlaceholder',
  'installGuideTitle',
  'installGuideDescription',
  'installGuideIphoneButton',
  'installGuideAndroidButton',
  'installGuideLaterButton',
  'installGuideSettingsButton',
  'installGuideExampleLabel',
  'installGuideBackButton',
  'installGuideNextButton',
  'installGuideDoneButton',
  'installGuideCompleteTitle',
  'installGuideCompleteBody',
  'installGuideIphoneHeading',
  'installGuideAndroidHeading',
  'installStepKicker',
  'installStepIphone1Title',
  'installStepIphone1Copy',
  'installStepIphone4Copy',
  'installStepAndroid1Title',
  'installStepAndroid3Copy',
  'mockShare',
  'mockAddToHome',
  'mockInstallButton',
  'serviceProfileMissing',
  'serviceGymMissing',
  'serviceNotConfigured',
  'serviceLoginRequired',
  'privacyPolicyLink',
  'termsLink',
  'legalNavLabel',
  'consentHeading',
  'consentRequiredMark',
  'consentTermsLabel',
  'consentTermsLink',
  'consentPrivacyLabel',
  'consentPrivacyLink',
  'consentPrivacySummary',
  'consentTransferLabel',
  'consentTransferLink',
  'consentTransferSummary',
  'consentRequiredError'
];

test('every locale has the newly translated keys', () => {
  for (const language of Object.keys(dictionaries)) {
    for (const key of addedKeys) {
      assert.equal(typeof dictionaries[language][key], 'string', `${language}.${key}`);
      assert.notEqual(dictionaries[language][key], '', `${language}.${key}`);
    }
  }
});

test('the install guide follows each app language', () => {
  const installKeys = addedKeys.filter((key) => key.startsWith('install') || key.startsWith('mock'));
  const seen = new Set();
  for (const language of Object.keys(dictionaries)) {
    for (const key of installKeys) {
      const value = dictionaries[language][key];
      assert.equal(typeof value, 'string', `${language}.${key}`);
      assert.notEqual(value, '', `${language}.${key}`);
      if (language !== 'ko') assert.doesNotMatch(value, /[가-힣]/, `${language}.${key}`);
    }
    assert.equal(dictionaries[language].installStepKicker.includes('{count}'), true, language);
    seen.add(dictionaries[language].installGuideSettingsButton);
    if (language !== 'ko') assert.doesNotMatch(dictionaries[language].registerHint, /[가-힣]/);
  }
  assert.equal(seen.size, Object.keys(dictionaries).length);
  assert.equal(dictionaries.ko.installGuideSettingsButton, '📱 휴대폰에 앱처럼 설치하기');
  assert.equal(dictionaries.ko.installGuideLaterButton, '나중에 하기');
  assert.equal(dictionaries.ko.installStepKicker, 'STEP {count}');
  assert.equal(dictionaries.en.installGuideSettingsButton, '📱 Install it like an app on your phone');
  assert.equal(dictionaries.en.installStepKicker, 'STEP {count}');
  assert.equal(dictionaries.es.installGuideLaterButton, 'Más tarde');
  assert.equal(dictionaries.es.installStepKicker, 'PASO {count}');
  assert.equal(dictionaries.ru.installGuideLaterButton, 'Позже');
  assert.equal(dictionaries.ru.installStepKicker, 'ШАГ {count}');
  assert.equal(dictionaries.mn.installGuideLaterButton, 'Дараа');
  assert.equal(dictionaries.mn.mockShare, '⇧ Хуваалцах');
  assert.equal(dictionaries.zh.installGuideExampleLabel, '示例画面');
  assert.equal(dictionaries.zh.installStepKicker, '步骤 {count}');
  assert.equal(dictionaries.hi.installGuideSettingsButton, '📱 फ़ोन पर ऐप की तरह इंस्टॉल करें');
  assert.equal(dictionaries.fr.installGuideLaterButton, 'Plus tard');
  assert.equal(dictionaries.fr.installStepKicker, 'ÉTAPE {count}');
  assert.equal(dictionaries.ko.registerHint, '빠른 등록');
  assert.equal(dictionaries.ko.memberListHint, '검색 및 상세');
  assert.equal(dictionaries.en.registerHint, 'Quick add');
  assert.equal(dictionaries.en.memberListHint, 'Search and details');
  assert.match(page, /if \(installSteps && !installSteps\.hidden\) renderInstallGuideStep\(\)/);
  assert.match(page, /\.install-guide-intro\[hidden\],\s*\.install-guide-step\[hidden\]\s*\{[^}]*display:\s*none;/);
  assert.equal(page.includes('① 아래 공유 버튼을 눌러주세요.'), false);
});

test('a missing locale key falls back to English before Korean', () => {
  const value = lookup(dictionaries, 'es', 'cancelPendingNote');
  assert.equal(value, dictionaries.en.cancelPendingNote);
  assert.notEqual(value, dictionaries.ko.cancelPendingNote);
});

test('every locale has the new password rule messages', () => {
  const keys = [
    'authPasswordPlaceholder',
    'authPasswordLoginPlaceholder',
    'authPasswordTooShort',
    'authPasswordTooLong',
    'authPasswordNeedLetterNumber',
    'authPasswordTooCommon',
    'authPasswordContainsEmail',
    'newPasswordPrompt'
  ];
  for (const language of Object.keys(dictionaries)) {
    for (const key of keys) {
      assert.equal(typeof dictionaries[language][key], 'string', `${language}.${key}`);
      assert.notEqual(dictionaries[language][key], '', `${language}.${key}`);
      if (key !== 'authPasswordLoginPlaceholder') {
        assert.equal(dictionaries[language][key].includes('6'), false, `${language}.${key}`);
      }
    }
  }
});

test('phone placeholders follow the language', () => {
  assert.equal(dictionaries.ko.phonePlaceholder, '010-0000-0000');
  assert.equal(dictionaries.en.phonePlaceholder, '555-010-1234');
  assert.notEqual(dictionaries.es.phonePlaceholder, dictionaries.ko.phonePlaceholder);
  assert.notEqual(dictionaries.zh.authPhonePlaceholder, dictionaries.ko.authPhonePlaceholder);
  assert.match(page, /id="authGymPhone"[^>]*data-i18n-placeholder="authPhonePlaceholder"/);
  assert.match(page, /id="phone"[^>]*data-i18n-placeholder="phonePlaceholder"/);
  assert.match(page, /id="editPhone"[^>]*data-i18n-placeholder="phonePlaceholder"/);
});

test('signup consent strings exist in every language', () => {
  const consentKeys = addedKeys.filter((key) => key.startsWith('consent') || key.endsWith('Link') || key === 'legalNavLabel');
  for (const language of Object.keys(dictionaries)) {
    for (const key of consentKeys) {
      const value = dictionaries[language][key];
      assert.equal(typeof value, 'string', `${language}.${key}`);
      assert.notEqual(value, '', `${language}.${key}`);
      if (language !== 'ko') assert.doesNotMatch(value, /[가-힣]/, `${language}.${key}`);
    }
  }
  assert.equal(dictionaries.ko.privacyPolicyLink, '개인정보처리방침');
  assert.equal(dictionaries.ko.termsLink, '이용약관');
  assert.match(dictionaries.ko.consentPrivacySummary, /삭제 요청 시까지/);
  assert.match(dictionaries.ko.consentPrivacySummary, /거부하면 계정을 만들 수 없습니다/);
  assert.match(dictionaries.ko.consentTransferSummary, /Google Fonts/);
  assert.match(dictionaries.ko.consentTransferSummary, /jsDelivr/);
  assert.match(dictionaries.ko.consentTransferSummary, /백업 가동 확인 후 표기/);
  assert.match(dictionaries.ko.consentTransferSummary, /국외 이전/);
  assert.equal(dictionaries.ko.consentTransferSummary.includes('자동 삭제됩니다.'), false);
  assert.match(dictionaries.en.consentTransferSummary, /Google Fonts/);
  assert.match(dictionaries.en.consentTransferSummary, /jsDelivr/);
  assert.match(dictionaries.en.consentPrivacySummary, /until you request deletion/);
  assert.match(dictionaries.en.consentTransferSummary, /GitHub/);
  assert.match(dictionaries.en.consentTermsLabel, /Terms of Service/);
  assert.match(page, /id="consentTerms"/);
  assert.match(page, /id="consentPrivacy"/);
  assert.match(page, /id="consentTransfer"/);
  assert.match(page, /data-i18n="consentPrivacySummary"/);
  assert.match(page, /data-i18n="privacyPolicyLink"/);
});

test('dashboard hints and install steps are translated through keys', () => {
  assert.match(page, /data-i18n="registerHint"/);
  assert.match(page, /data-i18n="memberListHint"/);
  assert.match(page, /titleKey: 'installStepIphone1Title'/);
  assert.match(page, /copyKey: 'installStepAndroid3Copy'/);
  assert.match(page, /\$\{t\('mockShare'\)\}/);
  assert.match(page, /\$\{t\('mockInstallButton'\)\}/);
  const mockupStart = page.indexOf('function getInstallMockup');
  const mockupEnd = page.indexOf('function mockReMemberPage');
  assert.equal(/[가-힣]/.test(page.slice(mockupStart, mockupEnd)), false);
});
