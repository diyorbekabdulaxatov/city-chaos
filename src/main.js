import RAPIER from '@dimforge/rapier3d-compat';
import { Game } from './game.js';

async function boot(saved = {}) {
  await RAPIER.init();
  const game = new Game(document.getElementById('app'));
  window.__game = game;
  game.player.money = saved.money || 0;
  game.stats.cars = saved.cars || 0;
  window.claude?.hot?.snapshot?.(() => ({ money: game.player.money, cars: game.stats.cars }));
  game.loop();
  document.getElementById('loading').classList.add('hidden');
  const btn = document.getElementById('start-btn');
  btn.classList.remove('hidden');
  btn.addEventListener('click', () => game.start());
}

function start(data) {
  boot(data || {}).catch((e) => {
    console.error(e);
    document.getElementById('loading').textContent = 'Xatolik: ' + e.message;
  });
}

const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start);
else start(hot?.data ?? {});
