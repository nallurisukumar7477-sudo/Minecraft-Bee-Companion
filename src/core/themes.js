/**
 * Unified Theme Token System for Minecraft Bee Companion.
 * Automatically adapts both the floating Chat Bubble and Dashboard to the selected
 * companion (Bee or Axolotl), with optional manual override and custom accent tint.
 */

export const VALID_CHAT_THEMES = new Set(['auto', 'bee', 'axolotl']);
export const VALID_BUBBLE_SIZES = new Set(['compact', 'adaptive', 'expanded']);
export const VALID_CHAT_SIZE_MODES = new Set(['compact', 'free']);
export const VALID_CHAT_MOTIONS = new Set(['normal', 'reduced']);
export const VALID_CONNECTOR_STYLES = new Set(['curved', 'minimal', 'hidden']);
export const VALID_SHADOW_LEVELS = new Set(['subtle', 'medium', 'strong']);
export const VALID_MSG_SPACING = new Set(['compact', 'comfortable', 'relaxed']);
export const VALID_BUBBLE_PLACEMENTS = new Set(['auto', 'left', 'right', 'top']);
export const VALID_GLASS_SURFACES = new Set(['frosted', 'balanced', 'solid']);
export const VALID_TEXT_SIZES = new Set(['small', 'default', 'large']);
export const VALID_THINKING_GLOWS = new Set(['subtle', 'off']);

export const DEFAULT_CHAT_W = 350;
export const DEFAULT_CHAT_H = 380;
export const LEGACY_DEFAULT_CHAT_W = 396;
export const LEGACY_DEFAULT_CHAT_H = 448;
export const MIN_CHAT_W = 300;
export const MIN_CHAT_H = 280;

export const GLASS_SURFACES = {
  frosted: {
    id: 'frosted',
    label: 'Frosted',
    bgAlpha: 0.72,
    composerAlpha: 0.56,
    inputAlpha: 0.62,
    codeAlpha: 0.74,
    blur: '18px',
    highlight: 'rgba(255, 255, 255, 0.14)',
  },
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    bgAlpha: 0.86,
    composerAlpha: 0.68,
    inputAlpha: 0.76,
    codeAlpha: 0.86,
    blur: '14px',
    highlight: 'rgba(255, 255, 255, 0.09)',
  },
  solid: {
    id: 'solid',
    label: 'Solid',
    bgAlpha: 0.96,
    composerAlpha: 0.88,
    inputAlpha: 0.92,
    codeAlpha: 0.96,
    blur: '0px',
    highlight: 'rgba(255, 255, 255, 0.06)',
  },
};

export const TEXT_SIZE_PX = {
  small: 12,
  default: 13,
  large: 14.5,
};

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
  const override = typeof settings?.chatAccentOverride === 'string' ? settings.chatAccentOverride.trim() : '';
  if (HEX_COLOR_RE.test(override)) {
    const rgb = hexToRgb(override);
    if (rgb) {
      const rgbStr = `${rgb.r}, ${rgb.g}, ${rgb.b}`;
      base.accent = override;
      base.accentHover = override;
      base.accentRgb = rgbStr;
      base.accentSoft = `rgba(${rgbStr}, 0.15)`;
      base.accentBorder = `rgba(${rgbStr}, 0.42)`;
      base.userBg = `rgba(${rgbStr}, 0.15)`;
      base.userBorder = `rgba(${rgbStr}, 0.32)`;
      base.glow = `rgba(${rgbStr}, 0.22)`;
      base.accentText = `rgb(${Math.min(255, rgb.r + 58)}, ${Math.min(255, rgb.g + 58)}, ${Math.min(255, rgb.b + 58)})`;
    }
  }
  return base;
}

export function shadowCssForIntensity(level = 'medium', accentRgb = '0, 0, 0') {
  if (level === 'subtle') {
    return '0 8px 22px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(255, 255, 255, 0.05) inset';
  }
  if (level === 'strong') {
    return `0 22px 52px rgba(0, 0, 0, 0.64), 0 4px 18px rgba(${accentRgb}, 0.14), 0 0 0 1px rgba(255, 255, 255, 0.07) inset`;
  }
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
  const glowPref = rawGlow === 'off' ? 'off' : (rawGlow === 'medium' ? 'medium' : 'subtle');
  const rawRadius = Number(settings?.chatRadius);
  const radius = Number.isFinite(rawRadius) ? Math.min(22, Math.max(8, Math.round(rawRadius))) : 15;
  const shadow = shadowCssForIntensity(settings?.chatShadow, t.accentRgb);
  const msgGap = messageGapForSpacing(settings?.chatSpacing);

  const bgCss = `rgba(${t.bgRgb}, ${glass.bgAlpha})`;
  const composerCss = `rgba(${t.composerRgb}, ${glass.composerAlpha})`;
  const inputCss = `rgba(${t.inputRgb}, ${glass.inputAlpha})`;
  const codeCss = `rgba(${t.codeRgb}, ${glass.codeAlpha})`;

  el.dataset.theme = t.id;
  el.dataset.glass = glass.id;
  el.dataset.glow = glowPref;
  el.style.setProperty('--bee-bg', bgCss);
  el.style.setProperty('--bee-bg-solid', `rgb(${t.bgRgb})`);
  el.style.setProperty('--bee-backdrop-blur', glass.blur);
  el.style.setProperty('--bee-inner-highlight', glass.highlight);
  el.style.setProperty('--bee-border', t.accentBorder);
  el.style.setProperty('--bee-accent', t.accent);
  el.style.setProperty('--bee-accent-hover', t.accentHover);
  el.style.setProperty('--bee-accent-rgb', t.accentRgb);
  el.style.setProperty('--bee-accent-text', t.accentText);
  el.style.setProperty('--bee-accent-soft', t.accentSoft);
  el.style.setProperty('--bee-surface', t.surface);
  el.style.setProperty('--bee-surface-hover', t.surfaceHover);
  el.style.setProperty('--bee-composer-bg', composerCss);
  el.style.setProperty('--bee-input-bg', inputCss);
  el.style.setProperty('--bee-code-bg', codeCss);
  el.style.setProperty('--bee-user-bg', t.userBg);
  el.style.setProperty('--bee-user-border', t.userBorder);
  el.style.setProperty('--bee-user-text', t.userText);
  el.style.setProperty('--bee-text', t.text);
  el.style.setProperty('--bee-muted', t.muted);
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
