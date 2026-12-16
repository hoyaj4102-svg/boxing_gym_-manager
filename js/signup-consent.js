// Required gym-owner signup consents.
// Demo mode does not use this gate. The demo button is separate, and the
// signup form returns before these checks while a demo session is active.
(function (root) {
  function consentComplete(consents) {
    if (!consents) return false;
    return consents.terms === true
      && consents.privacy === true
      && consents.crossBorder === true;
  }

  function authSubmitEnabled(state) {
    const mode = state && state.mode;
    if (mode === 'signup') {
      return state.passwordOk === true && consentComplete(state.consents);
    }
    if (mode === 'recovery') {
      return state.passwordOk === true;
    }
    return true;
  }

  // Auth user metadata only. No email, phone, or other contact fields.
  // A server-side consent record needs a separate approved migration.
  const DEFAULT_POLICY_VERSION = 'privacy-[시행일]';

  function consentMetadata(consent, nowIso, policyVersion) {
    if (!consentComplete(consent)) return null;
    const acceptedAt = typeof nowIso === 'string' ? nowIso : '';
    const version = typeof policyVersion === 'string' && policyVersion ? policyVersion : DEFAULT_POLICY_VERSION;
    return {
      terms: true,
      privacy: true,
      cross_border: true,
      accepted_at: acceptedAt,
      policy_version: version
    };
  }

  root.RememberConsent = {
    consentComplete,
    authSubmitEnabled,
    consentMetadata
  };
})(typeof window !== 'undefined' ? window : globalThis);
