import { MOBS, nextMob } from '../mobs/index.js';

const MARGIN_PX = 8;
const OFFSET_PX = 14;

/** Right-click popup next to the pet: "Screen Scan & Observe", "Chat", "Switch mob", and "Open Dashboard". */
export class MobMenu {
  constructor({ settings, save, onOpenDashboard = null, onOpenScan = null, onOpenChat = null, onOpenChange = null, parent = document.body }) {
    this.settings = settings;
    this.save = save;
    this.onOpenDashboard = onOpenDashboard;
    this.onOpenScan = onOpenScan;
    this.onOpenChat = onOpenChat;
    this.onOpenChange = onOpenChange;
    this.isOpen = false;

    this.el = document.createElement('div');
    this.el.className = 'mob-menu';
    this.el.innerHTML = `
      <button type="button" class="mob-menu__row mob-menu__scan">
        <span>Screen Scan &amp; Observe</span>
        <span class="mob-menu__value mob-menu__badge">AI</span>
      </button>
      <button type="button" class="mob-menu__row mob-menu__chat">
        <span>Chat</span>
        <span class="mob-menu__value">💬</span>
      </button>
      <div class="mob-menu__sep"></div>
      <button type="button" class="mob-menu__row mob-menu__switch">
        <span>Switch mob</span>
        <span class="mob-menu__value mob-menu__next"></span>
      </button>
      <button type="button" class="mob-menu__row mob-menu__dashboard">
        <span>Open Dashboard</span>
        <span class="mob-menu__value">⚙</span>
      </button>
    `;
    this.value = this.el.querySelector('.mob-menu__next');
    this.el.querySelector('.mob-menu__scan').addEventListener('click', () => {
      // Acquire bubble pause before releasing menu pause to avoid any movement blip.
      this.onOpenScan?.();
      this.close();
    });
    this.el.querySelector('.mob-menu__chat').addEventListener('click', () => {
      // Acquire bubble pause before releasing menu pause to avoid any movement blip.
      this.onOpenChat?.();
      this.close();
    });
    this.el.querySelector('.mob-menu__switch').addEventListener('click', () => {
      this.save({ mob: nextMob(this.settings.mob) });
      this.close();
    });
    this.el.querySelector('.mob-menu__dashboard').addEventListener('click', () => {
      // Acquire dashboard pause before releasing menu pause to avoid a single-frame move blip.
      this.onOpenDashboard?.();
      this.close();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
    });
    parent.appendChild(this.el);
  }

  contains(node) {
    return this.el.contains(node);
  }

  open(px, py) {
    this.value.textContent = MOBS[nextMob(this.settings.mob)].label;
    this.isOpen = true;
    this.onOpenChange?.(true);
    this.el.classList.add('open');
    // Sit to the right of the cursor, vertically centred on it, kept inside the window.
    const { offsetWidth: w, offsetHeight: h } = this.el;
    const x = Math.max(MARGIN_PX, Math.min(px + OFFSET_PX, window.innerWidth - w - MARGIN_PX));
    const y = Math.max(MARGIN_PX, Math.min(py - h / 2, window.innerHeight - h - MARGIN_PX));
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.remove('open');
    this.onOpenChange?.(false);
  }
}
