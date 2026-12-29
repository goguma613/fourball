require('./physics.js'); require('./rules.js');
const test = require('node:test'), assert = require('node:assert');
const { P } = Billiards, { opening, seat, judge, plan, advance, ways, checkGame, checkSetup, record, tally, checkLog, checkLayouts, MAXLAYOUTS } = FourBall;
const c = { type: 'cushion', ball: 0 }, b = n => ({ type: 'ball', balls: [0, n] }), cfg = { target: 3, finish: false }, fin = { target: 3, finish: true };
const kind = (ev, score, k) => { const { kind, delta, again, win } = judge(ev, score, k); return [kind, delta, again, win]; };

test('득점하면 이어 치고, 빗나가면 차례가 넘어가고, 상대 공은 벌점', () => {
  assert.deepEqual(kind([b(1), c, b(2)], 0, cfg), ['score', 1, true, false]);
  assert.deepEqual(kind([b(1), c], 0, cfg), ['miss', 0, false, false]);
  assert.deepEqual(kind([c, c], 0, cfg), ['air', 0, false, false]);
  assert.deepEqual(kind([b(1), b(2), b(3)], 2, cfg), ['foul', -1, false, false]);
  assert.deepEqual(kind([b(1), b(2)], 2, cfg), ['win', 1, false, true]);
});
test('3쿠션 마무리: 점수를 채운 뒤 3쿠션을 쳐야 이긴다', () => {
  assert.deepEqual(kind([b(1), b(2)], 2, fin), ['score', 1, true, false]);
  assert.deepEqual(kind([b(1), b(2)], 3, fin), ['short', 0, false, false]);
  assert.deepEqual(kind([b(1), c, c, c, b(2)], 3, fin), ['win', 0, false, true]);
  assert.deepEqual(kind([b(1), c, c, b(2), c], 3, fin), ['short', 0, false, false]);
});
test('초구 배치는 겹치지 않고, 자리 바꾸기는 두 번 하면 원래대로', () => {
  for (const f of [0, 1]) {
    const o = opening(f);
    o.forEach((p, i) => o.forEach((q, j) => { if (i < j) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 2 * P.R + 0.05); }));
    assert.deepEqual(seat(seat(o, 1), 1), o);
    assert.deepEqual(seat(opening(1), 1), opening(0)); // 누가 먼저 치든 같은 모양
  }
});
test('컴퓨터는 항상 칠 수 있는 샷을 돌려준다', () => {
  const g = plan(opening(0), 'easy'); let r; do r = g.next(); while (!r.done);
  for (const k of ['phi', 'speed', 'side', 'up']) assert.ok(Number.isFinite(r.value[k]));
  assert.ok(Math.hypot(r.value.side, r.value.up) <= 0.55);
  // 오차가 아무리 커도 사람이 칠 수 있는 세기 안이라 연습 화면에서 열린다
  for (const luck of [1e-9, 1 - 1e-9]) { let n = 0; const h = plan(opening(0), 'easy', true, () => ++n % 2 ? .9999999 : luck); do r = h.next(); while (!r.done); assert.ok(r.value.speed >= .6 && r.value.speed <= 7, String(r.value.speed)); }
});

const game = (o = {}) => ({ cfg: { foe: 'easy', target: 3, finish: false, aid: true }, balls: opening(0), scores: [0, 0], turn: 0, run: 0, stat: [{ inn: 0, best: 0, pts: 0 }, { inn: 0, best: 0, pts: 0 }], over: false, hints: [3, 3], hint: null, ...o });
const sim = events => ({ events, end: opening(0) });
test('샷 결과: 다음 상태를 새로 만들고 원래 상태는 건드리지 않는다', () => {
  const G = game(), was = JSON.stringify(G);
  const miss = advance(G, sim([b(1)])).G;
  assert.equal(JSON.stringify(G), was);
  assert.deepEqual([miss.turn, miss.run, miss.stat[0].inn, miss.stat[1].inn], [1, 0, 1, 0]);
  const hit = advance(G, sim([b(1), b(2)])).G;
  assert.deepEqual([hit.turn, hit.run, hit.scores, hit.stat[0].best, hit.over], [0, 1, [1, 0], 1, false]);
  const win = advance(game({ scores: [2, 0] }), sim([b(1), b(2)])).G;
  assert.deepEqual([win.turn, win.scores, win.over, win.stat[1].inn], [0, [3, 0], true, 0]);
});
test('노란 공 차례에 끝난 자리는 시합 순서로 되돌린다', () => {
  const end = [[.1, .1], [.5, .5], [1, 1], [2, 1]];
  assert.deepEqual(advance(game({ turn: 1 }), { events: [], end }).G.balls, [end[3], end[1], end[2], end[0]]);
});
test('저장된 시합: 멀쩡하면 그대로, 이상하면 버린다', () => {
  const shot = { balls: opening(0), phi: 1, speed: 3, side: 0, up: .2 };
  const ok = checkGame({ G: game({ scores: [2, -1] }), shots: [{ ...shot, who: 1, kind: 'score', need3: false }], sound: false });
  assert.deepEqual(ok.G, game({ scores: [2, -1] })); assert.deepEqual(ok.shots, [{ ...shot, who: 1, kind: 'score', need3: false }]); assert.equal(ok.sound, false);
  const { over, ...old } = game(); assert.equal(checkGame({ G: old }).G.over, false); // 예전 기록
  const bad = [null, 1, {}, { G: null }, { G: { ...game(), scores: undefined } }, { G: game({ scores: ['<b>', 0] }) }, { G: game({ scores: [3, 0] }) },
    { G: game({ cfg: { foe: 'two', target: '<img src=x>', finish: false, aid: true } }) }, { G: game({ cfg: { foe: 'toString', target: 3 } }) },
    { G: game({ balls: [[0, 0], [1, 1], [1, .5], [2, 1]] }) }, { G: game({ balls: [null, 1, 2, 3] }) }, { G: game({ turn: 2 }) }, { G: game({ stat: [] }) }];
  for (const v of bad) assert.equal(checkGame(v), null, JSON.stringify(v));
  const s = { ...shot, who: 0, kind: 'miss', need3: true }, keep = shots => checkGame({ G: game(), shots }).shots;
  assert.deepEqual(keep([{ ...s, speed: 'x' }, { ...s, who: 2 }, { ...s, kind: 'toString' }, null, s]), [s]); // 이상한 샷만 뺀다
  assert.deepEqual([keep(undefined), keep('x'), keep(Array(30).fill(s)).length], [[], [], 10]);
  assert.ok(checkGame({ G: game({ scores: [3, 0], over: true }) })); assert.ok(checkGame({ G: game({ scores: [3, 0], cfg: { foe: 'two', target: 3, finish: true, aid: true } }) }));
});
test('저장된 연습 배치도 같은 기준으로 거른다', () => {
  const s = { preset: 2, balls: opening(0), target: 2, phi: 1, speed: 3, side: .1, up: -.2, compare: 'none' }, keys = ['none', 'thick'];
  assert.deepEqual(checkSetup(s, keys, 10), s);
  assert.equal(checkSetup({ ...s, preset: 99 }, keys, 10).preset, -1);
  for (const o of [{ target: undefined }, { speed: undefined }, { speed: 1e9 }, { up: 3 }, { compare: 'constructor' }, { phi: null }, { balls: [[1, 1]] }]) assert.equal(checkSetup({ ...s, ...o }, keys, 10), null, JSON.stringify(o));
  assert.equal(checkSetup(undefined, keys, 10), null);
});

const finishGen = g => { let r; do r = g.next(); while (!r.done); return r.value; };
test('추천 길: 모두 실제로 득점하고, 쉬운 것부터 나오고, 같은 배치면 답도 같다', () => {
  const layout = [[.6, .5], [1.4, .7], [1.9, .3], [.4, 1.1]], found = finishGen(ways(layout));
  assert.ok(found.length >= 1 && found.length <= 4);
  for (const w of found) {
    assert.equal(judge(Billiards.simulate(layout, w).events, 0, cfg).kind, 'score');
    assert.equal(judge(Billiards.simulate(layout, w).events, 0, cfg).cushions, w.cushions);
    assert.ok(checkSetup({ balls: layout, target: 1, compare: 'none', preset: -1, phi: w.phi, speed: w.speed, side: w.side, up: w.up }, ['none'], 1)); // 연습 화면이 받아들이는 값
  }
  for (let i = 1; i < found.length; i++) assert.ok(found[i - 1].rate >= found[i].rate);
  assert.deepEqual(finishGen(ways(layout)), found);
});
test('추천 길: 보여 주는 확률이 따로 여러 번 쳐 본 결과와 비슷하다', () => {
  let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, n = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  for (const layout of [[[1.2, .38], [.58, .88], [.39, .49], [1.48, 1.02]], [[.55, .55], [1.15, .62], [1.608, .217], [2.2, 1.08]]]) {
    const w = finishGen(ways(layout))[0]; let won = 0;
    for (let i = 0; i < 300; i++) if (judge(Billiards.simulate(layout, { phi: w.phi + n() * Math.PI / 180, speed: w.speed * (1 + n() * .1), side: w.side + n() * .04, up: w.up + n() * .04 }).events, 0, cfg).kind === 'score') won++;
    assert.ok(w.rate >= .5 && Math.abs(won / 300 - w.rate) < .13, `${won / 300} / ${w.rate}`);
  }
});
test('추천 길: 3쿠션 마무리면 3쿠션 길만, 어떤 배치에서도 멈추지 않는다', () => {
  const layout = [[.6, .32], [1.35, .8], [2, .3], [.35, .9]], found = finishGen(ways(layout, true));
  assert.ok(found.length); for (const w of found) assert.equal(judge(Billiards.simulate(layout, w).events, 3, fin).kind, 'win');
  assert.ok(Array.isArray(finishGen(ways([[.04, .04], [2.5, 1.23], [2.43, 1.23], [2.45, 1.16]])))); // 상대 공이 막은 구석
});

test('당점 설명: 그림 속 공이 설명한 대로 움직인다', () => {
  require('./tips.js'); const { SPOTS, demo, tipLine } = globalThis.Tips;
  const [mid, top, low, left, right] = SPOTS.map(s => { const d = demo(s); return { ...d, at: Billiards.frameAt(d.sim, d.end)[0], hit: d.sim.events[0] }; });
  const go = d => d.at[0] - d.hit.at[0][0];
  assert.ok(go(top) > .4 && go(mid) > .02 && go(mid) < .3 && go(low) < -.2, [top, mid, low].map(go).join());
  assert.equal(left.hit.type, 'cushion'); assert.ok(left.at[1] > left.y + .2 && right.at[1] < right.y - .2); // +x로 칠 때 왼쪽은 +y
  for (const d of [mid, top, low]) assert.ok(Billiards.frameAt(d.sim, d.end)[1][0] > d.from + 1.16); // 빨간 공은 그림에 되돌아오지 않는다
  assert.match(tipLine(0, -.4), /뒤로/); assert.match(tipLine(.3, .3), /앞으로[^]*오른쪽/); assert.match(tipLine(0, 0), /조금만/);
});

test('두께 설명: 그림 속 공이 설명한 대로 갈라진다', () => {
  const { CUTS, demo } = globalThis.Tips, all = CUTS.map(c => {
    const { sim, end, y } = demo(c), h = sim.events[0], [a, b] = [end - .05, end].map(t => Billiards.frameAt(sim, t)), v = i => Math.hypot(b[i][0] - a[i][0], b[i][1] - a[i][1]);
    assert.ok(Math.abs(h.offset ?? 0) - c.k < .02 && sim.events.length >= 1);
    return { cue: v(0), red: v(1), cueSide: b[0][1] - y, turn: -h.out[0], redTurn: h.out[1] };
  });
  for (let i = 1; i < 5; i++) assert.ok(all[i].cue > all[i - 1].cue && all[i].red < all[i - 1].red && all[i].redTurn > all[i - 1].redTurn, CUTS[i].name); // 얇을수록 내 공은 빠르고 빨간 공은 느리고 옆으로
  assert.ok(all.slice(1).every(a => a.cueSide < -.05)); // 오른쪽(-y)으로 빠진다
  assert.equal(Math.max(...all.map(a => a.turn)), all[2].turn); // 절반일 때 가장 많이 꺾인다
});

test('시합 힌트: 남은 횟수와 받은 길은 저장되고, 치고 나면 길만 사라진다', () => {
  const hint = { phi: 1, speed: 2.4, side: .1, up: -.2 }, G = checkGame({ G: game({ hints: [1, 3], hint }) }).G;
  assert.deepEqual([G.hints, G.hint], [[1, 3], hint]);
  const { G: next } = advance(G, sim([b(1), b(2)])); assert.deepEqual([next.hints, next.hint], [[1, 3], null]);
  const { hints: h, hint: q, ...old } = game(), was = checkGame({ G: old }).G; assert.deepEqual([was.hints, was.hint], [[3, 3], null]); // 힌트가 없던 때의 기록
  for (const hints of [[9, 3], [-1, 0], 'x', [1]]) assert.deepEqual(checkGame({ G: game({ hints }) }).G.hints, [3, 3]);
  assert.equal(checkGame({ G: game({ hint: { ...hint, speed: 99 } }) }).G.hint, null);
});

test('내 기록: 시합 끝에 남는 샷 수와 득점 수가 실제로 친 것과 같다', () => {
  const shots = { hit: [b(1), b(2)], miss: [b(1)], foul: [b(1), b(2), b(3)], three: [b(1), c, c, c, b(2)] };
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, won = [0, 0];
  for (let n = 0; n < 200; n++) {
    let G = game({ cfg: { foe: 'normal', target: [3, 5][n % 2], finish: n % 4 > 1, aid: true } }), mine = 0, hits = 0, run = 0, best = 0;
    while (!G.over) {
      const ev = shots[['hit', 'miss', 'foul', 'three'][Math.floor(rnd() * 4)]], me = G.turn === 0, { G: next, r } = advance(G, sim(ev));
      if (me) { mine++; if (r.kind === 'score' || r.kind === 'win') hits++; run = r.delta > 0 ? run + 1 : 0; best = Math.max(best, run); }
      G = next;
    }
    const rec = record(G, 1000 + n); won[+rec.won]++;
    assert.deepEqual(rec, { at: 1000 + n, foe: 'normal', won: G.turn === 0, scores: G.scores, shots: mine, hits, best });
    if (mine) assert.deepEqual(checkLog(JSON.parse(JSON.stringify([rec]))), [rec]);
  }
  assert.ok(won[0] > 20 && won[1] > 20); // 이긴 시합과 진 시합을 모두 거쳤다
});
test('내 기록: 끝나지 않은 시합과 둘이서 친 시합은 남기지 않는다', () => {
  assert.equal(record(game(), 1), null);
  assert.equal(record(game({ over: true, scores: [3, 0], cfg: { foe: 'two', target: 3, finish: false, aid: true } }), 1), null);
});
test('내 기록: 모두 더하고, 이상한 기록만 뺀다', () => {
  const r = { at: 1, foe: 'easy', won: true, scores: [3, -1], shots: 10, hits: 3, best: 2 }, q = { ...r, won: false, scores: [1, 3], shots: 20, hits: 6, best: 4 };
  assert.deepEqual(tally([r, q]), { games: 2, wins: 1, shots: 30, hits: 9, best: 4, rate: 30 });
  assert.deepEqual(tally([]), { games: 0, wins: 0, shots: 0, hits: 0, best: 0, rate: 0 });
  const bad = [null, 1, { ...r, foe: 'two' }, { ...r, foe: 'toString' }, { ...r, at: 'x' }, { ...r, at: 1e300 }, { ...r, won: 1 }, { ...r, scores: ['<b>', 0] }, { ...r, scores: [1] }, { ...r, shots: 0 }, { ...r, hits: 11 }, { ...r, best: 4 }];
  for (const v of bad) assert.deepEqual(checkLog([v, r]), [r], JSON.stringify(v));
  assert.deepEqual([checkLog(null), checkLog('x'), checkLog(Array(900).fill(r)).length], [[], [], 500]);
});

test('저장한 배치: 이름을 다듬고, 이상한 것만 뺀다', () => {
  const l = { name: '뒤돌리기', balls: opening(0), need3: false, at: 5 };
  assert.deepEqual(checkLayouts(JSON.parse(JSON.stringify([l, { ...l, need3: true }]))), [l, { ...l, need3: true }]);
  assert.equal(checkLayouts([{ ...l, name: '  구석\n 배치  ' }])[0].name, '구석 배치');
  assert.equal(checkLayouts([{ ...l, name: '가'.repeat(50) }])[0].name, '가'.repeat(20));
  assert.equal(checkLayouts([{ ...l, name: '가'.repeat(19) + '🎱🎱' }])[0].name, '가'.repeat(19) + '🎱'); // 그림 글자를 반으로 자르지 않는다
  for (const v of [null, 1, { ...l, name: '  ' }, { ...l, name: 3 }, { ...l, balls: [[1, 1]] }, { ...l, balls: [[9, 9], [1, 1], [1, .5], [2, 1]] }, { ...l, at: 'x' }]) assert.deepEqual(checkLayouts([v, l]), [l], JSON.stringify(v));
  assert.deepEqual([checkLayouts(null), checkLayouts('x'), checkLayouts(Array(90).fill(l)).length], [[], [], MAXLAYOUTS]);
});
