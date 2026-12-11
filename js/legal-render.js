// Fills [data-legal] from REMEMBER_LEGAL. Static text in the HTML is the
// no-JavaScript fallback and must match the config.
(function (root) {
  function lookup(source, path) {
    const parts = String(path || '').split('.');
    let value = source;
    for (let i = 0; i < parts.length; i += 1) {
      if (value == null || typeof value !== 'object') return undefined;
      value = value[parts[i]];
    }
    return value;
  }

  function applyLegalPlaceholders(documentRef, source) {
    const config = source || root.REMEMBER_LEGAL;
    if (!documentRef || !config || typeof documentRef.querySelectorAll !== 'function') return;
    const nodes = documentRef.querySelectorAll('[data-legal]');
    for (let i = 0; i < nodes.length; i += 1) {
      const value = lookup(config, nodes[i].getAttribute('data-legal'));
      if (typeof value === 'string' && value.length > 0) nodes[i].textContent = value;
    }
  }

  root.RememberLegalRender = {
    lookup,
    applyLegalPlaceholders
  };

  if (typeof document !== 'undefined') {
    const run = function () {
      applyLegalPlaceholders(document, root.REMEMBER_LEGAL);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
  }
})(typeof window !== 'undefined' ? window : globalThis);
