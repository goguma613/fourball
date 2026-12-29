// 4구 시합 규칙과 컴퓨터 상대. 화면과 분리되어 있어 node로 테스트할 수 있습니다.
// 시합의 공 순서: 0 흰 공(선수 0), 1·2 빨간 공, 3 노란 공(선수 1)
{
  const { P, simulate, aimFor, cueStory } = Billiards;

  // 한국식 초구: 치는 사람의 공은 가까운 빨간 공 옆, 맞은편 빨간 공을 노린다
  const opening = first => {
    const a = [P.L / 4, P.W / 2 - 0.18], b = [P.L / 4, P.W / 2 + 0.18];
    return [first ? b : a, [P.L * 3 / 4, P.W / 2], [P.L / 4, P.W / 2], first ? a : b];
  };
  // 물리 엔진은 0번을 내 공, 3번을 상대 공으로 본다. 노란 공 차례면 둘을 맞바꾼다 (두 번 하면 원래대로)
  const seat = (balls, turn) => turn ? [balls[3], balls[1], balls[2], balls[0]] : balls;

  // 두 번째 빨간 공을 맞히기 전까지 쿠션 수
  function cushionsBefore(story) {
    const seen = new Set(); let n = 0;
    for (const s of story.seq) {
      if (s.kind === 'cushion') n++;
      else if (s.ball < 3) { seen.add(s.ball); if (seen.size === 2) return n; }
    }
    return 0;
  }

  // 한 샷의 판정. finish가 켜져 있으면 목표 점수를 채운 뒤 3쿠션을 쳐야 이긴다
  function judge(events, score, { target, finish }) {
    const story = cueStory(events), cushions = cushionsBefore(story), last = finish && score >= target;
    if (story.foul) return { kind: 'foul', delta: -1, again: false, win: false, cushions };
    if (!story.scored) return { kind: story.seq.some(s => s.kind === 'ball') ? 'miss' : 'air', delta: 0, again: false, win: false, cushions };
    if (last) return cushions >= 3 ? { kind: 'win', delta: 0, again: false, win: true, cushions } : { kind: 'short', delta: 0, again: false, win: false, cushions };
    const win = !finish && score + 1 >= target;
    return { kind: win ? 'win' : 'score', delta: 1, again: !win, win, cushions };
  }

  // aim: 겨냥 오차(도), power: 세기 오차 비율, tries: 머릿속으로 그려 보는 샷 수, good: 그중 견줘 볼 성공 샷 수
  const LEVELS = {
    easy: { name: '초보', aim: 4, power: 0.2, tries: 80, good: 1 },
    normal: { name: '중수', aim: 1.6, power: 0.1, tries: 300, good: 2 },
    hard: { name: '고수', aim: 0.3, power: 0.03, tries: 700, good: 6 },
  };

  // 머릿속으로 쳐 보기: 득점이나 파울이 정해지는 순간까지만 계산한다
  function trial(balls, shot, DT) {
    const seen = new Set();
    let upto = 0;
    const enough = (ev, [me]) => {
      for (; upto < ev.length; upto++) { const e = ev[upto]; if (e.type === 'ball' && e.balls[0] === 0) seen.add(e.balls[1]); else if (e.ball === 0 && e.n > 7) return true; }
      return seen.has(3) || (seen.has(1) && seen.has(2)) || (!me.vx && !me.vy && !me.sliding); // 내 공이 멈춰도 끝
    };
    return cueStory(simulate(balls, shot, { maxT: 9, enough, light: true, DT }).events);
  }
  const scores = (story, need3) => story.scored && (!need3 || cushionsBefore(story) >= 3);

  // 칠 샷 고르기. 화면이 멈추지 않도록 조금씩 나눠 돌릴 수 있는 제너레이터이며, 끝나면 샷을 돌려준다
  function* plan(balls, level, need3 = false, rnd = Math.random) {
    const L = LEVELS[level], pick = (a, b) => a + rnd() * (b - a), good = [];
    const run = shot => trial(balls, shot), ok = st => scores(st, need3);
    let fallback = null;
    for (let i = 0; i < L.tries && good.length < L.good; i++) {
      const t = rnd() < 0.5 ? 1 : 2, bank = rnd() < (need3 ? 0.4 : 0.12);
      const shot = { phi: bank ? pick(-Math.PI, Math.PI) : aimFor(balls[0], balls[t], pick(-0.92, 0.92)), speed: pick(need3 ? 2.8 : 1.2, need3 ? 5.5 : 4), side: pick(-0.35, 0.35), up: pick(-0.35, 0.4) };
      const st = run(shot);
      if (ok(st)) {
        let safe = 0; // 조금 빗나가도 맞는 샷일수록 좋다
        for (const d of [-0.8, -0.4, 0.4, 0.8]) { if (ok(run({ ...shot, phi: shot.phi + d * Math.PI / 180 }))) safe++; yield; }
        good.push({ shot, safe });
      } else if (!st.foul && st.hits && !fallback) fallback = shot;
      yield;
    }
    good.sort((a, b) => b.safe - a.safe);
    const best = good[0]?.shot ?? fallback ?? { phi: aimFor(balls[0], balls[1], 0), speed: 2, side: 0, up: 0 };
    const noise = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
    return { ...best, phi: best.phi + noise() * L.aim * Math.PI / 180, speed: Math.min(7, Math.max(0.6, best.speed * (1 + noise() * L.power))) };
  }

  /* ---------- 추천 길 ----------
     득점하는 길을 넓게 찾고, 같은 길끼리 묶은 뒤, 사람처럼 조금씩 빗나가게 여러 번 쳐 봐서 득점 확률이 높은 순서로 돌려준다.
     각 길: { phi, speed, side, up, rate 득점 확률, first 첫 공, bank 첫 공 앞의 쿠션 수, cushions 두 번째 공까지의 쿠션 수,
       spread 친 뒤 세 공이 벌어진 거리(m), risk 이쪽으로 틀어지면 잘 빗나간다 } */
  // 연습하는 사람의 흔들림: 겨냥 1도, 세기 10%, 당점은 반지름의 4% (표준편차). 모든 길을 같은 흔들림으로 견준다
  const SWAY = (() => {
    const inv = u => { const t = Math.sqrt(-2 * Math.log(u < .5 ? u : 1 - u)), z = t - (2.515517 + .802853 * t + .010328 * t * t) / (1 + 1.432788 * t + .189269 * t * t + .001308 * t * t * t); return u < .5 ? -z : z; };
    const at = (i, g) => inv(.01 + .98 * ((i * g + .5) % 1)); // 고르게 퍼진 수열이라 적은 수로도 확률이 안정된다
    return Array.from({ length: 104 }, (_, i) => [at(i, .8566748838545029) * Math.PI / 180, at(i, .733891856627126) * .1, at(i, .6287067210378087) * .04, at(i, .5385972572236101) * .04]);
  })();
  const tip = v => Math.min(.5, Math.max(-.5, v));
  const sway = (s, [a, v, x, y]) => ({ phi: s.phi + a, speed: Math.min(8, Math.max(.5, s.speed * (1 + v))), side: tip(s.side + x), up: tip(s.up + y) });
  // 두 번째 빨간 공까지의 길. 첫 공, 맞힌 쪽, 쿠션 순서가 같으면 같은 길이다
  function route(story) {
    const reds = []; let key = '', bank = 0, cushions = 0;
    for (const s of story.seq) {
      if (s.kind === 'cushion') { cushions++; key += 'c'; if (!reds.length) bank++; }
      else if (!reds.includes(s.ball)) { key += s.ball + (reds.length ? '' : s.e.offset > 0 ? 'R' : 'L'); reds.push(s.ball); if (reds.length === 2) break; }
    }
    return { key, first: reds[0], bank, cushions };
  }
  const TIPS = [[0, 0], [0, .35], [0, -.35], [.3, .15], [-.3, .15], [0, .2], [.35, 0], [-.35, 0], [.25, -.25], [-.25, -.25]]; // 오른쪽, 위
  const QUICK = .003, DEG = Math.PI / 180; // 넓게 훑을 때는 성긴 간격으로(판정이 99.8% 같다), 돌려줄 샷은 원래 간격으로 다시 확인한다
  function* ways(balls, need3 = false, effort = 1) { // 진행률(0~1)을 내놓다가, 끝나면 길 목록을 돌려준다
    const groups = new Map(), tries = Math.round((need3 ? 1800 : 1300) * effort); let done = 0;
    const ok = shot => scores(trial(balls, shot, QUICK), need3);
    const whole = (shot, DT) => simulate(balls, shot, { light: true, DT }); // 끝까지 굴린다. 득점한 뒤에 상대 공을 건드려도 파울이다
    const test = function* (c, upto) { for (; c.n < upto; c.n++) { if (ok(sway(c.shot, SWAY[c.n]))) c.won++; yield done; } c.rate = c.won / c.n; };
    const by = (a, b) => b.rate - a.rate;
    // 1. 넓게 찾기: 두께, 세기, 당점, 쿠션 먼저 치는 방향을 고르게 훑는다
    for (let i = 1; i <= tries; i++) {
      const u = i * .7548776662466927 % 1, v = i * .5698402909980532 % 1, [side, up] = TIPS[Math.floor(i * .618033988749895 % 1 * TIPS.length)];
      const phi = i % (need3 ? 4 : 7) === 0 ? (u * 2 - 1) * Math.PI : aimFor(balls[0], balls[1 + i % 2], (u * 2 - 1) * .95);
      const shot = { phi, speed: need3 ? 2.6 + v * 3.2 : 1.3 + v * v * 3.7, side, up }, story = trial(balls, shot, QUICK); done = .4 * i / tries; yield done;
      if (!scores(story, need3)) continue;
      const { key, cushions } = route(story); if (!groups.has(key)) groups.set(key, { key, cushions, shots: [] }); groups.get(key).shots.push({ shot, won: 0, n: 0, rate: 0 });
    }
    // 2. 걸린 샷을 조금씩 흔들어 보고, 길마다 나은 것만 남긴다
    let pool = [...groups.values()];
    for (const g of pool) {
      const step = Math.max(1, g.shots.length / 14); g.shots = g.shots.filter((_, i) => i === 0 || Math.floor(i / step) !== Math.floor((i - 1) / step));
      for (const c of g.shots) yield* test(c, 4);
      g.shots = g.shots.sort(by).slice(0, 4); for (const c of g.shots) yield* test(c, 10);
      g.best = g.shots.sort(by)[0]; done += .15 / pool.length;
    }
    pool.sort((a, b) => by(a.best, b.best));
    const three = pool.find(g => g.cushions >= 3); // 3쿠션 길은 어려워도 하나 남긴다
    pool = pool.slice(0, 5); if (three && !pool.includes(three)) pool.push(three);
    // 3. 남은 길을 다듬는다: 겨냥, 세기, 당점을 조금씩 바꿔 가장 덜 예민한 자리로
    for (const g of pool) {
      yield* test(g.best, 24);
      for (const size of [1, 1, .6, .4]) {
        const from = g.best;
        for (const [a, v, x, y] of [[.7, 0, 0, 0], [-.7, 0, 0, 0], [0, .18, 0, 0], [0, -.15, 0, 0], [0, 0, .12, 0], [0, 0, -.12, 0], [0, 0, 0, .13], [0, 0, 0, -.13]]) {
          const b = g.best.shot, c = { shot: { phi: b.phi + a * size * DEG, speed: Math.min(6.5, Math.max(1, b.speed * (1 + v * size))), side: tip(b.side + x * size), up: tip(b.up + y * size) }, won: 0, n: 0 };
          const st = trial(balls, c.shot, QUICK); yield done; if (!scores(st, need3) || route(st).key !== g.key) continue;
          yield* test(c, 10); if (c.rate < g.best.rate - .1) continue; // 가망이 없으면 일찍 접는다
          yield* test(c, 24); if (c.rate > g.best.rate) g.best = c;
        }
        if (g.best === from && size < 1) break;
        done += .3 / pool.length / 4;
      }
    }
    // 4. 눈금에 맞는 값으로 고치고, 끝까지 굴려 확률과 조심할 점을 다시 잰다. 고를 때 쓴 앞쪽 24번은 빼야 부풀지 않는다
    const out = [], r2 = v => Math.round(v * 20) / 20; done = .85;
    for (const g of pool) {
      const b = g.best.shot, shot = [{ ...b, speed: Math.round(b.speed * 10) / 10, side: r2(b.side), up: r2(b.up) }, b].find(q => scores(cueStory(whole(q).events), need3)); yield done; if (!shot) continue;
      const tries = []; let foul = 0;
      for (const w of SWAY.slice(24)) { const st = cueStory(whole(sway(shot, w), QUICK).events), hit = scores(st, need3); if (st.foul) foul++; tries.push([w, hit]); yield done; }
      const share = f => { const t = tries.filter(([w]) => f(w)); return t.filter(q => q[1]).length / t.length; }, miss = tries.filter(q => !q[1]).length;
      const r = whole(shot), story = cueStory(r.events), { key, ...info } = route(story), [c, p, q] = r.end, far = (m, n) => Math.hypot(m[0] - n[0], m[1] - n[1]);
      // 어느 쪽으로 틀어질 때 더 잘 빗나가는지. 겨냥이 왼쪽으로 돌면 오른쪽 면은 두꺼워지고 왼쪽 면은 얇아진다
      const turn = share(w => w[0] > 0) - share(w => w[0] < 0), force = share(w => w[1] > 0) - share(w => w[1] < 0), k = story.seq.find(s => s.kind === 'ball').e.offset;
      const risk = foul >= 8 && foul > miss * .45 ? 'foul' : Math.max(Math.abs(turn), Math.abs(force)) < .22 ? null : Math.abs(force) > Math.abs(turn) ? force > 0 ? 'soft' : 'hard' : info.bank ? turn > 0 ? 'right' : 'left' : (turn > 0) === (k > 0) ? 'thin' : 'thick';
      out.push({ ...shot, rate: tries.filter(q => q[1]).length / tries.length, ...info, spread: Math.max(far(c, p), far(c, q), far(p, q)), risk }); done += .15 / pool.length;
    }
    out.sort(by);
    const list = out.filter((w, i) => !i || w.rate >= .1).slice(0, 3), extra = out.find(w => w.cushions >= 3 && w.rate >= .1);
    if (extra && !list.some(w => w.cushions >= 3)) list.push(extra);
    return list;
  }

  const inside = b => [Math.min(P.L - P.R, Math.max(P.R, b[0])), Math.min(P.W - P.R, Math.max(P.R, b[1]))];
  // 샷 하나가 끝난 뒤의 시합. 치는 순간 계산해 저장하므로, 공이 구르는 중에 새로고침해도 샷을 무를 수 없다
  // 시합 중 힌트: 한 판에 한 사람당 HINTS번. G.hints는 남은 횟수, G.hint는 이번 샷에 받은 길(치고 나면 사라진다)
  const HINTS = 3;
  function advance(G, sim) {
    const r = judge(sim.events, G.scores[G.turn], G.cfg), next = JSON.parse(JSON.stringify(G)), st = next.stat[G.turn];
    next.balls = seat(sim.end.map(inside), G.turn);
    next.scores[G.turn] += r.delta; next.over = r.win; next.hint = null;
    if (r.delta > 0) { next.run++; st.pts++; st.best = Math.max(st.best, next.run); }
    if (!r.again) st.inn++;
    if (!r.again && !r.win) { next.turn = 1 - G.turn; next.run = 0; }
    return { G: next, r };
  }

  /* 저장된 기록은 손상되었거나 누가 고쳤을 수 있다. 아는 항목만, 말이 되는 값일 때만 꺼내 쓰고 아니면 null */
  const TARGETS = [3, 5, 10, 15];
  const num = (v, a, b) => Number.isFinite(v) && v >= a && v <= b, int = (v, a, b) => Number.isInteger(v) && num(v, a, b);
  function checkBalls(b) {
    const e = 1e-6, ok = Array.isArray(b) && b.length === 4 && b.every(p => Array.isArray(p) && num(p[0], P.R - e, P.L - P.R + e) && num(p[1], P.R - e, P.W - P.R + e));
    return ok ? b.map(p => [p[0], p[1]]) : null;
  }
  function checkShot(s) {
    const balls = checkBalls(s?.balls);
    if (!balls || !Number.isFinite(s.phi) || !num(s.speed, 0.4, 8) || !num(s.side, -0.51, 0.51) || !num(s.up, -0.51, 0.51)) return null;
    return { balls, phi: s.phi, speed: s.speed, side: s.side, up: s.up };
  }
  function checkSetup(s, compares, presets) {
    const shot = checkShot(s);
    if (!shot || !int(s.target, 1, 3) || !compares.includes(s.compare)) return null;
    return { ...shot, preset: int(s.preset, 0, presets - 1) ? s.preset : -1, target: s.target, compare: s.compare };
  }
  // 최근 샷 목록: 누가(who) 쳐서 어떻게 됐는지(kind)와 치기 직전 배치
  const KINDS = ['score', 'win', 'miss', 'air', 'foul', 'short'], KEEP = 10;
  const checkShots = a => (Array.isArray(a) ? a : []).slice(-KEEP).map(s => { const shot = checkShot(s); return shot && int(s.who, 0, 1) && KINDS.includes(s.kind) ? { ...shot, who: s.who, kind: s.kind, need3: s.need3 === true } : null; }).filter(Boolean);
  function checkGame(s) {
    const g = s?.G, c = g?.cfg, balls = checkBalls(g?.balls), over = g?.over === true;
    if (!balls || !c || !(c.foe === 'two' || Object.hasOwn(LEVELS, c.foe)) || !TARGETS.includes(c.target)) return null;
    const finish = c.finish === true, most = over || finish ? c.target : c.target - 1;
    if (!int(g.turn, 0, 1) || !int(g.run, 0, 1e4) || !Array.isArray(g.scores) || g.scores.length !== 2 || !g.scores.every(v => int(v, -1e4, most))) return null;
    if (!Array.isArray(g.stat) || g.stat.length !== 2 || !g.stat.every(t => t && int(t.inn, 0, 1e5) && int(t.best, 0, 1e5) && int(t.pts, 0, 1e5))) return null;
    const h = checkShot({ ...g.hint, balls }), hint = h && !over ? { phi: h.phi, speed: h.speed, side: h.side, up: h.up } : null;
    const hints = Array.isArray(g.hints) && g.hints.length === 2 && g.hints.every(v => int(v, 0, HINTS)) ? [...g.hints] : [HINTS, HINTS]; // 힌트가 없던 때의 기록이면 새로 준다
    return {
      G: { cfg: { foe: c.foe, target: c.target, finish, aid: c.aid !== false }, balls, scores: [...g.scores], turn: g.turn, run: g.run, stat: g.stat.map(({ inn, best, pts }) => ({ inn, best, pts })), over, hints, hint },
      shots: checkShots(s.shots), sound: s.sound !== false,
    };
  }

  /* 내 기록: 컴퓨터와 끝까지 친 시합마다 한 줄. 둘이서 친 시합은 누가 나인지 알 수 없어 남기지 않는다 */
  function record(G, at) {
    if (!G.over || G.cfg.foe === 'two') return null;
    const won = G.turn === 0, { inn, best, pts } = G.stat[0]; // 이긴 사람의 차례에서 멈춰 있다
    // 이어 친 샷은 점수로, 차례를 끝낸 샷은 차례 수로 센다. 마지막 득점은 두 쪽에 다 들어가고, 3쿠션 마무리는 점수에 없다
    const last = won && !G.cfg.finish, three = won && G.cfg.finish;
    return { at, foe: G.cfg.foe, won, scores: [...G.scores], shots: pts + inn - last, hits: pts + three, best };
  }
  function tally(log) {
    const sum = f => log.reduce((n, r) => n + f(r), 0), shots = sum(r => r.shots), hits = sum(r => r.hits);
    return { games: log.length, wins: sum(r => +r.won), shots, hits, best: Math.max(0, ...log.map(r => r.best)), rate: shots ? Math.round(hits / shots * 100) : 0 };
  }
  const checkLog = a => (Array.isArray(a) ? a : []).filter(r => r && num(r.at, 0, 8.64e15) && Object.hasOwn(LEVELS, r.foe) && typeof r.won === 'boolean'
    && Array.isArray(r.scores) && r.scores.length === 2 && r.scores.every(v => int(v, -1e4, 1e4)) && int(r.shots, 1, 1e5) && int(r.hits, 0, r.shots) && int(r.best, 0, r.hits))
    .slice(-500).map(({ at, foe, won, scores, shots, hits, best }) => ({ at, foe, won, scores: [...scores], shots, hits, best }));

  /* 이름 붙여 저장한 배치. need3: 3쿠션 마무리 차례였던 배치 */
  const MAXLAYOUTS = 50, cleanName = v => typeof v === 'string' ? [...v.replace(/\s+/g, ' ').trim()].slice(0, 20).join('').trim() : '';
  const checkLayouts = a => (Array.isArray(a) ? a : []).map(l => {
    const balls = checkBalls(l?.balls), name = cleanName(l?.name);
    return balls && name && num(l.at, 0, 8.64e15) ? { name, balls, need3: l.need3 === true, at: l.at } : null;
  }).filter(Boolean).slice(0, MAXLAYOUTS);

  globalThis.FourBall = { opening, seat, judge, advance, plan, ways, LEVELS, TARGETS, KEEP, HINTS, checkGame, checkSetup, record, tally, checkLog, checkLayouts, cleanName, MAXLAYOUTS };
}
