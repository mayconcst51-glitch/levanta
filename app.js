(function () {
  'use strict';
  const C = window.Core, $ = s => document.querySelector(s), KEY = 'levanta.v1.';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const I = { back: ic('<path d="M15 5l-7 7 7 7"/>'), undo: ic('<path d="M8 5L4 9l4 4"/><path d="M4 9h10a6 6 0 010 12h-3"/>'), redo: ic('<path d="M16 5l4 4-4 4"/><path d="M20 9H10a6 6 0 000 12h3"/>'),
    x: ic('<path d="M6 6l12 12M18 6L6 18"/>'), fit: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), del: ic('<path d="M9 6h11v12H9l-6-6z"/><path d="M12 10l4 4M16 10l-4 4"/>'),
    rect: ic('<path d="M5 6h14v12H5z"/><path d="M3 4h4v4H3zM17 16h4v4h-4z" fill="currentColor"/>'),
    draw: ic('<path d="M4 20l1-5L16 4l4 4L9 19z"/>'), pan: ic('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>'),
    door: ic('<path d="M4 20V5M4 5a15 15 0 0115 15M2 20h20"/>'), window: ic('<path d="M3 8h18v8H3zM3 12h18"/>'), gap: ic('<path d="M3 8h5v8H3M21 8h-5v8h5"/>'), tilt: ic('<path d="M5 21L14 3M10 21L19 3M3 21h18"/>'), stair: ic('<path d="M3 20h5v-5h5v-5h5V5h3"/>'), roof: ic('<path d="M2 13L12 4l10 9M6 10v10h12V10"/>'), turn: ic('<path d="M19 12a7 7 0 11-2-5M18 3v4h-4"/>'), erase: ic('<path d="M5 14L14 5l6 6-8 8H8z"/><path d="M10 9l6 6"/>') };
  const COL = { ink: '#10231f', mute: '#5a6b66', go: '#0a7a5c', warn: '#9a4a00', bad: '#b3192b', win: '#0b5cad', roof: '#a8431b' };

  let P = null, T, A, W = null, undo = [], redo = [], tool = 'draw', V = { k: 40, x: 0, y: 0 }, hits = [], boxes = [], hidden = 0, stroke = null, focus = null, walk = false, draft = null, corner = null, hover = null;
  const cv = $('#cv'), g = cv.getContext('2d');

  /* ---------- Armazenamento ---------- */
  const mem = {}; let store = null;
  try { localStorage.setItem(KEY + 't', '1'); localStorage.removeItem(KEY + 't'); store = localStorage; } catch (e) { /* memória */ }
  const db = {
    all() { const o = []; if (!store) return Object.values(mem).map(s => JSON.parse(s));
      for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k.startsWith(KEY)) try { o.push(JSON.parse(store.getItem(k))); } catch (e) { /* ignora corrompido */ } } return o; },
    put(p) { const s = JSON.stringify(p); if (!store) { mem[p.id] = s; return; } try { store.setItem(KEY + p.id, s); } catch (e) { toast('Não foi possível salvar: memória do aparelho cheia. Exporte um backup agora.'); } },
    del(id) { if (store) store.removeItem(KEY + id); else delete mem[id]; } };

  let tt; function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 4200); }

  function commit(N) {
    undo.push(JSON.stringify(P)); if (undo.length > 80) undo.shift(); redo = [];
    P = N; C.syncLabels(P); P.updated = Date.now(); db.put(P); refresh();
  }
  function refresh() { T = C.topology(P); A = C.analyze(P, T); W = C.view(P); paintStatus(); draw();
    $('#bTitle').textContent = P.name; $('#bUndo').disabled = !undo.length; $('#bRedo').disabled = !redo.length; }
  function step(from, to) { if (!from.length) return; to.push(JSON.stringify(P)); P = JSON.parse(from.pop()); db.put(P); refresh(); }

  /* ---------- Tela inicial ---------- */
  function home() {
    P = null; Teste.hide(); closeSheet(); if (newV) $('#toast').hidden = true; $('#editor').hidden = true; const h = $('#home'); h.hidden = false;
    const L = db.all().sort((a, b) => b.updated - a.updated);
    h.innerHTML = `<div class="tabs" role="tablist"><button role="tab" aria-selected="true">Levantamentos</button><button role="tab" aria-selected="false" id="hTest">Croqui In Loco</button></div>` + updCard() + `<h1>Levantamentos</h1><p class="sub">${L.length ? 'Tudo fica salvo neste aparelho.' : 'Risque a planta com o dedo, digite as medidas da trena e saia da obra sabendo que nada faltou.'}</p>` +
      (store ? '' : '<p class="note bad">Este navegador não permite salvar. Exporte um backup antes de fechar.</p>') +
      (L.length ? `<ul class="list">${L.map(p => { const a = C.analyze(p), r = C.topology(p).rooms.length;
        return `<li><button data-id="${esc(p.id)}"><b>${esc(p.name)}</b><small>${p.addr ? esc(p.addr) + ' · ' : ''}${r} ${r === 1 ? 'cômodo' : 'cômodos'} · ${summary(a, p)} · ${new Date(p.updated).toLocaleDateString('pt-BR')}</small></button></li>`; }).join('')}</ul>` : '') +
      `<div class="fab"><button class="btn" id="hNew">Novo levantamento</button><button class="btn sec" id="hImp">Abrir backup</button></div>` + (inClaude ? '<p class="share"><claude-share></claude-share></p>' : '') +
      `<p class="ver">Versão ${C.VERSION}${canUpd ? ' <button id="hUpd">Procurar atualização</button>' : ''}</p>`; bindUpd(h);
    $('#hTest').onclick = () => { h.hidden = true; Teste.show(); };
    if (canUpd) $('#hUpd').onclick = () => lookUpd(true);
    h.querySelectorAll('[data-id]').forEach(b => (b.onclick = () => open(db.all().find(p => p.id === b.dataset.id))));
    $('#hNew').onclick = () => { const n = db.all().length + 1; const p = C.newProject('Levantamento ' + n); db.put(p); open(p); };
    $('#hImp').onclick = () => { const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json';
      f.onchange = async () => { try { const p = JSON.parse(await f.files[0].text()); C.solids(p); C.analyze(p); C.toDXF(p); if (p.v !== 1) throw 0;
        if (db.all().some(q => q.id === p.id)) { p.id = C.newProject().id; p.name += ' (cópia)'; } db.put(p); open(p); } catch (e) { toast('Esse arquivo não é um backup válido do Levanta.'); } }; f.click(); };
  }
  const plural = (n, a, b) => n + ' ' + (n === 1 ? a : b);
  function summary(a, p) { if (!p.walls.length) return 'vazio'; if (a.conflicts.length) return 'há medidas que não fecham'; const n = a.missing.length + a.opsPending.length; return n ? plural(n, 'pendência', 'pendências') : a.loose ? 'paredes soltas' : a.stairBad.length ? 'conferir escada' : a.skew.length ? 'conferir esquadro' : 'completo'; }
  function open(p) { P = p; undo = []; redo = []; corner = null; tool = p.walls.length ? 'pan' : 'draw'; $('#home').hidden = true; $('#editor').hidden = false; tools(); size(); fit(); refresh(); }

  /* ---------- Desenho ---------- */
  const sx = x => x * V.k + V.x, sy = y => y * V.k + V.y, wx = x => (x - V.x) / V.k, wy = y => (y - V.y) / V.k;
  let CW = 1, CH = 1;
  function size() { const r = $('#stage').getBoundingClientRect(), d = window.devicePixelRatio || 1; CW = r.width; CH = r.height; cv.width = CW * d; cv.height = CH * d; g.setTransform(d, 0, 0, d, 0, 0); }
  function bounds() { if (W) { const q = W.segs.flatMap(s => [s.p, s.q]), x = q.map(p => p[0]), y = q.map(p => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; } const l = Object.values(P.lines), x = l.filter(e => e.axis === 'x').map(e => e.pos), y = l.filter(e => e.axis === 'y').map(e => e.pos); return x.length && y.length ? [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] : null; }
  function fit() { const b = bounds(); if (!b) { V = { k: CW / 11, x: CW / 22, y: CW / 22 + 30 }; return; }
    const m = 56, k = Math.min((CW - 2 * m) / Math.max(1, b[2] - b[0]), (CH - 2 * m - 28) / Math.max(1, b[3] - b[1]), 160);
    V = { k, x: CW / 2 - ((b[0] + b[2]) / 2) * k, y: CH / 2 + 14 - ((b[1] + b[3]) / 2) * k }; }
  /* Pontas do lado medido, na face da parede, e a normal para dentro do espaço. */
  const runEnds = r => { if (W) return W.runEnds(r); const l = P.lines[r.line], c = l.pos + (r.side * l.t) / 2, a = P.lines[r.p].pos - r.sp * P.lines[r.p].t / 2, b = P.lines[r.q].pos + r.sq * P.lines[r.q].t / 2; return r.axis === 'x' ? [[a, c], [b, c]] : [[c, a], [c, b]]; };
  function chip(s, x, y, rot, st, key) {
    g.save(); g.translate(x, y); if (rot) g.rotate(rot);
    g.font = `${st === 'derived' ? 500 : 650} 13px system-ui,sans-serif`; const w = g.measureText(s).width + 12;
    const bad = A.bad.has(key), f = focus === key;
    if (st !== 'derived' || f) { g.fillStyle = f ? COL.ink : bad ? '#fde4e6' : st === 'missing' ? '#ffedd6' : '#fff'; g.strokeStyle = f ? COL.ink : bad ? COL.bad : st === 'missing' ? COL.warn : COL.go;
      g.lineWidth = 1.4; g.beginPath(); g.roundRect(-w / 2, -10, w, 20, 5); g.fill(); g.stroke(); }
    else { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-w / 2, -8, w, 16); }
    g.fillStyle = f ? '#fff' : bad ? COL.bad : st === 'missing' ? COL.warn : st === 'derived' ? COL.mute : COL.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, 0, 0.5); g.restore();
    hits.push({ t: 'run', key, x, y, w: Math.max(40, Math.abs(rot) > 0.8 ? 20 : w), h: Math.max(36, Math.abs(rot) > 0.8 ? w : 20) });
  }
  const world = b => [wx(b[0]), wy(b[1]), wx(b[2]), wy(b[3])];
  /* Lugares possíveis para a medida de um lado: ao longo dele e mais perto ou mais longe da parede. */
  function chipSpots(r) {
    const s = A.state[r.key], len = C.runLength(P, r), px = len * V.k, f = r.key === focus; if (!f && px < (s === 'derived' ? 60 : 30)) { if (s !== 'derived') hidden++; return null; }
    const m = A.byKey[r.key], str = m ? C.fmt(m.val) + (m.mode === 'axis' ? ' eixo' : '') : (s === 'missing' ? '± ' : '= ') + C.fmt(len);
    g.font = `${s === 'derived' ? 500 : 650} 13px system-ui,sans-serif`; const w = g.measureText(str).width + 12, h = s === 'derived' ? 16 : 20, out = r.region === T.outer, base = out ? 24 : 15;
    const [a, b] = runEnds(r), t = r.axis === 'x' ? Math.atan2(b[1] - a[1], b[0] - a[0]) : Math.atan2(a[1] - b[1], a[0] - b[0]), spots = [];
    for (const o of [0, 8, 18, 30]) for (const at of [0.5, 0.36, 0.64, 0.22, 0.78]) { const X = sx(a[0] + (b[0] - a[0]) * at) - Math.sin(t) * r.side * (base + o), Y = sy(a[1] + (b[1] - a[1]) * at) + Math.cos(t) * r.side * (base + o), box = C.boxAt(X, Y, w + 2, h + 2, t);
      spots.push({ X, Y, t, box, fits: C.inRegion(T, world(box), r.region) }); }
    return { r, s, px, str, spots };
  }
  function drawRoom(r, l, i, soft) {
    const est = r.keys.some(k => A.state[k] === 'missing'), n = l.name || 'Cômodo ' + (i + 1), ar = (est ? '± ' : '') + C.fmt(r.area) + ' m²', Q = [r.bb[0], r.bb[1], r.bb[2], r.bb[3]]; let best = null;
    for (const k of [1, 0.85, 0.7]) for (const rot of [0, 1]) { g.font = `650 ${14 * k}px system-ui,sans-serif`; let w = g.measureText(n).width; g.font = `650 ${13 * k}px system-ui,sans-serif`; w = Math.max(w, g.measureText(ar).width) + 4;
      const at = [[r.cx, r.cy]]; for (const a of [0.5, 0.35, 0.65, 0.2, 0.8]) for (const b of [0.5, 0.35, 0.65, 0.2, 0.8]) at.push([Q[0] + (Q[2] - Q[0]) * a, Q[1] + (Q[3] - Q[1]) * b]);
      for (const [x, y] of at) { const X = sx(x), Y = sy(y), box = C.boxAt(X, Y, w, 34 * k, rot ? -Math.PI / 2 : 0); if (!C.inRegion(T, world(box), r.r, 0.02) || boxes.some(b => C.hitBox(b, box))) continue;
        const c = (1 - k) * 60 + rot * 12 + soft.filter(b => C.hitBox(b, box)).length * 20 + Math.hypot(X - sx(r.cx), Y - sy(r.cy)) / 12; if (!best || c < best.c) best = { c, X, Y, k, rot, box }; } }
    hits.push({ t: 'room', r, x: best ? best.X : sx(r.cx), y: best ? best.Y : sy(r.cy), w: 80, h: 40 });
    if (!best) return; const { X, Y, k, rot } = best; boxes.push(best.box); g.save(); g.translate(X, Y); if (rot) g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = l.name ? COL.ink : COL.mute; g.font = `650 ${14 * k}px system-ui,sans-serif`; g.fillText(n, 0, -8 * k); g.font = `${est ? 650 : 400} ${13 * k}px system-ui,sans-serif`; g.fillStyle = est ? COL.warn : COL.mute; g.fillText(ar, 0, 9 * k); g.restore();
  }
  const runPt = r => { const [a, b] = runEnds(r); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  function draw() {
    if (!P) return; hits = []; boxes = []; hidden = 0; g.clearRect(0, 0, CW, CH);
    g.lineWidth = 1; g.strokeStyle = '#e6ece8'; const st = V.k < 14 ? 5 : 1;
    g.beginPath(); for (let x = Math.ceil(wx(0) / st) * st; sx(x) < CW; x += st) { g.moveTo(sx(x), 0); g.lineTo(sx(x), CH); } for (let y = Math.ceil(wy(0) / st) * st; sy(y) < CH; y += st) { g.moveTo(0, sy(y)); g.lineTo(CW, sy(y)); } g.stroke();
    if (P.walls.length && (tool === 'roof' || (draft && draft.roof))) drawRoofs();
    else if (P.walls.length) {
      g.fillStyle = COL.ink; g.beginPath(); C.solids(P).forEach(l => { l.forEach((p, i) => (i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1])))); g.closePath(); }); g.fill('evenodd');
      g.strokeStyle = '#ffa64d'; g.lineWidth = 3; g.setLineDash([9, 6]); if (W) { g.beginPath(); W.segs.filter(s => s.free).forEach(s => { g.moveTo(sx(s.p[0]), sy(s.p[1])); g.lineTo(sx(s.q[0]), sy(s.q[1])); }); g.stroke(); } A.tiltOff.forEach(t => { const l = P.lines[t.line], v = l.axis === 'x', a = P.lines[t.a].pos, b = P.lines[t.b].pos; g.beginPath(); g.moveTo(sx(v ? l.pos : a), sy(v ? a : l.pos)); g.lineTo(sx(v ? l.pos : b), sy(v ? b : l.pos)); g.stroke(); }); g.setLineDash([]);
      const ST = (P.stairs || []).slice(); if (draft && draft.stair) { const i = ST.findIndex(s => s.id === draft.stair.id); if (i < 0) ST.push(draft.stair); else ST[i] = draft.stair; }
      ST.forEach((s, i) => drawStair(s, i, draft && draft.stair === s));
      const names = C.opNames(P);
      P.ops.forEach(o => {
        const w = P.walls.find(e => e.id === o.wall), l = P.lines[w.line], [lo, hi] = C.opSpan(P, o), v = l.axis === 'x', h = l.t / 2, col = !o.ok ? COL.warn : o.kind === 'window' ? COL.win : COL.go;
        g.strokeStyle = col; g.lineWidth = 2;
        if (o.kind === 'door') { const G = C.doorGeom(P, o), q = (a, b) => [sx(G.h[0] + G.u[0] * a + G.n[0] * b), sy(G.h[1] + G.u[1] * a + G.n[1] * b)];
          g.beginPath(); g.moveTo(...q(0, 0)); g.lineTo(...q(0, o.w)); for (let i = 1; i <= 16; i++) { const t = (i / 16) * Math.PI / 2; g.lineTo(...q(o.w * Math.sin(t), o.w * Math.cos(t))); } g.stroke(); }
        else if (W) { const r = W.op(o), k = (p, s) => [sx(p[0] + r.n[0] * h * s), sy(p[1] + r.n[1] * h * s)]; g.fillStyle = '#fff'; g.setLineDash(o.kind === 'gap' ? [4, 4] : []); g.beginPath(); g.moveTo(...k(r.p, 1)); g.lineTo(...k(r.q, 1)); g.lineTo(...k(r.q, -1)); g.lineTo(...k(r.p, -1)); g.closePath(); g.stroke(); g.setLineDash([]); if (o.kind === 'window') { g.beginPath(); g.moveTo(...k(r.p, 0)); g.lineTo(...k(r.q, 0)); g.stroke(); } }
        else { g.fillStyle = '#fff'; const R = v ? [sx(l.pos - h), sy(lo), 2 * h * V.k, (hi - lo) * V.k] : [sx(lo), sy(l.pos - h), (hi - lo) * V.k, 2 * h * V.k];
          g.setLineDash(o.kind === 'gap' ? [4, 4] : []); g.strokeRect(...R); g.setLineDash([]);
          if (o.kind === 'window') { g.beginPath(); if (v) { g.moveTo(sx(l.pos), sy(lo)); g.lineTo(sx(l.pos), sy(hi)); } else { g.moveTo(sx(lo), sy(l.pos)); g.lineTo(sx(hi), sy(l.pos)); } g.stroke(); } }
        const [X, Y] = opMid(o).map((c, i) => (i ? sy(c) : sx(c)));
        g.font = '650 12px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeText(names[o.id], X, Y); g.fillStyle = col; g.fillText(names[o.id], X, Y); boxes.push(C.boxAt(X, Y, g.measureText(names[o.id]).width + 2, 16));
        const len = Math.max(36, o.w * V.k); hits.push({ t: 'op', id: o.id, x: X, y: Y, w: v ? 36 : len, h: v ? len : 36 });
      });
      const lab = C.roomLabels(P, T);
      const chips = T.runs.map(r => chipSpots(r)).filter(Boolean), first = chips.filter(c => c.s !== 'derived').map(c => c.spots[0].box).concat(hits.filter(h => h.t === 'stair').map(h => C.boxAt(h.x, h.y, h.w, h.h)));
      T.rooms.forEach((r, i) => drawRoom(r, lab[r.r] || {}, i, first));
      A.square.forEach(o => o.d.forEach((d, i) => { if (!d) return; const f = focus === 'diag:' + o.r + ':' + i; if (!f && d.val == null) return;
        g.strokeStyle = f ? '#e0701a' : A.skew.includes(o) ? COL.bad : COL.go; g.lineWidth = f ? 5 : 1.4; g.setLineDash(f ? [] : [7, 6]); g.beginPath(); g.moveTo(sx(d.p[0]), sy(d.p[1])); g.lineTo(sx(d.q[0]), sy(d.q[1])); g.stroke(); g.setLineDash([]); }));
      /* Quem importa mais escolhe o lugar primeiro; o que não cabe sem encostar em outro texto espera a aproximação. */
      const rank = c => (c.r.key === focus ? 0 : c.s === 'derived' ? 2 : 1);
      chips.sort((a, b) => rank(a) - rank(b) || a.px - b.px).forEach(c => { const f = c.r.key === focus, q = c.spots.find(q => q.fits && !boxes.some(b => C.hitBox(b, q.box))) || (f ? c.spots[0] : null);
        if (!q) { if (c.s !== 'derived') hidden++; return; } boxes.push(q.box); c.q = q; });
      chips.filter(c => c.q).reverse().forEach(({ r, q, s, str }) => {
        if (r.key === focus) { const [a, b] = runEnds(r); g.strokeStyle = '#e0701a'; g.lineWidth = 6; g.beginPath(); g.moveTo(sx(a[0]), sy(a[1])); g.lineTo(sx(b[0]), sy(b[1])); g.stroke(); }
        chip(str, q.X, q.Y, q.t, s, r.key); });
    }
    if (stroke && tool === 'roof') { const a = stroke[0], b = stroke[stroke.length - 1]; g.strokeStyle = COL.roof; g.lineWidth = 2; g.setLineDash([8, 6]); g.strokeRect(sx(a.x), sy(a.y), (b.x - a.x) * V.k, (b.y - a.y) * V.k); g.setLineDash([]); }
    else if (tool === 'rect') drawRect();
    else if (stroke) { g.strokeStyle = COL.go; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); stroke.forEach((p, i) => (i ? g.lineTo(sx(p.x), sy(p.y)) : g.moveTo(sx(p.x), sy(p.y)))); g.stroke(); }
    $('#hint').textContent = draft ? '' : hidden && tool === 'pan' && !stroke ? 'Aproxime para ver todas as cotas.' : HINT();
  }
  /* Retângulo em andamento: o canto fixo, o quadro já encostado nas paredes vizinhas e a medida interna estimada. */
  const snapNow = () => Math.max(0.12, Math.min(0.7, 20 / V.k));
  function drawRect() {
    const a = corner || (stroke && stroke[0]), b = stroke ? stroke[stroke.length - 1] : hover; if (!a) return;
    if (b && (corner || down && down.moved)) { const q = C.rectBox(P, nominal(a), nominal(b), snapNow()), w = (q.x1 - q.x0) * V.k, h = (q.y1 - q.y0) * V.k, f = v => C.fmt(Math.max(0, v - P.tDef));
      g.fillStyle = 'rgba(10,122,92,.10)'; g.fillRect(sx(q.x0), sy(q.y0), w, h); g.strokeStyle = COL.go; g.lineWidth = 3; g.lineJoin = 'miter'; g.strokeRect(sx(q.x0), sy(q.y0), w, h);
      if (w > 24 && h > 24) { const m = `± ${f(q.x1 - q.x0)} × ${f(q.y1 - q.y0)}`, X = sx((q.x0 + q.x1) / 2), Y = sy((q.y0 + q.y1) / 2); g.font = '650 14px system-ui,sans-serif'; const L = g.measureText(m).width + 14; g.fillStyle = COL.go; g.beginPath(); g.roundRect(X - L / 2, Y - 13, L, 26, 5); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(m, X, Y + 0.5); } }
    const X = sx(a.x), Y = sy(a.y); g.strokeStyle = '#e0701a'; g.lineWidth = 2; g.beginPath(); g.moveTo(X - 14, Y); g.lineTo(X + 14, Y); g.moveTo(X, Y - 14); g.lineTo(X, Y + 14); g.stroke(); g.strokeRect(X - 5, Y - 5, 10, 10);
  }
  function finishRect(a, b) { const r = C.addRect(P, nominal(a), nominal(b), snapNow()); if (!r.ok) return toast(r.msg || 'Não foi possível criar esse retângulo.'); corner = hover = null; const f = !P.walls.length; commit(r.P); if (f) { fit(); draw(); } }
  function arrowHead(a, b) { const t = Math.atan2(b[1] - a[1], b[0] - a[0]); g.beginPath(); for (const q of [2.6, -2.6]) { g.moveTo(...b); g.lineTo(b[0] + 9 * Math.cos(t + q), b[1] + 9 * Math.sin(t + q)); } g.stroke(); }
  const tag = (s, x, y, col) => { g.font = '650 12px system-ui,sans-serif'; boxes.push(C.boxAt(x, y, g.measureText(s).width + 2, 13)); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };
  function drawStair(s, i, on) {
    const b = C.stairPlace(P, s), col = !C.stairFits(P, s) ? COL.bad : on ? '#e0701a' : COL.mute, S = p => [sx(p[0]), sy(p[1])];
    g.fillStyle = on ? 'rgba(255,237,214,.7)' : 'rgba(238,242,239,.8)'; if (s.type !== 'L' && s.type !== 'U') { g.beginPath(); if (b.circles.length) g.arc(...S(b.circles[0]), b.circles[0][2] * V.k, 0, 7); else g.rect(sx(b.x0), sy(b.y0), (b.x1 - b.x0) * V.k, (b.y1 - b.y0) * V.k); g.fill(); }
    g.strokeStyle = col; g.lineWidth = on ? 2 : 1.3; g.beginPath(); b.lines.forEach(l => { g.moveTo(sx(l[0]), sy(l[1])); g.lineTo(sx(l[2]), sy(l[3])); }); g.stroke();
    b.circles.forEach(c => { g.beginPath(); g.arc(sx(c[0]), sy(c[1]), c[2] * V.k, 0, 7); g.stroke(); });
    const A = b.arrow.map(S); g.beginPath(); A.forEach((p, n) => (n ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); arrowHead(...A.slice(-2));
    const m = s.type === 'caracol' ? S(b.circles[0]) : A[0]; tag('E' + (i + 1), m[0], m[1], col);
    if (s.id) hits.push({ t: 'stair', id: s.id, x: sx((b.x0 + b.x1) / 2), y: sy((b.y0 + b.y1) / 2), w: Math.max(36, (b.x1 - b.x0) * V.k), h: Math.max(36, (b.y1 - b.y0) * V.k) });
  }
  function drawRoofs() {
    g.fillStyle = '#c3cdc7'; g.beginPath(); C.solids(P).forEach(l => { l.forEach((p, i) => (i ? g.lineTo(sx(p[0]), sy(p[1])) : g.moveTo(sx(p[0]), sy(p[1])))); g.closePath(); }); g.fill('evenodd');
    const L = (P.roofs || []).slice(); if (draft && draft.roof) { const i = L.findIndex(r => r.id === draft.roof.id); if (i < 0) L.push(draft.roof); else L[i] = draft.roof; }
    L.forEach((r, n) => { const G = C.roofGeom(P, r), on = draft && draft.roof === r, [a, b, c, d] = G.box; g.fillStyle = on ? 'rgba(224,112,26,.16)' : 'rgba(168,67,27,.12)'; g.fillRect(sx(a), sy(b), (c - a) * V.k, (d - b) * V.k);
      g.strokeStyle = COL.roof; g.lineWidth = on ? 3 : 2; g.strokeRect(sx(a), sy(b), (c - a) * V.k, (d - b) * V.k); g.beginPath(); G.edges.forEach(e => { g.moveTo(sx(e.a[0]), sy(e.a[1])); g.lineTo(sx(e.b[0]), sy(e.b[1])); }); g.stroke();
      G.faces.forEach(f => { const m = C.centroid(f.pts), u = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[f.side], X = sx(m[0]), Y = sy(m[1]), p = [X - u[0] * 16, Y - u[1] * 16], q = [X + u[0] * 16, Y + u[1] * 16]; g.strokeStyle = COL.roof; g.lineWidth = 2; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); arrowHead(p, q); tag(pct(f.i) + '%', X + (u[1] ? 26 : 0), Y + (u[0] ? 16 : 0), COL.roof); });
      if (L.length > 1) tag('T' + (n + 1), sx(a) + 16, sy(b) + 14, COL.roof);
      if (r.id) hits.push({ t: 'roof', id: r.id, x: sx((a + c) / 2), y: sy((b + d) / 2), w: (c - a) * V.k, h: (d - b) * V.k }); });
  }
  const opMid = o => { if (W) { const r = W.op(o); return [(r.p[0] + r.q[0]) / 2, (r.p[1] + r.q[1]) / 2]; } const l = P.lines[P.walls.find(e => e.id === o.wall).line], [lo, hi] = C.opSpan(P, o), m = (lo + hi) / 2; return l.axis === 'x' ? [l.pos, m] : [m, l.pos]; };
  const pct = i => C.fmt(i * 100, 1).replace(',0', '');
  const HINT = () => (tool === 'rect' ? (corner ? 'Agora toque no canto oposto.' : 'Toque em um canto e depois no oposto, ou arraste.') : !P.walls.length ? 'Risque o contorno da casa com o dedo ou use o Retângulo.' : { draw: 'Risque as paredes. Dois dedos movem e ampliam.', pan: '', door: 'Toque na parede onde fica a porta.', window: 'Toque na parede onde fica a janela.', gap: 'Toque na parede onde fica o vão.', tilt: 'Toque na parede que é inclinada na obra.', stair: 'Toque dentro do cômodo, perto de onde a escada fica.', roof: (P.roofs || []).length ? 'Toque no telhado para editar ou arraste para lançar outro.' : 'Arraste sobre a planta para lançar um telhado.', erase: 'Toque no trecho que quer apagar.' }[tool]);

  function paintStatus() {
    if (tool === 'roof' && (P.roofs || []).length) { const L = P.roofs.map(r => C.roofGeom(P, r)), x = C.roofsCross(P), s = $('#status'); s.className = 'status' + (x ? ' warn' : '');
      s.innerHTML = `<div class="txt">Telhado: ${A.missing.length ? '± ' : ''}${C.fmt(L.reduce((t, r) => t + r.area, 0))} m²<small>${x ? 'Os telhados se cruzam e a área conta a mais. Se só se encostam, use beiral 0 nesse lado.' : 'Área inclinada, com beirais.'}</small></div><button class="btn" id="sGo">Ver em 3D</button>`; $('#sGo').onclick = view3D; return; }
    const s = $('#status'), n = A.missing.length, m = A.opsPending.length; let c = '', t, sub = '', b = '';
    if (!P.walls.length) t = 'Croqui vazio';
    else if (A.conflicts.length) { c = 'bad'; const k = A.conflicts[0]; t = k.never ? 'As medidas não formam o cômodo' : `Não fecha: ${gap(k.gap)} de diferença`; sub = plural(A.conflicts.length, 'conferência para rever', 'conferências para rever'); b = 'Ver medidas'; }
    else if (n + m) { c = 'warn'; t = n ? (n === 1 ? 'Falta 1 medida' : `Faltam ${n} medidas`) : plural(m, 'abertura sem posição', 'aberturas sem posição'); if (n && m) sub = plural(m, 'abertura sem posição', 'aberturas sem posição'); b = 'Medir próxima'; }
    else if (A.loose) { c = 'warn'; t = 'Há paredes soltas'; sub = 'Ligue-as ao restante da planta com um risco.'; }
    else if (A.stairBad.length) { c = 'warn'; t = 'Escada em cima de parede'; sub = 'Confira as medidas da escada e do cômodo.'; b = 'Ver'; }
    else if (A.skew.length) { c = 'warn'; t = A.skew.length === 1 ? 'Conferir esquadro: ' + esc(roomName(A.skew[0].r)) : `Conferir esquadro de ${A.skew.length} cômodos`; sub = 'As diagonais não batem.'; b = 'Ver'; }
    else { c = 'ok'; t = 'Medidas completas'; if (toSquare()) b = 'Medir diagonal'; sub = A.maxGap > 0.0005 ? `Maior diferença entre medidas: ${gap(A.maxGap)}` : 'Meça mais um lado para conferir.'; }
    const tl = A.tiltOff.length; if (tl) sub = plural(tl, 'parede inclinada ainda desenhada a 90°', 'paredes inclinadas ainda desenhadas a 90°') + (c === 'ok' ? '.' : sub ? '. ' + sub : '.');
    s.className = 'status ' + c; s.innerHTML = `<button class="txt" id="sList">${t}${sub ? `<small>${sub}</small>` : ''}</button>${b ? `<button class="btn" id="sGo">${b}</button>` : ''}`;
    $('#sList').onclick = listSheet; if (b) $('#sGo').onclick = () => (A.conflicts.length ? listSheet() : A.missing.length || A.opsPending.length ? next() : A.stairBad.length ? stairSheet(A.stairBad[0]) : A.skew.length ? squareSheet(A.skew[0].r) : diagSheet(toSquare().r));
  }
  const gap = v => { const c = Math.abs(v) * 100; return (c < 10 ? c.toFixed(1).replace('.', ',').replace(',0', '') : Math.round(c)) + ' cm'; };
  const roomName = r => { const i = T.rooms.findIndex(e => e.r === r); return (C.roomLabels(P, T)[r] || {}).name || 'Cômodo ' + (i + 1); };
  const toSquare = () => A.square.find(o => o.d.some(d => d && d.val == null));
  const ask = m => (m.diag ? diagSheet(m.r, m.slot, true) : measureSheet(m));
  function next() { walk = true; if (A.missing.length) return ask(A.missing[0]); if (A.opsPending.length) return opSheet(A.opsPending[0].id); walk = false; closeSheet(); fit(); draw(); if (A.done) toast(toSquare() ? 'Medidas completas. Agora confira pelas diagonais.' : 'Medidas completas.'); }

  function tools() { const D = [['draw', 'Riscar'], ['rect', 'Retângulo'], ['pan', 'Mover'], ['door', 'Porta'], ['window', 'Janela'], ['gap', 'Vão'], ['stair', 'Escada'], ['roof', 'Telhado'], ['tilt', 'Inclinada'], ['erase', 'Apagar']];
    $('#tools').innerHTML = D.map(([k, n]) => `<button data-t="${k}" aria-pressed="${tool === k}">${I[k]}${n}</button>`).join('');
    document.querySelectorAll('#tools button').forEach(b => (b.onclick = () => { tool = b.dataset.t; corner = hover = null; tools(); paintStatus(); draw(); if (tool === 'roof') { if (!T.rooms.length) toast('Feche pelo menos um cômodo antes de lançar o telhado.'); else if (!(P.roofs || []).length) roofSheet(C.draftRoof(P)); } })); }

  /* ---------- Toque ---------- */
  const ptr = new Map(); let pinch = null, down = null;
  const at = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const pinchState = () => { const [a, b] = [...ptr.values()]; return { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const zoom = (f, x, y) => { const k = Math.max(4, Math.min(400, V.k * f)); f = k / V.k; V = { k, x: x - (x - V.x) * f, y: y - (y - V.y) * f }; };
  cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (x) { /* sintético */ } const p = at(e); ptr.set(e.pointerId, p);
    if (ptr.size === 2) { stroke = null; down = null; pinch = pinchState(); } else if (ptr.size === 1) { down = { p, moved: false, v: { ...V } }; if (['draw', 'rect', 'roof'].includes(tool)) stroke = [{ x: wx(p.x), y: wy(p.y) }]; } });
  cv.addEventListener('pointermove', e => { if (!ptr.has(e.pointerId)) { if (corner && e.pointerType === 'mouse') { const q = at(e); hover = { x: wx(q.x), y: wy(q.y) }; draw(); } return; } const p = at(e); ptr.set(e.pointerId, p);
    if (pinch && ptr.size === 2) { const n = pinchState(); zoom(n.d / pinch.d, pinch.x, pinch.y); V.x += n.x - pinch.x; V.y += n.y - pinch.y; pinch = n; return draw(); }
    if (!down) return; if (Math.hypot(p.x - down.p.x, p.y - down.p.y) > 9) down.moved = true;
    if (stroke) stroke.push({ x: wx(p.x), y: wy(p.y) }); else if (down.moved) { V.x = down.v.x + p.x - down.p.x; V.y = down.v.y + p.y - down.p.y; } draw(); });
  const up = e => { if (!ptr.delete(e.pointerId)) return; if (ptr.size < 2) pinch = null; const d = down, s = stroke; down = null; stroke = null;
    if (!d || e.type === 'pointercancel') return draw(); if (!d.moved) tap(d.p); else if (s && tool === 'roof') dragRoof(s); else if (s && tool === 'rect') finishRect(corner || s[0], s[s.length - 1]); else if (s) finish(s); draw(); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); zoom(Math.exp(-e.deltaY / 500), p.x, p.y); draw(); }, { passive: false });
  const nominal = p => { if (!W) return p; const q = W.toNominal([p.x, p.y]); return { x: q[0], y: q[1] }; };
  function finish(s) { const r = C.addStroke(P, s.map(nominal), Math.max(0.12, Math.min(0.7, 20 / V.k))); if (r.ok) { const f = !P.walls.length; commit(r.P); if (f) { fit(); draw(); } } else if (r.msg) toast(r.msg); }
  function wallNear(p) { let best = null; const x0 = wx(p.x), y0 = wy(p.y);
    if (W) { for (const s of W.segs) { const u = [s.q[0] - s.p[0], s.q[1] - s.p[1]], L = Math.hypot(...u), t = ((x0 - s.p[0]) * u[0] + (y0 - s.p[1]) * u[1]) / L, d = ((x0 - s.p[0]) * u[1] - (y0 - s.p[1]) * u[0]) / L; if (t < -0.1 || t > L + 0.1) continue;
      if (Math.abs(d) < Math.max(s.t / 2, 18 / V.k) && (!best || Math.abs(d) < best.d)) { const a = P.lines[s.a].pos, b = P.lines[s.b].pos; best = { w: s.w, d: Math.abs(d), c: a + (b - a) * Math.max(0.001, Math.min(0.999, t / L)), side: (s.v ? d : -d) >= 0 ? 1 : -1 }; } } return best; }
    for (const w of P.walls) { const l = P.lines[w.line], v = l.axis === 'x', x = wx(p.x), y = wy(p.y), c = v ? y : x, d = Math.abs((v ? x : y) - l.pos);
    const a = P.lines[w.a].pos, b = P.lines[w.b].pos; if (c < a - 0.1 || c > b + 0.1) continue; if (d < Math.max(l.t / 2, 18 / V.k) && (!best || d < best.d)) best = { w, d, c, side: (v ? x : y) >= l.pos ? 1 : -1 }; } return best; }
  function tap(p) {
    const f = t => hits.slice().reverse().find(h => h.t === t && Math.abs(p.x - h.x) <= h.w / 2 && Math.abs(p.y - h.y) <= h.h / 2), wn = wallNear(p); walk = false;
    if (tool === 'rect') { const q = { x: wx(p.x), y: wy(p.y) }; if (corner) finishRect(corner, q); else { corner = q; hover = null; } return; }
    if (tool === 'roof') { const o = f('roof'); return o && roofSheet(P.roofs.find(r => r.id === o.id)); }
    if (tool === 'stair') { const o = f('stair'); if (o) return stairSheet(P.stairs.find(s => s.id === o.id)); return stairPick(wx(p.x), wy(p.y)); }
    if (['door', 'window', 'gap'].includes(tool)) { const o = f('op'); if (o) return opSheet(o.id); if (!wn) return; const r = C.addOpening(P, wn.w.id, tool, wn.c, wn.side); if (!r.ok) return toast(r.msg); commit(r.P); return opSheet(r.id, true); }
    if (tool === 'tilt') { if (!wn) return; const r = C.toggleTilt(P, wn.w.id, wn.c); commit(r.P); return toast(!r.on ? 'A parede voltou a 90°.' : r.flat ? 'Marcada, mas o desenho continua a 90°: por enquanto só cômodos de quatro lados saem inclinados.' : 'Parede inclinada. Meça os lados do cômodo e a diagonal, se o app pedir, para o ângulo sair certo.'); }
    if (tool === 'erase') { const o = f('op'); if (o) { const N = C.clone(P); N.ops = N.ops.filter(q => q.id !== o.id); return commit(N); } const e = f('stair'); if (e && !wn) { commit(C.removeStair(P, e.id)); return toast('Escada apagada. Use desfazer se foi engano.'); } if (wn) { commit(C.eraseSegment(P, wn.w.id, wn.c)); toast('Trecho apagado. Use desfazer se foi engano.'); } return; }
    const o = f('op'); if (o) return opSheet(o.id); const u = f('run'); if (u) return measureSheet(T.runs.find(r => r.key === u.key));
    if (wn) return wallSheet(wn); const m = f('room'), e = f('stair'); if (e && !m) return stairSheet(P.stairs.find(s => s.id === e.id)); if (m) return roomSheet(m.r); const R = T.regionAt(wx(p.x), wy(p.y)), rm = T.rooms.find(r => r.r === R); if (rm) roomSheet(rm);
  }

  /* ---------- Painéis ---------- */
  function sheet(title, body, clear) { const s = $('#sheet'); s.innerHTML = `<div class="hd"><h2>${title}</h2><button class="ib" id="shX" aria-label="Fechar">${I.x}</button></div>${body}`; s.setAttribute('aria-label', title.replace(/<[^>]+>/g, '')); s.hidden = false; s.className = 'sheet'; s.scrollTop = 0; $('#scrim').hidden = false; $('#scrim').className = clear ? 'clear' : ''; $('#shX').onclick = closeSheet; onKey = null; return s; }
  let onKey = null;
  function closeSheet() { $('#sheet').hidden = true; $('#scrim').hidden = true; onKey = null; focus = null; draft = null; if (P) draw(); }
  $('#scrim').onclick = closeSheet;
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#sheet').hidden) return closeSheet(); if (onKey && !e.ctrlKey) onKey(e); });
  function reveal(x, y) { const free = innerHeight - $('#sheet').offsetHeight - $('#stage').getBoundingClientRect().top; V.x += CW / 2 - sx(x); V.y += Math.max(50, free / 2) - sy(y); draw(); }
  function runName(r) { const L = C.roomLabels(P, T), i = T.rooms.findIndex(e => e.r === r.region), rm = i < 0 ? 'Lado de fora' : (L[r.region] && L[r.region].name) || 'Cômodo ' + (i + 1);
    return [rm, r.axis === 'x' ? (r.side > 0 ? 'parede de cima' : 'parede de baixo') : r.side > 0 ? 'parede da esquerda' : 'parede da direita']; }

  const KEYS = `<div class="keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, ',', 0, 'del'].map(k => `<button data-k="${k}"${k === 'del' ? ' aria-label="Apagar dígito"' : ''}>${k === 'del' ? I.del : k}</button>`).join('')}</div>`;

  /* ---------- Diagonais ---------- */
  const DIR = ['Do canto de cima, à esquerda, até o de baixo, à direita.', 'Do canto de baixo, à esquerda, até o de cima, à direita.'];
  function diagSheet(r, slot, keep) {
    const o = A.square.find(e => e.r === r); if (!o) return closeSheet(); if (slot == null) slot = o.d.findIndex(d => d && d.val == null); const d = o.d[slot]; if (!d) return squareSheet(r);
    let v = '', err = ''; const had = d.val != null, onward = keep === true && walk; walk = onward; focus = 'diag:' + r + ':' + slot;
    const s = sheet(`${esc(roomName(r))}, diagonal`, `<p class="sub">${DIR[slot]} Meça por dentro, de quina a quina.</p><div class="disp" id="mD"><span id="mV"></span><span class="r" id="mR"></span></div><p class="emsg" id="mE" hidden></p><div style="height:10px"></div>${KEYS}
      <div class="row">${had ? '<button class="btn del" id="mX">Remover</button>' : '<button class="btn sec" id="mS">Pular</button>'}<button class="btn" id="mOk">Salvar</button></div>`, true);
    const show = () => { const n = C.parseMeters(v); $('#mV').textContent = v || (had ? C.fmt(d.val) : '0,00'); $('#mV').style.color = v ? '' : '#9aa8a2';
      $('#mR').textContent = v ? (n > 0 ? '= ' + C.fmt(n, 3).replace(/0$/, '') + ' m' : '') : had ? 'medida atual' : (d.known ? (o.state === 'tilt' ? 'esperado: ' : 'no esquadro: ') : 'croqui: ') + C.fmt(d.len) + ' m';
      $('#mD').classList.toggle('err', !!err); $('#mE').hidden = !err; $('#mE').textContent = err; };
    const press = k => { err = ''; if (k === 'del') v = v.slice(0, -1); else if (k === ',') { if (!v.includes(',')) v = (v || '0') + ','; } else if (v.length < 6) v += k; show(); };
    const save = () => { const n = v ? C.parseMeters(v) : had ? d.val : NaN; if (!(n > 0)) { err = 'Digite a medida da trena.'; return show(); }
      const q = C.setDiagonal(P, d, n); if (!q.ok) { err = q.msg; return show(); } commit(q.P); if (onward && A.missing.length + A.opsPending.length) next(); else { walk = false; after(1 - slot); } };
    const after = k => { const e = A.square.find(x => x.r === r); if (e && e.d[k] && e.d[k].val == null && k !== slot) diagSheet(r, k); else squareSheet(r); };
    s.querySelectorAll('[data-k]').forEach(b => (b.onclick = () => press(b.dataset.k))); $('#mOk').onclick = save;
    if (had) $('#mX').onclick = () => { commit(C.removeDiagonal(P, d.id)); squareSheet(r); }; else $('#mS').onclick = closeSheet;
    onKey = e => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === ',' || e.key === '.') press(','); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') { e.preventDefault(); save(); } };
    show(); reveal((d.p[0] + d.q[0]) / 2, (d.p[1] + d.q[1]) / 2);
  }
  function squareText(o) {
    if (o.state === 'tilt') return o.bad ? ['bad', o.bad.never ? '<b>Os lados e as diagonais não formam um cômodo possível.</b><br>Meça de novo os valores deste cômodo.' : `<b>A diagonal não confere: ${gap(o.bad.gap)} de diferença.</b><br>Meça de novo os lados e as diagonais. Se estiverem certos, falta marcar outra parede inclinada.`]
      : o.need ? ['', 'Cômodo com parede inclinada: meça os lados e as diagonais para definir o formato.'] : o.checked ? ['ok', 'Formato conferido: os lados e as duas diagonais batem.'] : ['', 'O formato já está definido pelas medidas. Meça a diagonal que falta para conferir.'];
    const ang = o.angle != null && o.angle >= 0.05 ? ` Os cantos estão cerca de ${C.fmt(o.angle, 1)}° fora dos 90°.` : '', G = gap(o.gap);
    return { none: ['', 'Meça as duas diagonais para saber se o cômodo está no esquadro.'],
      wait: ['', o.count < 2 ? 'Meça a outra diagonal para comparar.' : 'As duas diagonais batem entre si. Meça os lados do cômodo para concluir.'],
      one: ['', 'Esta diagonal bate com os lados. Meça a outra para confirmar o esquadro.'],
      ok: ['ok', 'No esquadro: as diagonais batem entre si e com os lados.'],
      off1: ['warn', `<b>A diagonal não bate com os lados: ${G} de diferença.</b><br>Pode ser erro de medida ou cômodo fora de esquadro. Meça a outra para saber.`],
      skew: ['bad', `<b>Fora de esquadro: ${G} de diferença entre as diagonais.</b><br>${ang} A planta continua a 90°, com aviso no DXF. Para desenhar o ângulo real, marque a parede torta em “Inclinada”.`],
      sides: ['warn', `<b>As diagonais batem entre si, mas não com os lados: ${G}.</b><br>Meça de novo a largura e o comprimento. Se estiverem certos, há paredes opostas de tamanhos diferentes.`] }[o.state];
  }
  function squareSheet(r) {
    const o = A.square.find(e => e.r === r); if (!o) return closeSheet(); focus = null; const [c, t] = squareText(o), any = o.d.some(Boolean), nx = o.d.findIndex(d => d && d.val == null);
    const s = sheet((o.state === 'tilt' ? 'Diagonais: ' : 'Esquadro: ') + esc(roomName(r)), !any ? '<p class="sub">Não há uma diagonal livre para medir neste cômodo.</p>' : `${c ? `<div class="note ${c}">${t}</div>` : `<p class="sub">${t}</p>`}<ul class="list">${o.d.map((d, i) => (d ? `<li><button data-g="${i}">${i ? 'Diagonal que sobe' : 'Diagonal que desce'}<small>${d.val != null ? C.fmt(d.val) + ' m medidos' : 'não medida'}${d.known ? ', ' + C.fmt(d.len) + (o.state === 'tilt' ? ' m pelo desenho' : ' m no esquadro') : ''}</small></button></li>` : '')).join('')}</ul>${o.rect ? '' : '<p class="sub">Cômodo recortado: aparecem as diagonais mais longas em linha livre.</p>'}` +
      `<div class="row"><button class="btn sec" id="qC">Fechar</button>${nx >= 0 ? '<button class="btn" id="qN">Medir diagonal</button>' : ''}</div>`);
    s.querySelectorAll('[data-g]').forEach(b => (b.onclick = () => diagSheet(r, +b.dataset.g))); $('#qC').onclick = () => { closeSheet(); fit(); draw(); }; if (nx >= 0) $('#qN').onclick = () => diagSheet(r, nx); draw();
  }

  function measureSheet(r) {
    const cur = A.byKey[r.key]; let v = '', mode = cur ? cur.mode : 'face', err = ''; focus = r.key;
    const [rm, wl] = runName(r);
    const s = sheet(`${esc(rm)}, ${wl}`, `<div class="disp" id="mD"><span id="mV"></span><span class="r" id="mR"></span></div><p class="emsg" id="mE" hidden></p>
      <div class="seg" role="group" aria-label="Como foi medido"><button data-m="face">De face a face</button><button data-m="axis">De eixo a eixo</button></div>
      ${KEYS}
      <div class="row">${cur ? '<button class="btn del" id="mX">Remover</button>' : '<button class="btn sec" id="mS">Pular</button>'}<button class="btn" id="mOk">${walk ? 'Salvar e próxima' : 'Salvar'}</button></div>`, true);
    const show = () => { $('#mV').textContent = v || (cur ? C.fmt(cur.val) : '0,00'); $('#mV').style.color = v ? '' : '#9aa8a2'; const n = C.parseMeters(v);
      $('#mR').textContent = v ? (n > 0 ? '= ' + C.fmt(n, 3).replace(/0$/, '') + ' m' : '') : cur ? 'medida atual' : 'croqui: ' + C.fmt(C.runLength(P, r, mode)) + ' m';
      $('#mD').classList.toggle('err', !!err); $('#mE').hidden = !err; $('#mE').textContent = err; s.querySelectorAll('[data-m]').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode)); };
    const press = k => { err = ''; if (k === 'del') v = v.slice(0, -1); else if (k === ',') { if (!v.includes(',')) v = (v || '0') + ','; } else if (v.length < 6) v += k; show(); };
    const save = () => { const n = v ? C.parseMeters(v) : cur ? cur.val : NaN; if (!(n > 0)) { err = 'Digite a medida da trena.'; return show(); }
      const had = A.conflicts.length, q = C.setMeasure(P, r, n, mode); if (!q.ok) { err = q.msg; return show(); }
      const first = !P.meas.length; commit(q.P); if (first) fit();
      if (A.conflicts.length > had) { closeSheet(); return listSheet(); } if (walk) next(); else closeSheet(); };
    s.querySelectorAll('[data-k]').forEach(b => (b.onclick = () => press(b.dataset.k))); s.querySelectorAll('[data-m]').forEach(b => (b.onclick = () => { mode = b.dataset.m; err = ''; show(); }));
    $('#mOk').onclick = save; if (cur) $('#mX').onclick = () => { commit(C.removeMeasure(P, r.key)); closeSheet(); };
    else $('#mS').onclick = () => { const i = A.missing.findIndex(e => e.key === r.key), nx = A.missing[i + 1]; if (walk && i >= 0 && nx) ask(nx); else closeSheet(); };
    onKey = e => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === ',' || e.key === '.') press(','); else if (e.key === 'Backspace') press('del'); else if (e.key === 'Enter') { e.preventDefault(); save(); } };
    show(); reveal(...runPt(r));
  }

  const num = (id, label, v, d) => `<label class="f">${label}<input id="${id}" inputmode="decimal" autocomplete="off" value="${v === '' ? '' : C.fmt(v, d)}"></label>`;
  const KN = { door: 'Porta', window: 'Janela', gap: 'Vão' };
  function opSheet(id, fresh) {
    const o0 = P.ops.find(o => o.id === id); if (!o0) return; let o = C.clone(o0), refs = C.opRefs(P, o), i = refs[0].ref === o.ref ? 0 : 1;
    const w = P.walls.find(e => e.id === o.wall), v = P.lines[w.line].axis === 'x', L = v ? ['Canto de cima', 'Canto de baixo'] : ['Canto esquerdo', 'Canto direito'];
    const s = sheet(`${KN[o.kind]} ${C.opNames(P)[id]}`, `<div class="g3">${num('oW', 'Largura (m)', o.w)}${num('oH', 'Altura (m)', o.h)}${o.kind === 'window' ? num('oS', 'Peitoril (m)', o.sill) : ''}</div>
      <p class="f">Distância medida a partir do</p><div class="seg" role="group"><button data-r="0">${L[0]}</button><button data-r="1">${L[1]}</button></div>
      ${num('oD', 'Do canto até a abertura (m)', refs[i].d)}${o.ok ? '' : '<p class="sub">Posição estimada pelo toque. Confira com a trena e salve.</p>'}
      ${o.kind === 'door' ? '<div class="seg"><button id="oHg">Trocar dobradiça</button><button id="oSd">Trocar lado que abre</button></div>' : ''}
      <p class="emsg" id="oE" hidden></p><div class="row"><button class="btn del" id="oX">Apagar</button><button class="btn" id="oOk">Salvar</button></div>`, true);
    const seg = () => s.querySelectorAll('[data-r]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.r === i)); seg();
    s.querySelectorAll('[data-r]').forEach(b => (b.onclick = () => { if (+b.dataset.r === i) return; i = +b.dataset.r; $('#oD').value = C.fmt(refs[i].d); seg(); }));
    const flip = f => { const N = C.clone(P); f(N.ops.find(q => q.id === id)); commit(N); };
    if (o.kind === 'door') { $('#oHg').onclick = () => flip(q => (q.hinge = q.hinge ? 0 : 1)); $('#oSd').onclick = () => flip(q => (q.side = -q.side)); }
    $('#oX').onclick = () => { const N = C.clone(P); N.ops = N.ops.filter(q => q.id !== id); commit(N); closeSheet(); };
    $('#oOk').onclick = () => { const N = C.clone(P), q = N.ops.find(e => e.id === id), rd = k => C.parseMeters($(k).value), fail = m => { $('#oE').hidden = false; $('#oE').textContent = m; };
      q.w = rd('#oW'); q.h = rd('#oH'); q.sill = o.kind === 'window' ? rd('#oS') : 0; q.d = rd('#oD'); q.ref = refs[i].ref; q.dir = refs[i].dir;
      if (!(q.w > 0) || !(q.h > 0) || !(q.sill >= 0) || !(q.d >= 0)) return fail('Preencha todas as medidas com números.');
      if (!C.opFits(N, q)) return fail('Com essas medidas a abertura não cabe no trecho ou encosta em outra.'); q.ok = true; commit(N); if (walk) next(); else closeSheet(); };
    reveal(...opMid(o));
  }
  function wallSheet(h) { const l = P.lines[h.w.line]; const s = sheet('Parede', `<p class="sub">A espessura vale para toda a parede alinhada.</p><div class="seg">${[0.1, 0.12, 0.15, 0.2, 0.25].map(t => `<button data-e="${t}" aria-pressed="${Math.abs(t - l.t) < 1e-6}">${Math.round(t * 100)} cm</button>`).join('')}</div>${num('wT', 'Outra espessura (m)', l.t, 3)}<p class="emsg" id="wE" hidden></p><div class="row"><button class="btn del" id="wX">Apagar trecho</button><button class="btn" id="wOk">Salvar</button></div>`);
    s.querySelectorAll('[data-e]').forEach(b => (b.onclick = () => { $('#wT').value = C.fmt(+b.dataset.e, 3); s.querySelectorAll('[data-e]').forEach(q => q.setAttribute('aria-pressed', q === b)); }));
    $('#wX').onclick = () => { commit(C.eraseSegment(P, h.w.id, h.c)); closeSheet(); };
    $('#wOk').onclick = () => { const t = C.parseMeters($('#wT').value), r = t > 0.02 && t <= 1.5 ? C.setThickness(P, h.w.line, t) : { msg: 'Use uma espessura entre 0,03 e 1,50 m.' }; if (!r.ok) { $('#wE').hidden = false; $('#wE').textContent = r.msg; return; } commit(r.P); closeSheet(); }; }
  function roomSheet(r) { const l = C.roomLabels(P, T)[r.r] || {}; const s = sheet('Cômodo', `<label class="f">Nome<input id="rN" maxlength="30" value="${esc(l.name || '')}"></label><div class="seg">${['Sala', 'Cozinha', 'Quarto', 'Suíte', 'Banheiro', 'Lavanderia', 'Circulação', 'Varanda', 'Garagem'].map(n => `<button>${n}</button>`).join('')}</div>${num('rC', 'Pé-direito (m)', l.ceil || P.ceil)}<p class="emsg" id="rE" hidden></p><div class="row"><button class="btn sec" id="rG">Medir diagonais</button><button class="btn" id="rOk">Salvar</button></div>`);
    $('#rG').onclick = () => { $('#rOk').click(); if ($('#sheet').hidden) squareSheet(r.r); };
    s.querySelectorAll('.seg button').forEach(b => (b.onclick = () => ($('#rN').value = b.textContent)));
    $('#rOk').onclick = () => { const c = C.parseMeters($('#rC').value); if (!(c > 0)) { $('#rE').hidden = false; $('#rE').textContent = 'Digite o pé-direito em metros.'; return; } commit(C.setLabel(P, r, { name: $('#rN').value.trim(), ceil: c })); closeSheet(); }; }

  /* ---------- Escada ---------- */
  function stairPick(x, y) {
    if (!T.rooms.some(r => r.r === T.regionAt(x, y))) return toast('Toque dentro de um cômodo fechado.');
    const l = C.roomLabels(P, T)[T.regionAt(x, y)] || {};
    const s = sheet('Que tipo de escada?', `<ul class="list">${Object.entries(C.STAIR).map(([k, n]) => `<li><button data-y="${k}">${n}</button></li>`).join('')}</ul>`);
    s.querySelectorAll('[data-y]').forEach(b => (b.onclick = () => { const d = C.draftStair(P, b.dataset.y, x, y, l.ceil || P.ceil); if (d) stairSheet(d); else { closeSheet(); toast('Não achei paredes em volta desse ponto.'); } }));
  }
  function stairSheet(s0) {
    let s = C.clone(s0), R = C.stairRefs(P, s), err = ''; const old = !!s.id, t = s.type, sp = t === 'caracol', int = (id, l, v) => `<label class="f">${l}<input id="${id}" inputmode="numeric" autocomplete="off" value="${v}"></label>`;
    const i = old ? P.stairs.findIndex(e => e.id === s.id) : (P.stairs || []).length, k = { patamar: 'Pisos antes do patamar', L: 'Pisos antes do canto', U: 'Pisos no 1º lance' }[t];
    const seg = (a, A, B) => `<p class="f">Distância até a parede ${a === 'x' ? 'do lado' : 'do outro lado'}</p><div class="pos"><div class="seg"><button data-${a}="0">${A}</button><button data-${a}="1">${B}</button></div><input id="e${a}" inputmode="decimal" autocomplete="off" aria-label="Distância em metros"></div>`;
    const el = sheet(`Escada E${i + 1}: ${C.STAIR[t]}`, `<p class="sub" id="eI"></p><p class="emsg" id="eE" hidden></p>
      <div class="g3">${int('en', 'Nº de espelhos', s.n)}${sp ? num('ed', 'Diâmetro (m)', s.dia) : num('ep', 'Piso (m)', s.p, 3)}${num('eh', 'Altura total (m)', s.h)}</div>
      <div class="g3">${sp ? int('eg', 'Giro (graus)', s.giro) : num('ew', 'Largura (m)', s.w)}${k ? int('ek', k, C.stairK(s)) : ''}${t === 'patamar' || t === 'U' ? num('el', 'Patamar (m)', s.pl) : ''}${t === 'U' ? num('ev', 'Vão central (m)', s.gap) : ''}</div>
      <div class="seg"><button id="eR">Girar</button><button id="eF">${sp ? 'Inverter giro' : 'Espelhar'}</button></div>
      ${seg('x', 'Esquerda', 'Direita')}${seg('y', 'Cima', 'Baixo')}
      <div class="row">${old ? '<button class="btn del" id="eX">Apagar</button>' : '<button class="btn sec" id="eX">Cancelar</button>'}<button class="btn" id="eOk">Salvar</button></div>`, true);
    el.className = 'sheet half'; draft = { stair: s };
    const rd = q => { const e = $(q); return e ? C.parseMeters(e.value) : null; }, ri = q => { const e = $(q); return e ? (/^\s*\d+\s*$/.test(e.value) ? +e.value : NaN) : null; };
    const read = () => { const o = { n: ri('#en'), h: rd('#eh'), p: rd('#ep'), dia: rd('#ed'), giro: ri('#eg'), w: rd('#ew'), k: ri('#ek'), pl: rd('#el'), gap: rd('#ev') }, q = C.clone(s); for (const [a, v] of Object.entries(o)) if (v != null) q[a] = v; q.x.d = rd('#ex'); q.y.d = rd('#ey'); return q; };
    const sane = q => [q.n, q.h, q.p, q.dia, q.giro, q.w, q.k, q.pl, q.gap, q.x.d, q.y.d].every(Number.isFinite) && q.n >= 2 && q.n <= 60 && q.h > 0 && (q.type === 'reta' || sp || (q.n >= 4 && q.k <= q.n - 3)) && [q.p, q.w, q.pl, q.dia].every(v => v < 20);
    const show = () => { draft = { stair: s }; const f = C.stairInfo(s), fit = C.stairFits(P, s); $('#eI').innerHTML = `Espelho de <b>${C.fmt(f.e * 100, 1)} cm</b>${f.blondel ? `; 2 espelhos + piso = ${C.fmt(f.blondel * 100, 1)} cm` : ''}.${f.usual ? '' : ' Fora da faixa usual; confira se foi medido certo.'}`;
      $('#eE').hidden = !(err || !fit); $('#eE').textContent = err || 'A escada está em cima de uma parede.'; ['x', 'y'].forEach(a => el.querySelectorAll(`[data-${a}]`).forEach(b => b.setAttribute('aria-pressed', (s[a].side > 0) === (b.dataset[a] === '0')))); draw(); };
    const put = () => { $('#ex').value = C.fmt(s.x.d); $('#ey').value = C.fmt(s.y.d); };
    el.querySelectorAll('input').forEach(e => (e.oninput = () => { err = ''; const q = read(); if (sane(q)) s = q; show(); }));
    ['x', 'y'].forEach(a => el.querySelectorAll(`[data-${a}]`).forEach(b => (b.onclick = () => { const r = C.stairRefs(P, s)[a][+b.dataset[a]]; if (!r) return; s[a] = { ...r, d: Math.max(0, Math.round(r.d * 1e4) / 1e4) }; put(); show(); })));
    $('#eR').onclick = () => { s.rot = (s.rot + 1) % 4; show(); }; $('#eF').onclick = () => { s.flip = !s.flip; show(); };
    $('#eX').onclick = () => { if (old) commit(C.removeStair(P, s.id)); closeSheet(); };
    $('#eOk').onclick = () => { const q = read(), keep = ['x', 'y'].filter(a => $('#e' + a).value === C.fmt(s[a].d)); keep.forEach(a => (q[a].d = s[a].d)); const r = C.saveStair(P, q); if (!r.ok) { err = r.msg; show(); el.scrollTop = 0; return; } draft = null; commit(r.P); closeSheet(); };
    put(); show(); const b = C.stairPlace(P, s); reveal((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
  }

  /* ---------- Telhado ---------- */
  const SN = { top: 'Em cima', bottom: 'Embaixo', left: 'Esquerda', right: 'Direita' };
  function dragRoof(s) { if (!T.rooms.length) return toast('Feche pelo menos um cômodo antes de lançar o telhado.'); const a = nominal(s[0]), b = nominal(s[s.length - 1]), r = C.draftRoof(P, [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)]); if (!r) return toast('Arraste de uma parede até a parede oposta, cobrindo a área do telhado.'); roofSheet(r); }
  function roofSheet(r0) {
    if (!r0) return toast('Desenhe as paredes antes de lançar o telhado.');
    let r = C.clone(r0), err = ''; const old = !!r.id;
    const el = sheet(old ? 'Telhado' : 'Novo telhado', `<p class="sub" id="tI"></p><p class="emsg" id="tE" hidden></p><div class="seg">${[1, 2, 4].map(n => `<button data-n="${n}">${n} ${n > 1 ? 'águas' : 'água'}</button>`).join('')}<button id="tV">Virar</button></div>
      <div class="g2">${num('ti', 'Inclinação (%)', '')}${num('tb', 'Beiral (m)', '')}</div>
      <details><summary>Ajustar cada lado</summary><p class="sub">Lado com 0% fica sem água, como empena.</p>${C.SIDES.map(k => `<div class="g2">${num('i' + k, SN[k] + ': inclinação (%)', '')}${num('b' + k, 'beiral (m)', '')}</div>`).join('')}</details>
      <div class="row">${old ? '<button class="btn del" id="tX">Apagar</button>' : '<button class="btn sec" id="tX">Cancelar</button>'}<button class="btn" id="tOk">Salvar</button></div>`, true);
    el.className = 'sheet half';
    const nr = q => { const t = $(q).value.trim().replace(',', '.'); return /^\d+(\.\d*)?$/.test(t) ? +t : NaN; }, on = () => C.SIDES.filter(k => r.s[k].i > 0);
    const put = skip => { const a = on(), I = a.map(k => pct(r.s[k].i)), B = C.SIDES.map(k => C.fmt(r.s[k].b)), one = l => (l.every(v => v === l[0]) ? l[0] : ''); const set = (id, v) => { if (id !== skip) $('#' + id).value = v; };
      set('ti', one(I)); set('tb', one(B)); $('#ti').placeholder = $('#tb').placeholder = 'diferentes'; C.SIDES.forEach(k => { set('i' + k, pct(r.s[k].i)); set('b' + k, C.fmt(r.s[k].b)); }); };
    const show = () => { draft = { roof: r }; const G = on().length ? C.roofGeom(P, r) : null, c = G ? G.edges.filter(e => e.kind === 'cumeeira').reduce((t, e) => t + e.len, 0) : 0; $('#tI').innerHTML = G ? `Área inclinada <b>${A.missing.length ? '± ' : ''}${C.fmt(G.area)} m²</b>; altura ${C.fmt(G.height)} m acima do beiral${c ? `; cumeeira ${C.fmt(c)} m` : ''}.` : 'Escolha pelo menos uma água.';
      $('#tE').hidden = !err; $('#tE').textContent = err; el.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === on().length)); if (!G) draft = null; draw(); };
    el.querySelectorAll('[data-n]').forEach(b => (b.onclick = () => { err = ''; r = C.roofPreset(P, r, +b.dataset.n); put(); show(); }));
    $('#tV').onclick = () => { const s = r.s; r.s = { right: s.top, bottom: s.right, left: s.bottom, top: s.left }; put(); show(); };
    el.querySelectorAll('input').forEach(e => (e.oninput = () => { err = ''; const id = e.id, v = nr('#' + id), inc = id[0] === 'i' || id === 'ti'; if (!(v >= 0 && v <= (inc ? 300 : 5))) return; if (id === 'ti') { if (v > 0) on().forEach(k => (r.s[k].i = v / 100)); } else if (id === 'tb') C.SIDES.forEach(k => (r.s[k].b = v)); else r.s[id.slice(1)][id[0]] = inc ? v / 100 : v; put(id); show(); }));
    $('#tX').onclick = () => { if (old) commit(C.removeRoof(P, r.id)); closeSheet(); };
    $('#tOk').onclick = () => { const bad = [...el.querySelectorAll('input')].find(e => { if (e.value === '' && (e.id === 'ti' || e.id === 'tb')) return false; const v = nr('#' + e.id), inc = e.id[0] === 'i' || e.id === 'ti'; return !(v >= 0 && v <= (inc ? 300 : 5)) || (e.id === 'ti' && !(v > 0)); });
      const q = bad ? { msg: 'Confira os números: inclinação até 300% e beiral até 5 m.' } : C.saveRoof(P, r); if (!q.ok) { err = q.msg; show(); el.scrollTop = 0; return; } draft = null; commit(q.P); closeSheet(); };
    put(); show(); const [a, b, c, d] = C.roofGeom(P, r).box, free = innerHeight - el.offsetHeight - $('#stage').getBoundingClientRect().top; const k = Math.min((CW - 60) / (c - a), Math.max(60, free - 60) / (d - b), 160); V = { k, x: CW / 2 - ((a + c) / 2) * k, y: Math.max(50, free / 2) - ((b + d) / 2) * k }; draw();
  }
  /* Vista em 3D: volumes fechados e convexos; pinta do mais longe para o mais perto, só as faces viradas para quem olha. */
  function view3D() {
    const s = sheet('Telhado em 3D', '<canvas id="c3" class="c3" aria-label="Vista em 3D do telhado"></canvas><p class="sub">Arraste para girar.</p>'), c = $('#c3'), q = c.getContext('2d'), d = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight; c.width = W * d; c.height = H * d;
    const M = P.roofs.map(r => C.roof3D(P, r)), all = M.flat().flatMap(f => f.pts), mid = [0, 1, 2].map(i => (Math.min(...all.map(p => p[i])) + Math.max(...all.map(p => p[i]))) / 2), rad = Math.max(...all.map(p => Math.hypot(...p.map((v, i) => v - mid[i])))), k = Math.min(W, H) / 2 / rad * 0.96; let yaw = 0.6, pt = 0.55;
    const HUE = { agua: [190, 92, 58], parede: [232, 228, 218], empena: [214, 208, 196] };
    const paint = () => { const cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pt), sp = Math.sin(pt), rot = v => [v[0] * cs - v[1] * sn, v[0] * sn + v[1] * cs, v[2]], near = p => p[1] * cp + p[2] * sp;
      q.setTransform(d, 0, 0, d, 0, 0); q.clearRect(0, 0, W, H); q.lineJoin = 'round';
      M.map(F => { const R = F.map(f => ({ f, n: rot(f.n), p: f.pts.map(p => rot(p.map((v, i) => v - mid[i]))) })); return { R, z: near([0, 1, 2].map(i => R.flatMap(f => f.p).reduce((t, p) => t + p[i], 0) / R.flatMap(f => f.p).length)) }; }).sort((a, b) => a.z - b.z)
        .forEach(({ R }) => ['parede', 'empena', 'agua'].forEach(kind => R.filter(e => e.f.kind === kind && near(e.n) > 1e-6).forEach(e => { const l = Math.hypot(...e.n), sh = 0.68 + 0.32 * Math.max(0, (e.n[0] * -0.35 + e.n[1] * 0.45 + e.n[2] * 0.82) / l);
          q.beginPath(); e.p.forEach((p, i) => { const X = W / 2 + p[0] * k, Y = H / 2 + (p[1] * sp - p[2] * cp) * k; i ? q.lineTo(X, Y) : q.moveTo(X, Y); }); q.closePath(); q.fillStyle = `rgb(${HUE[kind].map(v => Math.round(v * sh))})`; q.fill(); q.strokeStyle = 'rgba(16,35,31,.55)'; q.lineWidth = 1; q.stroke(); }))); };
    let o = null; c.onpointerdown = e => { try { c.setPointerCapture(e.pointerId); } catch (x) { /* sintético */ } o = [e.clientX, e.clientY]; };
    c.onpointermove = e => { if (!o) return; yaw -= (e.clientX - o[0]) / 130; pt = Math.max(0.12, Math.min(1.5, pt + (e.clientY - o[1]) / 160)); o = [e.clientX, e.clientY]; paint(); }; c.onpointerup = c.onpointercancel = () => (o = null); paint();
  }

  function listSheet() {
    if (!P.walls.length) return; const li = (r, x) => { const [a, b] = runName(r); return `<li><button data-k="${esc(r.key)}">${esc(a)}, ${b}<small>${x}</small></button></li>`; };
    const rk = {}; T.runs.forEach(r => (rk[r.key] = r)); const row = m => (m.diag ? dgRow(m) : rk[m.key] ? li(rk[m.key], C.fmt(m.val) + ' m' + (m.mode === 'axis' ? ', no eixo' : '')) : `<li><button data-d="${esc(m.key)}">Medida de antes da mudança no desenho<small>${C.fmt(m.val)} m. Toque para remover.</small></button></li>`);
    const dgOf = m => { for (const o of A.square) { const i = o.d.findIndex(d => d && d.id === m.id); if (i >= 0) return [o.r, i]; } return null; }, dgRow = m => { const k = dgOf(m); return k ? `<li><button data-dg="${k.join()}">${esc(roomName(k[0]))}, diagonal<small>${C.fmt(m.val)} m</small></button></li>` : ''; };
    let h = A.conflicts.map(c => `<div class="note bad">${c.never ? '<b>Estas medidas não formam um cômodo possível</b><br>Meça de novo os lados e a diagonal.' : `<b>Diferença de ${gap(c.gap)}</b><br>Estas medidas deveriam fechar entre si. Meça de novo a mais suspeita.${W ? ' Se estiverem certas, pode faltar marcar outra parede inclinada.' : ''}`}</div><ul class="list">${[c.m, ...c.path].map(row).join('')}</ul>`).join('');
    if (A.missing.length) h += `<p class="sub">Para fechar a planta, faltam:</p><ul class="list">${A.missing.map(r => r.diag ? `<li><button data-dg="${r.r},${r.slot}">${esc(roomName(r.r))}, diagonal<small>define o ângulo da parede inclinada</small></button></li>` : li(r, 'croqui: ' + C.fmt(C.runLength(P, r)) + ' m')).join('')}</ul>`;
    if (A.opsPending.length) { const n = C.opNames(P); h += `<p class="sub">Aberturas com posição estimada:</p><ul class="list">${A.opsPending.map(o => `<li><button data-o="${o.id}">${KN[o.kind]} ${n[o.id]}</button></li>`).join('')}</ul>`; }
    const sq = A.square.filter(o => o.count || o.d.some(Boolean)), ST = { none: 'diagonais não medidas', wait: 'conferência incompleta', one: 'uma diagonal confere, falta a outra', ok: 'no esquadro', off1: 'uma diagonal não bate com os lados', skew: 'fora de esquadro', sides: 'diagonais não batem com os lados' };
    if (sq.length) h += `<p class="sub">Esquadro dos cômodos:</p><ul class="list">${sq.map(o => `<li><button data-q="${o.r}">${esc(roomName(o.r))}<small>${o.state === 'tilt' ? (o.bad ? 'a diagonal não confere' : o.need ? 'parede inclinada, faltam medidas' : o.checked ? 'parede inclinada, formato conferido' : 'parede inclinada, falta conferir pela diagonal') : ST[o.state]}</small></button></li>`).join('')}</ul>`;
    if (A.staleDiags.length) h += `<ul class="list">${A.staleDiags.map(m => `<li><button data-z="${m.id}">Diagonal de antes da mudança no desenho<small>${C.fmt(m.val)} m. Toque para remover.</small></button></li>`).join('')}</ul>`;
    if ((P.stairs || []).length) h += `<p class="sub">Escadas:</p><ul class="list">${P.stairs.map((s, i) => `<li><button data-e="${s.id}">E${i + 1}: ${C.STAIR[s.type]}<small>${s.n} espelhos de ${C.fmt(C.stairInfo(s).e * 100, 1)} cm${A.stairBad.includes(s) ? ', em cima de parede' : ''}</small></button></li>`).join('')}</ul>`;
    if (!A.conflicts.length && P.meas.length) h += `<p class="sub">Medidas feitas:</p><ul class="list">${P.meas.map(row).join('')}</ul>`;
    const s = sheet('Conferência', h || '<p class="sub">Nada pendente.</p>');
    s.querySelectorAll('[data-k]').forEach(b => (b.onclick = () => { walk = false; measureSheet(rk[b.dataset.k]); })); s.querySelectorAll('[data-o]').forEach(b => (b.onclick = () => { walk = false; opSheet(b.dataset.o); }));
    s.querySelectorAll('[data-e]').forEach(b => (b.onclick = () => stairSheet(P.stairs.find(e => e.id === b.dataset.e))));
    s.querySelectorAll('[data-dg]').forEach(b => (b.onclick = () => { walk = false; diagSheet(...b.dataset.dg.split(',').map(Number)); }));
    s.querySelectorAll('[data-q]').forEach(b => (b.onclick = () => squareSheet(+b.dataset.q))); s.querySelectorAll('[data-z]').forEach(b => (b.onclick = () => { commit(C.removeDiagonal(P, b.dataset.z)); listSheet(); }));
    s.querySelectorAll('[data-d]').forEach(b => (b.onclick = () => { commit(C.removeMeasure(P, b.dataset.d)); listSheet(); }));
  }
  function projectSheet() {
    sheet('Dados do levantamento', `<label class="f">Nome<input id="pN" maxlength="60" value="${esc(P.name)}"></label><label class="f">Endereço<input id="pA" maxlength="120" value="${esc(P.addr)}"></label><label class="f">Anotações<textarea id="pO" rows="3">${esc(P.notes)}</textarea></label>
      <div class="g2">${num('pT', 'Espessura padrão (m)', P.tDef)}${num('pC', 'Pé-direito padrão (m)', P.ceil)}</div>${num('pG', 'Diferença aceita ao conferir (m)', P.tol, 3)}<p class="emsg" id="pE" hidden></p>
      <div class="row"><button class="btn del" id="pX">Excluir</button><button class="btn" id="pOk">Salvar</button></div>`);
    $('#pX').onclick = () => { sheet('Excluir levantamento?', `<p>“${esc(P.name)}” será apagado deste aparelho. Não dá para desfazer.</p><div class="row"><button class="btn sec" id="dN">Cancelar</button><button class="btn del" id="dY">Excluir</button></div>`); $('#dN').onclick = projectSheet; $('#dY').onclick = () => { db.del(P.id); home(); }; };
    $('#pOk').onclick = () => { const N = C.clone(P), t = C.parseMeters($('#pT').value), c = C.parseMeters($('#pC').value), q = C.parseMeters($('#pG').value); if (!(t > 0.02 && t <= 1.5) || !(c > 0) || !(q >= 0 && q < 0.5)) { $('#pE').hidden = false; $('#pE').textContent = 'Confira os números: espessura, pé-direito e diferença aceita.'; return; }
      Object.assign(N, { name: $('#pN').value.trim() || 'Sem nome', addr: $('#pA').value.trim(), notes: $('#pO').value, tDef: t, ceil: c, tol: q }); commit(N); closeSheet(); };
  }
  /* ---------- Publicado no Claude: lá o navegador bloqueia downloads comuns e a extensão .dxf ---------- */
  const inClaude = !!(window.claude && typeof window.claude.use === 'function');

  /* ---------- Atualização do app ----------
     O sw.js baixa a versão nova inteira em segundo plano; a troca só acontece quando a pessoa toca no botão. */
  const canUpd = !inClaude && 'serviceWorker' in navigator && /^https?:/.test(location.protocol); let newV = 0, lastUpd = 0;
  const updCard = () => (newV ? `<div class="upd"><div><b>Nova versão pronta</b><small>Versão ${newV}. Seus levantamentos continuam salvos.</small></div><button class="btn" data-upd>Atualizar agora</button></div>` : '');
  const bindUpd = el => el.querySelectorAll('[data-upd]').forEach(b => (b.onclick = () => location.reload()));
  /* Pergunta ao sw.js ativo qual versão ele guarda. Só é maior que a da tela depois de baixar tudo. */
  async function readyUpd() { const reg = await navigator.serviceWorker.getRegistration(), w = reg && reg.active; if (!w) return;
    const n = await new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(+e.data || 0); setTimeout(() => ok(0), 3000); w.postMessage('versao', [c.port2]); });
    if (n <= C.VERSION || n === newV) return; newV = n; if (P || Teste.on()) toast('Nova versão pronta. Volte à lista de levantamentos para atualizar.'); else home(); }
  async function lookUpd(say) { if (!canUpd || (!say && Date.now() - lastUpd < 60000)) return; lastUpd = Date.now(); if (say) toast('Procurando atualização…');
    try { const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }); await reg.update(); await readyUpd();
      if (say && !newV) { const dl = reg.installing || reg.waiting; if (dl) { toast('Baixando a versão nova. Espere o aviso.'); dl.addEventListener('statechange', () => { if (dl.state === 'redundant' && !newV) toast('Não consegui baixar a versão nova. Tente de novo com sinal melhor.'); }); } else toast('Você já está na versão mais nova.'); } }
    catch (e) { if (say) toast('Não consegui procurar agora. Confira a internet e tente de novo.'); } }
  let dl; const dlReady = inClaude ? window.claude.use('downloads').then(d => (dl = d || null), () => (dl = null)) : null;
  async function sendClaude(name, data) {
    if (dl === undefined) await Promise.race([dlReady, new Promise(r => setTimeout(r, 6000))]);
    if (!dl) return copySheet();
    const dxf = /\.dxf$/.test(name), filename = dxf ? name.replace(/dxf$/, 'zip') : name;
    try { await dl.save({ filename, data: dxf ? C.zipOne(name, data) : data }); toast(dxf ? 'Arquivo zip gerado. O DXF está dentro dele.' : 'Backup gerado.'); }
    catch (e) { if (e.code === 'declined') return; if (e.code === 'rate_limited') return toast('Aguarde um instante e tente de novo.'); copySheet(); }
  }
  function copySheet() {
    sheet('Baixar não está disponível aqui', '<p class="sub">Para baixar o DXF, abra este link no navegador com sua conta do Claude. Para não perder o trabalho, copie o backup, cole em uma mensagem para você e, no computador, salve o texto como arquivo .json.</p><label class="f">Backup<textarea id="cT" rows="5" readonly></textarea></label><div class="row"><button class="btn" id="cC">Copiar backup</button></div>');
    $('#cT').value = JSON.stringify(P);
    $('#cC').onclick = () => navigator.clipboard.writeText($('#cT').value).then(() => toast('Backup copiado.'), () => { $('#cT').select(); toast('Selecione o texto e copie.'); });
  }
  async function send(name, data, type) { if (inClaude) return sendClaude(name, data); const f = new File([data], name, { type });
    if (/Mobi|Android|iPhone|iPad/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); toast(`${name} salvo nos downloads.`); }
  const slug = () => P.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'levantamento';
  function exportSheet() {
    const e = !P.walls.length, w = []; if (A.conflicts.length) w.push(plural(A.conflicts.length, 'conferência não fecha', 'conferências não fecham')); if (A.missing.length) w.push(plural(A.missing.length, 'medida é só estimativa do croqui', 'medidas são só estimativa do croqui')); if (A.opsPending.length) w.push(plural(A.opsPending.length, 'abertura sem posição confirmada', 'aberturas sem posição confirmada')); if (A.loose) w.push('há paredes soltas'); if (A.stairBad.length) w.push('escada em cima de parede'); if (A.tiltOff.length) w.push(plural(A.tiltOff.length, 'parede inclinada desenhada a 90°', 'paredes inclinadas desenhadas a 90°')); if (A.skew.length) w.push(plural(A.skew.length, 'cômodo com esquadro a conferir', 'cômodos com esquadro a conferir'));
    const s = sheet('Exportar', e ? '<p class="sub">Desenhe pelo menos uma parede para exportar.</p>' : `${updCard()}${w.length ? `<div class="note"><b>O levantamento tem pendências:</b> ${w.join('; ')}. O aviso também vai no desenho.</div>` : ''}
      <p class="f">Unidade do desenho</p><div class="seg" id="xU">${['m', 'cm', 'mm'].map(u => `<button data-u="${u}">${u}</button>`).join('')}</div><p class="f">Escala dos textos e cotas</p><div class="seg" id="xS">${[50, 75, 100].map(u => `<button data-s="${u}">1/${u}</button>`).join('')}</div>
      <div class="row"><button class="btn" id="xD">Planta em DXF (AutoCAD)</button></div><div class="row"><button class="btn sec" id="xV">Calcular valores</button></div><div class="row"><button class="btn sec" id="xJ">Backup do levantamento</button></div>`); if (e) return;
    const m = () => { s.querySelectorAll('[data-u]').forEach(b => b.setAttribute('aria-pressed', b.dataset.u === P.unit)); s.querySelectorAll('[data-s]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.s === P.scale)); }; m();
    s.querySelectorAll('[data-u]').forEach(b => (b.onclick = () => { P.unit = b.dataset.u; db.put(P); m(); })); s.querySelectorAll('[data-s]').forEach(b => (b.onclick = () => { P.scale = +b.dataset.s; db.put(P); m(); }));
    $('#xV').onclick = () => costSheet(w); bindUpd(s); $('#xD').onclick = () => send(slug() + '.dxf', C.dxfBytes(P), 'application/dxf'); $('#xJ').onclick = () => send(slug() + '.json', JSON.stringify(P), 'application/json');
  }

  /* Publicados lado a lado, os dois apps se acham pelo endereço; fora disso, usa o endereço fixo. */
  const CALC = /\/levanta\//.test(location.pathname) ? new URL('../calculadora-alvenaria/', location.href.split('#')[0]).href : 'https://mayconcst51-glitch.github.io/calculadora-alvenaria/';
  function costSheet(w) {
    const op = { ...Obra.sugerir(P) }, L = Obra.total(P), n = k => P.ops.filter(o => (o.kind === 'window') === k).length, m = v => C.fmt(v) + ' m';
    const pick = (k, t, v) => v ? `<label class="f">${t} (${m(v)})<select data-b="${k}">${Object.entries(Obra.BLOCOS).map(([i, s]) => `<option value="${i}"${i === op[k] ? ' selected' : ''}>${s} cm</option>`).join('')}</select></label>` : '';
    const s = sheet('Calcular valores', `<p class="sub">Leva as paredes, ${plural(n(false), 'porta', 'portas')} e ${plural(n(true), 'janela', 'janelas')} para a Calculadora de alvenaria.</p>${w.length ? `<div class="note"><b>O valor será uma estimativa:</b> ${w.join('; ')}.</div>` : ''}
      ${pick('ext', 'Bloco das paredes externas', L.ext)}${pick('int', 'Bloco das paredes internas', L.int)}
      <p class="sub" style="margin-top:10px">É o custo de construir essas paredes do zero: blocos, argamassa, reboco e mão de obra. A pintura você escolhe na calculadora. Não inclui fundação, laje, piso, telhado nem instalações.</p>
      <div class="row"><a class="btn" id="vGo" target="_blank" rel="noopener">Abrir na calculadora</a></div><div class="row"><button class="btn sec" id="vF">Salvar arquivo da obra</button></div>
      <p class="sub" style="margin-top:10px">Usa a calculadora pelo ícone do celular? Salve o arquivo e, nela, toque em Abrir cópia.</p>`);
    const up = () => { $('#vGo').href = Obra.link(P, op, CALC, w.length); }; up();
    s.querySelectorAll('[data-b]').forEach(e => (e.onchange = () => { op[e.dataset.b] = e.value; up(); }));
    /* .txt porque os celulares não deixam compartilhar .json; a calculadora aceita os dois. */
    $('#vF').onclick = () => send('obra-' + slug() + '.txt', JSON.stringify(Obra.arquivo(P, op)), 'text/plain');
  }

  for (const [b, i, f] of [['#bBack', I.back, home], ['#bUndo', I.undo, () => { if (corner) { corner = hover = null; draw(); } else step(undo, redo); }], ['#bRedo', I.redo, () => step(redo, undo)], ['#bFit', I.fit, () => { fit(); draw(); }]]) { $(b).innerHTML = i; $(b).onclick = f; }
  $('#bTitle').onclick = projectSheet; $('#bExport').onclick = exportSheet;
  addEventListener('resize', () => { if (P) { size(); draw(); } });
  Teste.init({ toast, home, send: p => { $('#home').hidden = true; C.syncLabels(p); db.put(p); open(p); } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (canUpd) { navigator.serviceWorker.addEventListener('controllerchange', readyUpd); lookUpd();
    /* O iPhone costuma só acordar o app, sem abrir de novo: procura também quando ele volta para a tela ou o sinal volta. */
    document.addEventListener('visibilitychange', () => { if (!document.hidden) lookUpd(); }); addEventListener('online', () => lookUpd()); }
  home();
})();
