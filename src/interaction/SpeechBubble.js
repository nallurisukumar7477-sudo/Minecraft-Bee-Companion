import {
  applyChatThemeVars,
  VALID_BUBBLE_PLACEMENTS,
  VALID_BUBBLE_SIZES,
  VALID_CONNECTOR_STYLES,
} from '../core/themes.js';

const MARGIN = 12;
const GAP = 16;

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

/** Safe, dependency-free Markdown renderer with fenced code blocks and Copy Code buttons. */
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

      const wrap = document.createElement('div');
      wrap.className = 'bee-bubble__code-wrap';

      const head = document.createElement('div');
      head.className = 'bee-bubble__code-head';
      const label = document.createElement('span');
      label.textContent = lang;
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'bee-bubble__code-copy';
      copyBtn.textContent = 'Copy code';
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(code);
          copyBtn.textContent = 'Copied!';
          setTimeout(() => { copyBtn.textContent = 'Copy code'; }, 1400);
        } catch {
          copyBtn.textContent = 'Failed';
          setTimeout(() => { copyBtn.textContent = 'Copy code'; }, 1400);
        }
      });
      head.appendChild(label);
      head.appendChild(copyBtn);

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
 * Compact themed conversational dialogue bubble visually attached to the companion.
 * Supports normal Chat mode and Screen Scan & Observe inside the same interface,
 * with progressive streaming, curved SVG comic connector, 3 sizing modes
 * (Compact / Adaptive / Expanded), automatic Bee & Axolotl themes, and
 * non-activating window focus handling so background media never pauses on click.
 */
export class SpeechBubble {
  constructor({ scanHost, mobHost, settings = {}, onOpenChange = null, parent = document.body }) {
    this.scanHost = scanHost ?? null;
    this.mobHost = mobHost ?? null;
    this.settings = settings;
    this.onOpenChange = onOpenChange;
    this.isOpen = false;
    this.busy = false;
    this.sizeMode = 'adaptive';
    this.prevSizeMode = 'adaptive';
    this.expanded = false;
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

    this.el = document.createElement('div');
    this.el.className = 'bee-bubble is-adaptive';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Companion Chat');
    this.el.dataset.connector = 'curved';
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
            <button type="button" class="bee-bubble__icon-btn bee-bubble__new" title="New chat" aria-label="New chat">＋</button>
            <button type="button" class="bee-bubble__icon-btn bee-bubble__expand" title="Expand chat" aria-label="Expand chat">⤢</button>
            <div class="bee-bubble__menu-wrap">
              <button type="button" class="bee-bubble__icon-btn bee-bubble__more" title="More options" aria-label="More options" aria-expanded="false">⋯</button>
              <div class="bee-bubble__menu hidden" role="menu">
                <button type="button" class="bee-bubble__menu-item bee-bubble__menu-mode" role="menuitem">
                  <span>Analysis mode</span>
                  <span class="bee-bubble__menu-pill">Fast</span>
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
          <button type="button" class="bee-bubble__mode-toggle" title="Toggle Fast / Detailed analysis">Fast</button>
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
      </div>
      <svg class="bee-bubble__connector" width="14" height="28" viewBox="0 0 14 28" aria-hidden="true">
        <path d="M14,0 C11,8 6,12 1,14 C6,16 11,20 14,28" fill="var(--bee-bg)" stroke="var(--bee-border)" stroke-width="1.5" stroke-linejoin="round" />
      </svg>
    `;

    this.shellEl = this.el.querySelector('.bee-bubble__shell');
    this.dotEl = this.el.querySelector('.bee-bubble__dot');
    this.labelEl = this.el.querySelector('.bee-bubble__label');
    this.modeEl = this.el.querySelector('.bee-bubble__mode');
    this.modelEl = this.el.querySelector('.bee-bubble__model');
    this.ctxEl = this.el.querySelector('.bee-bubble__ctx');
    this.newBtn = this.el.querySelector('.bee-bubble__new');
    this.expandBtn = this.el.querySelector('.bee-bubble__expand');
    this.moreBtn = this.el.querySelector('.bee-bubble__more');
    this.menuEl = this.el.querySelector('.bee-bubble__menu');
    this.menuModeBtn = this.el.querySelector('.bee-bubble__menu-mode');
    this.menuModePill = this.el.querySelector('.bee-bubble__menu-pill');
    this.clearBtn = this.el.querySelector('.bee-bubble__clear');
    this.closeBtn = this.el.querySelector('.bee-bubble__close');
    this.modeToggleBtn = this.el.querySelector('.bee-bubble__mode-toggle');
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
    this.connectorEl = this.el.querySelector('.bee-bubble__connector');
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
    this.moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#setMenuOpen(!this.menuOpen);
    });
    this.newBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.newChat();
    });
    this.expandBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      if (this.sizeMode === 'expanded') {
        this.#setSizeMode(this.prevSizeMode === 'expanded' ? 'adaptive' : this.prevSizeMode);
      } else {
        this.prevSizeMode = this.sizeMode;
        this.#setSizeMode('expanded');
      }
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

    // Keep pointer events inside the bubble from reaching the canvas/pet beneath,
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

  #setMenuOpen(on) {
    this.menuOpen = Boolean(on);
    this.menuEl.classList.toggle('hidden', !this.menuOpen);
    this.moreBtn.setAttribute('aria-expanded', String(this.menuOpen));
  }

  #autoResizeInput() {
    this.inputEl.style.height = 'auto';
    const next = Math.min(112, Math.max(34, this.inputEl.scrollHeight));
    this.inputEl.style.height = `${next}px`;
  }

  #submitInput() {
    const q = this.inputEl.value.trim();
    if (!q || this.busy) return;
    this.inputEl.value = '';
    this.#autoResizeInput();
    this.#sendChat(q);
  }

  #setSizeMode(mode) {
    const next = VALID_BUBBLE_SIZES.has(mode) ? mode : 'adaptive';
    const prevTop = this.bodyEl.scrollTop;
    const wasAtBottom = this.#isNearBottom();

    this.sizeMode = next;
    this.expanded = next === 'expanded';
    this.el.classList.remove('is-compact', 'is-adaptive', 'is-expanded');
    this.el.classList.add(`is-${next}`);

    this.expandBtn.textContent = this.expanded ? '⤡' : '⤢';
    this.expandBtn.title = this.expanded ? 'Restore chat size' : 'Expand chat';
    this.expandBtn.setAttribute('aria-label', this.expandBtn.title);

    // Keep conversation anchored smoothly after size change.
    requestAnimationFrame(() => {
      if (wasAtBottom) this.bodyEl.scrollTop = this.bodyEl.scrollHeight;
      else this.bodyEl.scrollTop = prevTop;
    });
  }

  #companionLabel() {
    return this.settings?.mob === 'axolotl' ? 'Axolotl' : 'Bee';
  }

  applyAppearance(s = this.settings) {
    this.settings = { ...this.settings, ...s };
    applyChatThemeVars(this.el, this.settings);

    const rawWidth = Number(this.settings?.bubbleWidth);
    const width = Number.isFinite(rawWidth) ? Math.min(460, Math.max(280, Math.round(rawWidth))) : 368;
    const rawMaxH = Number(this.settings?.chatMaxHeight);
    const maxH = Number.isFinite(rawMaxH) ? Math.min(720, Math.max(300, Math.round(rawMaxH))) : 480;
    const rawFont = Number(this.settings?.bubbleFontSize);
    const fontSize = Number.isFinite(rawFont) ? Math.min(16, Math.max(11, Math.round(rawFont))) : 13;

    this.placementPref = VALID_BUBBLE_PLACEMENTS.has(this.settings?.bubblePlacement)
      ? this.settings.bubblePlacement
      : 'auto';

    const connector = VALID_CONNECTOR_STYLES.has(this.settings?.chatConnector)
      ? this.settings.chatConnector
      : 'curved';
    this.el.dataset.connector = connector;

    const disableMotion = this.settings?.chatTransitions === false || Boolean(this.settings?.chatReduceMotion);
    this.el.classList.toggle('no-transitions', disableMotion);

    this.el.style.setProperty('--bee-w', `${width}px`);
    this.el.style.setProperty('--bee-max-h', `min(${maxH}px, calc(100vh - 32px))`);
    this.el.style.fontSize = `${fontSize}px`;

    const prefSize = VALID_BUBBLE_SIZES.has(this.settings?.bubbleSize) ? this.settings.bubbleSize : 'adaptive';
    if (!this.isOpen) {
      this.prevSizeMode = prefSize === 'expanded' ? 'adaptive' : prefSize;
      this.#setSizeMode(prefSize);
    } else if (this.sizeMode !== 'expanded') {
      this.#setSizeMode(prefSize);
    }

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
    if (this.sizeMode !== 'expanded' && (fullText.length > 640 || fullText.includes('```'))) {
      this.prevSizeMode = this.sizeMode;
      this.#setSizeMode('expanded');
    }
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

  /** Opens the bubble in normal Chat mode — NO screen capture, NO forced OS focus steal. */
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

  /** Opens the bubble and starts with a fresh Screen Scan & Observe turn without stealing OS focus. */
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
      const replyStr = String(finalMsg.observation?.reply || '');
      if (this.sizeMode !== 'expanded' && (replyStr.length > 640 || replyStr.includes('```'))) {
        this.prevSizeMode = this.sizeMode;
        this.#setSizeMode('expanded');
      }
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
    this.#setMenuOpen(false);
    this.hasCapture = false;
    this.el.classList.remove('open');
    const prefSize = VALID_BUBBLE_SIZES.has(this.settings?.bubbleSize) ? this.settings.bubbleSize : 'adaptive';
    this.#setSizeMode(prefSize);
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

  /** Smoothly tracks the companion and keeps the curved SVG comic connector aimed at its center. */
  updatePosition(dt, petX, petTopY, petBottomY, petHalfW, viewW, viewH) {
    if (!this.isOpen) return;
    const w = this.el.offsetWidth || 368;
    const h = this.el.offsetHeight || 220;
    const petMidY = (petTopY + petBottomY) / 2;

    let targetX;
    let targetY;
    let tailSide = 'left';

    const pref = this.placementPref || 'auto';
    const fitsRight = petX + petHalfW + GAP + w <= viewW - MARGIN;
    const fitsLeft = petX - petHalfW - GAP - w >= MARGIN;

    if (pref === 'right' && fitsRight) {
      targetX = petX + petHalfW + GAP;
      targetY = petMidY - h * 0.55;
      tailSide = 'left';
    } else if (pref === 'left' && fitsLeft) {
      targetX = petX - petHalfW - GAP - w;
      targetY = petMidY - h * 0.55;
      tailSide = 'right';
    } else if (pref === 'top') {
      targetX = petX - w / 2;
      targetY = petTopY - GAP - h;
      tailSide = 'bottom';
    } else if (fitsRight) {
      targetX = petX + petHalfW + GAP;
      targetY = petMidY - h * 0.55;
      tailSide = 'left';
    } else if (fitsLeft) {
      targetX = petX - petHalfW - GAP - w;
      targetY = petMidY - h * 0.55;
      tailSide = 'right';
    } else {
      targetX = petX - w / 2;
      targetY = petTopY - GAP - h;
      tailSide = 'bottom';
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
    this.el.dataset.tail = tailSide;

    if (tailSide === 'left' || tailSide === 'right') {
      const relY = Math.max(26, Math.min(h - 26, petMidY - this.by));
      this.el.style.setProperty('--tail-top', `${Math.round(relY)}px`);
    } else {
      const relX = Math.max(28, Math.min(w - 28, petX - this.bx));
      this.el.style.setProperty('--tail-left', `${Math.round(relX)}px`);
    }
  }
}
