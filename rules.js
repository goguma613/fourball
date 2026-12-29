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
  function trial(balls, shot) {
    const seen = new Set();
    let upto = 0;
    const enough = ev => { for (; upto < ev.length; upto++) { const e = ev[upto]; if (e.type === 'ball' && e.balls[0] === 0) seen.add(e.balls[1]); } return seen.has(3) || (seen.has(1) && seen.has(2)); };
    return cueStory(simulate(balls, shot, 9, enough).events);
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

  // 이 배치에서 득점하는 길을 쉬운 것(조금 빗나가도 맞는 것)부터 최대 3개. plan처럼 나눠 돌리는 제너레이터
  const TIPS = [[0, 0], [0, .3], [0, .3], [0, -.35], [.3, .15], [-.3, .15], [.35, 0], [-.35, 0]]; // 오른쪽, 위
  function* ways(balls, need3 = false, tries = 360) {
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, best = new Map(); // 같은 배치면 같은 답
    for (let i = 0; i < tries; i++) {
      const [side, up] = TIPS[Math.floor(rnd() * TIPS.length)], low = need3 ? 2.5 : 1.5, bank = rnd() < (need3 ? .3 : .12);
      const shot = { phi: bank ? (rnd() * 2 - 1) * Math.PI : aimFor(balls[0], balls[1 + i % 2], (rnd() * 2 - 1) * .92), speed: Math.round((low + rnd() * 3.2) * 10) / 10, side, up };
      const story = trial(balls, shot); yield;
      if (!scores(story, need3)) continue;
      if (cueStory(simulate(balls, shot).events).foul) continue; // 득점한 뒤 끝까지 굴러 상대 공을 건드리면 파울
      // 첫 공의 어느 쪽을 맞혀 쿠션을 몇 번 거치는지가 같으면 같은 길로 본다
      const names = [], reds = new Set(); let half = '';
      for (const s of story.seq) { if (s.kind === 'ball') { if (!reds.size) half = s.e.offset > 0 ? 'R' : 'L'; reds.add(s.ball); names.push(s.ball); } else names.push('c'); if (reds.size === 2) break; }
      const key = half + names.join(''), old = best.get(key) ?? { safe: -1, seen: 0 }; let safe = 0;
      if (++old.seen > 3) continue; // 같은 길은 세 번까지만 견줘 본다
      for (const [d, v] of [[-1.2, 1], [-.8, 1], [-.4, 1], [.4, 1], [.8, 1], [1.2, 1], [0, .85], [0, 1.15]]) { if (scores(trial(balls, { ...shot, phi: shot.phi + d * Math.PI / 180, speed: shot.speed * v }), need3)) safe++; yield; }
      if (safe > old.safe) { old.safe = safe; old.shot = shot; }
      best.set(key, old);
      if ([...best.values()].filter(w => w.safe >= 5).length >= 3) break; // 쉬운 길 셋이면 충분하다
    }
    return [...best.values()].sort((a, b) => b.safe - a.safe).slice(0, 3).map(w => w.shot);
  }

  const inside = b => [Math.min(P.L - P.R, Math.max(P.R, b[0])), Math.min(P.W - P.R, Math.max(P.R, b[1]))];
  // 샷 하나가 끝난 뒤의 시합. 치는 순간 계산해 저장하므로, 공이 구르는 중에 새로고침해도 샷을 무를 수 없다
  function advance(G, sim) {
    const r = judge(sim.events, G.scores[G.turn], G.cfg), next = JSON.parse(JSON.stringify(G)), st = next.stat[G.turn];
    next.balls = seat(sim.end.map(inside), G.turn);
    next.scores[G.turn] += r.delta; next.over = r.win;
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
    return {
      G: { cfg: { foe: c.foe, target: c.target, finish, aid: c.aid !== false }, balls, scores: [...g.scores], turn: g.turn, run: g.run, stat: g.stat.map(({ inn, best, pts }) => ({ inn, best, pts })), over },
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

  globalThis.FourBall = { opening, seat, judge, advance, plan, ways, LEVELS, TARGETS, KEEP, checkGame, checkSetup, record, tally, checkLog, checkLayouts, cleanName, MAXLAYOUTS };
}
