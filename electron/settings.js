import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import {
  DEFAULT_PROVIDER_CONFIGS,
  VALID_IMAGE_DETAILS,
  VALID_PROVIDERS,
  VALID_RESPONSE_STYLES,
  VALID_TONES,
  cloneDefaultProviderConfigs,
} from './providers.js';

export const SIZES = { tiny: 64, small: 100, medium: 140, large: 190 };
export const MOBS = { bee: 'Bee', axolotl: 'Axolotl' };

export const DEFAULTS = {
  mob: 'bee',
  petSize: SIZES.medium,
  autoWalk: true,
  walkSpeed: 1,
  idleSleepMin: 5,
  openAtLogin: false,
  // Legacy keys kept synced for compatibility
  scanMode: 'ollama',
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: '',
  apiEndpoint: 'https://api.openai.com/v1/chat/completions',
  apiModel: '',
  // Multi-provider independent configs
  activeProvider: 'ollama',
  providerConfigs: cloneDefaultProviderConfigs(),
  requireApiConsent: true,
  responseStyle: 'concise',
  explanationTone: 'beginner',
  imageDetail: 'auto',
  idleAnimation: true,
  wingAnimation: true,
  animSpeed: 1,
  bubbleSize: 'compact',
  bubbleWidth: 350,
  bubbleFontSize: 13,
  bubbleOpacity: 0.86,
  bubblePlacement: 'auto',
  chatTheme: 'auto',
  chatAccentOverride: '',
  chatMaxHeight: 380,
  chatRadius: 15,
  chatShadow: 'medium',
  chatConnector: 'curved',
  chatSpacing: 'comfortable',
  chatTransitions: true,
  chatReduceMotion: false,
  // Upgrade 2.1 / 2.2: Free resize & Smoked Glass controls
  chatSizeMode: 'compact',
  chatMotion: 'normal',
  chatCustomWidth: 350,
  chatCustomHeight: 380,
  chatGlass: 'balanced',
  chatTextSize: 'default',
  chatThinkingGlow: 'subtle',
  chatGlowColor: '',
  chatBaseTheme: 'dark',
  chatPreset: 'smoked-charcoal',
  chatBgOverride: '',
  chatFgOverride: '',
  chatPixelPattern: 'auto',
  chatPixelIntensity: 0.09,
  chatMessageStyle: 'panels',
  // Personalization (local only; never sent to AI providers unnecessarily)
  userName: '',
  onboardingCompleted: false,
  // Quick Chat & Fullscreen controls
  quickChatEnabled: true,
  quickChatShortcut: 'Alt+G',
  quickChatLocalModel: '',
  fullscreenBeeAnimation: true,
  fullscreenBeeCorner: 'bottom-right',
};

const VALID_SCAN_MODES = new Set(['ollama', 'api']);
const VALID_BUBBLE_SIZES = new Set(['compact', 'adaptive', 'expanded']);
const VALID_BUBBLE_PLACEMENTS = new Set(['auto', 'left', 'right', 'top']);
const VALID_CHAT_THEMES = new Set(['auto', 'bee', 'axolotl']);
const VALID_CHAT_SHADOWS = new Set(['subtle', 'medium', 'strong']);
const VALID_CHAT_CONNECTORS = new Set(['curved', 'minimal', 'hidden']);
const VALID_CHAT_SPACINGS = new Set(['compact', 'comfortable', 'relaxed']);
const VALID_CHAT_SIZE_MODES = new Set(['compact', 'free']);
const VALID_CHAT_MOTIONS = new Set(['normal', 'reduced']);
const VALID_CHAT_GLASS = new Set(['frosted', 'balanced', 'solid']);
const VALID_CHAT_TEXT_SIZES = new Set(['small', 'default', 'large']);
const VALID_CHAT_THINKING_GLOWS = new Set(['off', 'subtle', 'medium', 'strong']);
const VALID_BASE_THEMES = new Set(['system', 'dark', 'light']);
const VALID_THEME_PRESETS = new Set(['smoked-charcoal', 'midnight-graphite', 'warm-slate', 'minimal-paper', 'bee-pixel', 'axolotl-pixel', 'honeycomb-night']);
const VALID_MESSAGE_STYLES = new Set(['document', 'rows', 'panels']);
const VALID_PIXEL_MODES = new Set(['auto', 'on', 'off']);
const VALID_FULLSCREEN_CORNERS = new Set(['bottom-right', 'top-right']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const file = () => path.join(app.getPath('userData'), 'settings.json');

function sanitizeProviderConfigs(raw, legacy = {}) {
  const out = cloneDefaultProviderConfigs();
  const src = raw && typeof raw === 'object' ? raw : {};

  for (const id of Object.keys(DEFAULT_PROVIDER_CONFIGS)) {
    const entry = src[id];
    if (entry && typeof entry === 'object') {
      if (id === 'ollama') {
        if (typeof entry.url === 'string' && entry.url.trim()) out.ollama.url = entry.url.trim();
        if (typeof entry.model === 'string') out.ollama.model = entry.model.trim();
      } else {
        if (typeof entry.endpoint === 'string') out[id].endpoint = entry.endpoint.trim();
        if (typeof entry.model === 'string') out[id].model = entry.model.trim();
        if (id === 'anthropic' && typeof entry.apiVersion === 'string' && entry.apiVersion.trim()) {
          out.anthropic.apiVersion = entry.apiVersion.trim();
        }
        if (id === 'custom' && typeof entry.authHeader === 'string' && entry.authHeader.trim()) {
          out.custom.authHeader = entry.authHeader.trim();
        }
      }
    }
  }

  // Migrate legacy single-provider settings if new fields were empty.
  if (!src.ollama && typeof legacy.ollamaUrl === 'string' && legacy.ollamaUrl.trim()) {
    out.ollama.url = legacy.ollamaUrl.trim();
  }
  if (!src.ollama && typeof legacy.ollamaModel === 'string' && legacy.ollamaModel.trim()) {
    out.ollama.model = legacy.ollamaModel.trim();
  }
  if (!src.openai && typeof legacy.apiEndpoint === 'string' && legacy.apiEndpoint.includes('openai.com')) {
    out.openai.endpoint = legacy.apiEndpoint.trim();
    if (typeof legacy.apiModel === 'string') out.openai.model = legacy.apiModel.trim();
  } else if (!src.custom && typeof legacy.apiEndpoint === 'string' && legacy.apiEndpoint.trim() && !legacy.apiEndpoint.includes('openai.com')) {
    out.custom.endpoint = legacy.apiEndpoint.trim();
    if (typeof legacy.apiModel === 'string') out.custom.model = legacy.apiModel.trim();
  }

  return out;
}

export function loadSettings() {
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(file(), 'utf8'));
  } catch {
    stored = {};
  }
  const settings = { ...DEFAULTS, providerConfigs: cloneDefaultProviderConfigs() };
  for (const key of Object.keys(DEFAULTS)) {
    if (key === 'providerConfigs') continue;
    if (key in stored) settings[key] = stored[key];
  }
  if (!MOBS[settings.mob]) settings.mob = DEFAULTS.mob;
  if (typeof settings.petSize !== 'number' || !Number.isFinite(settings.petSize) || settings.petSize <= 0) {
    settings.petSize = DEFAULTS.petSize;
  }
  if (typeof settings.autoWalk !== 'boolean') settings.autoWalk = DEFAULTS.autoWalk;
  if (typeof settings.walkSpeed !== 'number' || !Number.isFinite(settings.walkSpeed)) {
    settings.walkSpeed = DEFAULTS.walkSpeed;
  } else {
    settings.walkSpeed = Math.min(2, Math.max(0.5, settings.walkSpeed));
  }
  if (typeof settings.idleSleepMin !== 'number' || !Number.isFinite(settings.idleSleepMin) || settings.idleSleepMin < 0) {
    settings.idleSleepMin = DEFAULTS.idleSleepMin;
  }
  if (typeof settings.openAtLogin !== 'boolean') settings.openAtLogin = DEFAULTS.openAtLogin;
  if (!VALID_SCAN_MODES.has(settings.scanMode)) settings.scanMode = DEFAULTS.scanMode;

  settings.providerConfigs = sanitizeProviderConfigs(stored.providerConfigs, stored);

  if (!VALID_PROVIDERS.has(settings.activeProvider)) {
    if (settings.scanMode === 'api') {
      settings.activeProvider = (stored.apiEndpoint || '').includes('openai.com') ? 'openai' : 'custom';
    } else {
      settings.activeProvider = 'ollama';
    }
  }
  settings.scanMode = settings.activeProvider === 'ollama' ? 'ollama' : 'api';
  settings.ollamaUrl = settings.providerConfigs.ollama.url;
  settings.ollamaModel = settings.providerConfigs.ollama.model;
  const activeCfg = settings.providerConfigs[settings.activeProvider] || {};
  if (settings.activeProvider !== 'ollama') {
    settings.apiEndpoint = activeCfg.endpoint || '';
    settings.apiModel = activeCfg.model || '';
  }

  if (typeof settings.requireApiConsent !== 'boolean') settings.requireApiConsent = true;
  if (!VALID_RESPONSE_STYLES.has(settings.responseStyle)) settings.responseStyle = DEFAULTS.responseStyle;
  if (!VALID_TONES.has(settings.explanationTone)) settings.explanationTone = DEFAULTS.explanationTone;
  if (!VALID_IMAGE_DETAILS.has(settings.imageDetail)) settings.imageDetail = DEFAULTS.imageDetail;
  if (typeof settings.idleAnimation !== 'boolean') settings.idleAnimation = DEFAULTS.idleAnimation;
  if (typeof settings.wingAnimation !== 'boolean') settings.wingAnimation = DEFAULTS.wingAnimation;
  if (typeof settings.animSpeed !== 'number' || !Number.isFinite(settings.animSpeed)) {
    settings.animSpeed = DEFAULTS.animSpeed;
  } else {
    settings.animSpeed = Math.min(2, Math.max(0.5, Math.round(settings.animSpeed * 10) / 10));
  }
  if (!VALID_BUBBLE_SIZES.has(settings.bubbleSize)) settings.bubbleSize = DEFAULTS.bubbleSize;
  if (typeof settings.bubbleWidth !== 'number' || !Number.isFinite(settings.bubbleWidth)) {
    settings.bubbleWidth = DEFAULTS.bubbleWidth;
  } else {
    settings.bubbleWidth = Math.min(460, Math.max(280, Math.round(settings.bubbleWidth)));
  }
  if (typeof settings.bubbleFontSize !== 'number' || !Number.isFinite(settings.bubbleFontSize)) {
    settings.bubbleFontSize = DEFAULTS.bubbleFontSize;
  } else {
    settings.bubbleFontSize = Math.min(16, Math.max(11, Math.round(settings.bubbleFontSize)));
  }
  if (typeof settings.bubbleOpacity !== 'number' || !Number.isFinite(settings.bubbleOpacity)) {
    settings.bubbleOpacity = DEFAULTS.bubbleOpacity;
  } else {
    settings.bubbleOpacity = Math.min(1, Math.max(0.72, Math.round(settings.bubbleOpacity * 100) / 100));
  }
  if (!VALID_BUBBLE_PLACEMENTS.has(settings.bubblePlacement)) settings.bubblePlacement = DEFAULTS.bubblePlacement;
  if (!VALID_CHAT_THEMES.has(settings.chatTheme)) settings.chatTheme = DEFAULTS.chatTheme;
  if (typeof settings.chatAccentOverride !== 'string' || (settings.chatAccentOverride.trim() && !HEX_COLOR_RE.test(settings.chatAccentOverride.trim()))) {
    settings.chatAccentOverride = '';
  } else {
    settings.chatAccentOverride = settings.chatAccentOverride.trim();
  }
  if (typeof settings.chatMaxHeight !== 'number' || !Number.isFinite(settings.chatMaxHeight)) {
    settings.chatMaxHeight = DEFAULTS.chatMaxHeight;
  } else {
    settings.chatMaxHeight = Math.min(680, Math.max(300, Math.round(settings.chatMaxHeight)));
  }
  if (typeof settings.chatRadius !== 'number' || !Number.isFinite(settings.chatRadius)) {
    settings.chatRadius = DEFAULTS.chatRadius;
  } else {
    settings.chatRadius = Math.min(22, Math.max(8, Math.round(settings.chatRadius)));
  }
  if (!VALID_CHAT_SHADOWS.has(settings.chatShadow)) settings.chatShadow = DEFAULTS.chatShadow;
  if (!VALID_CHAT_CONNECTORS.has(settings.chatConnector)) settings.chatConnector = DEFAULTS.chatConnector;
  if (!VALID_CHAT_SPACINGS.has(settings.chatSpacing)) settings.chatSpacing = DEFAULTS.chatSpacing;
  if (typeof settings.chatTransitions !== 'boolean') settings.chatTransitions = DEFAULTS.chatTransitions;
  if (typeof settings.chatReduceMotion !== 'boolean') settings.chatReduceMotion = DEFAULTS.chatReduceMotion;
  if (!VALID_CHAT_SIZE_MODES.has(settings.chatSizeMode)) settings.chatSizeMode = DEFAULTS.chatSizeMode;
  if (!VALID_CHAT_MOTIONS.has(settings.chatMotion)) {
    settings.chatMotion = settings.chatReduceMotion ? 'reduced' : DEFAULTS.chatMotion;
  }
  if (typeof settings.chatCustomWidth !== 'number' || !Number.isFinite(settings.chatCustomWidth)) {
    settings.chatCustomWidth = DEFAULTS.chatCustomWidth;
  } else {
    settings.chatCustomWidth = Math.min(1200, Math.max(300, Math.round(settings.chatCustomWidth)));
  }
  if (typeof settings.chatCustomHeight !== 'number' || !Number.isFinite(settings.chatCustomHeight)) {
    settings.chatCustomHeight = DEFAULTS.chatCustomHeight;
  } else {
    settings.chatCustomHeight = Math.min(900, Math.max(280, Math.round(settings.chatCustomHeight)));
  }
  // Safe migration: only move exact legacy Upgrade 2.1 default pair (396×448) to new 350×380 default.
  // Genuine custom user dimensions are never overwritten.
  if (stored.chatCustomWidth === 396 && stored.chatCustomHeight === 448) {
    settings.chatCustomWidth = DEFAULTS.chatCustomWidth;
    settings.chatCustomHeight = DEFAULTS.chatCustomHeight;
  }
  if (!VALID_CHAT_GLASS.has(settings.chatGlass)) settings.chatGlass = DEFAULTS.chatGlass;
  if (!VALID_CHAT_TEXT_SIZES.has(settings.chatTextSize)) settings.chatTextSize = DEFAULTS.chatTextSize;
  if (!VALID_CHAT_THINKING_GLOWS.has(settings.chatThinkingGlow)) settings.chatThinkingGlow = DEFAULTS.chatThinkingGlow;
  if (typeof settings.userName === 'string') {
    settings.userName = settings.userName.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
  } else {
    settings.userName = '';
  }
  if (typeof settings.onboardingCompleted !== 'boolean') {
    settings.onboardingCompleted = false;
  }
  if (typeof settings.quickChatEnabled !== 'boolean') {
    settings.quickChatEnabled = DEFAULTS.quickChatEnabled;
  }
  if (typeof settings.quickChatShortcut !== 'string' || !settings.quickChatShortcut.trim()) {
    settings.quickChatShortcut = DEFAULTS.quickChatShortcut;
  } else {
    settings.quickChatShortcut = settings.quickChatShortcut.trim().slice(0, 40);
  }
  if (typeof settings.quickChatLocalModel !== 'string') {
    settings.quickChatLocalModel = '';
  } else {
    settings.quickChatLocalModel = settings.quickChatLocalModel.trim().slice(0, 120);
  }
  if (typeof settings.fullscreenBeeAnimation !== 'boolean') {
    settings.fullscreenBeeAnimation = DEFAULTS.fullscreenBeeAnimation;
  }
  if (!VALID_FULLSCREEN_CORNERS.has(settings.fullscreenBeeCorner)) {
    settings.fullscreenBeeCorner = DEFAULTS.fullscreenBeeCorner;
  }
  return settings;
}

export function saveSettings(settings) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(settings, null, 2));
}
