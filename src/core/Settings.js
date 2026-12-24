// Mirrors electron/settings.js; used as a fallback when running in a plain browser (npx vite).
export const SIZES = { tiny: 64, small: 100, medium: 140, large: 190 };
export const MOBS = { bee: 'Bee', axolotl: 'Axolotl' };

export const DEFAULTS = {
  mob: 'bee',
  petSize: SIZES.medium,
  autoWalk: true,
  walkSpeed: 1,
  idleSleepMin: 5,
  openAtLogin: false,
  scanMode: 'ollama',
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: '',
  apiEndpoint: 'https://api.openai.com/v1/chat/completions',
  apiModel: '',
  activeProvider: 'ollama',
  providerConfigs: {
    ollama: { url: 'http://127.0.0.1:11434', model: '' },
    openai: { endpoint: 'https://api.openai.com/v1/chat/completions', model: '' },
    gemini: { endpoint: 'https://generativelanguage.googleapis.com/v1beta', model: '' },
    anthropic: { endpoint: 'https://api.anthropic.com/v1/messages', model: '', apiVersion: '2023-06-01' },
    custom: { endpoint: '', model: '', authHeader: 'Bearer' },
  },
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
  userName: '',
  onboardingCompleted: false,
  quickChatEnabled: true,
  quickChatShortcut: 'Alt+G',
  quickChatLocalModel: '',
  fullscreenBeeAnimation: true,
  fullscreenBeeCorner: 'bottom-right',
};

const STORAGE_KEY = 'minecraft_mob.settings.v1';

/** Settings live in the Electron main process; in a browser they fall back to localStorage. */
export async function connectSettings() {
  const host = window.mobHost;
  const settings = { ...DEFAULTS };
  if (host) {
    Object.assign(settings, await host.getSettings());
    host.onSettings((next) => Object.assign(settings, next));
    return { settings, save: (patch) => host.setSettings(patch) };
  }
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {});
  } catch {}
  return {
    settings,
    save: (patch) => {
      Object.assign(settings, patch);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    },
  };
}
