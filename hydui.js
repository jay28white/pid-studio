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
function hydYR(r) {   // one head (m RL) range shared by the profile and the animated chart so they read the same
  const net = r.net, tr = r.tr, st = r.steady, rg = G / 1000; let lo = 1e9, hi = -1e9, rt = -1e9;
  hydMainPath(net).map(id => net.pipes.find(q => q.id === id)).filter(Boolean).forEach(p => {
    const t = tr && tr.pipes.find(q => q.id === p.id);
    [p.z1, p.z2].forEach(z => { lo = Math.min(lo, z - 10); hi = Math.max(hi, z); rt = Math.max(rt, z + p.ratingKPa / (p.rho * rg)); });
    [st.H[p.s], st.H[p.t]].forEach(h => { lo = Math.min(lo, h); hi = Math.max(hi, h); });
    if (t) { for (let i = 0; i <= t.N; i++) { lo = Math.min(lo, t.Hmin[i]); hi = Math.max(hi, t.Hmax[i]); } }
  });
  if (rt < hi * 1.6 + 50) hi = Math.max(hi, rt); const span = hi - lo || 10; return [lo - span * .06, hi + span * .08];
}
function hydProfile(r, anim) {
  const net = r.net, path = hydMainPath(net), tr = r.tr, st = r.steady;
  if (!path.length) return '';
  anim = !!(anim && r.tr && r.tr.frames && r.tr.frames.n);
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
  const span = ymax - ymin || 10; ymin -= span * .06; ymax += span * .08; { const R = hydYR(r); ymin = R[0]; ymax = R[1]; }
  const W = 980, m = { l: 66, r: 16, t: 122, b: 130 }, pw = W - m.l - m.r, ph = 330, H = m.t + ph + m.b;
  const X = v => m.l + (v - xa) / (xb - xa) * pw, Y = v => m.t + (1 - (v - ymin) / (ymax - ymin)) * ph, f1 = v => v.toFixed(1);
  const o = [`<svg ${anim ? 'id="anSvg" ' : ''}viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="System profile with HGL and surge envelopes" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/>`];
  niceTicks(ymin, ymax, 7).forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}">${+v.toPrecision(5)}</text>`));
  if (!eq) niceTicks(0, total, 8).forEach(v => o.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="${HC.grid}" stroke-width=".6"/><text x="${X(v)}" y="${m.t + ph + 14}" text-anchor="middle" fill="${HC.axis}">${+v.toPrecision(6)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/>`);
  const line = (key, filt) => all.filter(q => q[key] !== null).map(q => `${X(q.x).toFixed(1)},${Y(q[key]).toFixed(1)}`);
  const polyOf = (pts) => pts.join(' ');
  // ground
  o.push(`<polygon points="${X(xa)},${m.t + ph} ${segs.flatMap(g => g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z - 0).toFixed(1)}`)).join(' ')} ${X(xb)},${m.t + ph}" fill="#d9c7a8" opacity=".55"/>`);
  // surge envelope + hot zones, drawn per pipe so the steps at pumps and valves stay sharp
  if (tr && !anim) segs.forEach(g => {
    const up = g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hx).toFixed(1)}`), dn = g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hn).toFixed(1)}`).reverse();
    o.push(`<polygon points="${up.join(' ')} ${dn.join(' ')}" fill="#2f80ed" opacity=".16"/>`);
    // over rating (red) and negative gauge pressure (orange)
    const zone = (test, hiF, loF, col, op) => { let run = []; const flush = () => { if (run.length > 1) o.push(`<polygon points="${run.map(q => `${X(q.x).toFixed(1)},${Y(hiF(q)).toFixed(1)}`).join(' ')} ${run.slice().reverse().map(q => `${X(q.x).toFixed(1)},${Y(loF(q)).toFixed(1)}`).join(' ')}" fill="${col}" opacity="${op}"/>`); run = []; }; g.pts.forEach(q => { if (test(q)) run.push(q); else flush(); }); flush(); };
    zone(q => q.hx > q.hr, q => q.hx, q => q.hr, '#e53935', .55);
    zone(q => q.hn < q.z, q => q.z, q => q.hn, '#ff9800', .55);
  });
  segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.hr).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.r}" stroke-dasharray="6 4" stroke-width="1.2"/><polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z - 10).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.p}" stroke-dasharray="2 3" stroke-width="1.2"/>`));
  segs.forEach(g => o.push(`<polyline points="${g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q.z).toFixed(1)}`).join(' ')}" fill="none" stroke="#6b4f2a" stroke-width="1.6"/>`));
  if (tr && !anim) { const allP = segs.flatMap(g => g.pts); o.push(`<polyline points="${allP.map(q => `${X(q.x).toFixed(1)},${Y(q.hx).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.b}" stroke-width="2.2" stroke-linejoin="round"/><polyline points="${allP.map(q => `${X(q.x).toFixed(1)},${Y(q.hn).toFixed(1)}`).join(' ')}" fill="none" stroke="${HC.o}" stroke-width="2.2" stroke-linejoin="round"/>`); }
  if (anim) {
    const al = r.alt && r.alt.tr && r.alt.tr.frames && r.alt.tr.frames.n ? r.alt : null;
    if (al) segs.forEach(g => { const t2 = al.tr.pipes.find(q => q.id === g.p.id); if (t2) ['Hmax', 'Hmin'].forEach(k => o.push(`<polyline points="${g.pts.map((q, i) => `${X(q.x).toFixed(1)},${Y(t2[k][i]).toFixed(1)}`).join(' ')}" fill="none" stroke="#7b3fb8" stroke-width="1.6" stroke-dasharray="4 3"/>`)); });
    segs.forEach((g, i) => o.push(`<polygon id="anEnv${i}" fill="#2f80ed" opacity=".22"/><path id="anNeg${i}" fill="none" stroke="#ff7a00" stroke-width="7" stroke-linecap="round" opacity=".55"/>`));
    segs.forEach((g, i) => { if (!i) return; const el = E(g.p.from); if (el && ['check_valve', 'pump', 'control_valve', 'isolation_valve'].includes(el.type)) o.push(`<line id="anJn${i}" stroke="${HC.o}" stroke-width="4" stroke-dasharray="5 3" opacity=".9"/><line id="anJx${i}" stroke="${HC.b}" stroke-width="4" stroke-dasharray="5 3" opacity=".9"/><text id="anJt${i}" font-size="10" font-weight="700" fill="${HC.o}" stroke="#fff" stroke-width="3" paint-order="stroke"></text>`); });
    o.push(`<polyline id="anMax" fill="none" stroke="${HC.b}" stroke-width="2.2" stroke-linejoin="round"/><polyline id="anMin" fill="none" stroke="${HC.o}" stroke-width="2.2" stroke-linejoin="round"/><polyline id="anLive" fill="none" stroke="#111827" stroke-width="3.4" stroke-linejoin="round"/>`);
  }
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
  mk.slice().forEach(q => { if (q.e.type === 'tee') outs(q.id).filter(l => !onPath.has(l.id)).forEach(l => { const b = E(l.to); if (b && (b.type === 'air_valve' || b.type === 'scour_valve' || b.type === 'relief_valve')) addMk(b.id, q.x); }); });
  mk.sort((a, b) => a.x - b.x);
  const sl = mk.map((q, i) => ({ q, px: X(q.x), lx: X(q.x), row: i % 2 })), gap = 58;
  [0, 1].forEach(rw => { const L = sl.filter(z => z.row === rw); for (let i = 1; i < L.length; i++) L[i].lx = Math.max(L[i].lx, L[i - 1].lx + gap); for (let i = L.length - 1; i >= 0; i--) { const mx = W - m.r - 18 - (L.length - 1 - i) * gap; L[i].lx = Math.min(L[i].lx, mx); } for (let i = 1; i < L.length; i++) L[i].lx = Math.max(L[i].lx, L[i - 1].lx + gap); });
  sl.forEach(z => {
    const y = 56 + z.row * 32, e = z.q.e, sc = e.type === 'tank' ? .3 : e.type === 'air_valve' ? .42 : .45, rot = e.type === 'air_valve' ? ' rotate(-90)' : '';
    o.push(`<polyline points="${z.px},${m.t} ${z.px},${m.t - 6} ${z.lx},${y + 9}" fill="none" stroke="${HC.gray}" stroke-dasharray="2 3"/><line x1="${z.px}" y1="${m.t}" x2="${z.px}" y2="${m.t + ph}" stroke="${HC.gray}" stroke-width=".7" stroke-dasharray="1 5"/>`);
    o.push(`<g transform="translate(${z.lx},${y})${rot} scale(${sc})">${symbolSVG(TYPES[e.type] ? e.type : 'custom', 2.2)}</g><text x="${z.lx}" y="${y + 21}" text-anchor="middle" font-size="9" font-weight="600" fill="${HC.k}">${esc(e.id)}</text>`.replace(`y="${y + 21}"`, `y="${y + 18 + (e.type === 'air_valve' ? 6 : 0)}"`));
  });
  mk.filter(q => q.e.type === 'pump').forEach(q => { const hu = st.H[q.id + ':u'], hd = st.H[q.id + ':d']; if (hu === undefined || hd === undefined) return; const x = X(q.x);
    o.push(`<line x1="${x}" y1="${Y(hu)}" x2="${x}" y2="${Y(hd)}" stroke="${HC.g}" stroke-width="3"/><polygon points="${x - 5},${Y(hd) + 8} ${x + 5},${Y(hd) + 8} ${x},${Y(hd)}" fill="${HC.g}"/><text x="${x + 8}" y="${(Y(hu) + Y(hd)) / 2}" font-size="10.5" font-weight="700" fill="${HC.g}">${q.id} lift ${(hd - hu).toFixed(1)} m</text>`); });
  mk.filter(q => q.e.type === 'check_valve').forEach(q => { const hu = st.H[q.id + ':u'], hd = st.H[q.id + ':d']; if (hu === undefined || hd === undefined) return; const x = X(q.x), cl = (hd - hu) > 1; o.push(`<line x1="${x}" y1="${Y(hu)}" x2="${x}" y2="${Y(hd)}" stroke="${cl ? HC.r : HC.g}" stroke-width="3"/>${cl ? `<text x="${x + 6}" y="${Math.min(Y(hu), Y(hd)) - 6}" font-size="10.5" font-weight="700" fill="${HC.r}">${q.id} CLOSED: pump not delivering, the pipe beyond is held up by the tank</text>` : ''}`); });
  if (tr && !anim) for (let i = 1; i < segs.length; i++) { const a = segs[i - 1].pts[segs[i - 1].pts.length - 1], b = segs[i].pts[0], el = E(segs[i].p.from); if (!el || Math.abs(a.hn - b.hn) < 2 || el.type === 'tee') continue; const x = X(b.x);
    o.push(`<line x1="${x}" y1="${Y(a.hn)}" x2="${x}" y2="${Y(b.hn)}" stroke="${HC.o}" stroke-width="2.2"/><text x="${x + 5}" y="${(Y(a.hn) + Y(b.hn)) / 2}" font-size="9" fill="${HC.o}">${esc(el.id)}: min ${a.hn.toFixed(0)} | ${b.hn.toFixed(0)} m</text>`); }
  // peak annotations on the path
  if (tr && !anim) {
    let pk = null, mn = null;
    segs.forEach(g => g.pts.forEach(q => { const a = (q.hx - q.z) * g.p.rho * rg, b = (q.hn - q.z) * g.p.rho * rg; if (!pk || a > pk.v) pk = { v: a, x: q.x, h: q.hx, id: g.p.id }; if (!mn || b < mn.v) mn = { v: b, x: q.x, h: q.hn, id: g.p.id }; }));
    const note = (a, col, txt, up) => { const px = Math.min(Math.max(X(a.x), m.l + 70), W - m.r - 70), py = Y(a.h), pyl = Math.min(Math.max(py + (up ? -16 : 18), m.t + 12), m.t + ph - 12); o.push(`<circle cx="${X(a.x)}" cy="${py}" r="4.5" fill="${col}" stroke="#fff" stroke-width="1.5"/><g transform="translate(${px},${pyl})"><rect x="-68" y="-10" width="136" height="16" rx="4" fill="#fff" stroke="${col}"/><text text-anchor="middle" y="2" font-size="10" font-weight="700" fill="${col}">${esc(txt)}</text></g>`); };
    note(pk, HC.b, `Max ${Math.round(pk.v)} kPa (${pk.id})`, true); note(mn, HC.o, `Min ${Math.round(mn.v)} kPa (${mn.id})`, false);
  }
  // legend
  const lg = [['Ground / pipe', '#6b4f2a'], ['Steady HGL', HC.g], ...(tr ? [['Max surge HGL', HC.b], ['Min surge HGL', HC.o]] : []), ['Rating (PN)', HC.r], ['Vapour limit', HC.p]]; let lx = m.l;
  o.push(`<text x="${m.l}" y="16" font-weight="600" font-size="12.5" fill="${HC.k}">${anim ? 'System profile: pressure envelope animation' : 'System profile: HGL and surge envelopes along the main path'} (${esc(r.label)})</text>${anim ? `<text id="anClock" x="${W - m.r}" y="16" text-anchor="end" font-weight="700" font-size="13" fill="${HC.b}"></text>` : ''}`);
  lg.forEach(([n, c]) => { o.push(`<line x1="${lx}" y1="30" x2="${lx + 16}" y2="30" stroke="${c}" stroke-width="2.4" ${/Rating|Vapour/.test(n) ? 'stroke-dasharray="5 3"' : ''}/><text x="${lx + 20}" y="34" fill="${HC.axis}">${n}</text>`); lx += 26 + n.length * 6; });
  if (tr) { o.push(`<rect x="${lx}" y="25" width="14" height="10" fill="#e53935" opacity=".55"/><text x="${lx + 18}" y="34" fill="${HC.axis}">Over rating</text>`); lx += 90; o.push(`<rect x="${lx}" y="25" width="14" height="10" fill="#ff9800" opacity=".55"/><text x="${lx + 18}" y="34" fill="${HC.axis}">Negative pressure</text>`); }
  o.push(`<text transform="translate(13,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}">Head (m RL)</text>`);
  o.push(`<text x="${m.l + pw / 2}" y="${m.t + ph + 32}" text-anchor="middle" fill="${HC.axis}">${eq ? 'Chainage from source (m), pipes drawn equally spaced' : 'Chainage from source (m)'}</text>`);
  if (eq) { let ch = 0; segs.forEach((g, i) => { o.push(`<text x="${X(g.x0).toFixed(1)}" y="${m.t + ph + 15}" text-anchor="middle" font-size="10" fill="${HC.axis}">${Math.round(ch)}</text>`); ch += g.p.L; if (i === segs.length - 1) o.push(`<text x="${X(g.x1).toFixed(1)}" y="${m.t + ph + 15}" text-anchor="middle" font-size="10" fill="${HC.axis}">${Math.round(ch)}</text>`); }); }
  // pipe strips: pressure utilisation and velocity
  const sy = m.t + ph + 58, vmax = REF.criteria.vMax;
  const strip = (y, title, fn) => { o.push(`<text x="${m.l}" y="${y - 4}" font-size="10" fill="${HC.axis}">${title}</text>`); segs.forEach(g => { const [c, tx] = fn(g), x = X(g.x0), w = X(g.x1) - x, lab = w > 64 ? `${g.p.id}  ${tx}` : w > 30 ? tx : ''; o.push(`<rect x="${x}" y="${y}" width="${Math.max(1, w - 1)}" height="22" fill="${c}" stroke="#fff"/>${lab ? `<text x="${x + w / 2}" y="${y + 14}" text-anchor="middle" font-size="9.5" fill="${HC.k}">${esc(lab)}</text>` : ''}`); }); };
  strip(sy, 'Pipe pressure utilisation: maximum pressure ÷ pipe rating', g => [g.util >= 1 ? '#f5b5b5' : g.util >= .7 ? '#ffe2a8' : '#c8ead6', `${Math.round(g.util * 100)}%`]);
  strip(sy + 40, `Velocity (criterion ${vmax} m/s)`, g => [g.V > vmax ? '#ffe2a8' : '#dbe7fb', `${g.V.toFixed(2)} m/s`]);
  o.push('</svg>');
  if (anim) HYD.profGeo = { X, Y, segs: segs.map(g => ({ x0: g.x0, x1: g.x1, p: g.p })) };
  return anim ? o.join('') : `<div class="chartbox">${o.join('')}</div>`;
}


/* ---------- animated surge profile (like an animated profile in surge-analysis packages): the HGL moves, the envelopes grow with time ---------- */
function hydAnimGeo(r) {
  const net = r.net, tr = r.tr, fr = tr && tr.frames; if (!fr || !fr.n) return null;
  const path = hydMainPath(net), nP = path.map(id => net.pipes.find(q => q.id === id)).filter(Boolean); if (!nP.length) return null;
  const eq = hydEq(r), unit = nP.reduce((a, p) => a + p.L, 0) / nP.length, segs = []; let off = 0;
  nP.forEach(p => { const f = fr.pipes[p.id], Ld = eq ? unit : p.L; segs.push({ p, f, x0: off, x1: off + Ld, xs: f.idx.map(i => off + Ld * i / p.N), zs: f.idx.map(i => p.z1 + (p.z2 - p.z1) * i / p.N) }); off += Ld; });
  return { segs, total: off, fr, eq };
}
function hydAnimHTML(r) {
  const g = hydAnimGeo(r); if (!g) return hydProfile(r);
  const { segs, total, fr } = g, tr = r.tr, alt = r.alt && r.alt.tr && r.alt.tr.frames && r.alt.tr.frames.n ? r.alt : null, rg = G / 1000;
  const prof = hydProfile(r, true), pg = HYD.profGeo; if (!pg) return hydProfile(r);
  const locs = []; segs.forEach(sg => { locs.push({ s: sg, j: 0, name: `${sg.p.id} start (${sg.p.from})` }); locs.push({ s: sg, j: sg.f.M - 1, name: `${sg.p.id} end (${sg.p.to})` }); });
  HYD.anim = HYD.anim || { k: 0, playing: false, speed: 1 }; const an = HYD.anim; an.geo = { X: pg.X, Y: pg.Y, segs, total, fr, locs, alt, tr, rg }; if (an.loc === undefined || an.loc >= locs.length) { const gm = r.gmin && r.gmin.id; an.loc = Math.max(0, locs.findIndex(l => l.s.p.id === gm)); }
  const avTxt = tr.avs && tr.avs.length ? `<span class="muted small">Air valves: ${r.tr.av ? 'ON' : 'OFF'} in this run${alt ? `; dashed purple lines = same event with air valves ${alt.av ? 'ON' : 'OFF'}` : ''}.</span>` : '';
  return `<div class="chartbox anim" id="hydAnim"><div class="hform" style="gap:8px;align-items:center"><button class="btn pri sm" data-an="play">&#9654; Play</button><button class="btn sm" data-an="restart">&#8634; Restart</button><label>Speed <select data-an="speed"><option value="0.25">0.25x</option><option value="0.5">0.5x</option><option value="1" selected>1x</option><option value="2">2x</option><option value="4">4x</option></select></label><input type="range" data-an="seek" min="0" max="${fr.n - 1}" value="0" style="flex:1;min-width:200px"><label>Point <select data-an="loc">${locs.map((l, i) => `<option value="${i}" ${i === an.loc ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label></div>${avTxt}
    ${prof}<div id="anTime"></div><div class="muted small">Press Play: the black line is the head right now; blue / orange lines are the maximum / minimum head reached so far, so the envelope builds as the event runs. Vertical steps at a check valve or pump are real: the two sides are at different heads (e.g. NRV closed, pump side low, pipe side held up by the tank). Orange halo = head below the pipe (vacuum). Green dashed = steady state, red dashed = pipe rating.</div></div>`;
}
function hydAnimDraw(k) {
  const an = HYD.anim, g = an && an.geo; if (!g) return; const { X, Y, segs, fr, tr, rg } = g; k = Math.max(0, Math.min(fr.n - 1, Math.round(k))); an.k = k;
  const $$ = id => document.getElementById(id); if (!$$('anSvg')) return;
  const pts = (arr) => segs.flatMap(sg => { const f = sg.f, o = k * f.M; return Array.from({ length: f.M }, (_, j) => `${X(sg.xs[j]).toFixed(1)},${Y(arr[o + j]).toFixed(1)}`); });
  const A = { HX: [], HN: [], H: [] }; segs.forEach((sg, i) => { const f = sg.f, o = k * f.M, pt = (arr, j) => `${X(sg.xs[j]).toFixed(1)},${Y(arr[o + j]).toFixed(1)}`, all = (arr) => Array.from({ length: f.M }, (_, j) => pt(arr, j));
    const up = all(f.HX), dn = all(f.HN).reverse(); $$('anEnv' + i).setAttribute('points', up.join(' ') + ' ' + dn.join(' '));
    A.HX.push(...up); A.HN.push(...dn.slice().reverse()); A.H.push(...all(f.H));
    let runs = [], cur = []; for (let j = 0; j < f.M; j++) { if (f.H[o + j] < sg.zs[j] - 1e-6) cur.push(pt(f.H, j)); else { if (cur.length) runs.push(cur); cur = []; } } if (cur.length) runs.push(cur);
    $$('anNeg' + i).setAttribute('d', runs.map(rn => 'M' + rn.join(' L') + (rn.length === 1 ? ' L' + rn[0] : '')).join(' ')); });
  segs.forEach((sg, i) => { const j = $$('anJn' + i); if (!j || !i) return; const pv = segs[i - 1], el = E(sg.p.from), f0 = pv.f, f1 = sg.f, o0 = k * f0.M + f0.M - 1, o1 = k * f1.M, x = X(sg.xs[0]);
    const yn0 = Y(f0.HN[o0]), yn1 = Y(f1.HN[o1]), yx0 = Y(f0.HX[o0]), yx1 = Y(f1.HX[o1]); j.setAttribute('x1', x); j.setAttribute('x2', x); j.setAttribute('y1', yn0); j.setAttribute('y2', yn1); const jx = $$('anJx' + i); jx.setAttribute('x1', x); jx.setAttribute('x2', x); jx.setAttribute('y1', yx0); jx.setAttribute('y2', yx1);
    const dh = Math.abs(f0.HN[o0] - f1.HN[o1]); $$('anJt' + i).textContent = dh > 2 ? `${el.id}: ${f0.HN[o0].toFixed(0)} | ${f1.HN[o1].toFixed(0)} m` : ''; $$('anJt' + i).setAttribute('x', x + 6); $$('anJt' + i).setAttribute('y', (yn0 + yn1) / 2); });
  $$('anMax').setAttribute('points', A.HX.join(' ')); $$('anMin').setAttribute('points', A.HN.join(' ')); $$('anLive').setAttribute('points', A.H.join(' '));
  const t = fr.t[k]; $$('anClock').textContent = `t = ${t.toFixed(1)} s  /  ${tr.tsim} s`;
  const sl = document.querySelector('#hydAnim [data-an=seek]'); if (sl && +sl.value !== k) sl.value = k;
  hydAnimTime();
}
function hydAnimTime() {
  const an = HYD.anim, g = an.geo, host = document.getElementById('anTime'); if (!host) return; const { segs, fr, locs, tr, alt, rg } = g, L = locs[an.loc], sg = L.s, f = sg.f, p = sg.p, j = L.j, z = sg.zs[j];
  const ser = (frm, tt) => Array.from({ length: frm.n }, (_, k) => (frm.pipes[p.id].H[k * f.M + j] - z) * p.rho * rg);
  const a = ser(fr), b = alt ? ser(alt.tr.frames) : null, ts = fr.t, W = 980, Hh = 190, m = { l: 66, r: 16, t: 24, b: 30 }, pw = W - m.l - m.r, ph = Hh - m.t - m.b;
  const all = [...a, ...(b || [])]; let lo = Math.min(...all, 0), hi = Math.max(...all); const sp = hi - lo || 10; lo -= sp * .06; hi += sp * .08;
  const X = v => m.l + v / tr.tsim * pw, Y = v => m.t + (1 - (v - lo) / (hi - lo)) * ph, line = (ar, col, dash, w = 2) => `<polyline points="${ar.map((v, k) => `${X(ts[k]).toFixed(1)},${Y(v).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const o = [`<svg viewBox="0 0 ${W} ${Hh}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${Hh}" fill="#fff"/>`];
  niceTicks(lo, hi, 5).forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${v === 0 ? HC.axis : HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}">${+v.toPrecision(5)}</text>`));
  niceTicks(0, tr.tsim, 8).forEach(v => o.push(`<text x="${X(v)}" y="${m.t + ph + 14}" text-anchor="middle" fill="${HC.axis}">${v}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/>`);
  if (HYD.last && HYD.last.params) o.push(`<line x1="${X(HYD.last.params.tEvent)}" y1="${m.t}" x2="${X(HYD.last.params.tEvent)}" y2="${m.t + ph}" stroke="${HC.r}" stroke-dasharray="4 3"/><text x="${X(HYD.last.params.tEvent) + 4}" y="${m.t + 11}" font-size="9.5" fill="${HC.r}">event</text>`);
  if (b) o.push(line(b, '#7b3fb8', '3 3', 1.6)); o.push(line(a, HC.b));
  o.push(`<line id="anCur" x1="${X(ts[an.k])}" y1="${m.t}" x2="${X(ts[an.k])}" y2="${m.t + ph}" stroke="${HC.k}" stroke-width="1.4"/><circle cx="${X(ts[an.k])}" cy="${Y(a[an.k])}" r="4.5" fill="${HC.b}"/><text x="${Math.min(W - 90, X(ts[an.k]) + 8)}" y="${Math.max(m.t + 12, Y(a[an.k]) - 8)}" font-weight="700" fill="${HC.b}">${a[an.k].toFixed(0)} kPa</text>`);
  o.push(`<text x="${m.l}" y="14" font-weight="600" fill="${HC.k}">Pressure at ${esc(L.name)} (kPa g)${b ? ' - solid: air valves ' + (tr.av ? 'ON' : 'OFF') + ', dashed: ' + (alt.av ? 'ON' : 'OFF') : ''}</text><text x="${m.l + pw / 2}" y="${Hh - 4}" text-anchor="middle" fill="${HC.axis}">Time (s)</text></svg>`);
  host.innerHTML = o.join('');
}
function hydAnimBind(r) {
  const box = document.getElementById('hydAnim'); const an = HYD.anim; if (!box || !an || !an.geo) return; cancelAnimationFrame(an.raf); an.playing = false;
  const btn = box.querySelector('[data-an=play]'), total = an.geo.fr.n;
  const tick = (ts) => { if (!an.playing) return; if (!an.last) an.last = ts; const dt = (ts - an.last) / 1000; an.last = ts; an.pos = (an.pos ?? an.k) + dt * an.speed * (total / 14); if (an.pos >= total - 1) { an.pos = total - 1; an.playing = false; btn.innerHTML = '&#9654; Play'; } hydAnimDraw(an.pos); if (an.playing) an.raf = requestAnimationFrame(tick); };
  box.onclick = ev => { const b = ev.target.closest('[data-an]'); if (!b) return; ev.stopPropagation(); const a = b.dataset.an;
    if (a === 'play') { if (an.playing) { an.playing = false; btn.innerHTML = '&#9654; Play'; } else { if (an.k >= total - 1) an.pos = 0; else an.pos = an.k; an.playing = true; an.last = 0; btn.innerHTML = '&#10074;&#10074; Pause'; an.raf = requestAnimationFrame(tick); } }
    if (a === 'restart') { an.pos = 0; an.last = 0; hydAnimDraw(0); } };
  box.oninput = ev => { const d = ev.target.dataset.an; if (d === 'seek') { an.pos = +ev.target.value; hydAnimDraw(an.pos); } };
  box.onchange = ev => { ev.stopPropagation(); const d = ev.target.dataset.an; if (d === 'speed') an.speed = +ev.target.value; if (d === 'loc') { an.loc = +ev.target.value; hydAnimTime(); } };
  an.speed = an.speed || 1; an.pos = 0; hydAnimDraw(0);
}

function hydCharts(r) {
  const net = r.net, path = hydMainPath(net), tr = r.tr, out = [];
  if (!path.length) return '<div class="muted">No continuous source-to-destination path found for the profile chart.</div>';
  const pk = HYD.p.chart; let off = 0; out.push(tr && tr.frames && tr.frames.n ? hydAnimHTML(r) : hydProfile(r));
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
    const mk = (title, yl, keys, flowy) => keys.length ? `<div class="chartbox">${chartSVG({ title, xl: 'Time (s)', yl, h: 240, series: keys.map((k, i) => ({ name: k.replace(/ \((L\/s|kPa|%)\)/, ''), color: col[i % col.length], x: t, y: flowy ? S1[k].v.map(q => fv(q)) : S1[k].v })) })}</div>` : '';
    out.push(mk('Flow (' + fL() + ')', fL(), pick(/flow/, 6), true));
    out.push(mk('Pressure at pumps and valves (kPa g)', 'kPa', pick(/upstream|downstream/, 6)));
    out.push(mk('Pump speed and valve opening (%)', '%', pick(/speed|opening/, 6)));
  }
  return out.join('');
}

function hydFmt(v, d = 0) { return v === undefined || v === null || !isFinite(v) ? '' : (+v).toFixed(d); }
function hydNodeForm(r) {   // pressure check points: pick a line and a distance, or put one on every line
  const ids = (typeof hydMainPath === 'function' ? hydMainPath(r.net) : []).filter(id => S.lines.some(l => l.id === id)), all = ids.length ? ids : S.lines.map(l => l.id);
  return `<div class="sec"><h3>Pressure check points <span class="hint">read the pressure at any point on a pipe</span></h3><div class="hform" style="flex-wrap:wrap;gap:8px;align-items:center"><label>Pipe <select class="in" style="width:auto" id="hnLine">${all.map(id => `<option>${esc(id)}</option>`).join('')}</select></label><label>Distance from the start of the pipe (m) <input class="in" style="width:90px" id="hnAt" type="number" min="0" step="1" placeholder="half way"></label><button class="btn sm pri" style="width:auto" data-hact="nodeAdd">Add check point</button><button class="btn sm" style="width:auto" data-hact="nodeMid">One on every pipe shown</button>${hydNodes(r).length ? '<button class="btn sm" style="width:auto" data-hact="nodeClr">Remove all</button>' : ''}</div></div>`;
}


/* ---------- balance the running bore pumps to the design flow of each pump (speed trim / throttle) ---------- */
function hydBalCalc(target) {
  const ps = S.elements.filter(e => e.type === 'pump' && !HYD.p.off[e.id] && lgIsBore(e)); if (ps.length < 2) return null;
  const save = Object.assign({}, ...ps.map(e => ({ [e.id]: e.speed_pct }))), sp = {}; ps.forEach(e => { sp[e.id] = num(e.speed_pct) || 100; });
  let rows = [], ok = false;
  try {
    const q0 = {}; for (let it = 0; it < 60; it++) {
      ps.forEach(e => { e.speed_pct = sp[e.id]; });
      const r = hydRun('steady'), q = {}; r.steady.elems.filter(x => x.el.type === 'pump').forEach(x => { q[x.id] = Math.max(0, x.Q); });
      if (it === 0) Object.assign(q0, q);
      let worst = 0; ps.forEach(e => { const Q = q[e.id] || .01, rel = target / Q - 1; worst = Math.max(worst, Math.abs(rel)); sp[e.id] = Math.max(30, Math.min(115, sp[e.id] * (1 + .55 * rel))); });
      rows = ps.map(e => ({ id: e.id, q0: q0[e.id] || 0, q1: q[e.id] || 0, sp: sp[e.id], H: num(e.duty_head_m) })); if (worst < .01) { ok = true; break; }
    }
  } finally { ps.forEach(e => { if (save[e.id] === undefined) delete e.speed_pct; else e.speed_pct = save[e.id]; }); }
  return { rows, ok, target };
}
function hydBalHTML() {
  const ps = S.elements.filter(e => e.type === 'pump' && !HYD.p.off[e.id] && lgIsBore(e)); if (ps.length < 2) return '';
  const Qd = num(S.sys && S.sys.flow_ls), dflt = HYD.balT || (Qd ? +(Qd / ps.length).toFixed(1) : 10), B = HYD.bal;
  let tb = ''; if (B) { const lim = B.rows.some(r => r.sp > 100.5); tb = `<div class="tw"><table class="t"><thead><tr><th>Pump</th><th>Flow now</th><th>Speed needed</th><th>Flow after</th><th>Action</th></tr></thead><tbody>${B.rows.map(r => `<tr><td><b>${esc(r.id)}</b></td><td class="n">${fr(r.q0, 1)}</td><td class="n"><b>${r.sp.toFixed(0)}%</b></td><td class="n">${fr(r.q1, 1)}</td><td>${r.sp > 100.5 ? 'Needs MORE than full speed: this pump cannot reach the target. Upsize the pump or cut losses (larger DN, fewer fittings).' : r.sp < 99.5 ? `Trim to ${r.sp.toFixed(0)}% on a VSD, or throttle its discharge valve until the flow reads ${fr(B.target, 1)}.` : 'No change.'}</td></tr>`).join('')}</tbody></table></div>
    <p class="small">${B.ok && !lim ? `Solved: every pump delivers ${fr(B.target, 1)} ${fL()} (within 1%).` : B.ok ? `Reachable only by running the pumps flagged above faster than 100% speed, so with these pumps the best safe option is the target at the highest flow they can all share. Upsize those pumps or reduce the pipe losses.` : 'Not solved: the target is not reachable with these pumps (see the notes above).'} ${lim ? '' : 'Pumps running faster than needed are slowed so the header pressure falls, which lifts the weaker pumps.'} <button class="btn pri sm" data-hact="balApply">Apply these speeds to the P&amp;ID pumps</button></p>`; }
  return `<div class="hpgs"><div class="hpg" style="min-width:420px"><b class="hpgh">Balance pumps to the design flow</b><div class="hform" style="gap:8px;align-items:end"><label>Target per pump (${fL()}) <input class="in" style="width:80px" id="hbalT" value="${dflt}"></label><button class="btn sm" data-hact="bal">Solve</button></div><p class="muted small">Parallel pumps on one header rarely share flow equally: the strongest pump pushes the header pressure up and the others slide back up their curves. This finds the speed (or throttling) that gives each pump the same flow.</p>${tb}</div></div>`;
}
function hydPumpGroupsHTML(pumps) {
  const p = HYD.p, bores = pumps.filter(lgIsBore), others = pumps.filter(e => !lgIsBore(e)), chk = e => `<label class="chk"><input type="checkbox" data-hpump="${esc(e.id)}" ${p.off[e.id] ? '' : 'checked'}> <b>${esc(e.id)}</b></label>`;
  const dest = e => { try { const r = pmDown(e); return r ? r.sink.id : ''; } catch (x) { return ''; } };
  const grp = (title, list, sub, key) => `<div class="hpg"><div class="hpgh"><b>${esc(title)}</b><span class="hint">${esc(sub)}</span>${list.length > 1 ? `<button class="btn sm" style="width:auto" data-hact="grpOn" data-g="${key}">all on</button><button class="btn sm" style="width:auto" data-hact="grpOff" data-g="${key}">all off</button>` : ''}</div><div>${list.map(chk).join('')}</div></div>`;
  const mixed = bores.length && others.some(o => dest(o) && dest(o) === dest(bores[0]));
  return `<fieldset class="inl hpgs"><legend>Pumps running</legend>${bores.length ? grp('Bore pumps (run together)', bores, 'duty feed to ' + (dest(bores[0]) || '?'), 'bores') : ''}${others.map(o => grp(o.id, [o], dest(o) ? 'delivers to ' + dest(o) : '', o.id)).join('')}${mixed ? `<label class="chk small"><input type="checkbox" data-hmix ${p.allowMix ? 'checked' : ''}> Allow a changeover (bore pumps and a pump delivering to the same tank running together)</label>` : ''}</fieldset>`;
}
function hydTankHTML() {
  const tanks = S.elements.filter(e => e.type === 'tank'); if (!tanks.length) return '';
  const opt = (e, v, t) => `<option value="${v}" ${(e.hyd_lvl || 'init') === v ? 'selected' : ''}>${t}</option>`;
  return `<fieldset class="inl hpgs"><legend>Tank levels and back pressure for this run</legend><div class="tw"><table class="t"><thead><tr><th>Tank</th><th>Water level used</th><th>Custom level (m above floor)</th><th>Extra back pressure (kPa)</th></tr></thead><tbody>${tanks.map(e => { const g = tankGeom(e, ins(e.id).length ? 'dst' : 'src'); return `<tr><td><b>${esc(e.id)}</b> <span class="hint">${esc(lgSinkKind(e))}, ${ins(e.id).length ? 'receives' : 'supplies'}</span></td><td><select class="in" style="width:auto" data-htk="${esc(e.id)}.hyd_lvl">${opt(e, 'init', 'As entered (initial) ' + g.init.toFixed(1) + ' m')}${opt(e, 'min', 'Minimum ' + g.minL.toFixed(1) + ' m')}${opt(e, 'mid', 'Mid ' + ((g.minL + g.maxL) / 2).toFixed(1) + ' m')}${opt(e, 'max', 'Maximum ' + g.maxL.toFixed(1) + ' m')}${opt(e, 'custom', 'Custom')}</select></td><td><input class="in" type="number" step="any" style="width:90px" data-htk="${esc(e.id)}.hyd_lvl_m" value="${esc(e.hyd_lvl_m ?? '')}" ${e.hyd_lvl === 'custom' ? '' : 'disabled'}></td><td><input class="in" type="number" step="any" style="width:90px" data-htk="${esc(e.id)}.hyd_back_kpa" value="${esc(e.hyd_back_kpa ?? '')}" placeholder="0"></td></tr>`; }).join('')}</tbody></table></div><div class="muted small">A high level in the receiving tank and any pressure on it are the back pressure the pumps must beat. The run uses these; the tank data on the P&amp;ID is not changed.</div></fieldset>`;
}
function hydPidInit() {
  const host = $('#hydPid'); if (!host) return; const r = HYD.last;
  try { const o = renderPID({ mode: view.layoutMode, findings: r && r.findings ? r.findings : [], selected: null, dots: true }); host.innerHTML = o.svg; } catch (e) { console.error(e); host.innerHTML = '<div class="hint">Could not draw the P&amp;ID.</div>'; }
}
function hydPane() {
  try { if (typeof pmAuto === 'function') pmAuto(pmData()); } catch (e) { console.error(e); }   // linked: pump duties follow System information and the P&ID
  const p = HYD.p, r = HYD.last, net = r ? r.net : null;
  const pumps = S.elements.filter(e => e.type === 'pump'), valves = S.elements.filter(e => e.type === 'isolation_valve' || e.type === 'control_valve');
  const sc = Object.keys(SCEN);
  let h = `<div class="hyd"><div class="hbar"><div class="chips" role="radiogroup" aria-label="Scenario">${sc.map(k => `<button class="chip ${p.scenario === k ? 'on' : ''}" data-hact="scen" data-k="${k}" role="radio" aria-checked="${p.scenario === k}">${esc(SCEN[k].split(':')[0].replace(/^Steady state$/, 'Steady state'))}</button>`).join('')}</div>
    <div class="muted small">${esc(SCEN[p.scenario])}</div>
    <div class="hform">
      ${p.scenario !== 'steady' ? `<label>Simulate (s) <input type="number" min="5" step="5" data-hk="tsim" value="${p.tsim}"></label><label>Event at (s) <input type="number" min="0" step="0.5" data-hk="tEvent" value="${p.tEvent}"></label>` : ''}
      ${p.scenario === 'valve' ? `<label>Valve <select data-hk="valve">${valves.map(v => `<option ${p.valve === v.id ? 'selected' : ''}>${esc(v.id)}</option>`).join('')}</select></label><label>Closing time (s) <input type="number" min="0.05" step="0.5" data-hk="closeT" value="${p.closeT}"></label>` : ''}
      ${p.scenario === 'slam' ? `<label>Check valve closes (s) after flow reverses <input type="number" min="0" step="0.1" data-hk="cvDelay" value="${p.cvDelay}"></label>` : ''}
      ${pumps.length ? hydPumpGroupsHTML(pumps) : ''}${hydBalHTML()}
      ${hydTankHTML()}
      ${p.scenario !== 'steady' && S.elements.some(e => e.type === 'air_valve') ? `<fieldset class="inl"><legend>Air valves</legend><label class="chk"><input type="checkbox" data-hav="av" ${p.av !== false ? 'checked' : ''}> Active in simulation</label><label class="chk"><input type="checkbox" data-hav="compare" ${p.compare ? 'checked' : ''}> Also run the other way and compare</label></fieldset>` : ''}
      <button class="btn pri" data-hact="run">Run ${p.scenario === 'steady' ? 'steady state' : 'simulation'}</button><button class="btn" data-hact="all" title="Run all five cases and compare">Run all five</button>
      ${r && !r.error ? `<button class="btn" data-hact="xlsx">Export results (Excel)</button>` : ''}
    </div></div>`;
  const secIds = Array.isArray(S.hydSec) && S.hydSec.length ? new Set(S.hydSec.filter(id => S.lines.some(l => l.id === id))) : null;
  const secEls = new Set(); if (secIds) S.lines.filter(l => secIds.has(l.id)).forEach(l => { secEls.add(l.from); secEls.add(l.to); });
  const inSec = id => !secIds || secIds.has(id) || secEls.has(id);
  h += `<div class="banner ${secIds ? 'ok' : ''}" style="margin:6px 0">${secIds ? `<b>Showing the section you picked on the P&amp;ID:</b> ${[...secIds].map(esc).join(' &rarr; ')} (${Math.round([...secIds].reduce((a, id) => a + (num(lget(S.lines.find(l => l.id === id), 'length_m')) || 0), 0))} m). The whole system is still solved, so the boundary conditions are right; the profile, charts, tables and findings below show this section only. <button class="btn sm" data-hact="secAll">Show the whole system</button>` : `<b>Section:</b> the profile follows the main path. To look at one part of the system, use <b>Select section</b> on the P&amp;ID tab (click the first and last line), then press <b>Show in Hydraulics</b>.`} <button class="btn sm" data-hact="secPick">Pick on the P&amp;ID</button></div>`;
  if (!r) h += `<div class="hmsg">Choose a case and press Run. Inputs missing from the model (lengths, elevations, pump curves) are replaced by assumptions that are listed with the results: enter the real values in the Item tab and run again.</div>`;
  else if (r.error) h += `<div class="banner err">${esc(r.error)}</div>`;
  else {
    const st = r.steady, cnt = k => r.findings.filter(f => f.sev === k).length;
    try { if (r.sig && r.sig !== JSON.stringify([S.elements, S.lines])) h += `<div class="banner err" style="margin:6px 0"><b>These results are out of date.</b> You changed the model (tank levels, elevations, pump data or similar) after this run. Press Run again, or the profile mixes old heads with the new tank and pump data.</div>`; } catch (e) { /* ignore */ }
    h += `<div class="hres"><div class="hhead"><strong>${esc(r.label)}</strong><span class="muted small"> ${r.tr ? `${r.tr.steps.toLocaleString()} steps of ${(r.tr.dt * 1000).toFixed(1)} ms, ${r.tr.cells} reaches, ${Math.round(r.tr.ms)} ms to compute` : `solver ${st.conv ? 'converged' : 'did not converge'} in ${st.iter} iterations`}</span></div>`;
    h += `<div class="kpis">`;
    const kpi = (l, v, s, c) => `<div class="kpi ${c || ''}"><div class="kl">${esc(l)}</div><div class="kv">${v}</div><div class="ks">${s || ''}</div></div>`;
    const spp = st.pipes.filter(x => inSec(x.id)).length ? st.pipes.filter(x => inSec(x.id)) : st.pipes, maxV = Math.max(...spp.map(x => Math.abs(x.V))), mp = spp.reduce((a, b) => Math.abs(b.V) > Math.abs(a.V) ? b : a);
    if (r.tr) h += kpi('Max pressure', `${hydFmt(r.gmax.v / (9.81 * sysFluidInfo().sg), 1)} <small>m H2O</small>`, `${Math.round(r.gmax.v)} kPa · ${r.gmax.id} · ${hydFmt(r.gmax.x)} m · t = ${hydFmt(r.gmax.t, 1)} s`, cnt('ERROR') ? 'bad' : '') + kpi('Min pressure', `${hydFmt(r.gmin.v / (9.81 * sysFluidInfo().sg), 1)} <small>m H2O</small>`, `${Math.round(r.gmin.v)} kPa · ${r.gmin.id} · ${hydFmt(r.gmin.x)} m · t = ${hydFmt(r.gmin.t, 1)} s`, r.gmin.v < -50 ? 'bad' : '');
    h += kpi('Max velocity', `${maxV.toFixed(2)} <small>m/s</small>`, mp.id, maxV > REF.criteria.vMax ? 'warn' : '');
    st.elems.filter(x => inSec(x.id)).forEach(x => { h += kpi(x.id + ' duty point', `${fr(x.Q, 1)} <small>${fL()}</small>`, `${x.H.toFixed(1)} m · ${x.P.toFixed(1)} kW`, Math.abs(x.Q / (x.el.Qd * 1000) - 1) > .1 ? 'warn' : ''); });
    h += `</div>`;
    h += `<div class="chips"><span class="muted small">Profile spacing:</span><button class="chip ${!hydEq(r) ? 'on' : ''}" data-hact="xs" data-k="scale">To scale</button><button class="chip ${hydEq(r) ? 'on' : ''}" data-hact="xs" data-k="equal">Equal (pump station detail)</button><span class="muted small">Detail chart:</span><button class="chip ${p.chart === 'hgl' ? 'on' : ''}" data-hact="chart" data-k="hgl">Head (m RL)</button><button class="chip ${p.chart === 'kpa' ? 'on' : ''}" data-hact="chart" data-k="kpa">Pressure (kPa)</button></div>`;
    if (r.alt) { const sum = t => ({ mx: Math.max(...t.pipes.map(q => q.pmax)), mn: Math.min(...t.pipes.map(q => q.pmin)), cav: t.cav, air: Math.max(0, ...(t.avs || []).map(a => a.vmax * 1000)), inn: Math.max(0, ...(t.avs || []).map(a => a.inMax * 1000)) }), a = sum(r.tr), b = sum(r.alt.tr), on = r.tr.av ? a : b, off = r.tr.av ? b : a;
      h += `<div class="sec"><h3>Air valves ON vs OFF <span class="hint">same event, same data</span></h3><div class="tw"><table class="t"><thead><tr><th></th><th>Air valves ON</th><th>Air valves OFF</th></tr></thead><tbody><tr><td>Maximum pressure (kPa)</td><td class="n">${hydFmt(on.mx)}</td><td class="n">${hydFmt(off.mx)}</td></tr><tr><td>Minimum pressure (kPa)</td><td class="n">${hydFmt(on.mn)}</td><td class="n">${hydFmt(off.mn)}</td></tr><tr><td>Vapour-clamp steps (column separation)</td><td class="n">${on.cav}</td><td class="n">${off.cav}</td></tr><tr><td>Peak air admitted (L)</td><td class="n">${on.air.toFixed(1)}</td><td class="n">&ndash;</td></tr><tr><td>Peak air inflow (${fL()})</td><td class="n">${fr(on.inn, 1)}</td><td class="n">&ndash;</td></tr></tbody></table></div><p class="hint">Air valve model: orifice flow in and out at the tee, air volume tracked, no air-pocket compressibility. Indicative: confirm with the valve supplier's air-flow curves.</p></div>`; }
    h += hydCharts(r);
    try { h += avAnimHTML(r); } catch (e) { console.error(e); }
    h += `<div class="sec"><h3>P&amp;ID with the warnings and errors <button class="btn sm" data-hact="gopid">→ Open the P&amp;ID tab</button></h3><div class="hint">The drawing now lives on the P&amp;ID tab (red = error, orange = warning). Results by line are shown on the diagram below.</div></div>`;
    h += `<div class="chips"><span class="sv ERROR">${cnt('ERROR')} errors</span><span class="sv WARN">${cnt('WARN')} warnings</span></div>`;
    h += `<div class="flist">${r.findings.filter(f => !secIds || !f.ids.length || f.ids.some(inSec)).map(f => `<div class="fi ${f.sev}" ${f.ids[0] ? `data-hsel="${esc(f.ids[0])}"` : ''}><span class="sv ${f.sev === 'INFO' ? 'low' : f.sev}">${f.sev}</span> ${esc(f.msg)}</div>`).join('')}</div>`;
    const nds = hydNodes(r).filter(n => inSec(n.line));
    if (nds.length) h += `<div class="sec"><h3>Hydraulic nodes <span class="hint">pressures at the points you picked</span></h3><div class="tw"><table class="t"><thead><tr><th>Node</th><th>Line</th><th>Chainage m</th><th>Elev m</th><th>Steady HGL m</th><th>Steady P kPa</th>${r.tr ? '<th>Max surge P kPa</th><th>Min P kPa</th>' : ''}<th>Rating kPa</th></tr></thead><tbody>${nds.map(n => `<tr class="${r.tr && (n.pmax > n.rating * 1.0 || n.pmin <= -95) ? 'rowbad' : ''}" data-hsel="${esc(n.line)}"><td>${esc(n.id)}</td><td>${esc(n.line)}</td><td class="n">${hydFmt(n.at, 1)}</td><td class="n">${hydFmt(n.z, 1)}</td><td class="n">${hydFmt(n.H, 1)}</td><td class="n">${hydFmt(n.pS)}</td>${r.tr ? `<td class="n">${hydFmt(n.pmax)}</td><td class="n">${hydFmt(n.pmin)}</td>` : ''}<td class="n">${hydFmt(n.rating)}</td></tr>`).join('')}</tbody></table></div></div>`;
    h += hydNodeForm(r);
    // per-line table
    const tp = r.tr ? Object.fromEntries(r.tr.pipes.map(x => [x.id, x])) : {};
    h += hydResHTML(r, inSec) + hydCVHTML(r);
    h += `<details class="sec"><summary><strong>Table of the same results</strong> (for copying)</summary><div class="tw"><table class="t"><thead><tr><th>Line</th><th>DN / material</th><th>ID mm</th><th>Length m</th><th>Q ${fL()}</th><th>V m/s</th><th>hf m/km</th><th>f</th><th>P start kPa</th><th>P end kPa</th><th>Rating kPa</th>${r.tr ? '<th>P max kPa</th><th>P min kPa</th><th>Wave a m/s</th>' : ''}</tr></thead><tbody>`;
    st.pipes.filter(x => inSec(x.id)).forEach(x => { const q = tp[x.id], bad = (q && (q.pmax > q.rating * q.surge || q.pmin <= -95)) || x.pS > x.p.ratingKPa;
      h += `<tr class="${bad ? 'rowbad' : ''}" data-hsel="${esc(x.id)}"><td>${esc(x.id)}</td><td>DN${x.p.dn} ${esc(x.p.mat)} PN${x.p.pn}</td><td class="n">${(x.p.D * 1000).toFixed(0)}</td><td class="n">${x.p.L}</td><td class="n">${fr(x.Q, 1)}</td><td class="n">${Math.abs(x.V).toFixed(2)}</td><td class="n">${x.hfkm.toFixed(2)}</td><td class="n">${x.f.toFixed(4)}</td><td class="n">${hydFmt(x.pS)}</td><td class="n">${hydFmt(x.pT)}</td><td class="n">${hydFmt(x.p.ratingKPa)}</td>${q ? `<td class="n">${hydFmt(q.pmax)}</td><td class="n">${hydFmt(q.pmin)}</td><td class="n">${hydFmt(q.a)}</td>` : ''}</tr>`; });
    h += `</tbody></table></div></details>`;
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
    if (mitClick(ev)) return;
    const b = ev.target.closest('[data-hact]'), row = ev.target.closest('[data-hsel]');
    if (b) {
      const a = b.dataset.hact;
      if (a === 'scen') { HYD.p.scenario = b.dataset.k; HYD.last = null; }
      else if (a === 'bal') { const t = +(document.getElementById('hbalT') || {}).value; if (!(t > 0)) return toast('Enter the target flow per pump.'); HYD.balT = t; busyRun('Balancing the pumps...', () => { HYD.bal = hydBalCalc(t); }).then(() => hydRender()); return; }
      else if (a === 'balApply') { const B = HYD.bal; if (!B) return; B.rows.forEach(r => { const e = E(r.id); if (e) e.speed_pct = Math.round(r.sp * 10) / 10; }); touch(); toast('Speeds applied to the P&ID pumps (Item tab, speed %). Re-run the simulation.'); HYD.last = null; hydRender(); return; }
      else if (a === 'run') { busyRun('Solving the hydraulic model...', () => hydDo(HYD.p.scenario)).then(() => hydRender()); return; }
      else if (a === 'grpOn' || a === 'grpOff') { const g = b.dataset.g; S.elements.filter(e => e.type === 'pump' && (g === 'bores' ? lgIsBore(e) : e.id === g)).forEach(e => { HYD.p.off[e.id] = a === 'grpOff'; }); }
      else if (a === 'all') { busyRun('Running all five cases...', () => { Object.keys(SCEN).forEach(k => hydDo(k)); HYD.p.scenario = 'steady'; hydDo('steady'); }, 1400).then(() => { hydRender(); toast('All five cases run.'); }); return; }
      else if (a === 'all0') { toast('All five cases run. Results shown for the last (steady) case; switch case to view each. Summary in the Excel export.'); }
      else if (a === 'gopid') { const t = $$('.dtab').find(x => x.dataset.d === 'pid'); if (t) t.click(); return; }
      else if (a === 'resz') { hydResZoom(b.dataset.k); return; }
      else if (a === 'chart') HYD.p.chart = b.dataset.k;
      else if (a === 'xs') HYD.p.xs = b.dataset.k;
      else if (a === 'xlsx') { hydExport(); return; }
      else if (a === 'nodeAdd') { const lid = ($('#hnLine') || {}).value, l = S.lines.find(x => x.id === lid); if (l) { const at = num($('#hnAt').value); if (at === null) addNode(lid); else { const used = new Set(S.lines.flatMap(x => lineNodes(x).map(n => n.id))); let k = 1; while (used.has('N-' + String(k).padStart(2, '0'))) k++; (l.nodes = l.nodes || []).push({ id: 'N-' + String(k).padStart(2, '0'), at_m: at }); } touch(); hydDo(); hydRender(); } return; }
      else if (a === 'nodeMid') { const net0 = HYD.last && HYD.last.net; (net0 ? hydMainPath(net0) : []).forEach(id => { const l = S.lines.find(x => x.id === id); if (l && !lineNodes(l).length) addNode(id); }); touch(); hydDo(); hydRender(); return; }
      else if (a === 'nodeClr') { S.lines.forEach(l => { delete l.nodes; }); touch(); hydDo(); hydRender(); return; }
      else if (a === 'secAll') { delete S.hydSec; touch(); renderDrawing(); }
      else if (a === 'secPick') { const t = $$('.dtab').find(x => x.dataset.d === 'pid'); if (t) t.click(); view.secMode = false; if (!view.hydMode) { const sb = $('#btnHyd'); if (sb) sb.click(); } return; }
      hydRender(); return;
    }
    if (row && ev.target.tagName !== 'INPUT') { select(row.dataset.hsel); }
  };
  el.onchange = ev => {
    if (mitChange(ev)) return;
    const k = ev.target.dataset.hk, pm = ev.target.dataset.hpump;
    if (k) HYD.p[k] = ev.target.type === 'number' ? +ev.target.value : ev.target.value;
    if (pm) { HYD.p.off[pm] = !ev.target.checked; if (ev.target.checked && !HYD.p.allowMix) { try { const pe = E(pm), dp = pmDown(pe), sk = dp && dp.sink.id, fam = lgIsBore(pe); const gone = S.elements.filter(q => q.type === 'pump' && q.id !== pm && lgIsBore(q) !== fam && !HYD.p.off[q.id] && (pmDown(q) || {}).sink && pmDown(q).sink.id === sk); gone.forEach(q => { HYD.p.off[q.id] = true; }); if (gone.length) toast(`${gone.map(q => q.id).join(', ')} switched off: ${pm} and ${gone.map(q => q.id).join(', ')} deliver to the same tank and only run together in a changeover (tick "Allow a changeover" to test that).`); } catch (e) { console.error(e); } } hydRender(); }
    if (ev.target.dataset.hmix !== undefined) { HYD.p.allowMix = ev.target.checked; }
    const tk = ev.target.dataset.htk; if (tk) { const [tid, key] = tk.split('.'), te = E(tid); if (te) { const v = ev.target.value; if (key === 'hyd_lvl') te.hyd_lvl = v; else if (v === '') delete te[key]; else te[key] = +v; touch(); hydRender(); } }
    if (ev.target.dataset.hav) { HYD.p[ev.target.dataset.hav] = ev.target.checked; }
  };
  try { hydResInit(); } catch (e) { console.error(e); }
  if (!HYD.p.valve) { const v = S.elements.find(e => e.type === 'isolation_valve'); if (v) HYD.p.valve = v.id; }
  if (HYD.anim && HYD.anim.raf) cancelAnimationFrame(HYD.anim.raf);
  if (HYD.last && HYD.last.tr) try { hydAnimBind(HYD.last); } catch (e) { console.error(e); }
  if (HYD.last && HYD.last.tr) try { avAnimBind(HYD.last); } catch (e) { console.error(e); }
  try { mitHoverBind(); } catch (e) { console.error(e); }
}
function hydExport() {
  const r = HYD.last; if (!r || r.error) return;
  const wb = XLSX.utils.book_new(), add = (n, rows) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(48, Math.max(10, ...rows.map(x => String(x[i] ?? '').length + 2))) })); XLSX.utils.book_append_sheet(wb, ws, n); };
  add('Summary', [['Hydraulic study (DRAFT, not for design)', ''], ['Case', r.label], ['Project', S.project.name], ['Run', r.when], ['', ''], ...(r.tr ? [['Max pressure (kPa)', r.gmax.v.toFixed(0), r.gmax.id, `${r.gmax.x.toFixed(0)} m`], ['Min pressure (kPa)', r.gmin.v.toFixed(0), r.gmin.id, `${r.gmin.x.toFixed(0)} m`]] : []), ['', ''], ['Findings', ''], ...r.findings.map(f => [f.sev, f.code, f.msg]), ['', ''], ['Assumptions', ''], ...[...r.warn, ...r.assume].map(a => ['', a])]);
  const tp = r.tr ? Object.fromEntries(r.tr.pipes.map(x => [x.id, x])) : {};
  add('Lines', [['Line', 'DN', 'Material', 'PN', 'ID (mm)', 'Length (m)', 'Q (' + fL() + ')', 'V (m/s)', 'Head loss (m/km)', 'Friction f', 'P start (kPa)', 'P end (kPa)', 'Rating (kPa)', 'Pmax surge (kPa)', 'Pmin (kPa)', 'Wave speed (m/s)'],
    ...r.steady.pipes.map(x => { const q = tp[x.id] || {}; return [x.id, x.p.dn, x.p.mat, x.p.pn, +(x.p.D * 1000).toFixed(1), x.p.L, +fr(x.Q, 2), +Math.abs(x.V).toFixed(3), +x.hfkm.toFixed(3), +x.f.toFixed(4), +x.pS.toFixed(0), +x.pT.toFixed(0), +x.p.ratingKPa.toFixed(0), q.pmax !== undefined ? +q.pmax.toFixed(0) : '', q.pmin !== undefined ? +q.pmin.toFixed(0) : '', q.a !== undefined ? +q.a.toFixed(0) : '']; })]);
  { const nd = hydNodes(r); if (nd.length) add('Nodes', [['Node', 'Line', 'Chainage (m)', 'Elevation (m)', 'Steady HGL (m)', 'Steady P (kPa)', 'Max surge P (kPa)', 'Min P (kPa)', 'Rating (kPa)'], ...nd.map(n => [n.id, n.line, +n.at.toFixed(1), +n.z.toFixed(2), +n.H.toFixed(2), +n.pS.toFixed(0), n.pmax === undefined ? '' : +n.pmax.toFixed(0), n.pmin === undefined ? '' : +n.pmin.toFixed(0), +n.rating.toFixed(0)])]); }
  add('Pumps', [['Pump', 'Q (' + fL() + ')', 'Head (m)', 'Shaft power (kW)', 'Duty Q (' + fL() + ')', 'Duty head (m)'], ...r.steady.elems.map(x => [x.id, +fr(x.Q, 2), +x.H.toFixed(2), +x.P.toFixed(2), +fr(x.el.Qd * 1000, 2), x.el.Hd])]);
  if (r.tr) { const keys = Object.keys(r.tr.rec.series); add('Time history', [['t (s)', ...keys.map(k => /\(L\/s\)/.test(k) ? k.replace('(L/s)', '(' + fL() + ')') : k)], ...r.tr.rec.t.map((t, i) => [t, ...keys.map(k => /\(L\/s\)/.test(k) ? +fr(r.tr.rec.series[k].v[i], 3) : r.tr.rec.series[k].v[i])])]); }
  if (HYD.all) add('All cases', [['Case', 'Max pressure (kPa)', 'Min pressure (kPa)', 'Errors', 'Warnings'], ...Object.entries(HYD.all).map(([k, v]) => [v.label, v.gmax ? +v.gmax.v.toFixed(0) : '', v.gmin ? +v.gmin.v.toFixed(0) : '', v.err, v.warn])]);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveFile(`${S.project.drawing_no}_hydraulics_${r.kind}_rev${S.project.revision}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}


/* ================= Results diagram: flow, velocity and pressure on the P&ID, colour coded against the acceptable ranges ================= */
const HRES = { vLo: 0.3, vAmb: 0.9, pAmb: 0.8, qAmb: 0.10, qRed: 0.25, pLo: 0 };
const HRC = { ok: '#16a34a', amb: '#d97706', bad: '#dc2626', none: '#6b7280' };
function hydResStat(x, q, l, vmax, noDesign) {
  const out = {}, V = Math.abs(x.V), Q = x.Q, rat = x.p.ratingKPa, why = [];
  // velocity
  out.v = V > vmax ? 'bad' : V > vmax * HRES.vAmb || (Math.abs(Q) > 1e-6 && V < HRES.vLo) ? 'amb' : Math.abs(Q) < 1e-6 ? 'none' : 'ok';
  if (V > vmax) why.push([3, `V ${V.toFixed(2)} > ${vmax} m/s limit`]); else if (V > vmax * HRES.vAmb) why.push([2, `V ${V.toFixed(2)} near ${vmax} m/s limit`]); else if (Math.abs(Q) > 1e-6 && V < HRES.vLo) why.push([2, `V ${V.toFixed(2)} < ${HRES.vLo} m/s (low)`]);
  // pressure: steady (and the transient envelope when it has been run)
  const pHi = Math.max(x.pS, x.pT), pLo = Math.min(x.pS, x.pT); let st = 'ok';
  if (has(rat) && pHi > rat) { st = 'bad'; why.push([3, `P ${Math.round(pHi)} > rating ${Math.round(rat)} kPa`]); } else if (pLo < HRES.pLo) { st = 'bad'; why.push([3, `P ${Math.round(pLo)} kPa: negative`]); } else if (has(rat) && pHi > rat * HRES.pAmb) { st = 'amb'; why.push([2, `P ${Math.round(pHi)} > ${HRES.pAmb * 100}% of rating`]); }
  if (q) { if (has(q.rating) && q.pmax > q.rating * (q.surge || 1)) { st = 'bad'; why.push([3, `surge ${Math.round(q.pmax)} kPa over allowance`]); } else if (q.pmin <= -95) { st = 'bad'; why.push([3, 'vacuum in the surge envelope']); } else if (st === 'ok' && has(q.rating) && q.pmax > q.rating * (q.surge || 1) * HRES.pAmb) st = 'amb'; }
  out.p = st;
  // flow: against the design flow on the line, only in the design-case results (scenario views show part-load on purpose)
  const dq = l && !noDesign ? num(lget(l, 'flow_ls')) : null; let fs = Math.abs(Q) < 1e-6 ? 'none' : Q < 0 ? 'amb' : 'ok';
  if (Q < 0 && Math.abs(Q) > 1e-6) why.push([2, 'reverse flow']);
  if (has(dq) && dq > 0 && Math.abs(Q) >= 1e-6) { const dev = Math.abs(Math.abs(Q) - dq) / dq; fs = dev > HRES.qRed ? 'bad' : dev > HRES.qAmb ? 'amb' : 'ok'; if (fs !== 'ok') why.push([fs === 'bad' ? 3 : 2, `Q ${Math.round(dev * 100)}% off design ${dq} L/s`]); }
  out.q = fs; out.dq = dq; out.why = why.sort((a, b) => b[0] - a[0]).map(w => w[1]);
  const rank = { none: 0, ok: 1, amb: 2, bad: 3 }; out.w = [out.q, out.v, out.p].reduce((a, b) => rank[b] > rank[a] ? b : a, 'none');
  return out;
}
function hydResHTML(r, inSec) {
  const vmax = REF.criteria.vMax;
  return `<div class="sec" id="hydResSec"><h3>Results on the P&amp;ID <span class="hint">flow, velocity and operating pressure on every line</span></h3>
  <div class="chips" style="align-items:center"><button class="chip" data-hact="resz" data-k="in">Zoom +</button><button class="chip" data-hact="resz" data-k="out">Zoom −</button><button class="chip" data-hact="resz" data-k="fit">Fit</button><span class="muted small">Wheel zooms, drag pans. Click a line for its detail.</span></div>
  <div class="chips" style="gap:12px;font-size:12px"><span><b style="color:${HRC.ok}">■</b> in range</span><span><b style="color:${HRC.amb}">■</b> near the limit</span><span><b style="color:${HRC.bad}">■</b> OUT OF RANGE</span><span><b style="color:${HRC.none}">■</b> no flow</span></div>
  <div class="muted small">Ranges: velocity ${HRES.vLo}–${vmax} m/s (amber above ${(vmax * HRES.vAmb).toFixed(2)} or below ${HRES.vLo}); pressure from 0 kPa up to the pipe rating (amber above ${HRES.pAmb * 100}% of rating; with a transient run also the surge envelope against rating × surge allowance, and vacuum); flow within ±${HRES.qAmb * 100}% of the line's design flow (amber), ±${HRES.qRed * 100}% (red), when a design flow is set on the line. Red on the line = any of the three is out of range.</div>
  <div class="lgpid" id="hydRes" style="min-height:360px;cursor:grab"></div></div>`;
}
const HZ = { z: 0 };
function hydResZoom(k) {
  const host = $('#hydRes'), sv = host && host.querySelector('svg'); if (!sv) return;
  if (k === 'fit') { HZ.z = 0; hydResInit(); return; }
  const f = k === 'in' ? 1.3 : 1 / 1.3; HZ.apply && HZ.apply(HZ.z * f, host.clientWidth / 2, host.clientHeight / 2);
}
function hydResInit() {
  const host = $('#hydRes'); if (!host) return; const r = HYD.last; if (!r || !r.steady || !r.net) { host.innerHTML = '<div class="hint">Run the simulation to see the results here.</div>'; return; }
  const vmax = REF.criteria.vMax, tp = r.tr ? Object.fromEntries(r.tr.pipes.map(x => [x.id, x])) : {}, sec = Array.isArray(S.hydSec) && S.hydSec.length ? new Set(S.hydSec) : null;
  const paint = { lines: {}, els: {}, badge: {} }, stat = {};
  r.steady.pipes.forEach(x => { const l = S.lines.find(y => y.id === x.id); if (!l) return; const st = hydResStat(x, tp[x.id], l, vmax); stat[x.id] = { st, x }; paint.lines[x.id] = HRC[st.w]; });
  let rw = 1000, rh = 600, svg = '';
  try { const o = renderPID({ mode: view.layoutMode, findings: [], selected: null, dots: false, paint, hideLineLabels: true }); svg = o.svg; rw = o.w; rh = o.h; } catch (e) { console.error(e); host.innerHTML = '<div class="hint">Could not draw the P&amp;ID.</div>'; return; }
  const lay = computeLayout(view.layoutMode), lab = [], placed = [];
  Object.keys(stat).forEach(id => {
    const rt = lay.routes[id]; if (!rt || rt.length < 2) return; const { st, x } = stat[id], q = tp[id], faded = sec && !sec.has(id);
    let bi = 0, bl = -1; for (let i = 0; i < rt.length - 1; i++) { const d = Math.hypot(rt[i + 1][0] - rt[i][0], rt[i + 1][1] - rt[i][1]); if (d > bl) { bl = d; bi = i; } }
    const a = rt[bi], b = rt[bi + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1; let nx = -dy / len, ny = dx / len; if (ny > 0 || (Math.abs(ny) < .01 && nx < 0)) { nx = -nx; ny = -ny; }
    const r1 = `${id}  ${fr(Math.abs(x.Q), 1)} ${fL()}`, r2 = `${Math.abs(x.V).toFixed(2)} m/s`, r3 = `${hydFmt(x.pS)} → ${hydFmt(x.pT)} kPa`, r4 = q ? `surge ${hydFmt(q.pmin)} … ${hydFmt(q.pmax)} kPa` : '';
    const rows = [[r1, st.q, true], [r2, st.v, false], [r3, st.p, false]]; if (r4) rows.push([r4, st.p, false]);
    const w = Math.max(...rows.map(t => t[0].length)) * 5 + 8, h = rows.length * 11 + 6, base = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + 7;
    let cx = 0, cy = 0, tries = 0; const hit = (x, y) => placed.some(q => Math.abs(q[0] - x) < (q[2] + w) / 2 + 3 && Math.abs(q[1] - y) < (q[3] + h) / 2 + 3);
    for (; tries < 14; tries++) { const side = tries % 2 ? -1 : 1, k = 1 + Math.floor(tries / 2) * 0.9, along = Math.floor(tries / 4) * (w * .55) * (tries % 4 < 2 ? 1 : -1); cx = mx + side * nx * base * k + (dx / len) * along; cy = my + side * ny * base * k + (dy / len) * along; if (!hit(cx, cy)) break; }
    placed.push([cx, cy, w, h]);
    lab.push(`<g data-id="${esc(id)}" class="hit" opacity="${faded ? .35 : 1}"><rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="3" fill="#fff" fill-opacity=".94" stroke="${HRC[st.w]}" stroke-width="${st.w === 'bad' ? 2.4 : 1.2}"/>${rows.map((t, i) => `<text x="${cx.toFixed(1)}" y="${(cy - h / 2 + 10 + i * 11).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${t[2] || t[1] === 'bad' ? 700 : 500}" fill="${HRC[t[1]]}">${esc(t[0])}</text>`).join('')}</g>`);
  });
  try { const lineData = {}; r.steady.pipes.forEach(x => { lineData[x.id] = { Q: x.Q, V: x.V, pS: x.pS, pT: x.pT, rating: x.p.ratingKPa }; });
    const nl = lgNodeLabels(id => lineData[id]);
    Object.keys(nl).forEach(id => { const p = lay.pos[id], rows = nl[id]; if (!p) return; const w = Math.max(...rows.map(t => t[0].length)) * 5 + 8, hh = rows.length * 11 + 6; let cx = p[0], cy = p[1] + 24 + hh / 2, tries = 0;
      const hit = (x, y) => placed.some(q => Math.abs(q[0] - x) < (q[2] + w) / 2 + 3 && Math.abs(q[1] - y) < (q[3] + hh) / 2 + 3);
      const cand = [[0, 24 + hh / 2], [0, -24 - hh / 2], [w / 2 + 20, 0], [-w / 2 - 20, 0], [0, 30 + hh * 1.5], [0, -30 - hh * 1.5]]; for (const k of cand) { cx = p[0] + k[0]; cy = p[1] + k[1]; if (!hit(cx, cy)) break; }
      placed.push([cx, cy, w, hh]);
      lab.push(`<g data-id="${esc(id)}" class="hit"><line x1="${p[0]}" y1="${p[1]}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${rows.worst}" stroke-width=".8" stroke-dasharray="2 2"/><rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - hh / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${hh}" rx="3" fill="#f8fafc" fill-opacity=".96" stroke="${rows.worst}" stroke-width="1.2" stroke-dasharray="4 2"/>${rows.map((t, i) => `<text x="${cx.toFixed(1)}" y="${(cy - hh / 2 + 10 + i * 11).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${i === 0 ? 700 : 500}" fill="${t[1]}">${esc(t[0])}</text>`).join('')}</g>`); }); } catch (e) { console.error(e); }
  host.innerHTML = svg.replace(/<\/svg>\s*$/, lab.join('') + '</svg>');
  host.classList.add('zm'); const sv = host.querySelector('svg'); if (!sv) return;
  const fit = () => Math.min(host.clientWidth / rw, host.clientHeight / rh) || 1;
  sv.removeAttribute('style'); sv.style.maxWidth = 'none'; sv.style.minWidth = '0';
  const apply = (z, cx, cy) => { const old = HZ.z || 1, ax = (host.scrollLeft + cx) / old, ay = (host.scrollTop + cy) / old; HZ.z = Math.max(.05, Math.min(6, z)); sv.setAttribute('width', rw * HZ.z); sv.setAttribute('height', rh * HZ.z); host.scrollLeft = ax * HZ.z - cx; host.scrollTop = ay * HZ.z - cy; };
  HZ.apply = apply; if (!HZ.z) HZ.z = Math.max(.3, Math.min(1.2, host.clientWidth / rw));
  sv.setAttribute('width', rw * HZ.z); sv.setAttribute('height', rh * HZ.z);
  host.style.height = Math.min(720, Math.max(380, rh * HZ.z + 14)) + 'px';
  host.onwheel = ev => { ev.preventDefault(); const b = host.getBoundingClientRect(); apply(HZ.z * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), ev.clientX - b.left, ev.clientY - b.top); };
  let dr = null; host.onpointerdown = ev => { dr = { x: ev.clientX, y: ev.clientY, sl: host.scrollLeft, st: host.scrollTop, m: false }; };
  host.onpointermove = ev => { if (!dr) return; const dx = ev.clientX - dr.x, dy = ev.clientY - dr.y; if (!dr.m && Math.hypot(dx, dy) < 4) return; if (!dr.m) { dr.m = true; try { host.setPointerCapture(ev.pointerId); } catch {} host.style.cursor = 'grabbing'; } host.scrollLeft = dr.sl - dx; host.scrollTop = dr.st - dy; };
  host.onpointerup = host.onpointercancel = () => { if (dr && dr.m) HZ.noClick = true; dr = null; host.style.cursor = 'grab'; };
  host.onclick = ev => { if (HZ.noClick) { HZ.noClick = false; return; } const g = ev.target.closest('[data-id]'); if (g) select(g.dataset.id); };
}

/* ---- shared helpers for the 2D isometric views: zoom + pan host, rotate slider and Spin 360 ---- */
function zoomHost(host, Z, rw, rh, onClick) {
  host.classList.add('zm'); const sv = host.querySelector('svg'); if (!sv) return null;
  sv.removeAttribute('style'); sv.style.maxWidth = 'none';
  const apply = (z, cx, cy) => { const old = Z.z || 1, ax = (host.scrollLeft + cx) / old, ay = (host.scrollTop + cy) / old; Z.z = Math.max(.05, Math.min(6, z)); sv.setAttribute('width', rw * Z.z); sv.setAttribute('height', rh * Z.z); host.scrollLeft = ax * Z.z - cx; host.scrollTop = ay * Z.z - cy; };
  if (!Z.z) Z.z = Math.max(.15, Math.min(1.2, Math.min(host.clientWidth / rw, host.clientHeight / rh) || .5));
  sv.setAttribute('width', rw * Z.z); sv.setAttribute('height', rh * Z.z); Z.apply = apply;
  host.onwheel = ev => { ev.preventDefault(); const b = host.getBoundingClientRect(); apply(Z.z * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), ev.clientX - b.left, ev.clientY - b.top); };
  host.onpointerdown = ev => { if (ev.button > 1) return; Z.dr = { x: ev.clientX, y: ev.clientY, sl: host.scrollLeft, st: host.scrollTop, m: false, pan: !!(ISOSPIN.pan || ev.shiftKey || ev.button === 1), yaw: ISO.yaw, pitch: ISO.pitch }; };
  host.onpointermove = ev => { const dr = Z.dr; if (!dr) return; const dx = ev.clientX - dr.x, dy = ev.clientY - dr.y; if (!dr.m && Math.hypot(dx, dy) < 4) return; if (!dr.m) { dr.m = true; try { host.setPointerCapture(ev.pointerId); } catch {} host.style.cursor = 'grabbing'; if (ISOSPIN.t) { clearInterval(ISOSPIN.t); ISOSPIN.t = 0; } }
    if (dr.pan || !ISOSPIN.redraw) { host.scrollLeft = dr.sl - dx; host.scrollTop = dr.st - dy; return; }
    ISO.yaw = (((dr.yaw + dx * 0.5) % 360) + 360) % 360; ISO.pitch = Math.max(-90, Math.min(90, dr.pitch + dy * 0.3));   // drag to turn the model, as in the 3D view
    if (!Z.raf) Z.raf = requestAnimationFrame(() => { Z.raf = 0; try { ISOSPIN.redraw(); } catch (x) { console.error(x); } }); };
  host.onpointerup = host.onpointercancel = () => { if (Z.dr && Z.dr.m) Z.noClick = true; Z.dr = null; host.style.cursor = 'grab'; };
  host.onclick = ev => { if (Z.noClick) { Z.noClick = false; return; } if (onClick) onClick(ev); };
  return apply;
}
function isoRotHTML() { return `<span class="row" style="gap:6px;align-items:center;display:inline-flex"><span class="hint"><b>Drag</b> to turn 360&deg; (like the 3D view), <b>wheel</b> to zoom</span><button class="btn sm${ISOSPIN.pan ? ' pri' : ''}" data-isopan title="When on, dragging slides the view instead of turning it (Shift+drag does the same)">Move view</button><button class="btn sm" data-isospin>Spin 360</button><button class="btn sm" data-isoyawreset>Reset view</button></span>`; }
const ISOSPIN = { t: 0, pan: false, redraw: null };
function isoRotBind(root, redraw) {
  const sp = root.querySelector('[data-isospin]'), rs = root.querySelector('[data-isoyawreset]'), pn = root.querySelector('[data-isopan]'); ISOSPIN.redraw = redraw;
  if (pn) pn.onclick = () => { ISOSPIN.pan = !ISOSPIN.pan; pn.classList.toggle('pri', ISOSPIN.pan); };
  if (rs) rs.onclick = () => { ISO.yaw = 45; ISO.pitch = 28; redraw(); };
  if (sp) sp.onclick = () => { if (ISOSPIN.t) { clearInterval(ISOSPIN.t); ISOSPIN.t = 0; sp.classList.remove('pri'); return; } sp.classList.add('pri'); let n = 0; ISOSPIN.t = setInterval(() => { if (!document.body.contains(sp) || ++n > 90) { clearInterval(ISOSPIN.t); ISOSPIN.t = 0; sp.classList.remove('pri'); return; } ISO.yaw = (ISO.yaw + 4) % 360; redraw(); }, 70); };
}


/* Control valves: upstream and downstream pressure, head and flow at every control valve (steady state) */
function hydCVHTML(r) {
  const P = {}; r.steady.pipes.forEach(x => { P[x.id] = x; }); const cvs = S.elements.filter(e => e.type === 'control_valve'); if (!cvs.length) return '';
  const rows = cvs.map(e => { const u = ins(e.id)[0], d = outs(e.id)[0], pu = u && P[u.id], pd = d && P[d.id]; if (!pu && !pd) return '';
    const pIn = pu ? pu.pT : null, pOut = pd ? pd.pS : null, q = pu ? Math.abs(pu.Q) : pd ? Math.abs(pd.Q) : 0, set = num(e.cv_set), k = v => v === null ? '–' : hydFmt(v), m = v => v === null ? '–' : (v / 9.81).toFixed(1), closed = e.state === 'closed';
    const fn = e.cv_function === 'pressure_sustaining' ? 'PSV (sustains upstream)' : e.cv_function === 'pressure_reducing' ? 'PRV (reduces downstream)' : e.cv_function || 'control valve';
    let note = closed ? 'closed' : q < .05 ? 'no flow' : set !== null && pIn !== null && e.cv_function === 'pressure_sustaining' ? (pIn / 9.81 >= set ? 'open: holding ' + set + ' m upstream' : 'upstream ' + m(pIn) + ' m is below the ' + set + ' m set point: it would throttle / close') : 'open';
    return `<tr><td><b>${esc(e.id)}</b></td><td>${esc(fn)}</td><td class="n">${fr(q, 1)}</td><td class="n">${k(pIn)}</td><td class="n">${m(pIn)}</td><td class="n">${k(pOut)}</td><td class="n">${m(pOut)}</td><td class="n">${pIn !== null && pOut !== null ? hydFmt(pIn - pOut) : '–'}</td><td class="n">${set !== null ? set : '–'}</td><td>${esc(note)}</td></tr>`; }).join('');
  return `<div class="sec"><h3>Control valves: upstream, downstream and flow</h3><div class="tw"><table class="t"><thead><tr><th>Valve</th><th>Function</th><th>Flow ${fL()}</th><th>Upstream kPa</th><th>Upstream m</th><th>Downstream kPa</th><th>Downstream m</th><th>Drop kPa</th><th>Set (m)</th><th>State</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}
