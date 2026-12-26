import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, powerMonitor, screen } from 'electron';
import { DEFAULTS, MOBS, SIZES, loadSettings, saveSettings } from './settings.js';
import {
  PROVIDER_META,
  VALID_IMAGE_DETAILS,
  VALID_PROVIDERS,
  VALID_RESPONSE_STYLES,
  VALID_TONES,
  cloneDefaultProviderConfigs,
} from './providers.js';
import {
  analyzeCurrentScreen,
  captureToMemory,
  checkOllama,
  clearApiKey,
  clearConversationHistory,
  clearMemoryCapture,
  discoverProviderModels,
  getApiKeyStatus,
  getLastTestStatuses,
  getMemoryCaptureMeta,
  getUsageSummary,
  listApiModels,
  saveApiKey,
  setMemoryCapture,
  testApiConnection,
  testProviderConnection,
  validateApiEndpoint,
  validateLocalOllamaUrl,
} from './screenScan.js';
import { selectScreenRegion } from './screenSelector.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const IDLE_POLL_MS = 15_000;
const ASLEEP = new Set(['sleep', 'sleepy']);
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

const settings = loadSettings();
let win = null;
let dashboardWin = null;
let tray = null;
let beeState = 'boot';
let idleSleeping = false;
let activeScanAbort = null;
let registeredShortcut = '';
let shortcutStatus = { enabled: true, shortcut: 'Alt+G', registered: false, error: '' };

if (!app.requestSingleInstanceLock()) {
  console.log('Minecraft Mob is already running (check the menu bar). Quitting this copy.');
  app.quit();
}

// Always cover the full usable display area so the pet can roam freely without resizing the window (which flickers).
function overlayBounds() {
  const { workArea } = screen.getPrimaryDisplay();
  return { x: workArea.x, y: workArea.y, width: workArea.width, height: workArea.height };
}

const send = (channel, payload) => win?.webContents.send(channel, payload);
const sendDashboard = (channel, payload) => {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send(channel, payload);
  }
};
const command = (type, extra = {}) => send('command', { type, ...extra });

function createWindow() {
  win = new BrowserWindow({
    ...overlayBounds(),
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    acceptFirstMouse: true,
    hiddenInMissionControl: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.setIgnoreMouseEvents(true, { forward: true });
  win.once('ready-to-show', () => win.showInactive());
  win.on('closed', () => {
    cancelActiveScan();
    clearMemoryCapture();
    win = null;
  });

  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

function openDashboardWindow() {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.show();
    dashboardWin.focus();
    command('pause', { reason: 'dashboard', active: true });
    return;
  }
  const { workArea } = screen.getPrimaryDisplay();
  const width = Math.min(1180, Math.max(860, workArea.width - 60));
  const height = Math.min(780, Math.max(580, workArea.height - 60));

  dashboardWin = new BrowserWindow({
    width,
    height,
    minWidth: 760,
    minHeight: 520,
    title: 'Minecraft Bee Companion — Dashboard',
    backgroundColor: '#101012',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  dashboardWin.once('ready-to-show', () => {
    dashboardWin?.show();
    dashboardWin?.focus();
    command('pause', { reason: 'dashboard', active: true });
  });
  dashboardWin.on('closed', () => {
    dashboardWin = null;
    command('pause', { reason: 'dashboard', active: false });
  });

  if (DEV_URL) dashboardWin.loadURL(`${DEV_URL.replace(/\/$/, '')}/assistant.html`);
  else dashboardWin.loadFile(path.join(__dirname, '..', 'dist', 'assistant.html'));
}

function cancelActiveScan() {
  if (activeScanAbort) {
    activeScanAbort.abort(new Error('Cancelled by user'));
    activeScanAbort = null;
  }
}

function getScanConfig() {
  const activeProvider = VALID_PROVIDERS.has(settings.activeProvider) ? settings.activeProvider : 'ollama';
  const activeCfg = settings.providerConfigs?.[activeProvider] || {};
  return {
    activeProvider,
    providerMeta: PROVIDER_META,
    providerConfigs: settings.providerConfigs,
    scanMode: activeProvider === 'ollama' ? 'ollama' : 'api',
    ollamaUrl: settings.providerConfigs?.ollama?.url || settings.ollamaUrl,
    ollamaModel: settings.providerConfigs?.ollama?.model || settings.ollamaModel,
    apiEndpoint: activeProvider !== 'ollama' ? (activeCfg.endpoint || '') : settings.apiEndpoint,
    apiModel: activeProvider !== 'ollama' ? (activeCfg.model || '') : settings.apiModel,
    requireApiConsent: settings.requireApiConsent !== false,
    responseStyle: settings.responseStyle,
    explanationTone: settings.explanationTone,
    imageDetail: settings.imageDetail,
    idleAnimation: settings.idleAnimation !== false,
    wingAnimation: settings.wingAnimation !== false,
    animSpeed: settings.animSpeed,
    bubbleSize: settings.bubbleSize,
    bubbleWidth: settings.bubbleWidth,
    bubbleFontSize: settings.bubbleFontSize,
    bubbleOpacity: settings.bubbleOpacity,
    bubblePlacement: settings.bubblePlacement,
    chatTheme: settings.chatTheme,
    chatAccentOverride: settings.chatAccentOverride,
    chatMaxHeight: settings.chatMaxHeight,
    chatRadius: settings.chatRadius,
    chatShadow: settings.chatShadow,
    chatConnector: settings.chatConnector,
    chatSpacing: settings.chatSpacing,
    chatTransitions: settings.chatTransitions !== false,
    chatReduceMotion: Boolean(settings.chatReduceMotion),
    chatSizeMode: settings.chatSizeMode,
    chatMotion: settings.chatMotion,
    chatCustomWidth: settings.chatCustomWidth,
    chatCustomHeight: settings.chatCustomHeight,
    chatGlass: settings.chatGlass,
    chatTextSize: settings.chatTextSize,
    chatThinkingGlow: settings.chatThinkingGlow,
    chatGlowColor: settings.chatGlowColor || '',
    chatBaseTheme: settings.chatBaseTheme || 'dark',
    chatPreset: settings.chatPreset || 'smoked-charcoal',
    chatBgOverride: settings.chatBgOverride || '',
    chatFgOverride: settings.chatFgOverride || '',
    chatPixelPattern: settings.chatPixelPattern || 'auto',
    chatPixelIntensity: typeof settings.chatPixelIntensity === 'number' ? settings.chatPixelIntensity : 0.09,
    chatMessageStyle: settings.chatMessageStyle || 'panels',
    userName: settings.userName || '',
    onboardingCompleted: Boolean(settings.onboardingCompleted),
    quickChatEnabled: settings.quickChatEnabled !== false,
    quickChatShortcut: settings.quickChatShortcut || 'Alt+G',
    quickChatLocalModel: settings.quickChatLocalModel || '',
    fullscreenBeeAnimation: settings.fullscreenBeeAnimation !== false,
    fullscreenBeeCorner: settings.fullscreenBeeCorner || 'bottom-right',
    shortcutStatus,
    ...getApiKeyStatus(activeProvider),
    ...getLastTestStatuses(),
    ...getUsageSummary(),
  };
}

const MODIFIER_TOKENS = new Set(['ctrl', 'control', 'cmd', 'command', 'commandorcontrol', 'cmdorctrl', 'alt', 'option', 'altgr', 'shift', 'super', 'meta']);

function validateAccelerator(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return { ok: false, error: 'Please press a shortcut combination.' };
  const parts = cleaned.split('+').map((p) => p.trim()).filter(Boolean);
  if (parts.length < 1) return { ok: false, error: 'Invalid shortcut format.' };
  const nonMods = parts.filter((p) => !MODIFIER_TOKENS.has(p.toLowerCase()));
  if (nonMods.length === 0) {
    return { ok: false, error: 'Include at least one non-modifier key (e.g., G, K, Space).' };
  }
  return { ok: true, accelerator: parts.join('+') };
}

function registerShortcutCallback(accel) {
  return globalShortcut.register(accel, () => {
    if (win && !win.isDestroyed()) {
      command('toggle-quick-chat');
    }
  });
}

function syncGlobalShortcut() {
  try {
    if (registeredShortcut) {
      globalShortcut.unregister(registeredShortcut);
      registeredShortcut = '';
    }
  } catch { /* ignore */ }

  const enabled = settings.quickChatEnabled !== false;
  const accel = String(settings.quickChatShortcut || 'Alt+G').trim();
  if (!enabled || !accel) {
    shortcutStatus = { enabled, shortcut: accel, registered: false, error: enabled ? 'No shortcut configured.' : '' };
    sendDashboard('shortcut:status', shortcutStatus);
    return shortcutStatus;
  }

  const check = validateAccelerator(accel);
  if (!check.ok) {
    shortcutStatus = { enabled: true, shortcut: accel, registered: false, error: check.error };
    sendDashboard('shortcut:status', shortcutStatus);
    return shortcutStatus;
  }

  try {
    const ok = registerShortcutCallback(check.accelerator);
    if (ok) {
      registeredShortcut = check.accelerator;
      shortcutStatus = { enabled: true, shortcut: check.accelerator, registered: true, error: '' };
    } else {
      shortcutStatus = {
        enabled: true,
        shortcut: check.accelerator,
        registered: false,
        error: `Could not register "${check.accelerator}". Another application or Windows may be using it.`,
      };
    }
  } catch (err) {
    shortcutStatus = {
      enabled: true,
      shortcut: check.accelerator,
      registered: false,
      error: err?.message || `Invalid shortcut "${check.accelerator}".`,
    };
  }
  sendDashboard('shortcut:status', shortcutStatus);
  return shortcutStatus;
}

/** Atomically validates and registers a new shortcut; rolls back to the previous working shortcut on failure. */
function trySetShortcut(rawAccel) {
  const check = validateAccelerator(rawAccel);
  if (!check.ok) {
    return { ok: false, error: check.error, status: shortcutStatus };
  }
  const nextAccel = check.accelerator;
  const prevAccel = registeredShortcut || settings.quickChatShortcut || 'Alt+G';
  const wasRegistered = Boolean(registeredShortcut);

  if (wasRegistered && registeredShortcut.toLowerCase() === nextAccel.toLowerCase()) {
    return { ok: true, status: shortcutStatus };
  }

  try {
    if (registeredShortcut) {
      globalShortcut.unregister(registeredShortcut);
      registeredShortcut = '';
    }
  } catch { /* ignore */ }

  let registered = false;
  let errMsg = '';
  try {
    registered = registerShortcutCallback(nextAccel);
    if (!registered) {
      errMsg = `Could not register "${nextAccel}". It may be reserved by Windows or used by another app.`;
    }
  } catch (err) {
    errMsg = err?.message || `Invalid shortcut "${nextAccel}".`;
  }

  if (!registered) {
    if (wasRegistered && prevAccel) {
      try {
        if (registerShortcutCallback(prevAccel)) {
          registeredShortcut = prevAccel;
          shortcutStatus = { enabled: settings.quickChatEnabled !== false, shortcut: prevAccel, registered: true, error: '' };
        }
      } catch { /* ignore */ }
    }
    sendDashboard('shortcut:status', shortcutStatus);
    return { ok: false, error: errMsg, status: shortcutStatus };
  }

  registeredShortcut = nextAccel;
  settings.quickChatShortcut = nextAccel;
  saveSettings(settings);
  shortcutStatus = { enabled: settings.quickChatEnabled !== false, shortcut: nextAccel, registered: true, error: '' };
  send('settings', settings);
  sendDashboard('settings', settings);
  sendDashboard('shortcut:status', shortcutStatus);
  buildTray();
  return { ok: true, status: shortcutStatus };
}

ipcMain.handle('shortcut:set', (_e, accel) => trySetShortcut(accel));

function applySettings(patch) {
  Object.assign(settings, patch);
  saveSettings(settings);
  if ('openAtLogin' in patch) app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
  if ('quickChatEnabled' in patch || 'quickChatShortcut' in patch) {
    syncGlobalShortcut();
  }
  send('settings', settings);
  sendDashboard('settings', settings);
  buildTray();
}

function buildTray() {
  if (!tray) {
    const icon = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'trayTemplate.png'));
    icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip('Minecraft Mob');
  }
  const asleep = ASLEEP.has(beeState);
  const radio = (label, key, value) => ({ label, type: 'radio', checked: settings[key] === value, click: () => applySettings({ [key]: value }) });

  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Dashboard', click: () => openDashboardWindow() },
    { label: `Quick Chat (${settings.quickChatShortcut || 'Alt+G'})`, click: () => command('toggle-quick-chat') },
    { label: 'Screen Scan & Observe', click: () => command('scan') },
    { type: 'separator' },
    { label: asleep ? 'Wake up' : 'Go to sleep', click: () => command('trigger', { name: asleep ? 'wake' : 'sleepy' }) },
    { label: 'Dance', click: () => command('trigger', { name: 'dance' }), enabled: !asleep },
    { label: 'Wave', click: () => command('trigger', { name: 'wave' }), enabled: !asleep },
    { type: 'separator' },
    { label: 'Wanders around', type: 'checkbox', checked: settings.autoWalk, click: (i) => applySettings({ autoWalk: i.checked }) },
    {
      label: 'Mob',
      submenu: Object.entries(MOBS).map(([key, label]) => radio(label, 'mob', key)),
    },
    {
      label: 'Size',
      submenu: Object.entries(SIZES).map(([name, px]) => radio(name[0].toUpperCase() + name.slice(1), 'petSize', px)),
    },
    {
      label: 'Sleep when idle',
      submenu: [radio('Never', 'idleSleepMin', 0), radio('After 2 min', 'idleSleepMin', 2), radio('After 5 min', 'idleSleepMin', 5), radio('After 15 min', 'idleSleepMin', 15)],
    },
    { label: 'Open at login', type: 'checkbox', checked: settings.openAtLogin, click: (i) => applySettings({ openAtLogin: i.checked }) },
    { type: 'separator' },
    { label: 'Quit Minecraft Mob', role: 'quit' },
  ]));
}

function pollIdle() {
  const idle = powerMonitor.getSystemIdleTime();
  const limit = settings.idleSleepMin * 60;
  if (limit > 0 && !idleSleeping && idle >= limit) {
    idleSleeping = true;
    if (!ASLEEP.has(beeState)) command('trigger', { name: 'sleepy' });
  } else if (idleSleeping && idle < IDLE_POLL_MS / 1000) {
    idleSleeping = false;
    if (ASLEEP.has(beeState)) command('trigger', { name: 'wake', surprised: true });
  }
}

ipcMain.handle('settings:get', () => settings);
function sanitizeSettingsPatch(patch) {
  const safe = {};
  if (typeof patch.mob === 'string' && MOBS[patch.mob]) safe.mob = patch.mob;
  if (typeof patch.petSize === 'number' && Number.isFinite(patch.petSize) && patch.petSize > 0) safe.petSize = patch.petSize;
  if (typeof patch.autoWalk === 'boolean') safe.autoWalk = patch.autoWalk;
  if (typeof patch.walkSpeed === 'number' && Number.isFinite(patch.walkSpeed)) safe.walkSpeed = Math.min(2, Math.max(0.5, patch.walkSpeed));
  if (typeof patch.idleSleepMin === 'number' && Number.isFinite(patch.idleSleepMin) && patch.idleSleepMin >= 0) safe.idleSleepMin = patch.idleSleepMin;
  if (typeof patch.openAtLogin === 'boolean') safe.openAtLogin = patch.openAtLogin;
  if (typeof patch.idleAnimation === 'boolean') safe.idleAnimation = patch.idleAnimation;
  if (typeof patch.wingAnimation === 'boolean') safe.wingAnimation = patch.wingAnimation;
  if (typeof patch.animSpeed === 'number' && Number.isFinite(patch.animSpeed)) safe.animSpeed = Math.min(2, Math.max(0.5, Math.round(patch.animSpeed * 10) / 10));
  if (VALID_BUBBLE_SIZES.has(patch.bubbleSize)) safe.bubbleSize = patch.bubbleSize;
  if (typeof patch.bubbleWidth === 'number' && Number.isFinite(patch.bubbleWidth)) safe.bubbleWidth = Math.min(460, Math.max(280, Math.round(patch.bubbleWidth)));
  if (typeof patch.bubbleFontSize === 'number' && Number.isFinite(patch.bubbleFontSize)) safe.bubbleFontSize = Math.min(16, Math.max(11, Math.round(patch.bubbleFontSize)));
  if (typeof patch.bubbleOpacity === 'number' && Number.isFinite(patch.bubbleOpacity)) safe.bubbleOpacity = Math.min(1, Math.max(0.72, Math.round(patch.bubbleOpacity * 100) / 100));
  if (VALID_BUBBLE_PLACEMENTS.has(patch.bubblePlacement)) safe.bubblePlacement = patch.bubblePlacement;
  if (VALID_CHAT_THEMES.has(patch.chatTheme)) safe.chatTheme = patch.chatTheme;
  if (typeof patch.chatAccentOverride === 'string') {
    const trimmed = patch.chatAccentOverride.trim();
    if (!trimmed || HEX_COLOR_RE.test(trimmed)) safe.chatAccentOverride = trimmed;
  }
  if (typeof patch.chatMaxHeight === 'number' && Number.isFinite(patch.chatMaxHeight)) safe.chatMaxHeight = Math.min(680, Math.max(300, Math.round(patch.chatMaxHeight)));
  if (typeof patch.chatRadius === 'number' && Number.isFinite(patch.chatRadius)) safe.chatRadius = Math.min(22, Math.max(8, Math.round(patch.chatRadius)));
  if (VALID_CHAT_SHADOWS.has(patch.chatShadow)) safe.chatShadow = patch.chatShadow;
  if (VALID_CHAT_CONNECTORS.has(patch.chatConnector)) safe.chatConnector = patch.chatConnector;
  if (VALID_CHAT_SPACINGS.has(patch.chatSpacing)) safe.chatSpacing = patch.chatSpacing;
  if (typeof patch.chatTransitions === 'boolean') safe.chatTransitions = patch.chatTransitions;
  if (typeof patch.chatReduceMotion === 'boolean') safe.chatReduceMotion = patch.chatReduceMotion;
  if (VALID_CHAT_SIZE_MODES.has(patch.chatSizeMode)) safe.chatSizeMode = patch.chatSizeMode;
  if (VALID_CHAT_MOTIONS.has(patch.chatMotion)) safe.chatMotion = patch.chatMotion;
  if (typeof patch.chatCustomWidth === 'number' && Number.isFinite(patch.chatCustomWidth)) safe.chatCustomWidth = Math.min(1200, Math.max(300, Math.round(patch.chatCustomWidth)));
  if (typeof patch.chatCustomHeight === 'number' && Number.isFinite(patch.chatCustomHeight)) safe.chatCustomHeight = Math.min(900, Math.max(280, Math.round(patch.chatCustomHeight)));
  if (VALID_CHAT_GLASS.has(patch.chatGlass)) safe.chatGlass = patch.chatGlass;
  if (VALID_CHAT_TEXT_SIZES.has(patch.chatTextSize)) safe.chatTextSize = patch.chatTextSize;
  if (VALID_CHAT_THINKING_GLOWS.has(patch.chatThinkingGlow)) safe.chatThinkingGlow = patch.chatThinkingGlow;
  if (typeof patch.chatGlowColor === 'string') {
    const trimmed = patch.chatGlowColor.trim();
    if (!trimmed || HEX_COLOR_RE.test(trimmed)) safe.chatGlowColor = trimmed;
  }
  if (VALID_BASE_THEMES.has(patch.chatBaseTheme)) safe.chatBaseTheme = patch.chatBaseTheme;
  if (VALID_THEME_PRESETS.has(patch.chatPreset)) safe.chatPreset = patch.chatPreset;
  if (typeof patch.chatBgOverride === 'string') {
    const trimmed = patch.chatBgOverride.trim();
    if (!trimmed || HEX_COLOR_RE.test(trimmed)) safe.chatBgOverride = trimmed;
  }
  if (typeof patch.chatFgOverride === 'string') {
    const trimmed = patch.chatFgOverride.trim();
    if (!trimmed || HEX_COLOR_RE.test(trimmed)) safe.chatFgOverride = trimmed;
  }
  if (VALID_PIXEL_MODES.has(patch.chatPixelPattern)) safe.chatPixelPattern = patch.chatPixelPattern;
  if (typeof patch.chatPixelIntensity === 'number' && Number.isFinite(patch.chatPixelIntensity)) {
    safe.chatPixelIntensity = Math.min(0.22, Math.max(0.03, Math.round(patch.chatPixelIntensity * 100) / 100));
  }
  if (VALID_MESSAGE_STYLES.has(patch.chatMessageStyle)) safe.chatMessageStyle = patch.chatMessageStyle;
  if (typeof patch.userName === 'string') {
    safe.userName = patch.userName.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
  }
  if (typeof patch.onboardingCompleted === 'boolean') {
    safe.onboardingCompleted = patch.onboardingCompleted;
  }
  if (typeof patch.quickChatEnabled === 'boolean') {
    safe.quickChatEnabled = patch.quickChatEnabled;
  }
  if (typeof patch.quickChatShortcut === 'string') {
    safe.quickChatShortcut = patch.quickChatShortcut.trim().slice(0, 40);
  }
  if (typeof patch.quickChatLocalModel === 'string') {
    safe.quickChatLocalModel = patch.quickChatLocalModel.trim().slice(0, 120);
  }
  if (typeof patch.fullscreenBeeAnimation === 'boolean') {
    safe.fullscreenBeeAnimation = patch.fullscreenBeeAnimation;
  }
  if (VALID_FULLSCREEN_CORNERS.has(patch.fullscreenBeeCorner)) {
    safe.fullscreenBeeCorner = patch.fullscreenBeeCorner;
  }
  return safe;
}
ipcMain.on('settings:set', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return;
  const safe = sanitizeSettingsPatch(patch);
  if (Object.keys(safe).length > 0) applySettings(safe);
});
ipcMain.handle('settings:save', (_e, patch) => {
  if (!patch || typeof patch !== 'object') return { ok: false, error: 'Invalid settings payload' };
  const safe = sanitizeSettingsPatch(patch);
  try {
    if (Object.keys(safe).length > 0) applySettings(safe);
    return { ok: true, settings: { ...settings } };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to save settings' };
  }
});
function getLocalCursorPoint() {
  if (!win || win.isDestroyed()) return null;
  try {
    const pt = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const x = pt.x - b.x;
    const y = pt.y - b.y;
    const inBounds = x >= 0 && x < b.width && y >= 0 && y < b.height;
    return { x, y, inBounds };
  } catch {
    return null;
  }
}

ipcMain.on('pointer:over', (_e, over) => win?.setIgnoreMouseEvents(!over, { forward: true }));
ipcMain.handle('pointer:get-local-cursor', () => getLocalCursorPoint());
ipcMain.on('window:expand', () => {
  // Window is always full workArea; keep IPC handler as a no-op for preload compatibility.
});
ipcMain.on('window:focusable', (_e, on) => {
  if (!win || win.isDestroyed()) return;
  const want = Boolean(on);
  try {
    if (want) {
      // Only enable focusability when the user explicitly clicks the chat composer to type.
      if (!win.isFocusable()) win.setFocusable(true);
      if (!win.isFocused()) win.focus();
    } else {
      // Release focusability without aggressively calling blur() on unrelated foreground apps.
      if (win.isFocusable()) win.setFocusable(false);
    }
  } catch {
    // Ignore transient window state errors during close/reload.
  }
});
ipcMain.on('state', (_e, name) => {
  const prevAsleep = ASLEEP.has(beeState);
  beeState = name;
  sendDashboard('dashboard:state', beeState);
  if (ASLEEP.has(name) !== prevAsleep) buildTray();
});

// Dashboard IPC
ipcMain.on('dashboard:open', () => openDashboardWindow());
ipcMain.on('dashboard:close', () => dashboardWin?.close());
ipcMain.handle('dashboard:state:get', () => beeState);
ipcMain.on('dashboard:command', (_e, name) => {
  if (typeof name === 'string') command('trigger', { name });
});
ipcMain.on('dashboard:start-scan', () => {
  command('scan');
});
ipcMain.handle('dashboard:settings:reset', () => {
  applySettings({
    ...DEFAULTS,
    providerConfigs: cloneDefaultProviderConfigs(),
  });
  return { ...settings };
});
ipcMain.handle('dashboard:diagnostics', () => {
  const primary = screen.getPrimaryDisplay();
  return {
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    nodeVersion: process.versions.node,
    platform: process.platform,
    arch: process.arch,
    display: {
      width: primary.size.width,
      height: primary.size.height,
      scaleFactor: primary.scaleFactor || 1,
      workAreaWidth: primary.workArea.width,
      workAreaHeight: primary.workArea.height,
    },
    beeState,
    inMemoryCapture: getMemoryCaptureMeta(),
    ...getApiKeyStatus(settings.activeProvider),
    ...getLastTestStatuses(),
    ...getUsageSummary(),
  };
});

// Screen Scan & Observe (in-memory, attached Bee speech bubble) IPC
ipcMain.on('scan:cancel', () => cancelActiveScan());
ipcMain.on('scan:clear-history', () => clearConversationHistory());
ipcMain.on('scan:clear-memory', () => {
  cancelActiveScan();
  clearMemoryCapture();
});
ipcMain.handle('scan:config:get', () => getScanConfig());
ipcMain.handle('scan:config:save', (_e, patch = {}) => {
  const nextConfigs = {
    ollama: { ...settings.providerConfigs.ollama },
    openai: { ...settings.providerConfigs.openai },
    gemini: { ...settings.providerConfigs.gemini },
    anthropic: { ...settings.providerConfigs.anthropic },
    custom: { ...settings.providerConfigs.custom },
  };
  const safePatch = {};

  if (typeof patch.activeProvider === 'string' && VALID_PROVIDERS.has(patch.activeProvider)) {
    safePatch.activeProvider = patch.activeProvider;
    safePatch.scanMode = patch.activeProvider === 'ollama' ? 'ollama' : 'api';
  } else if (patch.scanMode === 'ollama' || patch.scanMode === 'api') {
    safePatch.scanMode = patch.scanMode;
    if (patch.scanMode === 'ollama') safePatch.activeProvider = 'ollama';
    else if (settings.activeProvider === 'ollama') safePatch.activeProvider = 'openai';
  }

  // Merge provider-specific config patch without erasing other providers.
  if (patch.providerId && VALID_PROVIDERS.has(patch.providerId) && patch.providerConfig && typeof patch.providerConfig === 'object') {
    const id = patch.providerId;
    const cfg = patch.providerConfig;
    if (id === 'ollama') {
      if (typeof cfg.url === 'string') nextConfigs.ollama.url = validateLocalOllamaUrl(cfg.url);
      if (typeof cfg.model === 'string') nextConfigs.ollama.model = cfg.model.trim();
    } else {
      if (typeof cfg.endpoint === 'string') {
        nextConfigs[id].endpoint = cfg.endpoint.trim() ? validateApiEndpoint(cfg.endpoint) : (id === 'custom' ? '' : PROVIDER_META[id].defaultEndpoint);
      }
      if (typeof cfg.model === 'string') nextConfigs[id].model = cfg.model.trim();
      if (id === 'anthropic' && typeof cfg.apiVersion === 'string' && cfg.apiVersion.trim()) {
        nextConfigs.anthropic.apiVersion = cfg.apiVersion.trim();
      }
    }
    safePatch.providerConfigs = nextConfigs;
  }

  // Legacy flat keys compatibility
  if (typeof patch.ollamaUrl === 'string') {
    nextConfigs.ollama.url = validateLocalOllamaUrl(patch.ollamaUrl);
    safePatch.providerConfigs = nextConfigs;
  }
  if (typeof patch.ollamaModel === 'string') {
    nextConfigs.ollama.model = patch.ollamaModel.trim();
    safePatch.providerConfigs = nextConfigs;
  }
  if (typeof patch.apiEndpoint === 'string') {
    const target = settings.activeProvider !== 'ollama' ? settings.activeProvider : 'openai';
    nextConfigs[target].endpoint = patch.apiEndpoint.trim() ? validateApiEndpoint(patch.apiEndpoint) : '';
    safePatch.providerConfigs = nextConfigs;
  }
  if (typeof patch.apiModel === 'string') {
    const target = settings.activeProvider !== 'ollama' ? settings.activeProvider : 'openai';
    nextConfigs[target].model = patch.apiModel.trim();
    safePatch.providerConfigs = nextConfigs;
  }

  const finalProvider = safePatch.activeProvider || settings.activeProvider;
  safePatch.ollamaUrl = nextConfigs.ollama.url;
  safePatch.ollamaModel = nextConfigs.ollama.model;
  if (finalProvider !== 'ollama') {
    safePatch.apiEndpoint = nextConfigs[finalProvider].endpoint || '';
    safePatch.apiModel = nextConfigs[finalProvider].model || '';
  }

  if (typeof patch.requireApiConsent === 'boolean') safePatch.requireApiConsent = patch.requireApiConsent;
  if (VALID_RESPONSE_STYLES.has(patch.responseStyle)) safePatch.responseStyle = patch.responseStyle;
  if (VALID_TONES.has(patch.explanationTone)) safePatch.explanationTone = patch.explanationTone;
  if (VALID_IMAGE_DETAILS.has(patch.imageDetail)) safePatch.imageDetail = patch.imageDetail;
  if (VALID_BUBBLE_SIZES.has(patch.bubbleSize)) safePatch.bubbleSize = patch.bubbleSize;
  if (typeof patch.bubbleWidth === 'number' && Number.isFinite(patch.bubbleWidth)) {
    safePatch.bubbleWidth = Math.min(440, Math.max(260, Math.round(patch.bubbleWidth)));
  }
  if (typeof patch.bubbleFontSize === 'number' && Number.isFinite(patch.bubbleFontSize)) {
    safePatch.bubbleFontSize = Math.min(16, Math.max(11, Math.round(patch.bubbleFontSize)));
  }
  if (typeof patch.bubbleOpacity === 'number' && Number.isFinite(patch.bubbleOpacity)) {
    safePatch.bubbleOpacity = Math.min(1, Math.max(0.72, Math.round(patch.bubbleOpacity * 100) / 100));
  }
  if (VALID_BUBBLE_PLACEMENTS.has(patch.bubblePlacement)) safePatch.bubblePlacement = patch.bubblePlacement;

  applySettings(safePatch);
  return getScanConfig();
});
ipcMain.handle('scan:apikey:save', (_e, key, provider) => {
  const target = typeof provider === 'string' && VALID_PROVIDERS.has(provider) ? provider : (settings.activeProvider !== 'ollama' ? settings.activeProvider : 'openai');
  saveApiKey(key, target);
  return getScanConfig();
});
ipcMain.handle('scan:apikey:clear', (_e, provider) => {
  const target = typeof provider === 'string' && VALID_PROVIDERS.has(provider) ? provider : (settings.activeProvider !== 'ollama' ? settings.activeProvider : 'openai');
  clearApiKey(target);
  return getScanConfig();
});
ipcMain.handle('scan:ollama:check', (_e, url) => checkOllama(url || settings.providerConfigs.ollama.url));
ipcMain.handle('scan:provider:models', (_e, params = {}) => {
  const provider = VALID_PROVIDERS.has(params.provider) ? params.provider : settings.activeProvider;
  const config = params.config || settings.providerConfigs[provider] || {};
  return discoverProviderModels({ provider, config });
});
ipcMain.handle('scan:api:models', (_e, params = {}) => listApiModels({
  apiEndpoint: params.apiEndpoint || settings.apiEndpoint,
}));
ipcMain.handle('scan:provider:test', (_e, params = {}) => {
  const provider = VALID_PROVIDERS.has(params.provider) ? params.provider : settings.activeProvider;
  const config = params.config || settings.providerConfigs[provider] || {};
  return testProviderConnection({
    provider,
    config,
    includeGenerationProbe: params.includeGenerationProbe !== false,
  });
});
ipcMain.handle('scan:api:test', (_e, params = {}) => testApiConnection({
  apiEndpoint: params.apiEndpoint || settings.apiEndpoint,
  apiModel: params.apiModel || settings.apiModel,
}));

// Never hide, destroy, or resize the Bee overlay window during screen capture.
ipcMain.handle('scan:capture-memory', async () => captureToMemory());

ipcMain.handle('scan:select-region', async () => {
  let result = null;
  try {
    result = await selectScreenRegion({ overlayWin: win });
    if (!result || result.cancelled) {
      return { cancelled: true, error: result?.error || '' };
    }
    const meta = setMemoryCapture(result, { resetHistory: false });
    return {
      cancelled: false,
      dataUrl: result.dataUrl,
      ...meta,
    };
  } catch (err) {
    return { cancelled: true, error: err?.message || 'Screen capture failed.' };
  } finally {
    // Guaranteed recovery on every exit path with live cursor coordinates so stationary-cursor hit-testing never locks.
    if (win && !win.isDestroyed()) {
      try { win.setOpacity(1); } catch { /* ignore */ }
      try { if (!win.isVisible()) win.showInactive(); } catch { /* ignore */ }
      try { if (win.isFocusable() && !win.isFocused()) win.setFocusable(false); } catch { /* ignore */ }
      send('scan:finished', {
        cancelled: !result || Boolean(result.cancelled),
        error: result?.error || '',
        cursor: getLocalCursorPoint(),
      });
    }
  }
});

ipcMain.handle('scan:attach-image', async (_e, payload = {}) => {
  const rawDataUrl = typeof payload.dataUrl === 'string' ? payload.dataUrl : '';
  if (!rawDataUrl.startsWith('data:image/')) {
    return { ok: false, error: 'Only image files (PNG, JPEG, WebP, GIF) are supported.' };
  }
  try {
    const img = nativeImage.createFromDataURL(rawDataUrl);
    if (img.isEmpty()) return { ok: false, error: 'Could not decode image.' };
    const pngBuf = img.toPNG();
    const base64 = pngBuf.toString('base64');
    const size = img.getSize();
    const meta = setMemoryCapture({
      base64,
      width: size.width,
      height: size.height,
      bytes: pngBuf.length,
    }, { resetHistory: false });
    return { ok: true, dataUrl: `data:image/png;base64,${base64}`, ...meta };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to attach image.' };
  }
});

ipcMain.handle('scan:analyze', async (event, payload = {}) => {
  cancelActiveScan();
  const controller = new AbortController();
  activeScanAbort = controller;
  const activeProvider = VALID_PROVIDERS.has(settings.activeProvider) ? settings.activeProvider : 'ollama';
  const activeModel = settings.providerConfigs[activeProvider]?.model || '';
  const sendEvent = (channel, data) => {
    try {
      if (event?.sender && !event.sender.isDestroyed()) {
        event.sender.send(channel, data);
      }
    } catch { /* ignore */ }
  };
  try {
    const result = await analyzeCurrentScreen({
      provider: activeProvider,
      config: settings.providerConfigs[activeProvider] || {},
      prompt: typeof payload.prompt === 'string' ? payload.prompt : '',
      attachScreen: typeof payload.attachScreen === 'boolean' ? payload.attachScreen : undefined,
      analysisMode: payload.analysisMode === 'detailed' ? 'detailed' : 'fast',
      regenerate: payload.regenerate === true,
      confirmed: payload.confirmed === true,
      responseStyle: settings.responseStyle,
      explanationTone: settings.explanationTone,
      imageDetail: settings.imageDetail,
      signal: controller.signal,
      onStage: (stage) => sendEvent('scan:stream:stage', { stage }),
      onChunk: (delta, fullText) => sendEvent('scan:stream:chunk', { delta, fullText }),
    });
    return { ok: true, ...result };
  } catch (err) {
    if (controller.signal.aborted) {
      return {
        ok: false,
        error: {
          kind: 'cancelled',
          title: 'Cancelled',
          message: 'Cancelled.',
          provider: activeProvider,
          model: activeModel,
          stage: 'cancelled',
          retryable: false,
        },
      };
    }
    const c = err?.classified || {};
    return {
      ok: false,
      error: {
        kind: c.kind || 'unknown',
        title: c.title || 'Screen Scan failed',
        message: c.message || err?.message || 'Screen Scan failed.',
        status: c.status || 0,
        providerCode: c.providerCode || '',
        provider: c.provider || activeProvider,
        model: c.model || activeModel,
        stage: c.stage || 'image_analysis',
        detail: c.detail || '',
        retryable: Boolean(c.retryable),
      },
    };
  } finally {
    if (activeScanAbort === controller) activeScanAbort = null;
  }
});

function syncBounds() {
  if (!win) return;
  const next = overlayBounds();
  const cur = win.getBounds();
  if (cur.x !== next.x || cur.y !== next.y || cur.width !== next.width || cur.height !== next.height) {
    win.setBounds(next);
  }
}

ipcMain.handle('shortcut:get-status', () => shortcutStatus);

app.whenReady().then(() => {
  app.dock?.hide();
  createWindow();
  buildTray();
  syncGlobalShortcut();
  setInterval(pollIdle, IDLE_POLL_MS);
  screen.on('display-metrics-changed', syncBounds);
  screen.on('display-added', syncBounds);
  screen.on('display-removed', syncBounds);
});

app.on('will-quit', () => {
  try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
});
app.on('window-all-closed', () => app.quit());
app.on('second-instance', () => win?.showInactive());
