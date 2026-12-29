// 당구 물리 엔진 (4구 중대 기준). 화면과 분리되어 있어 node로 테스트할 수 있습니다.
// 좌표: x 오른쪽, y 위쪽, z 천에서 위로. 길이 m, 시간 s, 각속도 rad/s. 질량은 약분되어 쓰지 않습니다.
{
  const P = {
    L: 2.54, W: 1.27,     // 중대 경기면
    R: 0.03275,           // 공 반지름 (지름 65.5mm)
    g: 9.81,
    muSlide: 0.2,         // 미끄러질 때 천 마찰
    muRoll: 0.007,        // 구를 때 저항
    spinDecay: 10,        // 옆회전이 초당 줄어드는 양 (rad/s²)
    eBall: 0.95,          // 공끼리 반발
    eCushion: 0.98, eCushionDrop: 0.03, // 쿠션 반발: 빠를수록 약해짐
    muCushion: 0.4,       // 쿠션 고무와 공의 마찰
    cushionSin: 0.27,     // 쿠션 날이 공 중심보다 높은 정도 (높이/반지름)
  };
  const STEP = 0.001, SAMPLE = 0.008, MAXT = 40;
  const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // Math.hypot은 이 계산에서 가장 느린 부분이었다

  // 천 위에서 dt만큼 진행. 접점이 미끄러지면 마찰이 속도와 회전을 함께 바꾼다.
  function move(b, dt) {
    const R = P.R;
    let ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u = hyp(ux, uy);
    const ox = b.vx, oy = b.vy;
    const f = P.muSlide * P.g * dt;
    if (u > 3.5 * f) {
      ux /= u; uy /= u;
      b.vx -= f * ux; b.vy -= f * uy;
      const k = 2.5 * f / R;
      b.wx -= k * uy; b.wy += k * ux;
      b.sliding = true;
    } else {
      // 구름 상태로 전환(또는 유지)
      b.vx -= ux * 2 / 7; b.vy -= uy * 2 / 7;
      const v = hyp(b.vx, b.vy), d = P.muRoll * P.g * dt;
      if (v <= d) b.vx = b.vy = 0;
      else { b.vx -= b.vx / v * d; b.vy -= b.vy / v * d; }
      b.wx = -b.vy / R; b.wy = b.vx / R;
      b.sliding = false;
    }
    const s = P.spinDecay * dt;
    b.wz = Math.abs(b.wz) <= s ? 0 : b.wz - Math.sign(b.wz) * s;
    b.x += (ox + b.vx) / 2 * dt; b.y += (oy + b.vy) / 2 * dt;
  }

  // 공끼리 충돌: 중심선 방향 반발 + 접점 마찰(회전 전달, 던짐)
  function hitBall(p, q, nx, ny) {
    const R = P.R;
    // 접점 속도 v + w×r, r = ±R·n
    const c = (b, s) => [b.vx - s * R * b.wz * ny, b.vy + s * R * b.wz * nx, s * R * (b.wx * ny - b.wy * nx)];
    const a = c(p, 1), d = c(q, -1);
    const rx = a[0] - d[0], ry = a[1] - d[1], rz = a[2] - d[2];
    const vn = rx * nx + ry * ny;
    const Jn = (1 + P.eBall) * vn / 2;
    const tx = rx - vn * nx, ty = ry - vn * ny, t = hyp(tx, ty, rz);
    let Jx = Jn * nx, Jy = Jn * ny, Jz = 0;
    if (t > 1e-9) {
      const mu = 0.00995 + 0.108 * Math.exp(-1.088 * t); // 빠르게 비빌수록 마찰이 작다
      const Jt = Math.min(mu * Jn, t / 7) / t;
      Jx += Jt * tx; Jy += Jt * ty; Jz = Jt * rz;
    }
    p.vx -= Jx; p.vy -= Jy; q.vx += Jx; q.vy += Jy;
    const k = 2.5 / R; // R/I = 5/(2R)
    const wx = k * ny * Jz, wy = -k * nx * Jz, wz = k * (nx * Jy - ny * Jx);
    for (const b of [p, q]) { b.wx -= wx; b.wy -= wy; b.wz -= wz; }
  }

  // 쿠션 충돌: 공 중심보다 조금 높은 곳에 닿는 고무 날과의 반발 + 마찰
  function hitCushion(b, nx, ny) {
    const R = P.R, s = P.cushionSin, c = Math.sqrt(1 - s * s);
    const Nx = nx * c, Ny = ny * c, Nz = s;
    const vx = b.vx + R * (b.wy * Nz - b.wz * Ny);
    const vy = b.vy + R * (b.wz * Nx - b.wx * Nz);
    const vz = R * (b.wx * Ny - b.wy * Nx);
    const vn = b.vx * Nx + b.vy * Ny;
    const e = Math.max(0.5, P.eCushion - P.eCushionDrop * (b.vx * nx + b.vy * ny));
    const Jn = (1 + e) * vn;
    const tx = vx - vn * Nx, ty = vy - vn * Ny, tz = vz - vn * Nz, t = hyp(tx, ty, tz);
    const Jt = t > 1e-9 ? Math.min(P.muCushion * Jn, 2 * t / 7) / t : 0;
    const Jx = -Jn * Nx - Jt * tx, Jy = -Jn * Ny - Jt * ty, Jz = -Jn * Nz - Jt * tz;
    b.vx += Jx; b.vy += Jy;
    const k = 2.5 / R;
    b.wx += k * (Ny * Jz - Nz * Jy);
    b.wy += k * (Nz * Jx - Nx * Jz);
    b.wz += k * (Nx * Jy - Ny * Jx);
  }

  // 수평 큐로 친 직후 상태. side/up은 반지름에 대한 비율(오른쪽·위가 +)
  function strike(b, shot) {
    const dx = Math.cos(shot.phi), dy = Math.sin(shot.phi), k = 2.5 * shot.speed / P.R;
    b.vx = shot.speed * dx; b.vy = shot.speed * dy;
    b.wx = -k * shot.up * dy; b.wy = k * shot.up * dx; b.wz = k * shot.side;
  }

  const RAILS = [
    ['right', 1, 0, b => b.x - (P.L - P.R)], ['left', -1, 0, b => P.R - b.x],
    ['top', 0, 1, b => b.y - (P.W - P.R)], ['bottom', 0, -1, b => P.R - b.y],
  ];

  // balls: [[x,y], ...] (0번이 내 공). 결과는 시간별 위치 전체와 사건 목록.
  // enough(events, 공들)가 참이 되면 거기서 멈춘다. light면 위치는 남기지 않고 사건만 남겨 가볍다. DT는 계산 간격
  function simulate(balls, shot, { maxT = MAXT, enough, light = false, DT = STEP } = {}) {
    const B = balls.map(([x, y]) => ({ x, y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, sliding: false, last: null, cushions: 0 }));
    const frames = [], events = [], X = P.L - P.R, Y = P.W - P.R;
    let t = 0;
    const record = at => {
      const T = Math.max(at, frames.length ? frames[frames.length - 1].t : 0);
      if (light) frames[0] = { t: T }; else frames.push({ t: T, b: B.map(b => [b.x, b.y, b.wx, b.wy, b.wz]) });
      return T;
    };
    const dir = (b, min = 0.03) => hyp(b.vx, b.vy) > min ? Math.atan2(b.vy, b.vx) : null;
    // 사건 뒤 휘는 구간이 끝난(또는 다음 사건 직전) 방향을 그 사건의 '나간 방향'으로 남긴다
    const settle = i => { const b = B[i]; if (b.last) { b.last.out[i] = dir(b, 0.1); b.last = null; // 거의 선 공은 방향 없음
     } };
    const roll = b => { const v = hyp(b.vx, b.vy); return v < 1e-6 ? 0 : P.R * (b.wy * b.vx - b.wx * b.vy) / (v * v); };

    strike(B[0], shot);
    record(0);
    let next = SAMPLE;
    while (t < maxT) {
      t += DT;
      for (const b of B) if (b.vx || b.vy || b.wx || b.wy || b.wz) move(b, DT);
      for (let i = 0; i < B.length; i++) { const b = B[i]; if (b.last && !b.sliding && t - b.last.t > 2 * DT) settle(i); }

      for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
        const p = B[i], q = B[j];
        let dx = q.x - p.x, dy = q.y - p.y;
        const D = 2 * P.R, d2 = dx * dx + dy * dy;
        if (d2 >= D * D) continue;
        const rx = p.vx - q.vx, ry = p.vy - q.vy, ap = rx * dx + ry * dy;
        if (ap <= 0) continue;
        // 정확히 닿은 순간으로 되감기
        const A = rx * rx + ry * ry;
        const back = Math.min(DT, (-ap + Math.sqrt(ap * ap + A * (D * D - d2))) / A);
        for (const b of [p, q]) { b.x -= b.vx * back; b.y -= b.vy * back; }
        dx = q.x - p.x; dy = q.y - p.y;
        const d = hyp(dx, dy); dx /= d; dy /= d;
        settle(i); settle(j);
        const ev = { type: 'ball', hit: (p.vx - q.vx) * dx + (p.vy - q.vy) * dy, balls: [i, j], at: [[p.x, p.y], [q.x, q.y]], in: { [i]: dir(p), [j]: dir(q) }, out: {}, roll: roll(p), speed: hyp(p.vx, p.vy) };
        // 진행선이 상대 중심에서 벗어난 정도 (공 지름 단위, + = 목적구 오른쪽). 두께 = 1 - |offset|
        const v = hyp(p.vx, p.vy);
        ev.offset = v > 1e-6 ? (p.vx * dy - p.vy * dx) / v : 0;
        ev.t = record(t - back);
        hitBall(p, q, dx, dy);
        p.last = q.last = ev; events.push(ev);
        for (const b of [p, q]) { b.x += b.vx * back; b.y += b.vy * back; }
      }

      for (let i = 0; i < B.length; i++) {
        const b = B[i]; if (b.x < X && b.x > P.R && b.y < Y && b.y > P.R) continue;
        for (const [rail, nx, ny, depth] of RAILS) {
          const over = depth(b), vn = b.vx * nx + b.vy * ny;
          if (over < 0 || vn <= 0) continue;
          const back = Math.min(DT, over / vn);
          b.x -= b.vx * back; b.y -= b.vy * back;
          settle(i);
          const ev = { type: 'cushion', hit: vn, ball: i, rail, n: ++b.cushions, at: [[b.x, b.y]], in: { [i]: dir(b) }, out: {},
            run: -b.wz * P.R * (nx * b.vy - ny * b.vx) / (b.vx * b.vx + b.vy * b.vy) }; // + 순회전, - 역회전
          ev.t = record(t - back);
          hitCushion(b, nx, ny);
          b.last = ev; events.push(ev);
          b.x += b.vx * back; b.y += b.vy * back;
        }
      }

      if (t >= next) { record(t); next += SAMPLE; if (enough && enough(events, B)) break; }
      let still = true; for (const b of B) if (b.vx || b.vy || b.sliding) { still = false; break; }
      if (still) break;
    }
    B.forEach((b, i) => settle(i));
    record(t);
    return { frames, events, duration: frames[frames.length - 1].t, end: B.map(b => [b.x, b.y]) };
  }

  // 두 방향의 차이를 0~180도로
  const angleBetween = (a, b) => a == null || b == null ? null
    : Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI;

  // k = 겨냥선이 목적구 중심에서 벗어난 정도 (오른쪽 +, 공 지름 단위). 두께 = 1 - |k|
  function aimFor(cue, target, k) {
    const dx = target[0] - cue[0], dy = target[1] - cue[1];
    return Math.atan2(dy, dx) - Math.asin(Math.max(-1, Math.min(1, 2 * P.R * k / hyp(dx, dy))));
  }
  // aimFor의 역. 목적구가 뒤쪽이면 null
  function offsetFor(cue, target, phi) {
    const dx = target[0] - cue[0], dy = target[1] - cue[1], c = Math.cos(phi), s = Math.sin(phi);
    return dx * c + dy * s <= 0 ? null : (c * dy - s * dx) / (2 * P.R);
  }

  // 내 공의 흐름 요약. 공 번호: 0 내 공, 1·2 빨간 공, 3 상대 공
  // 4구 규칙: 빨간 공 두 개를 모두 맞히면 득점, 상대 공을 건드리면 파울
  function cueStory(events) {
    const seq = [], seen = new Set();
    let cushions = 0;
    for (const e of events) {
      if (e.type === 'cushion' && e.ball === 0) seq.push({ kind: 'cushion', n: ++cushions, e });
      if (e.type === 'ball' && e.balls[0] === 0) { seen.add(e.balls[1]); seq.push({ kind: 'ball', ball: e.balls[1], e }); }
    }
    const foul = seen.has(3);
    return { seq, foul, hits: seen.size, scored: seen.has(1) && seen.has(2) && !foul };
  }

  // 시각 t의 공 상태 [x, y, wx, wy, wz]
  function frameAt(r, t) {
    const f = r.frames; let a = 0, b = f.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; f[m].t <= t ? a = m : b = m; }
    const p = f[a], q = f[b], u = q.t > p.t ? Math.max(0, Math.min(1, (t - p.t) / (q.t - p.t))) : 1;
    return p.b.map((s, i) => s.map((v, j) => v + (q.b[i][j] - v) * u));
  }
  // 공 점무늬의 자세. turn(sim, t)는 t까지 굴린 자세를 돌려준다 (되감으면 처음부터)
  function newPose(n = 4) {
    const pose = { t: 0, b: Array.from({ length: n }, () => [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) };
    pose.turn = (sim, t) => {
      if (t < pose.t) return newPose(n).turn(sim, t);
      if (t === pose.t) return pose;
      for (const f of sim.frames) {
        if (f.t <= pose.t) continue; if (f.t > t) break;
        const dt = f.t - pose.t; pose.t = f.t;
        f.b.forEach((b, i) => {
          const w = hyp(b[2], b[3], b[4]); if (w < 1e-6) return;
          const x = b[2] / w, y = b[3] / w, z = b[4] / w, c = Math.cos(w * dt), s = Math.sin(w * dt);
          pose.b[i] = pose.b[i].map(([a, d, e]) => {
            const k = (x * a + y * d + z * e) * (1 - c);
            return [a * c + (y * e - z * d) * s + x * k, d * c + (z * a - x * e) * s + y * k, e * c + (x * d - y * a) * s + z * k];
          });
        });
      }
      return pose;
    };
    return pose;
  }

  globalThis.Billiards = { P, simulate, aimFor, offsetFor, angleBetween, cueStory, frameAt, newPose };
}
