/* -------------------------------------------------------------
   Minecraft Bee Companion — Approved Dashboard Controller
   Real 3D Bee/Axolotl previews, production SpeechBubble preview,
   real Save Changes persistence, and live Electron IPC bindings.
   ------------------------------------------------------------- */
import { PetPreview3D } from './PetPreview3D.js';
import {
  DEFAULT_CHAT_H,
  DEFAULT_CHAT_W,
  applyChatThemeVars,
  applyDashboardThemeVars,
} from '../core/themes.js';

(() => {
  'use strict';

  const mobHost = window.mobHost || null;
  const scanHost = window.scanHost || null;
  const dashHost = window.dashboardHost || null;

  const SIZE_PX = { tiny: 64, small: 100, medium: 140, large: 190 };
  const PX_TO_SIZE = { 64: 'tiny', 100: 'small', 140: 'medium', 190: 'large' };
  const PROVIDER_ORDER = ['openai', 'gemini', 'anthropic', 'custom', 'ollama'];

  const PROVIDER_LABELS = {
    openai: 'OpenAI',
    gemini: 'Google Gemini',
    anthropic: 'Anthropic Claude',
    custom: 'Custom OpenAI-Compatible',
    ollama: 'Local AI — Ollama',
  };

  const APPEARANCE_KEYS = [
    'mob',
    'petSize',
    'idleAnimation',
    'wingAnimation',
    'animSpeed',
    'chatTheme',
    'chatGlass',
    'chatTextSize',
    'chatThinkingGlow',
    'chatGlowColor',
    'chatBaseTheme',
    'chatPreset',
    'chatAccentOverride',
    'chatBgOverride',
    'chatFgOverride',
    'chatPixelPattern',
    'chatPixelIntensity',
    'chatMessageStyle',
    'chatSizeMode',
    'chatMotion',
    'chatCustomWidth',
    'chatCustomHeight',
  ];

  const state = {
    page: 'overview',
    beeState: 'idle',
    bubblePreviewState: 'response',
    previewAutoRotate: true,
    settings: {
      mob: 'bee',
      petSize: 100,
      autoWalk: true,
      walkSpeed: 1,
      idleSleepMin: 5,
      openAtLogin: false,
      idleAnimation: true,
      wingAnimation: true,
      animSpeed: 1,
      activeProvider: 'ollama',
      requireApiConsent: true,
      responseStyle: 'concise',
      explanationTone: 'beginner',
      imageDetail: 'auto',
      chatTheme: 'auto',
      chatGlass: 'balanced',
      chatTextSize: 'default',
      chatThinkingGlow: 'subtle',
      chatSizeMode: 'compact',
      chatMotion: 'normal',
      chatCustomWidth: DEFAULT_CHAT_W,
      chatCustomHeight: DEFAULT_CHAT_H,
      userName: '',
      onboardingCompleted: false,
      quickChatEnabled: true,
      quickChatShortcut: 'Alt+G',
      quickChatLocalModel: '',
      fullscreenBeeAnimation: true,
      fullscreenBeeCorner: 'bottom-right',
    },
    savedAppearance: null,
    dirtyAppearance: false,
    scanConfig: null,
    selectedProvider: 'ollama',
    providerDrafts: {},
    providerModels: {},
    providerChecks: {},
    ollamaStatus: { running: false, detail: 'Not checked yet' },
    lastError: null,
    reduceMotion: false,
  };

  let ovPreview = null;
  let appPreview = null;

  /* -------------------------------------------------------------
     Helpers
     ------------------------------------------------------------- */
  function cap(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sizeKeyFromPx(px) {
    if (PX_TO_SIZE[px]) return PX_TO_SIZE[px];
    const entries = Object.entries(SIZE_PX);
    entries.sort((a, b) => Math.abs(a[1] - px) - Math.abs(b[1] - px));
    return entries[0][0];
  }

  function snapshotAppearance(s) {
    const out = {};
    for (const k of APPEARANCE_KEYS) out[k] = s[k];
    return out;
  }

  function isAppearanceDirty() {
    if (!state.savedAppearance) return false;
    return APPEARANCE_KEYS.some((k) => state.settings[k] !== state.savedAppearance[k]);
  }

  function syncDirtyUi() {
    state.dirtyAppearance = isAppearanceDirty();
    const bar = document.getElementById('unsavedAppearanceBar');
    const restoreBtn = document.getElementById('btnRestoreAppearance');
    if (bar) bar.classList.toggle('hidden', !state.dirtyAppearance);
    if (restoreBtn) restoreBtn.disabled = !state.dirtyAppearance;
  }

  /* Compact sidebar icon badge */
  function miniMobGlyph(mob) {
    if (mob === 'axolotl') {
      return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="5" y="7" width="14" height="10" rx="3" fill="#f3b6ce" stroke="#2c2128" stroke-width="1.5"/>
        <rect x="8" y="10.5" width="2" height="2.4" rx="0.6" fill="#231c21"/>
        <rect x="14" y="10.5" width="2" height="2.4" rx="0.6" fill="#231c21"/>
      </svg>`;
    }
    return `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="7" width="16" height="10" rx="3" fill="#e8b84b" stroke="#211d14" stroke-width="1.5"/>
      <rect x="10" y="7.5" width="2.8" height="9" fill="#242018"/>
      <rect x="15" y="7.5" width="2.8" height="9" fill="#242018"/>
      <rect x="6" y="10.5" width="2.2" height="2.5" rx="0.6" fill="#181612"/>
    </svg>`;
  }

  /* -------------------------------------------------------------
     Toasts & Modals
     ------------------------------------------------------------- */
  function showToast(title, msg = '', kind = 'gold') {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `<span class="toast-dot"></span><div><div class="toast-title">${escapeHtml(title)}</div>${msg ? `<div class="toast-msg">${escapeHtml(msg)}</div>` : ''}</div>`;
    stack.appendChild(el);
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => el.remove(), 220);
    }, 3400);
  }

  const modalBackdrop = document.getElementById('modalBackdrop');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');
  const modalCancelBtn = document.getElementById('modalCancelBtn');
  const modalConfirmBtn = document.getElementById('modalConfirmBtn');
  let modalOnConfirm = null;

  function openModal({ title, bodyHtml, confirmLabel = 'Confirm', danger = false, hideCancel = false, onConfirm }) {
    modalTitle.textContent = title;
    modalBody.innerHTML = bodyHtml;
    modalConfirmBtn.textContent = confirmLabel;
    modalConfirmBtn.className = danger ? 'btn btn-danger' : 'btn btn-primary';
    modalCancelBtn.style.display = hideCancel ? 'none' : '';
    modalOnConfirm = onConfirm || null;
    modalBackdrop.classList.add('open');
  }
  function closeModal() {
    modalBackdrop.classList.remove('open');
    modalOnConfirm = null;
  }
  modalCancelBtn.addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });
  modalConfirmBtn.addEventListener('click', () => {
    const fn = modalOnConfirm;
    closeModal();
    if (typeof fn === 'function') fn();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalBackdrop.classList.contains('open')) closeModal();
  });

  /* -------------------------------------------------------------
     Sidebar Active Indicator & Page Transitions
     ------------------------------------------------------------- */
  function moveNavIndicator(activeBtn) {
    const indicator = document.getElementById('navIndicator');
    const primaryList = document.getElementById('navList');
    if (!activeBtn || !indicator || !primaryList) return;
    if (!primaryList.contains(activeBtn)) {
      indicator.style.opacity = '0';
      activeBtn.style.background = 'var(--bg-active)';
      activeBtn.style.border = '1px solid var(--border-default)';
      return;
    }
    document.querySelectorAll('#navListSystem .nav-item').forEach((b) => {
      b.style.background = '';
      b.style.border = '';
    });
    indicator.style.opacity = '1';
    const rect = activeBtn.getBoundingClientRect();
    const listRect = primaryList.getBoundingClientRect();
    indicator.style.transform = `translateY(${rect.top - listRect.top}px)`;
    indicator.style.height = `${rect.height}px`;
  }

  function syncPreviewActivity() {
    ovPreview?.setActive(state.page === 'overview' && !document.hidden);
    appPreview?.setActive(state.page === 'appearance' && !document.hidden);
    if (state.page === 'overview') ovPreview?.resize();
    if (state.page === 'appearance') appPreview?.resize();
  }

  let switching = false;
  function switchPage(pageId) {
    if (switching || pageId === state.page) return;
    const prev = document.getElementById(`page-${state.page}`);
    const next = document.getElementById(`page-${pageId}`);
    if (!next) return;
    switching = true;

    document.querySelectorAll('.nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.page === pageId);
      b.style.background = '';
      b.style.border = '';
    });
    moveNavIndicator(document.querySelector(`.nav-item[data-page="${pageId}"]`));
    document.getElementById('sidebar').classList.remove('mobile-open');

    if (prev) {
      prev.classList.remove('is-active');
      prev.classList.add('is-exiting');
    }
    setTimeout(() => {
      if (prev) prev.classList.remove('is-exiting');
      state.page = pageId;
      next.classList.add('is-active');
      document.getElementById('mainScroll').scrollTop = 0;
      syncPreviewActivity();
      if (pageId === 'advanced') refreshDiagnostics();
      switching = false;
    }, 150);
  }

  document.addEventListener('visibilitychange', syncPreviewActivity);
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });
  document.querySelectorAll('[data-nav-jump]').forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.navJump));
  });
  document.getElementById('mobileMenuBtn').addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('mobile-open');
  });
  window.addEventListener('resize', () => {
    moveNavIndicator(document.querySelector(`.nav-item[data-page="${state.page}"]`));
  });

  function syncSliderFill(el) {
    if (!el) return;
    const min = Number(el.min);
    const max = Number(el.max);
    const val = Number(el.value);
    const pct = max > min ? ((val - min) * 100) / (max - min) : 0;
    el.style.backgroundSize = `${pct}% 100%`;
  }

  function setSegmentedActive(containerId, attr, value) {
    document.querySelectorAll(`#${containerId} .seg-btn`).forEach((b) => {
      b.classList.toggle('active', String(b.dataset[attr]) === String(value));
    });
  }

  function setToggleState(id, on) {
    const el = document.getElementById(id);
    if (el) el.setAttribute('aria-checked', String(Boolean(on)));
  }

  /* -------------------------------------------------------------
     3D Previews Lifecycle
     ------------------------------------------------------------- */
  function init3DPreviews() {
    const ovHost = document.getElementById('ovMobPreview');
    const appHost = document.getElementById('appMobPreview');
    try {
      if (ovHost && !ovPreview) {
        ovPreview = new PetPreview3D(ovHost, {
          mob: state.settings.mob,
          petSize: state.settings.petSize,
          autoRotate: state.previewAutoRotate,
        });
      }
      if (appHost && !appPreview) {
        appPreview = new PetPreview3D(appHost, {
          mob: state.settings.mob,
          petSize: state.settings.petSize,
          autoRotate: state.previewAutoRotate,
        });
      }
      syncPreviewActivity();
    } catch (err) {
      showToast('3D preview error', err?.message || 'Could not initialize WebGL preview.', 'err');
    }
  }

  function sync3DPreviews() {
    const opts = {
      autoRotate: state.previewAutoRotate,
      idleAnimation: state.settings.idleAnimation !== false,
      wingAnimation: state.settings.wingAnimation !== false,
      animSpeed: Number(state.settings.animSpeed) || 1,
      reduceMotion: state.reduceMotion,
    };
    for (const p of [ovPreview, appPreview]) {
      if (!p) continue;
      p.setMob(state.settings.mob);
      p.setSize(state.settings.petSize);
      p.setOptions(opts);
    }
  }

  /* -------------------------------------------------------------
     Production SpeechBubble Preview Renderer
     ------------------------------------------------------------- */
  function renderBubblePreview() {
    const s = state.settings;
    const bp = document.getElementById('bubblePreviewBox');
    const dot = document.getElementById('bpDot');
    const lbl = document.getElementById('bpLabel');
    const badge = document.getElementById('bpModeBadge');
    const body = document.getElementById('bpBody');
    if (!bp) return;

    applyChatThemeVars(bp, {
      ...s,
      chatAccentOverride: '',
      chatRadius: 15,
      chatShadow: 'medium',
      chatSpacing: 'comfortable',
    });

    const isFree = s.chatSizeMode === 'free';
    bp.dataset.sizeMode = isFree ? 'free' : 'compact';
    bp.classList.toggle('no-transitions', s.chatMotion === 'reduced');
    bp.style.width = `${DEFAULT_CHAT_W}px`;
    if (lbl) lbl.textContent = s.mob === 'axolotl' ? 'Axolotl' : 'Bee';

    const ap = state.scanConfig?.activeProvider || s.activeProvider || 'ollama';
    const isExt = ap !== 'ollama';
    badge.textContent = isExt ? (state.scanConfig?.providerMeta?.[ap]?.shortLabel || cap(ap)) : 'Local';
    badge.classList.toggle('api', isExt);

    if (state.bubblePreviewState === 'scanning') {
      dot.className = 'bee-bubble__dot busy';
      bp.dataset.aiState = 'thinking';
      body.innerHTML = `<div class="bee-bubble__status"><span class="bee-bubble__spinner"></span><span>Analyzing your screen...</span></div>`;
    } else if (state.bubblePreviewState === 'error') {
      dot.className = 'bee-bubble__dot error';
      bp.dataset.aiState = 'error';
      body.innerHTML = `<div class="bee-bubble__error">HTTP 404 · Endpoint or model not found. Verify settings in Screen Scan &amp; AI.</div>`;
    } else {
      dot.className = 'bee-bubble__dot';
      bp.dataset.aiState = 'idle';
      body.innerHTML = `<div>Your ${s.mob === 'axolotl' ? 'Axolotl' : 'Bee'} companion is ready. Click to type or scan your screen in RAM only.</div>`;
    }
  }

  /* -------------------------------------------------------------
     Draft Provider Config Helpers
     ------------------------------------------------------------- */
  function initProviderDrafts(cfg) {
    const configs = cfg?.providerConfigs || {};
    const meta = cfg?.providerMeta || {};
    PROVIDER_ORDER.forEach((id) => {
      const saved = configs[id] || {};
      const m = meta[id] || {};
      state.providerDrafts[id] = {
        endpoint: id === 'ollama' ? (saved.url || m.defaultEndpoint || 'http://127.0.0.1:11434') : (saved.endpoint || m.defaultEndpoint || ''),
        model: saved.model || m.defaultModel || '',
        apiKeyInput: '',
        hasSavedKey: Boolean(saved.hasKey || (cfg?.hasKeyByProvider && cfg.hasKeyByProvider[id]) || (id === cfg?.activeProvider && cfg?.hasApiKey)),
      };
      if (!state.providerModels[id]) state.providerModels[id] = [];
      if (!state.providerChecks[id]) {
        state.providerChecks[id] = { auth: 'idle', model: 'idle', gen: 'idle', vision: 'idle' };
      }
    });
  }

  /* -------------------------------------------------------------
     Render All Controls & Previews
     ------------------------------------------------------------- */
  function renderOverviewAndAppearance() {
    const s = state.settings;
    const mob = s.mob || 'bee';
    const px = Number(s.petSize) || 100;
    const skey = sizeKeyFromPx(px);

    // Sync Dashboard theme smoothly to active companion / manual override.
    applyDashboardThemeVars(document.documentElement, { ...s, chatAccentOverride: '' });

    document.getElementById('miniMobIcon').innerHTML = miniMobGlyph(mob);
    document.getElementById('miniMobName').textContent = `${cap(mob)} · ${cap(skey)}`;
    document.getElementById('miniMobSub').textContent = `${px} px constant scale`;

    document.getElementById('ovMobTitle').textContent = cap(mob);
    document.getElementById('ovMobSub').textContent = `${cap(skey)} · ${px} px fixed scale`;
    document.getElementById('ovScaleTag').textContent = `${px} px · constant`;
    document.getElementById('appSizeReadout').textContent = `${px} px`;

    setSegmentedActive('mobSegmented', 'mob', mob);
    document.querySelectorAll('#sizeGrid .size-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.size === skey);
    });
    setToggleState('togPreviewRotate', state.previewAutoRotate);
    setToggleState('togIdleAnim', s.idleAnimation !== false);
    setToggleState('togWingAnim', s.wingAnimation !== false);

    const aSpeed = Math.min(2, Math.max(0.5, Number(s.animSpeed) || 1));
    const asSlider = document.getElementById('animSpeedSlider');
    asSlider.value = aSpeed;
    document.getElementById('animSpeedVal').textContent = `${aSpeed.toFixed(1)}×`;
    syncSliderFill(asSlider);

    setSegmentedActive('chatThemeSeg', 'themePref', s.chatTheme || 'auto');
    setSegmentedActive('chatGlassSeg', 'glass', s.chatGlass || 'balanced');
    setSegmentedActive('chatTextSizeSeg', 'textSize', s.chatTextSize || 'default');
    setSegmentedActive('chatSizeModeSeg', 'sizeMode', s.chatSizeMode === 'free' ? 'free' : 'compact');
    setSegmentedActive('chatMotionSeg', 'motion', s.chatMotion === 'reduced' ? 'reduced' : 'normal');
    const glowVal = ['off', 'subtle', 'medium', 'strong'].includes(s.chatThinkingGlow) ? s.chatThinkingGlow : 'subtle';
    setSegmentedActive('chatThinkingGlowSeg', 'glow', glowVal);
    const glowColorInput = document.getElementById('chatGlowColorInput');
    if (glowColorInput && document.activeElement !== glowColorInput) {
      glowColorInput.value = /^#[0-9a-fA-F]{6}$/.test(s.chatGlowColor || '') ? s.chatGlowColor : (s.mob === 'axolotl' ? '#e879a8' : '#e8b84b');
    }
    setSegmentedActive('chatBaseThemeSeg', 'baseTheme', ['system', 'dark', 'light'].includes(s.chatBaseTheme) ? s.chatBaseTheme : 'system');
    const activePreset = s.chatPreset || 'smoked-charcoal';
    document.querySelectorAll('#themePresetGrid [data-preset]').forEach((btn) => {
      const isAct = btn.dataset.preset === activePreset;
      btn.classList.toggle('btn-primary', isAct);
      btn.setAttribute('aria-pressed', String(isAct));
    });
    setSegmentedActive('chatMsgStyleSeg', 'msgStyle', ['document', 'rows', 'panels'].includes(s.chatMessageStyle) ? s.chatMessageStyle : 'document');
    setSegmentedActive('chatPixelModeSeg', 'pixelMode', ['auto', 'on', 'off'].includes(s.chatPixelPattern) ? s.chatPixelPattern : 'auto');
    const pxSlider = document.getElementById('chatPixelIntensitySlider');
    const pxVal = Number.isFinite(Number(s.chatPixelIntensity)) ? Math.min(0.22, Math.max(0.03, Number(s.chatPixelIntensity))) : 0.08;
    if (pxSlider) pxSlider.value = String(pxVal);
    const pxValEl = document.getElementById('chatPixelIntensityVal');
    if (pxValEl) pxValEl.textContent = `${Math.round(pxVal * 100)}%`;
    const acIn = document.getElementById('chatAccentOverrideInput');
    if (acIn && document.activeElement !== acIn && /^#[0-9a-fA-F]{6}$/.test(s.chatAccentOverride || '')) acIn.value = s.chatAccentOverride;
    const bgIn = document.getElementById('chatBgOverrideInput');
    if (bgIn && document.activeElement !== bgIn && /^#[0-9a-fA-F]{6}$/.test(s.chatBgOverride || '')) bgIn.value = s.chatBgOverride;
    const fgIn = document.getElementById('chatFgOverrideInput');
    if (fgIn && document.activeElement !== fgIn && /^#[0-9a-fA-F]{6}$/.test(s.chatFgOverride || '')) fgIn.value = s.chatFgOverride;
    const nameInput = document.getElementById('prefUserNameInput');
    if (nameInput && document.activeElement !== nameInput) {
      nameInput.value = s.userName || '';
    }
    setToggleState('togQuickChatEnabled', s.quickChatEnabled !== false);
    const scInput = document.getElementById('quickChatShortcutInput');
    if (scInput && document.activeElement !== scInput) {
      scInput.value = s.quickChatShortcut || 'Alt+G';
    }
    setToggleState('togFullscreenAnim', s.fullscreenBeeAnimation !== false);
    setSegmentedActive('fsCornerSeg', 'corner', s.fullscreenBeeCorner === 'top-right' ? 'top-right' : 'bottom-right');
    syncShortcutStatusUi(state.scanConfig?.shortcutStatus);

    // Movement controls
    setToggleState('togAutoWalk', s.autoWalk !== false);
    const speed = Math.min(2, Math.max(0.5, Number(s.walkSpeed) || 1));
    const msSlider = document.getElementById('moveSpeedSlider');
    msSlider.value = speed;
    document.getElementById('moveSpeedVal').textContent = `${speed.toFixed(1)}×`;
    syncSliderFill(msSlider);
    document.getElementById('boundaryDot').style.animationDuration = `${Math.max(1.8, 5.5 / speed).toFixed(2)}s`;
    setSegmentedActive('idleSleepSeg', 'min', s.idleSleepMin ?? 5);

    // Privacy toggles
    setToggleState('togConfirmExternal', s.requireApiConsent !== false);
    setToggleState('togOpenAtLogin', Boolean(s.openAtLogin));

    // Response settings
    setSegmentedActive('respLenSeg', 'val', s.responseStyle || 'concise');
    setSegmentedActive('respToneSeg', 'val', s.explanationTone || 'beginner');
    setSegmentedActive('imgDetailSeg', 'val', s.imageDetail || 'auto');

    // Status pills & action badge
    const stateStr = String(state.beeState || 'idle');
    const asleep = stateStr === 'sleep' || stateStr === 'sleepy';
    document.getElementById('topPetStatusDot').className = asleep ? 'status-dot paused' : 'status-dot';
    document.getElementById('topPetStatusText').textContent = `${cap(mob)} · ${stateStr}`;
    document.getElementById('ovStateChip').textContent = stateStr;
    document.getElementById('ovStateChip').className = asleep ? 'chip warn' : 'chip gold';
    document.getElementById('ovMoveStateChip').textContent = s.autoWalk === false ? 'Stationary' : asleep ? 'Sleeping' : 'Roaming';
    document.getElementById('ovMoveStateChip').className = asleep ? 'chip warn' : 'chip ok';

    const actionChip = document.getElementById('liveActionStateChip');
    if (actionChip) {
      actionChip.textContent = stateStr;
      actionChip.className = (stateStr === 'dance' || stateStr === 'wave' || stateStr === 'wake') ? 'chip gold' : 'chip';
    }

    // Active AI readout
    const ap = state.scanConfig?.activeProvider || s.activeProvider || 'ollama';
    document.getElementById('ovAiProvider').textContent = PROVIDER_LABELS[ap] || ap;
    document.getElementById('ovAiModel').textContent = state.providerDrafts[ap]?.model || state.scanConfig?.providerConfigs?.[ap]?.model || 'No model selected';
    document.getElementById('navAiBadge').textContent = ap === 'ollama' ? 'Local' : ap === 'gemini' ? 'Gemini' : cap(ap);

    // Ollama pill
    const oDot = document.getElementById('ovOllamaDot');
    const oTxt = document.getElementById('ovOllamaText');
    const oSub = document.getElementById('ovOllamaSub');
    oDot.className = state.ollamaStatus.running ? 'status-dot' : 'status-dot offline';
    oTxt.textContent = state.ollamaStatus.running ? 'Running' : 'Offline';
    oSub.textContent = state.ollamaStatus.detail;

    sync3DPreviews();
    renderBubblePreview();
    syncDirtyUi();
  }

  function updateProviderTabs() {
    const active = state.scanConfig?.activeProvider || state.settings.activeProvider || 'ollama';
    document.querySelectorAll('.provider-tab').forEach((tab) => {
      const pid = tab.dataset.provider;
      const draft = state.providerDrafts[pid];
      tab.classList.toggle('active', pid === state.selectedProvider);
      tab.classList.toggle('configured', pid === active || Boolean(draft?.hasSavedKey));
    });
  }

  function updateWizardBar() {
    const id = state.selectedProvider;
    const draft = state.providerDrafts[id] || {};
    const checks = state.providerChecks[id] || {};
    const active = state.scanConfig?.activeProvider || state.settings.activeProvider || 'ollama';
    const doneFlags = [
      id === 'ollama' || Boolean(draft.hasSavedKey || draft.apiKeyInput),
      Boolean(draft.model),
      checks.vision === 'pass',
      checks.auth === 'pass' && checks.model === 'pass',
      id === active,
    ];
    const firstUndone = doneFlags.findIndex((v) => !v);
    document.querySelectorAll('#wizardBar .wizard-step').forEach((s, i) => {
      s.classList.remove('done', 'current');
      if (doneFlags[i]) s.classList.add('done');
      else if (i === firstUndone) s.classList.add('current');
    });
  }

  function renderProviderPanel() {
    const id = state.selectedProvider;
    const isOllama = id === 'ollama';
    const meta = state.scanConfig?.providerMeta?.[id] || {};
    const draft = state.providerDrafts[id] || { endpoint: '', model: '', apiKeyInput: '', hasSavedKey: false };
    const models = state.providerModels[id] || [];
    const checks = state.providerChecks[id] || { auth: 'idle', model: 'idle', gen: 'idle', vision: 'idle' };
    const active = state.scanConfig?.activeProvider || state.settings.activeProvider || 'ollama';
    const isActive = id === active;
    const panel = document.getElementById('providerConfigPanel');
    const checkClass = (st) => (st === 'pass' ? 'pass' : st === 'fail' ? 'fail' : '');
    const checkText = (st) => (st === 'pass' ? 'Verified' : st === 'fail' ? 'Failed' : 'Not tested');
    const modelEntries = models
      .map((m) => (typeof m === 'string'
        ? { id: m, name: m, vision: null, visionStatus: 'unknown', reason: '' }
        : {
          id: m.id || m.name || '',
          name: m.name || m.id || '',
          vision: typeof m.vision === 'boolean' ? m.vision : null,
          visionStatus: m.visionStatus || (m.vision === true ? 'supported' : m.vision === false ? 'unsupported' : 'unknown'),
          reason: m.reason || '',
        }))
      .filter((m) => m.id);
    const modelOptions = [...new Set([draft.model, ...modelEntries.map((m) => m.id)])].filter(Boolean);
    const showOllamaDropdown = isOllama && modelEntries.length > 0;
    const isDeprecatedGemini = id === 'gemini' && (draft.model === 'gemini-2.5-flash' || draft.model === 'gemini-2.5-pro');

    panel.innerHTML = `
      <div class="panel-header">
        <div>
          <div class="panel-title">${escapeHtml(PROVIDER_LABELS[id] || meta.label || id)}</div>
          <div class="panel-subtitle">${isOllama
            ? 'Runs locally on your machine — screenshots never leave your PC.'
            : 'External API provider — credentials are OS-encrypted via Electron safeStorage.'}</div>
        </div>
        <span class="chip ${isActive ? 'gold' : ''}">${isActive ? 'Active provider' : 'Inactive'}</span>
      </div>
      ${isDeprecatedGemini ? `<div class="notice-bar warn"><span>⚠</span><div><strong>${escapeHtml(draft.model)}</strong> is deprecated. Refresh Models and pick a current Gemini vision model (such as <strong>gemini-3.5-flash-lite</strong> or <strong>gemini-3.8-flash</strong>).</div></div>` : ''}
      ${state.lastError && state.lastError.provider === id ? `<div class="notice-bar err"><span>!</span><div><strong>${escapeHtml(state.lastError.title || 'Check failed')}</strong> — ${escapeHtml(state.lastError.message || '')}${state.lastError.detail ? ` <span style="opacity:0.85;font-family:var(--font-mono);">(${escapeHtml(state.lastError.detail)})</span>` : ''}</div></div>` : ''}
      <div class="two-col-form">
        <div class="field">
          <div class="field-label-row"><label class="field-label" for="pEndpoint">${isOllama ? 'Ollama Service URL' : 'API Endpoint'}</label><span class="field-hint">Address Bee uses to reach the provider</span></div>
          <input class="input mono" id="pEndpoint" type="text" value="${escapeHtml(draft.endpoint)}" placeholder="${isOllama ? 'http://127.0.0.1:11434' : 'https://…'}" />
        </div>
        <div class="field">
          <div class="field-label-row"><label class="field-label" for="pKey">${isOllama ? 'Authentication' : 'API Key'}</label><span class="field-hint">${isOllama ? 'Local service needs no key' : draft.hasSavedKey ? 'Saved in OS safeStorage' : 'Private OS-encrypted credential'}</span></div>
          <input class="input mono" id="pKey" type="password" value="${escapeHtml(draft.apiKeyInput)}" placeholder="${isOllama ? 'Not required for Ollama' : draft.hasSavedKey ? 'Saved — enter new key to replace' : 'Paste API key…'}" ${isOllama ? 'disabled' : ''} />
        </div>
        <div class="field">
          <div class="field-label-row"><label class="field-label" for="pModel">Model ID</label><span class="field-hint">Specific model used for screen analysis</span></div>
          ${showOllamaDropdown ? `
            <select class="input mono" id="pModelSelect" aria-label="Installed Ollama models">
              <option value="">Select an installed vision model…</option>
              ${modelEntries.map((m) => {
                const disabled = m.vision === false;
                const badge = m.vision === true
                  ? 'Vision supported'
                  : m.visionStatus === 'unverified'
                    ? 'Unverified (disabled)'
                    : 'Text only (disabled)';
                return `<option value="${escapeHtml(m.id)}" ${m.id === draft.model ? 'selected' : ''} ${disabled ? 'disabled' : ''}>${escapeHtml(m.name)} — Installed · ${badge}</option>`;
              }).join('')}
            </select>
          ` : ''}
          <input class="input mono" id="pModel" list="pModelList" type="text" value="${escapeHtml(draft.model)}" placeholder="Enter or pick model ID…" ${showOllamaDropdown ? 'style="margin-top:6px;"' : ''} />
          <datalist id="pModelList">${modelOptions.map((m) => `<option value="${escapeHtml(m)}"></option>`).join('')}</datalist>
        </div>
        <div class="field">
          <div class="field-label-row"><span class="field-label">${isOllama ? 'Vision Test Timeout' : 'Credential Status'}</span><span class="field-hint">${isOllama ? 'First-time model load can take longer' : 'Never stored in frontend source'}</span></div>
          ${isOllama ? `
            <select class="input mono" id="pVisionTimeout" aria-label="Ollama vision test timeout">
              ${[30, 60, 90, 120, 180].map((sec) => `<option value="${sec}" ${(Number(draft.visionTimeoutSec) || 120) === sec ? 'selected' : ''}>${sec} seconds</option>`).join('')}
            </select>
          ` : `
            <div style="display:flex;align-items:center;gap:8px;height:36px;"><span class="chip ${draft.hasSavedKey ? 'ok' : ''}">${draft.hasSavedKey ? 'Key saved securely' : 'No key saved'}</span></div>
          `}
        </div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle);">
        <div style="font-size:11.5px;color:var(--text-tertiary);">${isOllama
          ? 'Test Connection verifies <strong>/api/show</strong> vision capability and runs a native <strong>POST /api/chat</strong> test using a tiny in-memory PNG — <strong>your desktop is never captured</strong>.'
          : 'Test Connection checks Auth, Model metadata, and a minimal text-only probe — <strong>no screenshot is sent</strong>.'}</div>
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn" id="btnRefreshModels">Refresh Models</button>
          <button type="button" class="btn" id="btnTestConn">Test Connection</button>
        </div>
      </div>
      <div class="checks-grid">
        <div class="check-tile ${checkClass(checks.auth)}"><div class="ct-label">${isOllama ? 'A · Service' : 'A · Auth'}</div><div class="ct-state">${checkText(checks.auth)}</div></div>
        <div class="check-tile ${checkClass(checks.model)}"><div class="ct-label">B · Model</div><div class="ct-state">${checkText(checks.model)}</div></div>
        <div class="check-tile ${checkClass(isOllama ? checks.vision : checks.gen)}"><div class="ct-label">${isOllama ? 'C · Vision Capability' : 'C · Generation'}</div><div class="ct-state">${checkText(isOllama ? checks.vision : checks.gen)}</div></div>
        <div class="check-tile ${checkClass(isOllama ? checks.gen : checks.vision)}"><div class="ct-label">${isOllama ? 'D · Vision Inference' : 'D · Vision'}</div><div class="ct-state">${checkText(isOllama ? checks.gen : checks.vision)}</div></div>
      </div>
      ${isOllama && draft.lastInferenceSample ? `<div class="notice-bar" style="margin-top:12px;"><span>✓</span><div><strong>Live image inference verified:</strong> ${escapeHtml(draft.lastInferenceSample)}</div></div>` : ''}
    `;

    panel.classList.remove('ai-panel-swap');
    void panel.offsetWidth;
    panel.classList.add('ai-panel-swap');

    panel.querySelector('#pEndpoint').addEventListener('input', (e) => { draft.endpoint = e.target.value; });
    const keyEl = panel.querySelector('#pKey');
    if (keyEl && !isOllama) keyEl.addEventListener('input', (e) => { draft.apiKeyInput = e.target.value; });
    const timeoutEl = panel.querySelector('#pVisionTimeout');
    if (timeoutEl) timeoutEl.addEventListener('change', (e) => { draft.visionTimeoutSec = Number(e.target.value) || 120; });
    const modelInputEl = panel.querySelector('#pModel');
    const modelSelectEl = panel.querySelector('#pModelSelect');
    if (modelSelectEl) {
      modelSelectEl.addEventListener('change', (e) => {
        draft.model = e.target.value;
        modelInputEl.value = draft.model;
        updateWizardBar();
        renderOverviewAndAppearance();
      });
    }
    modelInputEl.addEventListener('input', (e) => {
      draft.model = e.target.value;
      if (modelSelectEl) modelSelectEl.value = modelEntries.some((m) => m.id === draft.model && m.vision !== false) ? draft.model : '';
      updateWizardBar();
    });

    panel.querySelector('#btnRefreshModels').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (!scanHost) return;
      btn.classList.add('is-loading');
      btn.innerHTML = `<span class="spinner"></span>Refreshing…`;
      state.lastError = null;
      try {
        if (!isOllama && draft.apiKeyInput.trim()) {
          await scanHost.saveApiKey(draft.apiKeyInput.trim(), id);
          draft.apiKeyInput = '';
          draft.hasSavedKey = true;
        }
        const cfgPayload = isOllama ? { url: draft.endpoint.trim(), model: draft.model.trim() } : { endpoint: draft.endpoint.trim(), model: draft.model.trim() };
        const res = await scanHost.discoverModels({ provider: id, config: cfgPayload });
        if (res && res.ok === false) {
          const diag = res.diagnostics;
          const diagText = diag
            ? [
              diag.requestUrl ? `URL ${diag.requestUrl}` : '',
              diag.httpStatus != null ? `HTTP ${diag.httpStatus}` : '',
              typeof diag.modelCount === 'number' ? `${diag.modelCount} parsed` : '',
              diag.failedMetadataChecks?.length ? `${diag.failedMetadataChecks.length} metadata check(s) failed` : '',
            ].filter(Boolean).join(' · ')
            : (res.detail || '');
          state.lastError = {
            provider: id,
            title: res.errorTitle || 'Model discovery failed',
            message: res.error || 'Could not retrieve models from this provider.',
            detail: diagText,
          };
          state.providerModels[id] = Array.isArray(res.models) ? res.models : [];
          if (isOllama) {
            state.ollamaStatus = { running: false, detail: res.error || 'Service not running' };
            renderOverviewAndAppearance();
          }
          showToast('Model discovery failed', res.error || 'Check endpoint and credentials.', 'err');
          return;
        }
        const list = Array.isArray(res?.models) ? res.models : [];
        state.providerModels[id] = list;
        if (isOllama) {
          const visionList = list.filter((m) => m && m.vision);
          state.ollamaStatus = {
            running: true,
            detail: `${list.length} model(s) detected (${visionList.length} vision)`,
          };
          if (!draft.model) {
            const firstVision = visionList[0];
            if (firstVision) draft.model = firstVision.id || firstVision.name || '';
          }
          const diag = res?.diagnostics;
          if (diag?.failedMetadataChecks?.length) {
            state.lastError = {
              provider: id,
              title: 'Partial metadata warning',
              message: `Found ${list.length} model(s), but ${diag.failedMetadataChecks.length} metadata check(s) failed.`,
              detail: diag.failedMetadataChecks.map((f) => `${f.model}: ${f.error}`).join(', '),
            };
          } else if (res?.error) {
            state.lastError = {
              provider: id,
              title: 'Vision model required',
              message: res.error,
              detail: diag?.requestUrl ? `URL ${diag.requestUrl} · HTTP ${diag.httpStatus}` : '',
            };
          }
          renderOverviewAndAppearance();
          showToast('Models refreshed', `Found ${list.length} model(s) (${visionList.length} vision) for ${PROVIDER_LABELS[id]}.`, visionList.length > 0 ? 'ok' : 'warn');
        } else {
          if (!draft.model && list.length > 0) draft.model = typeof list[0] === 'string' ? list[0] : (list[0].id || list[0].name || '');
          showToast('Models refreshed', `Found ${list.length} model(s) for ${PROVIDER_LABELS[id]}.`, 'ok');
        }
      } catch (err) {
        state.lastError = { provider: id, title: 'Model discovery failed', message: err?.message || 'Could not list models.' };
        showToast('Model discovery failed', err?.message || 'Check endpoint and credentials.', 'err');
      } finally {
        renderProviderPanel();
        updateWizardBar();
      }
    });

    panel.querySelector('#btnTestConn').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (!scanHost) return;
      btn.classList.add('is-loading');
      btn.innerHTML = `<span class="spinner"></span>Testing A–D…`;
      state.lastError = null;
      try {
        if (!isOllama && draft.apiKeyInput.trim()) {
          await scanHost.saveApiKey(draft.apiKeyInput.trim(), id);
          draft.apiKeyInput = '';
          draft.hasSavedKey = true;
        }
        const cfgPayload = isOllama
          ? { url: draft.endpoint.trim(), model: draft.model.trim(), visionTimeoutSec: Number(draft.visionTimeoutSec) || 120 }
          : { endpoint: draft.endpoint.trim(), model: draft.model.trim() };
        const res = await scanHost.testProvider({ provider: id, config: cfgPayload, includeGenerationProbe: true });
        const c = res?.checks || {};
        if (isOllama) {
          draft.lastInferenceSample = res?.sampleResponse || c.visionInference?.sampleResponse || '';
          state.providerChecks[id] = {
            auth: c.auth?.ok ? 'pass' : c.auth ? 'fail' : (res?.ok ? 'pass' : 'fail'),
            model: c.model?.ok ? 'pass' : c.model ? 'fail' : 'idle',
            vision: c.visionCapability?.ok || res?.visionSupported ? 'pass' : (c.model?.ok ? 'fail' : 'idle'),
            gen: c.visionInference?.ok || res?.visionInferenceOk ? 'pass' : (c.visionCapability?.ok || res?.visionSupported ? 'fail' : 'idle'),
          };
          if (res?.ok) {
            showToast('Vision verified', `${draft.model || 'Ollama'} passed capability and live image inference.`, 'ok');
          } else {
            const stageLabel = res?.stage ? `Stage: ${res.stage.replace(/_/g, ' ')}` : '';
            state.lastError = {
              provider: id,
              title: res?.errorTitle || res?.title || 'Ollama test failed',
              message: res?.message || res?.error || 'One or more checks failed.',
              detail: [stageLabel, res?.detail].filter(Boolean).join(' · '),
            };
            showToast(res?.errorTitle || 'Ollama test failed', res?.message || res?.error || 'See diagnostic banner.', 'err');
          }
        } else {
          state.providerChecks[id] = {
            auth: c.auth?.ok ? 'pass' : c.auth ? 'fail' : (res?.ok ? 'pass' : 'fail'),
            model: c.model?.ok ? 'pass' : c.model ? 'fail' : (res?.ok ? 'pass' : 'fail'),
            gen: c.generation?.ok ? 'pass' : c.generation ? 'fail' : (res?.ok ? 'pass' : 'idle'),
            vision: c.vision?.ok || res?.visionSupported ? 'pass' : 'fail',
          };
          if (res?.ok) showToast('Connection verified', `${PROVIDER_LABELS[id]} passed checks (no screenshot sent).`, 'ok');
          else {
            state.lastError = { provider: id, title: res?.errorTitle || res?.title || 'Connection test failed', message: res?.message || res?.error || 'One or more checks failed.', detail: res?.detail || '' };
            showToast('Connection test failed', res?.message || 'See diagnostic banner.', 'err');
          }
        }
      } catch (err) {
        state.providerChecks[id] = { auth: 'fail', model: 'idle', gen: 'idle', vision: 'idle' };
        state.lastError = { provider: id, title: 'Connection failed', message: err?.message || 'Request failed.' };
        showToast('Connection failed', err?.message || 'Check endpoint and credentials.', 'err');
      } finally {
        renderProviderPanel();
        updateProviderTabs();
        updateWizardBar();
      }
    });
  }

  async function refreshOllamaStatus() {
    if (!scanHost?.checkOllama) return;
    try {
      const url = state.providerDrafts.ollama?.endpoint || 'http://127.0.0.1:11434';
      const res = await scanHost.checkOllama(url);
      if (res?.running || res?.ok) {
        const models = Array.isArray(res.models) ? res.models : [];
        const visionModels = Array.isArray(res.visionModels) ? res.visionModels : models.filter((m) => m && m.vision);
        state.providerModels.ollama = models;
        if (!state.providerDrafts.ollama.model && visionModels.length > 0) {
          state.providerDrafts.ollama.model = visionModels[0].id || visionModels[0].name || '';
        }
        state.ollamaStatus = {
          running: true,
          detail: `${models.length} model(s) detected (${visionModels.length} vision)`,
        };
      } else {
        state.ollamaStatus = { running: false, detail: res?.error || res?.message || 'Service not running' };
      }
    } catch {
      state.ollamaStatus = { running: false, detail: 'Unable to reach local service' };
    }
    renderOverviewAndAppearance();
    if (state.selectedProvider === 'ollama') {
      renderProviderPanel();
      updateWizardBar();
    }
  }

  async function refreshDiagnostics() {
    const out = document.getElementById('diagSnapshot');
    if (!dashHost?.getDiagnostics) {
      out.textContent = JSON.stringify({ note: 'Diagnostics unavailable outside Electron.' }, null, 2);
      return;
    }
    try {
      const diag = await dashHost.getDiagnostics();
      if (diag?.appVersion) document.getElementById('appVersionBadge').textContent = `v${diag.appVersion}`;
      out.textContent = JSON.stringify(diag, null, 2);
    } catch (err) {
      out.textContent = `Error reading diagnostics: ${err?.message || err}`;
    }
  }

  /* -------------------------------------------------------------
     Appearance Save / Restore Handlers (Real Persistence)
     ------------------------------------------------------------- */
  async function saveAppearanceChanges(btn) {
    const patch = snapshotAppearance(state.settings);
    if (btn) {
      btn.classList.add('is-loading');
      btn.innerHTML = `<span class="spinner"></span>Saving…`;
    }
    try {
      let ok = true;
      if (mobHost?.saveSettings) {
        const res = await mobHost.saveSettings(patch);
        if (res && res.ok === false) throw new Error(res.error || 'Could not save settings.');
        if (res?.settings) Object.assign(state.settings, res.settings);
      } else if (mobHost?.setSettings) {
        mobHost.setSettings(patch);
      } else {
        ok = false;
      }
      state.savedAppearance = snapshotAppearance(state.settings);
      syncDirtyUi();
      if (btn) {
        btn.classList.remove('is-loading');
        btn.classList.add('is-success');
        btn.textContent = 'Saved';
        setTimeout(() => { btn.classList.remove('is-success'); btn.textContent = 'Save Changes'; }, 1300);
      }
      if (ok) showToast('Appearance saved', `${cap(state.settings.mob)} · ${state.settings.petSize} px persisted to disk.`, 'ok');
    } catch (err) {
      if (btn) {
        btn.classList.remove('is-loading');
        btn.classList.add('is-error');
        btn.textContent = 'Error';
        setTimeout(() => { btn.classList.remove('is-error'); btn.textContent = 'Save Changes'; }, 1600);
      }
      showToast('Save failed', err?.message || 'Settings could not be persisted.', 'err');
    }
  }

  function restorePreviousAppearance() {
    if (!state.savedAppearance) return;
    Object.assign(state.settings, state.savedAppearance);
    renderOverviewAndAppearance();
    showToast('Previous values restored', 'Reverted unsaved appearance edits.');
  }

  /* -------------------------------------------------------------
     Control Bindings
     ------------------------------------------------------------- */
  document.getElementById('closeDashBtn').addEventListener('click', () => dashHost?.close());
  document.getElementById('btnStartBeeScan').addEventListener('click', () => {
    dashHost?.startBeeScan();
    showToast('Screen Scan triggered', 'Check your Bee companion for the attached speech bubble.', 'gold');
  });

  document.querySelectorAll('#mobSegmented .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.mob = btn.dataset.mob;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#sizeGrid .size-card').forEach((card) => {
    card.addEventListener('click', () => {
      state.settings.petSize = SIZE_PX[card.dataset.size] || 100;
      renderOverviewAndAppearance();
    });
  });
  document.getElementById('togPreviewRotate').addEventListener('click', () => {
    state.previewAutoRotate = !state.previewAutoRotate;
    setToggleState('togPreviewRotate', state.previewAutoRotate);
    sync3DPreviews();
  });
  document.getElementById('togIdleAnim').addEventListener('click', () => {
    state.settings.idleAnimation = !(state.settings.idleAnimation !== false);
    renderOverviewAndAppearance();
  });
  document.getElementById('togWingAnim').addEventListener('click', () => {
    state.settings.wingAnimation = !(state.settings.wingAnimation !== false);
    renderOverviewAndAppearance();
  });

  const asSlider = document.getElementById('animSpeedSlider');
  asSlider.addEventListener('input', () => {
    state.settings.animSpeed = Number(asSlider.value);
    document.getElementById('animSpeedVal').textContent = `${state.settings.animSpeed.toFixed(1)}×`;
    syncSliderFill(asSlider);
    sync3DPreviews();
    syncDirtyUi();
  });

  document.querySelectorAll('#bubbleStateTabs .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bubblePreviewState = btn.dataset.bstate;
      setSegmentedActive('bubbleStateTabs', 'bstate', state.bubblePreviewState);
      renderBubblePreview();
    });
  });
  document.querySelectorAll('#chatThemeSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatTheme = btn.dataset.themePref;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#chatGlassSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatGlass = btn.dataset.glass;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#chatTextSizeSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatTextSize = btn.dataset.textSize;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#chatSizeModeSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatSizeMode = btn.dataset.sizeMode;
      renderOverviewAndAppearance();
    });
  });
  const btnResetChatSize = document.getElementById('btnResetChatSize');
  if (btnResetChatSize) {
    btnResetChatSize.addEventListener('click', () => {
      state.settings.chatCustomWidth = DEFAULT_CHAT_W;
      state.settings.chatCustomHeight = DEFAULT_CHAT_H;
      renderOverviewAndAppearance();
      showToast('Chat size reset', `Returned to ${DEFAULT_CHAT_W}×${DEFAULT_CHAT_H} px.`, 'ok');
    });
  }
  document.querySelectorAll('#chatMotionSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatMotion = btn.dataset.motion;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#chatThinkingGlowSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatThinkingGlow = btn.dataset.glow;
      renderOverviewAndAppearance();
    });
  });
  document.getElementById('chatGlowColorInput')?.addEventListener('input', (e) => {
    state.settings.chatGlowColor = e.target.value;
    renderOverviewAndAppearance();
  });
  document.getElementById('btnResetGlowColor')?.addEventListener('click', () => {
    state.settings.chatGlowColor = '';
    renderOverviewAndAppearance();
  });
  document.querySelectorAll('#chatBaseThemeSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatBaseTheme = btn.dataset.baseTheme;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#themePresetGrid [data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatPreset = btn.dataset.preset;
      state.settings.chatAccentOverride = '';
      state.settings.chatBgOverride = '';
      state.settings.chatFgOverride = '';
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#chatMsgStyleSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatMessageStyle = btn.dataset.msgStyle;
      renderOverviewAndAppearance();
    });
  });
  document.querySelectorAll('#chatPixelModeSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.chatPixelPattern = btn.dataset.pixelMode;
      renderOverviewAndAppearance();
    });
  });
  document.getElementById('chatPixelIntensitySlider')?.addEventListener('input', (e) => {
    const val = Math.min(0.22, Math.max(0.03, Number(e.target.value) || 0.08));
    state.settings.chatPixelIntensity = val;
    const el = document.getElementById('chatPixelIntensityVal');
    if (el) el.textContent = `${Math.round(val * 100)}%`;
  });
  document.getElementById('chatAccentOverrideInput')?.addEventListener('input', (e) => {
    state.settings.chatAccentOverride = e.target.value;
    renderOverviewAndAppearance();
  });
  document.getElementById('chatBgOverrideInput')?.addEventListener('input', (e) => {
    state.settings.chatBgOverride = e.target.value;
    renderOverviewAndAppearance();
  });
  document.getElementById('chatFgOverrideInput')?.addEventListener('input', (e) => {
    state.settings.chatFgOverride = e.target.value;
    renderOverviewAndAppearance();
  });
  document.getElementById('btnResetCustomColors')?.addEventListener('click', () => {
    state.settings.chatAccentOverride = '';
    state.settings.chatBgOverride = '';
    state.settings.chatFgOverride = '';
    renderOverviewAndAppearance();
  });
  document.getElementById('btnResetThemeStudio')?.addEventListener('click', () => {
    state.settings.chatBaseTheme = 'system';
    state.settings.chatPreset = 'smoked-charcoal';
    state.settings.chatMessageStyle = 'document';
    state.settings.chatAccentOverride = '';
    state.settings.chatBgOverride = '';
    state.settings.chatFgOverride = '';
    state.settings.chatPixelPattern = 'auto';
    state.settings.chatPixelIntensity = 0.08;
    state.settings.chatGlowColor = '';
    state.settings.chatThinkingGlow = 'subtle';
    renderOverviewAndAppearance();
  });

  const saveUserNameFn = async (val) => {
    const clean = String(val || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
    state.settings.userName = clean;
    if (mobHost?.saveSettings) await mobHost.saveSettings({ userName: clean });
    else mobHost?.setSettings?.({ userName: clean });
    renderOverviewAndAppearance();
    showToast('Name updated', clean ? `Saved locally as "${clean}".` : 'Preferred name cleared.', 'ok');
  };
  document.getElementById('btnSaveUserName')?.addEventListener('click', () => {
    saveUserNameFn(document.getElementById('prefUserNameInput')?.value || '');
  });
  document.getElementById('btnClearUserName')?.addEventListener('click', () => {
    saveUserNameFn('');
  });
  document.getElementById('btnResetOnboarding')?.addEventListener('click', async () => {
    state.settings.onboardingCompleted = false;
    if (mobHost?.saveSettings) await mobHost.saveSettings({ onboardingCompleted: false });
    else mobHost?.setSettings?.({ onboardingCompleted: false });
    showToast('Welcome reset', 'Open companion chat to see the welcome screen again.', 'ok');
  });

  function syncShortcutStatusUi(st) {
    const el = document.getElementById('shortcutStatusText');
    if (!el || !st) return;
    if (!st.enabled) {
      el.textContent = 'Disabled';
      el.style.color = 'var(--text-muted, #9ca3af)';
    } else if (st.registered) {
      el.textContent = `Active (${st.shortcut})`;
      el.style.color = '#6ee7b7';
    } else {
      el.textContent = st.error || `Unavailable (${st.shortcut})`;
      el.style.color = '#fca5a5';
    }
  }
  // Keyboard shortcut recorder (supports Ctrl, Alt, Shift, Super/Windows + non-modifier key)
  let recordingShortcut = false;
  let pendingShortcut = '';

  function formatKeyEventToAccelerator(e) {
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.shiftKey) mods.push('Shift');
    if (e.metaKey) mods.push('Super');

    const k = e.key;
    const modOnly = new Set(['Control', 'Alt', 'Shift', 'Meta', 'OS', 'AltGraph']);
    if (modOnly.has(k)) {
      return { valid: false, preview: mods.length ? `${mods.join('+')}+…` : '' };
    }

    let keyName = k;
    if (k === ' ') keyName = 'Space';
    else if (k === 'ArrowUp') keyName = 'Up';
    else if (k === 'ArrowDown') keyName = 'Down';
    else if (k === 'ArrowLeft') keyName = 'Left';
    else if (k === 'ArrowRight') keyName = 'Right';
    else if (k === '+') keyName = 'Plus';
    else if (k.length === 1) keyName = k.toUpperCase();

    if (mods.length === 0 && keyName.length === 1 && /^[A-Z0-9]$/.test(keyName)) {
      // Discourage bare single-letter global hotkeys that steal normal typing.
      return { valid: false, preview: keyName, error: 'Add a modifier key (Ctrl, Alt, Shift, or Windows/Super).' };
    }
    const accel = [...mods, keyName].join('+');
    return { valid: true, accelerator: accel, preview: accel };
  }

  function setRecordingUi(on) {
    recordingShortcut = Boolean(on);
    const input = document.getElementById('quickChatShortcutInput');
    const btnRec = document.getElementById('btnRecordShortcut');
    const btnSave = document.getElementById('btnSaveShortcut');
    const btnCancel = document.getElementById('btnCancelShortcut');
    const hint = document.getElementById('shortcutRecordHint');
    if (btnRec) btnRec.classList.toggle('hidden', recordingShortcut);
    if (btnSave) btnSave.classList.toggle('hidden', !recordingShortcut);
    if (btnCancel) btnCancel.classList.toggle('hidden', !recordingShortcut);
    if (hint) hint.classList.toggle('hidden', !recordingShortcut);
    if (input) {
      input.style.borderColor = recordingShortcut ? 'var(--accent, #e8b84b)' : '';
      if (!recordingShortcut) {
        input.value = state.settings.quickChatShortcut || 'Alt+G';
        pendingShortcut = '';
      } else {
        pendingShortcut = '';
        input.value = 'Press keys…';
        input.focus();
      }
    }
  }

  function onShortcutKeyDown(e) {
    if (!recordingShortcut) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      setRecordingUi(false);
      return;
    }
    const res = formatKeyEventToAccelerator(e);
    const input = document.getElementById('quickChatShortcutInput');
    const hint = document.getElementById('shortcutRecordHint');
    if (res.valid) {
      pendingShortcut = res.accelerator;
      if (input) input.value = res.accelerator;
      if (hint) hint.textContent = `Detected: ${res.accelerator} — click Save to register and apply.`;
    } else {
      pendingShortcut = '';
      if (input && res.preview) input.value = res.preview;
      if (hint) hint.textContent = res.error || 'Press at least one non-modifier key (e.g., G, K, Space).';
    }
  }

  window.addEventListener('keydown', onShortcutKeyDown, true);
  window.addEventListener('beforeunload', () => {
    window.removeEventListener('keydown', onShortcutKeyDown, true);
  });

  async function applyShortcutValue(accel) {
    if (mobHost?.setShortcut) {
      const res = await mobHost.setShortcut(accel);
      if (res?.status) syncShortcutStatusUi(res.status);
      if (res?.ok) {
        state.settings.quickChatShortcut = res.status?.shortcut || accel;
        setRecordingUi(false);
        showToast('Shortcut registered', `Press ${state.settings.quickChatShortcut} to toggle Quick Chat.`, 'ok');
      } else {
        const hint = document.getElementById('shortcutRecordHint');
        if (hint && recordingShortcut) hint.textContent = res?.error || 'Could not register shortcut. Previous shortcut kept.';
        showToast('Shortcut conflict', res?.error || 'Could not register shortcut. Previous shortcut kept.', 'err');
      }
      return;
    }
    // Browser preview fallback
    state.settings.quickChatShortcut = accel;
    setRecordingUi(false);
  }

  document.getElementById('btnRecordShortcut')?.addEventListener('click', () => setRecordingUi(true));
  document.getElementById('btnCancelShortcut')?.addEventListener('click', () => setRecordingUi(false));
  document.getElementById('btnSaveShortcut')?.addEventListener('click', async () => {
    if (!pendingShortcut) {
      showToast('No shortcut recorded', 'Press a modifier + key combination first.', 'err');
      return;
    }
    await applyShortcutValue(pendingShortcut);
  });
  document.getElementById('btnResetShortcut')?.addEventListener('click', async () => {
    await applyShortcutValue('Alt+G');
  });

  document.getElementById('togQuickChatEnabled')?.addEventListener('click', async () => {
    const next = !(state.settings.quickChatEnabled !== false);
    state.settings.quickChatEnabled = next;
    setToggleState('togQuickChatEnabled', next);
    if (mobHost?.saveSettings) await mobHost.saveSettings({ quickChatEnabled: next });
    else mobHost?.setSettings?.({ quickChatEnabled: next });
    if (mobHost?.getShortcutStatus) syncShortcutStatusUi(await mobHost.getShortcutStatus());
  });
  document.getElementById('togFullscreenAnim')?.addEventListener('click', async () => {
    const next = !(state.settings.fullscreenBeeAnimation !== false);
    state.settings.fullscreenBeeAnimation = next;
    setToggleState('togFullscreenAnim', next);
    if (mobHost?.saveSettings) await mobHost.saveSettings({ fullscreenBeeAnimation: next });
    else mobHost?.setSettings?.({ fullscreenBeeAnimation: next });
  });
  document.querySelectorAll('#fsCornerSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const corner = btn.dataset.corner;
      state.settings.fullscreenBeeCorner = corner;
      setSegmentedActive('fsCornerSeg', 'corner', corner);
      if (mobHost?.saveSettings) await mobHost.saveSettings({ fullscreenBeeCorner: corner });
      else mobHost?.setSettings?.({ fullscreenBeeCorner: corner });
    });
  });
  mobHost?.onShortcutStatus?.(syncShortcutStatusUi);
  mobHost?.getShortcutStatus?.().then(syncShortcutStatusUi).catch(() => {});

  document.getElementById('btnSaveAppearance').addEventListener('click', (e) => saveAppearanceChanges(e.currentTarget));
  document.getElementById('btnSaveAppearanceBar').addEventListener('click', (e) => saveAppearanceChanges(e.currentTarget));
  document.getElementById('btnRestoreAppearance').addEventListener('click', restorePreviousAppearance);
  document.getElementById('btnDiscardAppearance').addEventListener('click', restorePreviousAppearance);

  // Movement
  const msSlider = document.getElementById('moveSpeedSlider');
  msSlider.addEventListener('input', () => {
    state.settings.walkSpeed = Number(msSlider.value);
    document.getElementById('moveSpeedVal').textContent = `${state.settings.walkSpeed.toFixed(1)}×`;
    syncSliderFill(msSlider);
    document.getElementById('boundaryDot').style.animationDuration = `${Math.max(1.8, 5.5 / state.settings.walkSpeed).toFixed(2)}s`;
  });
  document.getElementById('togAutoWalk').addEventListener('click', () => {
    state.settings.autoWalk = !(state.settings.autoWalk !== false);
    setToggleState('togAutoWalk', state.settings.autoWalk);
  });
  document.querySelectorAll('#idleSleepSeg .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.idleSleepMin = Number(btn.dataset.min);
      setSegmentedActive('idleSleepSeg', 'min', state.settings.idleSleepMin);
    });
  });
  document.getElementById('btnSaveMovement').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const patch = {
      autoWalk: state.settings.autoWalk !== false,
      walkSpeed: Number(state.settings.walkSpeed),
      idleSleepMin: Number(state.settings.idleSleepMin),
    };
    if (mobHost?.saveSettings) await mobHost.saveSettings(patch);
    else mobHost?.setSettings(patch);
    btn.classList.add('is-success');
    btn.textContent = 'Saved';
    showToast('Movement saved', `${patch.walkSpeed.toFixed(1)}× speed · idle sleep ${patch.idleSleepMin}m`, 'ok');
    renderOverviewAndAppearance();
    setTimeout(() => { btn.classList.remove('is-success'); btn.textContent = 'Save Movement'; }, 1300);
  });

  // Live Pet Actions (execute on actual desktop Bee + preview)
  function triggerPetAction(name) {
    dashHost?.triggerCommand(name);
    ovPreview?.playAction(name);
    appPreview?.playAction(name);
    showToast(`Action: ${cap(name)}`, 'Running on your desktop companion.', 'gold');
  }
  document.getElementById('btnCmdWave').addEventListener('click', () => triggerPetAction('wave'));
  document.getElementById('btnCmdDance').addEventListener('click', () => triggerPetAction('dance'));
  document.getElementById('btnCmdWake').addEventListener('click', () => triggerPetAction('wake'));
  document.getElementById('btnCmdIdle').addEventListener('click', () => triggerPetAction('idle'));

  // Provider tabs & save
  document.querySelectorAll('.provider-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.selectedProvider = tab.dataset.provider;
      state.lastError = null;
      updateProviderTabs();
      renderProviderPanel();
      updateWizardBar();
    });
  });
  document.getElementById('btnSaveProvider').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!scanHost) return;
    const id = state.selectedProvider;
    const isOllama = id === 'ollama';
    const draft = state.providerDrafts[id];
    btn.classList.add('is-loading');
    btn.innerHTML = `<span class="spinner"></span>Saving…`;
    try {
      if (!isOllama && draft.apiKeyInput.trim()) {
        await scanHost.saveApiKey(draft.apiKeyInput.trim(), id);
        draft.apiKeyInput = '';
        draft.hasSavedKey = true;
      }
      const cfg = await scanHost.saveConfig({
        activeProvider: id,
        providerId: id,
        providerConfig: isOllama
          ? { url: draft.endpoint.trim(), model: draft.model.trim() }
          : { endpoint: draft.endpoint.trim(), model: draft.model.trim() },
        responseStyle: state.settings.responseStyle,
        explanationTone: state.settings.explanationTone,
        imageDetail: state.settings.imageDetail,
      });
      state.scanConfig = cfg;
      state.settings.activeProvider = id;
      btn.classList.remove('is-loading');
      btn.classList.add('is-success');
      btn.textContent = 'Activated';
      showToast('Provider activated', `${PROVIDER_LABELS[id]} is now active.`, 'ok');
      updateProviderTabs();
      renderProviderPanel();
      updateWizardBar();
      renderOverviewAndAppearance();
      setTimeout(() => { btn.classList.remove('is-success'); btn.textContent = 'Save & Activate'; }, 1400);
    } catch (err) {
      btn.classList.remove('is-loading');
      btn.classList.add('is-error');
      btn.textContent = 'Error';
      showToast('Could not save provider', err?.message || 'Check endpoint URL.', 'err');
      setTimeout(() => { btn.classList.remove('is-error'); btn.textContent = 'Save & Activate'; }, 1800);
    }
  });

  function bindResponseSeg(id, key) {
    document.querySelectorAll(`#${id} .seg-btn`).forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.settings[key] = btn.dataset.val;
        setSegmentedActive(id, 'val', btn.dataset.val);
        if (scanHost?.saveConfig) await scanHost.saveConfig({ [key]: btn.dataset.val });
      });
    });
  }
  bindResponseSeg('respLenSeg', 'responseStyle');
  bindResponseSeg('respToneSeg', 'explanationTone');
  bindResponseSeg('imgDetailSeg', 'imageDetail');

  // Privacy & Advanced
  document.getElementById('togConfirmExternal').addEventListener('click', async () => {
    state.settings.requireApiConsent = !(state.settings.requireApiConsent !== false);
    setToggleState('togConfirmExternal', state.settings.requireApiConsent);
    if (scanHost?.saveConfig) await scanHost.saveConfig({ requireApiConsent: state.settings.requireApiConsent });
  });
  document.getElementById('togOpenAtLogin').addEventListener('click', () => {
    state.settings.openAtLogin = !state.settings.openAtLogin;
    setToggleState('togOpenAtLogin', state.settings.openAtLogin);
    mobHost?.setSettings({ openAtLogin: state.settings.openAtLogin });
  });
  document.getElementById('btnClearMemory').addEventListener('click', () => {
    scanHost?.clearMemory();
    showToast('RAM buffer cleared', 'Temporary in-memory screenshot discarded.', 'ok');
  });
  document.getElementById('btnOpenClearKeys').addEventListener('click', () => {
    const id = state.selectedProvider === 'ollama' ? 'openai' : state.selectedProvider;
    openModal({
      title: `Clear saved ${PROVIDER_LABELS[id]} API key?`,
      bodyHtml: `This removes the OS-encrypted API key for <strong>${escapeHtml(PROVIDER_LABELS[id])}</strong> from safeStorage.`,
      confirmLabel: 'Clear Key',
      danger: true,
      onConfirm: async () => {
        if (scanHost?.clearApiKey) {
          state.scanConfig = await scanHost.clearApiKey(id);
          if (state.providerDrafts[id]) state.providerDrafts[id].hasSavedKey = false;
          updateProviderTabs();
          renderProviderPanel();
          updateWizardBar();
          showToast('API key cleared', `${PROVIDER_LABELS[id]} credential removed.`, 'warn');
        }
      },
    });
  });

  document.getElementById('togReduceMotion').addEventListener('click', () => {
    state.reduceMotion = !state.reduceMotion;
    setToggleState('togReduceMotion', state.reduceMotion);
    document.documentElement.classList.toggle('reduce-motion', state.reduceMotion);
    sync3DPreviews();
    showToast(state.reduceMotion ? 'Reduced motion enabled' : 'Motion restored');
  });
  document.getElementById('btnRefreshDiag').addEventListener('click', refreshDiagnostics);

  function openResetModal() {
    openModal({
      title: 'Restore default settings?',
      bodyHtml: 'Resets appearance, animation, movement, and provider configuration defaults.',
      confirmLabel: 'Restore Defaults',
      danger: true,
      onConfirm: async () => {
        if (dashHost?.resetSettings) {
          const next = await dashHost.resetSettings();
          Object.assign(state.settings, next);
          state.savedAppearance = snapshotAppearance(state.settings);
        }
        if (scanHost?.getConfig) {
          state.scanConfig = await scanHost.getConfig();
          initProviderDrafts(state.scanConfig);
        }
        renderOverviewAndAppearance();
        updateProviderTabs();
        renderProviderPanel();
        updateWizardBar();
        refreshDiagnostics();
        showToast('Defaults restored', 'All settings returned to default values.', 'ok');
      },
    });
  }
  document.getElementById('btnOpenResetFromOverview').addEventListener('click', openResetModal);
  document.getElementById('btnOpenResetAdv').addEventListener('click', openResetModal);

  document.getElementById('btnOpenExportModal').addEventListener('click', async () => {
    await refreshDiagnostics();
    const jsonText = document.getElementById('diagSnapshot').textContent;
    openModal({
      title: 'Redacted Configuration JSON',
      bodyHtml: `<pre class="code-block" style="max-height:260px;">${escapeHtml(jsonText)}</pre>`,
      confirmLabel: 'Done',
      hideCancel: true,
    });
  });
  document.getElementById('btnCopyDiag').addEventListener('click', async () => {
    await refreshDiagnostics();
    const text = document.getElementById('diagSnapshot').textContent;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => showToast('Snapshot copied', 'Redacted JSON placed on your clipboard.', 'ok'))
        .catch(() => showToast('Copy unavailable', 'Select text manually.', 'warn'));
    }
  });

  /* -------------------------------------------------------------
     Live IPC Listeners & Clean Init
     ------------------------------------------------------------- */
  mobHost?.onSettings((s) => {
    if (s && typeof s === 'object' && !state.dirtyAppearance) {
      Object.assign(state.settings, s);
      state.savedAppearance = snapshotAppearance(state.settings);
      renderOverviewAndAppearance();
    }
  });
  dashHost?.onState((st) => {
    state.beeState = st || 'idle';
    renderOverviewAndAppearance();
  });
  window.addEventListener('beforeunload', () => {
    ovPreview?.dispose();
    appPreview?.dispose();
  });

  async function init() {
    try {
      if (mobHost?.getSettings) {
        const s = await mobHost.getSettings();
        if (s) Object.assign(state.settings, s);
      }
      if (dashHost?.getState) {
        state.beeState = (await dashHost.getState()) || 'idle';
      }
      if (scanHost?.getConfig) {
        const cfg = await scanHost.getConfig();
        state.scanConfig = cfg;
        state.selectedProvider = cfg?.activeProvider || state.settings.activeProvider || 'ollama';
        initProviderDrafts(cfg);
      } else {
        initProviderDrafts(null);
      }
    } catch (err) {
      showToast('Initialization notice', err?.message || 'Using default display values.', 'warn');
    }

    state.savedAppearance = snapshotAppearance(state.settings);
    init3DPreviews();
    renderOverviewAndAppearance();
    updateProviderTabs();
    renderProviderPanel();
    updateWizardBar();
    refreshOllamaStatus();
    refreshDiagnostics();

    requestAnimationFrame(() => {
      moveNavIndicator(document.querySelector('.nav-item.active'));
    });
    setTimeout(() => {
      document.getElementById('skeletonOverlay').classList.add('done');
    }, 220);
  }

  init();
})();
