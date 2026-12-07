// Keyboard and pointer input. Held keys give a steering vector; one-shot presses (start,
// pause, pass, a released shot) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. Holding Space charges a shot: the
// longer it is held (up to 0.7 s) the harder the shot flies when it is released.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_PASS = 4;
export const ACTION_SHOOT = 8;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight']);
const CONFIRM = new Set(['Enter']);
const PASS = new Set(['KeyX', 'KeyQ']);
const SHOOT = new Set(['Space']);
const PAUSE = new Set(['KeyP', 'Escape']);

/** Seconds of holding Space for a full-power shot. */
const CHARGE_TIME = 0.7;

export function createInput(target) {
  const keys = new Set();
  let actions = 0;
  let shootPower = 0;
  let shootHeldSince = 0;
  let mouseX = 0;
  let mouseY = 0;
  let clickPass = null;
  let clickShoot = null;

  function chargePower(now) {
    return shootHeldSince === 0 ? 0 : Math.min(1, (now - shootHeldSince) / (CHARGE_TIME * 1000));
  }

  window.addEventListener('keydown', (event) => {
    if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PASS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PASS;
    } else if (SHOOT.has(event.code)) {
      if (!event.repeat) {
        shootHeldSince = performance.now();
        // Space also confirms on the title and full-time screens; the loop decides which it means.
        actions |= ACTION_CONFIRM;
      }
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (!UP.has(event.code) && !DOWN.has(event.code) && !LEFT.has(event.code) && !RIGHT.has(event.code) && !SPRINT.has(event.code)) {
      return;
    }
    keys.add(event.code);
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    if (SHOOT.has(event.code) && shootHeldSince !== 0) {
      // Even the quickest tap shoots, at minimum power.
      shootPower = Math.max(0.25, chargePower(performance.now()));
      shootHeldSince = 0;
      actions |= ACTION_SHOOT;
    }
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    keys.clear();
    shootHeldSince = 0;
  });
  target.addEventListener('pointermove', (event) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
  });
  target.addEventListener('pointerdown', (event) => {
    mouseX = event.clientX;
    mouseY = event.clientY;
    if (event.button === 0) {
      clickPass = { x: event.clientX, y: event.clientY };
      actions |= ACTION_CONFIRM;
    } else if (event.button === 2) {
      clickShoot = { x: event.clientX, y: event.clientY };
    }
    event.preventDefault();
  });
  target.addEventListener('contextmenu', (event) => event.preventDefault());

  function held(set) {
    for (const code of set) if (keys.has(code)) return true;
    return false;
  }

  return {
    /** The steering vector from the held movement keys, normalised. */
    move() {
      const x = (held(RIGHT) ? 1 : 0) - (held(LEFT) ? 1 : 0);
      const y = (held(DOWN) ? 1 : 0) - (held(UP) ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    sprint() {
      return held(SPRINT);
    },
    /** How hard a shot held on Space would be right now, 0 when not held. */
    shootCharge() {
      return chargePower(performance.now());
    },
    /** The last pointer position, in client pixels (the renderer turns it into field pixels). */
    mouse() {
      return { x: mouseX, y: mouseY };
    },
    /** A left-click's client position since the last call, or null; a click passes the ball. */
    takeClickPass() {
      const taken = clickPass;
      clickPass = null;
      return taken;
    },
    /** A right-click's client position since the last call, or null; a click shoots at that spot. */
    takeClickShoot() {
      const taken = clickShoot;
      clickShoot = null;
      return taken;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The power of the shot released since the last call, or null. */
    takeShootPower() {
      const taken = shootPower;
      shootPower = 0;
      return taken === 0 ? null : taken;
    },
  };
}
