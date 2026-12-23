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

const stage = new Stage(document.getElementById('app'));
const screen = new ScreenSpace(stage);

let mobName = MOBS[settings.mob] ? settings.mob : 'bee';
const character = new Character({ mob: createMob(mobName), scene: stage.scene, settings });
stage.scene.add(character.mob.root);

const bubble = new SpeechBubble({
  scanHost,
  mobHost: host,
  settings,
  onOpenChange: (open) => character.setPaused('bubble', open),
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
    settings.chatAccentOverride ?? '',
    settings.bubbleSize ?? '',
    settings.bubbleWidth ?? '',
    settings.chatMaxHeight ?? '',
    settings.bubbleFontSize ?? '',
    settings.bubbleOpacity ?? '',
    settings.bubblePlacement ?? '',
    settings.chatRadius ?? '',
    settings.chatShadow ?? '',
    settings.chatConnector ?? '',
    settings.chatSpacing ?? '',
    settings.chatTransitions ?? '',
    settings.chatReduceMotion ?? '',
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
  stage.render();
});
loop.start();

character.fsm.listeners.add((name) => host?.reportState(name));

host?.onCommand(({ type, name, surprised, reason, active }) => {
  if (type === 'pause') {
    character.setPaused(reason, Boolean(active));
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
