/* Hydraulics tab: scenario controls, results, charts (SVG), Excel export. Calculation lives in hydro.js. */

const HC = { grid: '#d3dae6', axis: '#5a6479', g: '#17794a', r: '#c62828', b: '#1f4fd8', o: '#d98a00', k: '#14213d', gray: '#9aa3b5', p: '#7b3fb8', c: '#0b8f9c' };
function niceTicks(lo, hi, n = 6) {
  if (!(hi > lo)) { hi = lo + 1; }
  const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag, st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const t = []; for (let v = Math.ceil(lo / st) * st; v <= hi + st * .001; v += st) t.push(+v.toFixed(10)); return t;
}
/* generic line chart. series: [{name,color,x:[],y:[],dash,w,area}] ; hl: [{y,label,color}] ; vl: [{x,label}] */
function chartSVG(o) {
  const W = o.w || 900, H = o.h || 300, m = { l: 60, r: 14, t: 48, b: 38 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  o.series.forEach(s => s.x.forEach((x, i) => { const y = s.y[i]; if (!isFinite(y)) return; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }));
  (o.hl || []).forEach(h => { y0 = Math.min(y0, h.y); y1 = Math.max(y1, h.y); });
  if (!isFinite(x0)) return `<div class="muted">No data</div>`;
  if (o.xmin !== undefined) x0 = o.xmin; if (o.xmax !== undefined) x1 = o.xmax;
  const padY = (y1 - y0) * .06 || 1; y0 -= padY; y1 += padY; if (x1 === x0) x1 = x0 + 1;
  const X = v => m.l + (v - x0) / (x1 - x0) * pw, Y = v => m.t + (1 - (v - y0) / (y1 - y0)) * ph;
  const s = [`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(o.title || 'chart')}" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11">`];
  s.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#fff"/>`);
  niceTicks(y0, y1).forEach(v => s.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}" stroke-width="1"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}">${(+v.toPrecision(5)).toLocaleString()}</text>`));
  niceTicks(x0, x1, 8).forEach(v => s.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="${HC.grid}" stroke-width=".6"/><text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle" fill="${HC.axis}">${+v.toPrecision(6)}</text>`));
  s.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}" stroke-width="1"/>`);
  (o.vl || []).forEach(v => { if (v.x < x0 || v.x > x1) return; s.push(`<line x1="${X(v.x)}" y1="${m.t}" x2="${X(v.x)}" y2="${m.t + ph}" stroke="${HC.gray}" stroke-dasharray="2 3"/><text transform="translate(${X(v.x) + 3},${m.t + 4}) rotate(90)" fill="${HC.axis}" font-size="9.5">${esc(v.label)}</text>`); });
  (o.hl || []).forEach(h => s.push(`<line x1="${m.l}" y1="${Y(h.y)}" x2="${W - m.r}" y2="${Y(h.y)}" stroke="${h.color || HC.r}" stroke-dasharray="6 4" stroke-width="1.2"/><text x="${W - m.r - 4}" y="${Y(h.y) - 4}" text-anchor="end" fill="${h.color || HC.r}" font-size="10">${esc(h.label)}</text>`));
  o.series.forEach(se => {
    const pts = se.x.map((x, i) => isFinite(se.y[i]) ? `${X(x).toFixed(1)},${Y(se.y[i]).toFixed(1)}` : null).filter(Boolean);
    if (se.area) s.push(`<polygon points="${X(se.x[0])},${m.t + ph} ${pts.join(' ')} ${X(se.x[se.x.length - 1])},${m.t + ph}" fill="${se.color}" opacity=".18"/>`);
    s.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${se.color}" stroke-width="${se.w || 1.8}" stroke-linejoin="round" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/>`);
  });
  s.push(`<text x="${m.l}" y="16" font-weight="600" font-size="12.5" fill="${HC.k}">${esc(o.title || '')}</text>`);
  let lx = m.l; o.series.forEach(se => { if (!se.name) return; s.push(`<line x1="${lx}" y1="33" x2="${lx + 16}" y2="33" stroke="${se.color}" stroke-width="2.4" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''}/><text x="${lx + 20}" y="37" fill="${HC.axis}">${esc(se.name)}</text>`); lx += se.name.length * 6.2 + 34; });
  if (o.xl) s.push(`<text x="${m.l + pw / 2}" y="${H - 5}" text-anchor="middle" fill="${HC.axis}">${esc(o.xl)}</text>`);
  if (o.yl) s.push(`<text transform="translate(13,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}">${esc(o.yl)}</text>`);
  s.push('</svg>');
  return s.join('');
}


/* ---------- system profile: long-section with HGL, surge envelopes, equipment and pipe utilisation ---------- */
/* pressures at the hydraulic nodes the engineer placed on the pipes */
function hydNodes(r) {
  const rg = G / 1000, rows = [];
  S.lines.forEach(l => lineNodes(l).forEach(n => {
    const p = r.net.pipes.find(x => x.id === l.id); if (!p) return;
    const f = Math.min(1, Math.max(0, p.L ? (+n.at_m || 0) / p.L : .5)), k = p.rho * rg;
    const z = p.z1 + (p.z2 - p.z1) * f, H = r.steady.H[p.s] + (r.steady.H[p.t] - r.steady.H[p.s]) * f;
    const row = { id: n.id, line: l.id, f, at: f * p.L, z, H, pS: (H - z) * k, rating: p.ratingKPa };
    const t = r.tr && r.tr.pipes.find(x => x.id === l.id);
    if (t) { const i = Math.round(f * t.N); row.hmax = t.Hmax[i]; row.hmin = t.Hmin[i]; row.pmax = (t.Hmax[i] - z) * k; row.pmin = (t.Hmin[i] - z) * k; }
    rows.push(row);
  }));
  return rows;
}

function hydEq(r) {
  if (HYD.p.xs) return HYD.p.xs === 'equal';
  const ps = hydMainPath(r.net).map(id => r.net.pipes.find(q => q.id === id)).filter(Boolean), tot = ps.reduce((a, p) => a + p.L, 0);
  return ps.length > 1 && Math.min(...ps.map(p => p.L)) < .03 * tot;      // short pump-station pipes would vanish on a to-scale axis
}
function hydProfile(r) {
  const net = r.net, path = hydMainPath(net), tr = r.tr, st = r.steady;
  if (!path.length) return '';
  const eq = hydEq(r), rg = G / 1000;
  const segs = []; let off = 0;
  const nPipes = path.map(id => net.pipes.find(q => q.id === id)).filter(Boolean);
  const Ltot = nPipes.reduce((a, p) => a + p.L, 0) || 1, unit = Ltot / Math.max(1, nPipes.length);
  nPipes.forEach(p => {
    const t = tr && tr.pipes.find(q => q.id === p.id), sp = st.pipes.find(q => q.id === p.id), N = t ? t.N : 1, Ld = eq ? unit : p.L, rh = p.rho * rg;
    const pts = [];
    for (let i = 0; i <= N; i++) {
      const f = i / N, z = p.z1 + (p.z2 - p.z1) * f, hs = st.H[p.s] + (st.H[p.t] - st.H[p.s]) * f;
      pts.push({ x: off + Ld * f, z, hs, hx: t ? t.Hmax[i] : null, hn: t ? t.Hmin[i] : null, hr: z + p.ratingKPa / rh });
    }
    const pmaxS = Math.max(sp ? sp.pS : 0, sp ? sp.pT : 0), pmax = t ? t.pmax : pmaxS;
    segs.push({ p, x0: off, x1: off + Ld, pts, util: pmax / p.ratingKPa, pmax, V: sp ? Math.abs(sp.V) : 0 });
    off += Ld;
  });
  const total = off, pad = total * .045, xa = -pad, xb = total + pad;
  const all = segs.flatMap(g => g.pts);
  let ymin = Math.min(...all.map(q => Math.min(q.z - 10, q.hn ?? 1e9, q.hs))), ymax = Math.max(...all.map(q => Math.max(q.hs, q.hx ?? -1e9, q.hr * 0 + q.z)));
  const ratingTop = Math.max(...all.map(q => q.hr)); if (ratingTop < ymax * 1.6 + 50) ymax = Math.max(ymax, ratingTop);
  const span = ymax - ymin || 10; ymin -= span * .06; ymax += span * .08;
  const W = 980, m = { l: 66, r: 16, t: 122, b: 130 }, pw = W - m.l - m.r, ph = 330, H = m.t + ph + m.b;
  const X = v => m.l + (v - xa) / (xb - xa) * pw, Y = v => m.t + (1 - (v - ymin) / (ymax - ymin)) * ph, f1 = v => v.toFixed(1);
  const o = [`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="System profile with HGL and surge envelopes" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/>`];
  niceTicks(ymin, ymax, 7).forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}">${+v.toPrecision(5)}</text>`));
  if (!eq) niceTicks(0, total, 8).forEach(v => o.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="${HC.grid}" stroke-width=".6"/><text x="${X(v)}" y="${m.t + ph + 14}" text-anchor="middle" fill="${HC.axis}">${+v.toPrecision(6)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/>`);
  const line = (key, filt) => all.filter(q => q[key] !== null).map(q => `${X(q.x).toFixed(1)},${Y(q[key]).toFixed(1)}`);
  const polyOf = (pts) => pts.join(' ');
  // ground
  o.push(`<polygon points="${X(xa)},${m.t + ph} ${segs.flatMap(g => g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z - 0).toFixed(1)}`)).join(' ')} ${X(xb)},${m.t + ph}" fill="#d9c7a8" opacity=".55"/>`);
  // surge envelope + hot zones, drawn per pipe so the steps at pumps and valves stay sharp
  if (tr) segs.forEach(g => {
    const up = g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hx).toFixed(1)}`), dn = g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hn).toFixed(1)}`).reverse();
    o.push(`<polygon points="${up.join(' ')} ${dn.join(' ')}" fill="#2f80ed" opacity=".16"/>`);
    // over rating (red) and negative gauge pressure (orange)
    const zone = (test, hiF, loF, col, op) => { let run = []; const flush = () => { if (run.length > 1) o.push(`<polygon points="${run.map(q => `${X(q.x).toFixed(1)},${Y(hiF(q)).toFixed(1)}`).join(' ')} ${run.slice().reverse().map(q => `${X(q.x).toFixed(1)},${Y(loF(q)).toFixed(1)}`).join(' ')}" fill="${col}" opacity="${op}"/>`); run = []; }; g.pts.forEach(q => { if (test(q)) run.push(q); else flush(); }); flush(); };
    zone(q => q.hx > q.hr, q => q.hx, q => q.hr, '#e53935', .55);
    zone(q => q.hn < q.z, q => q.z, q => q.hn, '#ff9800', .55);
  });
  segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hr).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.r}" stroke-dasharray="6 4" stroke-width="1.2"/><polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z - 10).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.p}" stroke-dasharray="2 3" stroke-width="1.2"/>`));
  segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z).toFixed(1)}`).join(' ')}" fill="none" stroke="#6b4f2a" stroke-width="1.6"/>`));
  if (tr) segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hx).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.b}" stroke-width="2.2"/><polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hn).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.o}" stroke-width="2.2"/>`));
  segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hs).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.g}" stroke-width="2.4" stroke-dasharray="7 4"/>`));
  segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.k}" stroke-width="4" stroke-linecap="round" opacity=".85"/>`));
  // tanks at the two ends
  const tank = (id, xl, xr, headAt) => { const e = E(id); if (!e || e.type !== 'tank') return; const g = tankGeom(e, xl < 0 ? 'src' : 'dst'), base = headAt - Math.max(0, g.init), top = base + g.H, w = X(xr) - X(xl);
    o.push(`<rect x="${X(xl)}" y="${Y(top)}" width="${Math.abs(w)}" height="${Y(base) - Y(top)}" fill="#eef3fc" stroke="${HC.k}" stroke-width="1.5"/><rect x="${X(xl)}" y="${Y(headAt)}" width="${Math.abs(w)}" height="${Y(base) - Y(headAt)}" fill="#4aa3ff" opacity=".8"/><text x="${(X(xl) + X(xr)) / 2}" y="${Y(top) - 4}" text-anchor="middle" font-size="9.5" font-weight="600" fill="${HC.k}">${esc(id)}</text>`); };
  const first = nPipes[0], lastP = nPipes[nPipes.length - 1];
  tank(first.from, xa, 0, st.H[first.s]); tank(lastP.to, total, xb, st.H[lastP.t]);
  // hydraulic nodes (pressure points) on the main path
  hydNodes(r).forEach(nd => { const g = segs.find(q => q.p.id === nd.line); if (!g) return; const x = X(g.x0 + (g.x1 - g.x0) * nd.f), y = Y(nd.H);
    o.push(`<line x1="${x}" y1="${Y(nd.z)}" x2="${x}" y2="${y}" stroke="${HC.k}" stroke-width="1" stroke-dasharray="2 2"/><circle cx="${x}" cy="${y}" r="6" fill="#fff" stroke="${HC.k}" stroke-width="1.8"/><circle cx="${x}" cy="${y}" r="2.2" fill="${HC.k}"/><text x="${x}" y="${y - 10}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${HC.k}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(nd.id)}</text>`); });
  // equipment markers along the chainage, labels spread so they never overlap
  const mk = []; const seen = new Set();
  const addMk = (id, x) => { const e = E(id); if (!e || seen.has(id) || e.type === 'bend') return; seen.add(id); mk.push({ id, e, x }); };
  segs.forEach((g, i) => { addMk(g.p.from, g.x0); if (i === segs.length - 1) addMk(g.p.to, g.x1); });
  const onPath = new Set(path);
  mk.slice().forEach(q => { if (q.e.type === 'tee') outs(q.id).filter(l => !onPath.has(l.id)).forEach(l => { const b = E(l.to); if (b && (b.type === 'air_valve' || b.type === 'scour_valve')) addMk(b.id, q.x); }); });
  mk.sort((a, b) => a.x - b.x);
  const sl = mk.map((q, i) => ({ q, px: X(q.x), lx: X(q.x), row: i % 2 })), gap = 58;
  [0, 1].forEach(rw => { const L = sl.filter(z => z.row === rw); for (let i = 1; i < L.length; i++) L[i].lx = Math.max(L[i].lx, L[i - 1].lx + gap); for (let i = L.length - 1; i >= 0; i--) { const mx = W - m.r - 18 - (L.length - 1 - i) * gap; L[i].lx = Math.min(L[i].lx, mx); } for (let i = 1; i < L.length; i++) L[i].lx = Math.max(L[i].lx, L[i - 1].lx + gap); });
  sl.forEach(z => {
    const y = 56 + z.row * 32, e = z.q.e, sc = e.type === 'tank' ? .3 : e.type === 'air_valve' ? .42 : .45, rot = e.type === 'air_valve' ? ' rotate(-90)' : '';
    o.push(`<polyline points="${z.px},${m.t} ${z.px},${m.t - 6} ${z.lx},${y + 9}" fill="none" stroke="${HC.gray}" stroke-dasharray="2 3"/><line x1="${z.px}" y1="${m.t}" x2="${z.px}" y2="${m.t + ph}" stroke="${HC.gray}" stroke-width=".7" stroke-dasharray="1 5"/>`);
    o.push(`<g transform="translate(${z.lx},${y})${rot} scale(${sc})">${symbolSVG(TYPES[e.type] ? e.type : 'custom', 2.2)}</g><text x="${z.lx}" y="${y + 21}" text-anchor="middle" font-size="9" font-weight="600" fill="${HC.k}">${esc(e.id)}</text>`.replace(`y="${y + 21}"`, `y="${y + 18 + (e.type === 'air_valve' ? 6 : 0)}"`));
  });
  // peak annotations on the path
  if (tr) {
    let pk = null, mn = null;
    segs.forEach(g => g.pts.forEach(q => { const a = (q.hx - q.z) * g.p.rho * rg, b = (q.hn - q.z) * g.p.rho * rg; if (!pk || a > pk.v) pk = { v: a, x: q.x, h: q.hx, id: g.p.id }; if (!mn || b < mn.v) mn = { v: b, x: q.x, h: q.hn, id: g.p.id }; }));
    const note = (a, col, txt, up) => { const px = Math.min(Math.max(X(a.x), m.l + 70), W - m.r - 70), py = Y(a.h), pyl = Math.min(Math.max(py + (up ? -16 : 18), m.t + 12), m.t + ph - 12); o.push(`<circle cx="${X(a.x)}" cy="${py}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.5"/><g transform="translate(${px},${pyl})"><rect x="-68" y="-10" width="136" height="16" rx="4" fill="#fff" stroke="${col}"/><text text-anchor="middle" y="2" font-size="10" font-weight="700" fill="${col}">${esc(txt)}</text></g>`); };
    note(pk, HC.b, `Max ${Math.round(pk.v)} kPa (${pk.id})`, true); note(mn, HC.o, `Min ${Math.round(mn.v)} kPa (${mn.id})`, false);
  }
  // legend
  const lg = [['Ground / pipe', '#6b4f2a'], ['Steady HGL', HC.g], ...(tr ? [['Max surge HGL', HC.b], ['Min surge HGL', HC.o]] : []), ['Rating (PN)', HC.r], ['Vapour limit', HC.p]]; let lx = m.l;
  o.push(`<text x="${m.l}" y="16" font-weight="600" font-size="12.5" fill="${HC.k}">System profile: HGL and surge envelopes along the main path (${esc(r.label)})</text>`);
  lg.forEach(([n, c]) => { o.push(`<line x1="${lx}" y1="30" x2="${lx + 16}" y2="30" stroke="${c}" stroke-width="2.4" ${/Rating|Vapour/.test(n) ? 'stroke-dasharray="5 3"' : ''}/><text x="${lx + 20}" y="34" fill="${HC.axis}">${n}</text>`); lx += 26 + n.length * 6; });
  if (tr) { o.push(`<rect x="${lx}" y="25" width="14" height="10" fill="#e53935" opacity=".55"/><text x="${lx + 18}" y="34" fill="${HC.axis}">Over rating</text>`); lx += 90; o.push(`<rect x="${lx}" y="25" width="14" height="10" fill="#ff9800" opacity=".55"/><text x="${lx + 18}" y="34" fill="${HC.axis}">Negative pressure</text>`); }
  o.push(`<text transform="translate(13,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}">Head (m RL)</text>`);
  o.push(`<text x="${m.l + pw / 2}" y="${m.t + ph + 32}" text-anchor="middle" fill="${HC.axis}">${eq ? 'Pipes in sequence (not to scale)' : 'Chainage from source (m)'}</text>`);
  // pipe strips: pressure utilisation and velocity
  const sy = m.t + ph + 58, vmax = REF.criteria.vMax;
  const strip = (y, title, fn) => { o.push(`<text x="${m.l}" y="${y - 4}" font-size="10" fill="${HC.axis}">${title}</text>`); segs.forEach(g => { const [c, tx] = fn(g), x = X(g.x0), w = X(g.x1) - x, lab = w > 64 ? `${g.p.id}  ${tx}` : w > 30 ? tx : ''; o.push(`<rect x="${x}" y="${y}" width="${Math.max(1, w - 1)}" height="22" fill="${c}" stroke="#fff"/>${lab ? `<text x="${x + w / 2}" y="${y + 14}" text-anchor="middle" font-size="9.5" fill="${HC.k}">${esc(lab)}</text>` : ''}`); }); };
  strip(sy, 'Pipe pressure utilisation: maximum pressure ÷ pipe rating', g => [g.util >= 1 ? '#f5b5b5' : g.util >= .7 ? '#ffe2a8' : '#c8ead6', `${Math.round(g.util * 100)}%`]);
  strip(sy + 40, `Velocity (criterion ${vmax} m/s)`, g => [g.V > vmax ? '#ffe2a8' : '#dbe7fb', `${g.V.toFixed(2)} m/s`]);
  o.push('</svg>');
  return `<div class="chartbox">${o.join('')}</div>`;
}

function hydCharts(r) {
  const net = r.net, path = hydMainPath(net), tr = r.tr, out = [];
  if (!path.length) return '<div class="muted">No continuous source-to-destination path found for the profile chart.</div>';
  const pk = HYD.p.chart; let off = 0; out.push(hydProfile(r));
  const X = { zx: [], zy: [], mx: [], mxy: [], mnx: [], mny: [], sx: [], sy: [], rx: [], ry: [], vx: [], vy: [] }, marks = [];
  const rho = 1000, kp = (h, z, p) => (h - z) * (p.rho || rho) * G / 1000;
  path.forEach(id => {
    const p = net.pipes.find(q => q.id === id), t = tr && tr.pipes.find(q => q.id === id), sp = r.steady.pipes.find(q => q.id === id); if (!p) return;
    const N = t ? t.N : 1;
    for (let i = 0; i <= N; i++) {
      const x = off + p.L * i / N, z = p.z1 + (p.z2 - p.z1) * i / N, hs = (r.steady.H[p.s] + (r.steady.H[p.t] - r.steady.H[p.s]) * i / N);
      X.zx.push(x); X.zy.push(pk === 'hgl' ? z : 0);
      X.sx.push(x); X.sy.push(pk === 'hgl' ? hs : kp(hs, z, p));
      if (t) { X.mx.push(x); X.mxy.push(pk === 'hgl' ? t.Hmax[i] : kp(t.Hmax[i], z, p)); X.mnx.push(x); X.mny.push(pk === 'hgl' ? t.Hmin[i] : kp(t.Hmin[i], z, p)); }
      X.rx.push(x); X.ry.push(pk === 'hgl' ? z + p.ratingKPa / (p.rho * G / 1000) : p.ratingKPa);
      X.vx.push(x); X.vy.push(pk === 'hgl' ? z - 10 : -98);
    }
    marks.push({ x: off, label: (E(p.from) ? p.from : '') });
    off += p.L;
  });
  const last = net.pipes.find(q => q.id === path[path.length - 1]); if (last) marks.push({ x: off, label: last.to });
  const ser = [];
  if (pk === 'hgl') ser.push({ name: 'Pipe elevation', color: HC.gray, x: X.zx, y: X.zy, area: true, w: 1.4 });
  ser.push({ name: 'Rating (PN)', color: HC.r, x: X.rx, y: X.ry, dash: '6 4', w: 1.2 });
  ser.push({ name: 'Vapour limit', color: HC.p, x: X.vx, y: X.vy, dash: '2 3', w: 1.2 });
  ser.push({ name: 'Steady state', color: HC.g, x: X.sx, y: X.sy });
  if (tr) { ser.push({ name: 'Max (surge)', color: HC.b, x: X.mx, y: X.mxy, w: 2.2 }); ser.push({ name: 'Min', color: HC.o, x: X.mnx, y: X.mny, w: 2.2 }); }
  out.push(`<div class="chartbox">${chartSVG({ title: pk === 'hgl' ? 'Hydraulic grade line and surge envelope along the main path' : 'Pressure envelope along the main path', xl: 'Chainage from source (m)', yl: pk === 'hgl' ? 'Head (m RL)' : 'Pressure (kPa g)', series: ser, vl: marks, h: 330 })}</div>`);
  if (tr) {
    const t = tr.rec.t, S1 = tr.rec.series, pick = (re, n) => Object.keys(S1).filter(k => re.test(k)).slice(0, n);
    const col = [HC.b, HC.o, HC.g, HC.p, HC.c, HC.r, HC.k, HC.gray];
    const mk = (title, yl, keys) => keys.length ? `<div class="chartbox">${chartSVG({ title, xl: 'Time (s)', yl, h: 240, series: keys.map((k, i) => ({ name: k.replace(/ \((L\/s|kPa|%)\)/, ''), color: col[i % col.length], x: t, y: S1[k].v })) })}</div>` : '';
    out.push(mk('Flow (L/s)', 'L/s', pick(/flow/, 6)));
    out.push(mk('Pressure at pumps and valves (kPa g)', 'kPa', pick(/upstream|downstream/, 6)));
    out.push(mk('Pump speed and valve opening (%)', '%', pick(/speed|opening/, 6)));
  }
  return out.join('');
}

function hydFmt(v, d = 0) { return v === undefined || v === null || !isFinite(v) ? '' : (+v).toFixed(d); }
function hydPane() {
  const p = HYD.p, r = HYD.last, net = r ? r.net : null;
  const pumps = S.elements.filter(e => e.type === 'pump'), valves = S.elements.filter(e => e.type === 'isolation_valve' || e.type === 'control_valve');
  const sc = Object.keys(SCEN);
  let h = `<div class="hyd"><div class="hbar"><div class="chips" role="radiogroup" aria-label="Scenario">${sc.map(k => `<button class="chip ${p.scenario === k ? 'on' : ''}" data-hact="scen" data-k="${k}" role="radio" aria-checked="${p.scenario === k}">${esc(SCEN[k].split(':')[0].replace(/^Steady state$/, 'Steady state'))}</button>`).join('')}</div>
    <div class="muted small">${esc(SCEN[p.scenario])}</div>
    <div class="hform">
      ${p.scenario !== 'steady' ? `<label>Simulate (s) <input type="number" min="5" step="5" data-hk="tsim" value="${p.tsim}"></label><label>Event at (s) <input type="number" min="0" step="0.5" data-hk="tEvent" value="${p.tEvent}"></label>` : ''}
      ${p.scenario === 'valve' ? `<label>Valve <select data-hk="valve">${valves.map(v => `<option ${p.valve === v.id ? 'selected' : ''}>${esc(v.id)}</option>`).join('')}</select></label><label>Closing time (s) <input type="number" min="0.05" step="0.5" data-hk="closeT" value="${p.closeT}"></label>` : ''}
      ${p.scenario === 'slam' ? `<label>Check valve closes (s) after flow reverses <input type="number" min="0" step="0.1" data-hk="cvDelay" value="${p.cvDelay}"></label>` : ''}
      ${pumps.length ? `<fieldset class="inl"><legend>Pumps running</legend>${pumps.map(e => `<label class="chk"><input type="checkbox" data-hpump="${esc(e.id)}" ${p.off[e.id] ? '' : 'checked'}> ${esc(e.id)}</label>`).join('')}</fieldset>` : ''}
      <button class="btn pri" data-hact="run">Run ${p.scenario === 'steady' ? 'steady state' : 'simulation'}</button><button class="btn" data-hact="all" title="Run all five cases and compare">Run all five</button>
      ${r && !r.error ? `<button class="btn" data-hact="xlsx">Export results (Excel)</button>` : ''}
    </div></div>`;
  if (!r) h += `<div class="hmsg">Choose a case and press Run. Inputs missing from the model (lengths, elevations, pump curves) are replaced by assumptions that are listed with the results: enter the real values in the Item tab and run again.</div>`;
  else if (r.error) h += `<div class="banner err">${esc(r.error)}</div>`;
  else {
    const st = r.steady, cnt = k => r.findings.filter(f => f.sev === k).length;
    h += `<div class="hres"><div class="hhead"><strong>${esc(r.label)}</strong><span class="muted small"> ${r.tr ? `${r.tr.steps.toLocaleString()} steps of ${(r.tr.dt * 1000).toFixed(1)} ms, ${r.tr.cells} reaches, ${Math.round(r.tr.ms)} ms to compute` : `solver ${st.conv ? 'converged' : 'did not converge'} in ${st.iter} iterations`}</span></div>`;
    h += `<div class="kpis">`;
    const kpi = (l, v, s, c) => `<div class="kpi ${c || ''}"><div class="kl">${esc(l)}</div><div class="kv">${v}</div><div class="ks">${s || ''}</div></div>`;
    const maxV = Math.max(...st.pipes.map(x => Math.abs(x.V))), mp = st.pipes.reduce((a, b) => Math.abs(b.V) > Math.abs(a.V) ? b : a);
    if (r.tr) h += kpi('Max pressure', `${hydFmt(r.gmax.v)} <small>kPa</small>`, `${r.gmax.id} · ${hydFmt(r.gmax.x)} m · t = ${hydFmt(r.gmax.t, 1)} s`, cnt('ERROR') ? 'bad' : '') + kpi('Min pressure', `${hydFmt(r.gmin.v)} <small>kPa</small>`, `${r.gmin.id} · ${hydFmt(r.gmin.x)} m · t = ${hydFmt(r.gmin.t, 1)} s`, r.gmin.v < -50 ? 'bad' : '');
    h += kpi('Max velocity', `${maxV.toFixed(2)} <small>m/s</small>`, mp.id, maxV > REF.criteria.vMax ? 'warn' : '');
    st.elems.forEach(x => { h += kpi(x.id + ' duty point', `${x.Q.toFixed(1)} <small>L/s</small>`, `${x.H.toFixed(1)} m · ${x.P.toFixed(1)} kW`, Math.abs(x.Q / (x.el.Qd * 1000) - 1) > .1 ? 'warn' : ''); });
    h += `</div>`;
    h += `<div class="chips"><span class="muted small">Profile spacing:</span><button class="chip ${!hydEq(r) ? 'on' : ''}" data-hact="xs" data-k="scale">To scale</button><button class="chip ${hydEq(r) ? 'on' : ''}" data-hact="xs" data-k="equal">Equal (pump station detail)</button><span class="muted small">Detail chart:</span><button class="chip ${p.chart === 'hgl' ? 'on' : ''}" data-hact="chart" data-k="hgl">Head (m RL)</button><button class="chip ${p.chart === 'kpa' ? 'on' : ''}" data-hact="chart" data-k="kpa">Pressure (kPa)</button></div>`;
    h += hydCharts(r);
    h += `<div class="chips"><span class="sv ERROR">${cnt('ERROR')} errors</span><span class="sv WARN">${cnt('WARN')} warnings</span></div>`;
    h += `<div class="flist">${r.findings.map(f => `<div class="fi ${f.sev}" ${f.ids[0] ? `data-hsel="${esc(f.ids[0])}"` : ''}><span class="sv ${f.sev === 'INFO' ? 'low' : f.sev}">${f.sev}</span> ${esc(f.msg)}</div>`).join('')}</div>`;
    const nds = hydNodes(r);
    if (nds.length) h += `<div class="sec"><h3>Hydraulic nodes <span class="hint">pressures at the points you picked</span></h3><div class="tw"><table class="t"><thead><tr><th>Node</th><th>Line</th><th>Chainage m</th><th>Elev m</th><th>Steady HGL m</th><th>Steady P kPa</th>${r.tr ? '<th>Max surge P kPa</th><th>Min P kPa</th>' : ''}<th>Rating kPa</th></tr></thead><tbody>${nds.map(n => `<tr class="${r.tr && (n.pmax > n.rating * 1.0 || n.pmin <= -95) ? 'rowbad' : ''}" data-hsel="${esc(n.line)}"><td>${esc(n.id)}</td><td>${esc(n.line)}</td><td class="n">${hydFmt(n.at, 1)}</td><td class="n">${hydFmt(n.z, 1)}</td><td class="n">${hydFmt(n.H, 1)}</td><td class="n">${hydFmt(n.pS)}</td>${r.tr ? `<td class="n">${hydFmt(n.pmax)}</td><td class="n">${hydFmt(n.pmin)}</td>` : ''}<td class="n">${hydFmt(n.rating)}</td></tr>`).join('')}</tbody></table></div></div>`;
    else h += `<p class="hint">Add hydraulic nodes on a pipe (Item tab, pipe line, "Add node") to read pressures at specific points.</p>`;
    // per-line table
    const tp = r.tr ? Object.fromEntries(r.tr.pipes.map(x => [x.id, x])) : {};
    h += `<div class="sec"><h3>Results by line</h3><div class="tw"><table class="t"><thead><tr><th>Line</th><th>DN / material</th><th>ID mm</th><th>Length m</th><th>Q L/s</th><th>V m/s</th><th>hf m/km</th><th>f</th><th>P start kPa</th><th>P end kPa</th><th>Rating kPa</th>${r.tr ? '<th>P max kPa</th><th>P min kPa</th><th>Wave a m/s</th>' : ''}</tr></thead><tbody>`;
    st.pipes.forEach(x => { const q = tp[x.id], bad = (q && (q.pmax > q.rating * q.surge || q.pmin <= -95)) || x.pS > x.p.ratingKPa;
      h += `<tr class="${bad ? 'rowbad' : ''}" data-hsel="${esc(x.id)}"><td>${esc(x.id)}</td><td>DN${x.p.dn} ${esc(x.p.mat)} PN${x.p.pn}</td><td class="n">${(x.p.D * 1000).toFixed(0)}</td><td class="n">${x.p.L}</td><td class="n">${x.Q.toFixed(1)}</td><td class="n">${Math.abs(x.V).toFixed(2)}</td><td class="n">${x.hfkm.toFixed(2)}</td><td class="n">${x.f.toFixed(4)}</td><td class="n">${hydFmt(x.pS)}</td><td class="n">${hydFmt(x.pT)}</td><td class="n">${hydFmt(x.p.ratingKPa)}</td>${q ? `<td class="n">${hydFmt(q.pmax)}</td><td class="n">${hydFmt(q.pmin)}</td><td class="n">${hydFmt(q.a)}</td>` : ''}</tr>`; });
    h += `</tbody></table></div></div>`;
    if (r.assume.length || r.warn.length) h += `<details class="sec" ${r.assume.length < 6 ? 'open' : ''}><summary><strong>Assumptions used (${r.assume.length + r.warn.length})</strong>: replace with real data</summary><ul class="alist">${[...r.warn, ...r.assume].map(a => `<li>${esc(a)}</li>`).join('')}</ul></details>`;
    h += `<details class="sec"><summary><strong>Method and limits</strong></summary><ul class="alist"><li>Steady state: Darcy-Weisbach with Colebrook-White friction (laminar below Re 2000), minor losses as K v²/2g, solved with the global gradient algorithm over the whole network (parallel pump trains included).</li><li>Transients: method of characteristics with explicit quasi-steady friction, fixed-speed pump with rotating inertia, check valve with optional closing delay, valve closing curve (opening^1.5), tanks as constant-head reservoirs. Wave speed from fluid bulk modulus and pipe modulus/wall (starter material table in hydro.js).</li><li>Not modelled: air valves (admission or release), column separation and rejoining, unsteady friction, pump reverse rotation and turbine mode, tank level change, VSD ramps. Pressure is clamped at vapour pressure and flagged.</li><li>Check against a recognised surge package and the pipe/valve supplier ratings before design use. Every number here is a draft estimate.</li></ul></details>`;
    h += `</div>`;
  }
  return h + '</div>';
}

function hydDo(kind) {
  try { const t = performance.now(); const r = hydRun(kind); HYD.all = HYD.all || {}; HYD.all[kind] = { label: SCEN[kind], gmax: r.gmax, gmin: r.gmin, err: r.findings.filter(f => f.sev === 'ERROR').length, warn: r.findings.filter(f => f.sev === 'WARN').length, error: r.error }; if (r.error) toast(r.error); }
  catch (e) { console.error(e); HYD.last = { error: 'The hydraulic run failed: ' + e.message, net: null }; }
}
function hydRender() {
  const el = $('#hydPane'); el.innerHTML = hydPane();
  el.onclick = ev => {
    const b = ev.target.closest('[data-hact]'), row = ev.target.closest('[data-hsel]');
    if (b) {
      const a = b.dataset.hact;
      if (a === 'scen') { HYD.p.scenario = b.dataset.k; HYD.last = null; }
      else if (a === 'run') hydDo(HYD.p.scenario);
      else if (a === 'all') { Object.keys(SCEN).forEach(k => hydDo(k)); HYD.p.scenario = 'steady'; hydDo('steady'); toast('All five cases run. Results shown for the last (steady) case; switch case to view each. Summary in the Excel export.'); }
      else if (a === 'chart') HYD.p.chart = b.dataset.k;
      else if (a === 'xs') HYD.p.xs = b.dataset.k;
      else if (a === 'xlsx') { hydExport(); return; }
      hydRender(); return;
    }
    if (row && ev.target.tagName !== 'INPUT') { select(row.dataset.hsel); }
  };
  el.onchange = ev => {
    const k = ev.target.dataset.hk, pm = ev.target.dataset.hpump;
    if (k) HYD.p[k] = ev.target.type === 'number' ? +ev.target.value : ev.target.value;
    if (pm) HYD.p.off[pm] = !ev.target.checked;
  };
  if (!HYD.p.valve) { const v = S.elements.find(e => e.type === 'isolation_valve'); if (v) HYD.p.valve = v.id; }
}
function hydExport() {
  const r = HYD.last; if (!r || r.error) return;
  const wb = XLSX.utils.book_new(), add = (n, rows) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(48, Math.max(10, ...rows.map(x => String(x[i] ?? '').length + 2))) })); XLSX.utils.book_append_sheet(wb, ws, n); };
  add('Summary', [['Hydraulic study (DRAFT, not for design)', ''], ['Case', r.label], ['Project', S.project.name], ['Run', r.when], ['', ''], ...(r.tr ? [['Max pressure (kPa)', r.gmax.v.toFixed(0), r.gmax.id, `${r.gmax.x.toFixed(0)} m`], ['Min pressure (kPa)', r.gmin.v.toFixed(0), r.gmin.id, `${r.gmin.x.toFixed(0)} m`]] : []), ['', ''], ['Findings', ''], ...r.findings.map(f => [f.sev, f.code, f.msg]), ['', ''], ['Assumptions', ''], ...[...r.warn, ...r.assume].map(a => ['', a])]);
  const tp = r.tr ? Object.fromEntries(r.tr.pipes.map(x => [x.id, x])) : {};
  add('Lines', [['Line', 'DN', 'Material', 'PN', 'ID (mm)', 'Length (m)', 'Q (L/s)', 'V (m/s)', 'Head loss (m/km)', 'Friction f', 'P start (kPa)', 'P end (kPa)', 'Rating (kPa)', 'Pmax surge (kPa)', 'Pmin (kPa)', 'Wave speed (m/s)'],
    ...r.steady.pipes.map(x => { const q = tp[x.id] || {}; return [x.id, x.p.dn, x.p.mat, x.p.pn, +(x.p.D * 1000).toFixed(1), x.p.L, +x.Q.toFixed(2), +Math.abs(x.V).toFixed(3), +x.hfkm.toFixed(3), +x.f.toFixed(4), +x.pS.toFixed(0), +x.pT.toFixed(0), +x.p.ratingKPa.toFixed(0), q.pmax !== undefined ? +q.pmax.toFixed(0) : '', q.pmin !== undefined ? +q.pmin.toFixed(0) : '', q.a !== undefined ? +q.a.toFixed(0) : '']; })]);
  { const nd = hydNodes(r); if (nd.length) add('Nodes', [['Node', 'Line', 'Chainage (m)', 'Elevation (m)', 'Steady HGL (m)', 'Steady P (kPa)', 'Max surge P (kPa)', 'Min P (kPa)', 'Rating (kPa)'], ...nd.map(n => [n.id, n.line, +n.at.toFixed(1), +n.z.toFixed(2), +n.H.toFixed(2), +n.pS.toFixed(0), n.pmax === undefined ? '' : +n.pmax.toFixed(0), n.pmin === undefined ? '' : +n.pmin.toFixed(0), +n.rating.toFixed(0)])]); }
  add('Pumps', [['Pump', 'Q (L/s)', 'Head (m)', 'Shaft power (kW)', 'Duty Q (L/s)', 'Duty head (m)'], ...r.steady.elems.map(x => [x.id, +x.Q.toFixed(2), +x.H.toFixed(2), +x.P.toFixed(2), x.el.Qd * 1000, x.el.Hd])]);
  if (r.tr) { const keys = Object.keys(r.tr.rec.series); add('Time history', [['t (s)', ...keys], ...r.tr.rec.t.map((t, i) => [t, ...keys.map(k => r.tr.rec.series[k].v[i])])]); }
  if (HYD.all) add('All cases', [['Case', 'Max pressure (kPa)', 'Min pressure (kPa)', 'Errors', 'Warnings'], ...Object.entries(HYD.all).map(([k, v]) => [v.label, v.gmax ? +v.gmax.v.toFixed(0) : '', v.gmin ? +v.gmin.v.toFixed(0) : '', v.err, v.warn])]);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveFile(`${S.project.drawing_no}_hydraulics_${r.kind}_rev${S.project.revision}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
