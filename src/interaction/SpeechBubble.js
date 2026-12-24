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
const HISTORY_STORAGE_KEY = 'bee_companion_chats_v1';
const MAX_SAVED_CHATS = 40;
const DEFAULT_REGION_PROMPT = 'Analyse this selected screen. Explain what is visible, identify relevant details, and mention any issues that need attention.';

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
    const splitTableRow = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
    const isTableSep = (row) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(row.trim());

    for (let liIdx = 0; liIdx < lines.length; liIdx++) {
      const line = lines[liIdx].trimEnd();
      const trimmed = line.trim();
      if (!trimmed) {
        flushList();
        continue;
      }
      if (trimmed.includes('|') && liIdx + 1 < lines.length && isTableSep(lines[liIdx + 1])) {
        flushList();
        const headers = splitTableRow(trimmed);
        const wrap = document.createElement('div');
        wrap.className = 'bee-bubble__table-wrap';
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const hr = document.createElement('tr');
        for (const hText of headers) {
          const th = document.createElement('th');
          th.innerHTML = renderInlineMarkdown(hText);
          hr.appendChild(th);
        }
        thead.appendChild(hr);
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        liIdx += 2;
        while (liIdx < lines.length && lines[liIdx].trim().includes('|')) {
          const cells = splitTableRow(lines[liIdx]);
          const tr = document.createElement('tr');
          for (let ci = 0; ci < headers.length; ci++) {
            const td = document.createElement('td');
            td.innerHTML = renderInlineMarkdown(cells[ci] ?? '');
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
          liIdx++;
        }
        liIdx--;
        table.appendChild(tbody);
        wrap.appendChild(table);
        container.appendChild(wrap);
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

function loadSavedChats() {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages)) : [];
  } catch {
    return [];
  }
}

function persistSavedChats(chats) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(chats.slice(0, MAX_SAVED_CHATS)));
  } catch {
    // Ignore storage quota errors gracefully.
  }
}

/**
 * Smoked Glass floating companion chat panel (Upgrade 2.2 + Personal AI Experience).
 * Default compact size 350 × 380 px — never auto-grows on long replies or code.
 * Includes attached curved pointer, interactive header model selector with vision badges,
 * request-lifecycle border glow, first-launch welcome personalization, region-select
 * Screen Scan with preview before sending, clipboard paste/drag-drop/upload image
 * attachments, non-vision warning banner, and local text-only conversation history.
 */
export class SpeechBubble {
  constructor({ scanHost, mobHost, settings = {}, onOpenChange = null, onModeChange = null, parent = document.body }) {
    this.scanHost = scanHost ?? null;
    this.mobHost = mobHost ?? null;
    this.settings = settings;
    this.onOpenChange = onOpenChange;
    this.onModeChange = onModeChange;
    this.mode = 'companion';
    this.prevModeBeforeFullscreen = 'companion';
    this.isOpen = false;
    this.busy = false;
    this.menuOpen = false;
    this.plusMenuOpen = false;
    this.modelMenuOpen = false;
    this.historyOpen = false;
    this.welcomeOpen = false;
    this.modelLoading = false;
    this.modelCatalog = [];
    this.modelStatusNote = '';
    this.activeConfig = null;
    this.aiState = 'idle';
    this.glowResetTimer = null;
    this.analysisMode = 'fast';
    this.hasCapture = false;
    this.pendingAttachment = null; // { dataUrl, label, width, height, needsSend: true }
    this.pendingRequest = null;
    this.lastUserPrompt = '';
    this.streamingMsgIndex = -1;
    this.bx = 0;
    this.by = 0;
    this.positioned = false;
    this.messages = [];
    this.savedChats = loadSavedChats();
    this.activeChatId = null;
    this.historySearch = '';
    this.greetingCount = 0;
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
    this.el.dataset.mode = 'companion';
    this.el.dataset.sizeMode = 'compact';
    this.el.dataset.aiState = 'idle';
    this.el.dataset.glow = 'subtle';
    this.el.innerHTML = `
      <svg class="bee-bubble__pointer" data-side="hidden" viewBox="0 0 11 24" aria-hidden="true">
        <path d="M11 1C9.5 6.5 1.5 9.5 1.5 12C1.5 14.5 9.5 17.5 11 23Z" fill="currentColor" stroke="inherit" stroke-width="1" stroke-linejoin="round"/>
      </svg>
      <div class="bee-bubble__shell">
        <aside class="bee-ws-sidebar" aria-label="Workspace navigation">
          <div class="bee-ws-sb-head">
            <div class="bee-ws-brand">
              <span class="bee-ws-brand-dot" aria-hidden="true"></span>
              <span class="bee-ws-brand-text">Bee Companion</span>
            </div>
            <button type="button" class="bee-bubble__icon-btn bee-ws-collapse" title="Collapse sidebar" aria-label="Collapse sidebar">«</button>
          </div>
          <button type="button" class="bee-ws-new-btn">＋ <span>New chat</span></button>
          <input type="text" class="bee-ws-search" placeholder="Search conversations…" aria-label="Search conversations" />
          <div class="bee-ws-list" role="region" aria-label="Saved conversations"></div>
          <div class="bee-ws-sb-foot">
            <button type="button" class="bee-ws-foot-btn bee-ws-act-scan">◎ <span>Screen Scan</span></button>
            <button type="button" class="bee-ws-foot-btn bee-ws-act-theme">◈ <span>Theme Studio</span></button>
            <button type="button" class="bee-ws-foot-btn bee-ws-act-settings">⚙ <span>Settings</span></button>
            <div class="bee-ws-profile">
              <span>●</span>
              <strong class="bee-ws-profile-name">Local User</strong>
            </div>
          </div>
        </aside>
        <div class="bee-ws-main">
        <div class="bee-bubble__head">
          <div class="bee-bubble__title">
            <button type="button" class="bee-bubble__icon-btn bee-ws-sb-toggle" title="Toggle sidebar" aria-label="Toggle sidebar">☰</button>
            <span class="bee-bubble__dot" aria-hidden="true"></span>
            <span class="bee-bubble__label">Bee</span>
            <button type="button" class="bee-bubble__model-btn" title="Switch AI model" aria-label="Switch AI model" aria-expanded="false">
              <span class="bee-bubble__model-provider">Local</span>
              <span class="bee-bubble__model-sep">·</span>
              <span class="bee-bubble__model-name">Model</span>
              <span class="bee-bubble__model-chev" aria-hidden="true">▾</span>
            </button>
          </div>
          <div class="bee-bubble__model-menu hidden" role="listbox" aria-label="Select AI model"></div>
          <div class="bee-bubble__head-actions">
            <button type="button" class="bee-bubble__free-btn" title="Enable free chat resizing" aria-label="Enable free chat resizing" aria-pressed="false">
              <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M7.5 1.5h3v3M4.5 10.5h-3v-3M10.5 1.5l-3.5 3.5M1.5 10.5L5 7"/>
              </svg>
              <span>Free</span>
            </button>
            <button type="button" class="bee-bubble__icon-btn bee-bubble__fs-btn" title="Enter fullscreen chat" aria-label="Enter fullscreen chat" aria-pressed="false">
              <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M1.5 4.5v-3h3M10.5 4.5v-3h-3M1.5 7.5v3h3M10.5 7.5v3h-3"/>
              </svg>
            </button>
            <button type="button" class="bee-bubble__icon-btn bee-bubble__new" title="New chat" aria-label="New chat">＋</button>
            <div class="bee-bubble__menu-wrap">
              <button type="button" class="bee-bubble__icon-btn bee-bubble__more" title="More options" aria-label="More options" aria-expanded="false">⋯</button>
              <div class="bee-bubble__menu hidden" role="menu">
                <button type="button" class="bee-bubble__menu-item bee-bubble__menu-history" role="menuitem">
                  <span>Chat history</span>
                </button>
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
            <button type="button" class="bee-bubble__mode-toggle bee-bubble__reset-chip hidden" title="Reset to compact ${DEFAULT_CHAT_W}×${DEFAULT_CHAT_H} size">Reset size</button>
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
        <div class="bee-bubble__vision-warn hidden">
          <span class="bee-bubble__vision-warn-text">Selected model does not support images.</span>
          <button type="button" class="bee-bubble__mini-btn bee-bubble__vision-switch">Switch model</button>
        </div>
        <div class="bee-bubble__attach-strip hidden">
          <img class="bee-bubble__attach-thumb" alt="Attached image preview" />
          <div class="bee-bubble__attach-meta">
            <span class="bee-bubble__attach-title">Screen region</span>
            <span class="bee-bubble__attach-sub">Preview ready · send to analyze</span>
          </div>
          <button type="button" class="bee-bubble__attach-rm" title="Remove attachment" aria-label="Remove attachment">✕</button>
        </div>
        <form class="bee-bubble__ask">
          <div class="bee-bubble__plus-wrap">
            <button type="button" class="bee-bubble__scan-btn bee-bubble__plus-btn" title="Attach screen or image" aria-label="Attach screen or image" aria-expanded="false">＋</button>
            <div class="bee-bubble__plus-menu hidden" role="menu">
              <button type="button" class="bee-bubble__menu-item bee-bubble__act-scan" role="menuitem">
                <span>Screen Scan (region)</span>
              </button>
              <button type="button" class="bee-bubble__menu-item bee-bubble__act-upload" role="menuitem">
                <span>Upload image</span>
              </button>
            </div>
          </div>
          <input type="file" class="bee-bubble__file-input hidden" accept="image/png,image/jpeg,image/webp,image/gif" />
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
        <div class="bee-bubble__history hidden" role="region" aria-label="Chat history">
          <div class="bee-bubble__history-head">
            <input type="text" class="bee-bubble__history-search" placeholder="Search conversations..." aria-label="Search conversations" />
            <button type="button" class="bee-bubble__mini-btn bee-bubble__history-close">Done</button>
          </div>
          <div class="bee-bubble__history-list"></div>
        </div>
        <div class="bee-bubble__welcome hidden" role="dialog" aria-label="Welcome to Bee Companion">
          <h3>Welcome to Bee Companion</h3>
          <p>What should I call you? Your name stays local on this device and is optional.</p>
          <input type="text" class="bee-bubble__welcome-input" maxlength="40" placeholder="Enter your name (optional)" autocomplete="off" />
          <div class="bee-bubble__welcome-actions">
            <button type="button" class="bee-bubble__mini-btn bee-bubble__welcome-skip">Skip</button>
            <button type="button" class="bee-bubble__mini-btn bee-bubble__mini-btn--primary bee-bubble__welcome-continue">Continue</button>
          </div>
        </div>
        <div class="bee-bubble__fs-frame" data-corner="bottom-right" aria-hidden="true">
          <span class="bee-bubble__fs-frame-label">Bee</span>
        </div>
        </div>
      </div>
    `;

    this.pointerEl = this.el.querySelector('.bee-bubble__pointer');
    this.shellEl = this.el.querySelector('.bee-bubble__shell');
    this.wsSidebarEl = this.el.querySelector('.bee-ws-sidebar');
    this.wsSbToggleBtn = this.el.querySelector('.bee-ws-sb-toggle');
    this.wsCollapseBtn = this.el.querySelector('.bee-ws-collapse');
    this.wsNewBtn = this.el.querySelector('.bee-ws-new-btn');
    this.wsSearchEl = this.el.querySelector('.bee-ws-search');
    this.wsListEl = this.el.querySelector('.bee-ws-list');
    this.wsScanBtn = this.el.querySelector('.bee-ws-act-scan');
    this.wsThemeBtn = this.el.querySelector('.bee-ws-act-theme');
    this.wsSettingsBtn = this.el.querySelector('.bee-ws-act-settings');
    this.wsProfileNameEl = this.el.querySelector('.bee-ws-profile-name');
    this.dotEl = this.el.querySelector('.bee-bubble__dot');
    this.labelEl = this.el.querySelector('.bee-bubble__label');
    this.modelBtn = this.el.querySelector('.bee-bubble__model-btn');
    this.modelProviderEl = this.el.querySelector('.bee-bubble__model-provider');
    this.modelNameEl = this.el.querySelector('.bee-bubble__model-name');
    this.modelMenuEl = this.el.querySelector('.bee-bubble__model-menu');
    this.ctxEl = this.el.querySelector('.bee-bubble__ctx');
    this.freeBtn = this.el.querySelector('.bee-bubble__free-btn');
    this.fsBtn = this.el.querySelector('.bee-bubble__fs-btn');
    this.fsFrameEl = this.el.querySelector('.bee-bubble__fs-frame');
    this.fsFrameLabelEl = this.el.querySelector('.bee-bubble__fs-frame-label');
    this.newBtn = this.el.querySelector('.bee-bubble__new');
    this.moreBtn = this.el.querySelector('.bee-bubble__more');
    this.menuEl = this.el.querySelector('.bee-bubble__menu');
    this.menuHistoryBtn = this.el.querySelector('.bee-bubble__menu-history');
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
    this.visionWarnEl = this.el.querySelector('.bee-bubble__vision-warn');
    this.visionWarnTextEl = this.el.querySelector('.bee-bubble__vision-warn-text');
    this.visionSwitchBtn = this.el.querySelector('.bee-bubble__vision-switch');
    this.attachStripEl = this.el.querySelector('.bee-bubble__attach-strip');
    this.attachThumbEl = this.el.querySelector('.bee-bubble__attach-thumb');
    this.attachTitleEl = this.el.querySelector('.bee-bubble__attach-title');
    this.attachSubEl = this.el.querySelector('.bee-bubble__attach-sub');
    this.attachRmBtn = this.el.querySelector('.bee-bubble__attach-rm');
    this.formEl = this.el.querySelector('.bee-bubble__ask');
    this.plusBtn = this.el.querySelector('.bee-bubble__plus-btn');
    this.plusMenuEl = this.el.querySelector('.bee-bubble__plus-menu');
    this.actScanBtn = this.el.querySelector('.bee-bubble__act-scan');
    this.actUploadBtn = this.el.querySelector('.bee-bubble__act-upload');
    this.fileInputEl = this.el.querySelector('.bee-bubble__file-input');
    this.inputEl = this.el.querySelector('.bee-bubble__input');
    this.stopBtn = this.el.querySelector('.bee-bubble__stop');
    this.sendBtn = this.el.querySelector('.bee-bubble__send');
    this.resizeHandle = this.el.querySelector('.bee-bubble__resize-handle');
    this.bodyEl = this.el.querySelector('.bee-bubble__body');
    this.historyEl = this.el.querySelector('.bee-bubble__history');
    this.historySearchEl = this.el.querySelector('.bee-bubble__history-search');
    this.historyListEl = this.el.querySelector('.bee-bubble__history-list');
    this.historyCloseBtn = this.el.querySelector('.bee-bubble__history-close');
    this.welcomeEl = this.el.querySelector('.bee-bubble__welcome');
    this.welcomeInputEl = this.el.querySelector('.bee-bubble__welcome-input');
    this.welcomeSkipBtn = this.el.querySelector('.bee-bubble__welcome-skip');
    this.welcomeContinueBtn = this.el.querySelector('.bee-bubble__welcome-continue');

    const toggleAnalysisMode = () => {
      this.analysisMode = this.analysisMode === 'fast' ? 'detailed' : 'fast';
      const label = this.analysisMode === 'detailed' ? 'Detailed' : 'Fast';
      this.modeToggleBtn.textContent = label;
      this.modeToggleBtn.classList.toggle('is-detailed', this.analysisMode === 'detailed');
      this.menuModePill.textContent = label;
    };

    this.modelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#setMenuOpen(false);
      this.#setPlusMenuOpen(false);
      this.#setModelMenuOpen(!this.modelMenuOpen);
    });
    this.visionSwitchBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#setModelMenuOpen(true);
    });
    this.modeToggleBtn.addEventListener('click', toggleAnalysisMode);
    this.menuModeBtn.addEventListener('click', () => {
      toggleAnalysisMode();
      this.#setMenuOpen(false);
    });
    this.menuHistoryBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.#setHistoryOpen(true);
    });
    this.historyCloseBtn.addEventListener('click', () => this.#setHistoryOpen(false));
    this.historySearchEl.addEventListener('input', () => {
      this.historySearch = this.historySearchEl.value.trim().toLowerCase();
      this.#renderHistoryList();
    });
    this.freeBtn.addEventListener('click', () => this.toggleFreeResize());
    this.fsBtn.addEventListener('click', () => this.toggleFullscreen());
    this.wsSbToggleBtn?.addEventListener('click', () => {
      this.el.classList.toggle('is-sidebar-collapsed');
    });
    this.wsCollapseBtn?.addEventListener('click', () => {
      this.el.classList.add('is-sidebar-collapsed');
    });
    this.wsNewBtn?.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.#setModelMenuOpen(false);
      this.#setPlusMenuOpen(false);
      this.#setHistoryOpen(false);
      this.newChat();
    });
    this.wsSearchEl?.addEventListener('input', () => {
      this.#renderWorkspaceSidebar();
    });
    this.wsScanBtn?.addEventListener('click', () => this.scanScreenInChat());
    this.wsThemeBtn?.addEventListener('click', () => this.mobHost?.openDashboard?.());
    this.wsSettingsBtn?.addEventListener('click', () => this.mobHost?.openDashboard?.());
    this.resetSizeMenuBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.resetSize();
    });
    this.resetChipBtn.addEventListener('click', () => this.resetSize());
    this.moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#setModelMenuOpen(false);
      this.#setPlusMenuOpen(false);
      this.#setMenuOpen(!this.menuOpen);
    });
    this.newBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.#setModelMenuOpen(false);
      this.#setPlusMenuOpen(false);
      this.#setHistoryOpen(false);
      this.newChat();
    });
    this.clearBtn.addEventListener('click', () => {
      this.#setMenuOpen(false);
      this.#setModelMenuOpen(false);
      this.clearConversation();
    });
    this.plusBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.busy) return;
      this.#setMenuOpen(false);
      this.#setModelMenuOpen(false);
      this.#setPlusMenuOpen(!this.plusMenuOpen);
    });
    this.actScanBtn.addEventListener('click', () => {
      this.#setPlusMenuOpen(false);
      this.scanScreenInChat();
    });
    this.actUploadBtn.addEventListener('click', () => {
      this.#setPlusMenuOpen(false);
      this.fileInputEl.value = '';
      this.fileInputEl.click();
    });
    this.fileInputEl.addEventListener('change', () => {
      const file = this.fileInputEl.files?.[0];
      if (file) this.#handleImageFile(file);
    });
    this.attachRmBtn.addEventListener('click', () => this.#clearPendingAttachment(true));
    this.closeBtn.addEventListener('click', () => this.close());
    this.cancelBtn.addEventListener('click', () => this.cancel());
    this.stopBtn.addEventListener('click', () => this.cancel());
    this.consentCancelBtn.addEventListener('click', () => this.#hideConsent(true));
    this.consentOkBtn.addEventListener('click', () => {
      const req = this.pendingRequest;
      this.#hideConsent(false);
      if (req) this.#runAnalyze(req.prompt, true, req.attachScreen, req.regenerate, req.imagePreview || '');
    });
    this.formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      this.#submitInput();
    });

    // Welcome onboarding actions
    this.welcomeSkipBtn.addEventListener('click', () => this.#completeOnboarding(''));
    this.welcomeContinueBtn.addEventListener('click', () => this.#completeOnboarding(this.welcomeInputEl.value));
    this.welcomeInputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.#completeOnboarding(this.welcomeInputEl.value);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        this.#completeOnboarding('');
      }
    });

    // Keep pointer events inside the panel from reaching the canvas/pet beneath,
    // WITHOUT stealing foreground OS focus from YouTube/music apps on general clicks.
    this.el.addEventListener('pointerdown', (e) => {
      if (this.menuOpen && !e.target.closest('.bee-bubble__menu-wrap')) {
        this.#setMenuOpen(false);
      }
      if (this.plusMenuOpen && !e.target.closest('.bee-bubble__plus-wrap')) {
        this.#setPlusMenuOpen(false);
      }
      if (this.modelMenuOpen && !e.target.closest('.bee-bubble__model-btn') && !e.target.closest('.bee-bubble__model-menu')) {
        this.#setModelMenuOpen(false);
      }
      e.stopPropagation();
    });
    for (const evt of ['mousedown', 'pointerup', 'click', 'contextmenu']) {
      this.el.addEventListener(evt, (e) => e.stopPropagation());
    }

    // Opt-in window focusability ONLY when the user explicitly clicks into an input.
    const bindFocusableInput = (input) => {
      const activate = () => {
        if (!this.isOpen || input.disabled) return;
        if (this.blurReleaseTimer) {
          clearTimeout(this.blurReleaseTimer);
          this.blurReleaseTimer = null;
        }
        this.composerFocused = true;
        this.mobHost?.setFocusable?.(true);
        setTimeout(() => {
          if (this.isOpen && !input.disabled && this.composerFocused) input.focus();
        }, 30);
      };
      input.addEventListener('pointerdown', activate);
      input.addEventListener('mousedown', activate);
      input.addEventListener('focus', () => {
        if (this.blurReleaseTimer) {
          clearTimeout(this.blurReleaseTimer);
          this.blurReleaseTimer = null;
        }
        this.composerFocused = true;
      });
      input.addEventListener('blur', () => {
        this.composerFocused = false;
        if (this.blurReleaseTimer) clearTimeout(this.blurReleaseTimer);
        this.blurReleaseTimer = setTimeout(() => {
          this.blurReleaseTimer = null;
          const active = document.activeElement;
          if (!this.composerFocused && active !== this.inputEl && active !== this.welcomeInputEl && active !== this.historySearchEl) {
            this.mobHost?.setFocusable?.(false);
          }
        }, 80);
      });
    };
    bindFocusableInput(this.inputEl);
    bindFocusableInput(this.welcomeInputEl);
    bindFocusableInput(this.historySearchEl);

    // Clipboard image paste inside composer
    this.inputEl.addEventListener('paste', (e) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        this.#handleImageFile(file);
      }
    });

    // Drag-and-drop image attachments onto bubble
    this.el.addEventListener('dragover', (e) => {
      if (!this.isOpen || this.busy) return;
      if (e.dataTransfer?.types?.includes('Files')) {
        e.preventDefault();
        this.el.classList.add('is-dragover');
      }
    });
    this.el.addEventListener('dragleave', (e) => {
      if (!this.el.contains(e.relatedTarget)) this.el.classList.remove('is-dragover');
    });
    this.el.addEventListener('drop', (e) => {
      this.el.classList.remove('is-dragover');
      if (!this.isOpen || this.busy) return;
      const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type && f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        this.#handleImageFile(file);
      }
    });

    this.inputEl.addEventListener('input', () => this.#autoResizeInput());
    this.inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (this.menuOpen) { this.#setMenuOpen(false); return; }
        if (this.plusMenuOpen) { this.#setPlusMenuOpen(false); return; }
        if (this.modelMenuOpen) { this.#setModelMenuOpen(false); return; }
        if (this.historyOpen) { this.#setHistoryOpen(false); return; }
        if (this.mode === 'fullscreen') { this.exitFullscreen(); return; }
        if (this.mode === 'quick') { this.hideQuickChat(); return; }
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

  #completeOnboarding(rawName) {
    const clean = String(rawName || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
    const patch = { userName: clean, onboardingCompleted: true };
    Object.assign(this.settings, patch);
    if (this.mobHost?.saveSettings) {
      this.mobHost.saveSettings(patch).catch(() => {});
    } else if (this.mobHost?.setSettings) {
      this.mobHost.setSettings(patch);
    }
    this.welcomeOpen = false;
    this.welcomeEl.classList.add('hidden');
    this.welcomeInputEl.value = '';
    this.#showGreeting(true);
  }

  async #handleImageFile(file) {
    if (!this.scanHost?.attachImage || !file) return;
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await this.scanHost.attachImage({ dataUrl });
      if (!res || res.ok === false) {
        this.#setError(res?.error || 'Could not attach image.');
        return;
      }
      this.#setError('');
      this.hasCapture = true;
      this.pendingAttachment = {
        dataUrl: res.dataUrl || dataUrl,
        label: file.name || 'Image attachment',
        width: res.width || 0,
        height: res.height || 0,
        needsSend: true,
      };
      this.#syncAttachmentUi();
      this.#updateContextBadge();
      this.#updateVisionWarning();
    } catch (err) {
      this.#setError(err?.message || 'Could not attach image.');
    }
  }

  #clearPendingAttachment(clearMemory = false) {
    this.pendingAttachment = null;
    if (clearMemory) {
      this.hasCapture = false;
      this.scanHost?.clearMemory?.();
    }
    this.#syncAttachmentUi();
    this.#updateContextBadge();
    this.#updateVisionWarning();
  }

  #syncAttachmentUi() {
    const att = this.pendingAttachment;
    if (!att) {
      this.attachStripEl.classList.add('hidden');
      this.attachThumbEl.removeAttribute('src');
      return;
    }
    this.attachThumbEl.src = att.dataUrl;
    this.attachTitleEl.textContent = att.label || 'Screen region';
    this.attachSubEl.textContent = att.width && att.height
      ? `${att.width} × ${att.height} px · Ready to send`
      : 'Ready to send';
    this.attachStripEl.classList.remove('hidden');
  }

  #getActiveModelVisionStatus() {
    const cfg = this.activeConfig;
    const provider = cfg?.activeProvider || 'ollama';
    const modelId = cfg?.providerConfigs?.[provider]?.model || '';
    if (!modelId) return 'unverified';
    for (const grp of this.modelCatalog) {
      if (grp.providerId !== provider) continue;
      for (const m of grp.models) {
        const id = typeof m === 'string' ? m : (m?.id || m?.name || '');
        if (id === modelId && m && typeof m === 'object') {
          if (m.visionStatus) return m.visionStatus;
          if (m.vision === true) return 'supported';
          if (m.vision === false) return 'unsupported';
        }
      }
    }
    return 'unverified';
  }

  #updateVisionWarning() {
    const hasImg = Boolean(this.pendingAttachment || this.hasCapture);
    const status = this.#getActiveModelVisionStatus();
    if (hasImg && status === 'unsupported') {
      this.visionWarnTextEl.textContent = 'Selected model does not support images. Choose a vision-capable model.';
      this.visionWarnEl.classList.remove('hidden');
    } else {
      this.visionWarnEl.classList.add('hidden');
    }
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

  #setPlusMenuOpen(on) {
    this.plusMenuOpen = Boolean(on);
    this.plusMenuEl.classList.toggle('hidden', !this.plusMenuOpen);
    this.plusBtn.setAttribute('aria-expanded', String(this.plusMenuOpen));
  }

  #setHistoryOpen(on) {
    this.historyOpen = Boolean(on);
    this.historyEl.classList.toggle('hidden', !this.historyOpen);
    if (this.historyOpen) {
      this.#renderHistoryList();
    }
  }

  #setModelMenuOpen(on) {
    this.modelMenuOpen = Boolean(on);
    this.modelMenuEl.classList.toggle('hidden', !this.modelMenuOpen);
    this.modelBtn.setAttribute('aria-expanded', String(this.modelMenuOpen));
    if (this.modelMenuOpen) {
      this.#renderModelMenu();
      this.#loadModelCatalog(false);
    }
  }

  #setAiState(next) {
    if (this.glowResetTimer) {
      clearTimeout(this.glowResetTimer);
      this.glowResetTimer = null;
    }
    this.aiState = next;
    this.el.dataset.aiState = next;
    if (next === 'complete') {
      this.glowResetTimer = setTimeout(() => {
        this.glowResetTimer = null;
        if (this.aiState === 'complete') {
          this.aiState = 'idle';
          this.el.dataset.aiState = 'idle';
        }
      }, 1100);
    }
  }

  #autoResizeInput() {
    this.inputEl.style.height = 'auto';
    const next = Math.min(96, Math.max(34, this.inputEl.scrollHeight));
    this.inputEl.style.height = `${next}px`;
  }

  async #submitInput() {
    if (this.busy) return;
    const rawText = this.inputEl.value.trim();
    const hasPendingAtt = Boolean(this.pendingAttachment && this.pendingAttachment.needsSend);
    if (!rawText && !hasPendingAtt) return;

    const promptText = rawText || DEFAULT_REGION_PROMPT;
    this.inputEl.value = '';
    this.#autoResizeInput();

    if (hasPendingAtt) {
      const previewUrl = this.pendingAttachment?.dataUrl || '';
      this.pendingAttachment = null;
      this.#syncAttachmentUi();
      await this.#sendWithCurrentCapture(promptText, previewUrl);
      return;
    }

    await this.#sendChat(promptText);
  }

  #companionLabel() {
    return this.settings?.mob === 'axolotl' ? 'Axolotl' : 'Bee';
  }

  applyAppearance(s = this.settings) {
    this.settings = { ...this.settings, ...s };
    applyChatThemeVars(this.el, {
      ...this.settings,
      chatRadius: 15,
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
    if (this.wsProfileNameEl) {
      this.wsProfileNameEl.textContent = String(this.settings?.userName || '').trim() || 'Local User';
    }
    if (this.fsFrameEl) {
      this.fsFrameEl.dataset.corner = this.settings?.fullscreenBeeCorner === 'top-right' ? 'top-right' : 'bottom-right';
    }
    if (this.fsFrameLabelEl) {
      this.fsFrameLabelEl.textContent = this.#companionLabel();
    }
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
      if (px >= mr.left - pad && px <= mr.right + pad && py >= mr.top - pad && py <= mr.bottom + pad) return true;
    }
    if (this.plusMenuOpen) {
      const pr = this.plusMenuEl.getBoundingClientRect();
      if (px >= pr.left - pad && px <= pr.right + pad && py >= pr.top - pad && py <= pr.bottom + pad) return true;
    }
    if (this.modelMenuOpen) {
      const mmr = this.modelMenuEl.getBoundingClientRect();
      if (px >= mmr.left - pad && px <= mmr.right + pad && py >= mmr.top - pad && py <= mmr.bottom + pad) return true;
    }
    return false;
  }

  #updateContextBadge() {
    this.ctxEl.textContent = this.hasCapture ? 'Screen attached' : 'Chat only';
    this.ctxEl.classList.toggle('has-screen', this.hasCapture);
  }

  #saveActiveChat() {
    const nonGreeting = this.messages.filter((m) => !m.greeting && !m.streaming);
    if (nonGreeting.length === 0) return;

    const now = new Date().toISOString();
    if (!this.activeChatId) {
      this.activeChatId = `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    }
    const existingIdx = this.savedChats.findIndex((c) => c.id === this.activeChatId);
    const firstUser = nonGreeting.find((m) => m.role === 'user');
    const autoTitle = (firstUser?.text || 'Conversation').replace(/\s+/g, ' ').trim().slice(0, 42);

    const record = {
      id: this.activeChatId,
      title: existingIdx >= 0 ? (this.savedChats[existingIdx].title || autoTitle) : autoTitle,
      pinned: existingIdx >= 0 ? Boolean(this.savedChats[existingIdx].pinned) : false,
      updatedAt: now,
      // Strictly text-only — never store raw base64 screenshots in localStorage
      messages: nonGreeting.map((m) => (m.role === 'user'
        ? { role: 'user', text: String(m.text || '') }
        : {
            role: 'bee',
            observation: {
              screenType: m.observation?.screenType || 'chat',
              reply: String(m.observation?.reply || ''),
              errors: Array.isArray(m.observation?.errors) ? m.observation.errors : [],
              fixes: Array.isArray(m.observation?.fixes) ? m.observation.fixes : [],
              unclearNotes: Array.isArray(m.observation?.unclearNotes) ? m.observation.unclearNotes : [],
              hasScreen: Boolean(m.observation?.hasScreen),
            },
          })),
    };

    if (existingIdx >= 0) this.savedChats.splice(existingIdx, 1);
    this.savedChats.unshift(record);
    persistSavedChats(this.savedChats);
  }

  #renderHistoryList() {
    this.historyListEl.innerHTML = '';
    const q = this.historySearch;
    const sorted = [...this.savedChats]
      .filter((c) => {
        if (!q) return true;
        if ((c.title || '').toLowerCase().includes(q)) return true;
        return c.messages.some((m) => (m.text || m.observation?.reply || '').toLowerCase().includes(q));
      })
      .sort((a, b) => (Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

    if (sorted.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'bee-bubble__model-empty';
      empty.textContent = q ? 'No matching conversations.' : 'No saved chats yet.';
      this.historyListEl.appendChild(empty);
      return;
    }

    for (const chat of sorted) {
      const row = document.createElement('div');
      row.className = `bee-bubble__history-item${chat.id === this.activeChatId ? ' is-active' : ''}`;

      const meta = document.createElement('div');
      meta.className = 'bee-bubble__history-meta';
      const title = document.createElement('div');
      title.className = 'bee-bubble__history-title';
      title.textContent = `${chat.pinned ? '📌 ' : ''}${chat.title || 'Conversation'}`;
      const sub = document.createElement('div');
      sub.className = 'bee-bubble__history-sub';
      sub.textContent = `${chat.messages.length} msg · ${new Date(chat.updatedAt || Date.now()).toLocaleDateString()}`;
      meta.appendChild(title);
      meta.appendChild(sub);
      row.appendChild(meta);

      row.addEventListener('click', () => {
        this.#saveActiveChat();
        this.activeChatId = chat.id;
        this.messages = chat.messages.map((m) => ({ ...m }));
        this.lastUserPrompt = [...this.messages].reverse().find((m) => m.role === 'user')?.text || '';
        this.hasCapture = false;
        this.pendingAttachment = null;
        this.scanHost?.clearMemory?.();
        this.#syncAttachmentUi();
        this.#updateContextBadge();
        this.#updateVisionWarning();
        this.#setHistoryOpen(false);
        this.#renderMessages(true);
      });

      const pinBtn = document.createElement('button');
      pinBtn.type = 'button';
      pinBtn.className = 'bee-bubble__history-act';
      pinBtn.title = chat.pinned ? 'Unpin' : 'Pin';
      pinBtn.textContent = chat.pinned ? '★' : '☆';
      pinBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        chat.pinned = !chat.pinned;
        persistSavedChats(this.savedChats);
        this.#renderHistoryList();
      });

      const renBtn = document.createElement('button');
      renBtn.type = 'button';
      renBtn.className = 'bee-bubble__history-act';
      renBtn.title = 'Rename';
      renBtn.textContent = '✎';
      renBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = window.prompt('Rename conversation:', chat.title || '');
        if (next && next.trim()) {
          chat.title = next.trim().slice(0, 60);
          persistSavedChats(this.savedChats);
          this.#renderHistoryList();
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'bee-bubble__history-act';
      delBtn.title = 'Delete';
      delBtn.textContent = '🗑';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.savedChats = this.savedChats.filter((c) => c.id !== chat.id);
        if (this.activeChatId === chat.id) {
          this.activeChatId = null;
          this.#showGreeting();
        }
        persistSavedChats(this.savedChats);
        this.#renderHistoryList();
      });

      row.appendChild(pinBtn);
      row.appendChild(renBtn);
      row.appendChild(delBtn);
      this.historyListEl.appendChild(row);
    }
    this.#renderWorkspaceSidebar();
  }

  #dateBucket(iso) {
    const d = new Date(iso || Date.now());
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const diffDays = Math.round((startOfToday - startOfDay) / 86_400_000);
    if (diffDays <= 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays <= 7) return 'Previous 7 days';
    return 'Older';
  }

  #renderWorkspaceSidebar() {
    if (!this.wsListEl) return;
    this.wsListEl.innerHTML = '';
    const q = (this.wsSearchEl?.value || '').trim().toLowerCase();
    const filtered = this.savedChats.filter((c) => {
      if (!q) return true;
      if ((c.title || '').toLowerCase().includes(q)) return true;
      return c.messages.some((m) => (m.text || m.observation?.reply || '').toLowerCase().includes(q));
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'bee-bubble__model-empty';
      empty.textContent = q ? 'No matching conversations.' : 'No saved conversations yet.';
      this.wsListEl.appendChild(empty);
      return;
    }

    const pinned = filtered.filter((c) => c.pinned)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    const unpinned = filtered.filter((c) => !c.pinned)
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

    const appendGroup = (label, items) => {
      if (!items.length) return;
      const lbl = document.createElement('div');
      lbl.className = 'bee-ws-group-label';
      lbl.textContent = label;
      this.wsListEl.appendChild(lbl);
      for (const chat of items) {
        const row = document.createElement('div');
        row.className = `bee-ws-chat-row${chat.id === this.activeChatId ? ' is-active' : ''}`;
        const title = document.createElement('div');
        title.className = 'bee-ws-chat-title';
        title.textContent = chat.title || 'Conversation';
        row.appendChild(title);

        const acts = document.createElement('div');
        acts.className = 'bee-ws-chat-acts';

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'bee-bubble__history-act';
        pinBtn.title = chat.pinned ? 'Unpin' : 'Pin';
        pinBtn.textContent = chat.pinned ? '★' : '☆';
        pinBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          chat.pinned = !chat.pinned;
          persistSavedChats(this.savedChats);
          this.#renderHistoryList();
        });

        const renBtn = document.createElement('button');
        renBtn.type = 'button';
        renBtn.className = 'bee-bubble__history-act';
        renBtn.title = 'Rename';
        renBtn.textContent = '✎';
        renBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const next = window.prompt('Rename conversation:', chat.title || '');
          if (next && next.trim()) {
            chat.title = next.trim().slice(0, 60);
            persistSavedChats(this.savedChats);
            this.#renderHistoryList();
          }
        });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'bee-bubble__history-act';
        delBtn.title = 'Delete';
        delBtn.textContent = '✕';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (delBtn.dataset.confirm !== '1') {
            delBtn.dataset.confirm = '1';
            delBtn.textContent = 'Del?';
            setTimeout(() => {
              if (delBtn.isConnected) {
                delBtn.dataset.confirm = '';
                delBtn.textContent = '✕';
              }
            }, 2600);
            return;
          }
          this.savedChats = this.savedChats.filter((c) => c.id !== chat.id);
          if (this.activeChatId === chat.id) {
            this.activeChatId = null;
            this.#showGreeting();
          }
          persistSavedChats(this.savedChats);
          this.#renderHistoryList();
        });

        acts.appendChild(pinBtn);
        acts.appendChild(renBtn);
        acts.appendChild(delBtn);
        row.appendChild(acts);

        row.addEventListener('click', () => {
          this.#saveActiveChat();
          this.activeChatId = chat.id;
          this.messages = chat.messages.map((m) => ({ ...m }));
          this.lastUserPrompt = [...this.messages].reverse().find((m) => m.role === 'user')?.text || '';
          this.hasCapture = false;
          this.pendingAttachment = null;
          this.scanHost?.clearMemory?.();
          this.#syncAttachmentUi();
          this.#updateContextBadge();
          this.#updateVisionWarning();
          this.#renderMessages(true);
          this.#renderWorkspaceSidebar();
        });

        this.wsListEl.appendChild(row);
      }
    };

    appendGroup('Pinned', pinned);
    const buckets = new Map([['Today', []], ['Yesterday', []], ['Previous 7 days', []], ['Older', []]]);
    for (const chat of unpinned) {
      buckets.get(this.#dateBucket(chat.updatedAt)).push(chat);
    }
    for (const [label, items] of buckets.entries()) {
      appendGroup(label, items);
    }
  }

  #timeGreeting(name) {
    const h = new Date().getHours();
    const who = name ? `, ${name}` : '';
    if (h >= 5 && h < 12) return { title: `Good morning${who}.`, sub: 'What would you like to work on today?' };
    if (h >= 12 && h < 17) return { title: `Good afternoon${who}.`, sub: 'Ready to inspect a screen or tackle a question?' };
    if (h >= 17 && h < 22) return { title: `Good evening${who}.`, sub: 'Want to pick up where we left off?' };
    return { title: `Welcome back${who}.`, sub: 'Here whenever you need a quick answer.' };
  }

  #showGreeting(forceUseName = false) {
    const SESSION_KEY = 'minecraft_bee.session_greeted.v1';
    let alreadyGreeted = false;
    try { alreadyGreeted = sessionStorage.getItem(SESSION_KEY) === '1'; } catch { /* ignore */ }
    const name = String(this.settings?.userName || '').trim();
    const useName = Boolean(name) && (forceUseName || !alreadyGreeted);
    if (!alreadyGreeted) {
      try { sessionStorage.setItem(SESSION_KEY, '1'); } catch { /* ignore */ }
    }
    this.greetingCount += 1;
    const g = this.#timeGreeting(useName ? name : '');
    this.messages = [
      {
        role: 'bee',
        streaming: false,
        greeting: true,
        welcomeCard: true,
        welcomeTitle: g.title,
        welcomeSub: g.sub,
        observation: {
          screenType: 'chat',
          reply: `${g.title} ${g.sub}`,
          errors: [],
          fixes: [],
          unclearNotes: [],
        },
      },
    ];
    this.#renderMessages(true);
    this.#renderWorkspaceSidebar();
  }

  newChat() {
    this.#saveActiveChat();
    this.cancel();
    this.activeChatId = null;
    this.messages = [];
    this.lastUserPrompt = '';
    this.streamingMsgIndex = -1;
    this.#clearPendingAttachment(true);
    this.scanHost?.clearHistory?.();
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
    this.plusBtn.disabled = on;
    this.clearBtn.disabled = on;
    this.newBtn.disabled = on;
    // Keep composer editable while streaming so users can draft a follow-up without losing text.
    this.inputEl.disabled = false;
    this.sendBtn.disabled = on;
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
    if (cfg) this.activeConfig = cfg;
    const activeProvider = cfg?.activeProvider || (cfg?.scanMode === 'api' ? 'openai' : 'ollama');
    const isExternal = activeProvider !== 'ollama';
    const label = this.#providerLabel(cfg);
    const modelName = cfg?.providerConfigs?.[activeProvider]?.model || (isExternal ? cfg?.apiModel : cfg?.ollamaModel) || '';
    const shortModel = modelName ? modelName.replace(/:latest$/, '') : 'Select model';

    this.modelProviderEl.textContent = label;
    this.modelBtn.classList.toggle('is-api', isExternal);
    this.modelNameEl.textContent = shortModel;
    this.modelBtn.title = modelName ? `${label} · ${modelName} (click to switch)` : 'Select AI model';
    this.#updateVisionWarning();
  }

  async #loadModelCatalog(forceRefresh = false) {
    if (!this.scanHost || this.modelLoading) return;
    if (!forceRefresh && this.modelCatalog.length > 0) return;

    this.modelLoading = true;
    this.modelStatusNote = 'Checking available models...';
    this.#renderModelMenu();

    try {
      const cfg = await this.#getConfigSafe();
      if (cfg) this.#updateModeBadge(cfg);
      const entries = [];
      const errors = [];

      // Query Local (Ollama)
      try {
        const localRes = await this.scanHost.discoverModels?.('ollama');
        const list = Array.isArray(localRes?.models) ? localRes.models : [];
        if (list.length > 0) {
          entries.push({ group: 'Local', providerId: 'ollama', models: list });
        } else if (localRes && localRes.ok === false) {
          errors.push('Local Ollama is offline or returned no models.');
        }
      } catch {
        errors.push('Local Ollama is offline.');
      }

      // Query configured Cloud providers (only those with keys or custom endpoint; never expose keys)
      const cloudIds = ['openai', 'gemini', 'anthropic', 'custom'];
      for (const pid of cloudIds) {
        const pCfg = cfg?.providerConfigs?.[pid] || {};
        const configuredModel = typeof pCfg.model === 'string' ? pCfg.model.trim() : '';
        const isActive = cfg?.activeProvider === pid;
        if (!configuredModel && !isActive) continue;
        try {
          const res = await this.scanHost.discoverModels?.(pid);
          const list = Array.isArray(res?.models) && res.models.length > 0
            ? res.models
            : (configuredModel ? [configuredModel] : []);
          if (list.length > 0) {
            const pLabel = cfg?.providerMeta?.[pid]?.shortLabel || pid.toUpperCase();
            entries.push({ group: `Cloud · ${pLabel}`, providerId: pid, models: list });
          }
        } catch {
          if (configuredModel) {
            const pLabel = cfg?.providerMeta?.[pid]?.shortLabel || pid.toUpperCase();
            entries.push({ group: `Cloud · ${pLabel}`, providerId: pid, models: [configuredModel] });
          }
        }
      }

      this.modelCatalog = entries;
      this.modelStatusNote = entries.length === 0
        ? (errors[0] || 'No models found. Start Ollama or configure a provider in Dashboard.')
        : '';
    } finally {
      this.modelLoading = false;
      this.#renderModelMenu();
      this.#updateVisionWarning();
    }
  }

  async #switchModel(providerId, modelName) {
    if (!this.scanHost || !providerId || !modelName) return;
    if (this.busy) return;
    try {
      const cfg = this.activeConfig || (await this.#getConfigSafe());
      const nextProviderCfg = { ...(cfg?.providerConfigs?.[providerId] || {}), model: modelName };
      await this.scanHost.saveConfig({
        activeProvider: providerId,
        providerId,
        providerConfig: nextProviderCfg,
      });
      const updated = await this.#getConfigSafe();
      if (updated) this.#updateModeBadge(updated);
      this.#setModelMenuOpen(false);
    } catch (err) {
      this.#setError(err?.message || 'Could not switch model.');
      this.#setModelMenuOpen(false);
    }
  }

  #renderModelMenu() {
    this.modelMenuEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'bee-bubble__model-menu-head';
    const title = document.createElement('span');
    title.textContent = this.modelLoading ? 'Refreshing...' : 'Switch model';
    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'bee-bubble__model-refresh';
    refreshBtn.textContent = 'Refresh';
    refreshBtn.disabled = this.modelLoading;
    refreshBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#loadModelCatalog(true);
    });
    head.appendChild(title);
    head.appendChild(refreshBtn);
    this.modelMenuEl.appendChild(head);

    if (this.modelLoading && this.modelCatalog.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'bee-bubble__model-empty';
      empty.textContent = 'Checking local and configured cloud models...';
      this.modelMenuEl.appendChild(empty);
      return;
    }

    if (this.modelCatalog.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'bee-bubble__model-empty';
      empty.textContent = this.modelStatusNote || 'No models available. Start Ollama or configure a provider in Dashboard.';
      this.modelMenuEl.appendChild(empty);
      return;
    }

    const activeProvider = this.activeConfig?.activeProvider || 'ollama';
    const activeModel = this.activeConfig?.providerConfigs?.[activeProvider]?.model || '';

    for (const grp of this.modelCatalog) {
      const gLabel = document.createElement('div');
      gLabel.className = 'bee-bubble__model-group';
      gLabel.textContent = grp.group;
      this.modelMenuEl.appendChild(gLabel);

      for (const rawModel of grp.models) {
        const modelId = typeof rawModel === 'string' ? rawModel : (rawModel?.id || rawModel?.name || '');
        if (!modelId) continue;
        const vStatus = typeof rawModel === 'object'
          ? (rawModel.visionStatus || (rawModel.vision === true ? 'supported' : rawModel.vision === false ? 'unsupported' : 'unverified'))
          : 'unverified';
        const isCurrent = activeProvider === grp.providerId && activeModel === modelId;
        const item = document.createElement('button');
        item.type = 'button';
        item.className = `bee-bubble__model-item${isCurrent ? ' is-active' : ''}`;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(isCurrent));

        const lbl = document.createElement('span');
        lbl.className = 'bee-bubble__model-item-label';
        lbl.textContent = modelId.replace(/:latest$/, '');
        item.title = modelId;
        item.appendChild(lbl);

        const right = document.createElement('span');
        right.className = 'bee-bubble__model-right';
        if (vStatus === 'supported') {
          const vb = document.createElement('span');
          vb.className = 'bee-bubble__vbadge bee-bubble__vbadge--yes';
          vb.textContent = 'Vision';
          right.appendChild(vb);
        } else if (vStatus === 'unsupported') {
          const vb = document.createElement('span');
          vb.className = 'bee-bubble__vbadge bee-bubble__vbadge--no';
          vb.textContent = 'Text';
          right.appendChild(vb);
        }
        if (isCurrent) {
          const chk = document.createElement('span');
          chk.className = 'bee-bubble__model-check';
          chk.textContent = '✓';
          right.appendChild(chk);
        }
        item.appendChild(right);

        item.addEventListener('click', (e) => {
          e.stopPropagation();
          this.#switchModel(grp.providerId, modelId);
        });
        this.modelMenuEl.appendChild(item);
      }
    }
  }

  #isNearBottom() {
    return (this.bodyEl.scrollHeight - this.bodyEl.scrollTop - this.bodyEl.clientHeight) < 64;
  }

  #updateStreamingMessage(fullText) {
    const stick = this.#isNearBottom();
    if (this.aiState !== 'streaming') this.#setAiState('streaming');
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
        const uw = document.createElement('div');
        uw.className = 'bee-bubble__user-wrap';
        const q = document.createElement('div');
        q.className = 'bee-bubble__user';
        if (msg.imagePreview) {
          const img = document.createElement('img');
          img.className = 'bee-bubble__user-img';
          img.src = msg.imagePreview;
          img.alt = 'Attached screen capture';
          q.appendChild(img);
        }
        const textSpan = document.createElement('span');
        textSpan.textContent = msg.text;
        q.appendChild(textSpan);
        uw.appendChild(q);
        if (!this.busy) {
          const editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'bee-bubble__user-edit';
          editBtn.textContent = 'Edit';
          editBtn.addEventListener('click', () => {
            if (this.busy) return;
            this.inputEl.value = msg.text;
            this.#autoResizeInput();
            this.messages = this.messages.slice(0, i);
            this.#renderMessages(true);
            this.mobHost?.setFocusable?.(true);
            this.inputEl.focus();
          });
          uw.appendChild(editBtn);
        }
        this.contentEl.appendChild(uw);
        continue;
      }

      if (msg.welcomeCard) {
        const wc = document.createElement('div');
        wc.className = 'bee-welcome-card';

        const titleEl = document.createElement('h2');
        titleEl.className = 'bee-welcome-title';
        titleEl.textContent = msg.welcomeTitle || 'Welcome back.';
        wc.appendChild(titleEl);

        if (msg.welcomeSub) {
          const subEl = document.createElement('p');
          subEl.className = 'bee-welcome-sub';
          subEl.textContent = msg.welcomeSub;
          wc.appendChild(subEl);
        }

        const chips = document.createElement('div');
        chips.className = 'bee-welcome-chips';

        const scanChip = document.createElement('button');
        scanChip.type = 'button';
        scanChip.className = 'bee-welcome-chip';
        scanChip.textContent = 'Screen Scan';
        scanChip.addEventListener('click', () => {
          if (this.busy) return;
          this.scanScreenInChat();
        });
        chips.appendChild(scanChip);

        const askChip = document.createElement('button');
        askChip.type = 'button';
        askChip.className = 'bee-welcome-chip';
        askChip.textContent = 'Ask a question';
        askChip.addEventListener('click', () => {
          this.mobHost?.setFocusable?.(true);
          this.inputEl.focus();
        });
        chips.appendChild(askChip);

        const uploadChip = document.createElement('button');
        uploadChip.type = 'button';
        uploadChip.className = 'bee-welcome-chip';
        uploadChip.textContent = 'Upload image';
        uploadChip.addEventListener('click', () => {
          if (this.busy || !this.fileInputEl) return;
          this.fileInputEl.value = '';
          this.fileInputEl.click();
        });
        chips.appendChild(uploadChip);

        wc.appendChild(chips);
        this.contentEl.appendChild(wc);
        continue;
      }

      const wrap = document.createElement('div');
      wrap.className = 'bee-bubble__reply';

      const obs = msg.observation || {};
      if (obs.hasScreen) {
        const badge = document.createElement('span');
        badge.className = 'bee-bubble__type';
        badge.textContent = 'screen';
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
    this.#setPlusMenuOpen(false);
    this.#setHistoryOpen(false);
    this.#setError('');
    this.consentEl.classList.add('hidden');
    this.#clearPendingAttachment(true);
    this.labelEl.textContent = this.#companionLabel();
    this.scanHost?.clearHistory?.();

    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    if (cfg) this.applyAppearance(cfg);
    this.#setBusy(false);

    if (!this.settings.onboardingCompleted) {
      this.welcomeOpen = true;
      this.welcomeEl.classList.remove('hidden');
      this.welcomeInputEl.value = this.settings.userName || '';
      return;
    }
    this.welcomeOpen = false;
    this.welcomeEl.classList.add('hidden');
    this.#showGreeting();
  }

  /** Opens the floating panel and launches the Screen Scan region selection overlay. */
  async startScan() {
    this.applyAppearance(this.settings);
    const wasOpen = this.isOpen;
    this.isOpen = true;
    if (!wasOpen) this.onOpenChange?.(true);
    this.el.classList.add('open');
    this.#setMenuOpen(false);
    this.#setPlusMenuOpen(false);
    this.#setHistoryOpen(false);
    this.#setError('');
    this.consentEl.classList.add('hidden');
    this.labelEl.textContent = this.#companionLabel();
    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    if (cfg) this.applyAppearance(cfg);
    if (this.messages.length === 0) this.#showGreeting();
    await this.scanScreenInChat();
  }

  /** Opens the region selector overlay, shows preview thumbnail, and waits for user confirmation/prompt. */
  async scanScreenInChat() {
    if (this.busy) return;
    if (!this.scanHost) {
      this.#setError('Run with Electron (npm start) to use Screen Scan.');
      return;
    }
    if (!this.isOpen) {
      await this.startScan();
      return;
    }
    this.#setError('');
    this.consentEl.classList.add('hidden');

    if (typeof this.scanHost.selectRegion === 'function') {
      try {
        const res = await this.scanHost.selectRegion();
        if (!res || res.cancelled) return;
        this.hasCapture = true;
        this.pendingAttachment = {
          dataUrl: res.dataUrl,
          label: 'Screen region',
          width: res.width || 0,
          height: res.height || 0,
          needsSend: true,
        };
        this.#syncAttachmentUi();
        this.#updateContextBadge();
        const cfg = await this.#getConfigSafe();
        if (cfg) this.#updateModeBadge(cfg);
        this.#updateVisionWarning();
        // Warn clearly if active model is non-vision without silently switching or downloading
        if (this.#getActiveModelVisionStatus() === 'unsupported') {
          this.#setError('The selected model does not support images. Switch to a vision-capable model to analyze this capture.');
          return;
        }
        // Auto-submit the live screen analysis directly to the active conversation
        const typed = this.inputEl.value.trim();
        const promptText = typed || DEFAULT_REGION_PROMPT;
        this.inputEl.value = '';
        this.#autoResizeInput();
        this.pendingAttachment = null;
        this.#syncAttachmentUi();
        await this.#sendWithCurrentCapture(promptText, res.dataUrl);
      } catch (err) {
        this.#setError(err?.message || 'Could not select screen region.');
      }
      return;
    }

    // Fallback if preload lacks selectRegion
    try {
      await this.scanHost.captureToMemory();
      this.hasCapture = true;
      this.#updateContextBadge();
      await this.#sendWithCurrentCapture(DEFAULT_REGION_PROMPT);
    } catch (err) {
      this.#setError(err?.message || 'Could not capture the current screen.');
    }
  }

  async #sendWithCurrentCapture(promptText, imagePreview = '') {
    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    if (cfg) this.applyAppearance(cfg);

    const activeProvider = cfg?.activeProvider || (cfg?.scanMode === 'api' ? 'openai' : 'ollama');
    const isExternal = activeProvider !== 'ollama';
    const providerName = cfg?.providerMeta?.[activeProvider]?.label || this.#providerLabel(cfg);
    const activeModel = cfg?.providerConfigs?.[activeProvider]?.model || cfg?.apiModel || 'unconfigured model';

    if (isExternal) {
      if (activeProvider !== 'custom' && !cfg.hasApiKey) {
        this.#setError(`No ${providerName} API key configured. Open Dashboard → Screen Scan & AI to add one.`);
        return;
      }
      if (cfg.requireApiConsent !== false) {
        this.pendingRequest = { prompt: promptText, attachScreen: true, regenerate: false, imagePreview };
        this.consentTextEl.textContent = `Send your selected screen image to external provider ${providerName} (${activeModel})? Image processing may incur provider charges. The capture stays in memory only — no file is saved.`;
        this.consentEl.classList.remove('hidden');
        return;
      }
      await this.#runAnalyze(promptText, true, true, false, imagePreview);
      return;
    }

    await this.#runAnalyze(promptText, false, true, false, imagePreview);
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

  async #runAnalyze(prompt, confirmed, attachScreen = false, regenerate = false, imagePreview = '') {
    if (!this.scanHost || this.busy) return;
    if (prompt && !regenerate) {
      this.lastUserPrompt = prompt;
      const userMsg = { role: 'user', text: prompt };
      if (imagePreview) userMsg.imagePreview = imagePreview;
      this.messages.push(userMsg);
    } else if (regenerate && this.messages.length > 0 && this.messages[this.messages.length - 1].role === 'bee') {
      this.messages.pop();
    }
    this.streamingMsgIndex = -1;
    this.#renderMessages(true);
    this.#setBusy(true, attachScreen ? 'Analyzing selected image...' : 'Preparing answer...');
    this.#setAiState('thinking');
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
        this.#setAiState('error');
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
      this.#setAiState('complete');
      this.#renderMessages(this.#isNearBottom());
      this.#saveActiveChat();
    } catch (err) {
      this.#setBusy(false);
      this.#setAiState('error');
      this.streamingMsgIndex = -1;
      this.#setError(err.message || 'Analysis failed.');
    }
  }

  cancel() {
    this.scanHost?.cancel?.();
    this.#hideConsent(false);
    this.#setBusy(false);
    this.#setAiState('cancelled');
    if (this.streamingMsgIndex >= 0 && this.messages[this.streamingMsgIndex]) {
      this.messages[this.streamingMsgIndex].streaming = false;
      this.streamingMsgIndex = -1;
      this.#renderMessages();
    }
  }

  #setMode(next) {
    const prev = this.mode;
    if (prev === next) return;
    this.mode = next;
    this.el.dataset.mode = next;
    const isFs = next === 'fullscreen';
    if (this.fsBtn) {
      this.fsBtn.classList.toggle('is-active', isFs);
      this.fsBtn.setAttribute('aria-pressed', String(isFs));
      this.fsBtn.title = isFs ? 'Exit fullscreen chat (Esc)' : 'Enter fullscreen chat';
      this.fsBtn.setAttribute('aria-label', this.fsBtn.title);
    }
    this.positioned = false;
    this.onModeChange?.(next, prev);
  }

  toggleFullscreen() {
    if (!this.isOpen) return;
    if (this.mode === 'fullscreen') {
      this.exitFullscreen();
    } else {
      this.prevModeBeforeFullscreen = this.mode;
      this.#setMode('fullscreen');
      this.mobHost?.setFocusable?.(true);
      this.inputEl.focus();
    }
  }

  exitFullscreen() {
    if (this.mode !== 'fullscreen') return;
    const back = this.prevModeBeforeFullscreen === 'quick' ? 'quick' : 'companion';
    this.#setMode(back);
  }

  getFullscreenFrameRect() {
    if (!this.fsFrameEl) return null;
    const r = this.fsFrameEl.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return {
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2,
      width: r.width,
      height: r.height,
      corner: this.fsFrameEl.dataset.corner || 'bottom-right',
    };
  }

  async toggleQuickChat() {
    if (this.isOpen && this.mode === 'quick') {
      this.hideQuickChat();
      return;
    }
    this.applyAppearance(this.settings);
    const wasOpen = this.isOpen;
    const prev = this.mode;
    this.isOpen = true;
    this.el.classList.add('open');
    this.#setMenuOpen(false);
    this.#setPlusMenuOpen(false);
    this.#setHistoryOpen(false);
    this.#setModelMenuOpen(false);
    this.#setError('');
    this.consentEl.classList.add('hidden');
    this.labelEl.textContent = this.#companionLabel();
    this.mode = 'quick';
    this.el.dataset.mode = 'quick';
    if (this.fsBtn) {
      this.fsBtn.classList.remove('is-active');
      this.fsBtn.setAttribute('aria-pressed', 'false');
    }
    this.positioned = false;
    if (!wasOpen) this.onOpenChange?.(true);
    this.onModeChange?.('quick', prev);

    const cfg = await this.#getConfigSafe();
    this.#updateModeBadge(cfg);
    if (cfg) this.applyAppearance(cfg);

    if (!this.settings.onboardingCompleted) {
      this.welcomeOpen = true;
      this.welcomeEl.classList.remove('hidden');
      this.welcomeInputEl.value = this.settings.userName || '';
      this.mobHost?.setFocusable?.(true);
      this.welcomeInputEl.focus();
      return;
    }
    this.welcomeOpen = false;
    this.welcomeEl.classList.add('hidden');
    if (this.messages.length === 0) this.#showGreeting();
    this.mobHost?.setFocusable?.(true);
    setTimeout(() => this.inputEl.focus(), 40);
  }

  hideQuickChat() {
    if (!this.isOpen) return;
    this.#saveActiveChat();
    if (this.blurReleaseTimer) {
      clearTimeout(this.blurReleaseTimer);
      this.blurReleaseTimer = null;
    }
    const prev = this.mode;
    this.composerFocused = false;
    this.isOpen = false;
    this.positioned = false;
    this.resizing = false;
    this.#setMenuOpen(false);
    this.#setPlusMenuOpen(false);
    this.#setHistoryOpen(false);
    this.#setModelMenuOpen(false);
    this.el.classList.remove('open', 'is-resizing', 'is-dragover');
    this.inputEl.blur();
    this.mobHost?.setFocusable?.(false);
    this.mode = 'companion';
    this.el.dataset.mode = 'companion';
    this.onModeChange?.('hidden', prev);
    this.onOpenChange?.(false);
  }

  close() {
    if (!this.isOpen) return;
    if (this.mode === 'quick') {
      this.hideQuickChat();
      return;
    }
    const prev = this.mode;
    this.#saveActiveChat();
    if (this.blurReleaseTimer) {
      clearTimeout(this.blurReleaseTimer);
      this.blurReleaseTimer = null;
    }
    if (this.glowResetTimer) {
      clearTimeout(this.glowResetTimer);
      this.glowResetTimer = null;
    }
    this.composerFocused = false;
    this.isOpen = false;
    this.positioned = false;
    this.resizing = false;
    this.mode = 'companion';
    this.prevModeBeforeFullscreen = 'companion';
    this.el.dataset.mode = 'companion';
    if (this.fsBtn) {
      this.fsBtn.classList.remove('is-active');
      this.fsBtn.setAttribute('aria-pressed', 'false');
    }
    this.#setMenuOpen(false);
    this.#setPlusMenuOpen(false);
    this.#setHistoryOpen(false);
    this.#setModelMenuOpen(false);
    this.#setAiState('idle');
    this.#clearPendingAttachment(true);
    this.el.classList.remove('open', 'is-resizing', 'is-dragover');
    this.inputEl.blur();
    this.mobHost?.setFocusable?.(false);
    this.scanHost?.cancel?.();
    this.#hideConsent(false);
    this.#setBusy(false);
    this.#setError('');
    this.messages = [];
    this.activeChatId = null;
    this.streamingMsgIndex = -1;
    this.lastUserPrompt = '';
    this.contentEl.innerHTML = '';
    if (prev !== 'companion') this.onModeChange?.('companion', prev);
    this.onOpenChange?.(false);
  }

  /** Positions the Smoked Glass floating panel and subtle attached curved pointer toward the companion. */
  updatePosition(dt, petX, petTopY, petBottomY, petHalfW, viewW, viewH) {
    if (!this.isOpen || this.resizing) return;
    if (this.mode === 'fullscreen') {
      this.el.style.transform = 'translate3d(20px, 20px, 0)';
      if (this.pointerEl) this.pointerEl.dataset.side = 'hidden';
      return;
    }
    const w = this.el.offsetWidth || this.customW || DEFAULT_CHAT_W;
    const h = this.el.offsetHeight || this.customH || DEFAULT_CHAT_H;
    if (this.mode === 'quick') {
      const qx = Math.round(Math.max(MARGIN, (viewW - w) / 2));
      const qy = Math.round(Math.max(MARGIN, (viewH - h) / 2));
      this.el.style.transform = `translate3d(${qx}px, ${qy}px, 0)`;
      if (this.pointerEl) this.pointerEl.dataset.side = 'hidden';
      return;
    }
    const petMidY = (petTopY + petBottomY) / 2;

    let targetX;
    let targetY;
    let pointerSide = 'hidden';

    const fitsRight = petX + petHalfW + GAP + w <= viewW - MARGIN;
    const fitsLeft = petX - petHalfW - GAP - w >= MARGIN;

    if (fitsRight) {
      targetX = petX + petHalfW + GAP;
      targetY = petMidY - h * 0.52;
      pointerSide = 'left';
    } else if (fitsLeft) {
      targetX = petX - petHalfW - GAP - w;
      targetY = petMidY - h * 0.52;
      pointerSide = 'right';
    } else {
      targetX = petX - w / 2;
      targetY = petTopY - GAP - h;
      pointerSide = 'bottom';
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

    const px = Math.round(this.bx);
    const py = Math.round(this.by);
    this.el.style.transform = `translate3d(${px}px, ${py}px, 0)`;

    if (this.pointerEl) {
      this.pointerEl.dataset.side = pointerSide;
      if (pointerSide === 'left' || pointerSide === 'right') {
        const relY = Math.round(Math.max(30, Math.min(h - 30, petMidY - py)));
        this.pointerEl.style.left = '';
        this.pointerEl.style.top = `${relY}px`;
      } else if (pointerSide === 'bottom') {
        const relX = Math.round(Math.max(30, Math.min(w - 30, petX - px)));
        this.pointerEl.style.top = '';
        this.pointerEl.style.left = `${relX}px`;
      }
    }
  }
}
