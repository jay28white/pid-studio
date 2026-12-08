/* Pump selection / performance: system curve (Darcy-Weisbach + Colebrook-White) against identical pumps in parallel, 1 to 6 pumps.
   Interactive graph (hover for values), play button that ramps the pumps up or down so the duty point can be watched moving along the system curve.
   All defaults are placeholders: replace them with the supplier's pump curve and the real pipework before relying on any result. */

const PM = { n: 1, playing: false, mode: 'up', anim: null, raf: 0, calc: null };
const PM_COL = ['#1f4fd8', '#0b8f9c', '#17794a', '#d98a00', '#c2410c', '#7b3fb8'];

function pmDefault() {
  return {
    temp: 25, sg: 1, visc_cst: '', static_lo: 28, static_hi: 34, resid: 0, rough: 1, speed: 100, nInst: 6,
    secs: [{ name: 'Pump station pipework', mat: 'carbon_steel_unlined', dn: 250, pn: 16, len: 40, k: 10 }, { name: 'Rising main', mat: 'PE100', dn: 630, pn: 16, len: 3000, k: 6 }],
    curve: [[0, 62, 0], [20, 60, 45], [40, 57, 65], [60, 52, 76], [80, 45, 80], [100, 36, 74], [120, 24, 58]],
    src: 'example', pump: { libId: 'gen-m', vendor: 'Generic', model: 'Medium, ~50 m / 80 L/s', rpm: 1480, kw: 90, dia: 0, note: '' },
  };
}
const PM_VENDORS = ['Grundfos', 'KSB', 'Xylem / Lowara', 'Sulzer', 'Weir Minerals', 'Flowserve', 'Wilo', 'ITT Goulds', 'Ebara', 'Franklin Electric'];
const PM_GENERIC = [   // indicative shapes only: NOT vendor data, replace with a supplier curve
  { id: 'gen-s', vendor: 'Generic', model: 'Small booster, ~35 m / 30 L/s', rpm: 2900, kw: 22, dia: 0, generic: 1, curve: [[0, 40, 0], [5, 39, 38], [10, 37, 56], [15, 34, 66], [20, 29, 70], [25, 22, 64], [30, 13, 50]] },
  { id: 'gen-m', vendor: 'Generic', model: 'Medium, ~50 m / 80 L/s', rpm: 1480, kw: 90, dia: 0, generic: 1, curve: [[0, 62, 0], [20, 60, 45], [40, 57, 65], [60, 52, 76], [80, 45, 80], [100, 36, 74], [120, 24, 58]] },
  { id: 'gen-l', vendor: 'Generic', model: 'Large low head, ~35 m / 250 L/s', rpm: 980, kw: 160, dia: 0, generic: 1, curve: [[0, 44, 0], [50, 43, 48], [100, 41, 70], [150, 38, 80], [200, 33, 83], [250, 27, 78], [300, 18, 65]] },
  { id: 'gen-h', vendor: 'Generic', model: 'High head, ~110 m / 50 L/s', rpm: 2950, kw: 90, dia: 0, generic: 1, curve: [[0, 135, 0], [10, 132, 40], [20, 126, 60], [30, 118, 72], [40, 105, 76], [50, 88, 70], [60, 65, 55]] },
];
const PM_FU = { 'L/s': 1, 'm3/h': 1 / 3.6, 'm3/s': 1000, 'L/min': 1 / 60, 'USgpm': 0.0630902 }, PM_HU = { 'm': 1, 'kPa': 0.101972, 'bar': 10.1972, 'ft': 0.3048, 'psi': 0.703087 };
function pmLib() {
  if (!S.pumpLib) S.pumpLib = [];
  try { const ls = JSON.parse(localStorage.getItem('pidstudio.pumpLib') || '[]'); ls.forEach(x => { if (x && x.id && !S.pumpLib.some(y => y.id === x.id)) S.pumpLib.push(x); }); } catch (e) { /* storage not available */ }
  return S.pumpLib;
}
function pmLibSave() { try { localStorage.setItem('pidstudio.pumpLib', JSON.stringify(S.pumpLib || [])); } catch (e) { /* ignore */ } }
function pmParseCurve(text, fu, hu) {
  const rows = []; String(text || '').split(/\r?\n/).forEach(l => { const v = l.trim().split(/[\t,;]+|\s+/).map(x => parseFloat(x)); if (v.length >= 2 && isFinite(v[0]) && isFinite(v[1])) rows.push([+(v[0] * (PM_FU[fu] || 1)).toFixed(3), +(v[1] * (PM_HU[hu] || 1)).toFixed(3), isFinite(v[2]) ? v[2] : 0]); });
  return rows.sort((a, b) => a[0] - b[0]);
}
function pmData() { if (!S.pumpSel) S.pumpSel = pmDefault(); return S.pumpSel; }

/* ---------------- calculation ---------------- */
function pmFluid(d) {
  const T = num(d.temp) ?? 25, sg = num(d.sg) ?? 1, rw = 999.97 * (1 - ((T - 3.98) ** 2 * (T + 288.9414)) / (508929.2 * (T + 68.12963))), rho = rw * sg;
  const mu = 2.414e-5 * Math.pow(10, 247.8 / (T + 273.15 - 140)) * (1 + 3 * Math.max(0, sg - 1));
  let nu = mu / rho; const ov = num(d.visc_cst); if (ov > 0) nu = ov * 1e-6;
  return { T, sg, rho, nu, mu: nu * rho };
}
function pmSecs(d) {
  return (d.secs || []).filter(s => num(s.dn) > 0 && num(s.len) >= 0).map(s => {
    const g = pipeGeom({ dn: num(s.dn), material: s.mat, pressure_class: num(s.pn) || 16, id_mm: num(s.id_mm) || 0 });
    return { name: s.name || s.mat, mat: s.mat, dn: num(s.dn), D: g.D, A: g.A, eps: g.eps * (num(d.rough) || 1), L: num(s.len) || 0, K: num(s.k) || 0 };
  });
}
function polyfit2(pts) {            // least squares y = a + b x + c x^2
  const n = pts.length; if (n < 3) return pts.length ? [pts[0][1], 0, 0] : [0, 0, 0];
  let s = [0, 0, 0, 0, 0], t = [0, 0, 0]; pts.forEach(([x, y]) => { let p = 1; for (let i = 0; i < 5; i++) { s[i] += p; if (i < 3) t[i] += p * y; p *= x; } });
  const M = [[s[0], s[1], s[2], t[0]], [s[1], s[2], s[3], t[1]], [s[2], s[3], s[4], t[2]]];
  for (let i = 0; i < 3; i++) { let m = i; for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[m][i])) m = r;[M[i], M[m]] = [M[m], M[i]]; if (Math.abs(M[i][i]) < 1e-12) return [pts[0][1], 0, 0]; for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c < 4; c++) M[r][c] -= f * M[i][c]; } }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]];
}
function pmFit(d) {
  const rows = (d.curve || []).map(r => [num(r[0]), num(r[1]), num(r[2])]).filter(r => r[0] !== null && r[1] !== null && r[0] >= 0).sort((a, b) => a[0] - b[0]);
  const H = polyfit2(rows.map(r => [r[0], r[1]])), er = rows.filter(r => r[2] > 0), E = polyfit2(er.map(r => [r[0], r[2]]));
  const Qmax = rows.length ? rows[rows.length - 1][0] : 100, mean = rows.length ? rows.reduce((a, r) => a + r[1], 0) / rows.length : 0;
  let ss = 0, st = 0; rows.forEach(r => { const y = H[0] + H[1] * r[0] + H[2] * r[0] * r[0]; ss += (r[1] - y) ** 2; st += (r[1] - mean) ** 2; });
  const hp = q => Math.max(0, H[0] + H[1] * q + H[2] * q * q), ef = q => Math.max(1, Math.min(95, E[0] + E[1] * q + E[2] * q * q));
  let bq = 0, be = -1; for (let i = 0; i <= 400; i++) { const q = Qmax * 1.1 * i / 400, e = ef(q); if (e > be && (!er.length ? false : true)) { be = e; bq = q; } }
  if (!er.length) { bq = Qmax * .75; be = 0; }
  return { rows, H, E, hp, ef, Qmax, r2: st > 0 ? 1 - ss / st : 1, bep: { q: bq, h: hp(bq), e: be }, hasEff: er.length > 0 };
}
function pmCalc(d) {
  const fl = pmFluid(d), secs = pmSecs(d), fit = pmFit(d), r = (num(d.speed) || 100) / 100, N = Math.max(1, Math.min(6, +d.nInst || 6));
  const hsys = (Q, Hs) => { const q = Q / 1000; let f1 = 0, f2 = 0; secs.forEach(s => { const V = q / s.A, Re = V * s.D / fl.nu, f = q > 0 ? colebrook(Re, s.eps / s.D) : 0; f1 += f * s.L / s.D * V * V / (2 * G); f2 += s.K * V * V / (2 * G); }); return { h: Hs + (num(d.resid) || 0) + f1 + f2, fr: f1, mi: f2 }; };
  const pump = q => r * r * fit.hp(q / r), eta = q => fit.ef(q / r), curveN = (n, Q) => pump(Q / n);
  const lastV = secs.length ? secs[secs.length - 1] : null;
  const solve = (n, Hs) => {
    const f = Q => curveN(n, Q) - hsys(Q, Hs).h; if (f(0) <= 0) return { n, Q: 0, H: Hs, none: true, qp: 0, eta: 0, P: 0, Ptot: 0, kwh: 0, V: 0, pct: 0, status: 'No flow: pump shut-off head is below the system static head' };
    let lo = 0, hi = n * r * fit.Qmax * 1.2; if (f(hi) > 0) { lo = hi; hi *= 3; } for (let i = 0; i < 70; i++) { const m = .5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; }
    const Q = .5 * (lo + hi), H = hsys(Q, Hs).h, qp = Q / n, e = eta(qp) / 100, Ph = rho => rho * G * (Q / 1000) * H / 1000, hyd = Ph(fl.rho), P = hyd / e / n, Ptot = hyd / e, pct = fit.bep.q > 0 ? qp / (fit.bep.q * r) * 100 : 0;
    let status = 'OK'; if (qp > fit.Qmax * r * 1.001) status = 'Beyond the curve data (run-out): check NPSHr and motor'; else if (fit.hasEff && pct > 120) status = 'Above 120% of BEP flow'; else if (fit.hasEff && pct < 70) status = 'Below 70% of BEP flow: recirculation / vibration risk';
    return { n, Q, H, qp, eta: e * 100, P, Ptot, kwh: Q > 0 ? Ptot / (Q * 3.6) : 0, V: lastV ? (Q / 1000) / lastV.A : 0, pct, status };
  };
  const ops = { lo: [], hi: [] }, Hlo = Math.min(num(d.static_lo) ?? 0, num(d.static_hi) ?? 0), Hhi = Math.max(num(d.static_lo) ?? 0, num(d.static_hi) ?? 0);
  for (let n = 1; n <= N; n++) { ops.lo.push(solve(n, Hlo)); ops.hi.push(solve(n, Hhi)); }
  const band = Hhi - Hlo > 1e-6;
  const all = [...ops.lo, ...ops.hi].filter(o => !o.none); const xmax0 = Math.max(fit.Qmax * r * 1.12, ...all.map(o => o.Q * 1.3), 10), xmax = niceMax(xmax0);
  const ymax = niceMax(Math.max(r * r * fit.hp(0) * 1.12, hsys(xmax, Hhi).h * 1.0, 10));
  return { fl, secs, fit, r, N, hsys, pump, eta, curveN, ops, Hlo, Hhi, band, xmax, ymax };
}
function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p, s = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10; return s * p; }
const pmEase = u => u * u * (3 - 2 * u);

/* ---------------- charts ---------------- */
const PMG = { W: 980, H: 470, m: { l: 62, r: 20, t: 46, b: 46 } };
function pmX(c, Q) { return PMG.m.l + Q / c.xmax * (PMG.W - PMG.m.l - PMG.m.r); }
function pmY(c, H) { return PMG.m.t + (1 - H / c.ymax) * (PMG.H - PMG.m.t - PMG.m.b); }
function pmLevels() {   // how strongly each pump curve is "running" (0..1) in the current state
  const an = PM.anim, N = pmData().nInst, lv = [], e = an ? pmEase(an.u) : 0;
  for (let n = 1; n <= N; n++) {
    let v = n <= PM.n ? 1 : 0;
    if (an) v = an.b > an.a ? (n <= an.a ? 1 : n < an.b ? 1 : n === an.b ? e : 0) : (n <= an.b ? 1 : n === an.a ? 1 - e : n < an.a ? 1 : 0);
    lv.push(v);
  }
  return lv;
}
function pmMain(c, d) {
  const { W, H, m } = PMG, pw = W - m.l - m.r, ph = H - m.t - m.b, X = q => pmX(c, q), Y = h => pmY(c, h), lv = pmLevels(), o = [];
  o.push(`<rect width="${W}" height="${H}" fill="#fff"/>`);
  niceTicks(0, c.ymax, 8).forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}" font-size="11">${+v.toPrecision(5)}</text>`));
  niceTicks(0, c.xmax, 10).forEach(v => o.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="${HC.grid}"/><text x="${X(v)}" y="${m.t + ph + 16}" text-anchor="middle" fill="${HC.axis}" font-size="11">${+v.toPrecision(5)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/>`);
  o.push(`<text transform="translate(14,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}" font-size="12">Head (m)</text><text x="${m.l + pw / 2}" y="${H - 8}" text-anchor="middle" fill="${HC.axis}" font-size="12">Flow (L/s)</text>`);
  const pts = (fn, q1) => { const a = []; for (let i = 0; i <= 90; i++) { const q = q1 * i / 90; a.push(`${X(q).toFixed(1)},${Y(fn(q)).toFixed(1)}`); } return a; };
  // system curve(s)
  if (c.band) o.push(`<polygon points="${[...pts(q => c.hsys(q, c.Hhi).h, c.xmax), ...pts(q => c.hsys(q, c.Hlo).h, c.xmax).reverse()].join(' ')}" fill="#c62828" opacity=".1"/>`);
  o.push(`<polyline points="${pts(q => c.hsys(q, c.Hlo).h, c.xmax).join(' ')}" fill="none" stroke="#c62828" stroke-width="3.2"/>`);
  if (c.band) o.push(`<polyline points="${pts(q => c.hsys(q, c.Hhi).h, c.xmax).join(' ')}" fill="none" stroke="#c62828" stroke-width="2.4" stroke-dasharray="7 4"/>`);
  // pump curves: every installed count stays on the graph; running ones are bold
  for (let n = 1; n <= c.N; n++) {
    if (lv[n - 1] < .02) continue;      // only the curves for the pumps now running are drawn
    const q1 = Math.min(c.xmax, n * c.r * c.fit.Qmax), v = lv[n - 1], col = PM_COL[n - 1], a = pts(q => c.curveN(n, q), q1);
    o.push(`<polyline points="${a.join(' ')}" fill="none" stroke="${col}" stroke-width="${(1.6 + 1.5 * v).toFixed(2)}" opacity="${(.32 + .68 * v).toFixed(2)}" ${v < .5 ? 'stroke-dasharray="6 4"' : ''}/>`);
    const ex = X(q1), ey = Y(c.curveN(n, q1)); const nr = ex > W - m.r - 60; o.push(`<text x="${nr ? ex - 4 : ex + 4}" y="${Math.min(m.t + ph - 4, ey - 6)}" text-anchor="${nr ? 'end' : 'start'}" font-size="10.5" font-weight="700" fill="${col}" opacity="${(.45 + .55 * v).toFixed(2)}">${n} pump${n > 1 ? 's' : ''}</text>`);
  }
  // operating points of every running count
  const cur = c.ops.lo;
  for (let n = 1; n <= c.N; n++) { const p = cur[n - 1]; if (p.none || lv[n - 1] < .05) continue; const v = lv[n - 1], cx = X(p.Q), cy = Y(p.H); o.push(`<circle cx="${cx}" cy="${cy}" r="${(3 + 2 * v).toFixed(1)}" fill="${PM_COL[n - 1]}" stroke="#fff" stroke-width="1.5" opacity="${(.4 + .6 * v).toFixed(2)}"/>`); if (c.band) { const q = c.ops.hi[n - 1]; if (!q.none) o.push(`<circle cx="${X(q.Q)}" cy="${Y(q.H)}" r="3.5" fill="#fff" stroke="${PM_COL[n - 1]}" stroke-width="2" opacity="${(.4 + .6 * v).toFixed(2)}"/>`); } }
  // current / moving duty point
  const an = PM.anim; let Q, Hn, lab;
  if (an) { const A = cur[an.a - 1], B = cur[an.b - 1], e = pmEase(an.u); Q = A.Q + (B.Q - A.Q) * e; Hn = c.hsys(Q, c.Hlo).h; lab = `${an.a === an.b ? an.a : (an.a + (an.b - an.a) * e).toFixed(1)} pumps`; }
  else { const p = cur[Math.min(PM.n, c.N) - 1]; Q = p.Q; Hn = p.H; lab = `${PM.n} pump${PM.n > 1 ? 's' : ''}`; }
  if (Q > 0) { const cx = X(Q), cy = Y(Hn), bx = Math.min(W - m.r - 150, Math.max(m.l + 4, cx + 14)), by = Math.max(m.t + 6, cy - 46);
    o.push(`<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${m.t + ph}" stroke="#14213d" stroke-dasharray="3 3"/><line x1="${cx}" y1="${cy}" x2="${m.l}" y2="${cy}" stroke="#14213d" stroke-dasharray="3 3"/><circle cx="${cx}" cy="${cy}" r="8" fill="none" stroke="#14213d" stroke-width="2.4"/><circle cx="${cx}" cy="${cy}" r="3.4" fill="#14213d"/>`);
    o.push(`<rect x="${bx}" y="${by}" width="150" height="38" rx="6" fill="#fff" stroke="#14213d" opacity=".95"/><text x="${bx + 8}" y="${by + 15}" font-size="11.5" font-weight="700" fill="#14213d">${lab}</text><text x="${bx + 8}" y="${by + 30}" font-size="11" fill="#14213d">${Q.toFixed(1)} L/s  at  ${Hn.toFixed(1)} m</text>`); }
  // legend
  let lx = m.l; [['System curve' + (c.band ? ' (low static)' : ''), '#c62828', ''], ...(c.band ? [['System curve (high static)', '#c62828', '6 3']] : [])].forEach(([n, col, da]) => { o.push(`<line x1="${lx}" y1="22" x2="${lx + 22}" y2="22" stroke="${col}" stroke-width="3" ${da ? `stroke-dasharray="${da}"` : ''}/><text x="${lx + 27}" y="26" font-size="11.5" fill="${HC.k}">${n}</text>`); lx += 34 + n.length * 6.3; });
  o.push(`<text x="${lx + 8}" y="26" font-size="11.5" fill="${HC.axis}">One curve per pump running (1 to the number selected)</text>`);
  return o.join('');
}
function pmEffSVG(c) {
  const W = 980, H = 250, m = { l: 62, r: 20, t: 30, b: 42 }, pw = W - m.l - m.r, ph = H - m.t - m.b, qmax = niceMax(c.fit.Qmax * c.r * 1.15), X = q => m.l + q / qmax * pw, Y = e => m.t + (1 - e / 100) * ph, o = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  [0, 20, 40, 60, 80, 100].forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}" font-size="11">${v}</text>`));
  niceTicks(0, qmax, 8).forEach(v => o.push(`<text x="${X(v)}" y="${m.t + ph + 16}" text-anchor="middle" fill="${HC.axis}" font-size="11">${+v.toPrecision(5)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/><text transform="translate(14,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}" font-size="12">Efficiency (%)</text><text x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle" fill="${HC.axis}" font-size="12">Flow per pump (L/s)</text>`);
  if (c.fit.hasEff) { const b = c.fit.bep.q * c.r; o.push(`<rect x="${X(.7 * b)}" y="${m.t}" width="${X(1.2 * b) - X(.7 * b)}" height="${ph}" fill="#17794a" opacity=".1"/><text x="${X(.7 * b) + 4}" y="${m.t + 13}" font-size="10.5" fill="#17794a">preferred range 70-120% of BEP</text>`);
    const a = []; for (let i = 0; i <= 90; i++) { const q = c.fit.Qmax * c.r * 1.08 * i / 90; a.push(`${X(q).toFixed(1)},${Y(c.eta(q)).toFixed(1)}`); } o.push(`<polyline points="${a.join(' ')}" fill="none" stroke="${HC.k}" stroke-width="2.4"/>`);
    c.fit.rows.filter(r => r[2] > 0).forEach(r => o.push(`<circle cx="${X(r[0] * c.r)}" cy="${Y(r[2])}" r="3" fill="#fff" stroke="${HC.k}" stroke-width="1.4"/>`)); }
  const lv = pmLevels(), an = PM.anim;
  for (let n = 1; n <= c.N; n++) { const p = c.ops.lo[n - 1]; if (p.none || lv[n - 1] < .05) continue; o.push(`<circle cx="${X(p.qp)}" cy="${Y(p.eta)}" r="${(3 + 3 * lv[n - 1]).toFixed(1)}" fill="${PM_COL[n - 1]}" stroke="#fff" stroke-width="1.4" opacity="${(.4 + .6 * lv[n - 1]).toFixed(2)}"/><text x="${X(p.qp)}" y="${Y(p.eta) - 9}" text-anchor="middle" font-size="10" font-weight="700" fill="${PM_COL[n - 1]}" opacity="${(.4 + .6 * lv[n - 1]).toFixed(2)}">${n}</text>`); }
  if (an && c.fit.hasEff) { const A = c.ops.lo[an.a - 1], B = c.ops.lo[an.b - 1], e = pmEase(an.u), qp = A.qp + (B.qp - A.qp) * e; o.push(`<circle cx="${X(qp)}" cy="${Y(c.eta(qp))}" r="7" fill="none" stroke="#14213d" stroke-width="2.4"/>`); }
  o.push(`<text x="${m.l}" y="18" font-size="12" font-weight="600" fill="${HC.k}">Efficiency at the duty point of each pump count (numbers = pumps running)</text></svg>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}`;
}
function pmReadout(c) {
  const an = PM.anim, cur = c.ops.lo; let Q, n, e = 0;
  if (an) { e = pmEase(an.u); const A = cur[an.a - 1], B = cur[an.b - 1]; Q = A.Q + (B.Q - A.Q) * e; n = an.a + (an.b - an.a) * e; } else { const p = cur[Math.min(PM.n, c.N) - 1]; Q = p.Q; n = PM.n; }
  const H = c.hsys(Q, c.Hlo).h, qp = n > 0 ? Q / n : 0, et = c.eta(qp), P = Q > 0 ? c.fl.rho * G * (Q / 1000) * H / 1000 / (et / 100) : 0;
  return `<div class="pmkpi"><span><b>${Number.isInteger(n) ? n : n.toFixed(1)}</b><small>pumps running</small></span><span><b>${Q.toFixed(1)}</b><small>L/s total</small></span><span><b>${H.toFixed(1)}</b><small>m head</small></span><span><b>${qp.toFixed(1)}</b><small>L/s per pump</small></span><span><b>${c.fit.hasEff ? et.toFixed(0) : '-'}</b><small>% efficiency</small></span><span><b>${P.toFixed(0)}</b><small>kW total shaft</small></span></div>`;
}
function pmTable(c) {
  const f = (v, k) => v.toFixed(k), rows = c.ops.lo.map((p, i) => { const q = c.ops.hi[i];
    return `<tr class="${p.n === PM.n && !PM.anim ? 'on' : ''}" data-pmn="${p.n}"><td><b style="color:${PM_COL[i]}">${p.n}</b></td><td class="n">${p.none ? '-' : f(p.Q, 1)}</td><td class="n">${p.none ? '-' : f(p.H, 1)}</td>${c.band ? `<td class="n">${q.none ? '-' : f(q.Q, 1)}</td><td class="n">${q.none ? '-' : f(q.H, 1)}</td>` : ''}<td class="n">${p.none ? '-' : f(p.qp, 1)}</td><td class="n">${p.none || !c.fit.hasEff ? '-' : f(p.eta, 1)}</td><td class="n">${p.none ? '-' : f(p.P, 1)}</td><td class="n">${p.none ? '-' : f(p.Ptot, 1)}</td><td class="n">${p.none ? '-' : f(p.kwh, 3)}</td><td class="n">${p.none ? '-' : f(p.V, 2)}</td><td class="${p.status === 'OK' ? '' : 'warn'}">${esc(p.status)}</td></tr>`; }).join('');
  return `<div class="tw"><table class="t"><thead><tr><th>Pumps</th><th>Flow (L/s)</th><th>Head (m)</th>${c.band ? '<th>Flow, high static</th><th>Head, high static</th>' : ''}<th>Per pump (L/s)</th><th>Efficiency (%)</th><th>Shaft power / pump (kW)</th><th>Total (kW)</th><th>kWh / m3</th><th>V last section (m/s)</th><th>Check</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---------------- pane ---------------- */
function pumpRender() {
  const el = $('#pumpPane'); if (!el) return; cancelAnimationFrame(PM.raf); PM.playing = false; PM.anim = null;
  const d = pmData(); let c; try { c = pmCalc(d); } catch (e) { console.error(e); el.innerHTML = `<div class="banner err">Could not calculate: ${esc(e.message)}</div>`; return; } PM.calc = c; PM.n = Math.max(1, Math.min(c.N, PM.n));
  const I = (k, v, w = 80, t = 'number', extra = '') => `<input class="in" type="${t}" step="any" style="width:${w}px" data-pm="${k}" value="${esc(v ?? '')}" ${extra}>`, mats = Object.keys(MATH);
  const secRows = d.secs.map((s, i) => `<tr><td><input class="in" style="width:150px" data-pms="${i}.name" value="${esc(s.name || '')}"></td><td><select class="in" style="width:auto" data-pms="${i}.mat">${mats.map(m => `<option ${m === s.mat ? 'selected' : ''}>${m}</option>`).join('')}</select></td><td>${I(`s${i}.dn`, s.dn, 64).replace('data-pm=', 'data-pms=').replace(`s${i}.dn`, `${i}.dn`)}</td><td>${I(`s${i}.pn`, s.pn, 56).replace('data-pm=', 'data-pms=').replace(`s${i}.pn`, `${i}.pn`)}</td><td>${I(`s${i}.len`, s.len, 80).replace('data-pm=', 'data-pms=').replace(`s${i}.len`, `${i}.len`)}</td><td>${I(`s${i}.k`, s.k, 64).replace('data-pm=', 'data-pms=').replace(`s${i}.k`, `${i}.k`)}</td><td class="n">${c.secs[i] ? (c.secs[i].D * 1000).toFixed(0) : '-'}</td><td><button class="btn sm" style="width:auto" data-pma="delsec" data-i="${i}">x</button></td></tr>`).join('');
  const curRows = d.curve.map((r, i) => `<tr><td>${I(`c${i}.0`, r[0], 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.0`, `${i}.0`)}</td><td>${I(`c${i}.1`, r[1], 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.1`, `${i}.1`)}</td><td>${I(`c${i}.2`, r[2], 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.2`, `${i}.2`)}</td><td><button class="btn sm" style="width:auto" data-pma="delpt" data-i="${i}">x</button></td></tr>`).join('');
  el.innerHTML = `<div class="pmpane">
    <div class="sec"><h3>Pump selection / performance <span class="hint">identical pumps in parallel, 1 to 6</span></h3>
    <p class="muted small">System curve = static head + pipe friction (Darcy-Weisbach, Colebrook-White, viscosity from the fluid temperature) + fittings. Pump curves are fitted to the table below and combined in parallel (same head, flows add). Draft values: enter the supplier's curve and your real pipework.</p>
    <div class="pmgrid">
      <fieldset class="inl"><legend>Fluid</legend><div class="hform" style="flex-wrap:wrap;gap:8px"><label>Temperature (&deg;C) ${I('temp', d.temp, 70)}</label><label>Specific gravity ${I('sg', d.sg, 70)}</label><label>Viscosity override (cSt, blank = from temperature) ${I('visc_cst', d.visc_cst, 90)}</label></div><div class="muted small">Density ${c.fl.rho.toFixed(1)} kg/m3 &middot; kinematic viscosity ${(c.fl.nu * 1e6).toFixed(3)} cSt &middot; dynamic ${(c.fl.mu * 1000).toFixed(3)} mPa.s</div></fieldset>
      <fieldset class="inl"><legend>Static head and pumps</legend><div class="hform" style="flex-wrap:wrap;gap:8px"><label>Static head, low (m) ${I('static_lo', d.static_lo, 70)}</label><label>Static head, high (m) ${I('static_hi', d.static_hi, 70)}</label><label>Residual head at delivery (m) ${I('resid', d.resid, 70)}</label><label>Pipe roughness factor ${I('rough', d.rough, 60)}</label><label>Pump speed (%) ${I('speed', d.speed, 60)}</label><label>Pumps installed <select class="in" style="width:auto" data-pm="nInst">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === d.nInst ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div><div class="muted small">Different low / high static heads (tank levels) draw a band of system curves. Roughness factor 1 = design roughness; use about 2 for aged pipe.</div></fieldset>
    </div>
    <div class="pmgrid">
      <div><b class="small">Pipework in series</b><div class="tw"><table class="t"><thead><tr><th>Section</th><th>Material</th><th>DN</th><th>PN</th><th>Length (m)</th><th>Fittings K</th><th>ID (mm)</th><th></th></tr></thead><tbody>${secRows}</tbody></table></div><button class="btn sm" style="width:auto" data-pma="addsec">Add section</button> <button class="btn sm" style="width:auto" data-pma="model" title="Fill the pipework, static head, fluid and pump curve from the P&amp;ID model">Take from the P&amp;ID model</button> <button class="btn sm" style="width:auto" data-pma="reset">Reset example</button></div>
      <div><b class="small">Pump specification and curve (per pump, at 100% speed)</b>${pmSpecHTML(d)}<b class="small">Curve table</b><div class="tw"><table class="t"><thead><tr><th>Flow (L/s)</th><th>Head (m)</th><th>Efficiency (%)</th><th></th></tr></thead><tbody>${curRows}</tbody></table></div><button class="btn sm" style="width:auto" data-pma="addpt">Add point</button><div class="muted small">Fit: H = ${c.fit.H[0].toFixed(2)} ${c.fit.H[1] < 0 ? '-' : '+'} ${Math.abs(c.fit.H[1]).toExponential(2)} Q ${c.fit.H[2] < 0 ? '-' : '+'} ${Math.abs(c.fit.H[2]).toExponential(2)} Q&sup2; (R&sup2; ${c.fit.r2.toFixed(4)}). Best efficiency about ${c.fit.hasEff ? c.fit.bep.q.toFixed(0) + ' L/s' : 'not given'}.</div></div>
    </div></div>
    <div class="sec"><div class="hform" style="gap:8px;align-items:center;flex-wrap:wrap"><b>Pumps running</b><button class="btn sm" style="width:auto" data-pma="minus">&minus;</button><input type="range" min="1" max="${c.N}" value="${PM.n}" data-pma="seek" style="width:200px"><button class="btn sm" style="width:auto" data-pma="plus">+</button><span id="pmN" class="mono">${PM.n}</span>
      <span style="flex:1"></span><label>Play <select class="in" style="width:auto" data-pma="mode"><option value="up" ${PM.mode === 'up' ? 'selected' : ''}>Ramp up 1 &rarr; ${c.N}</option><option value="down" ${PM.mode === 'down' ? 'selected' : ''}>Ramp down ${c.N} &rarr; 1</option><option value="updown" ${PM.mode === 'updown' ? 'selected' : ''}>Up then down</option></select></label><button class="btn pri sm" style="width:auto" id="pmPlay" data-pma="play">&#9654; Play</button><button class="btn sm" style="width:auto" data-pma="export">Download curves (Excel)</button></div>
      <div id="pmKpi">${pmReadout(c)}</div>
      <div class="pmwrap" id="pmWrap"><svg id="pmMain" viewBox="0 0 ${PMG.W} ${PMG.H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${pmMain(c, d)}</svg><svg id="pmOver" viewBox="0 0 ${PMG.W} ${PMG.H}" width="100%" style="position:absolute;left:0;top:0;pointer-events:none"></svg><div id="pmTip" class="pmtip" hidden></div></div>
      <div class="muted small">Hover the graph for the head of the system and of each pump curve at that flow. Dots = duty point for each number of pumps; hollow dots = high static head.</div>
      <div class="chartbox" id="pmEff">${pmEffSVG(c)}</div>
      <h4 style="margin:10px 0 4px">Operating points</h4><div id="pmTab">${pmTable(c)}</div>
      <ul class="muted small"><li>Pumps are assumed identical, same speed, and the same suction conditions. Parallel head = single-pump head at Q/n.</li><li>The preferred operating range 70-120% of best-efficiency flow is a common rule; confirm with the supplier's allowable operating region, NPSHr and minimum flow.</li><li>Check motor size at run-out and the surge / starting sequence in the Hydraulics tab.</li></ul></div></div>`;
  pumpBind(c);
}
function pmSpecHTML(d) {
  const lib = pmLib(), pu = d.pump || {}, opt = x => `<option value="${esc(x.id)}" ${x.id === pu.libId ? 'selected' : ''}>${esc(x.vendor)} ${esc(x.model)}${x.rpm ? ' (' + x.rpm + ' rpm)' : ''}</option>`;
  const vlink = v => `<a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`${v} ${pu.model && !String(pu.vendor).startsWith('Generic') ? pu.model : ''} pump performance curve datasheet`)}">${esc(v)}</a>`;
  return `<div class="pmspec"><label class="small">Pump <select class="in" style="width:100%" data-pml="sel"><optgroup label="Generic shapes (indicative, not vendor data)">${PM_GENERIC.map(opt).join('')}</optgroup><optgroup label="Vendor pumps (entered or imported)">${lib.length ? lib.map(opt).join('') : '<option disabled>none saved yet</option>'}</optgroup>${pu.libId ? '' : '<option selected>Custom (edited curve table)</option>'}</select></label>
    <div class="muted small">${pu.vendor || pu.model ? `<b>${esc(pu.vendor || '')} ${esc(pu.model || '')}</b>` : 'No pump named'}${pu.rpm ? ' &middot; ' + pu.rpm + ' rpm' : ''}${pu.kw ? ' &middot; motor ' + pu.kw + ' kW' : ''}${pu.dia ? ' &middot; impeller ' + pu.dia + ' mm' : ''}${String(pu.vendor) === 'Generic' ? ' &middot; <span style="color:#c2410c">indicative shape, replace with the supplier curve</span>' : ''}${pu.note ? '<br>' + esc(pu.note) : ''}</div>
    <details style="margin:6px 0"><summary class="small"><b>Add a vendor pump / paste a curve</b></summary>
      <div class="hform" style="flex-wrap:wrap;gap:6px;margin-top:6px"><label>Vendor <input class="in" style="width:130px" list="pmVen" id="pmeV" value="${esc(String(pu.vendor).startsWith('Generic') ? '' : pu.vendor || '')}"><datalist id="pmVen">${PM_VENDORS.map(v => `<option>${esc(v)}`).join('')}</datalist></label><label>Model <input class="in" style="width:140px" id="pmeM" value="${esc(String(pu.vendor).startsWith('Generic') ? '' : pu.model || '')}"></label><label>Speed (rpm) <input class="in" type="number" style="width:70px" id="pmeR" value="${esc(pu.rpm || '')}"></label><label>Motor (kW) <input class="in" type="number" style="width:70px" id="pmeK" value="${esc(pu.kw || '')}"></label><label>Impeller (mm) <input class="in" type="number" style="width:70px" id="pmeD" value="${esc(pu.dia || '')}"></label></div>
      <div class="hform" style="flex-wrap:wrap;gap:6px;margin-top:4px"><label>Flow in <select class="in" style="width:auto" id="pmeFU">${Object.keys(PM_FU).map(u => `<option>${u}</option>`).join('')}</select></label><label>Head in <select class="in" style="width:auto" id="pmeHU">${Object.keys(PM_HU).map(u => `<option>${u}</option>`).join('')}</select></label><label>Note (impeller trim, NPSHr...) <input class="in" style="width:200px" id="pmeN"></label></div>
      <textarea class="in" id="pmeT" rows="6" style="width:100%;margin-top:4px" placeholder="Paste the points from the vendor curve, one per line:&#10;flow, head, efficiency (efficiency optional)&#10;0, 62, 0&#10;20, 60, 45&#10;40, 57, 65"></textarea>
      <div class="hform" style="gap:6px;margin-top:4px;flex-wrap:wrap"><button class="btn pri sm" style="width:auto" data-pma="libsave">Use and save to library</button><input type="file" id="pmeF" accept=".csv,.txt" style="font-size:12px"><button class="btn sm" style="width:auto" data-pma="libdel">Delete selected from library</button></div>
      <div class="muted small">Leave the text box empty to save the current curve table under this name. Vendors do not publish open data feeds, so look the curve up and paste it here: ${PM_VENDORS.map(vlink).join(' &middot; ')} (opens a search for the pump model). Saved pumps stay in this browser and in the project file.</div></details></div>`;
}
function pumpBind(c) {
  const el = $('#pumpPane'), d = pmData();
  const commit = () => { touch(); };
  el.onchange = ev => { const t = ev.target;
    if (t.dataset.pm) { const k = t.dataset.pm; d[k] = (k === 'nInst') ? +t.value : (k === 'visc_cst' ? t.value : (t.value === '' ? '' : +t.value)); if (k === 'nInst') PM.n = Math.min(PM.n, d.nInst); commit(); }
    else if (t.dataset.pms) { const [i, k] = t.dataset.pms.split('.'); d.secs[+i][k] = (k === 'name' || k === 'mat') ? t.value : +t.value; commit(); }
    else if (t.dataset.pmc) { const [i, k] = t.dataset.pmc.split('.'); d.curve[+i][+k] = t.value === '' ? '' : +t.value; if (d.pump) d.pump.libId = ''; commit(); }
    else if (t.dataset.pml === 'sel') { const x = PM_GENERIC.concat(pmLib()).find(y => y.id === t.value); if (x) { d.curve = JSON.parse(JSON.stringify(x.curve)); d.pump = { libId: x.id, vendor: x.vendor, model: x.model, rpm: x.rpm, kw: x.kw, dia: x.dia, note: x.note || '' }; d.speed = 100; d.src = 'library'; commit(); } }
    else if (t.id === 'pmeF' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { $('#pmeT').value = fr.result; toast('File read. Check the flow and head units, then press Use and save.'); }; fr.readAsText(t.files[0]); }
    else if (t.dataset.pma === 'mode') PM.mode = t.value; };
  el.oninput = ev => { if (ev.target.dataset.pma === 'seek') { PM.n = +ev.target.value; pmRedraw(); } };
  el.onclick = ev => { const b = ev.target.closest('[data-pma]'); if (!b) { const tr = ev.target.closest('tr[data-pmn]'); if (tr) { PM.n = +tr.dataset.pmn; pmRedraw(); const s = $('[data-pma=seek]', el); if (s) s.value = PM.n; } return; } const a = b.dataset.pma, i = +b.dataset.i;
    if (a === 'addsec') { d.secs.push({ name: 'Section ' + (d.secs.length + 1), mat: 'PE100', dn: 300, pn: 16, len: 100, k: 0 }); commit(); }
    else if (a === 'delsec') { d.secs.splice(i, 1); commit(); }
    else if (a === 'addpt') { const l = d.curve[d.curve.length - 1] || [0, 0, 0]; d.curve.push([+(l[0] + 20).toFixed(0), Math.max(0, l[1] - 10), Math.max(0, l[2] - 10)]); commit(); }
    else if (a === 'delpt') { d.curve.splice(i, 1); commit(); }
    else if (a === 'reset') { S.pumpSel = pmDefault(); PM.n = 1; commit(); }
    else if (a === 'model') { pmFromModel(); commit(); }
    else if (a === 'libsave') { const v = id => ($('#' + id) || {}).value || '', vendor = v('pmeV').trim(), model = v('pmeM').trim(); if (!vendor || !model) return toast('Enter the vendor and the pump model.');
      const rows = v('pmeT').trim() ? pmParseCurve(v('pmeT'), v('pmeFU'), v('pmeHU')) : d.curve.map(r => [num(r[0]), num(r[1]), num(r[2]) || 0]).filter(r => r[0] !== null && r[1] !== null);
      if (rows.length < 3) return toast('Need at least 3 flow / head points.'); const id = 'v-' + (vendor + '-' + model).toLowerCase().replace(/[^a-z0-9]+/g, '-'), x = { id, vendor, model, rpm: num(v('pmeR')) || 0, kw: num(v('pmeK')) || 0, dia: num(v('pmeD')) || 0, note: v('pmeN'), curve: rows };
      const L = pmLib(), k = L.findIndex(y => y.id === id); if (k >= 0) L[k] = x; else L.push(x); pmLibSave(); d.curve = JSON.parse(JSON.stringify(rows)); d.pump = { libId: id, vendor, model, rpm: x.rpm, kw: x.kw, dia: x.dia, note: x.note }; d.speed = 100; d.src = 'vendor'; commit(); toast(`Saved ${vendor} ${model} (${rows.length} points) and selected it.`); }
    else if (a === 'libdel') { const id = d.pump && d.pump.libId, L = pmLib(), k = L.findIndex(y => y.id === id); if (k < 0) return toast('Select a saved vendor pump first (generic shapes cannot be deleted).'); L.splice(k, 1); pmLibSave(); d.pump = { libId: '', vendor: '', model: '', rpm: 0, kw: 0, dia: 0, note: '' }; commit(); }
    else if (a === 'minus') { PM.n = Math.max(1, PM.n - 1); pmRedraw(); pmSync(); }
    else if (a === 'plus') { PM.n = Math.min(c.N, PM.n + 1); pmRedraw(); pmSync(); }
    else if (a === 'play') pmPlay(c);
    else if (a === 'export') pmExport(c); };
  const wrap = $('#pmWrap'), over = $('#pmOver'), tip = $('#pmTip');
  wrap.onmousemove = ev => { const r = wrap.getBoundingClientRect(), sx = PMG.W / r.width, x = (ev.clientX - r.left) * sx, y = (ev.clientY - r.top) * sx, m = PMG.m, pw = PMG.W - m.l - m.r;
    if (x < m.l || x > PMG.W - m.r || y < m.t || y > PMG.H - m.b) { over.innerHTML = ''; tip.hidden = true; return; }
    const Q = (x - m.l) / pw * c.xmax, o = [`<line x1="${x}" y1="${m.t}" x2="${x}" y2="${PMG.H - m.b}" stroke="#14213d" stroke-dasharray="4 3"/>`], rows = [], lv = pmLevels();
    const hs = c.hsys(Q, c.Hlo).h; o.push(`<circle cx="${x}" cy="${pmY(c, hs)}" r="4.5" fill="#c62828" stroke="#fff" stroke-width="1.5"/>`); rows.push(`<tr><td style="color:#c62828">System${c.band ? ' (low static)' : ''}</td><td class="n">${hs.toFixed(1)} m</td></tr>`);
    if (c.band) rows.push(`<tr><td style="color:#c62828">System (high static)</td><td class="n">${c.hsys(Q, c.Hhi).h.toFixed(1)} m</td></tr>`);
    for (let n = 1; n <= c.N; n++) { if (lv[n - 1] < .02 || Q > n * c.r * c.fit.Qmax) continue; const h = c.curveN(n, Q); o.push(`<circle cx="${x}" cy="${pmY(c, h)}" r="3.8" fill="${PM_COL[n - 1]}" stroke="#fff" stroke-width="1.2" opacity="${lv[n - 1] > .5 ? 1 : .5}"/>`); rows.push(`<tr style="opacity:${lv[n - 1] > .5 ? 1 : .55}"><td style="color:${PM_COL[n - 1]}">${n} pump${n > 1 ? 's' : ''}</td><td class="n">${h.toFixed(1)} m${c.fit.hasEff ? ` &middot; ${c.eta(Q / n).toFixed(0)}% eff` : ''}</td></tr>`); }
    let near = null, nd = 18 * sx; c.ops.lo.forEach(p => { if (p.none) return; const dd = Math.hypot(pmX(c, p.Q) - x, pmY(c, p.H) - y); if (dd < nd) { nd = dd; near = p; } });
    let head = `<b>Flow ${Q.toFixed(1)} L/s</b>`; if (near) { head += `<div class="pmnear"><b>${near.n} pump${near.n > 1 ? 's' : ''} duty point</b><br>${near.Q.toFixed(1)} L/s at ${near.H.toFixed(1)} m<br>${near.qp.toFixed(1)} L/s per pump, ${near.eta.toFixed(0)}% eff, ${near.P.toFixed(0)} kW each<br>${near.pct ? near.pct.toFixed(0) + '% of BEP flow<br>' : ''}${esc(near.status)}</div>`; o.push(`<circle cx="${pmX(c, near.Q)}" cy="${pmY(c, near.H)}" r="10" fill="none" stroke="#14213d" stroke-width="2"/>`); }
    over.innerHTML = o.join(''); tip.innerHTML = head + `<table>${rows.join('')}</table>`; tip.hidden = false; const tw = tip.offsetWidth, left = (ev.clientX - r.left) + 16 + tw > r.width ? (ev.clientX - r.left) - tw - 16 : (ev.clientX - r.left) + 16; tip.style.left = left + 'px'; tip.style.top = Math.max(0, Math.min(r.height - tip.offsetHeight, (ev.clientY - r.top) - 20)) + 'px'; };
  wrap.onmouseleave = () => { over.innerHTML = ''; tip.hidden = true; };
}
function pmSync() { const s = $('[data-pma=seek]'), n = $('#pmN'); if (s) s.value = PM.n; if (n) n.textContent = PM.n; }
function pmRedraw() {
  const c = PM.calc, d = pmData(); if (!c || !$('#pmMain')) return;
  $('#pmMain').innerHTML = pmMain(c, d); $('#pmEff').innerHTML = pmEffSVG(c); $('#pmKpi').innerHTML = pmReadout(c); $('#pmTab').innerHTML = pmTable(c); pmSync();
}
function pmPlay(c) {
  const btn = $('#pmPlay'); if (PM.playing) { PM.playing = false; cancelAnimationFrame(PM.raf); PM.anim = null; btn.innerHTML = '&#9654; Play'; pmRedraw(); return; }
  const N = c.N, up = Array.from({ length: N }, (_, i) => i + 1), seq = PM.mode === 'down' ? up.slice().reverse() : PM.mode === 'updown' ? up.concat(up.slice(0, -1).reverse()) : up;
  if (seq.length < 2) { toast('Install more than one pump to see the changeover.'); return; }
  const hold = 1000, trans = 1500, seg = trans + hold, total = hold + (seq.length - 1) * seg; PM.playing = true; btn.innerHTML = '&#10074;&#10074; Pause'; PM.n = seq[0]; PM.anim = null; const t0 = performance.now();
  const tick = now => { if (!PM.playing) return; const el = now - t0;
    if (el >= total) { PM.playing = false; PM.anim = null; PM.n = seq[seq.length - 1]; btn.innerHTML = '&#9654; Play'; pmRedraw(); return; }
    if (el < hold) { PM.anim = null; PM.n = seq[0]; }
    else { const k = Math.floor((el - hold) / seg), q = (el - hold) - k * seg, a = seq[k], b = seq[k + 1]; if (q < trans) { PM.anim = { a, b, u: q / trans }; PM.n = PM.anim.u > .5 ? b : a; } else { PM.anim = null; PM.n = b; } }
    pmRedraw(); PM.raf = requestAnimationFrame(tick); };
  PM.raf = requestAnimationFrame(tick);
}
function pmFromModel() {
  const d = pmData(); let net; try { net = hydBuild(); } catch (e) { toast('Could not read the model: ' + e.message); return; }
  const path = hydMainPath(net); if (!path.length) { toast('No main path from a source to a destination in the model yet.'); return; }
  const secs = []; let Ks = 0; path.forEach(id => { const l = S.lines.find(x => x.id === id), to = net.elems && net.elems[l.to]; secs.push({ name: l.id, mat: lget(l, 'material') || 'PE100', dn: num(lget(l, 'dn')) || 100, pn: num(lget(l, 'pressure_class')) || 16, len: num(lget(l, 'length_m')) || 10, k: 0 }); const from = net.elems && net.elems[l.from]; const k = (from && from.K) || 0; if (k) secs[secs.length - 1].k += k; if (!from && E(l.from) && E(l.from).type === 'tee') secs[secs.length - 1].k += .3; });
  const lastL = S.lines.find(x => x.id === path[path.length - 1]); const lastEl = net.elems && net.elems[lastL.to]; if (lastEl && lastEl.K) secs[secs.length - 1].k += lastEl.K;
  // merge consecutive sections with the same material and DN
  const merged = []; secs.forEach(s => { const p = merged[merged.length - 1]; if (p && p.mat === s.mat && p.dn === s.dn && p.pn === s.pn) { p.len += s.len; p.k += s.k; p.name = p.name.split('..')[0] + '..' + s.name; } else merged.push({ ...s }); });
  merged.forEach(s => { s.len = +s.len.toFixed(1); s.k = +s.k.toFixed(2); }); d.secs = merged;
  const fp = fluidProps(S.lines.find(x => x.id === path[0])); d.temp = fp.T; d.sg = fp.sg; d.visc_cst = '';
  try { const f = E(S.lines.find(x => x.id === path[0]).from), t = E(lastL.to); if (f && t && f.type === 'tank' && t.type === 'tank') { const a = tankGeom(f, 'src'), b = tankGeom(t, 'dst'); d.static_lo = +((b.base + b.minL) - (a.base + a.maxL)).toFixed(1); d.static_hi = +((b.base + b.maxL) - (a.base + a.minL)).toFixed(1); if (d.static_lo > d.static_hi) [d.static_lo, d.static_hi] = [d.static_hi, d.static_lo]; } } catch (e) { /* keep */ }
  const pe = S.elements.find(e => e.type === 'pump');
  if (pe) { const Qd = num(pe.duty_flow_ls) || 25, Hd = num(pe.duty_head_m) || 50, Hs = num(pe.shutoff_head_m) ?? 1.25 * Hd, eta = num(pe.efficiency_pct) ?? 75, kp = (Hs - Hd) / (Qd * Qd), fx = [0, .25, .5, .75, 1, 1.25, 1.5], ef = [0, .55, .8, .95, 1, .93, .78];
    d.curve = fx.map((f, i) => [+(Qd * f).toFixed(1), +Math.max(0, Hs - kp * Qd * Qd * f * f).toFixed(1), +(eta * ef[i]).toFixed(0)]); }
  d.src = 'model'; toast('Filled from the P&ID model. Check the static head, K values and replace the pump curve with the supplier\'s.');
}
function pmExport(c) {
  const wb = XLSX.utils.book_new(), add = (n, rows) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map(() => ({ wch: 16 })); XLSX.utils.book_append_sheet(wb, ws, n); };
  add('Operating points', [['Pumps', 'Flow (L/s)', 'Head (m)', 'Per pump (L/s)', 'Efficiency (%)', 'Shaft kW / pump', 'Total kW', 'kWh/m3', 'Check'], ...c.ops.lo.map(p => [p.n, +p.Q.toFixed(2), +p.H.toFixed(2), +p.qp.toFixed(2), +p.eta.toFixed(1), +p.P.toFixed(1), +p.Ptot.toFixed(1), +p.kwh.toFixed(3), p.status])]);
  const q = []; for (let i = 0; i <= 60; i++) q.push(c.xmax * i / 60);
  add('Curves', [['Flow (L/s)', 'System low static (m)', 'System high static (m)', ...Array.from({ length: c.N }, (_, i) => `${i + 1} pump(s) (m)`)], ...q.map(Q => [+Q.toFixed(2), +c.hsys(Q, c.Hlo).h.toFixed(2), +c.hsys(Q, c.Hhi).h.toFixed(2), ...Array.from({ length: c.N }, (_, i) => Q <= (i + 1) * c.r * c.fit.Qmax ? +c.curveN(i + 1, Q).toFixed(2) : '')])]);
  const d = pmData(); add('Inputs', [['Item', 'Value'], ['Pump', `${(d.pump || {}).vendor || ''} ${(d.pump || {}).model || ''} ${(d.pump || {}).rpm || ''} rpm ${(d.pump || {}).kw || ''} kW`.trim()], ['Temperature (C)', d.temp], ['Specific gravity', d.sg], ['Kinematic viscosity (cSt)', +(c.fl.nu * 1e6).toFixed(3)], ['Static head low / high (m)', `${d.static_lo} / ${d.static_hi}`], ['Residual head (m)', d.resid], ['Roughness factor', d.rough], ['Speed (%)', d.speed], [], ['Section', 'Material', 'DN', 'Length (m)', 'K'], ...d.secs.map(s => [s.name, s.mat, s.dn, s.len, s.k]), [], ['Pump curve flow', 'Head', 'Efficiency'], ...d.curve]);
  saveFile(`${S.project.drawing_no}_pump_curves.xlsx`, XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}
