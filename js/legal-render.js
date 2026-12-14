// Fills [data-legal] from REMEMBER_LEGAL and hides data-legal-omit blocks
// whose values are still empty or bracket placeholders. Filling a value
// later shows that block again. The static HTML repeats the config text
// so a page without JavaScript still matches the config.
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

  function isFilled(value) {
    if (typeof value !== 'string') return false;
    const cleaned = value.trim();
    if (!cleaned) return false;
    if (/\[[^\[\]]+\]/.test(cleaned)) return false;
    return true;
  }

  function omitPaths(spec) {
    return String(spec || '').split(',').map((part) => part.trim()).filter(Boolean);
  }

  function shouldShow(config, spec) {
    const paths = omitPaths(spec);
    if (!paths.length) return true;
    for (let i = 0; i < paths.length; i += 1) {
      if (!isFilled(lookup(config, paths[i]))) return false;
    }
    return true;
  }

  function applyLegalPlaceholders(documentRef, source) {
    const config = source || root.REMEMBER_LEGAL;
    if (!documentRef || !config || typeof documentRef.querySelectorAll !== 'function') return;
    const omitNodes = Array.prototype.slice.call(documentRef.querySelectorAll('[data-legal-omit]'));
    omitNodes.sort((a, b) => {
      const depth = (node) => {
        let count = 0;
        let current = node;
        while (current && current.parentElement) {
          count += 1;
          current = current.parentElement;
        }
        return count;
      };
      return depth(b) - depth(a);
    });
    for (let i = 0; i < omitNodes.length; i += 1) {
      omitNodes[i].hidden = !shouldShow(config, omitNodes[i].getAttribute('data-legal-omit'));
    }
    const nodes = documentRef.querySelectorAll('[data-legal]');
    for (let i = 0; i < nodes.length; i += 1) {
      const value = lookup(config, nodes[i].getAttribute('data-legal'));
      nodes[i].textContent = isFilled(value) ? value : '';
    }
  }

  function findInnermostOmit(html) {
    const marker = 'data-legal-omit="';
    let from = 0;
    let chosen = null;
    while (from < html.length) {
      const at = html.indexOf(marker, from);
      if (at < 0) break;
      const tagStart = html.lastIndexOf('<', at);
      const tagMatch = html.slice(tagStart).match(/^<([a-zA-Z0-9]+)\b/);
      if (!tagMatch) {
        from = at + marker.length;
        continue;
      }
      const tag = tagMatch[1];
      const specMatch = html.slice(at).match(/^data-legal-omit="([^"]+)"/);
      const spec = specMatch ? specMatch[1] : '';
      let depth = 0;
      let i = tagStart;
      let end = -1;
      while (i < html.length) {
        const nextOpen = html.indexOf('<' + tag, i);
        const nextClose = html.indexOf('</' + tag + '>', i);
        if (nextClose < 0) break;
        const opens = nextOpen !== -1 && nextOpen < nextClose && /^<[a-zA-Z0-9]+\b/.test(html.slice(nextOpen));
        if (opens && html.slice(nextOpen).match(new RegExp('^<' + tag + '\\b'))) {
          depth += 1;
          i = nextOpen + tag.length + 1;
          continue;
        }
        depth -= 1;
        if (depth === 0) {
          end = nextClose + tag.length + 3;
          break;
        }
        i = nextClose + tag.length + 3;
      }
      if (end > tagStart) {
        const body = html.slice(tagStart, end);
        const count = body.split(marker).length - 1;
        if (count === 1) {
          chosen = { start: tagStart, end, spec };
          break;
        }
      }
      from = at + marker.length;
    }
    return chosen;
  }

  // String renderer used by tests. Innermost data-legal-omit elements are
  // removed when their value is still a placeholder, then the next layer.
  function renderMarkup(html, source) {
    const config = source || root.REMEMBER_LEGAL;
    let output = String(html || '');
    let guard = 0;
    while (guard < 500) {
      const found = findInnermostOmit(output);
      if (!found) break;
      const full = output.slice(found.start, found.end);
      const show = shouldShow(config, found.spec);
      const replacement = show ? full.replace(/\sdata-legal-omit="[^"]+"/, '') : '';
      output = output.slice(0, found.start) + replacement + output.slice(found.end);
      guard += 1;
    }
    output = output.replace(/<span\b[^>]*\sdata-legal="([^"]+)"[^>]*>[^<]*<\/span>/g, (full, path) => {
      const value = lookup(config, path);
      if (!isFilled(value)) return '';
      return full.replace(/>[^<]*</, `>${value}<`);
    });
    return output;
  }

  root.RememberLegalRender = {
    lookup,
    isFilled,
    shouldShow,
    applyLegalPlaceholders,
    renderMarkup
  };

  if (typeof document !== 'undefined') {
    const run = function () {
      applyLegalPlaceholders(document, root.REMEMBER_LEGAL);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
  }
})(typeof window !== 'undefined' ? window : globalThis);
