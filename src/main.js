import { Stage } from './core/Stage.js';
import { Loop } from './core/Loop.js';
import { ScreenSpace } from './core/ScreenSpace.js';
import { connectSettings } from './core/Settings.js';
import { MOBS, createMob, disposeMob } from './mobs/index.js';
import { Character } from './character/Character.js';
import { ACTIONS } from './character/states.js';
import { PointerDirector } from './interaction/PointerDirector.js';
import { MobMenu } from './interaction/MobMenu.js';
import { SpeechBubble } from './interaction/SpeechBubble.js';

const host = window.mobHost ?? null;
const scanHost = window.scanHost ?? null;
const { settings, save } = await connectSettings();

const appEl = document.getElementById('app');
const stage = new Stage(appEl);
const screen = new ScreenSpace(stage);

let mobName = MOBS[settings.mob] ? settings.mob : 'bee';
const character = new Character({ mob: createMob(mobName), scene: stage.scene, settings });
stage.scene.add(character.mob.root);

// Real 3D companion flight state (reuses the single existing companion & loop)
const flight = {
  phase: 'desktop', // 'desktop' | 'to-corner' | 'parked' | 'to-desktop'
  t: 0,
  duration: 0.48,
  saved: null, // { x, lift, facing, scale }
  from: null,  // { x, y, scale }
  ctrl: null,  // { x, y }
  to: null,    // { x, y, scale }
};

function easeInOutCubic(p) {
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

function isReducedMotion() {
  return settings.chatMotion === 'reduced' || Boolean(settings.chatReduceMotion)
    || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function getCornerTarget() {
  const rect = bubble.getFullscreenFrameRect();
  if (!rect) return null;
  const targetScale = screen.scaleForPixels(Math.min(settings.petSize || 110, Math.round(rect.width * 0.72)));
  const wx = screen.toWorldX(rect.cx);
  const wy = screen.toWorldY(rect.cy) - (character.mob.height * targetScale * 0.5);
  return { x: wx, y: wy, scale: targetScale };
}

function beginFlightToCorner() {
  const { scale, floorY } = character.placement;
  if (!flight.saved) {
    flight.saved = {
      x: character.loco.x,
      lift: character.lift,
      facing: character.loco.facing,
      scale,
    };
  }
  const curX = character.loco.x;
  const curY = floorY + character.lift;
  const target = getCornerTarget() || { x: curX, y: curY, scale: scale * 0.7 };
  flight.from = { x: curX, y: curY, scale };
  flight.to = target;
  flight.ctrl = {
    x: (curX + target.x) * 0.5 + (target.x >= curX ? -0.6 : 0.6),
    y: Math.max(curY, target.y) + 1.15,
  };
  flight.t = 0;
  flight.duration = (!settings.fullscreenBeeAnimation || isReducedMotion()) ? 0.12 : 0.48;
  flight.phase = 'to-corner';
  appEl.classList.remove('is-hidden-for-quick');
  appEl.classList.add('is-above-fullscreen');
}

function beginReturnFlight() {
  if (!flight.saved) {
    flight.phase = 'desktop';
    appEl.classList.remove('is-above-fullscreen');
    return;
  }
  const { floorY, minX, maxX, maxLift } = character.placement;
  const safeX = Math.max(minX, Math.min(maxX, flight.saved.x));
  const safeLift = Math.max(0, Math.min(maxLift, flight.saved.lift));
  const curPos = character.mob.root.position;
  const curScale = character.mob.root.scale.x || flight.saved.scale;
  const target = { x: safeX, y: floorY + safeLift, scale: flight.saved.scale };
  flight.from = { x: curPos.x, y: curPos.y, scale: curScale };
  flight.to = target;
  flight.ctrl = {
    x: (curPos.x + target.x) * 0.5,
    y: Math.max(curPos.y, target.y) + 0.9,
  };
  flight.t = 0;
  flight.duration = (!settings.fullscreenBeeAnimation || isReducedMotion()) ? 0.12 : 0.44;
  flight.phase = 'to-desktop';
  character.loco.x = safeX;
  character.lift = safeLift;
  character.loco.facing = flight.saved.facing;
}

function applyFlightOverride(dt, t) {
  if (flight.phase === 'desktop') return;

  if (flight.phase === 'parked') {
    const corner = getCornerTarget();
    if (corner) {
      const bob = Math.sin(t * 2.2) * 0.04;
      character.mob.root.position.set(corner.x, corner.y + bob, 0);
      character.mob.root.scale.setScalar(corner.scale);
      stage.setShadowStrength(0);
    }
    return;
  }

  // Refresh destination while flying into corner in case window finishes resizing
  if (flight.phase === 'to-corner') {
    const liveCorner = getCornerTarget();
    if (liveCorner) flight.to = liveCorner;
  }

  flight.t += dt / Math.max(0.05, flight.duration);
  const p = Math.min(1, flight.t);
  const e = easeInOutCubic(p);
  const inv = 1 - e;
  const x = inv * inv * flight.from.x + 2 * inv * e * flight.ctrl.x + e * e * flight.to.x;
  const y = inv * inv * flight.from.y + 2 * inv * e * flight.ctrl.y + e * e * flight.to.y;
  const s = flight.from.scale + (flight.to.scale - flight.from.scale) * e;
  character.mob.root.position.set(x, y, 0);
  character.mob.root.scale.setScalar(s);
  stage.setShadowStrength(0);

  if (p >= 1) {
    if (flight.phase === 'to-corner') {
      flight.phase = 'parked';
    } else if (flight.phase === 'to-desktop') {
      flight.phase = 'desktop';
      flight.saved = null;
      appEl.classList.remove('is-above-fullscreen');
    }
  }
}

const bubble = new SpeechBubble({
  scanHost,
  mobHost: host,
  settings,
  onOpenChange: (open) => character.setPaused('bubble', open),
  onModeChange: (next, prev) => {
    if (next === 'quick') {
      appEl.classList.add('is-hidden-for-quick');
      appEl.classList.remove('is-above-fullscreen');
      if (flight.phase !== 'desktop') {
        flight.phase = 'desktop';
        flight.saved = null;
      }
      return;
    }
    if (next === 'hidden') {
      appEl.classList.remove('is-hidden-for-quick', 'is-above-fullscreen');
      flight.phase = 'desktop';
      flight.saved = null;
      return;
    }
    if (next === 'fullscreen') {
      beginFlightToCorner();
      return;
    }
    if (next === 'companion') {
      appEl.classList.remove('is-hidden-for-quick');
      if (prev === 'fullscreen') {
        beginReturnFlight();
      } else {
        flight.phase = 'desktop';
        flight.saved = null;
        appEl.classList.remove('is-above-fullscreen');
      }
    }
  },
});
const menu = new MobMenu({
  settings,
  save,
  onOpenChange: (open) => character.setPaused('menu', open),
  onOpenDashboard: () => {
    character.setPaused('dashboard', true);
    if (host?.openDashboard) host.openDashboard();
    else window.open('./assistant.html', 'minecraft_bee_dashboard', 'width=1080,height=740');
  },
  onOpenScan: () => {
    bubble.startScan();
  },
  onOpenChat: () => {
    bubble.startChat();
  },
});
const director = new PointerDirector({ character, screen, host, canvas: stage.renderer.domElement, menu, bubble });

/** Swap the pet's body in place; the character keeps its position, mood and state. */
function applyMob(name) {
  if (!MOBS[name] || name === mobName) return;
  const previous = character.mob;
  const next = createMob(name);
  stage.scene.remove(previous.root);
  disposeMob(previous);
  stage.scene.add(next.root);
  character.setMob(next);
  mobName = name;
  character.trigger('idle', {}, true);
}

function updatePlacement() {
  const scale = screen.scaleForPixels(settings.petSize);
  const maxLift = screen.maxLift(scale, character.mob.height);
  const [minX, maxX] = screen.movementRange(scale);
  const floorY = screen.floorY(scale);
  character.setPlacement({
    scale,
    floorY,
    minX,
    maxX,
    maxLift,
    halfWidth: screen.halfWidth,
    halfHeight: screen.halfHeight,
  });
  stage.setFocus(character.loco.x, floorY, scale);
  stage.setShadowStrength(1 - character.lift / (1.2 * Math.max(0.2, scale)));
}

let lastBubbleAppearanceKey = '';
function syncBubbleAppearance() {
  const key = [
    settings.mob ?? '',
    settings.chatTheme ?? '',
    settings.chatGlass ?? '',
    settings.chatTextSize ?? '',
    settings.chatThinkingGlow ?? '',
    settings.chatGlowColor ?? '',
    settings.chatBaseTheme ?? '',
    settings.chatPreset ?? '',
    settings.chatBgOverride ?? '',
    settings.chatFgOverride ?? '',
    settings.chatAccentOverride ?? '',
    settings.chatPixelPattern ?? '',
    settings.chatPixelIntensity ?? '',
    settings.chatMessageStyle ?? '',
    settings.chatSizeMode ?? '',
    settings.chatMotion ?? '',
    settings.chatCustomWidth ?? '',
    settings.chatCustomHeight ?? '',
    settings.chatReduceMotion ?? '',
    settings.fullscreenBeeCorner ?? '',
    settings.fullscreenBeeAnimation ?? '',
    settings.userName ?? '',
  ].join('|');
  if (key === lastBubbleAppearanceKey) return;
  lastBubbleAppearanceKey = key;
  bubble.applyAppearance(settings);
}

function updateBubble(dt) {
  syncBubbleAppearance();
  if (!bubble.isOpen) return;
  const { scale, floorY } = character.placement;
  const petX = screen.toScreenX(character.loco.x);
  const petBottomY = screen.toScreenY(floorY + character.lift);
  const petTopY = screen.toScreenY(floorY + character.lift + character.mob.height * scale);
  const petHalfW = character.mob.halfWidth * scale * screen.pixelsPerUnit;
  bubble.updatePosition(dt, petX, petTopY, petBottomY, petHalfW, stage.width, stage.height);
}

const loop = new Loop((dt, t) => {
  if (settings.mob !== mobName) applyMob(settings.mob);
  updatePlacement();
  director.update(dt);
  character.update(dt, t);
  updateBubble(dt);
  applyFlightOverride(dt, t);
  stage.render();
});
loop.start();

character.fsm.listeners.add((name) => host?.reportState(name));

host?.onScanFinished?.((info) => {
  director.resyncFromCursor(info?.cursor || null);
  requestAnimationFrame(async () => {
    try {
      const freshCursor = (await host?.getLocalCursor?.()) || info?.cursor || null;
      director.resyncFromCursor(freshCursor);
    } catch {
      director.resyncFromCursor(info?.cursor || null);
    }
  });
  if (info && !info.cancelled && !info.error) {
    const busyStates = new Set(['sleep', 'sleepy', 'carried', 'drop']);
    if (!busyStates.has(character.stateName)) {
      character.trigger('pet', { count: 1, then: 'idle' }, true);
    }
  }
});

host?.onCommand(({ type, name, surprised, reason, active }) => {
  if (type === 'pause') {
    character.setPaused(reason, Boolean(active));
  } else if (type === 'toggle-quick-chat') {
    bubble.toggleQuickChat();
  } else if (type === 'scan') {
    bubble.startScan();
  } else if (type === 'trigger' && name === 'wake' && surprised) {
    character.trigger('surprised', { then: 'wake' }, true, { manual: true });
  } else if (type === 'trigger' && name === 'wake') {
    character.trigger('wake', {}, true, { manual: true });
  } else if (type === 'trigger' && name === 'idle') {
    character.trigger('idle', {}, true, { manual: true });
  } else if (type === 'trigger' && ACTIONS.includes(name)) {
    character.trigger(name, { then: 'idle' }, true, { manual: true });
  }
});

// Browser fallback (npx vite): number keys trigger moods.
if (!host) {
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    const key = e.key.toLowerCase();
    if (/^[0-9]$/.test(key) && ACTIONS[Number(key)]) character.trigger(ACTIONS[Number(key)], { then: 'idle' }, true);
  });
}

window.mob = { stage, character, director, menu, bubble, settings, screen, loop, get pet() { return character.mob; } };
