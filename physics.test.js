// 실행: node --test
require('./physics.js');
const test = require('node:test'), assert = require('node:assert');
const { P, simulate, aimFor, offsetFor, angleBetween, cueStory } = Billiards;
const near = (v, want, tol, msg) => assert.ok(Math.abs(v - want) <= tol, `${msg}: ${v.toFixed(2)} (기대 ${want}±${tol})`);
const cue = [0.6, 0.7], obj = [1.1, 0.7];
const hit = (thick, up, speed = 2.5, side = 0) =>
  simulate([cue, obj], { phi: aimFor(cue, obj, 1 - thick), speed, side, up });

test('겨냥 두께와 실제로 맞은 두께가 같다', () => {
  for (const k of [-0.9, -0.5, 0, 0.3, 0.75]) {
    const phi = aimFor([0.4, 0.3], [1.7, 0.95], k);
    near(offsetFor([0.4, 0.3], [1.7, 0.95], phi), k, 1e-6, 'k 역산');
    const e = simulate([[0.4, 0.3], [1.7, 0.95]], { phi, speed: 3, side: 0, up: 0 }).events[0];
    near(e.offset, k, 0.01, '맞은 두께');
  }
});
test('구르는 공이 절반 두께로 맞으면 약 34도 꺾인다', () => {
  const e = hit(0.5, 0.4).events[0];
  near(angleBetween(e.in[0], e.out[0]), 34, 3, '내 공');
  near(angleBetween(e.in[0], e.out[1]), 30, 2, '목적구');
});
test('회전 없이 미끄러지며 맞으면 두 공이 거의 직각으로 갈라진다', () => {
  const e = hit(0.5, -0.149).events[0];
  near(e.roll, 0, 0.05, '맞는 순간 회전');
  near(angleBetween(e.out[0], e.out[1]), 88, 5, '갈라진 각');
});
test('정면: 밀면 따라가고, 끌면 돌아오고, 멈춤샷은 선다', () => {
  const x = up => { const r = simulate([cue, obj], { phi: 0, speed: 2.5, side: 0, up }); const c = r.events[1]?.t ?? r.duration; return r.frames.filter(f => f.t <= c).pop().b[0][0]; };
  const contact = obj[0] - 2 * P.R;
  assert.ok(x(0.4) > contact + 0.1, '밀어치기');
  assert.ok(x(-0.45) < contact - 0.1, '끌어치기');
  near(x(-0.149), contact, 0.06, '멈춤');
});
test('옆회전은 쿠션에서 진행 방향 쪽이면 벌어지고 반대면 좁아진다', () => {
  const along = side => { const e = simulate([[0.6, 0.5]], { phi: Math.PI / 4, speed: 2.5, side, up: 0.2 }).events[0]; assert.equal(e.rail, 'top'); return Math.cos(e.out[0]); };
  assert.ok(along(0.4) > along(0) && along(0) > along(-0.4), [0.4, 0, -0.4].map(along).join(', '));
});
test('위아래로 뒤집은 배치는 뒤집힌 결과를 낸다', () => {
  const a = simulate([[0.5, 0.4], [1.5, 0.9]], { phi: 0.4, speed: 4, side: 0.3, up: 0.1 });
  const b = simulate([[0.5, P.W - 0.4], [1.5, P.W - 0.9]], { phi: -0.4, speed: 4, side: -0.3, up: 0.1 });
  a.end.forEach((p, i) => { near(p[0], b.end[i][0], 1e-6, 'x'); near(p[1], P.W - b.end[i][1], 1e-6, 'y'); });
});
test('파이브 앤 하프 도착점과 크게 어긋나지 않는다 (0.7포인트 이내)', () => {
  const d = P.L / 8;
  for (const [first, x] of [[10, 4], [20, 5], [30, 6], [40, 7]]) {
    const phi = Math.atan2(P.W, (8 - first / 10) * d);
    const r = simulate([[0.5 * Math.cos(phi), 0.5 * Math.sin(phi)]], { phi, speed: 3.5, side: 0.4, up: 0.15 });
    near(r.events[2].at[0][0] / d, x, 0.7, `1쿠션 ${first}`);
  }
});
test('무작위 샷: 공이 겹치거나 밖으로 나가지 않고 에너지가 늘지 않는다', () => {
  let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let n = 0; n < 150; n++) {
    const balls = [[0.3, 0.3], [0.5 + rnd() * 0.8, 0.2 + rnd() * 0.85], [1.45 + rnd() * 0.45, 0.2 + rnd() * 0.85], [2.05 + rnd() * 0.4, 0.2 + rnd() * 0.85]];
    const speed = 0.5 + rnd() * 7, r = simulate(balls, { phi: rnd() * 6.28, speed, side: rnd() - 0.5, up: rnd() - 0.5 });
    assert.ok(r.duration < 39, '멈춘다');
    for (const f of r.frames) f.b.forEach((b, i) => {
      assert.ok(b.every(Number.isFinite));
      assert.ok(b[0] > P.R - 0.004 && b[0] < P.L - P.R + 0.004 && b[1] > P.R - 0.004 && b[1] < P.W - P.R + 0.004, `밖 ${b}`);
      for (let j = i + 1; j < 4; j++) assert.ok(Math.hypot(b[0] - f.b[j][0], b[1] - f.b[j][1]) > 2 * P.R - 0.004, '겹침');
    });
    for (let i = 1; i < r.frames.length; i++) {
      const a = r.frames[i - 1], b = r.frames[i], dt = b.t - a.t;
      if (dt > 0.004) for (let k = 0; k < 4; k++) assert.ok(Math.hypot(b.b[k][0] - a.b[k][0], b.b[k][1] - a.b[k][1]) / dt < speed * 1.2, '속도 폭주');
    }
  }
});
test('4구 판정: 빨간 공 둘 다 맞히면 득점, 상대 공을 건드리면 파울', () => {
  const c = { type: 'cushion', ball: 0 }, b = n => ({ type: 'ball', balls: [0, n] });
  const j = (...e) => { const { scored, foul } = cueStory(e); return [scored, foul]; };
  assert.deepEqual(j(b(1), b(2)), [true, false]);
  assert.deepEqual(j(b(2), c, c, b(1)), [true, false]);
  assert.deepEqual(j(b(1), c, b(1)), [false, false]);
  assert.deepEqual(j(b(1), b(2), b(3)), [false, true]);
  assert.deepEqual(j(b(1), b(2), { type: 'ball', balls: [1, 3] }), [true, false]); // 빨간 공이 상대 공을 맞히는 건 괜찮다
});

test('가벼운 계산은 사건과 멈춘 자리가 보통 계산과 같고, 도중에 멈춘 계산도 위치를 남긴다', () => {
  const b = [[0.55, 0.55], [1.15, 0.62], [1.608, 0.217], [2.2, 1.08]], s = { phi: Billiards.aimFor(b[0], b[1], .5), speed: 2.4, side: .1, up: .4 };
  const a = Billiards.simulate(b, s), l = Billiards.simulate(b, s, { light: true });
  assert.deepEqual(l.events, a.events); assert.deepEqual(l.end, a.end); assert.equal(l.duration, a.duration);
  const cut = Billiards.simulate(b, s, { enough: ev => ev.length > 1 }); // 비교 그림이 쓰는 방식
  assert.ok(cut.duration < a.duration); for (const f of cut.frames) assert.equal(f.b.length, 4);
});
