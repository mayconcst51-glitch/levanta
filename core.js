/* Motor do levantamento: geometria, conferência de medidas e DXF.
   Sem dependência de tela, para rodar no navegador, em app nativo e nos testes.

   Modelo: toda parede está sobre uma "linha" (eixo). Linha de axis 'x' = parede vertical em x=pos.
   Cada medida é uma diferença entre duas linhas. As linhas são vértices de um grafo e as
   medidas são arestas: grafo desconexo = falta medida; ciclo que não soma zero = não fecha. */
(function (root, f) {
  if (typeof module === 'object' && module.exports) module.exports = f();
  else root.Core = f();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const other = a => (a === 'x' ? 'y' : 'x');
  const clone = o => JSON.parse(JSON.stringify(o));
  const EPS = 1e-6;

  function newProject(name) {
    return { v: 1, id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name || 'Novo levantamento',
      addr: '', notes: '', created: Date.now(), updated: Date.now(), tDef: 0.15, ceil: 2.8, tol: 0.02, unit: 'm', scale: 50,
      next: 1, lines: {}, walls: [], meas: [], ops: [], labels: [] };
  }
  const nid = (P, k) => k + P.next++;
  const pos = (P, id) => P.lines[id].pos;
  const hasWall = (P, id) => P.walls.some(w => w.line === id);
  const sorted = (P, axis) => Object.keys(P.lines).filter(i => P.lines[i].axis === axis)
    .sort((a, b) => pos(P, a) - pos(P, b) || (a < b ? -1 : 1));

  /* Existe parede sobre `line` que toca a linha perpendicular `at`? */
  function wallAt(P, line, at) {
    const c = pos(P, at);
    return P.walls.some(w => w.line === line && (w.a === at || w.b === at || (pos(P, w.a) < c && c < pos(P, w.b))));
  }

  /* ---------- Topologia: cômodos e lados mensuráveis ---------- */
  function topology(P) {
    const L = { x: sorted(P, 'x'), y: sorted(P, 'y') }, ix = {};
    for (const a of ['x', 'y']) L[a].forEach((id, i) => (ix[id] = i));
    const nx = L.x.length, ny = L.y.length;
    const W = { x: L.x.map(() => []), y: L.y.map(() => []) };
    for (const w of P.walls) {
      const ax = P.lines[w.line].axis;
      for (let c = ix[w.a] + 1; c <= ix[w.b]; c++) W[ax][ix[w.line]][c] = w.id;
    }
    const reg = Array.from({ length: nx + 1 }, () => new Array(ny + 1).fill(-1));
    let n = 0;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      if (reg[i][j] >= 0) continue;
      const st = [[i, j]]; reg[i][j] = n;
      const go = (a, b) => { if (reg[a][b] < 0) { reg[a][b] = n; st.push([a, b]); } };
      while (st.length) {
        const [a, b] = st.pop();
        if (a > 0 && !W.x[a - 1][b]) go(a - 1, b);
        if (a < nx && !W.x[a][b]) go(a + 1, b);
        if (b > 0 && !W.y[b - 1][a]) go(a, b - 1);
        if (b < ny && !W.y[b][a]) go(a, b + 1);
      }
      n++;
    }
    const runs = [];
    for (const ax of ['x', 'y']) {
      const oax = other(ax), N = L[oax].length;
      for (let i = 0; i < L[ax].length; i++) for (const side of [-1, 1]) {
        const cs = side < 0 ? i : i + 1, co = side < 0 ? i + 1 : i;
        let start = -1;
        for (let c = 1; c <= N; c++) {
          if (!W[ax][i][c]) continue;
          if (start < 0) start = c;
          const v = c;
          if (W[ax][i][c + 1] && !W[oax][v][cs]) continue;
          const end = (vi) => (W[oax][vi][cs] ? -1 : W[oax][vi][co] ? 1 : 0);
          const p = L[oax][start - 1], q = L[oax][v], line = L[ax][i];
          runs.push({ key: [line, side, p, q].join('|'), axis: oax, line, side, p, q, sp: end(start - 1), sq: end(v),
            region: ax === 'x' ? reg[cs][start] : reg[start][cs], wall: W[ax][i][c] });
          start = -1;
        }
      }
    }
    const X = i => pos(P, L.x[i]), Y = j => pos(P, L.y[j]);
    const rooms = [];
    const outer = reg[0][0];
    for (let r = 0; r < n; r++) {
      if (r === outer) continue;
      let area = 0, best = null, bb = [1e9, 1e9, -1e9, -1e9];
      for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) if (reg[i][j] === r) {
        const w = X(i) - X(i - 1), h = Y(j) - Y(j - 1);
        area += w * h;
        if (!best || w * h > best.a) best = { a: w * h, x: (X(i) + X(i - 1)) / 2, y: (Y(j) + Y(j - 1)) / 2 };
        bb = [Math.min(bb[0], X(i - 1)), Math.min(bb[1], Y(j - 1)), Math.max(bb[2], X(i)), Math.max(bb[3], Y(j))];
      }
      if (!best) continue;
      const tx = i => P.lines[L.x[i]].t / 2, ty = j => P.lines[L.y[j]].t / 2;
      for (let i = 1; i < nx; i++) for (let j = 1; j < ny; j++) if (reg[i][j] === r) {
        const w = X(i) - X(i - 1), h = Y(j) - Y(j - 1);
        if (W.x[i - 1][j]) area -= h * tx(i - 1);
        if (W.x[i][j]) area -= h * tx(i);
        if (W.y[j - 1][i]) area -= w * ty(j - 1);
        if (W.y[j][i]) area -= w * ty(j);
        for (const a of [i - 1, i]) for (const b of [j - 1, j]) if (W.x[a][j] && W.y[b][i]) area += tx(a) * ty(b);
      }
      /* Quina saliente: canto formado por só duas paredes, visto pelo lado de fora do "L". */
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
        const up = W.x[a][b], dn = W.x[a][b + 1], lf = W.y[b][a], rt = W.y[b][a + 1];
        if (!!up + !!dn === 1 && !!lf + !!rt === 1) {
          const ci = lf ? a + 1 : a, cj = up ? b + 1 : b;
          if (reg[ci][cj] === r) area -= tx(a) * ty(b);
        }
      }
      let cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
      const inC = regionAt(cx, cy);
      if (inC !== r) { cx = best.x; cy = best.y; }
      rooms.push({ r, area, cx, cy, bb, keys: runs.filter(u => u.region === r).map(u => u.key) });
    }
    function regionAt(x, y) {
      let i = 0, j = 0;
      while (i < nx && X(i) < x) i++;
      while (j < ny && Y(j) < y) j++;
      return reg[i][j];
    }
    return { runs, rooms, outer, regionAt };
  }
  const signature = P => topology(P).runs.map(r => r.key).sort().join(';');

  /* ---------- Medidas ---------- */
  const half = (P, s, id) => (s * P.lines[id].t) / 2;
  /* Distância entre eixos equivalente a uma medida feita com a trena. */
  const axisDist = (P, m) => (m.mode === 'axis' ? m.val : m.val - half(P, m.sp, m.p) - half(P, m.sq, m.q));
  const runLength = (P, r, mode) => pos(P, r.q) - pos(P, r.p) + (mode === 'axis' ? 0 : half(P, r.sp, r.p) + half(P, r.sq, r.q));

  function solve(P) {
    for (const axis of ['x', 'y']) {
      const ids = sorted(P, axis), n = ids.length;
      if (n < 2) continue;
      const ix = {}; ids.forEach((d, i) => (ix[d] = i));
      const A = ids.map(() => new Array(n).fill(0)), B = new Array(n).fill(0);
      const add = (p, q, d, w) => { A[p][p] += w; A[q][q] += w; A[p][q] -= w; A[q][p] -= w; B[q] += w * d; B[p] -= w * d; };
      for (const m of P.meas) if (m.axis === axis) add(ix[m.p], ix[m.q], axisDist(P, m), 1);
      /* Molas fracas mantêm o croqui no lugar onde ainda não há medida. */
      for (let i = 1; i < n; i++) add(i - 1, i, pos(P, ids[i]) - pos(P, ids[i - 1]), 1e-7);
      A[0][0] += 1; B[0] += pos(P, ids[0]);
      for (let c = 0; c < n; c++) {
        let pv = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r;
        [A[c], A[pv]] = [A[pv], A[c]]; [B[c], B[pv]] = [B[pv], B[c]];
        for (let r = c + 1; r < n; r++) {
          const f = A[r][c] / A[c][c];
          if (!f) continue;
          for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
          B[r] -= f * B[c];
        }
      }
      const S = new Array(n);
      for (let r = n - 1; r >= 0; r--) {
        let s = B[r];
        for (let k = r + 1; k < n; k++) s -= A[r][k] * S[k];
        S[r] = s / A[r][r];
      }
      ids.forEach((d, i) => (P.lines[d].pos = S[i]));
    }
  }

  function unionFind(ids) {
    const p = {}; ids.forEach(i => (p[i] = i));
    const find = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; };
    return { find, join(a, b) { a = find(a); b = find(b); if (a === b) return false; p[a] = b; return true; },
      count: () => ids.filter(i => find(i) === i).length };
  }

  function analyze(P, T) {
    T = T || topology(P);
    const uf = unionFind(Object.keys(P.lines)), adj = {}, conflicts = [];
    let maxGap = 0;
    for (const m of P.meas) {
      const d = axisDist(P, m);
      if (!uf.join(m.p, m.q)) {
        const prev = { [m.p]: null }, Q = [m.p];
        while (Q.length && !(m.q in prev)) {
          const c = Q.shift();
          for (const e of adj[c] || []) if (!(e.to in prev)) { prev[e.to] = { from: c, e }; Q.push(e.to); }
        }
        let sum = 0; const path = [];
        for (let c = m.q; prev[c]; c = prev[c].from) { sum += prev[c].e.d; path.unshift(prev[c].e.m); }
        const gap = d - sum;
        maxGap = Math.max(maxGap, Math.abs(gap));
        if (Math.abs(gap) > P.tol + EPS) conflicts.push({ m, path, gap });
      }
      (adj[m.p] = adj[m.p] || []).push({ to: m.q, d, m });
      (adj[m.q] = adj[m.q] || []).push({ to: m.p, d: -d, m });
    }
    const byKey = {}; P.meas.forEach(m => (byKey[m.key] = m));
    const state = {};
    for (const r of T.runs) state[r.key] = byKey[r.key] ? 'measured' : uf.find(r.p) === uf.find(r.q) ? 'derived' : 'missing';
    const stairBad = (P.stairs || []).filter(s => !stairFits(P, s));
    const sq = squareness(P, T, uf), skew = sq.rooms.filter(o => ['skew', 'off1', 'sides'].includes(o.state));
    const missing = [];
    const order = T.runs.slice().sort((a, b) => (a.region === T.outer) - (b.region === T.outer) || a.region - b.region);
    for (const r of order) if (uf.join(r.p, r.q)) missing.push(r);
    const axes = new Set(Object.values(P.lines).map(l => l.axis)).size;
    const loose = Math.max(0, uf.count() - axes);
    const opsPending = P.ops.filter(o => !o.ok);
    const bad = new Set(); conflicts.forEach(c => { bad.add(c.m.key); c.path.forEach(m => bad.add(m.key)); });
    return { state, byKey, missing, conflicts, bad, loose, opsPending, maxGap, square: sq.rooms, staleDiags: sq.stale, skew, stairBad,
      done: P.walls.length > 0 && !missing.length && !conflicts.length && !loose && !opsPending.length && !skew.length && !stairBad.length };
  }

  /* ---------- Diagonais e esquadro ----------
     A diagonal não muda o desenho, que é sempre a 90°: ela só confere se o cômodo real também é.
     Cada canto é { x, y, sx, sy }: as duas linhas e o lado da face interna em cada uma. */
  const cornerKey = c => [c.x, c.y, c.sx, c.sy].join(',');
  const cornerPt = (P, c) => [pos(P, c.x) + half(P, c.sx, c.x), pos(P, c.y) + half(P, c.sy, c.y)];
  function crossesWall(P, p, q) {
    const d = [q[0] - p[0], q[1] - p[1]], e = 1e-3;
    return P.walls.some(w => {
      const l = P.lines[w.line], h = l.t / 2 - e, s = [faceOf(P, w, w.a, -1) + e, faceOf(P, w, w.b, 1) - e], c = [l.pos - h, l.pos + h];
      const B = l.axis === 'x' ? [c, s] : [s, c];
      let t0 = 0, t1 = 1;
      for (const k of [0, 1]) {
        if (Math.abs(d[k]) < 1e-12) { if (p[k] <= B[k][0] || p[k] >= B[k][1]) return false; continue; }
        const u = (B[k][0] - p[k]) / d[k], v = (B[k][1] - p[k]) / d[k];
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      }
      return t1 - t0 > 1e-9;
    });
  }
  /* As duas diagonais de um cômodo (0 = desce para a direita, 1 = sobe). Em cômodo recortado, a mais longa em linha livre. */
  function roomDiagonals(P, T, room) {
    const seen = {}, runs = T.runs.filter(r => r.region === room.r), out = [null, null];
    for (const r of runs) for (const [id, s, dir] of [[r.p, r.sp, 1], [r.q, r.sq, -1]]) if (s === -1) {
      const c = r.axis === 'x' ? { x: id, y: r.line, sx: dir, sy: r.side } : { x: r.line, y: id, sx: r.side, sy: dir };
      seen[cornerKey(c)] = c;
    }
    const cs = Object.values(seen), rect = cs.length === 4 && runs.length === 4, saved = {}, all = [];
    for (const m of P.diags || []) saved[cornerKey(m.a) + '|' + cornerKey(m.b)] = m;
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) {
      let a = cs[i], b = cs[j], p = cornerPt(P, a), q = cornerPt(P, b);
      if (p[0] > q[0]) { [a, b] = [b, a]; [p, q] = [q, p]; }
      const w = q[0] - p[0], h = Math.abs(q[1] - p[1]);
      if (w < 0.3 || h < 0.3 || crossesWall(P, p, q)) continue;
      const m = saved[cornerKey(a) + '|' + cornerKey(b)];
      all.push({ slot: q[1] > p[1] ? 0 : 1, a, b, p, q, w, h, len: Math.hypot(w, h), id: m && m.id, val: m ? m.val : null });
    }
    for (const d of all) { const c = out[d.slot]; if (!c || (d.val != null) > (c.val != null) || ((d.val != null) === (c.val != null) && d.len > c.len + EPS)) out[d.slot] = d; }
    return { rect, d: out, ids: all.filter(d => d.id).map(d => d.id) };
  }
  /* state: none (sem diagonal) | wait (não dá para concluir) | one (uma bate) | ok | off1 (uma não bate) | skew (fora de esquadro) | sides (iguais entre si, mas não com os lados) */
  function squareness(P, T, uf) {
    const known = d => uf.find(d.a.x) === uf.find(d.b.x) && uf.find(d.a.y) === uf.find(d.b.y), used = new Set();
    const rooms = T.rooms.map(room => {
      const R = roomDiagonals(P, T, room), M = R.d.filter(d => d && d.val != null), over = v => Math.abs(v) > P.tol + EPS;
      R.ids.forEach(i => used.add(i)); R.d.forEach(d => { if (d) { d.known = known(d); d.diff = d.val == null ? null : d.val - d.len; } });
      const o = { r: room.r, rect: R.rect, d: R.d, count: M.length, state: 'none', gap: 0, angle: null };
      if (!M.length) return o;
      const kn = M.every(d => d.known), dev = s => (Math.abs(s) < 1 ? Math.abs((Math.asin(s) * 180) / Math.PI) : null);
      if (M.length === 2 && (R.rect || kn)) {
        o.gap = R.rect ? M[0].val - M[1].val : M[0].diff - M[1].diff;
        if (over(o.gap)) { o.state = 'skew'; if (R.rect && kn) o.angle = dev((M[0].val ** 2 - M[1].val ** 2) / (4 * M[0].w * M[0].h)); }
        else if (!kn) o.state = 'wait';
        else { o.gap = (M[0].diff + M[1].diff) / 2; o.state = over(o.gap) ? 'sides' : 'ok'; }
      } else if (M.length === 1 && kn) {
        const d = M[0]; o.gap = d.diff; o.state = over(d.diff) ? 'off1' : 'one';
        if (o.state === 'off1' && R.rect) o.angle = dev((d.val ** 2 - d.w ** 2 - d.h ** 2) / (2 * d.w * d.h));
      } else o.state = 'wait';
      return o;
    });
    return { rooms, stale: (P.diags || []).filter(m => !used.has(m.id)) };
  }
  function setDiagonal(P0, d, val) {
    if (!(val > 0) || val > 500) return { ok: false, msg: 'Digite uma medida maior que zero.' };
    if (d.known && (val <= Math.abs(d.w - d.h) + EPS || val >= d.w + d.h - EPS || Math.abs(val - d.len) > 0.25 * d.len))
      return { ok: false, msg: 'Essa diagonal não combina com os lados do cômodo. Confira o valor e os cantos.' };
    const P = clone(P0); P.diags = (P.diags || []).filter(m => m.id !== d.id);
    P.diags.push({ id: nid(P, 'd'), a: d.a, b: d.b, val });
    return { ok: true, P };
  }
  function removeDiagonal(P0, id) { const P = clone(P0); P.diags = (P.diags || []).filter(m => m.id !== id); return P; }

  function setMeasure(P0, run, val, mode) {
    if (!(val > 0) || val > 500) return { ok: false, msg: 'Digite uma medida maior que zero.' };
    const P = clone(P0), before = signature(P);
    const m = { id: nid(P, 'm'), key: run.key, axis: run.axis, p: run.p, q: run.q, sp: run.sp, sq: run.sq, mode: mode || 'face', val };
    if (!P.meas.length) {
      const cur = pos(P, run.q) - pos(P, run.p), k = axisDist(P, m) / cur;
      if (k > 0) for (const l of Object.values(P.lines)) l.pos *= k;
    }
    const i = P.meas.findIndex(e => e.key === run.key);
    if (i >= 0) P.meas[i] = m; else P.meas.push(m);
    solve(P);
    if (signature(P) !== before || !orderOk(P))
      return { ok: false, msg: 'Com essa medida, uma parede passaria por cima de outra. Confira este valor e os vizinhos.' };
    return { ok: true, P };
  }
  const orderOk = P => P.walls.every(w => pos(P, w.b) - pos(P, w.a) > 0.01) && topology(P).runs.every(r => runLength(P, r) > 0);
  function removeMeasure(P0, key) { const P = clone(P0); P.meas = P.meas.filter(m => m.key !== key); solve(P); return P; }
  function setThickness(P0, line, t) {
    const P = clone(P0), before = signature(P); P.lines[line].t = t; solve(P);
    return signature(P) === before && orderOk(P) ? { ok: true, P } : { ok: false, msg: 'Essa espessura não cabe no desenho.' };
  }

  /* ---------- Croqui: do risco do dedo às paredes ---------- */
  function rdp(pts, eps) {
    if (pts.length < 3) return pts.slice();
    const [a, b] = [pts[0], pts[pts.length - 1]], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    let m = 0, k = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = L < 1e-9 ? Math.hypot(pts[i].x - a.x, pts[i].y - a.y) : Math.abs((pts[i].x - a.x) * dy - (pts[i].y - a.y) * dx) / L;
      if (d > m) { m = d; k = i; }
    }
    if (m <= eps) return [a, b];
    return rdp(pts.slice(0, k + 1), eps).slice(0, -1).concat(rdp(pts.slice(k), eps));
  }
  function strokeToSegs(pts, snap) {
    const s = rdp(pts, snap * 0.6);
    let total = 0, G = [], diag = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      total += len;
      const r = Math.min(Math.abs(dx), Math.abs(dy)) / Math.max(Math.abs(dx), Math.abs(dy));
      if (r > 0.47 && len > 2.5 * snap) diag += len;
      const h = Math.abs(dx) >= Math.abs(dy);
      G.push({ h, c: h ? (a.y + b.y) / 2 : (a.x + b.x) / 2, s: h ? a.x : a.y, e: h ? b.x : b.y, len });
    }
    if (diag > 0.3 * total) return { diag: true, segs: [] };
    const merge = () => {
      for (let i = 1; i < G.length; i++) if (G[i].h === G[i - 1].h) {
        const a = G[i - 1], b = G[i], L = a.len + b.len;
        G.splice(i - 1, 2, { h: a.h, c: (a.c * a.len + b.c * b.len) / L, s: a.s, e: b.e, len: L }); i--;
      }
    };
    merge();
    for (;;) {
      if (G.length < 2) break;
      let k = 0; G.forEach((g, i) => { if (Math.abs(g.e - g.s) < Math.abs(G[k].e - G[k].s)) k = i; });
      if (Math.abs(G[k].e - G[k].s) >= snap) break;
      G.splice(k, 1); merge();
    }
    if (!G.length || Math.max(...G.map(g => Math.abs(g.e - g.s))) < snap) return { segs: [] };
    const a = pts[0], b = pts[pts.length - 1];
    let closed = false;
    if (G.length >= 4 && Math.hypot(a.x - b.x, a.y - b.y) < 2.5 * snap) {
      const f = G[0], l = G[G.length - 1];
      if (f.h !== l.h) closed = true;
      else if (G.length >= 5) {
        const L = f.len + l.len;
        G[0] = { h: f.h, c: (f.c * f.len + l.c * l.len) / L, s: l.s, e: f.e, len: L }; G.pop(); closed = true;
      }
    }
    return { segs: G, closed };
  }

  function replaceLine(P, from, to) {
    if (from === to) return;
    for (const w of P.walls) { if (w.a === from) w.a = to; if (w.b === from) w.b = to; if (w.line === from) w.line = to; }
    for (const m of P.meas) { if (m.p === from) m.p = to; if (m.q === from) m.q = to; }
    for (const o of P.ops) if (o.ref === from) o.ref = to;
    for (const m of P.diags || []) for (const c of [m.a, m.b]) { if (c.x === from) c.x = to; if (c.y === from) c.y = to; }
    for (const t of P.tilts || []) for (const k of ['line', 'a', 'b']) if (t[k] === from) t[k] = to;
    for (const s of P.stairs || []) for (const r of [s.x, s.y]) if (r.line === from) r.line = to;
    for (const r of P.roofs || []) for (const k of ['x0', 'x1', 'y0', 'y1']) if (r[k] === from) r[k] = to;
    delete P.lines[from];
  }

  function addStroke(P0, pts, snap) {
    const S = strokeToSegs(pts, snap);
    if (S.diag) return { ok: false, msg: 'As paredes são desenhadas a 90°: risque reto e marque a parede em “Inclinada”. Para medir a diagonal, toque no nome do cômodo.' };
    if (!S.segs.length) return { ok: false };
    const P = clone(P0), abs = P.ops.map(o => opSpan(P, o)), G = S.segs, n = G.length;
    const mk = (axis, c) => { const id = nid(P, 'l'); P.lines[id] = { axis, pos: c, t: P.tDef }; return id; };
    const made = [];
    G.forEach((g, i) => {
      const axis = g.h ? 'y' : 'x';
      const prev = i ? G[i - 1] : S.closed ? G[n - 1] : null, next = i < n - 1 ? G[i + 1] : S.closed ? G[0] : null;
      g.s = prev ? prev.c : g.s; g.e = next ? next.c : g.e;
      const lo = Math.min(g.s, g.e) - snap, hi = Math.max(g.s, g.e) + snap;
      const cand = Object.keys(P.lines).filter(id => {
        if (P.lines[id].axis !== axis || Math.abs(pos(P, id) - g.c) > snap || made.includes(id)) return false;
        return P.walls.some(w => (w.line === id && pos(P, w.a) <= hi && pos(P, w.b) >= lo) ||
          ((w.a === id || w.b === id) && pos(P, w.line) >= lo && pos(P, w.line) <= hi));
      }).sort((a, b) => hasWall(P, b) - hasWall(P, a) || Math.abs(pos(P, a) - g.c) - Math.abs(pos(P, b) - g.c));
      g.line = cand[0] || mk(axis, g.c);
      cand.slice(1).forEach(id => { if (!hasWall(P, id)) replaceLine(P, id, g.line); });
      made.push(g.line);
    });
    const endLine = (g, e) => {
      const axis = g.h ? 'x' : 'y', c = pos(P, g.line);
      const hit = P.walls.filter(w => P.lines[w.line].axis === axis && Math.abs(pos(P, w.line) - e) < 1.5 * snap &&
        pos(P, w.a) <= c + snap && pos(P, w.b) >= c - snap)
        .sort((a, b) => Math.abs(pos(P, a.line) - e) - Math.abs(pos(P, b.line) - e))[0];
      if (hit) return hit.line;
      for (const w of P.walls) if (w.line === g.line) {
        const a = pos(P, w.a), b = pos(P, w.b);
        if (e >= a - snap && e <= b + snap) return Math.abs(e - a) < Math.abs(e - b) ? w.a : w.b;
      }
      return mk(axis, e);
    };
    G.forEach((g, i) => {
      const prev = i ? G[i - 1] : S.closed ? G[n - 1] : null, next = i < n - 1 ? G[i + 1] : S.closed ? G[0] : null;
      let a = prev ? prev.line : endLine(g, g.s), b = next ? next.line : endLine(g, g.e);
      if (a === b) return;
      if (pos(P, a) > pos(P, b)) [a, b] = [b, a];
      P.walls.push({ id: nid(P, 'w'), line: g.line, a, b });
    });
    tidy(P, abs);
    return { ok: true, P };
  }

  /* Une trechos colineares, descarta linhas soltas e medidas que perderam a referência. */
  function tidy(P, abs) {
    for (let again = true; again;) {
      again = false;
      outer: for (const u of P.walls) for (const v of P.walls) {
        if (u === v || u.line !== v.line) continue;
        if (pos(P, u.a) <= pos(P, v.b) && pos(P, v.a) <= pos(P, u.b)) {
          if (pos(P, v.a) < pos(P, u.a)) u.a = v.a;
          if (pos(P, v.b) > pos(P, u.b)) u.b = v.b;
          P.ops.forEach(o => { if (o.wall === v.id) o.wall = u.id; });
          P.walls.splice(P.walls.indexOf(v), 1); again = true; break outer;
        }
      }
    }
    P.walls = P.walls.filter(w => pos(P, w.b) - pos(P, w.a) > EPS);
    const used = new Set(); P.walls.forEach(w => { used.add(w.line); used.add(w.a); used.add(w.b); });
    for (const id of Object.keys(P.lines)) if (!used.has(id)) delete P.lines[id];
    const T = topology(P), rk = {}; T.runs.forEach(r => (rk[r.key] = r));
    P.meas = P.meas.filter(m => {
      if (!P.lines[m.p] || !P.lines[m.q] || m.p === m.q) return false;
      const r = rk[m.key];
      if (r) return r.sp === m.sp && r.sq === m.sq;
      return (!m.sp || hasWall(P, m.p)) && (!m.sq || hasWall(P, m.q));
    });
    if (P.diags) P.diags = P.diags.filter(m => [m.a.x, m.a.y, m.b.x, m.b.y].every(id => P.lines[id]));
    if (P.stairs) P.stairs = P.stairs.filter(s => P.lines[s.x.line] && P.lines[s.y.line]);
    if (P.roofs) P.roofs = P.roofs.filter(r => ['x0', 'x1', 'y0', 'y1'].every(k => P.lines[r[k]]) && pos(P, r.x0) < pos(P, r.x1) && pos(P, r.y0) < pos(P, r.y1));
    if (P.tilts) P.tilts = P.tilts.filter(t => P.lines[t.line] && P.lines[t.a] && P.lines[t.b] && P.walls.some(w => w.line === t.line && pos(P, w.a) <= pos(P, t.a) + EPS && pos(P, w.b) >= pos(P, t.b) - EPS));
    P.ops = P.ops.filter((o, i) => {
      const sp = abs && abs[i];
      let w = P.walls.find(e => e.id === o.wall);
      if (sp && (!w || pos(P, w.a) > sp[0] + EPS || pos(P, w.b) < sp[1] - EPS))
        w = P.walls.find(e => e.line === sp[2] && pos(P, e.a) <= sp[0] + EPS && pos(P, e.b) >= sp[1] - EPS);
      if (!w) return false;
      o.wall = w.id;
      if (!P.lines[o.ref] || !crossings(P, w).includes(o.ref)) {
        if (!sp) return false;
        rerefAuto(P, o, w, sp[0], sp[1]); o.ok = false;
      }
      return true;
    });
  }

  function eraseSegment(P0, wallId, c) {
    const P = clone(P0), abs = P.ops.map(o => opSpan(P, o)), w = P.walls.find(e => e.id === wallId);
    const cr = crossings(P, w);
    let i = 1; while (i < cr.length - 1 && pos(P, cr[i]) < c) i++;
    P.walls = P.walls.filter(e => e !== w);
    if (cr[i - 1] !== w.a) P.walls.push({ id: nid(P, 'w'), line: w.line, a: w.a, b: cr[i - 1] });
    if (cr[i] !== w.b) P.walls.push({ id: nid(P, 'w'), line: w.line, a: cr[i], b: w.b });
    tidy(P, abs);
    return P;
  }

  /* ---------- Paredes inclinadas na obra ----------
     Só uma marca no trecho { line, a, b }: o desenho e as contas continuam a 90°. */
  function toggleTilt(P0, wallId, c) {
    const P = clone(P0), w = P.walls.find(e => e.id === wallId), [a, b] = neighbors(P, w, c, c);
    const on = (P.tilts || []).filter(t => t.line === w.line && pos(P, t.a) <= c && c <= pos(P, t.b));
    P.tilts = (P.tilts || []).filter(t => !on.includes(t));
    if (!on.length) P.tilts.push({ id: nid(P, 'i'), line: w.line, a, b });
    return { P, on: !on.length };
  }

  /* ---------- Portas, janelas e vãos ---------- */
  function crossings(P, w) {
    const ax = other(P.lines[w.line].axis), lo = pos(P, w.a), hi = pos(P, w.b);
    return sorted(P, ax).filter(id => id === w.a || id === w.b || (pos(P, id) > lo && pos(P, id) < hi && wallAt(P, id, w.line)));
  }
  const faceOf = (P, w, ref, dir) => pos(P, ref) + (wallAt(P, ref, w.line) ? (dir * P.lines[ref].t) / 2 : 0);
  function opSpan(P, o) {
    const w = P.walls.find(e => e.id === o.wall), n = faceOf(P, w, o.ref, o.dir) + o.dir * o.d, f = n + o.dir * o.w;
    return [Math.min(n, f), Math.max(n, f), w.line];
  }
  function neighbors(P, w, lo, hi) {
    const cr = crossings(P, w), mid = (lo + hi) / 2;
    let a = cr[0], b = cr[cr.length - 1];
    for (const c of cr) if (pos(P, c) <= mid) a = c;
    for (const c of cr.slice().reverse()) if (pos(P, c) > mid) b = c;
    return [a, b];
  }
  function rerefAuto(P, o, w, lo, hi) {
    const [a, b] = neighbors(P, w, lo, hi), da = lo - faceOf(P, w, a, 1), db = faceOf(P, w, b, -1) - hi;
    if (da <= db) { o.ref = a; o.dir = 1; o.d = da; } else { o.ref = b; o.dir = -1; o.d = db; }
  }
  /* Lista os dois cantos de onde a abertura pode ser medida. */
  function opRefs(P, o) {
    const w = P.walls.find(e => e.id === o.wall), [lo, hi] = opSpan(P, o), [a, b] = neighbors(P, w, lo, hi);
    return [{ ref: a, dir: 1, d: lo - faceOf(P, w, a, 1) }, { ref: b, dir: -1, d: faceOf(P, w, b, -1) - hi }];
  }
  function opFits(P, o) {
    const w = P.walls.find(e => e.id === o.wall), [lo, hi] = opSpan(P, o), [a, b] = neighbors(P, w, lo, hi);
    if (lo < faceOf(P, w, a, 1) - 1e-4 || hi > faceOf(P, w, b, -1) + 1e-4) return false;
    return !P.ops.some(e => { if (e.id === o.id || e.wall !== o.wall) return false; const s = opSpan(P, e); return s[0] < hi - 1e-4 && s[1] > lo + 1e-4; });
  }
  const OPDEF = { door: { w: 0.8, h: 2.1, sill: 0 }, window: { w: 1.2, h: 1.1, sill: 1 }, gap: { w: 0.9, h: 2.1, sill: 0 } };
  function addOpening(P0, wallId, kind, c, side) {
    const P = clone(P0), w = P.walls.find(e => e.id === wallId), D = OPDEF[kind];
    const [a, b] = neighbors(P, w, c, c), lo = faceOf(P, w, a, 1), hi = faceOf(P, w, b, -1);
    const wd = Math.min(D.w, (hi - lo) * 0.9);
    if (wd < 0.3) return { ok: false, msg: 'Não há espaço nesse trecho da parede.' };
    const s = Math.max(lo, Math.min(hi - wd, c - wd / 2));
    const o = { id: nid(P, 'o'), kind, wall: wallId, w: +wd.toFixed(2), h: D.h, sill: D.sill, hinge: 0, side: side || 1, ok: false };
    rerefAuto(P, o, w, s, s + o.w); o.d = Math.max(0, +o.d.toFixed(2));
    P.ops.push(o);
    if (!opFits(P, o)) return { ok: false, msg: 'Já existe uma abertura nesse lugar.' };
    return { ok: true, P, id: o.id };
  }
  function opNames(P) {
    const c = { door: 0, window: 0, gap: 0 }, n = {};
    P.ops.forEach(o => (n[o.id] = { door: 'P', window: 'J', gap: 'V' }[o.kind] + ++c[o.kind]));
    return n;
  }

  /* ---------- Escadas ----------
     Presas a uma parede em cada direção: x e y = { line, side, d }, com d da face da parede até a escada.
     n = espelhos (subidas, contando a chegada); pisos em planta = n - 1, e o patamar conta como um deles. */
  const STAIR = { reta: 'Reta', patamar: 'Com patamar', L: 'Em L', U: 'Em U', caracol: 'Caracol' };
  const newStair = (type, h) => ({ type, w: 0.9, n: Math.max(3, Math.round(h / 0.175)), p: 0.28, h: +h.toFixed(2), k: 0, pl: 0.9, gap: 0.1, dia: 1.6, giro: 360, rot: 0, flip: false });
  const stairK = s => (s.k > 0 ? s.k : Math.max(1, Math.floor((s.n - 2) / 2)));
  /* Desenho em coordenadas da própria caixa: linhas, círculos e seta de subida. */
  function stairShape(s) {
    const L = [], O = [], k = stairK(s), m = s.n - 2 - k, w = s.w, p = s.p; let U, V, A;
    const box = (u0, v0, u1, v1) => L.push([u0, v0, u1, v0], [u1, v0, u1, v1], [u1, v1, u0, v1], [u0, v1, u0, v0]);
    if (s.type === 'reta') { U = (s.n - 1) * p; V = w; box(0, 0, U, V); for (let i = 1; i < s.n - 1; i++) L.push([i * p, 0, i * p, w]); A = [[0, w / 2], [U, w / 2]]; }
    else if (s.type === 'patamar') { U = (s.n - 2) * p + s.pl; V = w; box(0, 0, U, V); for (let i = 1; i <= k; i++) L.push([i * p, 0, i * p, w]); for (let i = 0; i < m; i++) L.push([k * p + s.pl + i * p, 0, k * p + s.pl + i * p, w]); A = [[0, w / 2], [U, w / 2]]; }
    else if (s.type === 'L') { const a = k * p; U = a + w; V = w + m * p; box(0, 0, a, w); box(a, 0, U, w); box(a, w, U, V); for (let i = 1; i < k; i++) L.push([i * p, 0, i * p, w]); for (let i = 1; i < m; i++) L.push([a, w + i * p, U, w + i * p]); A = [[0, w / 2], [a + w / 2, w / 2], [a + w / 2, V]]; }
    else if (s.type === 'U') { const e = Math.max(k, m) * p, v = w + s.gap; U = e + s.pl; V = v + w; box(e - k * p, 0, e, w); box(e, 0, U, V); box(e - m * p, v, e, V); for (let i = 1; i < k; i++) L.push([e - i * p, 0, e - i * p, w]); for (let i = 1; i < m; i++) L.push([e - i * p, v, e - i * p, V]); A = [[e - k * p, w / 2], [e + s.pl / 2, w / 2], [e + s.pl / 2, v + w / 2], [e - m * p, v + w / 2]]; }
    else { const r = s.dia / 2, q = 0.06, g = (s.giro * Math.PI) / 180, N = s.n - 1, at = (t, x) => [r + x * Math.cos(t), r + x * Math.sin(t)]; U = V = s.dia; O.push([r, r, r], [r, r, q]); for (let i = 0; i <= N; i++) if (i < N || s.giro < 360) L.push([...at((g * i) / N, q), ...at((g * i) / N, r)]); A = []; const M = Math.max(8, Math.round(s.giro / 12)); for (let i = 0; i <= M; i++) A.push(at(((g * 0.96) * i) / M, r * 0.6)); }
    const T = (u, v) => { if (s.flip) v = V - v; return [[u, v], [V - v, u], [U - u, V - v], [v, U - u]][s.rot]; };
    return { W: s.rot % 2 ? V : U, H: s.rot % 2 ? U : V, lines: L.map(l => [...T(l[0], l[1]), ...T(l[2], l[3])]), circles: O.map(c => [...T(c[0], c[1]), c[2]]), arrow: A.map(a => T(a[0], a[1])) };
  }
  const faceAt = (P, line, side) => pos(P, line) + (side * P.lines[line].t) / 2;
  function stairPlace(P, s) {
    const g = stairShape(s), o = (r, z) => { const f = faceAt(P, r.line, r.side); return r.side > 0 ? f + r.d : f - r.d - z; }, x = o(s.x, g.W), y = o(s.y, g.H);
    return { x0: x, y0: y, x1: x + g.W, y1: y + g.H, lines: g.lines.map(l => [l[0] + x, l[1] + y, l[2] + x, l[3] + y]), circles: g.circles.map(c => [c[0] + x, c[1] + y, c[2]]), arrow: g.arrow.map(a => [a[0] + x, a[1] + y]) };
  }
  /* Paredes mais próximas em volta de um ponto: [esquerda, direita] e [cima, baixo]. */
  function wallsAround(P, x, y) {
    const f = (axis, c, t) => [1, -1].map(side => { let b = null; for (const w of P.walls) { const l = P.lines[w.line]; if (l.axis !== axis || pos(P, w.a) > t || pos(P, w.b) < t) continue; const d = side * (c - l.pos); if (d > 0 && (!b || d < b.d)) b = { d, line: w.line }; } return b && { line: b.line, side }; });
    return { x: f('x', x, y), y: f('y', y, x) };
  }
  function stairRefs(P, s) {
    const b = stairPlace(P, s), W = wallsAround(P, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), d = (r, lo, hi) => r && { ...r, d: r.side > 0 ? lo - faceAt(P, r.line, 1) : faceAt(P, r.line, -1) - hi };
    return { x: W.x.map(r => d(r, b.x0, b.x1)), y: W.y.map(r => d(r, b.y0, b.y1)) };
  }
  function stairFits(P, s) {
    const b = stairPlace(P, s), e = 2e-3;
    return !P.walls.some(w => { const l = P.lines[w.line], h = l.t / 2, u = [faceOf(P, w, w.a, -1), faceOf(P, w, w.b, 1)], c = [l.pos - h, l.pos + h], [X, Y] = l.axis === 'x' ? [c, u] : [u, c]; return X[0] < b.x1 - e && X[1] > b.x0 + e && Y[0] < b.y1 - e && Y[1] > b.y0 + e; });
  }
  /* Escada nova perto do toque: encosta nas paredes mais próximas e tenta as quatro direções. */
  function draftStair(P, type, x, y, h) {
    const W = wallsAround(P, x, y), near = (r, c) => { const [a, b] = r; if (!a || !b) return a || b; return c - faceAt(P, a.line, 1) <= faceAt(P, b.line, -1) - c ? a : b; };
    const rx = near(W.x, x), ry = near(W.y, y); if (!rx || !ry) return null;
    const s = { ...newStair(type, h), x: { ...rx, d: 0 }, y: { ...ry, d: 0 } };
    for (let r = 0; r < 4; r++) { const q = { ...s, rot: r }; if (stairFits(P, q)) return q; }
    return s;
  }
  function stairInfo(s) {
    const e = s.h / s.n, b = 2 * e + s.p, sp = s.type === 'caracol';
    return { e, blondel: sp ? null : b, usual: e >= 0.16 - 1e-9 && e <= 0.18 + 1e-9 && (sp || (s.p >= 0.28 - 1e-9 && s.p <= 0.32 + 1e-9 && b >= 0.63 - 1e-9 && b <= 0.65 + 1e-9)) };
  }
  function saveStair(P0, s) {
    const bad = m => ({ ok: false, msg: m }), land = !['reta', 'caracol'].includes(s.type);
    if (!(Number.isInteger(s.n) && s.n >= 2 && s.n <= 60)) return bad('Confira o número de espelhos: use um número inteiro entre 2 e 60.');
    if (!(s.h > 0.1 && s.h < 20)) return bad('Confira a altura total.');
    if (s.type === 'caracol') { if (!(s.dia >= 0.6 && s.dia <= 6)) return bad('Confira o diâmetro.'); if (!(s.giro >= 45 && s.giro <= 720)) return bad('Use um giro entre 45 e 720 graus.'); }
    else if (!(s.w >= 0.3 && s.w <= 6) || !(s.p >= 0.1 && s.p <= 1.5)) return bad('Confira a largura e o piso do degrau.');
    if (land && (s.n < 4 || !Number.isInteger(s.k) || s.k < 0 || s.k > s.n - 3)) return bad('Os degraus antes do patamar precisam caber no total de espelhos.');
    if ((s.type === 'patamar' || s.type === 'U') && !(s.pl >= 0.3 && s.pl <= 6)) return bad('Confira o comprimento do patamar.');
    if (s.type === 'U' && !(s.gap >= 0 && s.gap <= 5)) return bad('Confira o vão entre os lances.');
    if (!(s.x.d >= 0) || !(s.y.d >= 0)) return bad('Confira as distâncias até as paredes.');
    if (!stairFits(P0, s)) return bad('Com essas medidas a escada passa por cima de uma parede.');
    const P = clone(P0); P.stairs = P.stairs || []; const i = P.stairs.findIndex(e => e.id === s.id), q = clone(s);
    if (i >= 0) P.stairs[i] = q; else { q.id = nid(P, 'e'); P.stairs.push(q); }
    return { ok: true, P };
  }
  const removeStair = (P0, id) => { const P = clone(P0); P.stairs = (P.stairs || []).filter(s => s.id !== id); return P; };

  /* ---------- Telhados ----------
     Retângulo preso a quatro linhas de parede. Cada lado: { i: inclinação (0 = empena), b: beiral }. Beirais todos na mesma altura.
     Cada água é um plano que sobe a partir do seu beiral; o telhado é o mais baixo dos planos em cada ponto. */
  const SIDES = ['top', 'bottom', 'left', 'right'];
  function roofLines(P) { const f = a => sorted(P, a).filter(id => hasWall(P, id)); return { x: f('x'), y: f('y') }; }
  function draftRoof(P, box) {
    const L = roofLines(P); if (L.x.length < 2 || L.y.length < 2) return null;
    const near = (ids, c) => ids.reduce((a, b) => (Math.abs(pos(P, b) - c) < Math.abs(pos(P, a) - c) ? b : a));
    const r = box ? { x0: near(L.x, box[0]), y0: near(L.y, box[1]), x1: near(L.x, box[2]), y1: near(L.y, box[3]) } : { x0: L.x[0], y0: L.y[0], x1: L.x[L.x.length - 1], y1: L.y[L.y.length - 1] };
    if (r.x0 === r.x1 || r.y0 === r.y1) return null;
    r.s = {}; SIDES.forEach(k => (r.s[k] = { i: 0, b: roofTouch(P, r, k) ? 0 : 0.5 }));
    return roofPreset(P, r, 2);
  }
  function roofPreset(P, r0, n) {
    const r = clone(r0), wide = pos(P, r.x1) - pos(P, r.x0) >= pos(P, r.y1) - pos(P, r.y0), cur = Math.max(...SIDES.map(k => r.s[k].i)) || 0.3;
    const on = n === 4 ? SIDES : (wide ? ['bottom', 'top'] : ['right', 'left']).slice(0, n);
    SIDES.forEach(k => (r.s[k].i = on.includes(k) ? r.s[k].i || cur : 0)); return r;
  }
  /* Outro telhado encostado neste lado, do outro lado da mesma parede? Aí, sem beiral, cada um vai até o eixo. */
  const RL = { left: ['x0', 'x1', 'y0', 'y1'], right: ['x1', 'x0', 'y0', 'y1'], top: ['y0', 'y1', 'x0', 'x1'], bottom: ['y1', 'y0', 'x0', 'x1'] };
  const roofTouch = (P, r, k) => { const [a, b, c, d] = RL[k]; return (P.roofs || []).some(o => o.id !== r.id && o[b] === r[a] && pos(P, o[c]) < pos(P, r[d]) - EPS && pos(P, r[c]) < pos(P, o[d]) - EPS); };
  function roofGeom(P, r) {
    const s = r.s, end = (k, side) => (s[k].b === 0 && roofTouch(P, r, k) ? pos(P, r[RL[k][0]]) : faceAt(P, r[RL[k][0]], side));
    const wall = [end('left', -1), end('top', -1), end('right', 1), end('bottom', 1)];
    const [x0, y0, x1, y1] = [wall[0] - s.left.b, wall[1] - s.top.b, wall[2] + s.right.b, wall[3] + s.bottom.b];
    const dist = { top: p => p[1] - y0, bottom: p => y1 - p[1], left: p => p[0] - x0, right: p => x1 - p[0] }, on = SIDES.filter(k => s[k].i > 0), z = (k, p) => s[k].i * dist[k](p);
    const clip = (poly, f) => { const o = []; poly.forEach((a, i) => { const b = poly[(i + 1) % poly.length], u = f(a), v = f(b); if (u <= 1e-9) o.push(a); if ((u < -1e-9 && v > 1e-9) || (u > 1e-9 && v < -1e-9)) { const t = u / (u - v); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); return o; };
    const area = q => Math.abs(q.reduce((t, a, i) => { const b = q[(i + 1) % q.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
    const faces = [], edges = [];
    for (const k of on) {
      let q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; for (const j of on) if (j !== k) q = clip(q, p => z(k, p) - z(j, p));
      q = q.filter((a, i) => { const b = q[(i + 1) % q.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6; });
      if (q.length < 3) continue; const pl = area(q); faces.push({ side: k, i: s[k].i, pts: q.map(p => [p[0], p[1], z(k, p)]), plan: pl, area: pl * Math.hypot(1, s[k].i) });
      q.forEach((a, n) => { const b = q[(n + 1) % q.length], j = on.find(j => SIDES.indexOf(j) > SIDES.indexOf(k) && [a, b].every(p => Math.abs(z(k, p) - z(j, p)) < 1e-6)); if (!j) return; const za = z(k, a), zb = z(k, b); edges.push({ a, b, kind: Math.abs(za - zb) < 1e-6 ? 'cumeeira' : 'espigao', len: Math.hypot(a[0] - b[0], a[1] - b[1], za - zb) }); });
    }
    const height = Math.max(0, ...faces.flatMap(f => f.pts.map(p => p[2])));
    return { box: [x0, y0, x1, y1], wall, faces, edges, height, area: faces.reduce((t, f) => t + f.area, 0), zAt: p => Math.min(...on.map(k => z(k, p))) };
  }
  function saveRoof(P0, r) {
    const bad = m => ({ ok: false, msg: m });
    if (!SIDES.every(k => r.s[k].b >= 0 && r.s[k].b <= 5)) return bad('Confira os beirais: use de 0 a 5 m.');
    if (!SIDES.every(k => r.s[k].i >= 0 && r.s[k].i <= 3)) return bad('Confira a inclinação: use até 300%.');
    if (!SIDES.some(k => r.s[k].i > 0)) return bad('Escolha pelo menos uma água.');
    if (SIDES.some(k => r.s[k].i > 0 && r.s[k].i < 0.005)) return bad('A inclinação mínima é 0,5%.');
    const P = clone(P0); P.roofs = P.roofs || []; const i = P.roofs.findIndex(e => e.id === r.id), q = clone(r);
    if (i >= 0) P.roofs[i] = q; else { q.id = nid(P, 't'); P.roofs.push(q); }
    return { ok: true, P };
  }
  const removeRoof = (P0, id) => { const P = clone(P0); P.roofs = (P.roofs || []).filter(r => r.id !== id); return P; };
  function roofsCross(P) { const B = (P.roofs || []).map(r => roofGeom(P, r).box); return B.some((a, i) => B.some((b, j) => j > i && a[0] < b[2] - 0.01 && b[0] < a[2] - 0.01 && a[1] < b[3] - 0.01 && b[1] < a[3] - 0.01)); }
  /* Faces para a vista em 3D, com z para cima e normal para fora. */
  function roof3D(P, r) {
    const G = roofGeom(P, r), h = P.ceil, [a, b, c, d] = G.wall, [x0, y0, x1, y1] = G.box, out = [];
    const wall = (p, q, n) => out.push({ kind: 'parede', n: [...n, 0], pts: [[...p, 0], [...q, 0], [...q, h], [...p, h]] });
    wall([a, b], [c, b], [0, -1]); wall([a, d], [c, d], [0, 1]); wall([a, b], [a, d], [-1, 0]); wall([c, b], [c, d], [1, 0]);
    const gable = (side, p, q, n) => { if (r.s[side].i > 0) return; const ps = [p, q]; G.edges.forEach(e => [e.a, e.b].forEach(v => { if (Math.abs(n[0] * (v[0] - p[0]) + n[1] * (v[1] - p[1])) < 1e-6) ps.push(v); })); ps.sort((u, v) => u[0] - v[0] || u[1] - v[1]); const lo = [ps[0], ps[ps.length - 1]];
      out.push({ kind: 'empena', n: [...n, 0], pts: [[...lo[0], h], ...ps.map(v => [v[0], v[1], h + G.zAt(v)]), [...lo[1], h]] }); };
    gable('top', [x0, y0], [x1, y0], [0, -1]); gable('bottom', [x0, y1], [x1, y1], [0, 1]); gable('left', [x0, y0], [x0, y1], [-1, 0]); gable('right', [x1, y0], [x1, y1], [1, 0]);
    const N = { top: i => [0, -i, 1], bottom: i => [0, i, 1], left: i => [-i, 0, 1], right: i => [i, 0, 1] };
    G.faces.forEach(f => out.push({ kind: 'agua', n: N[f.side](f.i), pts: f.pts.map(p => [p[0], p[1], h + p[2]]) }));
    return out;
  }

  /* ---------- Nomes dos cômodos ---------- */
  function roomLabels(P, T) {
    const out = {}, taken = new Set();
    const pairs = [];
    T.rooms.forEach(r => P.labels.forEach(l => { const n = l.keys.filter(k => r.keys.includes(k)).length; if (n) pairs.push([n, r.r, l]); }));
    pairs.sort((a, b) => b[0] - a[0]).forEach(([, r, l]) => { if (!out[r] && !taken.has(l.id)) { out[r] = l; taken.add(l.id); } });
    return out;
  }
  function setLabel(P0, room, data) {
    const P = clone(P0), T = topology(P), cur = roomLabels(P, T)[room.r];
    if (cur) Object.assign(cur, data, { keys: room.keys }); else P.labels.push(Object.assign({ id: nid(P, 'r'), keys: room.keys }, data));
    return P;
  }
  function syncLabels(P) { const T = topology(P), L = roomLabels(P, T); T.rooms.forEach(r => { if (L[r.r]) L[r.r].keys = r.keys; }); }

  /* ---------- Contorno real das paredes (união, já com os vãos recortados) ---------- */
  function solids(P) {
    const rect = (w, s, e) => { const l = P.lines[w.line], h = l.t / 2; return l.axis === 'x' ? [l.pos - h, s, l.pos + h, e] : [s, l.pos - h, e, l.pos + h]; };
    const add = P.walls.map(w => rect(w, faceOf(P, w, w.a, -1), faceOf(P, w, w.b, 1)));
    const cut = P.ops.map(o => { const w = P.walls.find(e => e.id === o.wall), s = opSpan(P, o); return rect(w, s[0], s[1]); });
    const uniq = v => v.sort((a, b) => a - b).filter((e, i, A) => !i || e - A[i - 1] > 1e-5);
    const all = add.concat(cut), xs = uniq(all.flatMap(r => [r[0], r[2]])), ys = uniq(all.flatMap(r => [r[1], r[3]]));
    const inside = (r, x, y) => x > r[0] && x < r[2] && y > r[1] && y < r[3];
    const F = [];
    for (let i = 0; i < xs.length - 1; i++) { F[i] = []; for (let j = 0; j < ys.length - 1; j++) {
      const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
      F[i][j] = add.some(r => inside(r, x, y)) && !cut.some(r => inside(r, x, y));
    } }
    const f = (i, j) => !!(F[i] && F[i][j]), E = {};
    const edge = (a, b, c, d) => { const k = a + ',' + b; (E[k] = E[k] || []).push([c, d]); };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) if (f(i, j)) {
      if (!f(i, j - 1)) edge(i, j, i + 1, j);
      if (!f(i + 1, j)) edge(i + 1, j, i + 1, j + 1);
      if (!f(i, j + 1)) edge(i + 1, j + 1, i, j + 1);
      if (!f(i - 1, j)) edge(i, j + 1, i, j);
    }
    const loops = [];
    for (const k of Object.keys(E)) while (E[k] && E[k].length) {
      const start = k.split(',').map(Number); let cur = start, dir = null; const pts = [];
      do {
        const opts = E[cur[0] + ',' + cur[1]];
        let n = 0;
        if (opts.length > 1 && dir) n = Math.max(0, opts.findIndex(o => dir[0] * (o[1] - cur[1]) - dir[1] * (o[0] - cur[0]) > 0));
        const nx = opts.splice(n, 1)[0], d = [nx[0] - cur[0], nx[1] - cur[1]];
        if (!dir || d[0] !== dir[0] || d[1] !== dir[1]) pts.push(cur);
        dir = d; cur = nx;
      } while (cur[0] !== start[0] || cur[1] !== start[1]);
      if (pts.length > 2) {
        const a = pts[pts.length - 1], b = pts[0], c = pts[1];
        if ((a[0] === b[0] && b[0] === c[0]) || (a[1] === b[1] && b[1] === c[1])) pts.shift();
      }
      loops.push(pts.map(p => [xs[p[0]], ys[p[1]]]));
    }
    return loops;
  }

  /* Geometria da folha: dobradiça na face da parede, direção do vão e da abertura. */
  function doorGeom(P, o) {
    const w = P.walls.find(e => e.id === o.wall), l = P.lines[w.line], [lo, hi] = opSpan(P, o), c = l.pos + (o.side * l.t) / 2;
    const s = o.hinge ? hi : lo, u = o.hinge ? -1 : 1;
    return l.axis === 'x' ? { h: [c, s], u: [0, u], n: [o.side, 0], w: o.w } : { h: [s, c], u: [u, 0], n: [0, o.side], w: o.w };
  }

  const centroid = q => { let A = 0, x = 0, y = 0; q.forEach((a, i) => { const b = q[(i + 1) % q.length], c = a[0] * b[1] - b[0] * a[1]; A += c; x += (a[0] + b[0]) * c; y += (a[1] + b[1]) * c; }); return [x / (3 * A), y / (3 * A)]; };
  const fmt = (v, d = 2) => v.toFixed(d).replace('.', ',');

  /* Cotas da planta: internas por cômodo (sem repetir) e totais externas. */
  function dimensions(P, T) {
    const out = [];
    const seen = new Set();
    for (const r of T.runs) {
      if (!r.sp && !r.sq) continue;
      const ext = r.region === T.outer, k = [r.region, r.p, r.q].join('|');
      if (seen.has(k)) continue; seen.add(k);
      const a = pos(P, r.p) - half(P, r.sp, r.p), b = pos(P, r.q) + half(P, r.sq, r.q);
      const l = P.lines[r.line], face = l.pos + (r.side * l.t) / 2;
      out.push({ axis: r.axis, a, b, face, at: face + r.side * (ext ? 0.8 : 0.5), ext });
    }
    return out;
  }

  /* ---------- DXF R12 (ASCII, Windows-1252) ---------- */
  function toDXF(P) {
    const T = topology(P), A = analyze(P, T), K = { m: 1, cm: 100, mm: 1000 }[P.unit] || 1, names = opNames(P), labels = roomLabels(P, T);
    const o = [], g = (...v) => { for (let i = 0; i < v.length; i += 2) o.push(v[i], v[i + 1]); };
    const n = v => { const r = +(v).toFixed(6); return String(r === 0 ? 0 : r); };
    const X = v => n(v * K), Y = v => n(-v * K), D = v => n(v * K);
    const H = (P.scale * 2.5) / 1000;
    const txt = s => String(s).replace(/[\r\n]+/g, ' ').replace(/[^\x20-\xff]/g, '?');
    const line = (ly, a, b, c, d) => g(0, 'LINE', 8, ly, 10, a, 20, b, 30, 0, 11, c, 21, d, 31, 0);
    const text = (ly, x, y, h, s, rot = 0, center = true) => {
      g(0, 'TEXT', 8, ly, 10, x, 20, y, 30, 0, 40, D(h), 1, txt(s), 50, rot, 7, 'STANDARD');
      if (center) g(72, 1, 11, x, 21, y, 31, 0, 73, 2);
    };
    const poly = (ly, pts) => { g(0, 'POLYLINE', 8, ly, 66, 1, 10, 0, 20, 0, 30, 0, 70, 1); pts.forEach(p => g(0, 'VERTEX', 8, ly, 10, p[0], 20, p[1], 30, 0)); g(0, 'SEQEND', 8, ly); };
    const outSide = (w, q) => { const r = T.runs.find(e => e.line === w.line && e.region === T.outer); return r ? r.side : q.side; };
    const xs = [], ys = []; solids(P).forEach(l => l.forEach(p => { xs.push(p[0]); ys.push(p[1]); }));
    const stairs = P.stairs || [], roofs = (P.roofs || []).map(r => roofGeom(P, r));
    const x0 = Math.min(...xs, 0), x1 = Math.max(...xs, 1), y0 = Math.min(...ys, 0), y1 = Math.max(...ys, 1);

    const shift = roofs.length ? x1 + 4 + Math.max(0, ...roofs.map(r => x0 - r.box[0])) - x0 : 0;
    g(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$DWGCODEPAGE', 3, 'ANSI_1252', 9, '$EXTMIN', 10, X(x0 - 1.5), 20, Y(y1 + 3), 30, 0,
      9, '$EXTMAX', 10, X(roofs.length ? x1 + shift + 1.5 : x1 + 1.5), 20, Y(y0 - 1.5), 30, 0, 9, '$LUNITS', 70, 2, 9, '$LUPREC', 70, P.unit === 'm' ? 2 : 0, 9, '$DIMSTYLE', 2, 'STANDARD',
      9, '$DIMTXT', 40, D(H), 9, '$DIMASZ', 40, D(H * 0.7), 9, '$DIMTSZ', 40, D(H * 0.5), 9, '$DIMEXO', 40, D(H * 0.6), 9, '$DIMEXE', 40, D(H * 0.6), 9, '$DIMTAD', 70, 1, 9, '$DIMTIH', 70, 0, 9, '$DIMTOH', 70, 0, 0, 'ENDSEC');
    const LY = [['0', 7], ['ARQ-PAREDE', 7], ['ARQ-PORTA', 3], ['ARQ-JANELA', 5], ['ARQ-COTA', 1], ['ARQ-TEXTO', 2], ['ARQ-ESCADA', 4], ['ARQ-TELHADO', 30], ['ARQ-TELHADO-PAREDE', 8], ['ARQ-PENDENCIA', 6]];
    g(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 1, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid line', 72, 65, 73, 0, 40, 0, 0, 'ENDTAB');
    g(0, 'TABLE', 2, 'LAYER', 70, LY.length); LY.forEach(([a, c]) => g(0, 'LAYER', 2, a, 70, 0, 62, c, 6, 'CONTINUOUS')); g(0, 'ENDTAB');
    g(0, 'TABLE', 2, 'STYLE', 70, 1, 0, 'STYLE', 2, 'STANDARD', 70, 0, 40, 0, 41, 1, 50, 0, 71, 0, 42, D(H), 3, 'arial.ttf', 4, '', 0, 'ENDTAB');
    g(0, 'TABLE', 2, 'DIMSTYLE', 70, 1, 0, 'DIMSTYLE', 2, 'STANDARD', 70, 0, 40, 1, 41, D(H * 0.7), 42, D(H * 0.6), 44, D(H * 0.6), 140, D(H), 142, D(H * 0.5), 147, D(H * 0.4), 73, 0, 74, 0, 77, 1, 0, 'ENDTAB', 0, 'ENDSEC');

    const dims = dimensions(P, T), pName = q => 'PORTA_' + Math.round(q.w * 100), jName = q => { const w = P.walls.find(e => e.id === q.wall); return 'JANELA_' + Math.round(q.w * 100) + 'X' + Math.round(P.lines[w.line].t * 100); };
    g(0, 'SECTION', 2, 'BLOCKS');
    const block = (nm, ly, fl, fn) => { g(0, 'BLOCK', 8, ly, 2, nm, 70, fl, 10, 0, 20, 0, 30, 0, 3, nm, 1, ''); fn(); g(0, 'ENDBLK', 8, ly); };
    const done = new Set();
    P.ops.forEach(q => {
      const nm = q.kind === 'door' ? pName(q) : q.kind === 'window' ? jName(q) : null;
      if (!nm || done.has(nm)) return; done.add(nm);
      block(nm, '0', 0, () => {
        if (q.kind === 'door') {
          poly('0', [[0, 0], [D(0.035), 0], [D(0.035), D(q.w)], [0, D(q.w)]]);
          g(0, 'ARC', 8, '0', 10, 0, 20, 0, 30, 0, 40, D(q.w), 50, 0, 51, 90);
        } else {
          const t = P.lines[P.walls.find(e => e.id === q.wall).line].t / 2;
          poly('0', [[0, D(-t)], [D(q.w), D(-t)], [D(q.w), D(t)], [0, D(t)]]);
          line('0', 0, D(-0.015), D(q.w), D(-0.015)); line('0', 0, D(0.015), D(q.w), D(0.015));
        }
      });
    });
    const dimPts = d => {
      const h = d.axis === 'x', P2 = (s, c) => (h ? [s, c] : [c, s]);
      return { h, e1: P2(d.a, d.face), e2: P2(d.b, d.face), l1: P2(d.a, d.at), l2: P2(d.b, d.at) };
    };
    dims.forEach((d, i) => {
      const q = dimPts(d), s = Math.sign(d.at - d.face), k = H * 0.6, ly = 'ARQ-COTA';
      const w = (p, dx, dy) => [X(p[0] + dx), Y(p[1] + dy)], ext = (e, l) => line(ly, ...w(e, q.h ? 0 : s * k, q.h ? s * k : 0), ...w(l, q.h ? 0 : s * k, q.h ? s * k : 0));
      block('*D' + (i + 1), ly, 1, () => {
        line(ly, ...w(q.l1, 0, 0), ...w(q.l2, 0, 0)); ext(q.e1, q.l1); ext(q.e2, q.l2);
        [q.l1, q.l2].forEach(p => line(ly, ...w(p, -H / 2, H / 2), ...w(p, H / 2, -H / 2)));
        const m = [(q.l1[0] + q.l2[0]) / 2 - (q.h ? 0 : H * 0.9), (q.l1[1] + q.l2[1]) / 2 - (q.h ? H * 0.9 : 0)];
        text(ly, X(m[0]), Y(m[1]), H, P.unit === 'm' ? fmt(d.b - d.a) : String(Math.round((d.b - d.a) * K)), q.h ? 0 : 90);
      });
    });
    g(0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
    solids(P).forEach(l => poly('ARQ-PAREDE', l.map(p => [X(p[0]), Y(p[1])])));
    P.ops.forEach(q => {
      const w = P.walls.find(e => e.id === q.wall), l = P.lines[w.line], [lo, hi] = opSpan(P, q), mid = (lo + hi) / 2, v = l.axis === 'x';
      const off = l.t / 2 + H * 1.2, side = q.kind === "door" ? -q.side : outSide(w, q), c = l.pos + side * off;
      const ly = q.kind === 'window' ? 'ARQ-JANELA' : 'ARQ-PORTA';
      if (q.kind === 'door') {
        const G = doorGeom(P, q), u = [G.u[0], -G.u[1]], m = [G.n[0], -G.n[1]], rot = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
        g(0, 'INSERT', 8, ly, 2, pName(q), 10, X(G.h[0]), 20, Y(G.h[1]), 30, 0, 41, 1, 42, u[0] * m[1] - u[1] * m[0] > 0 ? 1 : -1, 43, 1, 50, n(rot));
      } else if (q.kind === 'window') g(0, 'INSERT', 8, ly, 2, jName(q), 10, X(v ? l.pos : lo), 20, Y(v ? hi : l.pos), 30, 0, 50, v ? 90 : 0);
      text(ly, X(v ? c : mid), Y(v ? mid : c), H * 0.8, names[q.id], v ? 90 : 0);
    });
    dims.forEach((d, i) => {
      const q = dimPts(d), m = [(q.l1[0] + q.l2[0]) / 2 - (q.h ? 0 : H * 0.9), (q.l1[1] + q.l2[1]) / 2 - (q.h ? H * 0.9 : 0)];
      g(0, 'DIMENSION', 8, 'ARQ-COTA', 2, '*D' + (i + 1), 10, X(q.l2[0]), 20, Y(q.l2[1]), 30, 0, 11, X(m[0]), 21, Y(m[1]), 31, 0, 70, 0, 3, 'STANDARD',
        13, X(q.e1[0]), 23, Y(q.e1[1]), 33, 0, 14, X(q.e2[0]), 24, Y(q.e2[1]), 34, 0, 50, q.h ? 0 : 90);
    });
    const arrow = (ly, pts, dx = 0) => { for (let i = 1; i < pts.length; i++) line(ly, X(pts[i - 1][0] + dx), Y(pts[i - 1][1]), X(pts[i][0] + dx), Y(pts[i][1]));
      const [a, b] = pts.slice(-2), t = Math.atan2(b[1] - a[1], b[0] - a[0]); for (const q of [2.6, -2.6]) line(ly, X(b[0] + dx), Y(b[1]), X(b[0] + dx + H * 1.2 * Math.cos(t + q)), Y(b[1] + H * 1.2 * Math.sin(t + q))); };
    stairs.forEach((s, i) => { const b = stairPlace(P, s), q = b.arrow[0], q2 = b.arrow[1], v = Math.abs(q2[0] - q[0]) < Math.abs(q2[1] - q[1]);
      b.lines.forEach(l => line('ARQ-ESCADA', X(l[0]), Y(l[1]), X(l[2]), Y(l[3]))); b.circles.forEach(c => g(0, 'CIRCLE', 8, 'ARQ-ESCADA', 10, X(c[0]), 20, Y(c[1]), 30, 0, 40, D(c[2]))); arrow('ARQ-ESCADA', b.arrow);
      const m = s.type === 'caracol' ? [(b.x0 + b.x1) / 2, b.y1 + H * 1.2] : [q[0] + Math.sign(q2[0] - q[0]) * (v ? 0 : H * 4) + (v ? H : 0), q[1] + Math.sign(q2[1] - q[1]) * (v ? H * 4 : 0) - (v ? 0 : H)];
      text('ARQ-ESCADA', X(m[0]), Y(m[1]), H * 0.9, 'E' + (i + 1) + ' SOBE', v && s.type !== 'caracol' ? 90 : 0); });
    if (roofs.length) {
      const XR = v => X(v + shift), ly = 'ARQ-TELHADO', bot = Math.max(y1, ...roofs.map(r => r.box[3]));
      solids(P).forEach(l => poly('ARQ-TELHADO-PAREDE', l.map(p => [XR(p[0]), Y(p[1])])));
      roofs.forEach(r => { const [a, b, c, d] = r.box; poly(ly, [[a, b], [c, b], [c, d], [a, d]].map(p => [XR(p[0]), Y(p[1])]));
        r.edges.forEach(e => line(ly, XR(e.a[0]), Y(e.a[1]), XR(e.b[0]), Y(e.b[1])));
        r.faces.forEach(f => { const m = centroid(f.pts), u = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[f.side], v = !!u[1]; arrow(ly, [[m[0] - u[0] * 0.4, m[1] - u[1] * 0.4], [m[0] + u[0] * 0.4, m[1] + u[1] * 0.4]], shift); text(ly, XR(m[0] - (v ? H * 1.1 : 0)), Y(m[1] - (v ? 0 : H * 1.1)), H * 0.9, 'i = ' + fmt(f.i * 100, 1).replace(',0', '') + '%', v ? 90 : 0); }); });
      let ry = bot + 1.6; const rr = (s, k = 1, l = 'ARQ-TEXTO') => { text(l, XR(x0), Y(ry), H * k, s, 0, false); ry += H * 1.9 * k; };
      rr('PLANTA DE COBERTURA', 1.4); rr('ESCALA 1/' + P.scale + ' - BEIRAIS NA MESMA ALTURA');
      roofs.forEach((r, i) => { const sum = k => r.edges.filter(e => e.kind === k).reduce((t, e) => t + e.len, 0), c = sum('cumeeira'), h = sum('espigao');
        rr('T' + (i + 1) + ': ' + r.faces.length + (r.faces.length > 1 ? ' águas' : ' água') + ', área inclinada ' + fmt(r.area) + ' m², altura ' + fmt(r.height) + ' m' + (c ? ', cumeeira ' + fmt(c) + ' m' : '') + (h ? ', espigões ' + fmt(h) + ' m' : '')); });
      if (roofsCross(P)) rr('ATENÇÃO: telhados se cruzam; encontros (rincões) e áreas não foram ajustados', 1, 'ARQ-PENDENCIA');
    }
    T.rooms.forEach((r, i) => {
      const l = labels[r.r] || {};
      text('ARQ-TEXTO', X(r.cx), Y(r.cy - H * 1.6), H * 1.2, (l.name || 'Cômodo ' + (i + 1)).toUpperCase());
      text('ARQ-TEXTO', X(r.cx), Y(r.cy), H * 0.9, 'A = ' + fmt(r.area) + ' m²');
      text('ARQ-TEXTO', X(r.cx), Y(r.cy + H * 1.4), H * 0.9, 'PD = ' + fmt(l.ceil || P.ceil));
      if (A.skew.some(e => e.r === r.r)) text('ARQ-PENDENCIA', X(r.cx), Y(r.cy + H * 2.9), H * 0.9, 'CONFERIR ESQUADRO');
    });
    let ty = y1 + 1.6; const row = (s, k = 1, ly = 'ARQ-TEXTO') => { text(ly, X(x0), Y(ty), H * k, s, 0, false); ty += H * 1.9 * k; };
    row(P.name.toUpperCase(), 1.4); if (P.addr) row(P.addr);
    row('PLANTA BAIXA - ESCALA 1/' + P.scale + ' - UNIDADE: ' + P.unit);
    if (P.ops.length) { ty += H; row('QUADRO DE ESQUADRIAS (LARGURA x ALTURA / PEITORIL)');
      P.ops.forEach(q => row(names[q.id] + '  ' + fmt(q.w) + ' x ' + fmt(q.h) + (q.sill ? ' / ' + fmt(q.sill) : ''))); }
    if (stairs.length) { ty += H; row('ESCADAS'); stairs.forEach((s, i) => { const f = stairInfo(s); row('E' + (i + 1) + '  ' + STAIR[s.type] + ': ' + s.n + ' espelhos de ' + fmt(f.e * 100, 1) + ' cm, ' + (s.type === 'caracol' ? 'diâmetro ' + fmt(s.dia) + ' m' : 'piso ' + fmt(s.p * 100, 1) + ' cm, largura ' + fmt(s.w) + ' m') + ', altura ' + fmt(s.h) + ' m'); }); }
    const sq = A.square.filter(e => e.count);
    if (sq.length) { ty += H; row('DIAGONAIS MEDIDAS EM CAMPO (DESCENDO E SUBINDO PARA A DIREITA)');
      sq.forEach(e => { const i = T.rooms.findIndex(r => r.r === e.r), v = e.d.map(d => (d && d.val != null ? fmt(d.val) : '-'));
        row(((labels[e.r] || {}).name || 'Cômodo ' + (i + 1)) + ':  ' + v.join(' e ')); }); }
    const tilts = P.tilts || [];
    tilts.forEach(t => { const l = P.lines[t.line], v = l.axis === 'x', a = pos(P, t.a), b = pos(P, t.b); line('ARQ-PENDENCIA', X(v ? l.pos : a), Y(v ? a : l.pos), X(v ? l.pos : b), Y(v ? b : l.pos)); });
    if (!A.done || tilts.length) { ty += H; row('ATENÇÃO: LEVANTAMENTO COM PENDÊNCIAS', 1.2, 'ARQ-PENDENCIA');
      if (A.missing.length) row(A.missing.length + ' medida(s) estimada(s) pelo croqui', 1, 'ARQ-PENDENCIA');
      if (A.conflicts.length) row(A.conflicts.length + ' conferência(s) que não fecham', 1, 'ARQ-PENDENCIA');
      if (A.opsPending.length) row(A.opsPending.length + ' abertura(s) sem posição confirmada', 1, 'ARQ-PENDENCIA');
      A.skew.forEach(e => { const i = T.rooms.findIndex(r => r.r === e.r); row(((labels[e.r] || {}).name || 'Cômodo ' + (i + 1)) + ': ' + ({ skew: 'fora de esquadro, diagonais com ' + fmt(Math.abs(e.gap)) + ' m de diferença', off1: 'uma diagonal não bate com os lados (' + fmt(Math.abs(e.gap)) + ' m)', sides: 'diagonais iguais, mas não batem com os lados (' + fmt(Math.abs(e.gap)) + ' m)' }[e.state]) + ' - desenhado a 90 graus', 1, 'ARQ-PENDENCIA'); });
      if (tilts.length) row(tilts.length + ' parede(s) inclinada(s) na obra, com linha de eixo nesta cor - desenhada(s) a 90 graus', 1, 'ARQ-PENDENCIA');
      if (A.stairBad.length) row(A.stairBad.length + ' escada(s) sobre parede: conferir medidas', 1, 'ARQ-PENDENCIA');
      if (A.loose) row('Paredes sem ligação com o restante', 1, 'ARQ-PENDENCIA'); }
    g(0, 'ENDSEC', 0, 'EOF');
    return o.join('\r\n') + '\r\n';
  }
  // Zip de um arquivo só, sem compressão.
  function zipOne(name, data) {
    let crc = -1; for (const b of data) { crc ^= b; for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0); } crc = ~crc >>> 0;
    const nm = new TextEncoder().encode(name), n = nm.length, z = data.length, o = new Uint8Array(98 + 2 * n + z), v = new DataView(o.buffer), d = new Date();
    const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    const meta = p => { v.setUint16(p, 20, true); v.setUint16(p + 2, 0x800, true); v.setUint16(p + 6, time, true); v.setUint16(p + 8, date, true); v.setUint32(p + 10, crc, true); v.setUint32(p + 14, z, true); v.setUint32(p + 18, z, true); v.setUint16(p + 22, n, true); };
    v.setUint32(0, 0x04034b50, true); meta(4); o.set(nm, 30); o.set(data, 30 + n);
    const c = 30 + n + z; v.setUint32(c, 0x02014b50, true); v.setUint16(c + 4, 20, true); meta(c + 6); o.set(nm, c + 46);
    const e = c + 46 + n; v.setUint32(e, 0x06054b50, true); v.setUint16(e + 8, 1, true); v.setUint16(e + 10, 1, true); v.setUint32(e + 12, 46 + n, true); v.setUint32(e + 16, c, true);
    return o;
  }
  function dxfBytes(P) { const s = toDXF(P), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }

  /* "3,5" = 3,50 m; "350" = 350 cm. Inteiro a partir de 20 é lido como centímetros. */
  function parseMeters(s) {
    s = String(s).trim().replace(',', '.');
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    const v = parseFloat(s);
    return !s.includes('.') && v >= 20 ? v / 100 : v;
  }

  return { newProject, clone, topology, analyze, setMeasure, removeMeasure, setThickness, addStroke, eraseSegment, addOpening, opSpan, opRefs, opFits, opNames,
    roomLabels, centroid, setLabel, syncLabels, solids, doorGeom, runLength, setDiagonal, removeDiagonal, toggleTilt, STAIR, draftStair, stairPlace, stairRefs, stairFits, stairInfo, stairK, saveStair, removeStair, SIDES, draftRoof, roofPreset, roofGeom, roof3D, roofsCross, saveRoof, removeRoof, toDXF, dxfBytes, zipOne, parseMeters, fmt, solve };
});
