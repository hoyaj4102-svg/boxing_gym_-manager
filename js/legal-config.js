// Public business and cross-border placeholders for the privacy policy and terms.
// Fill the bracketed values here. privacy/index.html and terms/index.html repeat
// the same text so the pages still show it without JavaScript. The legal-page
// test fails if those copies drift.
(function (root) {
  root.REMEMBER_LEGAL = {
    businessName: '[사업자 상호]',
    representative: '[대표자]',
    businessRegistrationNumber: '[사업자등록번호]',
    address: '[주소]',
    contact: 'Hoyaj4102@gmail.com',
    privacyOfficer: '[개인정보 보호책임자 성명·연락처]',
    effectiveDate: '[시행일]',
    // Bump this when the published policy text changes. Keep it aligned with effectiveDate.
    // A server-side consent record needs a separate approved migration. Signup stores
    // this version only in Supabase Auth user metadata, not in a database column.
    policyVersion: 'privacy-[시행일]',
    paymentRetention: '[결제 기록 보유기간]',
    changeNotice: '[변경 고지 방법]',
    supabaseCopyRetention: '[Supabase 사본 보관기간]',
    vercelAnalyticsNotice: '[Vercel Web Analytics 안내]',
    // Not a statement that backups are running. Use the 30-day sentence only after operation is confirmed.
    backupNotice: '[암호화 백업 운영 시: 국외 비공개 저장소(GitHub)에 최대 30일 보관 후 자동 삭제 — 백업 가동 확인 후 표기]',
    transfers: {
      supabase: {
        country: '[이전 국가]',
        timing: '[이전 시기]',
        method: '[이전 방법]',
        retention: '[보유기간]'
      },
      github: {
        country: '[이전 국가]',
        timing: '[이전 시기]'
      },
      vercel: {
        country: '[이전 국가]',
        timing: '[이전 시기]',
        method: '[이전 방법]',
        retention: '[보유기간]'
      },
      sentry: {
        country: '[이전 국가]',
        timing: '[이전 시기]',
        method: '[이전 방법]',
        retention: '[보유기간]'
      },
      googleFonts: {
        country: '[이전 국가]',
        timing: '[이전 시기]',
        method: '[이전 방법]',
        retention: '[보유기간]'
      },
      jsdelivr: {
        country: '[이전 국가]',
        timing: '[이전 시기]',
        method: '[이전 방법]',
        retention: '[보유기간]'
      },
      toss: {
        country: '[이전 국가]',
        timing: '[이전 시기]',
        method: '[이전 방법]',
        retention: '[보유기간]'
      }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
