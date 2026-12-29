'use strict';
// 당점 알아보기: 내 공의 다섯 자리를 골라, 거기를 치면 공이 어떻게 가는지 실제 계산으로 보여 준다
{
const { P, simulate, frameAt, newPose } = Billiards;
const SPOTS = [
  { name: '가운데', side: 0, up: 0, head: '조금만 따라갑니다',
    text: '처음에는 미끄러지다가 천에 쓸려 조금씩 앞으로 구릅니다. 그래서 빨간 공을 맞힌 뒤에도 앞으로 조금 나갑니다. 그 자리에 세우고 싶으면 가운데보다 살짝 아래를 치세요.', use: '처음 연습할 때, 두께만 신경 쓰고 싶을 때', preset: 5 },
  { name: '위', side: 0, up: .4, head: '맞힌 뒤에도 앞으로 갑니다',
    text: '공이 앞으로 구르는 힘을 많이 받습니다. 빨간 공을 맞힌 뒤에도 그 힘이 남아 뒤따라 굴러갑니다. 이렇게 치는 것을 밀어치기라고 합니다.', use: '두 번째 공이 첫 번째 공 너머에 있을 때', preset: 3 },
  { name: '아래', side: 0, up: -.4, head: '맞힌 뒤 뒤로 돌아옵니다',
    text: '공이 뒤로 돌면서 나아갑니다. 빨간 공을 맞혀 속도를 넘겨주고 나면 뒤로 도는 회전만 남아 되돌아옵니다. 이렇게 치는 것을 끌어치기라고 합니다.', use: '두 번째 공이 내 공 쪽에 있을 때', preset: 4 },
  { name: '왼쪽', side: -.4, up: 0, head: '쿠션을 맞고 왼쪽으로 꺾입니다',
    text: '공이 팽이처럼 옆으로 돕니다. 쿠션에 닿기 전까지는 거의 똑바로 가고, 쿠션을 맞는 순간 회전이 걸려 왼쪽으로 튑니다.', use: '쿠션을 맞은 뒤 나가는 각도를 바꾸고 싶을 때', preset: 6 },
  { name: '오른쪽', side: .4, up: 0, head: '쿠션을 맞고 오른쪽으로 꺾입니다',
    text: '공이 팽이처럼 옆으로 돕니다. 쿠션에 닿기 전까지는 거의 똑바로 가고, 쿠션을 맞는 순간 회전이 걸려 오른쪽으로 튑니다.', use: '쿠션을 맞은 뒤 나가는 각도를 바꾸고 싶을 때', preset: 6 },
];
// 그림에 쓰는 샷. 위아래는 빨간 공을 정면으로, 좌우는 쿠션으로 똑바로 친다. 당구대 긴 쪽(+x)이 그림의 위쪽
const FAR = [[.06, .06], [.06, 1.2]], SPAN = 1.16;
function demo({ side, up }, rail = side !== 0) {
  const y = P.W / 2, x = rail ? P.L - P.R - .8 : .7;
  const sim = simulate([[x, y], rail ? [.5, .06] : [x + .4, y], ...FAR], { phi: 0, speed: rail ? 2.1 : 2.3, side, up }, { maxT: 1.3 });
  return { sim, rail, x, y, end: rail ? 1.2 : 1.25, from: rail ? P.L + .07 - SPAN : x - .16 };
}
// 시합에서 당점을 옮길 때 보여 줄 한 줄
function tipLine(side, up) {
  const a = up > .06 ? '맞힌 뒤에도 앞으로 갑니다' : up < -.2 ? '맞힌 뒤 뒤로 돌아옵니다' : up < -.06 ? '맞힌 뒤 거의 멈춥니다' : '';
  const b = Math.abs(side) > .06 ? `쿠션을 맞고 ${side > 0 ? '오른쪽' : '왼쪽'}으로 꺾입니다` : '';
  return [a, b].filter(Boolean).join('\n') || '맞힌 뒤 조금만 따라갑니다';
}
globalThis.Tips = { SPOTS, demo, tipLine };

if (globalThis.document) {
  const $ = id => document.getElementById(id), cv = $('tipDemo'), g = cv.getContext('2d'), sheet = $('tipSheet');
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  let at = 0, now = null, ghost = null, pose = null, t = 0, last = 0;
  $('tipPick').replaceChildren(...SPOTS.map((s, i) => { const b = document.createElement('button'); b.textContent = s.name; b.onclick = () => choose(i); return b; }));
  function choose(i) {
    const s = SPOTS[i]; at = i; now = demo(s); t = still.matches ? now.end : -.5; pose = newPose();
    const mid = demo(SPOTS[0], now.rail); ghost = i ? frameAt(mid.sim, mid.end)[0] : null;
    [...$('tipPick').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    $('tipBall').innerHTML = `<circle r="50" fill="#f6f0e1"/><path d="M-50 0H50M0-50V50" stroke="#a7977a" stroke-opacity=".5"/><circle r="25" fill="none" stroke="#8f7f62" stroke-dasharray="3 3"/>` +
      SPOTS.map((q, j) => `<circle cx="${q.side * 50}" cy="${-q.up * 50}" r="${j === i ? 8 : 4}" fill="${j === i ? '#1467b0' : '#b9a98a'}" ${j === i ? 'stroke="#fff" stroke-width="2"' : ''}/>`).join('');
    $('tipHead').textContent = s.head; $('tipText').textContent = s.text; $('tipUse').textContent = s.use;
    $('tipGhost').hidden = !i; $('tipTry').lastElementChild.textContent = Practice.preset(s.preset); paint();
  }
  $('tipBall').onclick = e => { // 그림의 공을 눌러도 가장 가까운 자리가 골라진다
    const r = $('tipBall').getBoundingClientRect(), u = Math.min(r.width, r.height) / 2.2, x = (e.clientX - r.left - r.width / 2) / u, y = -(e.clientY - r.top - r.height / 2) / u;
    choose(SPOTS.map((s, i) => [Math.hypot(s.side - x, s.up - y), i]).sort((a, b) => a[0] - b[0])[0][1]);
  };
  function paint() {
    const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2.5, devicePixelRatio || 1); if (!W) return;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const k = H / SPAN, T = Math.max(0, t), xy = b => [W / 2 - (b[1] - now.y) * k, H - (b[0] - now.from) * k], R = P.R * k;
    g.fillStyle = '#1467b0'; g.fillRect(0, 0, W, H);
    if (now.rail) { const y = xy([P.L, 0])[1]; g.fillStyle = '#74402a'; g.fillRect(0, 0, W, y); g.fillStyle = '#0a3a68'; g.fillRect(0, y - 5, W, 5); }
    // 지나온 길: 맞기 전은 흰색, 맞은 뒤는 노란색
    const hit = now.sim.events[0].t, line = (a, b, color) => {
      g.beginPath(); for (const f of now.sim.frames) if (f.t >= a - .008 && f.t <= b) g.lineTo(...xy(f.b[0]));
      g.strokeStyle = color; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.stroke();
    };
    line(0, Math.min(T, hit), 'rgba(255,255,255,.75)'); if (T > hit) line(hit, T, '#ffe27a');
    if (!now.rail && T > hit) { g.globalAlpha = .35; g.fillStyle = '#d92f28'; g.beginPath(); g.arc(...xy([now.x + .4, now.y]), R, 0, 7); g.fill(); g.globalAlpha = 1; } // 빨간 공이 있던 자리
    if (ghost) { g.setLineDash([3, 3]); g.lineWidth = 1.5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(...xy(ghost), R, 0, 7); g.stroke(); g.setLineDash([]); }
    const f = frameAt(now.sim, T); pose = pose.turn(now.sim, T);
    [[1, '#d92f28', '#fff'], [0, '#f6f0e1', '#c22a24']].forEach(([i, color, dot]) => {
      const [x, y] = xy(f[i]); if (i && now.rail) return;
      g.fillStyle = 'rgba(0,14,38,.35)'; g.beginPath(); g.arc(x + 1.5, y + 2, R, 0, 7); g.fill();
      g.fillStyle = color; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.fillStyle = dot;
      for (const v of pose.b[i]) for (const m of [1, -1]) if (v[2] * m > .1) { g.beginPath(); g.arc(x - v[1] * m * R * .85, y - v[0] * m * R * .85, R * .2 * (.5 + v[2] * m / 2), 0, 7); g.fill(); }
    });
  }
  function loop(time) {
    if (!sheet.open) return;
    if (!still.matches) { t += Math.min(.1, (time - last) / 1000) * .6; last = time; if (t > now.end + .9) t = -.3; const real = t; t = Math.min(t, now.end); paint(); t = real; }
    requestAnimationFrame(loop);
  }
  function open() {
    $('tipTry').hidden = !$('game').hidden; // 시합 중에는 연습 화면으로 보내지 않는다
    sheet.showModal(); sheet.scrollTop = 0; choose(at); last = performance.now(); requestAnimationFrame(loop);
  }
  for (const b of document.querySelectorAll('[data-tips]')) b.onclick = open;
  $('tipTry').onclick = () => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); Practice.preset(SPOTS[at].preset, true); };
}
}
