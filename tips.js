'use strict';
// 당점·두께 알아보기: 다섯 가지 중 하나를 고르면 공이 어떻게 가는지 실제 계산으로 보여 준다
{
const { P, simulate, aimFor, frameAt, newPose } = Billiards;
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
// 두께. k는 두 공의 중심이 어긋난 정도(공 지름 단위, + = 빨간 공의 오른쪽을 맞힘)이고 겹치는 두께는 1 - k
const CUTS = [
  { name: '정면', k: 0, head: '빨간 공이 곧장 나갑니다',
    text: '두 공이 완전히 겹치게 맞힙니다. 힘이 거의 다 넘어가서 빨간 공은 똑바로 빠르게 나가고, 내 공은 조금만 따라갑니다.', use: '빨간 공을 똑바로 보내고 싶을 때' },
  { name: '3/4', k: .25, head: '빨간 공은 빠르게, 내 공은 느리게',
    text: '두껍게 맞히는 것입니다. 빨간 공은 앞쪽으로 빠르게 나가고, 힘을 많이 넘겨준 내 공은 오른쪽으로 천천히 빠집니다.', use: '내 공을 멀리 보내지 않고 가까이 두고 싶을 때' },
  { name: '1/2', k: .5, head: '내 공이 가장 많이 꺾입니다',
    text: '절반만 겹치게 맞힙니다. 두 공이 양쪽으로 넓게 갈라지고, 다섯 가지 가운데 내 공이 가장 크게 꺾입니다.', use: '내 공의 방향을 크게 바꾸고 싶을 때, 처음 겨냥을 익힐 때' },
  { name: '1/4', k: .75, head: '내 공은 빠르게, 빨간 공은 옆으로',
    text: '얇게 맞히는 것입니다. 힘을 조금만 넘겨줘서 내 공은 빠르게 계속 나아가고, 빨간 공은 왼쪽으로 많이 비껴 나갑니다.', use: '내 공을 멀리 보내 쿠션까지 쓰고 싶을 때' },
  { name: '얇게', k: .9, head: '스치듯 지나갑니다',
    text: '가장자리만 살짝 맞힙니다. 내 공은 조금만 꺾이고 힘도 거의 그대로 남습니다. 빨간 공은 옆으로 느리게 움직입니다. 조금만 빗나가도 아예 맞지 않으니 조심하세요.', use: '내 공이 가던 길을 거의 그대로 살리고 싶을 때' },
];
// 그림에 쓰는 샷. 위아래는 빨간 공을 정면으로, 좌우는 쿠션으로 똑바로 친다. 당구대 긴 쪽(+x)이 그림의 위쪽
const FAR = [[.06, .06], [.06, 1.2]], SPAN = 1.16;
function demo({ side = 0, up = .2, k }, rail = side !== 0) {
  const y = P.W / 2;
  if (k !== undefined) { // 두께: 구르는 공으로 빨간 공의 오른쪽을 맞힌다
    const x = .7, cue = [x, y], red = [x + .4, y];
    return { sim: simulate([cue, red, ...FAR], { phi: aimFor(cue, red, k), speed: 2, side, up }, { maxT: 1 }), k, x, y, end: .7, from: x - .06 };
  }
  const x = rail ? P.L - P.R - .8 : .7;
  const sim = simulate([[x, y], rail ? [.5, .06] : [x + .4, y], ...FAR], { phi: 0, speed: rail ? 2.1 : 2.3, side, up }, { maxT: 1.3 });
  return { sim, rail, x, y, end: rail ? 1.2 : 1.25, from: rail ? P.L + .07 - SPAN : x - .16 };
}
// 시합에서 당점을 옮길 때 보여 줄 한 줄
function tipLine(side, up) {
  const a = up > .06 ? '맞힌 뒤에도 앞으로 갑니다' : up < -.2 ? '맞힌 뒤 뒤로 돌아옵니다' : up < -.06 ? '맞힌 뒤 거의 멈춥니다' : '';
  const b = Math.abs(side) > .06 ? `쿠션을 맞고 ${side > 0 ? '오른쪽' : '왼쪽'}으로 꺾입니다` : '';
  return [a, b].filter(Boolean).join('\n') || '맞힌 뒤 조금만 따라갑니다';
}
globalThis.Tips = { SPOTS, CUTS, demo, tipLine };

if (globalThis.document) {
  const $ = id => document.getElementById(id), cv = $('tipDemo'), g = cv.getContext('2d'), sheet = $('tipSheet');
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  const TOPICS = {
    tip: { list: SPOTS, title: '당점 알아보기', left: '큐 쪽에서 본 내 공', note: '하얀 점선 동그라미는 가운데를 쳤을 때 오는 자리입니다.', other: '두께 알아보기', about: '빨간 공을 얼마나 겹쳐 맞히느냐에 따라 달라지는 길' },
    thick: { list: CUTS, title: '두께 알아보기', left: '큐 쪽에서 본 두 공', note: '노란 선은 내 공, 분홍 선은 빨간 공이 간 길입니다.', other: '당점 알아보기', about: '내 공의 어디를 치느냐에 따라 달라지는 길' },
  };
  const seen = { tip: 0, thick: 2 }; // 주제마다 마지막으로 고른 것. 두께는 가장 익히기 좋은 1/2부터
  let topic = 'tip', now = null, ghost = null, pose = null, t = 0, last = 0;
  function turn(to) { // 주제를 바꾼다
    const o = TOPICS[topic = to]; sheet.dataset.topic = to;
    $('tipT').textContent = o.title; $('tipLeft').textContent = o.left; $('tipGhost').textContent = o.note;
    $('tipOther').firstChild.textContent = o.other; $('tipOther').lastElementChild.textContent = o.about;
    for (const e of sheet.querySelectorAll('[data-for]')) e.hidden = e.dataset.for !== to;
    $('tipPick').replaceChildren(...o.list.map((s, i) => { const b = document.createElement('button'); b.textContent = s.name; b.onclick = () => choose(i); return b; }));
    choose(seen[to]); sheet.scrollTop = 0;
  }
  const spotsArt = i => `<circle r="50" fill="#f6f0e1"/><path d="M-50 0H50M0-50V50" stroke="#a7977a" stroke-opacity=".5"/><circle r="25" fill="none" stroke="#8f7f62" stroke-dasharray="3 3"/>` +
    SPOTS.map((q, j) => `<circle cx="${q.side * 50}" cy="${-q.up * 50}" r="${j === i ? 8 : 4}" fill="${j === i ? '#1467b0' : '#b9a98a'}" ${j === i ? 'stroke="#fff" stroke-width="2"' : ''}/>`).join('');
  function cutArt(i) { // 겹친 부분을 노랗게 칠해 두께를 보여 준다
    const R = 25, d = CUTS[i].k * 2 * R, x = d / 2;
    return `<clipPath id="tipLens"><circle cx="${-x}" r="${R}"/></clipPath><circle cx="${-x}" r="${R}" fill="#d92f28"/><circle cx="${x}" r="${R}" fill="#f6f0e1" fill-opacity=".28"/>
      <g clip-path="url(#tipLens)"><circle cx="${x}" r="${R}" fill="#f8c62a"/></g><circle cx="${x}" r="${R}" fill="none" stroke="#f6f0e1" stroke-width="2"/><path d="M${x} -5v10" stroke="#35160f" stroke-width="2"/>`;
  }
  function choose(i) {
    const s = TOPICS[topic].list[i], cut = topic === 'thick'; seen[topic] = i; now = demo(s); t = still.matches ? now.end : -.5; pose = newPose();
    const mid = demo(SPOTS[0], now.rail); ghost = i && !cut ? frameAt(mid.sim, mid.end)[0] : null;
    [...$('tipPick').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
    $('tipBall').innerHTML = cut ? cutArt(i) : spotsArt(i);
    $('tipHead').textContent = s.head; $('tipText').textContent = s.text; $('tipUse').textContent = s.use;
    $('tipGhost').hidden = !i && !cut; $('tipTry').lastElementChild.textContent = cut ? `빨간 공 A의 ${i ? '오른쪽을 ' : ''}${i === 4 ? '얇게' : s.name + (i ? '만큼' : '으로')} 맞힙니다` : Practice.preset(s.preset); paint();
  }
  $('tipBall').onclick = e => { if (topic === 'thick') return; // 그림의 공을 눌러도 가장 가까운 자리가 골라진다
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
    const hit = now.sim.events[0].t, line = (a, b, color, i = 0) => {
      g.beginPath(); for (const f of now.sim.frames) if (f.t >= a - .008 && f.t <= b) g.lineTo(...xy(f.b[i]));
      g.strokeStyle = color; g.lineWidth = 3; g.lineCap = g.lineJoin = 'round'; g.stroke();
    };
    if (now.k !== undefined && T > hit) line(hit, T, '#ffaba0', 1);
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
  function open(to) {
    $('tipTry').hidden = !$('game').hidden; // 시합 중에는 연습 화면으로 보내지 않는다
    sheet.showModal(); turn(to); last = performance.now(); requestAnimationFrame(loop);
  }
  for (const b of document.querySelectorAll('[data-learn]')) b.onclick = () => open(b.dataset.learn);
  $('tipOther').onclick = () => turn(topic === 'tip' ? 'thick' : 'tip');
  $('tipTry').onclick = () => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); const s = TOPICS[topic].list[seen[topic]]; topic === 'thick' ? Practice.preset(0, true, s.k) : Practice.preset(s.preset, true); };
}
}
