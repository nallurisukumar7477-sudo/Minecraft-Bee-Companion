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

export const DEFAULT_CHAT_W = 396;
export const DEFAULT_CHAT_H = 448;
export const MIN_CHAT_W = 300;
export const MIN_CHAT_H = 280;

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
    bgRgb: '23, 24, 29',
    panelBg: '#1c1d22',
    surface: 'rgba(255, 255, 255, 0.045)',
    surfaceHover: 'rgba(255, 255, 255, 0.09)',
    composerBg: 'rgba(15, 16, 20, 0.72)',
    inputBg: '#101116',
    codeBg: '#0d0e13',
    accent: '#e8b84b',
    accentHover: '#f4ca64',
    accentRgb: '232, 184, 75',
    accentText: '#fde68a',
    accentSoft: 'rgba(232, 184, 75, 0.14)',
    accentBorder: 'rgba(232, 184, 75, 0.38)',
    borderBronze: 'rgba(180, 123, 43, 0.42)',
    userBg: 'rgba(232, 184, 75, 0.15)',
    userBorder: 'rgba(232, 184, 75, 0.30)',
    userText: '#fef3c7',
    text: '#f4f0e6',
    muted: '#a39c8e',
    btnText: '#141310',
    glow: 'rgba(232, 184, 75, 0.20)',
  },
  axolotl: {
    id: 'axolotl',
    label: 'Axolotl Rose',
    bgRgb: '26, 21, 26',
    panelBg: '#201a21',
    surface: 'rgba(255, 232, 242, 0.05)',
    surfaceHover: 'rgba(255, 232, 242, 0.10)',
    composerBg: 'rgba(18, 14, 19, 0.74)',
    inputBg: '#130f14',
    codeBg: '#0f0c11',
    accent: '#f472b6',
    accentHover: '#f9a8d4',
    accentRgb: '244, 114, 182',
    accentText: '#fbcfe8',
    accentSoft: 'rgba(244, 114, 182, 0.14)',
    accentBorder: 'rgba(244, 114, 182, 0.38)',
    borderBronze: 'rgba(232, 121, 249, 0.34)',
    userBg: 'rgba(244, 114, 182, 0.16)',
    userBorder: 'rgba(244, 114, 182, 0.32)',
    userText: '#fce7f3',
    text: '#f7eef3',
    muted: '#ae9aa6',
    btnText: '#1a1016',
    glow: 'rgba(244, 114, 182, 0.20)',
  },
};

export function resolveThemeId(settings = {}) {
  const pref = settings?.chatTheme;
  if (pref === 'bee' || pref === 'axolotl') return pref;
  return settings?.mob === 'axolotl' ? 'axolotl' : 'bee';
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
    return '0 8px 22px rgba(0, 0, 0, 0.34), 0 0 0 1px rgba(255, 255, 255, 0.04) inset';
  }
  if (level === 'strong') {
    return `0 22px 52px rgba(0, 0, 0, 0.64), 0 4px 18px rgba(${accentRgb}, 0.14), 0 0 0 1px rgba(255, 255, 255, 0.07) inset`;
  }
  return `0 14px 36px rgba(0, 0, 0, 0.48), 0 2px 10px rgba(${accentRgb}, 0.08), 0 0 0 1px rgba(255, 255, 255, 0.05) inset`;
}

export function messageGapForSpacing(spacing = 'comfortable') {
  if (spacing === 'compact') return '6px';
  if (spacing === 'relaxed') return '14px';
  return '10px';
}

export function applyChatThemeVars(el, settings = {}) {
  if (!el) return;
  const t = resolveThemeTokens(settings);
  const rawOpacity = Number(settings?.bubbleOpacity);
  const opacity = Number.isFinite(rawOpacity) ? Math.min(1, Math.max(0.72, rawOpacity)) : 0.95;
  const rawRadius = Number(settings?.chatRadius);
  const radius = Number.isFinite(rawRadius) ? Math.min(22, Math.max(8, Math.round(rawRadius))) : 14;
  const shadow = shadowCssForIntensity(settings?.chatShadow, t.accentRgb);
  const msgGap = messageGapForSpacing(settings?.chatSpacing);

  el.dataset.theme = t.id;
  el.style.setProperty('--bee-bg', `rgba(${t.bgRgb}, ${opacity})`);
  el.style.setProperty('--bee-bg-solid', `rgb(${t.bgRgb})`);
  el.style.setProperty('--bee-border', t.accentBorder);
  el.style.setProperty('--bee-accent', t.accent);
  el.style.setProperty('--bee-accent-hover', t.accentHover);
  el.style.setProperty('--bee-accent-rgb', t.accentRgb);
  el.style.setProperty('--bee-accent-text', t.accentText);
  el.style.setProperty('--bee-accent-soft', t.accentSoft);
  el.style.setProperty('--bee-surface', t.surface);
  el.style.setProperty('--bee-surface-hover', t.surfaceHover);
  el.style.setProperty('--bee-composer-bg', t.composerBg);
  el.style.setProperty('--bee-input-bg', t.inputBg);
  el.style.setProperty('--bee-code-bg', t.codeBg);
  el.style.setProperty('--bee-user-bg', t.userBg);
  el.style.setProperty('--bee-user-border', t.userBorder);
  el.style.setProperty('--bee-user-text', t.userText);
  el.style.setProperty('--bee-text', t.text);
  el.style.setProperty('--bee-muted', t.muted);
  el.style.setProperty('--bee-radius', `${radius}px`);
  el.style.setProperty('--bee-shadow', shadow);
  el.style.setProperty('--bee-msg-gap', msgGap);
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
