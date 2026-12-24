/**
 * Unified Theme Token System & Theme Studio Presets for Minecraft Bee Companion.
 * Adapts Companion Chat, Quick Chat, Fullscreen Workspace, and Dashboard seamlessly.
 */

export const VALID_CHAT_THEMES = new Set(['auto', 'bee', 'axolotl']);
export const VALID_BASE_THEMES = new Set(['system', 'dark', 'light']);
export const VALID_THEME_PRESETS = new Set([
  'smoked-charcoal',
  'midnight-graphite',
  'warm-slate',
  'minimal-paper',
  'bee-pixel',
  'axolotl-pixel',
  'honeycomb-night',
]);
export const VALID_MESSAGE_STYLES = new Set(['document', 'rows', 'panels']);
export const VALID_PIXEL_MODES = new Set(['auto', 'on', 'off']);
export const VALID_BUBBLE_SIZES = new Set(['compact', 'adaptive', 'expanded']);
export const VALID_CHAT_SIZE_MODES = new Set(['compact', 'free']);
export const VALID_CHAT_MOTIONS = new Set(['normal', 'reduced']);
export const VALID_CONNECTOR_STYLES = new Set(['curved', 'minimal', 'hidden']);
export const VALID_SHADOW_LEVELS = new Set(['subtle', 'medium', 'strong']);
export const VALID_MSG_SPACING = new Set(['compact', 'comfortable', 'relaxed']);
export const VALID_BUBBLE_PLACEMENTS = new Set(['auto', 'left', 'right', 'top']);
export const VALID_GLASS_SURFACES = new Set(['frosted', 'balanced', 'solid']);
export const VALID_TEXT_SIZES = new Set(['small', 'default', 'large']);
export const VALID_THINKING_GLOWS = new Set(['off', 'subtle', 'medium', 'strong']);

export const DEFAULT_CHAT_W = 350;
export const DEFAULT_CHAT_H = 380;
export const LEGACY_DEFAULT_CHAT_W = 396;
export const LEGACY_DEFAULT_CHAT_H = 448;
export const MIN_CHAT_W = 300;
export const MIN_CHAT_H = 280;

export const GLASS_SURFACES = {
  frosted: { id: 'frosted', label: 'Frosted', bgAlpha: 0.72, composerAlpha: 0.58, inputAlpha: 0.64, codeAlpha: 0.76, blur: '18px', highlight: 'rgba(255, 255, 255, 0.14)' },
  balanced: { id: 'balanced', label: 'Balanced', bgAlpha: 0.88, composerAlpha: 0.72, inputAlpha: 0.80, codeAlpha: 0.88, blur: '14px', highlight: 'rgba(255, 255, 255, 0.09)' },
  solid: { id: 'solid', label: 'Solid', bgAlpha: 0.97, composerAlpha: 0.92, inputAlpha: 0.95, codeAlpha: 0.97, blur: '0px', highlight: 'rgba(255, 255, 255, 0.06)' },
};

export const TEXT_SIZE_PX = { small: 12, default: 13, large: 14.5 };

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function hexToRgb(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (![r, g, b].every(Number.isFinite)) return null;
  return { r, g, b };
}

function isLightRgb(rgbStr) {
  const [r = 20, g = 21, b = 26] = String(rgbStr).split(',').map((n) => parseFloat(n.trim()));
  return (0.299 * r + 0.587 * g + 0.114 * b) > 160;
}

export const THEME_PRESETS = {
  'smoked-charcoal': {
    id: 'smoked-charcoal',
    label: 'Smoked Charcoal',
    mode: 'dark',
    bgHex: '#14151a',
    fgHex: '#f4f0e6',
    mutedHex: '#a39c8e',
    accentHex: '',
    pixel: false,
    previewBg: '#14151a',
    previewSurface: '#22242c',
    previewAccent: '#e8b84b',
  },
  'midnight-graphite': {
    id: 'midnight-graphite',
    label: 'Midnight Graphite',
    mode: 'dark',
    bgHex: '#0f131a',
    fgHex: '#e8eef7',
    mutedHex: '#8d9bb0',
    accentHex: '#60a5fa',
    pixel: false,
    previewBg: '#0f131a',
    previewSurface: '#18202c',
    previewAccent: '#60a5fa',
  },
  'warm-slate': {
    id: 'warm-slate',
    label: 'Warm Slate',
    mode: 'dark',
    bgHex: '#1c1917',
    fgHex: '#f5f0ea',
    mutedHex: '#a89f95',
    accentHex: '#d9a45b',
    pixel: false,
    previewBg: '#1c1917',
    previewSurface: '#292522',
    previewAccent: '#d9a45b',
  },
  'minimal-paper': {
    id: 'minimal-paper',
    label: 'Minimal Paper',
    mode: 'light',
    bgHex: '#f7f6f2',
    fgHex: '#1f2328',
    mutedHex: '#5c6470',
    accentHex: '#b47b2b',
    pixel: false,
    previewBg: '#f7f6f2',
    previewSurface: '#eceae4',
    previewAccent: '#b47b2b',
  },
  'bee-pixel': {
    id: 'bee-pixel',
    label: 'Bee Pixel',
    mode: 'dark',
    bgHex: '#16140f',
    fgHex: '#f7f1e3',
    mutedHex: '#afa38a',
    accentHex: '#e8b84b',
    pixel: true,
    pixelColor: '232, 184, 75',
    previewBg: '#16140f',
    previewSurface: '#242017',
    previewAccent: '#e8b84b',
  },
  'axolotl-pixel': {
    id: 'axolotl-pixel',
    label: 'Axolotl Pixel',
    mode: 'dark',
    bgHex: '#19131a',
    fgHex: '#f7eef3',
    mutedHex: '#b39ba8',
    accentHex: '#e879a8',
    pixel: true,
    pixelColor: '232, 121, 168',
    previewBg: '#19131a',
    previewSurface: '#261d27',
    previewAccent: '#e879a8',
  },
  'honeycomb-night': {
    id: 'honeycomb-night',
    label: 'Honeycomb Night',
    mode: 'dark',
    bgHex: '#12100b',
    fgHex: '#f8f2e4',
    mutedHex: '#aa9d81',
    accentHex: '#f59e0b',
    pixel: true,
    pixelColor: '245, 158, 11',
    previewBg: '#12100b',
    previewSurface: '#211c12',
    previewAccent: '#f59e0b',
  },
};

export const THEMES = {
  bee: {
    id: 'bee',
    label: 'Bee Gold',
    bgRgb: '20, 21, 26',
    panelBg: '#191a20',
    surface: 'rgba(255, 255, 255, 0.048)',
    surfaceHover: 'rgba(255, 255, 255, 0.095)',
    composerRgb: '14, 15, 20',
    inputRgb: '13, 14, 18',
    codeRgb: '11, 12, 16',
    composerBg: 'rgba(14, 15, 20, 0.68)',
    inputBg: 'rgba(13, 14, 18, 0.76)',
    codeBg: 'rgba(11, 12, 16, 0.86)',
    accent: '#e8b84b',
    accentHover: '#f4ca64',
    accentRgb: '232, 184, 75',
    accentText: '#fde68a',
    accentSoft: 'rgba(232, 184, 75, 0.14)',
    accentBorder: 'rgba(232, 184, 75, 0.32)',
    borderBronze: 'rgba(180, 123, 43, 0.42)',
    userBg: 'rgba(232, 184, 75, 0.15)',
    userBorder: 'rgba(232, 184, 75, 0.30)',
    userText: '#fef3c7',
    text: '#f4f0e6',
    muted: '#a39c8e',
    btnText: '#141310',
    glow: 'rgba(232, 184, 75, 0.22)',
  },
  axolotl: {
    id: 'axolotl',
    label: 'Axolotl Rose',
    bgRgb: '24, 19, 25',
    panelBg: '#1e1820',
    surface: 'rgba(255, 232, 242, 0.052)',
    surfaceHover: 'rgba(255, 232, 242, 0.105)',
    composerRgb: '16, 12, 18',
    inputRgb: '15, 11, 17',
    codeRgb: '12, 9, 14',
    composerBg: 'rgba(16, 12, 18, 0.68)',
    inputBg: 'rgba(15, 11, 17, 0.76)',
    codeBg: 'rgba(12, 9, 14, 0.86)',
    accent: '#f472b6',
    accentHover: '#f9a8d4',
    accentRgb: '244, 114, 182',
    accentText: '#fbcfe8',
    accentSoft: 'rgba(244, 114, 182, 0.14)',
    accentBorder: 'rgba(244, 114, 182, 0.34)',
    borderBronze: 'rgba(232, 121, 249, 0.34)',
    userBg: 'rgba(244, 114, 182, 0.16)',
    userBorder: 'rgba(244, 114, 182, 0.32)',
    userText: '#fce7f3',
    text: '#f7eef3',
    muted: '#ae9aa6',
    btnText: '#1a1016',
    glow: 'rgba(244, 114, 182, 0.22)',
  },
};

export function resolveThemeId(settings = {}) {
  const pref = settings?.chatTheme;
  if (pref === 'bee' || pref === 'axolotl') return pref;
  return settings?.mob === 'axolotl' ? 'axolotl' : 'bee';
}

export function resolveGlassSurface(settings = {}) {
  const raw = settings?.chatGlass;
  return VALID_GLASS_SURFACES.has(raw) ? GLASS_SURFACES[raw] : GLASS_SURFACES.balanced;
}

export function resolveTextSizePx(settings = {}) {
  const raw = settings?.chatTextSize;
  return VALID_TEXT_SIZES.has(raw) ? TEXT_SIZE_PX[raw] : TEXT_SIZE_PX.default;
}

export function resolveThemeTokens(settings = {}) {
  const id = resolveThemeId(settings);
  const base = { ...THEMES[id] };

  // Apply base theme mode (system | dark | light)
  const baseMode = VALID_BASE_THEMES.has(settings?.chatBaseTheme) ? settings.chatBaseTheme : 'dark';
  const prefersLight = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: light)').matches);
  const effectiveLight = baseMode === 'light' || (baseMode === 'system' && prefersLight);

  // Apply curated preset if selected
  const presetId = VALID_THEME_PRESETS.has(settings?.chatPreset) ? settings.chatPreset : 'smoked-charcoal';
  const preset = THEME_PRESETS[presetId] || THEME_PRESETS['smoked-charcoal'];

  let bgHex = preset.bgHex;
  let fgHex = preset.fgHex;
  let mutedHex = preset.mutedHex;
  let accentHex = preset.accentHex || base.accent;
  let light = preset.mode === 'light';

  if (effectiveLight && presetId === 'smoked-charcoal') {
    bgHex = THEME_PRESETS['minimal-paper'].bgHex;
    fgHex = THEME_PRESETS['minimal-paper'].fgHex;
    mutedHex = THEME_PRESETS['minimal-paper'].mutedHex;
    light = true;
  }

  // User explicit overrides
  if (typeof settings?.chatBgOverride === 'string' && HEX_COLOR_RE.test(settings.chatBgOverride.trim())) {
    bgHex = settings.chatBgOverride.trim();
    const bgRgbObj = hexToRgb(bgHex);
    if (bgRgbObj) light = isLightRgb(`${bgRgbObj.r}, ${bgRgbObj.g}, ${bgRgbObj.b}`);
  }
  if (typeof settings?.chatFgOverride === 'string' && HEX_COLOR_RE.test(settings.chatFgOverride.trim())) {
    fgHex = settings.chatFgOverride.trim();
  }
  if (typeof settings?.chatAccentOverride === 'string' && HEX_COLOR_RE.test(settings.chatAccentOverride.trim())) {
    accentHex = settings.chatAccentOverride.trim();
  }

  const bgRgbObj = hexToRgb(bgHex);
  if (bgRgbObj) {
    base.bgRgb = `${bgRgbObj.r}, ${bgRgbObj.g}, ${bgRgbObj.b}`;
    const delta = light ? -10 : -6;
    const clamp = (n) => Math.max(0, Math.min(255, n));
    base.composerRgb = `${clamp(bgRgbObj.r + delta)}, ${clamp(bgRgbObj.g + delta)}, ${clamp(bgRgbObj.b + delta)}`;
    base.inputRgb = light ? '255, 255, 255' : `${clamp(bgRgbObj.r - 4)}, ${clamp(bgRgbObj.g - 4)}, ${clamp(bgRgbObj.b - 4)}`;
    base.codeRgb = light ? '236, 234, 228' : `${clamp(bgRgbObj.r - 8)}, ${clamp(bgRgbObj.g - 8)}, ${clamp(bgRgbObj.b - 8)}`;
  }

  base.isLight = light;
  base.text = fgHex;
  base.muted = mutedHex;
  base.surface = light ? 'rgba(0, 0, 0, 0.04)' : 'rgba(255, 255, 255, 0.048)';
  base.surfaceHover = light ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.095)';
  base.presetId = presetId;
  base.pixel = settings?.chatPixelPattern === 'on'
    ? true
    : (settings?.chatPixelPattern === 'off' ? false : Boolean(preset.pixel));
  base.pixelColor = preset.pixelColor || base.accentRgb;
  const rawPxInt = Number(settings?.chatPixelIntensity);
  base.pixelIntensity = Number.isFinite(rawPxInt) ? Math.min(0.22, Math.max(0.03, rawPxInt)) : 0.09;

  const acRgb = hexToRgb(accentHex);
  if (acRgb) {
    const rgbStr = `${acRgb.r}, ${acRgb.g}, ${acRgb.b}`;
    base.accent = accentHex;
    base.accentHover = accentHex;
    base.accentRgb = rgbStr;
    base.accentSoft = `rgba(${rgbStr}, ${light ? 0.14 : 0.15})`;
    base.accentBorder = `rgba(${rgbStr}, ${light ? 0.45 : 0.36})`;
    base.userBg = `rgba(${rgbStr}, ${light ? 0.14 : 0.15})`;
    base.userBorder = `rgba(${rgbStr}, ${light ? 0.35 : 0.30})`;
    base.userText = light ? fgHex : `rgb(${Math.min(255, acRgb.r + 68)}, ${Math.min(255, acRgb.g + 68)}, ${Math.min(255, acRgb.b + 68)})`;
    base.glow = `rgba(${rgbStr}, 0.24)`;
    base.accentText = light ? `rgb(${Math.max(0, acRgb.r - 36)}, ${Math.max(0, acRgb.g - 36)}, ${Math.max(0, acRgb.b - 36)})` : `rgb(${Math.min(255, acRgb.r + 58)}, ${Math.min(255, acRgb.g + 58)}, ${Math.min(255, acRgb.b + 58)})`;
    if (!preset.pixelColor) base.pixelColor = rgbStr;
  }

  return base;
}

export function shadowCssForIntensity(level = 'medium', accentRgb = '0, 0, 0') {
  if (level === 'subtle') return '0 8px 22px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(255, 255, 255, 0.05) inset';
  if (level === 'strong') return `0 22px 52px rgba(0, 0, 0, 0.64), 0 4px 18px rgba(${accentRgb}, 0.14), 0 0 0 1px rgba(255, 255, 255, 0.07) inset`;
  return `0 16px 40px rgba(0, 0, 0, 0.48), 0 2px 12px rgba(${accentRgb}, 0.07), 0 1px 0 rgba(255, 255, 255, 0.07) inset`;
}

export function messageGapForSpacing(spacing = 'comfortable') {
  if (spacing === 'compact') return '6px';
  if (spacing === 'relaxed') return '14px';
  return '10px';
}

export function applyChatThemeVars(el, settings = {}) {
  if (!el) return;
  const t = resolveThemeTokens(settings);
  const glass = resolveGlassSurface(settings);
  const fontSize = resolveTextSizePx(settings);
  const rawGlow = settings?.chatThinkingGlow;
  const glowPref = VALID_THINKING_GLOWS.has(rawGlow) ? rawGlow : 'subtle';
  const msgStyle = VALID_MESSAGE_STYLES.has(settings?.chatMessageStyle) ? settings.chatMessageStyle : 'panels';
  const rawRadius = Number(settings?.chatRadius);
  const radius = Number.isFinite(rawRadius) ? Math.min(22, Math.max(8, Math.round(rawRadius))) : 15;
  const shadow = shadowCssForIntensity(settings?.chatShadow, t.accentRgb);
  const msgGap = messageGapForSpacing(settings?.chatSpacing);

  // Optional custom glow color override
  let glowRgb = t.accentRgb;
  if (typeof settings?.chatGlowColor === 'string' && HEX_COLOR_RE.test(settings.chatGlowColor.trim())) {
    const grgb = hexToRgb(settings.chatGlowColor.trim());
    if (grgb) glowRgb = `${grgb.r}, ${grgb.g}, ${grgb.b}`;
  }

  el.dataset.theme = t.id;
  el.dataset.preset = t.presetId;
  el.dataset.baseMode = t.isLight ? 'light' : 'dark';
  el.dataset.glass = glass.id;
  el.dataset.glow = glowPref;
  el.dataset.msgStyle = msgStyle;
  el.dataset.pixel = t.pixel ? 'on' : 'off';

  el.style.setProperty('--bee-bg', `rgba(${t.bgRgb}, ${glass.bgAlpha})`);
  el.style.setProperty('--bee-bg-solid', `rgb(${t.bgRgb})`);
  el.style.setProperty('--bee-sidebar-bg', t.isLight ? 'rgba(238, 236, 230, 0.96)' : `rgba(${t.composerRgb}, 0.94)`);
  el.style.setProperty('--bee-backdrop-blur', glass.blur);
  el.style.setProperty('--bee-inner-highlight', t.isLight ? 'rgba(255, 255, 255, 0.6)' : glass.highlight);
  el.style.setProperty('--bee-idle-border', t.isLight ? 'rgba(0, 0, 0, 0.12)' : 'rgba(255, 255, 255, 0.115)');
  el.style.setProperty('--bee-divider', t.isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.07)');
  el.style.setProperty('--bee-border', t.accentBorder);
  el.style.setProperty('--bee-accent', t.accent);
  el.style.setProperty('--bee-accent-hover', t.accentHover);
  el.style.setProperty('--bee-accent-rgb', t.accentRgb);
  el.style.setProperty('--bee-glow-rgb', glowRgb);
  el.style.setProperty('--bee-accent-text', t.accentText);
  el.style.setProperty('--bee-accent-soft', t.accentSoft);
  el.style.setProperty('--bee-surface', t.surface);
  el.style.setProperty('--bee-surface-hover', t.surfaceHover);
  el.style.setProperty('--bee-composer-bg', `rgba(${t.composerRgb}, ${glass.composerAlpha})`);
  el.style.setProperty('--bee-input-bg', `rgba(${t.inputRgb}, ${glass.inputAlpha})`);
  el.style.setProperty('--bee-code-bg', `rgba(${t.codeRgb}, ${glass.codeAlpha})`);
  el.style.setProperty('--bee-user-bg', t.userBg);
  el.style.setProperty('--bee-user-border', t.userBorder);
  el.style.setProperty('--bee-user-text', t.userText);
  el.style.setProperty('--bee-text', t.text);
  el.style.setProperty('--bee-muted', t.muted);
  el.style.setProperty('--bee-pixel-rgb', t.pixelColor);
  el.style.setProperty('--bee-pixel-alpha', String(t.pixelIntensity));
  el.style.setProperty('--bee-radius', `${radius}px`);
  el.style.setProperty('--bee-shadow', shadow);
  el.style.setProperty('--bee-msg-gap', msgGap);
  el.style.setProperty('--bee-font-size', `${fontSize}px`);
  return t;
}

export function applyDashboardThemeVars(rootEl, settings = {}) {
  if (!rootEl) return;
  const t = resolveThemeTokens(settings);
  rootEl.dataset.theme = t.id;
  rootEl.style.setProperty('--gold', t.accent);
  rootEl.style.setProperty('--gold-hover', t.accentHover);
  rootEl.style.setProperty('--gold-soft', t.accentSoft);
  rootEl.style.setProperty('--gold-glow', t.glow);
  rootEl.style.setProperty('--border-gold', t.accentBorder);
  rootEl.style.setProperty('--text-inverse', t.btnText);
  return t;
}
