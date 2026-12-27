/* Aba Croqui In Loco (antes "Teste"): monta cômodos retangulares pela ordem das medidas, com ou sem o sensor de giro.
   Desenho e armazenamento próprios: não lê nem grava os levantamentos. */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(); else root.Teste = f(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* Lados: 0 cima, 1 direita, 2 baixo, 3 esquerda. Andando no sentido horário, cada lado vira 90° do anterior. */
  const SIDE = ['parede de cima', 'parede da direita', 'parede de baixo', 'parede da esquerda'], TOL = 0.02, RAD = Math.PI / 180;

  /* Para onde o celular aponta, em graus no sentido horário. Vale deitado (ponta de cima) e em pé (câmera de trás). */
  function heading(al, be, ga) {
    const [a, b, c] = [al, be, ga].map(v => (v || 0) * RAD), s = Math.sin, k = Math.cos;
    const x = -s(a) * k(b) - (k(a) * s(c) + s(a) * s(b) * k(c)), y = k(a) * k(b) - (s(a) * s(c) - k(a) * s(b) * k(c));
    return Math.hypot(x, y) < 0.35 ? null : (Math.atan2(x, y) / RAD + 360) % 360;
  }
  /* Giro desde a referência, arredondado para 0, 90, 180 ou 270. */
  function turn(ref, now) { const d = ((now - ref + 540) % 360) - 180, q = Math.round(d / 90); return { d, q: (q + 4) % 4, ok: Math.abs(d - q * 90) <= 25 }; }
  /* Lado medido. Se ele já tem medida e o oposto não, é a conferência do oposto. */
  const guess = (base, q, m) => { const s = (base + q) % 4; return m[s] != null && m[(s + 2) % 4] == null ? (s + 2) % 4 : s; };
  function dims(m) { const w = m[0] != null ? m[0] : m[2], h = m[1] != null ? m[1] : m[3], gap = (a, b) => (a != null && b != null ? Math.abs(a - b) : 0); return { w, h, gw: gap(m[0], m[2]), gh: gap(m[1], m[3]) }; }
  const nextSide = m => { const d = dims(m); return d.w == null ? 0 : d.h == null ? 1 : -1; };
  /* Depois de cada lado confirmado, a referência acompanha o desvio lento do sensor. Lado corrigido à mão refaz a referência. */
  function adjust(ref, h, side) { const e = [0, 2].map(k => turn((ref.h + 90 * (side - ref.base + k + 8)) % 360, h).d).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)); return { ...ref, h: (ref.h + e * (Math.abs(e) <= 25 ? 0.5 : 1) + 360) % 360 }; }
  /* Parede por onde se sai apontando nessa direção: a seta da parede de cima vai para a direita. */
  const exit = (ref, q) => (ref.base + q + 1) % 4;
  /* Encaixe pela porta. Esquerda e direita são de quem olha para a porta, dentro de cada cômodo.
     at: ca, a = canto e distância no vizinho; w = largura; cb, b = canto e distância no cômodo novo (L = lado dele).
     Devolve o começo da porta (s) e do cômodo novo (n) ao longo da parede. */
  function doorFit(R, at, L) {
    const v = at.side % 2, R0 = v ? R.y : R.x, RL = v ? R.h : R.w, w = at.w || 0.8, near = at.side < 2;
    const s = at.a == null ? R0 + (RL - w) / 2 : (at.ca === 'l') === near ? R0 + at.a : R0 + RL - at.a - w;
    return { s, w, n: at.b == null ? s + (w - L) / 2 : (at.cb === 'l') !== near ? s - at.b : s + w + at.b - L };
  }
  function doorErr(R, at, L) {
    const RL = at.side % 2 ? R.h : R.w;
    if (at.a == null) return `Digite a distância do canto até a porta em ${R.name}. Encostada no canto é 0.`;
    if (at.w == null || at.w < 0.4 || at.w > 6) return 'Digite a largura da porta em metros, por exemplo 0,80.';
    if (at.a + at.w > RL + TOL) return `A porta não cabe nessa parede de ${R.name}, que tem ${RL.toFixed(2).replace('.', ',')} m.`;
    if (L == null) return '';
    if (at.b == null) return 'Digite a distância do canto até a porta no cômodo novo. Encostada no canto é 0.';
    return at.b + at.w > L + TOL ? `A porta não cabe na parede do cômodo novo, que tem ${L.toFixed(2).replace('.', ',')} m.` : '';
  }
  /* Canto do cômodo novo. at = { r, side, al: a (começo) | b (fim) | d (distância) | p (porta), d, t }. */
  function place(rooms, at, w, h) {
    const R = at && rooms.find(r => r.id === at.r); if (!R) return { x: 0, y: 0 };
    const v = at.side % 2 === 1, off = at.al === 'b' ? (v ? R.h - h : R.w - w) : at.al === 'd' ? at.d || 0 : at.al === 'p' ? doorFit(R, at, v ? h : w).n - (v ? R.y : R.x) : 0;
    return v ? { x: at.side === 1 ? R.x + R.w + at.t : R.x - at.t - w, y: R.y + off } : { x: R.x + off, y: at.side === 2 ? R.y + R.h + at.t : R.y - at.t - h };
  }
  const clash = (rooms, q) => rooms.find(r => Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x) > TOL && Math.min(r.y + r.h, q.y + q.h) - Math.max(r.y, q.y) > TOL) || null;
  /* O encosto só vale se os dois cômodos dividem um pedaço da parede. */
  const touches = (R, q, side) => (side % 2 ? Math.min(R.y + R.h, q.y + q.h) - Math.max(R.y, q.y) : Math.min(R.x + R.w, q.x + q.w) - Math.max(R.x, q.x)) > 0.05;
  /* ---------- Do teste para um levantamento novo ----------
     Faces no mesmo plano, ou de costas uma para a outra com uma parede no meio, viram um alinhamento só.
     As medidas vão para os lados certos e o motor do levantamento acerta as posições. */
  function toSurvey(C, rooms, t, name, doors = []) {
    const P = C.newProject(name); P.tDef = t; const F = [], over = (a, b) => Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
    rooms.forEach((r, i) => F.push({ i, s: 0, ax: 'y', f: r.y, out: -1, lo: r.x, hi: r.x + r.w }, { i, s: 1, ax: 'x', f: r.x + r.w, out: 1, lo: r.y, hi: r.y + r.h }, { i, s: 2, ax: 'y', f: r.y + r.h, out: 1, lo: r.x, hi: r.x + r.w }, { i, s: 3, ax: 'x', f: r.x, out: -1, lo: r.y, hi: r.y + r.h }));
    const up = F.map((_, i) => i), top = i => (up[i] === i ? i : (up[i] = top(up[i])));
    const pair = []; F.forEach((a, i) => F.forEach((b, j) => { if (j <= i || a.ax !== b.ax) return; const same = a.out === b.out, g = a.out > 0 ? b.f - a.f : a.f - b.f;
      if (same ? Math.abs(a.f - b.f) <= TOL : g > -0.03 && g < 0.4 && over(a, b) > 0.05) pair.push([same ? Math.abs(a.f - b.f) : 1 + Math.max(0, g), i, j]); }));
    /* Só junta se as faces do mesmo lado continuam no mesmo plano: paredes quase alinhadas não viram uma só. */
    const flat = L => [1, -1].every(o => { const f = L.filter(e => e.out === o).map(e => e.f); return !f.length || Math.max(...f) - Math.min(...f) <= 0.03; });
    pair.sort((a, b) => a[0] - b[0]).forEach(([, i, j]) => { const u = top(i), v = top(j); if (u !== v && flat(F.filter((_, k) => top(k) === u || top(k) === v))) up[u] = v; });
    const mean = L => L.reduce((s, e) => s + e.f, 0) / L.length, id = {};
    F.forEach((_, i) => { const k = top(i); if (id[k]) return; const G = F.filter((_, j) => top(j) === k), p = G.filter(e => e.out > 0), q = G.filter(e => e.out < 0), both = p.length && q.length, w = both ? Math.max(0.05, mean(q) - mean(p)) : t;
      id[k] = 'L' + P.next++; P.lines[id[k]] = { axis: G[0].ax, pos: both ? (mean(p) + mean(q)) / 2 : mean(G) + (G[0].out * w) / 2, t: +w.toFixed(3) }; });
    const line = (i, s) => id[top(i * 4 + s)], at = l => P.lines[l].pos, W = {};
    F.forEach(e => { const l = line(e.i, e.s), [a, b] = e.ax === 'x' ? [line(e.i, 0), line(e.i, 2)] : [line(e.i, 3), line(e.i, 1)]; (W[l] = W[l] || []).push([a, b]); });
    for (const l in W) { const L = W[l].sort((a, b) => at(a[0]) - at(b[0])), o = []; for (const [a, b] of L) { const u = o[o.length - 1]; if (u && at(a) <= at(u[1]) + 1e-9) { if (at(b) > at(u[1])) u[1] = b; } else o.push([a, b]); } o.forEach(([a, b]) => P.walls.push({ id: 'w' + P.next++, line: l, a, b })); }
    let Q = P, lost = 0; const T0 = C.topology(Q); if (T0.rooms.length < rooms.length) return { ok: false };
    rooms.forEach((r, i) => { const m = r.m || [r.w, r.h, null, null], [u, d, l, e] = [line(i, 0), line(i, 2), line(i, 3), line(i, 1)];
      [[u, 1, l, e], [e, -1, u, d], [d, -1, l, e], [l, 1, u, d]].forEach((k, s) => { if (m[s] == null) return; const run = C.topology(Q).runs.find(x => x.key === k.join('|')), x = run && C.setMeasure(Q, run, m[s]); if (x && x.ok) Q = x.P; else lost++; });
      /* O nome vai sempre, até "Cômodo 2": o levantamento numera em outra ordem. */
      const k = [u, 1, l, e].join('|'), R = C.topology(Q).rooms.find(x => x.keys.includes(k)); if (R) Q = C.setLabel(Q, R, { name: r.name }); });
    /* A posição que veio da porta foi medida: não vira pendência. Se não fechar, fica pendente. */
    const idx = e => rooms.findIndex(r => r.id === e), D = doors.map(d => ({ ...d, i: idx(d.a), j: idx(d.b) })).filter(d => d.i >= 0 && d.j >= 0), sides = d => (d.side % 2 ? [0, 2] : [3, 1]);
    D.forEach(d => { const L = [d.i, d.j].flatMap(i => sides(d).map(s => line(i, s)));
      for (const u of C.topology(Q).runs) { const A = C.analyze(Q); if (!A.missing.length) break; if (!L.includes(u.p) || !L.includes(u.q) || Q.meas.some(m => m.key === u.key)) continue;
        const x = C.setMeasure(Q, u, +C.runLength(P, u).toFixed(3)); if (!x || !x.ok) continue; const B = C.analyze(x.P); if (B.missing.length < A.missing.length && B.conflicts.length <= A.conflicts.length) { Q = x.P; break; } } });
    let noDoor = 0; D.forEach(d => { const l = line(d.i, d.side), c = d.s + d.w / 2, w = Q.walls.find(e => e.line === l && Q.lines[e.a].pos < c && Q.lines[e.b].pos > c), x = w && C.addOpening(Q, w.id, 'door', c, 1); if (!x || !x.ok) { noDoor++; return; }
      const [lo, hi] = sides(d), near = d.side < 2, from = (i, h, v, st) => ((h === 'l') === st ? { ref: line(i, lo), dir: 1, d: v } : { ref: line(i, hi), dir: -1, d: v }), o = x.P.ops.find(e => e.id === x.id);
      const fit = [from(d.i, d.ca, d.da, near), from(d.j, d.cb, d.db, !near)].find(k => C.opFits(x.P, { ...o, ...k, w: d.w })); if (fit) Object.assign(o, fit, { w: d.w, ok: true }); else o.w = Math.min(o.w, d.w); Q = x.P; });
    const A = C.analyze(Q); return { ok: true, P: Q, lost, noDoor, missing: A.missing.length, conflicts: A.conflicts.length };
  }
  const pure = { toSurvey, adjust, exit, doorFit, doorErr, SIDE, heading, turn, guess, dims, nextSide, place, clash, touches };
  if (typeof document === 'undefined') return pure;

  /* ---------- Tela ---------- */
  const KEY = 'levanta.teste.v1', NAMES = ['Sala', 'Cozinha', 'Quarto', 'Suíte', 'Banheiro', 'Lavanderia', 'Circulação', 'Varanda'];
  const $ = s => document.querySelector(s), fmt = v => v.toFixed(2).replace('.', ','), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let H, S, open = false, sending = null, undo = [], val = '', err = '', sel = null, sensor = false, now = null, trail = [], ref = null, mark = null, adj = false, lost = false;
  const blank = () => ({ v: 1, n: 1, t: 0.15, rooms: [], doors: [], last: null, cur: null, hit: 0, total: 0 });
  const fresh = at => ({ m: [null, null, null, null], side: 0, at });
  function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1 && Array.isArray(s.rooms)) return { ...s, doors: s.doors || [] }; } catch (e) { /* começa vazio */ } return blank(); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { H.toast('Não foi possível salvar o croqui neste aparelho.'); } }
  function act(f) { undo.push(JSON.stringify(S)); if (undo.length > 60) undo.shift(); f(); err = ''; save(); draw(); }
  const newRef = () => { ref = null; mark = null; lost = false; };
  const here = () => S.rooms.find(r => r.id === S.last) || S.rooms[S.rooms.length - 1];
  const fld = v => (v == null ? '' : String(+v.toFixed(3)).replace('.', ','));
  function pick(s) { S.cur.side = s; val = S.cur.m[s] != null ? fmt(S.cur.m[s]) : ''; err = ''; if (mark && mark.d == null) { ref.base = s; mark.side = s; } }
  function show() { open = true; S = load(); undo = []; sel = null; sending = null; adj = false; newRef(); if (!S.rooms.length && !S.cur) S.cur = fresh(null); if (S.cur) { S.cur.side = nextSide(S.cur.m); val = ''; } $('#lab').hidden = false; draw(); }
  function hide() { open = false; stop(); const l = $('#lab'); if (l) l.hidden = true; }

  function curRoom() { const c = S.cur, d = dims(c.m), w = d.w != null ? d.w : d.h != null ? d.h * 1.25 : 3.5, h = d.h != null ? d.h : d.w != null ? d.w * 0.8 : 2.8; return { ...place(S.rooms, c.at, w, h), w, h, kw: d.w != null, kh: d.h != null, gw: d.gw, gh: d.gh }; }

  function plan(W, HH) {
    const c = S.cur, q = c && curRoom(), par = c && c.at && S.rooms.find(r => r.id === c.at.r), view = q ? [q].concat(par ? [par] : []) : S.rooms, t = S.t;
    const x0 = Math.min(...view.map(r => r.x)) - t, y0 = Math.min(...view.map(r => r.y)) - t, x1 = Math.max(...view.map(r => r.x + r.w)) + t, y1 = Math.max(...view.map(r => r.y + r.h)) + t, k = Math.min((W - 60) / (x1 - x0), (HH - 44) / (y1 - y0), 110);
    const X = x => W / 2 + (x - (x0 + x1) / 2) * k, Y = y => HH / 2 + (y - (y0 + y1) / 2) * k, rc = (r, e, a) => `<rect x="${X(r.x - e)}" y="${Y(r.y - e)}" width="${(r.w + 2 * e) * k}" height="${(r.h + 2 * e) * k}" ${a}/>`;
    const ends = (r, s, e = 0) => [[X(r.x), Y(r.y - e), X(r.x + r.w), Y(r.y - e)], [X(r.x + r.w + e), Y(r.y), X(r.x + r.w + e), Y(r.y + r.h)], [X(r.x + r.w), Y(r.y + r.h + e), X(r.x), Y(r.y + r.h + e)], [X(r.x - e), Y(r.y + r.h), X(r.x - e), Y(r.y)]][s];
    const line = (p, a) => `<line x1="${p[0]}" y1="${p[1]}" x2="${p[2]}" y2="${p[3]}" ${a}/>`, side = s => `role="button" aria-label="${SIDE[s]}"`;
    let o = S.rooms.map(r => rc(r, t, 'fill="#10231f"')).join('') + (q ? rc(q, t, `fill="${q.kw && q.kh ? '#10231f' : '#9aa8a2'}"`) : '') + S.rooms.map(r => rc(r, 0, `fill="${sel === r.id ? '#dff2ea' : '#fff'}" data-room="${r.id}"`)).join('') + (q ? rc(q, 0, 'fill="#fffaf3"') : '');
    const gap = (R, sd, s, w, tt) => { const v = sd % 2, f = [R.y - tt, R.x + R.w, R.y + R.h, R.x - tt][sd], [x, y, a, b] = v ? [f, s, tt, w] : [s, f, w, tt]; return `<rect x="${X(x)}" y="${Y(y)}" width="${a * k}" height="${b * k}" fill="#fff" stroke="#0a7a5c" stroke-width="1.5" data-door pointer-events="none"/>`; };
    S.doors.forEach(d => { const R = S.rooms.find(r => r.id === d.a); if (R) o += gap(R, d.side, d.s, d.w, d.t); });
    if (par && c.at.al === 'p') { const v = c.at.side % 2, d = doorFit(par, c.at, v ? q.h : q.w); o += gap(par, c.at.side, d.s, d.w, c.at.t); }
    S.rooms.forEach(r => { const rot = r.w < r.h * 0.6, w = (rot ? r.h : r.w) * k, h = (rot ? r.w : r.h) * k, fs = Math.min(14, w / 6.2, h / 3.2); if (fs < 7) return; o += `<text x="${X(r.x + r.w / 2)}" y="${Y(r.y + r.h / 2)}" text-anchor="middle" font-size="${fs}" fill="#10231f" pointer-events="none"${rot ? ` transform="rotate(-90 ${X(r.x + r.w / 2)} ${Y(r.y + r.h / 2)})"` : ''}><tspan font-weight="650">${esc(r.name)}</tspan><tspan x="${X(r.x + r.w / 2)}" dy="1.25em" fill="#5a6b66">${fmt(r.w)} × ${fmt(r.h)}</tspan></text>`; });
    if (!q) S.rooms.forEach(r => { for (let s = 0; s < 4; s++) o += line(ends(r, s, t / 2), `stroke="transparent" stroke-width="30" data-wall="${r.id}:${s}" ${side(s)}`); });
    else if (!c.ph) for (let s = 0; s < 4; s++) { const on = c.side === s, p = ends(q, s), v = c.m[s], mx = (p[0] + p[2]) / 2, my = (p[1] + p[3]) / 2, ix = [0, -1, 0, 1][s] * 15, iy = [1, 0, -1, 0][s] * 15;
      if (on) o += line(p, 'stroke="#e0701a" stroke-width="7" stroke-linecap="round" marker-end="url(#ar)"');
      if (v != null) o += `<text x="${mx + ix}" y="${my + iy}" text-anchor="middle" dominant-baseline="central" font-size="14" font-weight="650" fill="#0a7a5c"${s % 2 ? ` transform="rotate(-90 ${mx + ix} ${my + iy})"` : ''}>${fmt(v)}</text>`;
      o += line(p, `stroke="transparent" stroke-width="44" data-side="${s}" ${side(s)}`); }
    return `<svg class="lp" viewBox="0 0 ${W} ${HH}" width="${W}" height="${HH}" style="fill:initial;stroke:none"><defs><marker id="ar" markerWidth="4" markerHeight="4" refX="2" refY="2" orient="auto"><path d="M0 0L4 2L0 4z" fill="#e0701a"/></marker></defs>${o}</svg>`;
  }

  const btn = (id, s, c = 'sec') => `<button class="btn ${c}" id="${id}">${s}</button>`, seg = (a, L, cur) => `<div class="seg">${L.map(([v, s]) => `<button data-${a}="${v}" aria-pressed="${v === cur}">${s}</button>`).join('')}</div>`;
  function sensorBox() {
    if (!sensor) return `<button class="lnk" id="tSen">Detectar direção pelo giro do celular</button>`;
    const c = S.cur, old = lost ? 'A direção se perdeu quando o app saiu da tela. ' : '';
    if (!c) return `<div class="sen"><p role="status">${ref ? `Você está em ${esc(here().name)}. Na porta para o próximo cômodo, aponte o celular para fora e marque.` : old + 'Toque na parede do próximo cômodo. A primeira marcação dele refaz a direção.'}<small id="tDeg"></small></p>${ref ? btn('tExit', 'Marcar porta', '') : ''}<button class="lnk" id="tOff">Desligar</button></div>`;
    const msg = !mark ? (ref ? 'Aponte o celular na direção da trena e marque.' : S.rooms.length || lost ? old + 'Aponte na direção da seta laranja e marque. Se vai medir outro lado, toque nele antes.' : `Primeira medida do cômodo: aponte na direção da trena e marque. Será a ${SIDE[c.side]}.`) : mark.d == null ? `Direção de referência: ${SIDE[mark.side]}.` : !mark.ok ? `Girou ${Math.abs(Math.round(mark.d))}°, entre duas direções. Marque de novo ou toque no lado certo.` : `Girou ${Math.abs(Math.round(mark.d))}°: ${SIDE[mark.side]}. Errou? Toque no lado certo.`;
    return `<div class="sen${mark && mark.ok === false ? ' bad' : ''}"><p role="status">${msg}<small id="tDeg"></small></p>${btn('tMark', 'Marcar', '')}<button class="lnk" id="tOff">Desligar</button></div>`;
  }
  /* Encaixe no vizinho. Na porta de saída pede só o que se mede desse lado. */
  function fitBox(first) {
    const a = S.cur.at, v = a.side % 2, R = S.rooms.find(r => r.id === a.r), hand = (k, cur) => seg(k, [['l', 'Canto esquerdo'], ['r', 'Canto direito']], cur), inp = (k, s, x) => `<label class="f">${s}<input data-in="${k}" inputmode="decimal" autocomplete="off" value="${fld(x)}"></label>`;
    return `<p class="f">Posição em relação a ${esc(R.name)}</p>${seg('al', [['p', 'Pela porta'], ['a', v ? 'Canto de cima' : 'Canto da esquerda'], ['b', v ? 'Canto de baixo' : 'Canto da direita'], ['d', 'Distância']], a.al)}${a.al === 'd' ? inp('d', `Do canto ${v ? 'de cima' : 'da esquerda'} de ${esc(R.name)} até o cômodo novo (m)`, a.d) : ''}${a.al === 'p' ? `<p class="f">Em ${esc(R.name)}, de frente para a porta, medir do</p>${hand('ca', a.ca)}<div class="two">${inp('a', 'Canto até a porta (m)', a.a)}${inp('w', 'Largura da porta (m)', a.w)}</div>${first ? '' : `<p class="f">No cômodo novo, de frente para a mesma porta, medir do</p>${hand('cb', a.cb)}${inp('b', 'Canto até a porta (m)', a.b)}`}` : ''}<p class="f">Espessura da parede entre eles</p>${seg('t', [0.1, 0.15, 0.2, 0.25].map(x => [x, Math.round(x * 100) + ' cm']), a.t)}`;
  }
  function panel() {
    const c = S.cur;
    if (c && c.ph) return `<h2>Próximo cômodo: na ${SIDE[c.at.side]} de ${esc(S.rooms.find(r => r.id === c.at.r).name)}</h2><p class="sub">Parede errada? Cancele e toque na certa.</p>${fitBox(true)}${err ? `<p class="emsg" role="alert">${esc(err)}</p>` : ''}<div class="row">${btn('tCancel', 'Cancelar')}${btn('tIn', 'Medir o cômodo', '')}</div>`;
    if (c && c.side >= 0) { const s = c.side, d = dims(c.m), chk = c.m[(s + 2) % 4] != null && c.m[s] == null;
      return `<h2>${chk ? 'Confira' : 'Meça'} este lado: ${SIDE[s]}</h2>${sensorBox()}<div class="disp${err ? ' err' : ''}" id="tVal">${val || '<span style="color:#9aa8a2">0,00</span>'} <span class="r">m, de face a face</span></div>${err ? `<p class="emsg" role="alert">${err}</p>` : ''}
        <div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, ',', 0, '⌫'].map(k => `<button data-k="${k}"${k === '⌫' ? ' aria-label="Apagar dígito"' : ''}>${k}</button>`).join('')}</div>
        <div class="row">${d.w != null && d.h != null ? btn('tBackSum', 'Voltar') : S.rooms.length ? btn('tCancel', 'Cancelar') : undo.length ? btn('tUndo', 'Desfazer') : ''}${btn('tSave', 'Salvar medida', '')}</div>`; }
    if (c) { const q = curRoom(), g = Math.max(q.gw, q.gh), v = c.at && c.at.side % 2, both = c.m.every(x => x != null);
      return `<h2>${fmt(q.w)} × ${fmt(q.h)} m, ${fmt(q.w * q.h)} m²</h2>${g > TOL ? `<p class="note bad">Lados opostos com ${Math.round(g * 100)} cm de diferença. Meça de novo tocando no lado. Se estiver certo, o cômodo não é retangular e esta aba não serve para ele.</p>` : both ? '<p class="note ok">Os quatro lados conferem.</p>' : ''}
        ${c.at ? fitBox(false) : ''}
        ${err ? `<p class="emsg" role="alert">${esc(err)}</p>` : ''}<div class="row">${both ? '' : btn('tChk', 'Conferir lados')}${btn('tDone', 'Concluir cômodo', '')}</div><div class="row">${btn('tUndo', 'Desfazer')}${S.rooms.length ? btn('tCancel', 'Cancelar') : ''}</div>`; }
    const r = S.rooms.find(e => e.id === sel);
    if (r) return `<h2>${esc(r.name)}: ${fmt(r.w * r.h)} m²</h2><div class="seg">${NAMES.map(n => `<button data-n="${n}" aria-pressed="${r.name === n}">${n}</button>`).join('')}</div><div class="row">${btn('tDel', 'Apagar cômodo', 'del')}${btn('tClose', 'Pronto', '')}</div>`;
    if (adj) return `<h2>Apagar todo este croqui?</h2><p class="sub">Seus levantamentos não são afetados.</p><div class="row">${btn('tNo', 'Cancelar')}${btn('tYes', 'Apagar croqui', 'del')}</div>`;
    if (sending) { const n = sending, more = [n.noDoor ? (n.noDoor === 1 ? '1 porta não pôde ser levada. Coloque-a lá.' : `${n.noDoor} portas não puderam ser levadas. Coloque-as lá.`) : '',n.missing ? (n.missing === 1 ? 'Falta 1 medida, que vai aparecer com ±.' : `Faltam ${n.missing} medidas, que vão aparecer com ±.`) : '', n.conflicts || n.lost ? 'Há medidas que não fecham entre si. O levantamento vai mostrar quais rever.' : ''].filter(Boolean).join(' ');
      return `<h2>Criar um levantamento com este desenho?</h2><p class="sub">Ele entra como levantamento novo, com as medidas que você digitou. Os que já existem não mudam, e o desenho continua aqui no Croqui In Loco.</p>${more ? `<p class="note">${more}</p>` : ''}<div class="row">${btn('tNo', 'Cancelar')}${btn('tGo', 'Criar', '')}</div>`; }
    return `<h2>Toque na parede onde encosta o próximo cômodo</h2><p class="sub">${S.rooms.length} ${S.rooms.length === 1 ? 'cômodo' : 'cômodos'}, ${fmt(S.rooms.reduce((a, e) => a + e.w * e.h, 0))} m². Toque dentro de um cômodo para dar nome, apagar ou dizer que você está nele.${S.total ? ` O sensor acertou ${S.hit} de ${S.total}.` : ''}</p>${sensor ? sensorBox() : ''}<div class="row">${btn('tSend', 'Enviar para Levantamentos', '')}</div><div class="row">${undo.length ? btn('tUndo', 'Desfazer') : ''}${btn('tClear', 'Limpar croqui')}</div>`;
  }

  /* Só o desenho: refazer o painel durante a digitação fecharia o teclado e perderia o toque no botão. */
  function stage() {
    const st = $('#tStage'), b = st.getBoundingClientRect(), all = (a, f) => st.querySelectorAll(`[data-${a}]`).forEach(e => (e.onclick = () => f(e.dataset[a]))); st.innerHTML = plan(b.width, b.height);
    all('side', s => { if (S.cur.ph) return; pick(+s); draw(); });
    all('wall', s => { if (sending || adj) return; const [r, w] = s.split(':'); enter(r, +w, 'a'); });
    all('room', r => { if (S.cur || sending || adj) return; sel = r; S.last = r; save(); draw(); });
  }
  function enter(r, side, al) { act(() => { sel = null; S.cur = { ...fresh({ r, side, al, d: 0, t: S.t, ca: 'l', cb: 'l', a: null, b: null, w: null }), ph: 1 }; val = ''; mark = null; }); }
  function draw() {
    if (!open) return; const l = $('#lab'), old = l.querySelector('.lpanel'), was = old && [old.querySelector('h2').textContent, old.scrollTop];
    l.innerHTML = `<div class="ltop"><div class="tabs" role="tablist"><button role="tab" aria-selected="false" id="tHome">Levantamentos</button><button role="tab" aria-selected="true">Croqui In Loco</button></div></div><div class="stage" id="tStage"></div><div class="lpanel">${panel()}</div>`;
    const pn = l.querySelector('.lpanel'); if (was && was[0] === pn.querySelector('h2').textContent && !err) pn.scrollTop = was[1];
    const em = pn.querySelector('.emsg'); if (em) em.scrollIntoView({ block: 'nearest' });
    stage();
    const on = (id, f) => { const e = $(id); if (e) e.onclick = f; }, all = (a, f) => l.querySelectorAll(`[data-${a}]`).forEach(e => (e.onclick = () => f(e.dataset[a])));
    on('#tHome', H.home); all('k', key); on('#tSave', store);
    all('n', n => act(() => { S.rooms.find(r => r.id === sel).name = n; }));
    all('al', a => act(() => { S.cur.at.al = a; })); all('t', t => act(() => { S.cur.at.t = +t; S.t = +t; }));
    all('ca', x => act(() => { S.cur.at.ca = x; })); all('cb', x => act(() => { S.cur.at.cb = x; }));
    l.querySelectorAll('[data-in]').forEach(e => (e.oninput = () => { S.cur.at[e.dataset.in] = parse(e.value); save(); stage(); }));
    on('#tIn', () => { const a = S.cur.at, m = a.al === 'p' ? doorErr(S.rooms.find(r => r.id === a.r), a, null) : ''; if (m) { err = m; return draw(); } act(() => { delete S.cur.ph; }); });
    on('#tBackSum', () => { S.cur.side = -1; val = ''; mark = null; draw(); }); on('#tChk', () => { pick(S.cur.m[2] == null && S.cur.m[0] != null ? 2 : S.cur.m[0] == null ? 0 : S.cur.m[3] == null ? 3 : 1); mark = null; draw(); });
    on('#tCancel', () => act(() => { S.cur = null; val = ''; mark = null; })); on('#tDone', done);
    on('#tUndo', () => { S = JSON.parse(undo.pop()); val = ''; err = ''; mark = null; if (!S.cur && !S.rooms.length) S.cur = fresh(null); save(); draw(); });
    on('#tDel', () => act(() => { S.rooms = S.rooms.filter(r => r.id !== sel); S.doors = S.doors.filter(d => d.a !== sel && d.b !== sel); sel = null; if (!S.rooms.length) S.cur = fresh(null); })); on('#tClose', () => { sel = null; draw(); });
    on('#tClear', () => { adj = true; draw(); }); on('#tNo', () => { adj = false; sending = null; draw(); }); on('#tSend', () => { const x = toSurvey(Core, S.rooms, S.t, 'Croqui ' + new Date().toLocaleDateString('pt-BR').slice(0, 5), S.doors); if (!x.ok) return H.toast('Não consegui transformar este desenho em levantamento. Confira se os cômodos encostam certo.'); sending = x; draw(); });
    on('#tGo', () => { const p = sending.P; sending = null; hide(); H.send(p); }); on('#tYes', () => act(() => { adj = false; S = { ...blank(), t: S.t, cur: fresh(null) }; newRef(); }));
    on('#tSen', start); on('#tOff', () => { stop(); draw(); }); on('#tMark', marking); on('#tExit', leaving); live();
  }
  const parse = s => { const v = Core.parseMeters(s); return isFinite(v) ? v : null; };
  function key(k) { err = ''; if (k === '⌫') val = val.slice(0, -1); else if (k === ',') { if (!val.includes(',')) val = (val || '0') + ','; } else if (val.length < 7 && !/,\d{3}$/.test(val)) val += k; draw(); }
  function store() {
    const v = parse(val), c = S.cur; if (v == null || v < 0.2 || v > 60) { err = v > 60 ? 'Mais de 60 m. Faltou a vírgula?' : 'Digite a medida em metros, por exemplo 3,45.'; return draw(); }
    act(() => { if (mark && mark.d != null) { S.total++; if (mark.ok && mark.side === c.side) S.hit++; if (ref) ref = adjust(ref, mark.h, c.side); } c.m[c.side] = v; c.side = nextSide(c.m); val = ''; mark = null; });
  }
  function done() {
    const q = curRoom(), at = S.cur.at, R = at && S.rooms.find(r => r.id === at.r), x = clash(S.rooms, q);
    if (Math.max(q.gw, q.gh) > TOL) { err = 'Corrija a diferença entre os lados opostos antes de concluir.'; return draw(); }
    if (at && at.al === 'p' && (err = doorErr(R, at, at.side % 2 ? q.h : q.w))) return draw();
    if (at && at.al === 'd' && at.d == null) { err = 'Digite a distância em metros, por exemplo 0,50.'; return draw(); }
    if (x) { err = `Ficaria em cima de ${x.name}. Confira as medidas, o alinhamento e a parede escolhida.`; return draw(); }
    if (R && !touches(R, q, at.side)) { err = `Com essa distância, o cômodo não encosta em ${R.name}.`; return draw(); }
    act(() => { S.rooms.push({ id: 'r' + S.n, name: 'Cômodo ' + S.n, x: q.x, y: q.y, w: q.w, h: q.h, m: S.cur.m.slice() }); if (at && at.al === 'p') { const f = doorFit(R, at, at.side % 2 ? q.h : q.w); S.doors.push({ a: R.id, b: 'r' + S.n, side: at.side, s: f.s, w: f.w, t: at.t, ca: at.ca, da: at.a, cb: at.cb, db: at.b }); } S.last = 'r' + S.n; S.n++; S.cur = null; mark = null; });
  }

  /* ---------- Sensor de giro ---------- */
  let seen = 0;
  /* Fora da tela o iPhone para o sensor, e o ângulo pode recomeçar de outro ponto. */
  function away() { if (!sensor || !ref) return; newRef(); lost = true; trail = []; seen = 0; draw(); }
  function hear(e) { if (e.alpha == null) return; now = heading(e.alpha, e.beta, e.gamma); const t = Date.now(); if (ref && seen && t - seen > 4000) away(); seen = t; if (now != null) trail.push([t, now]); while (trail.length && t - trail[0][0] > 400) trail.shift(); live(); }
  function live() { const d = $('#tDeg'); if (d) d.textContent = !trail.length ? ' Esperando o sensor…' : now == null ? ' Deite o celular ou aponte a câmera para a parede.' : ref ? ` Agora: ${Math.round(Math.abs(turn(ref.h, now).d))}° da referência.` : ''; }
  async function start() {
    const D = window.DeviceOrientationEvent; if (!D) return H.toast('Este aparelho não tem sensor de giro. Continue tocando nos lados.');
    try { if (D.requestPermission && (await D.requestPermission()) !== 'granted') return H.toast('Sem permissão para o sensor. Continue tocando nos lados, ou feche e abra o app para o iPhone perguntar de novo.'); } catch (e) { return H.toast('O iPhone não liberou o sensor. Continue tocando nos lados.'); }
    if (!open) return; sensor = true; trail = []; seen = 0; now = null; newRef(); addEventListener('deviceorientation', hear); draw();
  }
  function stop() { sensor = false; removeEventListener('deviceorientation', hear); newRef(); }
  function aim() {
    if (!trail.length || now == null || Date.now() - trail[trail.length - 1][0] > 1500) { H.toast('O sensor ainda não respondeu. Segure o celular deitado, apontando na direção da trena.'); return null; }
    /* Média dos últimos instantes; muito balanço é recusado. */
    const o = trail.map(p => turn(now, p[1]).d); if (Math.max(...o) - Math.min(...o) > 12) { H.toast('O celular estava girando. Pare um instante e marque de novo.'); return null; }
    return (now + o.reduce((a, b) => a + b, 0) / o.length + 360) % 360;
  }
  function leaving() {
    const h = aim(); if (h == null) return; const t = turn(ref.h, h); if (!t.ok) return H.toast('Ficou entre duas direções. Aponte reto para fora da porta e marque de novo, ou toque na parede.');
    enter(here().id, exit(ref, t.q), 'p');
  }
  function marking() {
    const h = aim(), c = S.cur; if (h == null) return;
    if (!ref) { lost = false; ref = { h, base: c.side }; mark = { d: null, side: c.side }; }
    else { const t = turn(ref.h, h); mark = { h, d: t.d, ok: t.ok, side: c.side }; if (t.ok) { const s = guess(ref.base, t.q, c.m); const keep = val; pick(s); if (keep && c.m[s] == null) val = keep; mark.side = s; } }
    draw();
  }
  return { ...pure, init(h) { H = h; addEventListener('resize', () => { if (open) stage(); }); document.addEventListener('visibilitychange', () => { if (document.hidden) away(); }); }, show, hide, on: () => open };
});
