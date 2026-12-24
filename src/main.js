import RAPIER from '@dimforge/rapier3d-compat';
import { Game } from './game.js';
import { loadSave, writeSave } from './save.js';

async function boot(saved = {}) {
  await RAPIER.init();
  const game = new Game(document.getElementById('app'));
  window.__game = game;
  game.player.money = saved.money || 0;
  game.stats.cars = saved.cars || 0;
  if (saved.quality !== undefined) {
    game.manualQuality = true;
    game.setQuality(saved.quality);
  }
  const state = () => ({
    money: game.player.money,
    cars: game.stats.cars,
    // only a level the player picked: automatic drops are measured again next time
    quality: game.manualQuality ? game.quality : undefined,
  });
  window.claude?.hot?.snapshot?.(state);
  const save = () => writeSave(state());
  setInterval(save, 5000);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  game.loop();
  document.getElementById('loading').classList.add('hidden');
  const btn = document.getElementById('start-btn');
  btn.classList.remove('hidden');
  btn.addEventListener('click', () => game.start());
}

function start(data) {
  boot({ ...loadSave(), ...data }).catch((e) => {
    console.error(e);
    document.getElementById('loading').textContent = 'Xatolik: ' + e.message;
  });
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
