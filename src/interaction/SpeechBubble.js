import {
  DEFAULT_CHAT_H,
  DEFAULT_CHAT_W,
  MIN_CHAT_H,
  MIN_CHAT_W,
  applyChatThemeVars,
} from '../core/themes.js';

const MARGIN = 12;
const GAP = 14;
const CODE_COLLAPSE_LINES = 12;

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderInlineMarkdown(text) {
  let out = escapeHtml(text);
  out = out.replace(/`([^`]+)`/g, '<code class="bee-bubble__inline-code">$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

/** Lightweight, safe single-pass tokenizer for dark-theme syntax highlighting (zero dependencies). */
function highlightCodeHtml(code, lang = '') {
  const escaped = escapeHtml(code);
  const lower = String(lang || '').toLowerCase();
  const isMarkup = /^(html|xml|svg|htm)$/.test(lower);
  if (isMarkup) {
    return escaped
      .replace(/(&lt;!--[\s\S]*?--&gt;)/g, '<span class="tok-cmt">$1</span>')
      .replace(/(&lt;\/?[a-zA-Z][\w:-]*)/g, '<span class="tok-tag">$1</span>')
      .replace(/(&quot;[^&]*&quot;|&#39;[^&#]*&#39;)/g, '<span class="tok-str">$1</span>');
  }
  const tokenRe = /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|&quot;(?:\\.|[^&])*?&quot;|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|class|extends|new|try|catch|finally|throw|async|await|import|export|from|default|def|elif|lambda|with|as|pass|yield|true|false|null|undefined|None|True|False)\b|\b\d+(?:\.\d+)?\b)/g;
  return escaped.replace(tokenRe, (m) => {
    if (m.startsWith('//') || m.startsWith('#') || m.startsWith('/*')) return `<span class="tok-cmt">${m}</span>`;
    if (m.startsWith('&quot;') || m.startsWith("'") || m.startsWith('`')) return `<span class="tok-str">${m}</span>`;
    if (/^\d/.test(m)) return `<span class="tok-num">${m}</span>`;
    return `<span class="tok-kw">${m}</span>`;
  });
}

/** Safe, dependency-free Markdown renderer with capped code blocks, Show More/Less, and Copy Code. */
function renderMarkdownInto(container, markdownText) {
  container.innerHTML = '';
  const text = String(markdownText || '');
  const parts = text.split(/(```[\s\S]*?```)/g);

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
      const inner = part.slice(3, -3);
      const nl = inner.indexOf('\n');
      const header = (nl === -1 ? '' : inner.slice(0, nl)).trim();
      const code = nl === -1 ? inner : inner.slice(nl + 1).replace(/\n$/, '');
      const lang = header || 'code';
      const lineCount = code.split('\n').length;
      const isLong = lineCount > CODE_COLLAPSE_LINES;

      const wrap = document.createElement('div');
      wrap.className = 'bee-bubble__code-wrap';

      const head = document.createElement('div');
      head.className = 'bee-bubble__code-head';
      const label = document.createElement('span');
      label.textContent = isLong ? `${lang} · ${lineCount} lines` : lang;

      const headBtns = document.createElement('div');
      headBtns.className = 'bee-bubble__code-actions';

      if (isLong) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'bee-bubble__code-toggle';
        toggleBtn.textContent = 'Show more';
        toggleBtn.addEventListener('click', () => {
          const expanded = wrap.classList.toggle('is-code-expanded');
          toggleBtn.textContent = expanded ? 'Show less' : 'Show more';
        });
        headBtns.appendChild(toggleBtn);
      }

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'bee-bubble__code-copy';
      copyBtn.textContent = 'Copy';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(code);
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
        } catch {
          copyBtn.textContent = 'Failed';
          setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1400);
        }
      });
      headBtns.appendChild(copyBtn);

      head.appendChild(label);
      head.appendChild(headBtns);

      const pre = document.createElement('pre');
      pre.className = 'bee-bubble__code';
      pre.innerHTML = highlightCodeHtml(code, lang);

      wrap.appendChild(head);
      wrap.appendChild(pre);
      container.appendChild(wrap);
      continue;
    }

    const lines = part.split('\n');
    let listEl = null;
    let listTag = '';
    const flushList = () => {
      if (listEl) {
        container.appendChild(listEl);
        listEl = null;
        listTag = '';
      }
    };

    for (const rawLine of lines) {
      const line = rawLine.trimEnd();
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        continue;
      }
      if (/^#{1,4}\s+/.test(trimmed)) {
        flushList();
        const h = document.createElement('h4');
        h.innerHTML = renderInlineMarkdown(trimmed.replace(/^#{1,4}\s+/, ''));
        container.appendChild(h);
        continue;
      }
      if (/^[-*]\s+/.test(trimmed)) {
        if (listTag !== 'ul') { flushList(); listEl = document.createElement('ul'); listTag = 'ul'; }
        const li = document.createElement('li');
        li.innerHTML = renderInlineMarkdown(trimmed.replace(/^[-*]\s+/, ''));
        listEl.appendChild(li);
        continue;
      }
      if (/^\d+\.\s+/.test(trimmed)) {
        if (listTag !== 'ol') { flushList(); listEl = document.createElement('ol'); listTag = 'ol'; }
        const li = document.createElement('li');
        li.innerHTML = renderInlineMarkdown(trimmed.replace(/^\d+\.\s+/, ''));
        listEl.appendChild(li);
        continue;
      }
      flushList();
      const p = document.createElement('p');
      p.innerHTML = renderInlineMarkdown(line);
      container.appendChild(p);
    }
    flushList();
  }
}

/**
 * Connector-free floating companion chat panel (Upgrade 2.1).
 * Fixed compact dimensions (396 × 448) by default — never auto-grows on long replies or code.
 * Includes a compact header Free resize toggle with bottom-right drag handle, Reset Size,
 * Show More/Less for long code blocks, automatic Bee/Axolotl theming, and non-activating
 * Electron window focus handling so background media playback is never interrupted.
 */
export class SpeechBubble {
  constructor({ scanHost, mobHost, settings = {}, onOpenChange = null, parent = document.body }) {
    this.scanHost = scanHost ?? null;
    this.mobHost = mobHost ?? null;
    this.settings = settings;
    this.onOpenChange = onOpenChange;
    this.isOpen = false;
    this.busy = false;
    this.menuOpen = false;
    this.analysisMode = 'fast';
    this.hasCapture = false;
    this.pendingRequest = null;
    this.lastUserPrompt = '';
    this.streamingMsgIndex = -1;
    this.bx = 0;
    this.by = 0;
    this.positioned = false;
    this.messages = [];
    this.unsubStage = null;
    this.unsubChunk = null;
    this.composerFocused = false;
    this.blurReleaseTimer = null;

    // Fixed compact / Free resize state
    this.sizeMode = 'compact';
    this.customW = DEFAULT_CHAT_W;
    this.customH = DEFAULT_CHAT_H;
    this.resizing = false;

    this.el = document.createElement('div');
    this.el.className = 'bee-bubble';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Companion Chat');
    this.el.dataset.sizeMode = 'compact';
    this.el.innerHTML = `
      <div class="bee-bubble__shell">
        <div class="bee-bubble__head">
          <div class="bee-bubble__title">
            <span class="bee-bubble__dot" aria-hidden="true"></span>
            <span class="bee-bubble__label">Bee</span>
            <span class="bee-bubble__mode">Local</span>
            <span class="bee-bubble__model"></span>
          </div>
          <div class="bee-bubble__head-actions">
            <button type="button" class="bee-bubble__free-btn" title="Enable free chat resizing" aria-label="Enable free chat resizing" aria-pressed="false">
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M7.5 1.5h3v3M4.5 10.5h-3v-3M10.5 1.5l-3.5 3.5M1.5 10.5L5 7"/>
              </svg>
              <span>Free</span>
            </button>
            <button type="button" class="bee-bubble__icon-btn bee-bubble__new" title="New chat" aria-label="New chat">＋</button>
            <div class="bee-bubble__menu-wrap">
              <button type="button" class="bee-bubble__icon-btn bee-bubble__more" title="More options" aria-label="More options" aria-expanded="false">⋯</button>
              <div class="bee-bubble__menu hidden" role="menu">
                <button type="button" class="bee-bubble__menu-item bee-bubble__menu-mode" role="menuitem">
                  <span>Analysis mode</span>
                  <span class="bee-bubble__menu-pill">Fast</span>
                </button>
                <button type="button" class="bee-bubble__menu-item bee-bubble__reset-size" role="menuitem">
                  <span>Reset chat size</span>
                </button>
                <button type="button" class="bee-bubble__menu-item bee-bubble__clear" role="menuitem">
                  <span>Clear conversation</span>
                </button>
              </div>
            </div>
            <button type="button" class="bee-bubble__icon-btn bee-bubble__close" title="Close" aria-label="Close">✕</button>
          </div>
        </div>
        <div class="bee-bubble__subbar">
          <span class="bee-bubble__ctx">Chat only</span>
          <div class="bee-bubble__subbar-actions">
            <button type="button" class="bee-bubble__mode-toggle bee-bubble__reset-chip hidden" title="Reset to compact 396×448 size">Reset size</button>
            <button type="button" class="bee-bubble__mode-toggle bee-bubble__analysis-toggle" title="Toggle Fast / Detailed analysis">Fast</button>
          </div>
        </div>
        <div class="bee-bubble__body">
          <div class="bee-bubble__status hidden">
            <span class="bee-bubble__spinner" aria-hidden="true"></span>
            <span class="bee-bubble__status-text">Thinking...</span>
            <button type="button" class="bee-bubble__mini-btn bee-bubble__cancel">Stop</button>
          </div>
          <div class="bee-bubble__consent hidden">
            <p class="bee-bubble__consent-text"></p>
            <div class="bee-bubble__consent-actions">
              <button type="button" class="bee-bubble__mini-btn bee-bubble__consent-cancel">Cancel</button>
              <button type="button" class="bee-bubble__mini-btn bee-bubble__mini-btn--primary bee-bubble__consent-ok">Confirm &amp; Send</button>
            </div>
          </div>
          <div class="bee-bubble__error hidden"></div>
          <div class="bee-bubble__content"></div>
        </div>
        <form class="bee-bubble__ask">
          <button type="button" class="bee-bubble__scan-btn" title="Scan current screen into this chat" aria-label="Scan screen">↻</button>
          <div class="bee-bubble__input-wrap">
            <textarea class="bee-bubble__input" rows="1" placeholder="Click to type… (Shift+Enter for newline)" autocomplete="off"></textarea>
          </div>
          <button type="button" class="bee-bubble__stop hidden" title="Stop generating">Stop</button>
          <button type="submit" class="bee-bubble__send" title="Send message" aria-label="Send message">↵</button>
        </form>
        <div class="bee-bubble__resize-handle" title="Drag to resize chat" aria-label="Resize chat">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" aria-hidden="true">
            <path d="M9 3.5L3.5 9M9 7L7 9"/>
          </svg>
        </div>
      </div>
    `;

    this.shellEl = this.el.querySelector('.bee-bubble__shell');
    this.dotEl = this.el.querySelector('.bee-bubble__dot');
    this.labelEl = this.el.querySelector('.bee-bubble__label');
    this.modeEl = this.el.querySelector('.bee-bubble__mode');
    this.modelEl = this.el.querySelector('.bee-bubble__model');
    this.ctxEl = this.el.querySelector('.bee-bubble__ctx');
    this.freeBtn = this.el.querySelector('.bee-bubble__free-btn');
    this.newBtn = this.el.querySelector('.bee-bubble__new');
    this.moreBtn = this.el.querySelector('.bee-bubble__more');
    this.menuEl = this.el.querySelector('.bee-bubble__menu');
    this.menuModeBtn = this.el.querySelector('.bee-bubble__menu-mode');
    this.menuModePill = this.el.querySelector('.bee-bubble__menu-pill');
    this.resetSizeMenuBtn = this.el.querySelector('.bee-bubble__reset-size');
    this.resetChipBtn = this.el.querySelector('.bee-bubble__reset-chip');
    this.clearBtn = this.el.querySelector('.bee-bubble__clear');
    this.closeBtn = this.el.querySelector('.bee-bubble__close');
    this.modeToggleBtn = this.el.querySelector('.bee-bubble__analysis-toggle');
    this.statusEl = this.el.querySelector('.bee-bubble__status');
    this.statusTextEl = this.el.querySelector('.bee-bubble__status-text');
    this.cancelBtn = this.el.querySelector('.bee-bubble__cancel');
    this.consentEl = this.el.querySelector('.bee-bubble__consent');
    this.consentTextEl = this.el.querySelector('.bee-bubble__consent-text');
    this.consentOkBtn = this.el.querySelector('.bee-bubble__consent-ok');
    this.consentCancelBtn = this.el.querySelector('.bee-bubble__consent-cancel');
    this.errorEl = this.el.querySelector('.bee-bubble__error');
    this.contentEl = this.el.querySelector('.bee-bubble__content');
    this.formEl = this.el.querySelector('.bee-bubble__ask');
    this.inputEl = this.el.querySelector('.bee-bubble__input');
    this.scanBtn = this.el.querySelector('.bee-bubble__scan-btn');
    this.stopBtn = this.el.querySelector('.bee-bubble__stop');
    this.sendBtn = this.el.querySelector('.bee-bubble__send');
    this.resizeHandle = this.el.querySelector('.bee-bubble__resize-handle');
    this.bodyEl = this.el.querySelector('.bee-bubble__body');

    const toggleAnalysisMode = () => {
      this.analysisMode = this.analysisMode === 'fast' ? 'detailed' : 'fast';
      const label = this.analysisMode === 'detailed' ? 'Detailed' : 'Fast';
      this.modeToggleBtn.textContent = label;
      this.modeToggleBtn.classList.toggle('is-detailed', this.analysisMode === 'detailed');
      this.menuModePill.textContent = label;
    };

    this.modeToggleBtn.addEventListener('click', toggleAnalysisMode);
    this.menuModeBtn.addEventListener('click', () => {
      toggleAnalysisMode();
      this.#setMenuOpen(false);
    });
    this.freeBtn.addEventListener('click', () => this.toggleFreeResize());
    this.resetSizeMenuBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.resetSize();
    });
    this.resetChipBtn.addEventListener('click', () => this.resetSize());
    this.moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#setMenuOpen(!this.menuOpen);
    });
    this.newBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.newChat();
    });
    this.clearBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.clearConversation();
    });
    this.scanBtn.addEventListener('click', () => this.scanScreenInChat());
    this.closeBtn.addEventListener('click', () => this.close());
    this.cancelBtn.addEventListener('click', () => this.cancel());
    this.stopBtn.addEventListener('click', () => this.cancel());
    this.consentCancelBtn.addEventListener('click', () => this.#hideConsent(true));
    this.consentOkBtn.addEventListener('click', () => {
      const req = this.pendingRequest;
      this.#hideConsent(false);
      if (req) this.#runAnalyze(req.prompt, true, req.attachScreen, req.regenerate);
    });
    this.formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      this.#submitInput();
    });

    // Keep pointer events inside the panel from reaching the canvas/pet beneath,
    // WITHOUT stealing foreground OS focus from YouTube/music apps on general clicks.
    this.el.addEventListener('pointerdown', (e) => {
      if (this.menuOpen && !e.target.closest('.bee-bubble__menu-wrap')) {
        this.#setMenuOpen(false);
      }
      e.stopPropagation();
    });
    for (const evt of ['mousedown', 'pointerup', 'click', 'contextmenu']) {
      this.el.addEventListener(evt, (e) => e.stopPropagation());
    }

    // Opt-in window focusability ONLY when the user explicitly clicks into the text composer.
    const activateComposerFocus = () => {
      if (!this.isOpen || this.inputEl.disabled) return;
      if (this.blurReleaseTimer) {
        clearTimeout(this.blurReleaseTimer);
        this.blurReleaseTimer = null;
      }
      this.composerFocused = true;
      this.mobHost?.setFocusable?.(true);
      setTimeout(() => {
        if (this.isOpen && !this.inputEl.disabled && this.composerFocused) {
          this.inputEl.focus();
        }
      }, 30);
    };

    this.inputEl.addEventListener('pointerdown', activateComposerFocus);
    this.inputEl.addEventListener('mousedown', activateComposerFocus);
    this.inputEl.addEventListener('focus', () => {
      if (this.blurReleaseTimer) {
        clearTimeout(this.blurReleaseTimer);
        this.blurReleaseTimer = null;
      }
      this.composerFocused = true;
    });
    this.inputEl.addEventListener('blur', () => {
      this.composerFocused = false;
      if (this.blurReleaseTimer) clearTimeout(this.blurReleaseTimer);
      this.blurReleaseTimer = setTimeout(() => {
        this.blurReleaseTimer = null;
        if (!this.composerFocused && document.activeElement !== this.inputEl) {
          this.mobHost?.setFocusable?.(false);
        }
      }, 80);
    });

    this.inputEl.addEventListener('input', () => this.#autoResizeInput());
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (this.menuOpen) {
          this.#setMenuOpen(false);
          return;
        }
        this.inputEl.blur();
        this.close();
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.#submitInput();
      }
    });

    this.#bindResizeHandle();

    if (this.scanHost?.onStage) {
      this.unsubStage = this.scanHost.onStage((data) => {
        if (this.busy && data?.stage) this.statusTextEl.textContent = data.stage;
      });
    }
    if (this.scanHost?.onChunk) {
      this.unsubChunk = this.scanHost.onChunk((data) => {
        if (!this.isOpen || !this.busy || !data?.fullText) return;
        this.#updateStreamingMessage(data.fullText);
      });
    }

    this.applyAppearance(this.settings);
    parent.appendChild(this.el);
  }

  #bindResizeHandle() {
    let startX = 0;
    let startY = 0;
    let startW = DEFAULT_CHAT_W;
    let startH = DEFAULT_CHAT_H;
    let pointerId = null;

    const clampW = (w) => Math.round(Math.min(Math.max(MIN_CHAT_W, w), Math.max(MIN_CHAT_W, window.innerWidth - 24)));
    const clampH = (h) => Math.round(Math.min(Math.max(MIN_CHAT_H, h), Math.max(MIN_CHAT_H, window.innerHeight - 32)));

    this.resizeHandle.addEventListener('pointerdown', (e) => {
      if (this.sizeMode !== 'free' || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startW = this.el.offsetWidth || this.customW;
      startH = this.el.offsetHeight || this.customH;
      this.resizing = true;
      this.el.classList.add('is-resizing');
      try { this.resizeHandle.setPointerCapture(pointerId); } catch { /* ignore */ }
    });

    this.resizeHandle.addEventListener('pointermove', (e) => {
      if (!this.resizing || e.pointerId !== pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this.customW = clampW(startW + (e.clientX - startX));
      this.customH = clampH(startH + (e.clientY - startY));
      this.#applyDimensions();
      // Keep right/bottom edges inside viewport during drag.
      const maxX = Math.max(MARGIN, window.innerWidth - this.customW - MARGIN);
      const maxY = Math.max(MARGIN, window.innerHeight - this.customH - MARGIN);
      if (this.bx > maxX) this.bx = maxX;
      if (this.by > maxY) this.by = maxY;
      this.el.style.transform = `translate3d(${Math.round(this.bx)}px, ${Math.round(this.by)}px, 0)`;
    });

    const finishDrag = (e) => {
      if (!this.resizing || (pointerId !== null && e.pointerId !== pointerId)) return;
      this.resizing = false;
      this.el.classList.remove('is-resizing');
      try { this.resizeHandle.releasePointerCapture(pointerId); } catch { /* ignore */ }
      pointerId = null;
      this.#persistSizePatch({
        chatCustomWidth: this.customW,
        chatCustomHeight: this.customH,
      });
    };

    this.resizeHandle.addEventListener('pointerup', finishDrag);
    this.resizeHandle.addEventListener('pointercancel', finishDrag);
  }

  #persistSizePatch(patch) {
    Object.assign(this.settings, patch);
    if (this.mobHost?.saveSettings) {
      this.mobHost.saveSettings(patch).catch(() => {});
    } else if (this.mobHost?.setSettings) {
      this.mobHost.setSettings(patch);
    }
    this.#syncSizeUi();
  }

  #applyDimensions() {
    const w = Math.min(Math.max(MIN_CHAT_W, Math.round(this.customW || DEFAULT_CHAT_W)), Math.max(MIN_CHAT_W, window.innerWidth - 24));
    const h = Math.min(Math.max(MIN_CHAT_H, Math.round(this.customH || DEFAULT_CHAT_H)), Math.max(MIN_CHAT_H, window.innerHeight - 32));
    this.el.style.setProperty('--bee-w', `${w}px`);
    this.el.style.setProperty('--bee-h', `${h}px`);
  }

  #isCustomSize() {
    return Math.abs((this.customW || DEFAULT_CHAT_W) - DEFAULT_CHAT_W) > 2
      || Math.abs((this.customH || DEFAULT_CHAT_H) - DEFAULT_CHAT_H) > 2;
  }

  #syncSizeUi() {
    const isFree = this.sizeMode === 'free';
    this.el.dataset.sizeMode = isFree ? 'free' : 'compact';
    this.freeBtn.classList.toggle('is-active', isFree);
    this.freeBtn.setAttribute('aria-pressed', String(isFree));
    this.freeBtn.title = isFree ? 'Lock chat size (Free mode active)' : 'Enable free chat resizing';
    this.freeBtn.setAttribute('aria-label', this.freeBtn.title);
    this.resetChipBtn.classList.toggle('hidden', !this.#isCustomSize());
  }

  toggleFreeResize() {
    this.sizeMode = this.sizeMode === 'free' ? 'compact' : 'free';
    this.#persistSizePatch({
      chatSizeMode: this.sizeMode,
      chatCustomWidth: this.customW,
      chatCustomHeight: this.customH,
    });
  }

  resetSize() {
    this.customW = DEFAULT_CHAT_W;
    this.customH = DEFAULT_CHAT_H;
    this.#applyDimensions();
    this.#persistSizePatch({
      chatCustomWidth: DEFAULT_CHAT_W,
      chatCustomHeight: DEFAULT_CHAT_H,
    });
  }

  #setMenuOpen(on) {
    this.menuOpen = Boolean(on);
    this.menuEl.classList.toggle('hidden', !this.menuOpen);
    this.moreBtn.setAttribute('aria-expanded', String(this.menuOpen));
  }

  #autoResizeInput() {
    this.inputEl.style.height = 'auto';
    const next = Math.min(96, Math.max(34, this.inputEl.scrollHeight));
    this.inputEl.style.height = `${next}px`;
  }

  #submitInput() {
    const q = this.inputEl.value.trim();
    if (!q || this.busy) return;
    this.inputEl.value = '';
    this.#autoResizeInput();
    this.#sendChat(q);
  }

  #companionLabel() {
    return this.settings?.mob === 'axolotl' ? 'Axolotl' : 'Bee';
  }

  applyAppearance(s = this.settings) {
    this.settings = { ...this.settings, ...s };
    applyChatThemeVars(this.el, {
      ...this.settings,
      chatAccentOverride: '',
      bubbleOpacity: 0.95,
      chatRadius: 14,
      chatShadow: 'medium',
      chatSpacing: 'comfortable',
    });

    const reducedMotion = this.settings?.chatMotion === 'reduced' || Boolean(this.settings?.chatReduceMotion);
    this.el.classList.toggle('no-transitions', reducedMotion);

    this.sizeMode = this.settings?.chatSizeMode === 'free' ? 'free' : 'compact';
    if (!this.resizing) {
      const rw = Number(this.settings?.chatCustomWidth);
      const rh = Number(this.settings?.chatCustomHeight);
      this.customW = Number.isFinite(rw) ? Math.min(1200, Math.max(MIN_CHAT_W, Math.round(rw))) : DEFAULT_CHAT_W;
      this.customH = Number.isFinite(rh) ? Math.min(900, Math.max(MIN_CHAT_H, Math.round(rh))) : DEFAULT_CHAT_H;
      this.#applyDimensions();
    }
    this.#syncSizeUi();
    this.labelEl.textContent = this.#companionLabel();
  }

  contains(node) {
    return this.el.contains(node);
  }

  hitsRect(px, py) {
    if (!this.isOpen) return false;
    const pad = 4;
    const r = this.shellEl.getBoundingClientRect();
    if (px >= r.left - pad && px <= r.right + pad && py >= r.top - pad && py <= r.bottom + pad) {
      return true;
    }
    if (this.menuOpen) {
      const mr = this.menuEl.getBoundingClientRect();
      if (px >= mr.left - pad && px <= mr.right + pad && py >= mr.top - pad && py <= mr.bottom + pad) {
        return true;
      }
    }
    return false;
  }

  #updateContextBadge() {
    this.ctxEl.textContent = this.hasCapture ? 'Screen attached' : 'Chat only';
    this.ctxEl.classList.toggle('has-screen', this.hasCapture);
  }

  #showGreeting() {
    this.messages = [
      {
        role: 'bee',
        streaming: false,
        greeting: true,
        observation: {
          screenType: 'chat',
          reply: "Hey! I'm ready to chat. Click the input below to type, paste code to debug, or click **↻** anytime to scan your screen into this conversation.",
          errors: [],
          fixes: [],
          unclearNotes: [],
        },
      },
    ];
    this.#renderMessages(true);
  }

  newChat() {
    this.cancel();
    this.messages = [];
    this.lastUserPrompt = '';
    this.streamingMsgIndex = -1;
    this.hasCapture = false;
    this.scanHost?.clearHistory?.();
    this.scanHost?.clearMemory?.();
    this.#updateContextBadge();
    this.#setError('');
    this.#showGreeting();
  }

  clearConversation() {
    this.newChat();
  }

  #setBusy(on, text = 'Thinking...') {
    this.busy = on;
    this.statusEl.classList.toggle('hidden', !on);
    this.statusTextEl.textContent = text;
    this.dotEl.classList.toggle('busy', on);
    this.scanBtn.disabled = on;
    this.clearBtn.disabled = on;
    this.newBtn.disabled = on;
    this.inputEl.disabled = on;
    this.sendBtn.classList.toggle('hidden', on);
    this.stopBtn.classList.toggle('hidden', !on);
  }

  #setError(msg) {
    if (!msg) {
      this.errorEl.classList.add('hidden');
      this.errorEl.textContent = '';
      this.dotEl.classList.remove('error');
      return;
    }
    this.errorEl.textContent = msg;
    this.errorEl.classList.remove('hidden');
    this.dotEl.classList.add('error');
  }

  #hideConsent(cancelled) {
    this.consentEl.classList.add('hidden');
    this.pendingRequest = null;
    if (cancelled) {
      this.hasCapture = false;
      this.scanHost?.clearMemory?.();
      this.#updateContextBadge();
      this.#setBusy(false);
    }
  }

  async #getConfigSafe() {
    if (!this.scanHost) return null;
    try {
      return await this.scanHost.getConfig();
    } catch {
      return null;
    }
  }

  #providerLabel(cfg) {
    const p = cfg?.activeProvider || (cfg?.scanMode === 'api' ? 'openai' : 'ollama');
    if (p === 'ollama') return 'Local';
    return cfg?.providerMeta?.[p]?.shortLabel || p.toUpperCase();
  }

  #updateModeBadge(cfg) {
    const activeProvider = cfg?.activeProvider || (cfg?.scanMode === 'api' ? 'openai' : 'ollama');
    const isExternal = activeProvider !== 'ollama';
    this.modeEl.textContent = this.#providerLabel(cfg);
    this.modeEl.classList.toggle('api', isExternal);
    const modelName = cfg?.providerConfigs?.[activeProvider]?.model || cfg?.apiModel || '';
    this.modelEl.textContent = modelName ? modelName.replace(/:latest$/, '') : '';
    this.modelEl.title = modelName;
  }

  #isNearBottom() {
    return (this.bodyEl.scrollHeight - this.bodyEl.scrollTop - this.bodyEl.clientHeight) < 64;
  }

  #updateStreamingMessage(fullText) {
    const stick = this.#isNearBottom();
    if (this.streamingMsgIndex < 0 || !this.messages[this.streamingMsgIndex]) {
      this.messages.push({
        role: 'bee',
        streaming: true,
        observation: { screenType: this.hasCapture ? 'screen' : 'chat', reply: fullText, errors: [], fixes: [], unclearNotes: [] },
      });
      this.streamingMsgIndex = this.messages.length - 1;
    } else {
      this.messages[this.streamingMsgIndex].observation.reply = fullText;
    }
    this.#renderMessages(stick);
  }

  #renderMessages(forceScroll = false) {
    const shouldScroll = forceScroll || this.#isNearBottom();
    const prevTop = this.bodyEl.scrollTop;
    this.contentEl.innerHTML = '';
    const lastIdx = this.messages.length - 1;

    for (let i = 0; i < this.messages.length; i++) {
      const msg = this.messages[i];
      if (msg.role === 'user') {
        const q = document.createElement('div');
        q.className = 'bee-bubble__user';
        q.textContent = msg.text;
        this.contentEl.appendChild(q);
        continue;
      }

      const wrap = document.createElement('div');
      wrap.className = 'bee-bubble__reply';

      const obs = msg.observation || {};
      if (obs.screenType) {
        const badge = document.createElement('span');
        badge.className = 'bee-bubble__type';
        badge.textContent = obs.hasScreen ? 'screen' : obs.screenType;
        wrap.appendChild(badge);
      }

      const md = document.createElement('div');
      md.className = 'bee-bubble__md';
      renderMarkdownInto(md, obs.reply || '');
      wrap.appendChild(md);

      const addList = (title, items, cls) => {
        if (!Array.isArray(items) || items.length === 0) return;
        const box = document.createElement('div');
        box.className = `bee-bubble__section ${cls}`;
        const h = document.createElement('strong');
        h.textContent = title;
        box.appendChild(h);
        const ul = document.createElement('ul');
        for (const item of items) {
          const li = document.createElement('li');
          li.textContent = item;
          ul.appendChild(li);
        }
        box.appendChild(ul);
        wrap.appendChild(box);
      };

      addList('Errors', obs.errors, 'bee-bubble__section--err');
      addList('Fixes', obs.fixes, 'bee-bubble__section--fix');
      addList('Check / Note', obs.unclearNotes, 'bee-bubble__section--warn');

      if (!msg.streaming && !msg.greeting && obs.reply) {
        const actions = document.createElement('div');
        actions.className = 'bee-bubble__msg-actions';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'bee-bubble__action-btn';
        copyBtn.textContent = 'Copy';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(obs.reply);
            copyBtn.textContent = 'Copied!';
            setTimeout(() => { copyBtn.textContent = 'Copy'; }, 1200);
          } catch { /* ignore */ }
        });
        actions.appendChild(copyBtn);

        if (i === lastIdx && !this.busy) {
          const regenBtn = document.createElement('button');
          regenBtn.type = 'button';
          regenBtn.className = 'bee-bubble__action-btn';
          regenBtn.textContent = 'Regenerate';
          regenBtn.addEventListener('click', () => {
            if (!this.busy) {
              this.#runAnalyze(this.lastUserPrompt, true, Boolean(obs.hasScreen), true);
            }
          });
          actions.appendChild(regenBtn);
        }

        wrap.appendChild(actions);
      }

      this.contentEl.appendChild(wrap);
    }

    if (shouldScroll) this.bodyEl.scrollTop = this.bodyEl.scrollHeight;
    else this.bodyEl.scrollTop = prevTop;
  }

  /** Opens the floating panel in normal Chat mode — NO screen capture, NO forced OS focus steal. */
  async startChat() {
    this.applyAppearance(this.settings);
    const wasOpen = this.isOpen;
    this.isOpen = true;
    if (!wasOpen) this.onOpenChange?.(true);
    this.el.classList.add('open');
    this.#setMenuOpen(false);
    this.#setError('');
    this.consentEl.classList.add('hidden');
    this.hasCapture = false;
    this.#updateContextBadge();
    this.labelEl.textContent = this.#companionLabel();
    this.scanHost?.clearHistory?.();
    this.scanHost?.clearMemory?.();

    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    if (cfg) this.applyAppearance(cfg);
    this.#setBusy(false);
    this.#showGreeting();
  }

  /** Opens the floating panel and starts with a fresh Screen Scan & Observe turn. */
  async startScan() {
    this.applyAppearance(this.settings);
    const wasOpen = this.isOpen;
    this.isOpen = true;
    if (!wasOpen) this.onOpenChange?.(true);
    this.el.classList.add('open');
    this.#setMenuOpen(false);
    this.#setError('');
    this.consentEl.classList.add('hidden');
    this.messages = [];
    this.streamingMsgIndex = -1;
    this.lastUserPrompt = '';
    this.contentEl.innerHTML = '';
    this.hasCapture = false;
    this.#updateContextBadge();
    this.labelEl.textContent = this.#companionLabel();

    await this.#captureAndAnalyze({ preserveHistory: false });
  }

  /** Captures the current screen and attaches it to the ongoing chat WITHOUT wiping history. */
  async scanScreenInChat() {
    if (this.busy) return;
    if (!this.isOpen) {
      await this.startScan();
      return;
    }
    this.#setError('');
    this.consentEl.classList.add('hidden');
    await this.#captureAndAnalyze({ preserveHistory: true });
  }

  async #captureAndAnalyze({ preserveHistory = false } = {}) {
    if (!this.scanHost) {
      this.#setBusy(false);
      this.#setError('Run with Electron (npm start) to use Screen Scan & Observe.');
      return;
    }

    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    if (cfg) this.applyAppearance(cfg);

    this.#setBusy(true, 'Reading screen...');
    try {
      await this.scanHost.captureToMemory();
      this.hasCapture = true;
      this.#updateContextBadge();
    } catch (err) {
      this.#setBusy(false);
      this.#setError(err.message || 'Could not capture the current screen.');
      return;
    }

    if (!this.isOpen) {
      this.hasCapture = false;
      this.scanHost.clearMemory();
      this.#updateContextBadge();
      return;
    }

    const promptText = preserveHistory ? 'Analyze the updated screen I just scanned.' : '';
    const activeProvider = cfg?.activeProvider || (cfg?.scanMode === 'api' ? 'openai' : 'ollama');
    const isExternal = activeProvider !== 'ollama';
    const providerName = cfg?.providerMeta?.[activeProvider]?.label || this.#providerLabel(cfg);
    const activeModel = cfg?.providerConfigs?.[activeProvider]?.model || cfg?.apiModel || 'unconfigured model';

    if (isExternal) {
      this.#setBusy(false);
      if (activeProvider !== 'custom' && !cfg.hasApiKey) {
        this.#setError(`No ${providerName} API key configured. Open Dashboard → Screen Scan & AI to add one.`);
        return;
      }
      if (cfg.requireApiConsent !== false) {
        this.pendingRequest = { prompt: promptText, attachScreen: true, regenerate: false };
        this.consentTextEl.textContent = `Send your current screen image to external provider ${providerName} (${activeModel})? Image processing may incur provider charges. The capture stays in memory only — no file is saved.`;
        this.consentEl.classList.remove('hidden');
        return;
      }
      await this.#runAnalyze(promptText, true, true, false);
      return;
    }

    await this.#runAnalyze(promptText, false, true, false);
  }

  /** Normal chat or follow-up without requiring a new screenshot. */
  async #sendChat(prompt) {
    this.#setError('');
    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    const activeProvider = cfg?.activeProvider || (cfg?.scanMode === 'api' ? 'openai' : 'ollama');
    const isExternal = activeProvider !== 'ollama';
    await this.#runAnalyze(prompt, isExternal, false, false);
  }

  async #runAnalyze(prompt, confirmed, attachScreen = false, regenerate = false) {
    if (!this.scanHost || this.busy) return;
    if (prompt && !regenerate) {
      this.lastUserPrompt = prompt;
      this.messages.push({ role: 'user', text: prompt });
    } else if (regenerate && this.messages.length > 0 && this.messages[this.messages.length - 1].role === 'bee') {
      this.messages.pop();
    }
    this.streamingMsgIndex = -1;
    this.#renderMessages(true);
    this.#setBusy(true, attachScreen ? 'Extracting text & analyzing...' : 'Preparing answer...');
    this.#setError('');
    try {
      const result = await this.scanHost.analyze({
        prompt: prompt || '',
        attachScreen: Boolean(attachScreen),
        analysisMode: this.analysisMode,
        regenerate: Boolean(regenerate),
        confirmed: Boolean(confirmed),
      });
      if (!this.isOpen) return;
      this.#setBusy(false);
      if (result && result.ok === false) {
        if (this.streamingMsgIndex >= 0) {
          this.messages.splice(this.streamingMsgIndex, 1);
          this.streamingMsgIndex = -1;
          this.#renderMessages(true);
        }
        const e = result.error || {};
        const parts = [e.message || 'Analysis failed.'];
        const meta = [];
        if (e.provider) meta.push(e.provider);
        if (e.model) meta.push(e.model);
        if (e.status) meta.push(`HTTP ${e.status}`);
        if (e.providerCode) meta.push(e.providerCode);
        if (e.stage) meta.push(`stage: ${e.stage}`);
        if (meta.length) parts.push(`[${meta.join(' · ')}]`);
        if (e.detail && e.detail !== e.message) parts.push(e.detail);
        this.#setError(parts.join(' '));
        return;
      }

      const finalMsg = {
        role: 'bee',
        streaming: false,
        observation: result?.observation || { reply: 'Done!' },
      };
      if (this.streamingMsgIndex >= 0 && this.messages[this.streamingMsgIndex]) {
        this.messages[this.streamingMsgIndex] = finalMsg;
      } else {
        this.messages.push(finalMsg);
      }
      this.streamingMsgIndex = -1;
      this.#renderMessages(this.#isNearBottom());
    } catch (err) {
      this.#setBusy(false);
      this.streamingMsgIndex = -1;
      this.#setError(err.message || 'Analysis failed.');
    }
  }

  cancel() {
    this.scanHost?.cancel?.();
    this.#hideConsent(false);
    this.#setBusy(false);
    if (this.streamingMsgIndex >= 0 && this.messages[this.streamingMsgIndex]) {
      this.messages[this.streamingMsgIndex].streaming = false;
      this.streamingMsgIndex = -1;
      this.#renderMessages();
    }
  }

  close() {
    if (!this.isOpen) return;
    if (this.blurReleaseTimer) {
      clearTimeout(this.blurReleaseTimer);
      this.blurReleaseTimer = null;
    }
    this.composerFocused = false;
    this.isOpen = false;
    this.positioned = false;
    this.resizing = false;
    this.#setMenuOpen(false);
    this.hasCapture = false;
    this.el.classList.remove('open', 'is-resizing');
    this.inputEl.blur();
    this.mobHost?.setFocusable?.(false);
    this.scanHost?.cancel?.();
    this.scanHost?.clearMemory?.();
    this.#updateContextBadge();
    this.#hideConsent(false);
    this.#setBusy(false);
    this.#setError('');
    this.messages = [];
    this.streamingMsgIndex = -1;
    this.lastUserPrompt = '';
    this.contentEl.innerHTML = '';
    this.onOpenChange?.(false);
  }

  /** Positions the connector-free floating panel cleanly near the companion without overlap. */
  updatePosition(dt, petX, petTopY, petBottomY, petHalfW, viewW, viewH) {
    if (!this.isOpen || this.resizing) return;
    const w = this.el.offsetWidth || this.customW || DEFAULT_CHAT_W;
    const h = this.el.offsetHeight || this.customH || DEFAULT_CHAT_H;
    const petMidY = (petTopY + petBottomY) / 2;

    let targetX;
    let targetY;

    const fitsRight = petX + petHalfW + GAP + w <= viewW - MARGIN;
    const fitsLeft = petX - petHalfW - GAP - w >= MARGIN;

    if (fitsRight) {
      targetX = petX + petHalfW + GAP;
      targetY = petMidY - h * 0.52;
    } else if (fitsLeft) {
      targetX = petX - petHalfW - GAP - w;
      targetY = petMidY - h * 0.52;
    } else {
      targetX = petX - w / 2;
      targetY = petTopY - GAP - h;
    }

    targetX = Math.max(MARGIN, Math.min(viewW - w - MARGIN, targetX));
    targetY = Math.max(MARGIN, Math.min(viewH - h - MARGIN, targetY));

    if (!this.positioned) {
      this.bx = targetX;
      this.by = targetY;
      this.positioned = true;
    } else {
      const k = 1 - Math.exp(-dt * 12);
      this.bx += (targetX - this.bx) * k;
      this.by += (targetY - this.by) * k;
    }

    this.el.style.transform = `translate3d(${Math.round(this.bx)}px, ${Math.round(this.by)}px, 0)`;
  }
}
