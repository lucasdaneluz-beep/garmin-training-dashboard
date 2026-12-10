// ============================================================================
// pull.js - deliberate pull-to-refresh, plus the pinned status pill that also
// reports a refresh started with the button.
//
// Meant to be hard to trigger by accident:
//  - it only arms when the page is at the very top as the finger lands, and the
//    touch is not on a sideways-scrolling strip, a chart, a form field or a sheet;
//  - the first DEAD px of travel show nothing and the drag must be mostly vertical;
//  - the pill follows the finger at RESIST of its travel and the refresh arms only at
//    TRIGGER px of finger travel (about a sixth of a phone screen);
//  - it fires on release only, after at least MIN_MS of dragging, so a quick flick does
//    nothing; dragging back above TRIGGER cancels.
// These numbers are starting points chosen without a real phone to hand.
// ============================================================================

const DEAD = 24;
const TRIGGER = 130;
const RESIST = 0.4;
const MAX_SHIFT = 56;
const MIN_MS = 300;
const IGNORE = '.weekbar, .plot, .sheet, input, textarea, select, [data-no-pull]';

let pill, hideTimer = null, tick = null;

function setPill(text, mode, shift) {
  pill.textContent = '';
  const icon = document.createElement('span');
  icon.className = 'pull-icon';
  const label = document.createElement('span');
  label.textContent = text;
  pill.append(icon, label);
  pill.dataset.mode = mode;
  pill.style.setProperty('--pull-y', shift === undefined ? '0px' : shift + 'px');
  pill.hidden = false;
}

function hidePill() {
  clearTimeout(hideTimer);
  pill.hidden = true;
  pill.dataset.mode = '';
}

/** Pin "Updating from Garmin" with a seconds counter until endRunning() is called. */
export function startRunning() {
  clearTimeout(hideTimer);
  clearInterval(tick);
  const t0 = Date.now();
  const text = () => `Updating from Garmin… ${Math.floor((Date.now() - t0) / 1000)} s (up to a minute)`;
  setPill(text(), 'running');
  tick = setInterval(() => {
    pill.querySelector('span:last-child').textContent = text();
  }, 1000);
}

/** Replace the running state with a result. kind: 'ok' | 'warn' | 'bad'. */
export function endRunning(text, kind = 'ok') {
  clearInterval(tick);
  setPill(text, kind);
  clearTimeout(hideTimer);
  hideTimer = setTimeout(hidePill, kind === 'ok' ? 4000 : 9000);
}

export function initPull({ pillEl, onTrigger, isBusy }) {
  pill = pillEl;
  pill.addEventListener('click', () => { if (pill.dataset.mode !== 'running') hidePill(); });

  let state = 'idle'; // idle | maybe | pulling
  let x0 = 0, y0 = 0, t0 = 0, armed = false;

  const reset = () => {
    state = 'idle';
    armed = false;
    if (!isBusy()) hidePill();
  };

  document.addEventListener('touchstart', (e) => {
    state = 'idle';
    if (isBusy() || e.touches.length !== 1 || window.scrollY > 0) return;
    if (e.target.closest && e.target.closest(IGNORE)) return;
    state = 'maybe';
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
    t0 = Date.now();
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (state === 'idle') return;
    const dy = e.touches[0].clientY - y0;
    const dx = e.touches[0].clientX - x0;
    if (window.scrollY > 0 || dy < 0) { reset(); return; }
    if (state === 'maybe') {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { state = 'idle'; return; }
      if (dy <= DEAD || dy < 2 * Math.abs(dx)) return;
      state = 'pulling';
    }
    // Only now take the gesture from the browser, so ordinary scrolling is never blocked.
    if (e.cancelable) e.preventDefault();
    armed = dy >= TRIGGER;
    const shift = Math.min(MAX_SHIFT, (dy - DEAD) * RESIST);
    setPill(armed ? 'Release to refresh' : 'Pull to refresh', armed ? 'armed' : 'pulling', shift - 56);
  }, { passive: false });

  const end = () => {
    const fire = state === 'pulling' && armed && Date.now() - t0 >= MIN_MS && !isBusy();
    state = 'idle';
    armed = false;
    if (fire) onTrigger();
    else if (!isBusy()) hidePill();
  };
  document.addEventListener('touchend', end);
  document.addEventListener('touchcancel', () => reset());
}
