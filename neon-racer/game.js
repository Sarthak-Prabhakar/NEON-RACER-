/* ============================================================
   NEON RACER — game.js
   Endless highway racer:
     • collect coins (+50)
     • crash = game over
     • every 400 m: MAX SPEED +10%  and  DIFFICULTY +5%
   ============================================================ */

(() => {
'use strict';

/* ---------------- Canvas & helpers ---------------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

const rand  = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const choice = arr => arr[randi(0, arr.length - 1)];

/* ---------------- Track geometry ---------------- */
const ROAD = { left: 165, right: 635 };
const LANES = 4;
const LANE_W = (ROAD.right - ROAD.left) / LANES;
const laneX = i => ROAD.left + LANE_W * (i + 0.5);

/* ---------------- Configuration ---------------- */
const CFG = {
  baseSpeed: 300,        // px/s reference speed
  startFactor: 0.55,     // start at 55% of max
  accel: 42,             // px/s² gained while driving
  steer: 440,            // px/s lateral
  carW: 46,
  carH: 86,
  milestone: 400,        // metres between milestones
  speedStep: 0.10,       // +10% max speed per milestone  ← spec
  diffStep: 0.05,        // +5%  difficulty per milestone ← spec
  coinValue: 50
};

const TRAFFIC_COLORS = ['#ff4d9d', '#ffe600', '#7bff9b', '#b98cff', '#ff8a3d', '#00e5ff'];

/* ---------------- State ---------------- */
let state = 'menu';                 // menu | playing | paused | gameover
let score = 0, coins = 0, coinStreak = 0, distance = 0;
let speed = 0, maxSpeed = 0, boosts = 0, difficulty = 1;
let nextMilestone = CFG.milestone;
let spawnTimer = 0, shake = 0, time = 0, roadOffset = 0;
let best = +(localStorage.getItem('neonRacerBest') || 0);

const player = { x: laneX(1), y: H - 110, tilt: 0, targetX: null };

let traffic = [];      // { x, y, w, h, color, factor, passed }
let coinRows = [];     // { x, y, taken, t }
let particles = [];
let texts = [];
let roadside = [];     // scrolling neon posts

/* ---------------- Input ---------------- */
const keys = {};
const touch = { active: false, id: null, x: 0, px: 0 };

addEventListener('keydown', e => {
  if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;

  if (e.key === 'Enter') {
    if (state === 'menu' || state === 'gameover') startGame();
  }
  if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && (state === 'playing' || state === 'paused')) {
    state = state === 'paused' ? 'playing' : 'paused';
    if (state === 'paused') Sound.engineStop(); else Sound.engineStart();
    show('pause', state === 'paused');
  }
  if (e.key === 'm' || e.key === 'M') Sound.toggleMute();
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  const t = e.changedTouches[0];
  touch.active = true; touch.id = t.identifier;
  touch.x = touch.px = t.clientX;
  Sound.unlock();
}, { passive: false });

canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches)
    if (t.identifier === touch.id) touch.x = t.clientX;
}, { passive: false });

const endTouch = e => {
  for (const t of e.changedTouches)
    if (t.identifier === touch.id) { touch.active = false; touch.id = null; }
};
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);

document.getElementById('btn-start').addEventListener('click', startGame);
document.getElementById('btn-restart').addEventListener('click', startGame);

/* ---------------- DOM helpers ---------------- */
const el = id => document.getElementById(id);
function show(id, on) { el(id).classList.toggle('hidden', !on); }

function banner(text) {
  const b = el('banner');
  b.textContent = text;
  void b.offsetWidth;
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = '';
  b.classList.remove('hidden');
  clearTimeout(banner._t);
  banner._t = setTimeout(() => b.classList.add('hidden'), 2000);
}

/* ---------------- Roadside scenery ---------------- */
for (let y = 0; y < H + 80; y += 70) {
  roadside.push({ y, side: -1 }, { y: y + 35, side: 1 });
}

/* ---------------- Game flow ---------------- */
function startGame() {
  Sound.unlock();
  score = 0; coins = 0; coinStreak = 0; distance = 0;
  boosts = 0; difficulty = 1; nextMilestone = CFG.milestone;
  maxSpeed = CFG.baseSpeed;
  speed = CFG.baseSpeed * CFG.startFactor;
  player.x = laneX(1); player.targetX = null; player.tilt = 0;
  traffic = []; coinRows = []; particles = []; texts = [];
  spawnTimer = 1.0; shake = 0;
  state = 'playing';
  show('menu', false); show('gameover', false); show('pause', false);
  Sound.engineStart();
  banner('GO!');
}

function gameOver() {
  state = 'gameover';
  Sound.engineStop();
  Sound.crash();
  shake = 26;

  // debris
  for (let i = 0; i < 50; i++) {
    const a = rand(0, Math.PI * 2), s = rand(60, 420);
    particles.push({
      x: player.x, y: player.y,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60,
      life: rand(0.4, 1.1), max: 1,
      size: rand(3, 9),
      color: choice(['#ff4d4d', '#ffe600', '#ff8a3d', '#ffffff'])
    });
  }

  const isNew = score > best;
  if (isNew) { best = score; localStorage.setItem('neonRacerBest', best); }
  el('go-score').textContent = score;
  el('go-coins').textContent = coins;
  el('go-dist').textContent = Math.floor(distance) + 'm';
  el('go-best').textContent = best;
  el('menu-best').textContent = best;
  show('newbest', isNew);
  show('gameover', true);
}

/* ---------------- Spawning ---------------- */
function laneBlockedNearTop(lane) {
  // don't stack two cars in the same lane right at the spawn line
  return traffic.some(t => t.lane === lane && t.y < 220);
}

function spawnWave() {
  const lanes = [0, 1, 2, 3];
  // difficulty: 1 blocked lane early, sometimes 2 later on
  const blockedCount = (difficulty >= 1.3 && Math.random() < 0.45) ? 2 : 1;
  let blocked = [];

  for (let n = 0; n < blockedCount; n++) {
    const free = lanes.filter(l => !blocked.includes(l) && !laneBlockedNearTop(l));
    if (!free.length) break;
    const lane = choice(free);
    blocked.push(lane);
    traffic.push({
      lane,
      x: laneX(lane),
      y: -110,
      w: CFG.carW + rand(-2, 6),
      h: CFG.carH + rand(-6, 8),
      color: choice(TRAFFIC_COLORS),
      factor: rand(0.5, 0.82),      // their own speed as % of yours
      passed: false
    });
  }

  // coins go in a lane that is NOT blocked
  if (Math.random() < 0.8) {
    const free = lanes.filter(l => !blocked.includes(l) && !laneBlockedNearTop(l));
    if (free.length) {
      const lane = choice(free);
      const n = randi(2, 4);
      for (let i = 0; i < n; i++) {
        coinRows.push({ x: laneX(lane), y: -60 - i * 52, t: rand(0, 6), taken: false });
      }
    }
  }

  // interval shrinks as difficulty rises (5% harder each milestone)
  spawnTimer = rand(0.62, 1.05) / difficulty;
  spawnTimer = clamp(spawnTimer, 0.34, 1.4);
}

/* ---------------- FX ---------------- */
function addText(x, y, str, color) {
  texts.push({ x, y, str, color, life: 1.0 });
}

function sparkle(x, y, color, n = 12) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 220);
    particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: rand(0.25, 0.6), max: 1, size: rand(2, 5), color
    });
  }
}

/* ---------------- Milestone: +10% speed, +5% difficulty ---------------- */
function checkMilestone() {
  if (distance < nextMilestone) return;
  nextMilestone += CFG.milestone;
  boosts++;

  maxSpeed = CFG.baseSpeed * (1 + CFG.speedStep * boosts);   // +10%
  difficulty = 1 + CFG.diffStep * boosts;                    // +5%

  banner(`⚡ MAX SPEED +10%  ·  DANGER +5%`);
  Sound.milestone();
  sparkle(player.x, player.y, '#ffe600', 26);
}

/* ---------------- Update ---------------- */
function update(dt) {
  time += dt;
  if (shake > 0) shake = Math.max(0, shake - dt * 45);

  /* scenery always scrolls (slower on menus) */
  const scroll = (state === 'playing' ? speed : 140) * dt;
  roadOffset += scroll;
  for (const p of roadside) {
    p.y += scroll;
    if (p.y > H + 40) p.y -= H + 120;
  }

  /* particles & texts */
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 0.95; p.vy *= 0.95;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = texts.length - 1; i >= 0; i--) {
    texts[i].y -= 45 * dt;
    texts[i].life -= dt;
    if (texts[i].life <= 0) texts.splice(i, 1);
  }

  if (state !== 'playing') return;

  /* --- speed: accelerates toward maxSpeed (which grows +10% per milestone) --- */
  speed = Math.min(maxSpeed, speed + CFG.accel * dt);
  distance += speed * dt / 8;                 // metres
  checkMilestone();
  Sound.engineUpdate(clamp(speed / (CFG.baseSpeed * 2), 0, 1));

  /* --- steering --- */
  let dir = 0;
  if (keys['arrowleft'] || keys['a']) dir -= 1;
  if (keys['arrowright'] || keys['d']) dir += 1;

  if (touch.active) {
    const rect = canvas.getBoundingClientRect();
    const scale = W / rect.width;
    const fingerX = (touch.x - rect.left) * scale;
    const delta = fingerX - touch.px;
    player.x += delta;
    touch.px = fingerX;
    player.tilt += (clamp(delta * 0.03, -0.4, 0.4) - player.tilt) * 12 * dt;
  } else {
    player.x += dir * CFG.steer * dt;
    player.tilt += (dir * 0.28 - player.tilt) * 10 * dt;
    if (!dir) player.tilt *= 0.9;
  }
  player.x = clamp(player.x, ROAD.left + CFG.carW / 2 + 4, ROAD.right - CFG.carW / 2 - 4);

  /* --- spawning --- */
  spawnTimer -= dt;
  if (spawnTimer <= 0) spawnWave();

  /* --- traffic --- */
  for (let i = traffic.length - 1; i >= 0; i--) {
    const t = traffic[i];
    const rel = speed * (1 - t.factor);       // how fast you gain on them
    t.y += rel * dt;
    if (t.y > H + 140) { traffic.splice(i, 1); continue; }

    /* near-miss bonus */
    if (!t.passed && t.y > player.y + 50) {
      t.passed = true;
      if (Math.abs(t.x - player.x) < (t.w + CFG.carW) / 2 + 26) {
        score += 25;
        addText(player.x, player.y - 60, 'NEAR MISS +25', '#7df9ff');
        Sound.nearMiss();
      }
    }

    /* collision → crash → game over */
    if (Math.abs(t.x - player.x) < (t.w + CFG.carW) / 2 - 6 &&
        Math.abs(t.y - player.y) < (t.h + CFG.carH) / 2 - 8) {
      gameOver();
      return;
    }
  }

  /* --- coins --- */
  for (let i = coinRows.length - 1; i >= 0; i--) {
    const c = coinRows[i];
    c.y += speed * dt;
    c.t += dt;
    if (c.y > H + 40) { coinRows.splice(i, 1); continue; }

    if (Math.abs(c.x - player.x) < 32 && Math.abs(c.y - player.y) < 46) {
      coinRows.splice(i, 1);
      coins++;
      coinStreak++;
      score += CFG.coinValue;
      addText(c.x, c.y, '+' + CFG.coinValue, '#ffe600');
      sparkle(c.x, c.y, '#ffe600', 14);
      Sound.coin(coinStreak);
    }
  }
  // streak resets when no coin collected for a bit
  if (!coinRows.length) coinStreak = Math.max(0, coinStreak - dt * 2);

  /* --- HUD --- */
  el('hud-score').textContent = score;
  el('hud-coins').textContent = coins;
  el('hud-speed').textContent = Math.round(speed * 0.42);
  el('hud-dist').textContent = Math.floor(distance);
  el('boost-tag').textContent = `TURBO +${boosts * 10}%  ·  DANGER +${Math.round(boosts * 5)}%`;
}

/* ---------------- Drawing ---------------- */
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* top-down car, seen from behind */
function drawCar(x, y, w, h, color, isPlayer = false, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  // shadow / glow
  ctx.shadowColor = color;
  ctx.shadowBlur = isPlayer ? 22 : 14;

  // body
  ctx.fillStyle = color;
  roundRect(-w / 2, -h / 2, w, h, 9);
  ctx.fill();

  // darker roof
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(0,0,0,.45)';
  roundRect(-w / 2 + 6, -h / 2 + h * 0.30, w - 12, h * 0.34, 5);
  ctx.fill();

  // windshield
  ctx.fillStyle = 'rgba(180,240,255,.55)';
  roundRect(-w / 2 + 7, -h / 2 + h * 0.14, w - 14, h * 0.15, 4);
  ctx.fill();

  // rear window
  ctx.fillStyle = 'rgba(120,200,255,.35)';
  roundRect(-w / 2 + 7, -h / 2 + h * 0.68, w - 14, h * 0.12, 4);
  ctx.fill();

  // tail lights (we see the back of cars ahead)
  ctx.fillStyle = '#ff2d2d';
  ctx.shadowColor = '#ff2d2d';
  ctx.shadowBlur = 10;
  ctx.fillRect(-w / 2 + 4, h / 2 - 9, 10, 5);
  ctx.fillRect(w / 2 - 14, h / 2 - 9, 10, 5);

  if (isPlayer) {
    // exhaust flame
    ctx.shadowBlur = 0;
    const f = 12 + Math.sin(time * 30) * 6;
    const g = ctx.createLinearGradient(0, h / 2, 0, h / 2 + f);
    g.addColorStop(0, '#00e5ff');
    g.addColorStop(1, 'rgba(123,47,247,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-10, h / 2); ctx.lineTo(10, h / 2); ctx.lineTo(0, h / 2 + f);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawCoin(c) {
  const squish = Math.abs(Math.cos(c.t * 4));
  const rx = 4 + 11 * squish;
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.shadowColor = '#ffe600';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#ffcf1a';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.55, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  if (squish > 0.55) {
    ctx.fillStyle = '#8a6a00';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('$', 0, 1);
  }
  ctx.restore();
}

function drawRoad() {
  // ground
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#12082a');
  bg.addColorStop(1, '#05040f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // asphalt
  ctx.fillStyle = '#101219';
  ctx.fillRect(ROAD.left, 0, ROAD.right - ROAD.left, H);

  // shoulder glow lines
  ctx.save();
  ctx.shadowColor = '#ff4d9d';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = '#ff4d9d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(ROAD.left, 0); ctx.lineTo(ROAD.left, H);
  ctx.moveTo(ROAD.right, 0); ctx.lineTo(ROAD.right, H);
  ctx.stroke();
  ctx.restore();

  // lane dashes
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  ctx.lineWidth = 4;
  ctx.setLineDash([46, 46]);
  ctx.lineDashOffset = -roadOffset % 92;
  for (let i = 1; i < LANES; i++) {
    const x = ROAD.left + LANE_W * i;
    ctx.beginPath();
    ctx.moveTo(x, -50); ctx.lineTo(x, H + 50);
    ctx.stroke();
  }
  ctx.restore();

  // roadside neon posts
  for (const p of roadside) {
    const x = p.side < 0 ? ROAD.left - 26 : ROAD.right + 26;
    ctx.save();
    ctx.shadowColor = p.side < 0 ? '#00e5ff' : '#b98cff';
    ctx.shadowBlur = 14;
    ctx.fillStyle = p.side < 0 ? '#00e5ff' : '#b98cff';
    ctx.fillRect(x - 4, p.y, 8, 22);
    ctx.restore();
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  if (shake > 0) ctx.translate(rand(-shake, shake) * 0.5, rand(-shake, shake) * 0.5);

  drawRoad();

  /* coins */
  for (const c of coinRows) drawCoin(c);

  /* traffic */
  for (const t of traffic) drawCar(t.x, t.y, t.w, t.h, t.color);

  /* player */
  if (state !== 'gameover') drawCar(player.x, player.y, CFG.carW, CFG.carH, '#00e5ff', true, player.tilt);

  /* particles */
  ctx.save();
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 8;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.restore();

  /* floating texts */
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 16px "Segoe UI", sans-serif';
  for (const t of texts) {
    ctx.globalAlpha = clamp(t.life, 0, 1);
    ctx.fillStyle = t.color;
    ctx.shadowColor = t.color;
    ctx.shadowBlur = 10;
    ctx.fillText(t.str, t.x, t.y);
  }
  ctx.restore();

  /* speed lines at high velocity */
  const intensity = clamp((speed - CFG.baseSpeed) / CFG.baseSpeed, 0, 1.6);
  if (state === 'playing' && intensity > 0.05) {
    ctx.save();
    ctx.globalAlpha = intensity * 0.4;
    ctx.strokeStyle = '#7df9ff';
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const x = rand(ROAD.left + 10, ROAD.right - 10);
      const y = rand(0, H);
      const len = 30 + intensity * 70;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x, y + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();
}

/* ---------------- Main loop ---------------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

el('menu-best').textContent = best;
requestAnimationFrame(loop);

})();
