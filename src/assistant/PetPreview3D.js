import * as THREE from 'three';
import { createPose, resetPose } from '../animation/Pose.js';
import { createMob, disposeMob } from '../mobs/index.js';

const SIZE_TO_SCALE = {
  64: 0.72,
  100: 0.96,
  140: 1.22,
  190: 1.48,
};

function scaleForPx(px) {
  const n = Number(px) || 100;
  if (SIZE_TO_SCALE[n]) return SIZE_TO_SCALE[n];
  return Math.min(1.55, Math.max(0.65, 0.42 + (n / 190) * 1.06));
}

/**
 * Shared live 3D preview renderer for the Dashboard.
 * Reuses the exact production Bee and Axolotl GLB rigs, materials, FaceDisplay, and animations.
 */
export class PetPreview3D {
  constructor(container, { mob = 'bee', petSize = 100, autoRotate = true } = {}) {
    this.container = container;
    this.mobName = null;
    this.mob = null;
    this.petSize = petSize;
    this.targetScale = scaleForPx(petSize);
    this.currentScale = this.targetScale;
    this.autoRotate = autoRotate;
    this.idleAnimation = true;
    this.wingAnimation = true;
    this.animSpeed = 1;
    this.reduceMotion = false;
    this.active = true;
    this.previewAction = null;
    this.actionTime = 0;

    this.yaw = 0.42;
    this.dragging = false;
    this.dragStartX = 0;
    this.dragStartYaw = 0;
    this.pose = createPose();
    this.clockLast = performance.now();
    this.rafId = 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
    this.camera.position.set(0, 0.85, 3.85);
    this.camera.lookAt(0, 0.56, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.cursor = 'grab';
    this.renderer.domElement.setAttribute('aria-label', 'Live 3D companion preview');

    // Subtle studio lighting matching the desktop pet stage
    const hemi = new THREE.HemisphereLight(0xfff7e6, 0x2a2824, 1.35);
    const key = new THREE.DirectionalLight(0xfff3d4, 1.45);
    key.position.set(2.8, 3.6, 4.2);
    const rim = new THREE.DirectionalLight(0x9fb8df, 0.55);
    rim.position.set(-2.5, 1.4, -2.5);
    this.scene.add(hemi, key, rim);

    // Subtle grounded contact ring (not a 2D sprite)
    const ringGeo = new THREE.CircleGeometry(0.68, 32);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.24, depthWrite: false });
    this.shadow = new THREE.Mesh(ringGeo, ringMat);
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.scene.add(this.shadow);

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Drag to rotate horizontally
    const dom = this.renderer.domElement;
    this._onDown = (e) => {
      this.dragging = true;
      this.dragStartX = e.clientX;
      this.dragStartYaw = this.yaw;
      dom.style.cursor = 'grabbing';
    };
    this._onMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.dragStartX;
      this.yaw = this.dragStartYaw + dx * 0.012;
    };
    this._onUp = () => {
      this.dragging = false;
      dom.style.cursor = 'grab';
    };
    dom.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointermove', this._onMove);
    window.addEventListener('pointerup', this._onUp);

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.container);

    this.setMob(mob);
    this.resize();
    this._startLoop();
  }

  resize() {
    const w = Math.max(80, this.container.clientWidth || 220);
    const h = Math.max(80, this.container.clientHeight || 180);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setMob(name) {
    const target = name === 'axolotl' ? 'axolotl' : 'bee';
    if (this.mobName === target && this.mob) return;
    if (this.mob) {
      this.scene.remove(this.mob.root);
      disposeMob(this.mob);
      this.mob = null;
    }
    this.mobName = target;
    this.mob = createMob(target);
    this.mob.face.setExpression('happy');
    this.mob.face.autoBlink = true;
    this.mob.face.autoLook = false;
    this.scene.add(this.mob.root);
    if (target === 'axolotl') {
      this.camera.position.set(0, 0.72, 4.1);
      this.camera.lookAt(0, 0.48, 0);
    } else {
      this.camera.position.set(0, 0.85, 3.85);
      this.camera.lookAt(0, 0.56, 0);
    }
  }

  setSize(px) {
    this.petSize = px;
    this.targetScale = scaleForPx(px);
  }

  setOptions({ autoRotate, idleAnimation, wingAnimation, animSpeed, reduceMotion } = {}) {
    if (typeof autoRotate === 'boolean') this.autoRotate = autoRotate;
    if (typeof idleAnimation === 'boolean') this.idleAnimation = idleAnimation;
    if (typeof wingAnimation === 'boolean') this.wingAnimation = wingAnimation;
    if (typeof animSpeed === 'number' && Number.isFinite(animSpeed)) {
      this.animSpeed = Math.min(2, Math.max(0.5, animSpeed));
    }
    if (typeof reduceMotion === 'boolean') this.reduceMotion = reduceMotion;
  }

  playAction(action) {
    if (action === 'dance' || action === 'wave') {
      this.previewAction = action;
      this.actionTime = 0;
      this.mob?.face?.setExpression(action === 'dance' ? 'joy' : 'happy');
    } else {
      this.previewAction = null;
      this.actionTime = 0;
      this.mob?.face?.setExpression('neutral');
    }
  }

  setActive(active) {
    this.active = Boolean(active);
    if (this.active && !this.rafId) {
      this.clockLast = performance.now();
      this._startLoop();
    }
  }

  _startLoop() {
    if (this.rafId) return;
    const tick = (now) => {
      if (!this.active) {
        this.rafId = 0;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.clockLast) / 1000));
      this.clockLast = now;
      this._update(dt, now / 1000);
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  _update(dt, t) {
    if (!this.mob) return;
    const k = 1 - Math.exp(-10 * dt);
    this.currentScale += (this.targetScale - this.currentScale) * k;

    if (this.autoRotate && !this.dragging && !this.reduceMotion) {
      this.yaw += dt * 0.48;
    }

    resetPose(this.pose);
    const p = this.pose;
    const speed = this.animSpeed;

    if (this.previewAction) {
      this.actionTime += dt;
      if (this.previewAction === 'dance') {
        const beat = this.actionTime * Math.PI * 4;
        p.crouch = 0.03 + 0.03 * Math.sin(beat);
        p.torsoRoll = Math.sin(beat / 2) * 0.14;
        p.headRoll = -Math.sin(beat / 2) * 0.18;
        p.torsoYaw = Math.sin(beat / 4) * 0.22;
        p.armRaiseL = 1.2 + Math.sin(beat / 2) * 1.0;
        p.armRaiseR = 1.2 - Math.sin(beat / 2) * 1.0;
        if (this.actionTime > 4.2) {
          this.previewAction = null;
          this.mob.face.setExpression('happy');
        }
      } else if (this.previewAction === 'wave') {
        const up = Math.sin(Math.min(1, this.actionTime / 2.6) * Math.PI);
        p.armRaiseL = 2.2 * up;
        p.armSwingL = 0.25 * up;
        p.wristL = Math.sin(this.actionTime * 10) * 0.55 * up;
        p.headRoll = 0.16 * up;
        p.torsoRoll = -0.06 * up;
        if (this.actionTime > 2.6) {
          this.previewAction = null;
          this.mob.face.setExpression('happy');
        }
      }
    } else if (this.idleAnimation && !this.reduceMotion) {
      p.torsoRoll = Math.sin(t * 1.1 * speed) * 0.03;
      p.headRoll = Math.sin(t * 0.7 * speed) * 0.04;
      p.crouch = 0.01 + 0.006 * Math.sin(t * 1.5 * speed);
    }

    const breath = this.idleAnimation && !this.reduceMotion ? Math.sin(t * 1.7 * speed) : 0;
    this.mob.root.position.set(0, 0.05, 0);
    this.mob.root.scale.setScalar(this.currentScale);
    this.mob.root.rotation.y = this.yaw;
    this.shadow.scale.setScalar(this.currentScale * 0.92);

    this.mob.applyPose(p, breath);
    this.mob.face.update(dt, t);
    this.mob.animate(dt, {
      wingAnimation: this.wingAnimation && !this.reduceMotion,
      idleAnimation: (this.idleAnimation || Boolean(this.previewAction)) && !this.reduceMotion,
      animSpeed: speed,
    });
  }

  dispose() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this._ro?.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this._onDown);
    window.removeEventListener('pointermove', this._onMove);
    window.removeEventListener('pointerup', this._onUp);
    if (this.mob) {
      this.scene.remove(this.mob.root);
      disposeMob(this.mob);
      this.mob = null;
    }
    this.shadow.geometry?.dispose();
    this.shadow.material?.dispose();
    this.renderer.dispose();
  }
}
