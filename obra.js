/* Leva o levantamento para a Calculadora de alvenaria. Aqui só saem medidas: consumos, preços e mão de obra são contas dela.
   Formato de obra dela: versão 3. Mesmo caminho do Gerador de plantas (arquivo) e, além dele, a obra inteira dentro do link. */
(function (root, f) { if (typeof module === 'object' && module.exports) module.exports = f(require('./core.js')); else root.Obra = f(root.Core); })(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const BLOCOS = { cer9x14x19: 'Cerâmico 9 × 14 × 19', ceramico: 'Cerâmico 9 × 19 × 19', cer9x19x29: 'Cerâmico 9 × 19 × 29', cer9x19x39: 'Cerâmico 9 × 19 × 39', cer14x19x29: 'Cerâmico 14 × 19 × 29', cer14x19x39: 'Cerâmico 14 × 19 × 39', con9x19x39: 'Concreto 9 × 19 × 39', concreto: 'Concreto 14 × 19 × 39', con19x19x39: 'Concreto 19 × 19 × 39' };
  const txt = v => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');

  /* Trechos de parede com comprimento, altura, espessura e lado. Externa: medida no eixo, para o canto contar uma vez só.
     Interna: até a face da parede em que encosta. */
  function trechos(P) {
    const T = C.topology(P), lab = C.roomLabels(P, T), V = C.view(P), at = l => P.lines[l].pos, ceil = {}, out = [];
    T.rooms.forEach(r => (ceil[r.r] = (lab[r.r] || {}).ceil || P.ceil));
    for (const line of Object.keys(P.lines)) {
      const ax = P.lines[line].axis, W = P.walls.filter(w => w.line === line), X = Object.keys(P.lines).filter(l => P.lines[l].axis !== ax).sort((a, b) => at(a) - at(b)); let u = null;
      for (let i = 1; i < X.length; i++) {
        const a = X[i - 1], b = X[i], m = (at(a) + at(b)) / 2; if (!W.some(w => at(w.a) < m && at(w.b) > m)) { u = null; continue; }
        const g = [-1, 1].map(s => (T.runs.find(r => r.line === line && r.side === s && at(r.p) < m && at(r.q) > m) || {}).region), ext = g.some(r => r === T.outer || r == null), h = Math.max(...g.map(r => ceil[r] || 0)) || P.ceil;
        if (u && u.ext === ext && u.h === h) u.b = b; else out.push(u = { line, a, b, ext, h, t: P.lines[line].t });
      }
    }
    /* Parede que atravessa ou recebe a ponta `end` do trecho; num canto de duas internas não há o que descontar. */
    const stop = (u, end) => { const c = at(u.line), L = out.filter(o => o.line === end && at(o.a) <= c && at(o.b) >= c); return L.some(o => o.ext || (at(o.a) < c && at(o.b) > c)) || L.length > 1; };
    out.forEach(u => {
      const seg = V && V.segs.filter(s => s.line === u.line && at(s.a) >= at(u.a) - 1e-9 && at(s.b) <= at(u.b) + 1e-9), len = seg && seg.length ? seg.reduce((s, e) => s + Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]), 0) : at(u.b) - at(u.a);
      u.len = len - (u.ext ? 0 : [u.a, u.b].reduce((s, e) => s + (stop(u, e) ? P.lines[e].t / 2 : 0), 0));
    });
    /* Duas paredes que se atravessam: o cruzamento já está na mais alta (ou na mais comprida) e sai da outra. */
    out.forEach((u, i) => out.slice(i + 1).forEach(o => {
      const c = at(u.line), d = at(o.line); if (P.lines[u.line].axis === P.lines[o.line].axis || !(at(o.a) < c && at(o.b) > c && at(u.a) < d && at(u.b) > d)) return;
      const m = u.h !== o.h ? (u.h < o.h ? u : o) : u.len <= o.len ? u : o; m.len -= P.lines[(m === u ? o : u).line].t;
    }));
    return out.filter(u => u.len >= 0.05);
  }
  function grupos(P, { ext, int }) {
    const L = trechos(P), at = l => P.lines[l].pos, V = [[], []];
    P.ops.forEach(o => { const s = C.opSpan(P, o), m = (s[0] + s[1]) / 2, u = L.find(e => e.line === s[2] && at(e.a) <= m && at(e.b) >= m), i = u && !u.ext ? 1 : 0; V[i].push([txt(o.w), txt(Math.min(o.h, u ? u.h : P.ceil)), o.kind === 'window' ? 'janela' : 'porta']); });
    const juntar = vs => { const m = new Map(); vs.forEach(v => m.set(v.join('|'), (m.get(v.join('|')) || 0) + 1)); return [...m].map(([k, n]) => { const [l, a, t] = k.split('|'); return [l, a, String(n), t]; }); };
    return [['Paredes externas', ext, 'ie', L.filter(u => u.ext), V[0]], ['Paredes internas', int, 'ii', L.filter(u => !u.ext), V[1]]].filter(g => g[3].length)
      .map(([nome, bloco, reboco, ps, vs]) => ({ nome, bloco, reboco, listas: { paredes: ps.sort((a, b) => b.len - a.len).map(u => [txt(u.len), txt(u.h)]), vaos: juntar(vs), concreto: [] } }));
  }
  /* Sugestão pela espessura mais comum, já com reboco dos dois lados. */
  function sugerir(P) { const m = [{}, {}]; trechos(P).forEach(u => { const k = u.t >= 0.24 ? 'con19x19x39' : u.t >= 0.175 ? 'cer14x19x39' : 'ceramico', i = u.ext ? 0 : 1; m[i][k] = (m[i][k] || 0) + u.len; }); const top = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0] || 'ceramico'; return { ext: top(m[0]), int: top(m[1]) }; }
  /* O mesmo levantamento leva sempre o mesmo código: a calculadora percebe que a obra já existe. */
  const id = P => 'o' + String(P.id).replace(/\W/g, '');
  function obra(P, op) { return { versao: 3, nome: String(P.name || 'Levantamento').slice(0, 80), cliente: '', campos: { verga: 'pre' }, grupos: grupos(P, op), grupoAtual: 0, precos: {} }; }
  const arquivo = (P, op, agora = Date.now()) => ({ versao: 1, atual: id(P), obras: { [id(P)]: obra(P, op) }, quando: { [id(P)]: agora } });
  /* Vai depois do #: o navegador não manda essa parte para servidor nenhum. */
  function link(P, op, base, falta = 0) {
    const o = obra(P, op), j = JSON.stringify([1, id(P), o.nome, falta, o.grupos.map(g => [g.nome, g.bloco, g.reboco, g.listas.paredes, g.listas.vaos])]); let s = ''; for (const b of new TextEncoder().encode(j)) s += String.fromCharCode(b);
    return base + '#levanta=' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const total = P => { const r = { ext: 0, int: 0 }; trechos(P).forEach(u => (r[u.ext ? 'ext' : 'int'] += u.len)); return r; };
  return { BLOCOS, trechos, grupos, sugerir, id, obra, arquivo, link, total };
});
