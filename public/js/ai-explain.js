/**
 * ai-explain.js — Zero-backend "Select Text to Ask AI & Copy" floating toolbar
 */
(function () {
  'use strict';

  if (window.__aiExplainInitialized) return;
  window.__aiExplainInitialized = true;

  var TOOLBAR_ID = 'ai-explain-toolbar';
  var STYLE_ID = 'ai-explain-styles';
  var copyResetTimer = null;
  var lastSelectedText = '';
  var lastContextText = '';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = [
      '#' + TOOLBAR_ID + ' {',
      '  position: fixed;',
      '  z-index: 99999;',
      '  display: none;',
      '  align-items: center;',
      '  gap: 4px;',
      '  max-width: calc(100vw - 24px);',
      '  padding: 5px 6px;',
      '  border-radius: 9999px;',
      '  background: rgba(15, 17, 23, 0.96);',
      '  border: 1px solid rgba(255, 255, 255, 0.14);',
      '  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 2px 8px rgba(0, 0, 0, 0.25);',
      '  backdrop-filter: blur(12px);',
      '  -webkit-backdrop-filter: blur(12px);',
      '  font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
      '  user-select: none;',
      '  -webkit-user-select: none;',
      '  transition: opacity 0.14s ease, transform 0.14s ease;',
      '}',
      '#' + TOOLBAR_ID + '.visible {',
      '  display: inline-flex;',
      '  animation: aiExplainPop 0.14s ease-out;',
      '}',
      '@keyframes aiExplainPop {',
      '  from { opacity: 0; transform: translateY(4px) scale(0.96); }',
      '  to { opacity: 1; transform: translateY(0) scale(1); }',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn {',
      '  appearance: none;',
      '  border: none;',
      '  background: transparent;',
      '  color: #e2e8f0;',
      '  font-size: 12.5px;',
      '  font-weight: 600;',
      '  line-height: 1;',
      '  padding: 7px 11px;',
      '  border-radius: 9999px;',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  white-space: nowrap;',
      '  transition: background 0.15s ease, color 0.15s ease, transform 0.1s ease;',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn:hover {',
      '  background: rgba(255, 255, 255, 0.1);',
      '  color: #ffffff;',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn:active {',
      '  transform: scale(0.96);',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn.primary {',
      '  background: #2563eb;',
      '  color: #ffffff;',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn.primary:hover {',
      '  background: #1d4ed8;',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn.copied {',
      '  background: rgba(16, 185, 129, 0.2);',
      '  color: #34d399;',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn.close {',
      '  padding: 7px 9px;',
      '  color: #94a3b8;',
      '  font-size: 14px;',
      '}',
      '#' + TOOLBAR_ID + ' .ai-exp-btn.close:hover {',
      '  color: #f8fafc;',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' {',
      '  background: rgba(255, 255, 255, 0.97);',
      '  border: 1px solid rgba(15, 23, 42, 0.12);',
      '  box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08);',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' .ai-exp-btn {',
      '  color: #1e293b;',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' .ai-exp-btn:hover {',
      '  background: #f1f5f9;',
      '  color: #0f172a;',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' .ai-exp-btn.primary {',
      '  background: #2563eb;',
      '  color: #ffffff;',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' .ai-exp-btn.primary:hover {',
      '  background: #1d4ed8;',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' .ai-exp-btn.copied {',
      '  background: rgba(16, 185, 129, 0.14);',
      '  color: #059669;',
      '}',
      '[data-theme="light"] #' + TOOLBAR_ID + ' .ai-exp-btn.close {',
      '  color: #64748b;',
      '}',
      '@media (prefers-color-scheme: light) {',
      '  :root:not([data-theme="dark"]) #' + TOOLBAR_ID + ' {',
      '    background: rgba(255, 255, 255, 0.97);',
      '    border: 1px solid rgba(15, 23, 42, 0.12);',
      '    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.14), 0 2px 6px rgba(15, 23, 42, 0.08);',
      '  }',
      '  :root:not([data-theme="dark"]) #' + TOOLBAR_ID + ' .ai-exp-btn {',
      '    color: #1e293b;',
      '  }',
      '  :root:not([data-theme="dark"]) #' + TOOLBAR_ID + ' .ai-exp-btn:hover {',
      '    background: #f1f5f9;',
      '    color: #0f172a;',
      '  }',
      '  :root:not([data-theme="dark"]) #' + TOOLBAR_ID + ' .ai-exp-btn.primary {',
      '    background: #2563eb;',
      '    color: #ffffff;',
      '  }',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function isEditableNode(node) {
    if (!node) return false;
    var el = node.nodeType === 3 ? node.parentElement : node;
    while (el && el !== document.body) {
      var tag = (el.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (el.isContentEditable) return true;
      el = el.parentElement;
    }
    return false;
  }

  function getContextText(node) {
    var el = node && node.nodeType === 3 ? node.parentElement : node;
    while (el && el !== document.body) {
      var tag = (el.tagName || '').toUpperCase();
      if (/^(P|LI|TD|TH|BLOCKQUOTE|PRE|ARTICLE|SECTION|DIV)$/.test(tag)) {
        var text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text.length >= 20) {
          return text.slice(0, 450);
        }
      }
      el = el.parentElement;
    }
    return '';
  }

  function buildPrompt(selectedText, contextText) {
    var cleanSel = selectedText.replace(/\s+/g, ' ').trim().slice(0, 500);
    var parts = [
      'Page: ' + (document.title || 'Web Page'),
      'URL: ' + window.location.href
    ];
    if (contextText && contextText !== cleanSel) {
      parts.push('Context: ' + contextText);
    }
    parts.push('Selected text: "' + cleanSel + '"');
    parts.push('Explain this clearly in simple, easy-to-understand terms with a short practical example if helpful. Keep it concise.');
    return parts.join('\n\n');
  }

  function copyFallback(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (_) {}
    document.body.removeChild(ta);
  }

  function createToolbar() {
    var existing = document.getElementById(TOOLBAR_ID);
    if (existing) return existing;

    injectStyles();

    var bar = document.createElement('div');
    bar.id = TOOLBAR_ID;
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Ask AI or copy selected text');

    bar.addEventListener('mousedown', function (e) {
      e.preventDefault();
    });

    var chatgptBtn = document.createElement('button');
    chatgptBtn.type = 'button';
    chatgptBtn.className = 'ai-exp-btn primary';
    chatgptBtn.textContent = '✨ ChatGPT';
    chatgptBtn.addEventListener('click', function () {
      if (!lastSelectedText) return;
      var q = encodeURIComponent(buildPrompt(lastSelectedText, lastContextText));
      window.open('https://chatgpt.com/?q=' + q, '_blank', 'noopener,noreferrer');
    });

    var claudeBtn = document.createElement('button');
    claudeBtn.type = 'button';
    claudeBtn.className = 'ai-exp-btn';
    claudeBtn.textContent = 'Claude';
    claudeBtn.addEventListener('click', function () {
      if (!lastSelectedText) return;
      var q = encodeURIComponent(buildPrompt(lastSelectedText, lastContextText));
      window.open('https://claude.ai/new?q=' + q, '_blank', 'noopener,noreferrer');
    });

    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'ai-exp-btn';
    copyBtn.textContent = '📋 Copy';
    copyBtn.addEventListener('click', function () {
      if (!lastSelectedText) return;
      var done = function () {
        copyBtn.textContent = '✓ Copied';
        copyBtn.classList.add('copied');
        clearTimeout(copyResetTimer);
        copyResetTimer = setTimeout(function () {
          copyBtn.textContent = '📋 Copy';
          copyBtn.classList.remove('copied');
          hideToolbar();
        }, 1200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(lastSelectedText).then(done).catch(function () {
          copyFallback(lastSelectedText);
          done();
        });
      } else {
        copyFallback(lastSelectedText);
        done();
      }
    });

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ai-exp-btn close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function () {
      hideToolbar();
      var sel = window.getSelection();
      if (sel && sel.removeAllRanges) sel.removeAllRanges();
    });

    bar.appendChild(chatgptBtn);
    bar.appendChild(claudeBtn);
    bar.appendChild(copyBtn);
    bar.appendChild(closeBtn);
    document.body.appendChild(bar);
    return bar;
  }

  function hideToolbar() {
    var bar = document.getElementById(TOOLBAR_ID);
    if (bar) bar.classList.remove('visible');
  }

  function isTouchViewport() {
    return (
      window.innerWidth <= 768 ||
      (window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  }

  function positionToolbar(rect) {
    var bar = createToolbar();
    bar.style.visibility = 'hidden';
    bar.classList.add('visible');

    var barW = bar.offsetWidth || 260;
    var barH = bar.offsetHeight || 40;
    var pad = 12;
    var isMobile = isTouchViewport();
    var bottomSafe = isMobile ? 84 : pad;
    var top;

    if (isMobile) {
      // On mobile, native Copy/Share/Select All menu appears ABOVE the selection.
      // Place our pill BELOW the selection (with room for drag handles) so it never gets covered.
      top = rect.bottom + 24;
      if (top + barH > window.innerHeight - bottomSafe) {
        top = window.innerHeight - bottomSafe - barH;
      }
      if (top < 64) {
        top = 64;
      }
    } else {
      top = rect.top - barH - 10;
      if (top < 12) {
        top = rect.bottom + 10;
      }
      if (top + barH > window.innerHeight - pad) {
        top = Math.max(pad, window.innerHeight - barH - pad);
      }
    }

    var left = rect.left + (rect.width / 2) - (barW / 2);
    left = Math.max(pad, Math.min(left, window.innerWidth - barW - pad));

    bar.style.top = Math.round(top) + 'px';
    bar.style.left = Math.round(left) + 'px';
    bar.style.visibility = 'visible';
  }

  function handleSelection() {
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideToolbar();
      return;
    }

    if (isEditableNode(sel.anchorNode) || isEditableNode(sel.focusNode)) {
      hideToolbar();
      return;
    }

    var text = sel.toString().trim();
    if (text.length < 3) {
      hideToolbar();
      return;
    }

    var range = sel.getRangeAt(0);
    var rect = range.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      hideToolbar();
      return;
    }

    lastSelectedText = text;
    lastContextText = getContextText(sel.anchorNode);
    positionToolbar(rect);
  }

  document.addEventListener('mouseup', function (e) {
    var bar = document.getElementById(TOOLBAR_ID);
    if (bar && bar.contains(e.target)) return;
    setTimeout(handleSelection, 10);
  });

  document.addEventListener('touchend', function (e) {
    var bar = document.getElementById(TOOLBAR_ID);
    if (bar && bar.contains(e.target)) return;
    setTimeout(handleSelection, 25);
  });

  document.addEventListener('mousedown', function (e) {
    var bar = document.getElementById(TOOLBAR_ID);
    if (bar && !bar.contains(e.target)) {
      hideToolbar();
    }
  });

  var selectionTimer = null;
  document.addEventListener('selectionchange', function () {
    if (!isTouchViewport()) return;
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(handleSelection, 160);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hideToolbar();
  });
})();
