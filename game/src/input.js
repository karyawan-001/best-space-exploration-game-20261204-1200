// Keyboard and mouse input. Held keys give a thrust vector; one-shot presses
// (confirm, pause, scan, chart, restart) are queued as bit flags and taken once
// by the loop, so a press between two frames is never lost and never counted
// twice. A click is stored as a logical point the loop turns into an autopilot
// order (or a scan, when the click lands on a body in scanner range).

import { FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;
export const ACTION_CHART = 8;
export const ACTION_RESTART = 16;

const THRUST_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};
const CONFIRM_KEYS = new Set(['Enter']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);
const SCAN_KEYS = new Set(['KeyE']);
const CHART_KEYS = new Set(['KeyM']);
const RESTART_KEYS = new Set(['KeyR']);
const BRAKE_KEYS = new Set(['Space']);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let clickPoint = null;

  /** Turn a pointer event on the canvas into a point in the 1280x720 playfield. */
  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * FIELD.width,
      y: ((event.clientY - rect.top) / rect.height) * FIELD.height,
    };
  }

  window.addEventListener('keydown', (event) => {
    if (event.code in THRUST_KEYS) {
      held.add(event.code);
      event.preventDefault();
    } else if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (SCAN_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (CHART_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CHART;
    } else if (RESTART_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (BRAKE_KEYS.has(event.code)) {
      held.add(event.code);
      event.preventDefault();
    }
  });
  window.addEventListener('keyup', (event) => {
    held.delete(event.code);
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.clear();
  });
  canvas.addEventListener('pointerdown', (event) => {
    clickPoint = toLogical(event);
    actions |= ACTION_CONFIRM;
  });

  return {
    /** The thrust vector from the held keys, normalised to length 1 at most. */
    thrustVector() {
      let x = 0;
      let y = 0;
      for (const code of held) {
        const vector = THRUST_KEYS[code];
        if (vector) {
          x += vector[0];
          y += vector[1];
        }
      }
      const size = Math.hypot(x, y);
      if (size > 1) {
        x /= size;
        y /= size;
      }
      return { x, y };
    },
    /** True while the brake key is held. */
    brakeHeld() {
      return held.has('Space');
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The last click point since the last call, in logical playfield coordinates. */
    takeClick() {
      const point = clickPoint;
      clickPoint = null;
      return point;
    },
  };
}
