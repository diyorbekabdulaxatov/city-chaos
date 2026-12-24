// DOM overlay HUD and the minimap.
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor(game) {
    this.game = game;
    this.el = {
      root: $('hud'), money: $('hud-money'), stats: $('hud-stats'), hp: $('hud-hp-bar'), weapon: $('hud-weapon'),
      speed: $('hud-speed'), speedVal: $('hud-speed-val'), carHp: $('hud-car-hp-bar'),
      ev: $('hud-event'), evTitle: $('hud-event-title'), evObj: $('hud-event-obj'), evTimer: $('hud-event-timer'),
      hint: $('hud-hint'), center: $('hud-center'), cross: $('crosshair'), map: $('minimap'),
    };
    this.mapCtx = this.el.map.getContext('2d');
    this.centerT = 0;
    this.hitT = 0;
    this.lastHint = null;
    this.shownMoney = 0;
  }

  show() { this.el.root.classList.remove('hidden'); }

  hint(text) {
    if (text === this.lastHint) return;
    this.lastHint = text;
    this.el.hint.textContent = text;
    this.el.hint.classList.toggle('show', !!text);
  }

  center(title, sub = '', dur = 2.5) {
    this.el.center.innerHTML = `${title}${sub ? `<small>${sub}</small>` : ''}`;
    this.el.center.classList.add('show');
    this.centerT = dur;
  }

  event(title, obj, timer, warn = false) {
    if (!title) { this.el.ev.classList.add('hidden'); return; }
    this.el.ev.classList.remove('hidden');
    this.el.evTitle.textContent = title;
    this.el.evObj.textContent = obj;
    this.el.evTimer.textContent = timer;
    this.el.evTimer.classList.toggle('warn', warn);
  }

  hitMarker() { this.hitT = 0.12; }

  flashDamage() {
    const r = this.el.root;
    r.style.boxShadow = 'inset 0 0 120px rgba(255,0,0,0.55)';
    clearTimeout(this.dmgTO);
    this.dmgTO = setTimeout(() => (r.style.boxShadow = ''), 150);
  }

  update(dt) {
    const g = this.game;
    const p = g.player;
    this.shownMoney += (p.money - this.shownMoney) * Math.min(1, dt * 6);
    if (Math.abs(p.money - this.shownMoney) < 1) this.shownMoney = p.money;
    this.el.money.textContent = '$' + Math.round(this.shownMoney).toLocaleString('en-US');
    this.el.stats.textContent = `Vayron qilingan mashinalar: ${g.stats.cars}`;
    this.el.hp.style.width = Math.max(0, p.hp) + '%';
    const w = g.weapons.current;
    this.el.weapon.textContent = `${w.name}${w.ammo === Infinity ? '' : '  ' + w.ammo}`;
    const inCar = p.state === 'car' && p.car;
    this.el.speed.classList.toggle('hidden', !inCar);
    if (inCar) {
      this.el.speedVal.textContent = Math.round(Math.abs(p.car.speed()) * 3.6);
      this.el.carHp.style.width = Math.max(0, p.car.hp) + '%';
    }
    this.el.cross.classList.toggle('hidden', p.state === 'dead');
    this.hitT -= dt;
    this.el.cross.classList.toggle('hit', this.hitT > 0);
    if (this.centerT > 0) {
      this.centerT -= dt;
      if (this.centerT <= 0) this.el.center.classList.remove('show');
    }
    this.drawMap();
  }

  drawMap() {
    const g = this.game;
    const ctx = this.mapCtx;
    const S = this.el.map.width;
    const mm = g.city.minimap;
    const p = g.player.state === 'car' && g.player.car ? g.player.car.position : g.player.position;
    const scale = 0.55; // px per metre on the minimap
    const k = scale / mm.px;
    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.beginPath();
    ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#2b6f8f';
    ctx.fillRect(0, 0, S, S);
    // rotate so the camera looks "up"
    ctx.translate(S / 2, S / 2);
    ctx.rotate(g.rig.yaw - Math.PI);
    const ix = (p.x + mm.ext) * mm.px, iz = (p.z + mm.ext) * mm.px;
    ctx.drawImage(mm.canvas, -ix * k, -iz * k, mm.canvas.width * k, mm.canvas.height * k);
    const toMap = (x, z) => [(x - p.x) * scale, (z - p.z) * scale];
    // cars
    for (const v of g.vehicles) {
      if (v.removed || v === g.player.car) continue;
      const [x, z] = toMap(v.position.x, v.position.z);
      if (x * x + z * z > (S / 2 / 1) ** 2 * 4) continue;
      ctx.fillStyle = v.destroyed ? '#333' : v.driver === 'ai' ? '#f4f4f4' : '#9fb3c8';
      ctx.fillRect(x - 2, z - 2, 4, 4);
    }
    // event markers
    for (const m of g.events.mapMarkers()) {
      let [x, z] = toMap(m.x, m.z);
      const d = Math.hypot(x, z), R = S / 2 - 10;
      if (d > R) { x *= R / d; z *= R / d; }
      ctx.fillStyle = m.color;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, z, m.big ? 7 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    // player arrow (always pointing up = camera direction offset)
    ctx.save();
    ctx.translate(S / 2, S / 2);
    const heading = g.player.state === 'car' && g.player.car
      ? (() => { const f = g.player.car.forward(); return Math.atan2(f.x, f.z); })()
      : g.player.yaw;
    ctx.rotate(-(heading - g.rig.yaw));
    ctx.fillStyle = '#ffd84a';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -9); ctx.lineTo(7, 7); ctx.lineTo(0, 3); ctx.lineTo(-7, 7); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
    // north indicator
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(g.rig.yaw - Math.PI);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px Segoe UI';
    ctx.textAlign = 'center';
    ctx.fillText('N', 0, -S / 2 + 16);
    ctx.restore();
  }
}
