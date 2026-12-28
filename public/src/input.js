// Keyboard and mouse, or thumbs. Produces the same command either way.
import { ACT_EAT } from '../shared/config.js';
import { clamp } from '../shared/math.js';
import { PITCH_MAX, PITCH_MIN } from '../shared/physics.js';

const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'run', ShiftRight: 'run', Space: 'hop', KeyE: 'peck', KeyQ: 'coo', KeyF: 'aim',
};

export class Input {
  constructor(canvas, { onPause, onMute }) {
    this.canvas = canvas;
    this.active = false;
    this.locked = false;
    this.noLock = false; // the browser refused pointer lock: drag to look instead
    this.yaw = 0;
    this.pitch = -0.18;
    this.held = {};
    this.once = {};
    this.stick = { x: 0, y: 0 };
    this.run = false;
    this.up = false; // the musket, on a touch screen
    this.onPause = onPause;
    this.touch = matchMedia('(pointer: coarse)').matches;

    addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !/^(INPUT|SELECT)$/.test(e.target.tagName)) onMute();
      if (!this.active) return;
      if (e.code === 'Escape') { this.onPause(); return; }
      const k = KEYS[e.code];
      if (!k) return;
      e.preventDefault();
      if (!e.repeat) { this.held[k] = true; this.once[k] = true; }
    });
    addEventListener('keyup', (e) => { if (KEYS[e.code]) this.held[KEYS[e.code]] = false; });
    addEventListener('blur', () => { this.held = {}; });

    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      if (was && !this.locked && this.active) this.onPause();
    });
    document.addEventListener('pointerlockerror', () => { this.noLock = true; });

    let drag = null;
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.active || this.touch) return;
      if (e.button === 2) { this.held.aim = true; return; }
      if (e.button !== 0) return;
      if (!this.locked && !this.noLock) { this.lock(); return; }
      if (this.locked || this.held.aim) this.fire();
      else drag = { moved: 0 }; // a click shoots, dragging looks around
    });
    addEventListener('mousemove', (e) => {
      if (!this.active) return;
      if (this.locked) this.look(e.movementX, e.movementY, 0.0023);
      else if (drag || this.held.aim) {
        if (drag) drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
        this.look(e.movementX, e.movementY, 0.005);
      }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 2) this.held.aim = false;
      if (e.button !== 0) return;
      if (this.active && drag?.moved < 5) this.fire();
      drag = null;
    });
    this.thumbs();
  }

  /** The shot goes where the crosshair was at that moment, not where it is a tick later. */
  fire() { this.once.fire = { yaw: this.yaw, pitch: this.pitch }; }

  /** Touch: one tap takes the musket out, another puts it away. */
  raise(up) {
    this.up = up;
    document.getElementById('thumbs').classList.toggle('aiming', up);
    const b = document.querySelector('#thumbs [data-do=aim]');
    b.setAttribute('aria-pressed', up);
    b.textContent = up ? 'Lower' : 'Aim';
  }

  look(dx, dy, k) {
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, PITCH_MIN, PITCH_MAX);
  }

  async lock() {
    if (this.touch || this.noLock) return;
    try { await this.canvas.requestPointerLock(); } catch (e) {
      // "exited the lock before this request was completed" means try again, not never
      if (e?.name !== 'InvalidStateError' && !/exited/i.test(e?.message || '')) this.noLock = true;
    }
  }

  start() { this.active = true; this.held = {}; this.once = {}; this.lock(); }

  stop() {
    this.active = false;
    this.raise(false);
    this.held = {};
    this.once = {};
    this.stick = { x: 0, y: 0 };
    if (this.locked) document.exitPointerLock();
  }

  thumbs() {
    const pad = document.getElementById('stick'), nub = pad.firstElementChild;
    let id = null;
    const move = (e) => {
      const r = pad.getBoundingClientRect();
      let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const d = Math.hypot(x, y);
      if (d > 1) { x /= d; y /= d; }
      this.stick = d > 0.22 ? { x, y } : { x: 0, y: 0 };
      nub.style.transform = `translate(${x * r.width * 0.32}px, ${y * r.width * 0.32}px)`;
    };
    pad.addEventListener('pointerdown', (e) => { id = e.pointerId; pad.setPointerCapture(id); move(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
    const up = (e) => { if (e.pointerId === id) { id = null; this.stick = { x: 0, y: 0 }; nub.style.transform = ''; } };
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);

    document.getElementById('thumbs').addEventListener('contextmenu', (e) => e.preventDefault()); // a long press
    let look = null;
    for (const b of document.querySelectorAll('#thumbs [data-do]')) {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (b.dataset.do === 'run') {
          this.run = !this.run;
          b.setAttribute('aria-pressed', this.run);
        } else if (b.dataset.do === 'aim') this.raise(!this.up);
        else if (b.dataset.do === 'fire') {
          this.fire();
          b.setPointerCapture(e.pointerId);
          look = { id: e.pointerId, x: e.clientX, y: e.clientY }; // the same thumb can aim the next one
        } else this.once[b.dataset.do] = true;
      });
    }
    this.canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') look = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    const turn = (e) => {
      if (!this.active || look?.id !== e.pointerId) return;
      this.look(e.clientX - look.x, e.clientY - look.y, 0.0062);
      look.x = e.clientX;
      look.y = e.clientY;
    };
    const end = (e) => { if (look?.id === e.pointerId) look = null; };
    const trigger = document.querySelector('#thumbs [data-do=fire]');
    for (const t of [this.canvas, trigger]) {
      t.addEventListener('pointermove', turn);
      t.addEventListener('pointerup', end);
      t.addEventListener('pointercancel', end);
    }
  }

  /** One tick's command. Key presses are used up; held keys are not. */
  take() {
    const h = this.held, o = this.once;
    const x = (h.right ? 1 : 0) - (h.left ? 1 : 0) + this.stick.x;
    const y = (h.up ? 1 : 0) - (h.down ? 1 : 0) - this.stick.y;
    const cmd = {
      m: Math.hypot(x, y) > 0.1 ? this.yaw - Math.atan2(x, y) : null,
      r: !!h.run || (this.touch && this.run),
      j: !!o.hop,
      a: o.peck || h.peck ? ACT_EAT : 0, // which is a plain peck where there are no crumbs
      c: !!o.coo,
      h: !!h.aim || this.up,
      f: !!o.fire, y: o.fire ? o.fire.yaw : this.yaw, p: o.fire ? o.fire.pitch : this.pitch,
    };
    this.once = {};
    return cmd;
  }
}
