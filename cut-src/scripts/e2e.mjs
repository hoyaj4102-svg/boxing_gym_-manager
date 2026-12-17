import { chromium } from 'playwright-core';
import fs from 'node:fs';

// Runs against the RM repo served by scripts/serve-rm.mjs (PORT, default 4180).
// Chrome maps the hostnames below to 127.0.0.1 so the /cut/ page sees a real
// *.vercel.app preview host (demo allowed) and a production host (demo refused).
// No request leaves this machine.
const PORT = Number(process.env.PORT || 4180);
const PREVIEW = 'https://cut-preview-demo.vercel.app:' + PORT;
const PROD = 'https://boxing-gym-manager.vercel.app:' + PORT;
const BASE = PREVIEW + '/cut';
const SHOTS = process.env.SHOTS || '/workspace/cto/screens/dec219';
const ICON = new URL('../public/icon.svg', import.meta.url).pathname;
fs.mkdirSync(SHOTS, { recursive: true });
const errors = [];
const log = (m) => console.log('OK  ' + m);
const fail = (m) => { throw new Error('FAIL ' + m); };
const expect = (cond, m) => { if (!cond) fail(m); log(m); };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP *.vercel.app 127.0.0.1'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul', ignoreHTTPSErrors: true });
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
const shot = async (name) => { await page.waitForTimeout(350); await page.screenshot({ path: SHOTS + '/' + name }); log('screenshot ' + name); };
const scrollTo = async (sel) => { await page.locator(sel).first().scrollIntoViewIfNeeded(); };
const scrollTop = async () => { await page.evaluate(() => document.querySelector('.content')?.scrollTo(0, 0)); };
const tid = (id) => page.locator('[data-testid="' + id + '"]');
const atHome = () => page.waitForURL((u) => u.pathname === '/cut' || u.pathname === '/cut/');
const stored = () => page.evaluate(() => localStorage.getItem('rm:fight-cut:v1'));

try {
  // 0) 스위치 OFF: 운영 주소는 ?demo=1 이어도 닫힘, 미리보기 주소도 demo 없으면 닫힘
  await page.goto(PROD + '/cut/?demo=1');
  expect(await tid('cut-disabled').isVisible() && (await tid('cut-disabled').innerText()).includes('기능이 닫혀 있습니다'), '스위치 OFF: 운영 호스트는 ?demo=1 이어도 「기능이 닫혀 있습니다」');
  expect(await page.locator('#root').isHidden() && (await page.locator('#root').innerHTML()) === '', '스위치 OFF: 앱이 마운트되지 않음');
  expect(await stored() === null, '스위치 OFF: localStorage에 아무것도 쓰지 않음');
  await page.goto(PROD + '/cut/progress?demo=1');
  expect(await tid('cut-disabled').isVisible(), '스위치 OFF: 운영 호스트 하위 경로(/cut/progress)도 닫힘');
  await shot('01-closed-prod-host.png');
  await page.goto(PREVIEW + '/cut/');
  expect(await tid('cut-disabled').isVisible(), '스위치 OFF: 미리보기 호스트도 ?demo=1 없으면 닫힘');
  expect(await page.evaluate(() => !document.querySelector('link[rel=manifest]') && typeof window.REMEMBER_CUT === 'object' && window.REMEMBER_CUT.cutEnabled === false), '/cut/: manifest 링크 없음, cutEnabled=false');
  expect(await page.evaluate(() => !window.Sentry && !document.querySelector('script[src*="sentry"],script[src*="_vercel/insights"]')), '/cut/: Sentry·Analytics 미로드');
  await shot('02-closed-preview-no-demo.png');

  // 1) 미리보기 ?demo=1 → 나이 확인부터
  await page.goto(PREVIEW + '/cut/?demo=1');
  await page.waitForURL('**/cut/age');
  expect(await tid('demo-banner').isVisible(), '미리보기 demo: 배너 표시');
  expect(await tid('age-check-submit').isDisabled(), '나이 확인: 나이 입력 전 확인 버튼 비활성 (기본값 없음)');
  await shot('03-age-check.png');
  // 1-1) 만 16세 → 차단
  await tid('age-check-input').fill('16');
  await tid('age-check-submit').click();
  expect(await tid('minor-block').isVisible(), '미성년자: 16세 입력 → 차단 화면');
  expect(await tid('disclaimer-minor').first().isVisible(), '미성년자: 차단 화면 면책에 18세 미만 문구');
  await shot('04-minor-block.png');
  for (const path of ['/', '/welcome', '/onboarding', '/progress', '/refuel', '/calculator', '/log-meal']) {
    await page.goto(BASE + path);
    await page.waitForURL('**/cut/age');
    if (!(await tid('minor-block').isVisible())) fail('미성년자: ' + path + ' 접근 시 차단 화면이 아님');
  }
  log('미성년자: 모든 화면(오늘·온보딩·추이·리커버리·계산기·식사) → 차단 화면으로 이동');
  expect(JSON.parse(await stored()).plan === null, '미성년자: 플랜 미생성');
  // 1-2) 데이터 안내 + 삭제
  await tid('minor-data-link').click();
  await page.waitForURL('**/cut/data');
  expect(await tid('data-notice').isVisible(), '데이터 안내: 저장 항목·이 기기에만 저장·삭제·카톡 공유 안내 표시');
  const notice = await tid('data-notice').innerText();
  expect(['이 휴대폰 브라우저', '카카오톡', '삭제', 'rm:fight-cut:v1'].every((w) => notice.includes(w)), '데이터 안내: 필수 문구 포함');
  await shot('05-data-notice.png');
  await tid('delete-all').click();
  await tid('delete-all-confirm').click();
  await page.waitForURL('**/cut/age');
  expect(await stored() === null && await tid('age-check').isVisible(), '데이터 삭제: 저장소 키 제거 → 나이 확인으로');
  // 1-3) 성인 → 웰컴
  await tid('age-check-input').fill('27');
  await tid('age-check-submit').click();
  await page.waitForURL('**/cut/welcome');
  expect(await tid('sample-btn').isVisible() && await tid('data-notice-compact').isVisible(), '성인: 웰컴 화면 + 데이터 안내 요약');
  await shot('06-welcome.png');

  // 2) 온보딩 — 당일 계체 + 무리한 감량 → 안전 경고
  await tid('start-onboarding').click();
  await page.waitForURL('**/onboarding');
  await tid('sport-bjj').click();
  await tid('weigh-sameDay').click();
  await tid('current-kg').fill('74');
  await tid('class-70').click();
  await tid('weigh-at').fill(plus(5) + 'T09:00');
  expect(await tid('safety-warning').locator('.warn.danger').count() > 0, '온보딩: 당일 계체 5일 내 5.4% 감량 → 위험 경고 배너');
  // 안전한 조건으로 수정: 복싱, 전일 계체, 10일 후, 66 → 63.5
  await tid('sport-boxing').click();
  await tid('weigh-dayBefore').click();
  await tid('current-kg').fill('66');
  await tid('class-63.5').click();
  await tid('weigh-at').fill(plus(17) + 'T10:00');
  await tid('height').fill('174');
  await tid('age').fill('');
  expect((await tid('start-plan').innerText()).includes('나이'), '온보딩: 나이 비우면 시작 불가 (나이 필수)');
  await tid('age').fill('17');
  expect(await tid('age-minor-warning').isVisible() && await tid('start-plan').isDisabled(), '온보딩: 17세 입력 → 미성년자 경고 + 시작 불가');
  await tid('age').fill('27');
  expect(await tid('ob-result').isVisible(), '온보딩: BMR/TDEE/목표 kcal 로드맵 카드 표시');
  const kcal = Number((await tid('target-kcal').innerText()).replace(/,/g, ''));
  expect(kcal > 1500 && kcal < 3500, '온보딩: 목표 칼로리 산출 ' + kcal + ' kcal');
  expect(await tid('start-plan').isDisabled(), '온보딩: 면책 동의 전 시작 버튼 비활성');
  await scrollTop();
  await shot('07-onboarding.png');
  await scrollTo('[data-testid="ob-result"]');
  await shot('08-onboarding-result.png');
  await tid('agree').locator('input').check();
  await tid('start-plan').click();
  await atHome();
  expect((await tid('dday').innerText()).startsWith('D-17'), '온보딩 완료 → 대시보드 D-17');

  // 3) 샘플 선수로 전환해 전체 흐름 검증
  await tid('edit-plan').click();
  await page.waitForURL('**/onboarding');
  await tid('sample-btn').click();
  await atHome();
  expect((await tid('dday').innerText()).includes('D-6 · 시합 주간'), '샘플 선수: D-6 · 시합 주간');
  const waterBefore = await tid('bar-water').locator('.bar-sub').innerText();
  await tid('water-250').click(); await tid('water-500').click();
  const waterAfter = await tid('bar-water').locator('.bar-sub').innerText();
  expect(waterBefore.startsWith('1,000') && waterAfter.startsWith('1,750'), '대시보드: 물 +250/+500 → ' + waterAfter);
  await tid('weight-quick').click();
  await tid('modal-am').click();
  await tid('modal-kg').fill('65.1');
  await tid('modal-save').click();
  expect((await tid('w-am-val').innerText()).includes('65.1'), '대시보드: 체중 빠른 입력 65.1kg 저장');
  const pace = await tid('pace-badge').innerText();
  expect(['빠름', '적정', '지연'].includes(pace), '대시보드: 페이스 배지 = ' + pace);
  await tid('w-pm-input').fill('65.8'); await tid('w-pm-save').click();
  expect((await tid('w-pm-val').innerText()).includes('65.8'), '대시보드: 취침 전 인라인 체중 입력');
  await page.reload();
  expect((await tid('bar-water').locator('.bar-sub').innerText()).startsWith('1,750') && (await tid('w-am-val').innerText()).includes('65.1'), '새로고침 후 수분·체중 localStorage 유지');
  // 주간 바 날짜 전환
  await tid('day-' + plus(3)).click();
  expect(await tid('sel-note').isVisible(), '주간 날짜 바: 다른 날짜 목표 보기 전환');
  await page.locator('.sel-note .link').click();
  await scrollTop();
  await shot('09-today.png');


  // 3-1) 관장님께 공유 (오늘 감량 리포트 미리보기 · 복사)
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await tid('share-open').click();
  expect(await tid('share-modal').isVisible(), '공유: 모달 열림');
  const report = await tid('share-text').innerText();
  console.log('--- 공유 리포트 ---\n' + report + '\n-------------------');
  const need = ['[시합 감량 케어]', '종목: 복싱 · 라이트웰터 63.5kg · 전일 계체', '계체: D-6 · 시합 주간', '오늘 체중(아침): 65.1kg', '계획 체중: 64.8kg (차이 +0.3kg)', '페이스: 적정', '남은 감량: 1.6kg', '칼로리:', '수분: 1.75 /'];
  const miss = need.filter((n) => !report.includes(n));
  expect(miss.length === 0, '공유: 리포트에 종목·체급·계체 유형, D-day·계체 일시, 체중/계획/차이/페이스, 남은 감량, 칼로리·수분 포함' + (miss.length ? ' (누락: ' + miss.join(', ') + ')' : ''));
  const hasShare = await page.evaluate(() => typeof navigator.share === 'function');
  expect((await tid('share-native').count() > 0) === hasShare, '공유: 공유하기 버튼은 navigator.share 지원 시에만 표시 (지원=' + hasShare + ')');
  await shot('10-today-share.png');
  await tid('share-copy').click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.trim() === report.trim(), '공유: 클립보드에 리포트 텍스트 복사됨');
  expect((await tid('share-copy').innerText()).includes('복사됨'), '공유: 복사 버튼 상태 「복사됨」');
  expect((await tid('toast').innerText()).includes('복사했어요'), '공유: 복사 성공 토스트 표시');
  await tid('share-close').click();
  expect(await tid('share-modal').count() === 0, '공유: 모달 닫힘');

  // 4) 식사 기록 (AI 아님)
  await tid('qa-meal').click();
  await page.waitForURL('**/log-meal');
  const mealHead = await page.locator('.page-head h1').innerText();
  expect(mealHead === '식사 기록' && !(await page.content()).includes('AI 식사'), '식사: 제목 「식사 기록」, 「AI 식사 기록」 문구 없음');
  await tid('slot-점심').click();
  await tid('meal-text').fill('편의점 닭가슴살 1팩, 햇반 반 공기, 삶은 계란 2개');
  await tid('analyze-btn').click();
  const names = await page.locator('[data-testid=meal-item] .item-name').evaluateAll((els) => els.map((e) => e.value));
  expect(names.join('|') === '닭가슴살|흰쌀밥|삶은 계란', '식사 분석: 3개 항목 인식 (' + names.join(', ') + ')');
  expect(await tid('edit-1-kcal').inputValue() === '158', '식사 분석: 햇반 반 공기 = 158 kcal');
  expect(await tid('edit-2-kcal').inputValue() === '150', '식사 분석: 계란 2개 = 150 kcal');
  await tid('mult-0-1.5').click();
  expect(await tid('edit-0-kcal').inputValue() === '165', '식사 분석: 닭가슴살 1.5배 = 165 kcal');
  await tid('edit-2-protein').fill('13');
  expect(await tid('edit-2-protein').inputValue() === '13', '식사 분석: 수치 직접 수정');
  await tid('photo-album').setInputFiles(ICON);
  expect(await tid('photo-preview').isVisible(), '사진 업로드: 미리보기 + 추정 후보 표시');
  await tid('suggest-salad').click();
  expect(await page.locator('[data-testid=meal-item]').count() === 4, '사진 추정 후보 원탭 추가');
  await scrollTo('[data-testid="analysis"]');
  await shot('11-meal.png');
  await tid('save-fav').click();
  await tid('save-meal').click();
  expect(await page.locator('[data-testid=today-meal]').count() === 2, '식사 저장: 오늘 기록에 반영');
  await tid('meal-text').fill('순대국밥 반 그릇');
  await tid('analyze-btn').click();
  expect(await tid('edit-0-kcal').inputValue() === '350', '식사 분석: 순대국밥 반 그릇 = 350 kcal');
  await page.locator('[data-testid=analysis] .link').first().click();
  await page.locator('[data-testid=fav-item] .btn').first().click();
  expect(await page.locator('[data-testid=today-meal]').count() === 3, '즐겨찾기 원탭 기록');
  await page.locator('[data-testid=recent-item] .btn').first().click();
  expect(await page.locator('[data-testid=today-meal]').count() === 4, '최근 식사 다시 기록');

  // 5) 감량 추이 + 계산기
  await tid('tab-progress').click();
  await page.waitForURL('**/progress');
  expect(await page.locator('[data-testid=weight-chart] circle').count() >= 14, '추이: 계획 vs 실제 SVG 차트 (' + await page.locator('[data-testid=weight-chart] circle').count() + '개 기록점)');
  await page.locator('[data-testid=weight-chart] circle').nth(3).click({ force: true });
  expect(await tid('chart-info').isVisible(), '추이: 차트 포인트 탭 상세');
  await tid('chk-6-0').check();
  expect(await tid('chk-6-0').isChecked(), '시합 주간 체크리스트 체크');
  await tid('water-loading').check();
  expect(await tid('fight-week').innerText().then((t) => t.includes('80 mL')), '전일 계체 수분 로딩 옵션 → 가이드 반영');
  await tid('water-loading').uncheck();
  await scrollTop();
  await shot('12-progress.png');
  await scrollTo('[data-testid="fight-week"]');
  await shot('13-progress-fightweek.png');
  await tid('to-calculator').click();
  await page.waitForURL('**/calculator');
  await tid('calc-cur').fill('72'); await tid('calc-target').fill('67');
  await tid('calc-date').fill(plus(35));
  expect((await tid('calc-dday').innerText()) === 'D-35', '무료 계산기: D-day 계산');
  const diff = await tid('calc-difficulty').innerText();
  expect(diff.length > 0, '무료 계산기: 난이도 = ' + diff);
  await scrollTop();
  await shot('14-calculator.png');

  // 6) 리커버리
  await tid('tab-refuel').click();
  await page.waitForURL('**/refuel');
  await tid('preset-20').click();
  await tid('refuel-lost').fill('2.5');
  const rows20 = await page.locator('[data-testid=refuel-row]').count();
  expect(rows20 >= 10, '리커버리: 전일 20시간 → 1시간 단위 ' + rows20 + '구간');
  expect((await tid('refuel-total').innerText()).includes('3.1~3.8'), '리커버리: 감량분 125~150% 보충 목표 (' + await tid('refuel-total').innerText() + ')');
  expect(await tid('disclaimer').first().isVisible(), '리커버리: 면책 배너 표시');
  await scrollTop();
  await shot('15-refuel.png');
  await tid('preset-2').click();
  const rows2 = await page.locator('[data-testid=refuel-row]').count();
  expect(rows2 >= 2 && (await page.locator('.tl-time').first().innerText()) === '계체 직후', '리커버리: 당일 2시간 → 30분 분할 ' + rows2 + '구간');

  // 7) 당일 계체 플랜에서 막판 탈수 차단 확인
  await page.goto(BASE + '/onboarding');
  await tid('sport-bjj').click(); await tid('weigh-sameDay').click();
  await tid('current-kg').fill('72'); await tid('class-70').click();
  await tid('weigh-at').fill(plus(20) + 'T09:00');
  await tid('agree').locator('input').check();
  await tid('start-plan').click();
  await atHome();
  await tid('tab-progress').click();
  expect(await tid('sameday-block').isVisible() && (await tid('water-loading').count()) === 0, '당일 계체: 수분 로딩 옵션 숨김 + 차단 안내');
  await tid('fw-2').click();
  const fwText = await tid('fight-week').innerText();
  expect(!fwText.includes('kg당 20 mL') && fwText.includes('갈증을 참지 않기'), '당일 계체: D-2 가이드에 탈수 플랜 없음');
  await scrollTo('[data-testid="sameday-block"]');
  await shot('16-progress-sameday.png');

  // 8) 데스크톱 프레임 확인
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto(BASE + '/');
  await atHome();
  const fw = await page.locator('.frame').evaluate((e) => e.getBoundingClientRect().width);
  expect(fw <= 430, '데스크톱: 430px 중앙 모바일 프레임 (' + fw + 'px)');
  await page.screenshot({ path: SHOTS + '/17-desktop-frame.png' });

  expect(errors.length === 0, '콘솔 에러 0건');
  console.log('\nALL PASSED');
} catch (e) {
  console.error(String(e));
  console.error('console errors:', JSON.stringify(errors));
  await page.screenshot({ path: SHOTS + '/_failure.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
