// Auth bot-defense settings.
// turnstileEnabled stays false until a Founder approves Cloudflare Turnstile.
// The site key is public, but it is intentionally empty here so no key is
// committed. Set both in a later approved change, and turn on Supabase Auth
// captcha in the same step. With either side off, login stays as it is today.
window.SWEAT_MANAGER_AUTH = {
  turnstileEnabled: false,
  turnstileSiteKey: ''
};
