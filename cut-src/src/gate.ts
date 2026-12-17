declare global {
  interface Window {
    REMEMBER_CUT?: { cutEnabled?: boolean; isOpen?: () => boolean };
  }
}

/** True only when /js/cut-config.js says the page may open (switch ON, or the preview-only ?demo=1). */
export function cutOpen(): boolean {
  const cfg = window.REMEMBER_CUT;
  if (!cfg || typeof cfg.isOpen !== 'function') return false;
  try { return cfg.isOpen() === true; } catch { return false; }
}

/** True when the page is open only because of the preview demo (switch still OFF). */
export function isPreviewDemo(): boolean {
  const cfg = window.REMEMBER_CUT;
  return !!cfg && cfg.cutEnabled !== true && cutOpen();
}
