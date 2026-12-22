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
  bubbleWidth: 320,
  bubbleFontSize: 13,
  bubbleOpacity: 0.94,
  bubblePlacement: 'auto',
};

const VALID_SCAN_MODES = new Set(['ollama', 'api']);
const VALID_BUBBLE_SIZES = new Set(['compact', 'expanded']);
const VALID_BUBBLE_PLACEMENTS = new Set(['auto', 'left', 'right', 'top']);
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
    settings.bubbleWidth = Math.min(440, Math.max(260, Math.round(settings.bubbleWidth)));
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
  return settings;
}

export function saveSettings(settings) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(settings, null, 2));
}
