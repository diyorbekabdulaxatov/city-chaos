// Progress saved in localStorage: money, destroyed cars and the chosen graphics quality.
const KEY = 'shahar-xaosi';

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// Keeps only valid fields, so a damaged or edited save cannot break the game.
function clean(d) {
  const out = { money: count(d?.money), cars: count(d?.cars) };
  if ([0, 1, 2].includes(d?.quality)) out.quality = d.quality;
  return out;
}

export function loadSave() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))); } catch { return clean(null); }
}

let last = '';
export function writeSave(data) {
  const s = JSON.stringify(clean(data));
  if (s === last) return;
  try { localStorage.setItem(KEY, s); last = s; } catch { /* storage blocked or full: play without saving */ }
}
