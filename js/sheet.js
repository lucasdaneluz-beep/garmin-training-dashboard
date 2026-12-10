// Bottom sheet for tap details (rings). Replaces the hover-style tooltip on touch:
// it sits at the bottom, clear of the finger, and closes with its button, a tap outside, or Escape.
let sheet = null, lastFocus = null;

function ensure() {
  if (sheet) return sheet;
  sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.hidden = true;
  sheet.innerHTML = '<div class="sheet-backdrop"></div><div class="sheet-panel" role="dialog" aria-modal="true" aria-label="Details"><div class="sheet-body"></div><button type="button" class="sheet-close">Close</button></div>';
  document.body.append(sheet);
  sheet.querySelector('.sheet-backdrop').addEventListener('click', hideSheet);
  sheet.querySelector('.sheet-close').addEventListener('click', hideSheet);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) hideSheet(); });
  return sheet;
}

export function showSheet(html) {
  const s = ensure();
  lastFocus = document.activeElement;
  s.querySelector('.sheet-body').innerHTML = html;
  s.hidden = false;
  requestAnimationFrame(() => s.classList.add('open'));
  s.querySelector('.sheet-close').focus({ preventScroll: true });
}

export function hideSheet() {
  if (!sheet || sheet.hidden) return;
  sheet.classList.remove('open');
  sheet.hidden = true;
  if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}
