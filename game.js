'use strict';
// 시합 화면: 큐 뒤에서 보는 눈높이 시점, 당겼다 놓는 샷, 번갈아 치기
{
const { P, simulate, aimFor, frameAt, newPose, cueStory } = Billiards;
const { opening, seat, advance, plan, ways, checkGame, record, tally, checkLog, LEVELS, KEEP, HINTS } = FourBall;
const $ = id => document.getElementById(id), DEG = 180 / Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, u) => a + (b - a) * u;
const later = (ms, fn) => setTimeout(() => open ? fn() : parked.push(fn), ms); // 연습 화면에 가 있는 동안은 멈춘다
let open = false, parked = [];

/* ---------- 상태 ---------- */
let G = null;            // 저장되는 것: cfg, balls, scores, turn, run, stat, over, hints, hint
let pending = null;      // 공이 구르는 동안: 이미 정해진 샷 결과 { G, r }
let phase = 'off';       // aim 겨누기 | think 컴퓨터 생각 | show 컴퓨터 겨눔 | strike 큐가 나감 | roll 공이 구름 | wait 결과 | over
let phi = 0, side = 0, up = 0, pull = 0, stance = 0.35, top = false;
let sim = null, t = 0, heard = 0, pose = newPose(), shots = [], anim = null;
const CUE = () => G.turn ? 3 : 0, isAI = () => G.cfg.foe !== 'two' && G.turn === 1;
const names = () => G.cfg.foe === 'two' ? ['흰 공', '노란 공'] : ['나', '컴퓨터'];
const needs3 = () => G.cfg.finish && G.scores[G.turn] >= G.cfg.target;
const save = () => { try { localStorage.setItem('fourball-game', JSON.stringify({ G: pending?.G ?? G, shots, sound })); } catch {} };

/* ---------- 소리 ---------- */
let audio = null, sound = true;
function wakeAudio() { if (!sound) return; try { audio ??= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { audio = null; } }
function knock(freq, len, gain, type = 'bandpass') {
  if (!audio || !sound || gain < .004) return;
  const n = Math.ceil(audio.sampleRate * len), buf = audio.createBuffer(1, n, audio.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-6 * i / n);
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), v = audio.createGain();
  s.buffer = buf; f.type = type; f.frequency.value = freq; f.Q.value = type === 'bandpass' ? 4 : 1; v.gain.value = Math.min(1, gain);
  s.connect(f).connect(v).connect(audio.destination); s.start();
}
const hear = e => e.type === 'ball' ? knock(2900, .045, e.hit * .5) : knock(260, .11, e.hit * .3, 'lowpass');

/* ---------- 카메라 ---------- */
const cv = $('view'), g = cv.getContext('2d');
let W = 0, H = 0, dpr = 1, F = 600, cam = null, basis = null;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const frameOf = c => { const f = unit(sub(c.at, c.eye)), r = unit(cross(f, [0, 0, 1])); return { eye: c.eye, f, r, u: cross(r, f), cx: c.cx, cy: c.cy }; };
const toCam = (p, b = basis) => { const d = sub(p, b.eye); return [dot(d, b.r), dot(d, b.u), dot(d, b.f)]; };
const flat = (q, b = basis) => [b.cx + F * q[0] / q[2], b.cy - F * q[1] / q[2]];
const pos = i => phase === 'roll' && sim ? seat(frameAt(sim, t), G.turn)[i] : G.balls[i];

function aimView() { // 내 공 뒤에서 엎드린 눈높이. stance가 클수록 일어선다
  const c = G.balls[CUE()], dx = Math.cos(phi), dy = Math.sin(phi), back = .8 + stance * .5, h = .3 + stance * 1.1, ahead = .6 - stance * .1;
  return { eye: [c[0] - dx * back, c[1] - dy * back, h], at: [c[0] + dx * ahead, c[1] + dy * ahead, .03], cx: W / 2, cy: H * .45 };
}
let facing = [1, 0]; // 당구대 전체를 볼 때 서 있는 쪽
const wide = () => W >= 1000 && H >= 600; // 큰 화면: 조절판을 키운다(index.html의 같은 조건과 맞춘다)
function tableView(tilt, controls) {
  const tall = H > W, l = tall || !controls ? 10 : wide() ? 190 : 128, r = tall || !controls ? 10 : wide() ? 130 : 104, a = 62, b = controls && tall ? 232 : 24;
  const c = [P.L / 2, P.W / 2, 0], e = .13, corners = [[-e, -e], [P.L + e, -e], [-e, P.W + e], [P.L + e, P.W + e]];
  let best;
  for (let D = 1.4; D < 14; D *= 1.03) {
    const cs = Math.cos(tilt) * D; best = { eye: [c[0] - facing[0] * cs, c[1] - facing[1] * cs, Math.sin(tilt) * D], at: c, cx: (l + W - r) / 2, cy: 0 };
    const q = corners.map(k => toCam([k[0], k[1], .045], frameOf(best)));
    if (q.some(v => v[2] < .1)) continue;
    const s = q.map(v => flat(v, best)), xs = s.map(v => Math.abs(v[0] - best.cx)), lo = Math.min(...s.map(v => v[1])), hi = Math.max(...s.map(v => v[1]));
    if (Math.max(...xs) <= (W - l - r) / 2 && hi - lo <= H - a - b) { best.cy = (a + H - b) / 2 - (lo + hi) / 2; break; }
  }
  return best;
}
function face() { // 화면 모양에 맞는 축에서, 지금 겨누는 쪽을 바라보게
  if (top && !facing[0] === !(H > W)) return; // 위에서 보는 동안은 당구대를 돌리지 않는다
  facing = H > W ? [Math.cos(phi) >= 0 ? 1 : -1, 0] : [0, Math.sin(phi) >= 0 ? 1 : -1];
}
const goal = () => phase === 'aim' || phase === 'strike' && !isAI() ? top ? tableView(1.5, true) : aimView() : tableView(.95, false);
function steer(dt, snap) { // 카메라를 목표로 부드럽게
  const to = goal(), k = snap || !cam ? 1 : 1 - Math.exp(-dt * (phase === 'aim' ? 9 : 3)); let rest = 0;
  if (!cam) cam = to;
  else {
    const m = (a, b) => { rest = Math.max(rest, Math.abs(b - a)); return mix(a, b, k); };
    cam = { eye: cam.eye.map((v, i) => m(v, to.eye[i])), at: cam.at.map((v, i) => m(v, to.at[i])), cx: mix(cam.cx, to.cx, k), cy: mix(cam.cy, to.cy, k) };
  }
  basis = frameOf(cam); return rest > .002;
}

/* ---------- 그리기 ---------- */
const NEAR = .06;
function poly(pts, fill) {
  const c = pts.map(p => toCam(p)), out = [];
  c.forEach((a, i) => { // 눈 뒤로 넘어간 부분은 잘라 낸다
    const b = c[(i + 1) % c.length];
    if (a[2] >= NEAR) out.push(a);
    if (a[2] >= NEAR !== b[2] >= NEAR) { const u = (NEAR - a[2]) / (b[2] - a[2]); out.push(a.map((v, j) => mix(v, b[j], u))); }
  });
  if (out.length < 3) return;
  g.beginPath(); out.forEach((q, i) => { const [x, y] = flat(q); i ? g.lineTo(x, y) : g.moveTo(x, y); });
  g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = fill; g.lineWidth = .7; g.stroke();
}
const NOSE = .037, TOP = .045, CW = .05, WW = .14;
const SIDES = [ // [바깥 방향 x, y], 안쪽 모서리의 두 끝
  [1, 0, [P.L, 0], [P.L, P.W]], [-1, 0, [0, P.W], [0, 0]], [0, 1, [P.L, P.W], [0, P.W]], [0, -1, [0, 0], [P.L, 0]],
];
function rail([nx, ny, a, b], near) {
  const mid = [P.L / 2, P.W / 2], out = (p, d, z) => [p[0] + Math.sign(p[0] - mid[0]) * d, p[1] + Math.sign(p[1] - mid[1]) * d, z];
  const inner = d => [a, b].map(p => out(p, d, 0));
  const strip = (d0, z0, d1, z1, color) => { const [p, q] = inner(d0), [r, s] = inner(d1); poly([[p[0], p[1], z0], [q[0], q[1], z0], [s[0], s[1], z1], [r[0], r[1], z1]], color); };
  if (!near) strip(0, 0, 0, NOSE, '#0a3a68');
  strip(0, NOSE, CW, TOP, nx ? '#125a9a' : '#0f5390'); strip(CW, TOP, WW, TOP, nx ? '#74402a' : '#693623');
  if (near) strip(WW, TOP, WW, -.16, '#43200f');
  const n = nx ? 4 : 8, d = (CW + WW) / 2;
  for (let i = 0; i <= n; i++) {
    const q = toCam([mix(a[0], b[0], i / n) + nx * d, mix(a[1], b[1], i / n) + ny * d, TOP]); if (q[2] < .12) continue;
    const [x, y] = flat(q); g.fillStyle = '#f0e4cc'; g.beginPath(); g.ellipse(x, y, Math.max(1, F * .008 / q[2]), Math.max(.8, F * .008 / q[2] * Math.max(.25, -basis.f[2])), 0, 0, 7); g.fill();
  }
}
const PAINT = [['#fffdf5', '#e9dfc8', '#9c8f73'], ['#ff7d6c', '#d92f28', '#7a100f'], ['#ff7d6c', '#d92f28', '#7a100f'], ['#ffe98f', '#f5c022', '#9a6a06']];
function ball(i) {
  const [x, y] = pos(i), q = toCam([x, y, P.R]); if (q[2] < .12) return;
  const [sx, sy] = flat(q), r = F * P.R / q[2], s = g.createRadialGradient(sx - r * .3, sy - r * .45, r * .05, sx, sy, r);
  s.addColorStop(0, PAINT[i][0]); s.addColorStop(.55, PAINT[i][1]); s.addColorStop(1, PAINT[i][2]);
  g.fillStyle = s; g.beginPath(); g.arc(sx, sy, r, 0, 7); g.fill();
  const eye = unit(sub(basis.eye, [x, y, P.R])), spots = seat(pose.b, G.turn)[i];
  g.fillStyle = i === 1 || i === 2 ? '#fff' : '#c22a24';
  for (const v of spots) for (const m of [1, -1]) {
    const f = dot(v, eye) * m; if (f < .12) continue;
    const [px, py] = flat(toCam([x + v[0] * m * P.R * .9, y + v[1] * m * P.R * .9, P.R + v[2] * m * P.R * .9]));
    g.globalAlpha = Math.min(1, f * 1.6); g.beginPath(); g.arc(px, py, r * .15 * (.5 + f / 2), 0, 7); g.fill();
  }
  g.globalAlpha = .8; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(sx - r * .32, sy - r * .5, r * .16, r * .1, -.5, 0, 7); g.fill(); g.globalAlpha = 1;
}
function shadow(i) {
  const [x, y] = pos(i), pts = []; for (let a = 0; a < 6.28; a += .39) pts.push([x + .008 + Math.cos(a) * P.R * 1.12, y - .006 + Math.sin(a) * P.R * 1.12, 0]);
  poly(pts, 'rgba(0,14,38,.36)');
}
function firstTouch() { // 겨냥선이 처음 닿는 곳(직선 기준)
  const me = CUE(), c = G.balls[me], dx = Math.cos(phi), dy = Math.sin(phi);
  let d = Math.min(dx > 0 ? (P.L - P.R - c[0]) / dx : dx < 0 ? (P.R - c[0]) / dx : 99, dy > 0 ? (P.W - P.R - c[1]) / dy : dy < 0 ? (P.R - c[1]) / dy : 99), hit = false;
  G.balls.forEach((b, i) => {
    if (i === me) return;
    const x = b[0] - c[0], y = b[1] - c[1], on = x * dx + y * dy, off = x * dy - y * dx, s = 4 * P.R * P.R - off * off;
    if (on > 0 && s > 0 && on - Math.sqrt(s) < d) { d = on - Math.sqrt(s); hit = true; }
  });
  return { at: [c[0] + dx * d, c[1] + dy * d], hit };
}
function guide() {
  const c = G.balls[CUE()], { at, hit } = firstTouch(), dx = Math.cos(phi), dy = Math.sin(phi);
  const a = toCam([c[0] + dx * P.R * 1.3, c[1] + dy * P.R * 1.3, P.R * .3]), b = toCam([at[0], at[1], P.R * .3]); if (a[2] < NEAR || b[2] < NEAR) return;
  g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 1.6; g.setLineDash([5, 6]); g.beginPath(); g.moveTo(...flat(a)); g.lineTo(...flat(b)); g.stroke(); g.setLineDash([]);
  if (hit) { const q = toCam([at[0], at[1], P.R]), [x, y] = flat(q); g.lineWidth = 1.8; g.strokeStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(x, y, F * P.R / q[2], 0, 7); g.stroke(); }
}
function hintPath() { // 힌트로 받은 길: 득점하는 순간까지 내 공이 지나갈 자리
  const { frames, until } = hintRoute(); let a = null;
  g.strokeStyle = '#ffe27a'; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath();
  for (const f of frames) {
    if (f.t > until) break;
    const b = toCam([f.b[0][0], f.b[0][1], .002]);
    if (a && (a[2] >= NEAR || b[2] >= NEAR)) { // 눈 뒤로 넘어가는 토막은 잘라 낸다
      const cut = (p, q) => p[2] >= NEAR ? p : p.map((v, i) => mix(v, q[i], (NEAR - p[2]) / (q[2] - p[2])));
      if (a[2] < NEAR || f === frames[1]) g.moveTo(...flat(cut(a, b))); g.lineTo(...flat(cut(b, a)));
    }
    a = b;
  }
  g.stroke();
}
function cue() {
  const c = G.balls[CUE()], dx = Math.cos(phi), dy = Math.sin(phi), E = .06, off = P.R * 1.25 + .012 + pull * .3;
  const at = d => toCam([c[0] + dy * side * P.R - dx * d * Math.cos(E), c[1] - dx * side * P.R - dy * d * Math.cos(E), P.R * (1 + up) + d * Math.sin(E)]);
  const seg = (d0, d1, w0, w1, color) => {
    let a = at(off + d0), b = at(off + d1); if (a[2] < NEAR) return;
    if (b[2] < NEAR) { const u = (NEAR - a[2]) / (b[2] - a[2]); b = a.map((v, i) => mix(v, b[i], u)); w1 = mix(w0, w1, u); }
    const [x0, y0] = flat(a), [x1, y1] = flat(b), l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l, ny = (x1 - x0) / l, r0 = F * w0 / a[2], r1 = F * w1 / b[2];
    const s = g.createLinearGradient(x0 - nx * r0, y0 - ny * r0, x0 + nx * r0, y0 + ny * r0); s.addColorStop(0, color[0]); s.addColorStop(1, color[1]);
    g.fillStyle = s; g.beginPath(); g.moveTo(x0 + nx * r0, y0 + ny * r0); g.lineTo(x1 + nx * r1, y1 + ny * r1); g.lineTo(x1 - nx * r1, y1 - ny * r1); g.lineTo(x0 - nx * r0, y0 - ny * r0); g.fill();
  };
  seg(0, .01, .0058, .006, ['#5fb4ee', '#1f6da8']); seg(.01, .032, .006, .0062, ['#fff', '#cfc6b4']); seg(.032, .72, .0062, .0105, ['#f3d5a2', '#b98a4e']); seg(.72, .74, .0105, .0106, ['#fff', '#c9b98f']); seg(.74, 1.4, .0106, .0145, ['#4a2215', '#160805']);
}
function paint() {
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1;
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#140705'); bg.addColorStop(.5, '#2b120b'); bg.addColorStop(1, '#1b0a06'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const mid = toCam([P.L / 2, P.W / 2, 0]); let cloth = '#1467b0';
  if (mid[2] > .3) { const [x, y] = flat(mid); cloth = g.createRadialGradient(x, y, 0, x, y, F * 1.7 / mid[2]); cloth.addColorStop(0, '#1c79c8'); cloth.addColorStop(1, '#0f5493'); }
  poly([[0, 0, 0], [P.L, 0, 0], [P.L, P.W, 0], [0, P.W, 0]], cloth);
  const near = s => dot([s[0], s[1], 0], sub(basis.eye, [s[2][0], s[2][1], 0])) > 0;
  SIDES.filter(s => !near(s)).forEach(s => rail(s, false));
  [0, 1, 2, 3].forEach(shadow);
  const aiming = phase === 'aim' || phase === 'show' || phase === 'strike';
  if (phase === 'aim' && G.hint) hintPath();
  if (phase === 'aim' && G.cfg.aid) guide();
  [0, 1, 2, 3].map(i => [i, toCam([...pos(i).slice(0, 2), P.R])[2]]).sort((a, b) => b[1] - a[1]).forEach(([i]) => ball(i));
  SIDES.filter(near).forEach(s => rail(s, true));
  if (aiming) cue();
}

/* ---------- 진행 ---------- */
let last = 0, running = false;
let fast = false; const FAST = 4; // 빨리 보기: 한 번 켜면 끌 때까지
function wake() { if (!running && open) { running = true; last = performance.now(); requestAnimationFrame(loop); } }
function loop(now) {
  if (!open || !G) { running = false; return; }
  const dt = clamp((now - last) / 1000, 0, .4), go = fast && phase !== 'aim' ? dt * FAST : dt; last = now;
  if (anim) { anim.t += go; const u = clamp(anim.t / anim.len, 0, 1); anim.step(u); if (u >= 1) { const f = anim.done; anim = null; f(); } }
  if (phase === 'roll') {
    t = Math.min(sim.duration, t + go);
    while (heard < sim.events.length && sim.events[heard].t <= t) hear(sim.events[heard++]);
    pose = pose.turn(sim, t);
    if (t >= sim.duration) settle();
  }
  if (phase === 'aim' && G.hint) hintPad();
  const moving = steer(dt); paint();
  if (moving || anim || phase === 'roll') requestAnimationFrame(loop); else running = false;
}
const animate = (len, step, done) => { anim = { t: 0, len, step, done }; wake(); };

function say(text, tone = '') { $('say').textContent = text; $('say').className = tone; $('say').hidden = !text; }
let acted = 0; // 방금 친 사람. 결과를 알리는 동안은 이 사람을 밝힌다
function hud() {
  const n = names(), aim = phase === 'aim', now = phase === 'wait' ? acted : G.turn;
  [0, 1].forEach(i => { const e = $('p' + i); e.classList.toggle('now', now === i && phase !== 'over'); e.children[1].textContent = n[i]; e.children[2].textContent = G.scores[i]; });
  $('gGoal').replaceChildren(`${G.cfg.target}점`, document.createElement('br'), G.cfg.finish ? '+3쿠션' : '내기');
  $('game').classList.toggle('busy', !aim); $('gReview').hidden = !shots.length || phase === 'roll' || phase === 'strike';
  $('game').classList.toggle('above', top); $('gTop').textContent = top ? '큐 뒤에서' : '위에서 보기'; $('gAgain').hidden = phase !== 'over';
  $('gFast').hidden = aim || phase === 'over' || phase === 'off'; $('gFast').setAttribute('aria-pressed', fast);
  hintPad(); tipPad(); pullPad();
}
function tipPad() {
  $('gTip').firstElementChild.innerHTML = `<circle r="50" fill="${G.turn ? '#f8c62a' : '#f6f0e1'}"/><path d="M-50 0H50M0-50V50" stroke="#6d5f45" stroke-opacity=".45"/><circle r="25" fill="none" stroke="#6d5f45" stroke-dasharray="3 3"/><circle cx="${side * 50}" cy="${-up * 50}" r="8" fill="#1467b0" stroke="#fff" stroke-width="2"/>`;
  const v = [up && `${up > 0 ? '위' : '아래'} ${Math.round(Math.abs(up) * 200)}`, side && `${side > 0 ? '오른쪽' : '왼쪽'} ${Math.round(Math.abs(side) * 200)}`].filter(Boolean).join(', ') || '한가운데';
  $('gTip').setAttribute('aria-valuetext', v); $('gTip').setAttribute('aria-valuenow', Math.round(up * 200));
}
const speedOf = p => .6 + 6.4 * Math.pow(p, 1.4), pullOf = v => Math.pow(Math.max(0, v - .6) / 6.4, 1 / 1.4);
function pullPad() {
  $('gStick').style.transform = `translateY(${pull * 62}%)`; $('gPower').style.height = pull * 100 + '%';
  $('gMark').hidden = phase !== 'aim' || !G.hint; if (G.hint) $('gMark').style.top = pullOf(G.hint.speed) * 100 + '%';
  $('gPull').classList.toggle('hit', onMark());
  const v = speedOf(pull); $('gPull').querySelector('small').innerHTML = onMark() ? '지금<br>놓으세요' : pull < .05 ? '당겼다<br>놓기' : `${v < 1.5 ? '살살' : v < 2.5 ? '약하게' : v < 4 ? '보통' : v < 5.6 ? '세게' : '아주 세게'}`;
  $('gPull').setAttribute('aria-valuenow', Math.round(pull * 100));
}

/* ---------- 시합 중 힌트 ---------- */
let finding = 0; // 길을 찾는 중인 차례(job). 0이면 찾고 있지 않다
let known = { hint: null }; // 힌트 샷을 굴려 본 결과. 그릴 때마다 다시 계산하지 않게
function hintRoute() {
  if (known.hint !== G.hint) {
    const r = simulate(seat(G.balls, G.turn), G.hint), at = i => cueStory(r.events).seq.find(s => s.ball === i)?.e.t ?? 0;
    known = { hint: G.hint, frames: r.frames, until: Math.max(at(1), at(2)) };
  }
  return known;
}
const onHint = () => !!G.hint && phi === G.hint.phi && side === G.hint.side && up === G.hint.up;
const onMark = () => phase === 'aim' && !!G.hint && Math.abs(pull - pullOf(G.hint.speed)) < .035; // 눈금에 거의 맞으면 맞은 것으로 본다
function hintPad() {
  const b = $('gHint'), n = G.hints[G.turn], busy = finding === job, on = onHint();
  b.textContent = busy ? '찾는 중' : on ? '힌트 보는 중' : G.hint ? '힌트로 겨누기' : n ? `힌트 ${n}번` : '힌트 끝';
  b.disabled = busy || on || !G.hint && !n; b.classList.toggle('on', on);
  b.setAttribute('aria-label', busy ? '득점하는 길을 찾는 중' : G.hint ? b.textContent : n ? `힌트 보기. ${n}번 남음` : '힌트를 모두 썼습니다');
}
const MATCHED = '겨냥과 당점을 맞췄습니다\n노란 눈금까지 당겼다 놓으세요';
let lifted = false; // 힌트 길을 다 보여 주려고 위에서 보기로 바꿔 둔 상태
function lift() { // 큐 뒤에서 길이 화면 밖으로 나가면 이번 샷만 위에서 보여 준다
  if (top) return;
  const v = aimView(), b = frameOf(v), { frames, until } = hintRoute();
  if (frames.every(f => { if (f.t > until) return true; const q = toCam([f.b[0][0], f.b[0][1], 0], b); if (q[2] < NEAR) return false; const [x, y] = flat(q, v); return x > 6 && x < W - 6 && y > 60 && y < H - 6; })) return;
  face(); top = lifted = true;
}
function takeHint() { ({ phi, side, up } = G.hint); pull = 0; lift(); hud(); wake(); }
$('gHint').onclick = () => {
  if (phase !== 'aim' || finding === job || charging) return;
  const me = job, tell = (text, ms) => { say(text); later(ms, () => me === job && phase === 'aim' && $('say').textContent === text && say('')); };
  if (G.hint) return takeHint();
  if (!G.hints[G.turn]) return;
  finding = me; say('득점하는 길을 찾고 있습니다'); hintPad();
  const it = ways(seat(G.balls, G.turn).map(b => [...b]), needs3()), step = () => {
    if (me !== job || phase !== 'aim') { if (finding === me) finding = 0; return; } // 기다리지 않고 쳤으면 횟수를 쓰지 않는다
    const stop = performance.now() + 24; let r;
    do r = it.next(); while (!r.done && performance.now() < stop);
    if (!r.done) return later(0, step);
    finding = 0; const w = r.value[0];
    if (!w) { hintPad(); return tell('득점하는 길을 못 찾았습니다\n힌트 횟수는 줄지 않았습니다', 3500); }
    G.hints[G.turn]--; G.hint = { phi: w.phi, speed: w.speed, side: w.side, up: w.up };
    if (charging || pull > 0) hud(); else takeHint(); // 당기는 중이면 손을 떼게 하지 않는다
    save(); tell(MATCHED, 4500);
  };
  later(40, step);
};

function newGame(cfg) {
  G = { cfg, balls: opening(0), scores: [0, 0], turn: 0, run: 0, stat: [{ inn: 0, best: 0, pts: 0 }, { inn: 0, best: 0, pts: 0 }], over: false, hints: [HINTS, HINTS], hint: null };
  shots = []; pose = newPose(); idle = pose.b; cam = null; begin(true); size();
}
const FIRST = '빨간 공 두 개를 모두 맞히면 1점!\n공을 눌러 겨누고, 큐를 당겼다 놓으세요';
const taught = () => { try { return !!localStorage.getItem('fourball-game-hint'); } catch { return true; } };
let job = 0; // 새 시합을 시작하면 지난 시합의 예약된 일을 버린다
function begin(fresh) { // 한 차례의 시작
  const me = ++job; anim = null; sim = pending = null; pull = side = up = 0; phase = isAI() ? 'think' : 'aim';
  const b = seat(G.balls, G.turn), d = i => Math.hypot(b[i][0] - b[0][0], b[i][1] - b[0][1]);
  const aimAt = fresh ? 1 : d(1) < d(2) ? 1 : 2; if (lifted) top = lifted = false;
  phi = aimFor(b[0], b[aimAt], 0); if (G.hint) ({ phi, side, up } = G.hint); face(); if (G.hint) lift(); hud(); save(); wake(); // 새로고침해도 받은 힌트는 남는다
  const who = names()[G.turn], mine = G.cfg.foe !== 'two';
  if (G.hint) { say(MATCHED); later(4500, () => me === job && phase === 'aim' && say('')); return; }
  if (!isAI() && !taught()) return say(FIRST); // 첫 샷을 칠 때까지
  if (!isAI()) { say(needs3() ? '3쿠션으로 마무리하세요' : G.run ? '한 번 더 치세요' : mine ? '내 차례입니다' : `${who} 차례입니다`); later(1800, () => me === job && phase === 'aim' && say('')); return; }
  say(needs3() ? '컴퓨터가 3쿠션 마무리를 노립니다' : '컴퓨터가 겨누고 있습니다');
  const from = performance.now(), it = plan(b, G.cfg.foe, needs3());
  const think = () => {
    if (me !== job) return;
    const stop = performance.now() + 12; let r;
    do r = it.next(); while (!r.done && performance.now() < stop);
    if (!r.done) return later(0, think);
    later(Math.max(0, (fast ? 300 : 900) - (performance.now() - from)), () => me === job && show(r.value));
  };
  later(60, think);
}
function show(shot) { // 컴퓨터가 겨누고 당겼다 친다
  phase = 'show'; say(''); const from = phi, turn = Math.atan2(Math.sin(shot.phi - from), Math.cos(shot.phi - from)), power = clamp(pullOf(shot.speed), .1, 1);
  side = shot.side; up = shot.up;
  animate(.8, u => { phi = from + turn * (u * u * (3 - 2 * u)); }, () => animate(.7, u => { pull = power * Math.sin(Math.min(1, u * 1.25) * Math.PI / 2); }, () => shoot(shot)));
}
function shoot(shot) {
  const from = pull, start = seat(G.balls, G.turn); phase = 'strike'; say(''); hud(); face();
  if (!isAI()) try { localStorage.setItem('fourball-game-hint', '1'); } catch {}
  sim = simulate(start, shot); pending = advance(G, sim);
  const { phi, speed, side, up } = shot; shots = [...shots, { balls: start.map(b => [...b]), phi, speed, side, up, who: G.turn, kind: pending.r.kind, need3: needs3() }].slice(-KEEP);
  save(); // 결과부터 저장한다. 새로고침으로 무를 수 없게
  if (pending.r.win) keepLog(record(pending.G, Date.now()));
  animate(.09, u => { pull = from * (1 - u) - .02 * u; }, () => {
    knock(1500, .03, .15 + shot.speed * .06); navigator.vibrate?.(10);
    t = 0; heard = 0;
    pose = newPose(); pose.b = seat(idle, G.turn); // 지난 샷이 끝난 자세에서 이어서 구른다
    phase = 'roll'; pull = 0; hud(); wake();
  });
}
let idle = newPose().b; // 멈춰 있을 때의 공 자세(시합 순서)
function settle() {
  const me = job, who = names()[G.turn], { r } = pending;
  acted = G.turn; idle = seat(pose.b, G.turn); G = pending.G; pending = null; phase = r.win ? 'over' : 'wait';
  const mine = who === '나', by = mine ? '' : who + ' ', sub = mine ? '' : particle(who) + ' ';
  const text = {
    score: `${by}득점!${G.run > 1 ? ` ${G.run}점 연속` : ''}`, air: `${sub}아무 공도 맞히지 못했습니다`,
    miss: mine || G.cfg.foe === 'two' ? `${sub}빨간 공을 하나만 맞혔습니다\n두 개를 모두 맞혀야 1점입니다` : `${sub}빨간 공을 하나만 맞혔습니다`,
    foul: `${by}파울! ${who === '컴퓨터' ? '내' : '상대'} 공을 맞혀 1점을 잃었습니다`,
    short: `${sub}쿠션을 ${r.cushions}번만 맞혔습니다\n마무리는 3쿠션이어야 합니다`, win: `${particle(who)} 이겼습니다`,
  }[r.kind];
  say(text, r.kind === 'foul' ? 'bad' : r.kind === 'score' || r.win ? 'good' : '');
  pose = newPose(); pose.b = seat(idle, G.turn); sim = null; hud(); save();
  if (r.win) later(1300, () => me === job && finish());
  else later((r.kind === 'score' ? 1100 : 1700) / (fast ? 2 : 1), () => me === job && begin());
}
const particle = w => w === '나' ? '내가' : w + ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '이' : '가');
function finish() { // 이긴 사람의 차례에서 멈춰 있다
  if ($('overSheet').open) return;
  const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text }), row = (n, i) => { const tr = el('tr', ''); tr.append(el('th', n), el('td', G.scores[i] + '점'), el('td', G.stat[i].inn + '번'), el('td', G.stat[i].best + '점')); return tr; };
  $('overT').textContent = `${particle(names()[G.turn])} 이겼습니다`; $('overStat').replaceChildren(...names().map(row));
  const mine = G.cfg.foe !== 'two' && tally([record(G, 0)]); $('overLog').hidden = !mine;
  if (mine) $('overLog').lastElementChild.textContent = `이번 득점률 ${mine.rate}%, 지금까지 ${tally(readLog()).rate}%`;
  $('overSheet').showModal();
}

/* ---------- 내 기록: 컴퓨터와 끝까지 친 시합 ---------- */
let log = []; // 저장이 막힌 브라우저에서는 이 화면을 여는 동안만 남는다
function readLog() { try { const s = localStorage.getItem('fourball-log'); if (s) log = checkLog(JSON.parse(s)); } catch {} return log; }
function keepLog(r) { if (!r) return; log = checkLog([...readLog(), r]); try { localStorage.setItem('fourball-log', JSON.stringify(log)); } catch {} }
function showLog() {
  const el = (tag, ...kids) => { const e = document.createElement(tag); e.append(...kids); return e; }, all = readLog(), s = tally(all), year = new Date().getFullYear();
  $('logNone').hidden = !!s.games; $('logBody').hidden = !s.games;
  $('logRate').textContent = s.rate + '%'; $('logBest').textContent = s.best + '점'; $('logWins').textContent = `${s.wins}/${s.games}`;
  $('logShots').textContent = `${s.shots}번 쳐서 ${s.hits}번 득점했습니다.`;
  $('logRows').replaceChildren(...all.map(r => {
    const d = new Date(r.at), day = `${d.getFullYear() === year ? '' : d.getFullYear() + '년 '}${d.getMonth() + 1}월 ${d.getDate()}일`;
    return el('tr', el('th', `${r.won ? '이김' : '짐'} ${r.scores.join(' : ')}`, el('small', `${LEVELS[r.foe].name}, ${day}`)), el('td', tally([r]).rate + '%'), el('td', r.best + '점'));
  }).reverse());
  $('logSheet').showModal(); $('logSheet').scrollTop = 0;
}
$('gLog').onclick = $('overLog').onclick = showLog;

/* ---------- 조작 ---------- */
function hold(el, { down, move, up: end }) {
  el.addEventListener('pointerdown', e => {
    if (e.button || !e.isPrimary || phase !== 'aim') return;
    e.preventDefault(); wakeAudio(); el.setPointerCapture(e.pointerId); const c = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false }; down?.(e, c);
    const mv = q => { if (q.pointerId !== e.pointerId || phase !== 'aim') return; if (!c.moved && Math.hypot(q.clientX - c.x0, q.clientY - c.y0) < 5) return; c.moved = true; move(q, q.clientX - c.x, q.clientY - c.y, c); c.x = q.clientX; c.y = q.clientY; wake(); };
    const done = q => { if (q.pointerId !== e.pointerId) return; for (const [n, f] of [['pointermove', mv], ['pointerup', done], ['pointercancel', done]]) el.removeEventListener(n, f); if (phase === 'aim') end?.(q, c, q.type === 'pointercancel'); wake(); };
    for (const [n, f] of [['pointermove', mv], ['pointerup', done], ['pointercancel', done]]) el.addEventListener(n, f);
  });
}
const pullRange = (e, len) => Math.min(len, Math.max(40, innerHeight - 4 - e.clientY)); // 아래쪽을 잡아 당길 자리가 모자라면 그만큼 짧게 당겨도 끝까지 간다
function onCue(e) { // 마우스로는 화면 가운데의 큐를 직접 당길 수 있다. 손가락은 눈높이 조절과 헷갈려서 뺀다
  if (e.pointerType !== 'mouse' || top || phase !== 'aim' || !basis) return false;
  const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, c = G.balls[CUE()];
  for (let d = .06; d < 1.4; d += .02) {
    const q = toCam([c[0] - Math.cos(phi) * d, c[1] - Math.sin(phi) * d, P.R + d * .06]); if (q[2] < NEAR) break;
    const s = flat(q); if (Math.hypot(s[0] - x, s[1] - y) < 12 + F * .012 / q[2]) return true;
  }
  return false;
}
cv.addEventListener('pointermove', e => { if (!e.buttons) cv.style.cursor = onCue(e) ? 'ns-resize' : ''; });
cv.addEventListener('wheel', e => { if (phase !== 'aim' || !e.deltaY) return; e.preventDefault(); phi -= clamp(e.deltaY, -100, 100) / 100 * .25 / DEG; wake(); }, { passive: false });
hold(cv, {
  down(e, c) { c.axis = null; if (c.cue = onCue(e)) c.range = pullRange(e, cv.clientHeight * .3); },
  move(e, dx, dy, c) {
    if (c.cue) { pull = clamp((e.clientY - c.y0) / c.range, 0, 1); pullPad(); return; }
    if (top) { // 어디를 끌든 겨냥선의 끝이 손가락을 따라간다
      const b = G.balls[CUE()], p = flat(toCam([...b, P.R])), q = flat(toCam([b[0] + Math.cos(phi) * .2, b[1] + Math.sin(phi) * .2, P.R])), ux = q[0] - p[0], uy = q[1] - p[1];
      phi -= (ux * dy - uy * dx) / (Math.hypot(ux, uy) || 1) / 170; return;
    }
    c.axis ??= Math.abs(e.clientX - c.x0) >= Math.abs(e.clientY - c.y0) ? 'turn' : 'stand'; // 한 번에 한 가지만
    if (c.axis === 'turn') phi -= dx * Math.min(.45, .07 + Math.abs(dx) * .015) / DEG; /* 천천히 끌면 세밀하게 */ else stance = clamp(stance + dy / 260, 0, 1);
  },
  up(e, c, cancel) { // 콕 누르면 그 공이나 그 자리를 겨눈다
    if (c.cue) { if (cancel) pull = 0; return fire(); }
    if (c.moved || cancel) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, me = CUE(), from = G.balls[me];
    const near = G.balls.map((b, i) => { const q = toCam([b[0], b[1], P.R]); if (i === me || q[2] < .1) return [99, b]; const s = flat(q); return [Math.hypot(s[0] - x, s[1] - y) - F * P.R / q[2], b]; }).sort((a, b) => a[0] - b[0])[0];
    let to = near[0] < 16 ? near[1] : null;
    if (!to) { const d = basis.f.map((v, i) => v * F + basis.r[i] * (x - basis.cx) - basis.u[i] * (y - basis.cy)); if (d[2] < 0) { const k = -basis.eye[2] / d[2]; to = [basis.eye[0] + d[0] * k, basis.eye[1] + d[1] * k]; } }
    if (to && Math.hypot(to[0] - from[0], to[1] - from[1]) > P.R * 1.5) phi = Math.atan2(to[1] - from[1], to[0] - from[0]);
  },
});
const setTip = (a, b) => { const l = Math.hypot(a, b), f = l > .5 ? .5 / l : 1, z = v => Math.abs(v) < .035 ? 0 : v; side = z(a * f); up = z(b * f); tipPad(); tellTip(); wake(); };
let told = '', hush = 0; // 당점을 옮기면 무엇이 달라지는지 한 줄로 알려 준다
function tellTip() {
  const s = Tips.tipLine(side, up); if (finding === job || told === s && $('say').textContent === s && !$('say').hidden) return;
  const me = job; told = s; say(s); clearTimeout(hush); hush = setTimeout(() => me === job && phase === 'aim' && $('say').textContent === told && say(taught() ? '' : FIRST), 2500);
}
hold($('gTip'), {
  down(e, c) { c.a = side; c.b = up; },
  move(e, dx, dy, c) { const u = $('gTip').clientWidth / 2.3; c.a = clamp(c.a + dx * .6 / u, -.5, .5); c.b = clamp(c.b - dy * .6 / u, -.5, .5); setTip(c.a, c.b); },
  up(e, c, cancel) { if (c.moved || cancel) return; const r = $('gTip').getBoundingClientRect(), u = r.width / 2.3; setTip((e.clientX - r.left - r.width / 2) / u, -(e.clientY - r.top - r.height / 2) / u); },
});
const fire = () => { if (pull < .06) { pull = 0; pullPad(); return; } shoot({ phi, speed: onMark() ? G.hint.speed : speedOf(pull), side, up }); };
hold($('gPull'), {
  down(e, c) { c.range = pullRange(e, $('gPull').clientHeight * .72); },
  move(e, dx, dy, c) { pull = clamp((e.clientY - c.y0) / c.range, 0, 1); pullPad(); },
  up(e, c, cancel) { if (cancel) pull = 0; fire(); },
});
$('gPull').onkeydown = e => { if (phase !== 'aim') return; const d = { ArrowDown: .05, ArrowUp: -.05 }[e.key]; if (d) { e.preventDefault(); pull = clamp(pull + d, 0, 1); pullPad(); wake(); } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); wakeAudio(); fire(); } };
$('gTip').onkeydown = e => { const d = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, .05], ArrowDown: [0, -.05] }[e.key]; if (d && phase === 'aim') { e.preventDefault(); setTip(side + d[0], up + d[1]); } };
for (const [id, d] of [['gL', 1], ['gR', -1]]) { // 누르고 있으면 계속 돈다
  let timer; const step = () => { if (phase === 'aim') { phi += d * .08 / DEG; wake(); } }, stop = () => clearTimeout(timer), again = () => { step(); timer = setTimeout(again, 50); };
  $(id).onpointerdown = e => { if (!e.button) { step(); timer = setTimeout(again, 350); } };
  $(id).onpointerup = $(id).onpointercancel = $(id).onpointerleave = stop; $(id).onclick = e => { if (!e.detail) step(); }; $(id).oncontextmenu = e => e.preventDefault();
}
const hurry = () => { fast = !fast; hud(); wake(); };
$('gFast').onclick = hurry; cv.addEventListener('click', () => { if (phase === 'roll') hurry(); });
$('gTop').onclick = () => { if (!top) face(); top = !top; lifted = false; hud(); wake(); };

/* PC 자판: 스페이스를 누르고 있으면 큐가 당겨지고, 떼면 친다 */
let charging = false; const uncharge = () => { if (!charging) return; charging = false; anim = null; pull = 0; pullPad(); wake(); };
document.addEventListener('keydown', e => {
  if ($('game').hidden || e.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (e.code === 'Space' && !Practice.buttonHas(e)) {
    e.preventDefault(); if (e.target.matches?.('button')) e.target.blur(); if (e.repeat || charging || phase !== 'aim') return;
    charging = true; wakeAudio(); animate(1.6, u => { pull = u; pullPad(); }, () => {});
  } else if (e.key === 'Escape') uncharge();
  else if (phase === 'aim' && !e.target.closest?.('[role=slider]:not(canvas)')) {
    const x = { ArrowLeft: 1, ArrowRight: -1 }[e.key], y = { ArrowUp: .05, ArrowDown: -.05 }[e.key];
    if (x) phi += x * .15 / DEG; else if (y && !top) stance = clamp(stance + y, 0, 1); else return;
    e.preventDefault(); wake();
  }
});
document.addEventListener('keyup', e => { if (e.code !== 'Space' || !charging) return; if ($('game').hidden || document.querySelector('dialog[open]') || phase !== 'aim') return uncharge(); charging = false; anim = null; fire(); });
addEventListener('blur', uncharge);
const soundLabel = () => { $('gSound').setAttribute('aria-pressed', sound); $('gSound').textContent = sound ? '소리 켜짐' : '소리 꺼짐'; };
$('gSound').onclick = () => { sound = !sound; if (sound) wakeAudio(); soundLabel(); if (G) save(); };
$('gMenu').onclick = () => setup();
$('gBack').onclick = () => mode(false);
const RESULT = { score: '득점', win: '마지막 득점', miss: '빨간 공 하나만 맞힘', air: '아무 공도 못 맞힘', foul: '파울', short: '3쿠션 마무리 실패' };
$('gReview').onclick = () => { // 최근 샷부터 늘어놓고, 고르면 연습 화면에서 길을 연다
  $('shotList').replaceChildren(...shots.map((s, i) => {
    const b = document.createElement('button'), ago = document.createElement('small'), n = shots.length - 1 - i;
    ago.textContent = n ? `${n + 1}번째 전 샷` : '방금 친 샷'; b.append(`${names()[s.who]}: ${RESULT[s.kind]}`, ago);
    b.onclick = () => { $('shotSheet').close(); mode(false); Practice.load(s); }; return b;
  }).reverse());
  open = false; $('shotSheet').showModal(); // 고르는 동안 시합은 멈춘다
};
$('shotSheet').addEventListener('close', () => { if (!$('game').hidden && !open) { open = true; resume(); } });

/* ---------- 시합 고르기 ---------- */
const pick = { foe: 'easy', target: 3, finish: false, aid: true };
const OPT = {
  foe: [['easy', '초보'], ['normal', '중수'], ['hard', '고수'], ['two', '둘이서']],
  target: [[3, '3점'], [5, '5점'], [10, '10점'], [15, '15점']], finish: [[false, '점수만 채우기'], [true, '3쿠션으로 끝내기']], aid: [[true, '켜기'], [false, '끄기']],
};
function drawOpt() {
  for (const k in OPT) $('o-' + k).replaceChildren(...OPT[k].map(([v, label]) => { const b = document.createElement('button'); b.textContent = label; b.setAttribute('aria-pressed', pick[k] === v); b.onclick = () => { pick[k] = v; drawOpt(); if (k === 'aid' && G) { G.cfg.aid = v; if (pending) pending.G.cfg.aid = v; save(); wake(); } }; return b; }));
}
let sure = false; // 하던 시합이 있으면 한 번 더 눌러야 새로 시작한다
function startLabel() { $('gStart').textContent = sure ? '하던 시합을 지우고 시작' : '새 시합 시작'; $('gStart').classList.toggle('warn', sure); }
function setup() { if (G) Object.assign(pick, G.cfg); sure = false; startLabel(); soundLabel(); drawOpt(); $('gResume').hidden = !G || phase === 'over'; $('newSheet').showModal(); }
$('gStart').onclick = () => {
  if (G && phase !== 'over' && !sure) { sure = true; return startLabel(); }
  $('newSheet').close(); wakeAudio(); newGame({ ...pick });
};
$('gResume').onclick = () => $('newSheet').close();
$('again').onclick = $('gAgain').onclick = () => { $('overSheet').close(); newGame({ ...G.cfg }); };
$('change').onclick = () => { $('overSheet').close(); setup(); };
// 시합 없이 창을 닫으면 연습으로 돌아간다
$('newSheet').addEventListener('close', () => { if (!G) mode(false); });

/* ---------- 화면 전환 ---------- */
function size() {
  W = cv.clientWidth; H = cv.clientHeight; if (!W || !G) return;
  dpr = Math.min(2.5, devicePixelRatio || 1); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); F = .78 * Math.max(H, W * .62); face(); cam = null; steer(0, true); paint();
}
function mode(game) {
  open = game; $('game').hidden = !game; $('app').hidden = game; try { localStorage.setItem('fourball-mode', game ? 'game' : 'practice'); } catch {}
  if (!game) return Practice.show();
  Practice.pause(); size();
  if (!G) return setup();
  hud(); resume(); if (phase === 'over') finish();
}
function resume() { const q = parked; parked = []; q.forEach(f => f()); wake(); }
$('toGame').onclick = () => mode(true);
const ro = new ResizeObserver(size); ro.observe(cv);
try { // 이상한 기록은 checkGame이 걸러 내고, 그러면 새 시합부터 시작한다
  const s = checkGame(JSON.parse(localStorage.getItem('fourball-game')));
  if (s) ({ G, shots, sound } = s);
} catch {}
W = H = 1; if (G) parked.push(() => { if (!G.over) return begin(); phase = 'over'; hud(); say(`${particle(names()[G.turn])} 이겼습니다`, 'good'); });
if (G && localStorage.getItem('fourball-mode') === 'game') mode(true);
}
