/* Pump selection / performance: system curve (Darcy-Weisbach + Colebrook-White) against identical pumps in parallel, 1 to 6 pumps.
   Interactive graph (hover for values), play button that ramps the pumps up or down so the duty point can be watched moving along the system curve.
   All defaults are placeholders: replace them with the supplier's pump curve and the real pipework before relying on any result. */

const PM = { n: 1, playing: false, mode: 'up', anim: null, raf: 0, calc: null };
const PM_COL = ['#1f4fd8', '#0b8f9c', '#17794a', '#d98a00', '#c2410c', '#7b3fb8'];

function pmDefault() {
  return {
    temp: 25, sg: 1, visc_cst: '', static_lo: 28, static_hi: 34, resid: 0, rough: 1, speed: 100, nInst: 6,
    secs: [{ name: 'Pump station pipework', mat: 'carbon_steel_unlined', dn: 250, pn: 16, len: 40, k: 10 }, { name: 'Rising main', mat: 'PE100', dn: 630, pn: 16, len: 3000, k: 6 }],
    curve: JSON.parse(JSON.stringify(PM_GENERIC[1].curve)),
    src: 'example', link: true, suct: null, pump: { libId: 'gen-m', vendor: 'Generic', model: 'Medium, ~50 m / 80 L/s', rpm: 1480, kw: 90, dia: 0, note: '' },
  };
}
const PM_VENDORS = ['Grundfos', 'KSB', 'Xylem / Lowara', 'Sulzer', 'Weir Minerals', 'Flowserve', 'Wilo', 'ITT Goulds', 'Ebara', 'Franklin Electric'];
const PM_GENERIC = [   // indicative shapes only: NOT vendor data, replace with a supplier curve
  { id: 'gen-s', vendor: 'Generic', model: 'Small booster, ~35 m / 30 L/s', rpm: 2900, kw: 22, dia: 0, generic: 1, curve: [[0, 40, 0, 1.5], [5, 39, 38, 1.6], [10, 37, 56, 1.9], [15, 34, 66, 2.4], [20, 29, 70, 3.2], [25, 22, 64, 4.4], [30, 13, 50, 6.0]] },
  { id: 'gen-m', vendor: 'Generic', model: 'Medium, ~50 m / 80 L/s', rpm: 1480, kw: 90, dia: 0, generic: 1, curve: [[0, 62, 0, 2.0], [20, 60, 45, 2.1], [40, 57, 65, 2.4], [60, 52, 76, 3.0], [80, 45, 80, 3.9], [100, 36, 74, 5.3], [120, 24, 58, 7.5]] },
  { id: 'gen-l', vendor: 'Generic', model: 'Large low head, ~35 m / 250 L/s', rpm: 980, kw: 160, dia: 0, generic: 1, curve: [[0, 44, 0, 3.0], [50, 43, 48, 3.1], [100, 41, 70, 3.4], [150, 38, 80, 3.9], [200, 33, 83, 4.8], [250, 27, 78, 6.0], [300, 18, 65, 8.0]] },
  { id: 'gen-h', vendor: 'Generic', model: 'High head, ~110 m / 50 L/s', rpm: 2950, kw: 90, dia: 0, generic: 1, curve: [[0, 135, 0, 2.5], [10, 132, 40, 2.6], [20, 126, 60, 3.0], [30, 118, 72, 3.7], [40, 105, 76, 4.7], [50, 88, 70, 6.2], [60, 65, 55, 8.5]] },
];
const PM_FU = { 'L/s': 1, 'm3/h': 1 / 3.6, 'm3/s': 1000, 'L/min': 1 / 60, 'USgpm': 0.0630902 }, PM_HU = { 'm': 1, 'kPa': 0.101972, 'bar': 10.1972, 'ft': 0.3048, 'psi': 0.703087 };
function pmLib() {
  if (!S.pumpLib) S.pumpLib = [];
  try { const ls = JSON.parse(localStorage.getItem('pidstudio.pumpLib') || '[]'); ls.forEach(x => { if (x && x.id && !S.pumpLib.some(y => y.id === x.id)) S.pumpLib.push(x); }); } catch (e) { /* storage not available */ }
  return S.pumpLib;
}
function pmLibSave() { try { localStorage.setItem('pidstudio.pumpLib', JSON.stringify(S.pumpLib || [])); } catch (e) { /* ignore */ } }
function pmParseCurve(text, fu, hu) {
  const rows = []; String(text || '').split(/\r?\n/).forEach(l => { const v = l.trim().split(/[\t,;]+|\s+/).map(x => parseFloat(x)); if (v.length >= 2 && isFinite(v[0]) && isFinite(v[1])) rows.push([+(v[0] * (PM_FU[fu] || 1)).toFixed(3), +(v[1] * (PM_HU[hu] || 1)).toFixed(3), isFinite(v[2]) ? v[2] : 0, isFinite(v[3]) ? v[3] : 0]); });
  return rows.sort((a, b) => a[0] - b[0]);
}
function pmSuctDefault() {
  return { lvl_lo: 102, lvl_hi: 106, pump_rl: 100, alt: 300, patm: '', tank_kpa: 0, margin: 1, dutyQ: '', secs: [{ name: 'Suction main', mat: 'carbon_steel_unlined', dn: 400, pn: 16, len: 15, k: 4, carries: 'all' }, { name: 'Pump suction branch', mat: 'carbon_steel_unlined', dn: 250, pn: 16, len: 4, k: 2, carries: 'each' }] };
}
function pmSuct(d, c) {   // NPSH available at each pump count (tank low and high level) against NPSH required from the pump curve
  const u = d.suct || (d.suct = pmSuctDefault()), fl = c.fl, T = fl.T, alt = num(u.alt) || 0;
  const patm = num(u.patm) > 0 ? num(u.patm) : 101.325 * Math.pow(1 - 2.25577e-5 * alt, 5.25588), pv = 0.61078 * Math.exp(17.27 * T / (T + 237.3)), rg = fl.rho * G / 1000;
  const hAbs = (patm + (num(u.tank_kpa) || 0)) / rg, hPv = pv / rg, lo = num(u.lvl_lo) ?? 0, hi = num(u.lvl_hi) ?? lo, z = num(u.pump_rl) ?? 0, req = num(u.margin) ?? 1;
  const secs = (u.secs || []).filter(x => num(x.dn) > 0).map(x => { const g = pipeGeom({ dn: num(x.dn), material: x.mat, pressure_class: num(x.pn) || 16, id_mm: 0 }); return { name: x.name, D: g.D, A: g.A, eps: g.eps * (num(d.rough) || 1), L: num(x.len) || 0, K: num(x.k) || 0, each: x.carries === 'each' }; });
  const loss = (Q, qp) => { let hf = 0, V = 0; secs.forEach(x => { const q = (x.each ? qp : Q) / 1000, v = q / x.A, f = q > 0 ? colebrook(v * x.D / fl.nu, x.eps / x.D) : 0; hf += (f * x.L / x.D + x.K) * v * v / (2 * G); V = Math.max(V, v); }); return { hf, V }; };
  const rows = c.ops.lo.map(p => {
    const { hf, V } = p.none ? { hf: 0, V: 0 } : loss(p.Q, p.qp), naLo = hAbs - hPv + (lo - z) - hf, naHi = hAbs - hPv + (hi - z) - hf, nr = c.fit.hasNp && !p.none ? c.r * c.r * c.fit.np(p.qp / c.r) : null, margin = nr === null ? null : naLo - nr;
    let status = 'OK'; if (p.none) status = 'No flow'; else if (nr === null) status = 'NPSHr not entered'; else if (margin < 0) status = 'CAVITATION RISK: NPSHa below NPSHr'; else if (margin < req) status = `Margin below the ${req} m allowance`; else if (V > 2) status = 'OK, but suction velocity above 2 m/s';
    return { n: p.n, qp: p.qp, Q: p.Q, hf, V, naLo, naHi, nr, margin, ratio: nr ? naLo / nr : null, status, ok: nr !== null && margin >= req && !p.none };
  });
  return { rows, patm, pv, hAbs, hPv, lo, hi, z, req, lift: lo < z, secs };
}
function pmData() { if (!S.pumpSel) S.pumpSel = pmDefault(); S.pumpSel.nInst = pmDrawn(); return S.pumpSel; }

/* ---------------- calculation ---------------- */
function pmFluid(d) {
  const si = sysFluidInfo(), T = si.T, sg = si.sg, rw = 999.97 * (1 - ((T - 3.98) ** 2 * (T + 288.9414)) / (508929.2 * (T + 68.12963))), rho = rw * sg;
  const mu = 2.414e-5 * Math.pow(10, 247.8 / (T + 273.15 - 140)) * (1 + 3 * Math.max(0, sg - 1));
  let nu = mu / rho; const ov = num(sysData().nu_mm2s); if (ov > 0) nu = ov * 1e-6;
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
  const rows = (d.curve || []).map(r => [num(r[0]), num(r[1]), num(r[2]), num(r[3])]).filter(r => r[0] !== null && r[1] !== null && r[0] >= 0).sort((a, b) => a[0] - b[0]);
  const H = polyfit2(rows.map(r => [r[0], r[1]])), er = rows.filter(r => r[2] > 0), E = polyfit2(er.map(r => [r[0], r[2]])), nr = rows.filter(r => r[3] > 0), NP = polyfit2(nr.map(r => [r[0], r[3]]));
  const Qmax = rows.length ? rows[rows.length - 1][0] : 100, mean = rows.length ? rows.reduce((a, r) => a + r[1], 0) / rows.length : 0;
  let ss = 0, st = 0; rows.forEach(r => { const y = H[0] + H[1] * r[0] + H[2] * r[0] * r[0]; ss += (r[1] - y) ** 2; st += (r[1] - mean) ** 2; });
  const hp = q => Math.max(0, H[0] + H[1] * q + H[2] * q * q), ef = q => Math.max(1, Math.min(95, E[0] + E[1] * q + E[2] * q * q));
  let bq = 0, be = -1; for (let i = 0; i <= 400; i++) { const q = Qmax * 1.1 * i / 400, e = ef(q); if (e > be && (!er.length ? false : true)) { be = e; bq = q; } }
  if (!er.length) { bq = Qmax * .75; be = 0; }
  return { rows, H, E, hp, ef, Qmax, r2: st > 0 ? 1 - ss / st : 1, bep: { q: bq, h: hp(bq), e: be }, hasEff: er.length > 0, np: q => Math.max(0.1, NP[0] + NP[1] * q + NP[2] * q * q), hasNp: nr.length >= 2 };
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
  const out = { fl, secs, fit, r, N, hsys, pump, eta, curveN, ops, Hlo, Hhi, band, xmax, ymax }; out.sc = pmSuct(d, out); return out;
}
function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p, s = m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10; return s * p; }
const pmEase = u => u * u * (3 - 2 * u);
const PM_T0 = .45;   // fraction of a changeover spent starting / stopping the pump before the check valve moves and the duty point travels
const pmMove = an => an.u < PM_T0 ? 0 : pmEase(Math.min(1, (an.u - PM_T0) / (1 - PM_T0)));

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
  niceTicks(0, fv(c.xmax), 10).forEach(vd => { const v = fin(vd); o.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="${HC.grid}"/><text x="${X(v)}" y="${m.t + ph + 16}" text-anchor="middle" fill="${HC.axis}" font-size="11">${+vd.toPrecision(5)}</text>`); });
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/>`);
  o.push(`<text transform="translate(14,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}" font-size="12">Head (m)</text><text x="${m.l + pw / 2}" y="${H - 8}" text-anchor="middle" fill="${HC.axis}" font-size="12">Flow (${fL()})</text>`);
  const pts = (fn, q1) => { const a = []; for (let i = 0; i <= 90; i++) { const q = q1 * i / 90; a.push(`${X(q).toFixed(1)},${Y(fn(q)).toFixed(1)}`); } return a; };
  // system curve(s)
  if (c.band) o.push(`<polygon points="${[...pts(q => c.hsys(q, c.Hhi).h, c.xmax), ...pts(q => c.hsys(q, c.Hlo).h, c.xmax).reverse()].join(' ')}" fill="#c62828" opacity=".1"/>`);
  o.push(`<polyline points="${pts(q => c.hsys(q, c.Hlo).h, c.xmax).join(' ')}" fill="none" stroke="#c62828" stroke-width="3.2"/>`);
  if (c.band) o.push(`<polyline points="${pts(q => c.hsys(q, c.Hhi).h, c.xmax).join(' ')}" fill="none" stroke="#c62828" stroke-width="2.4" stroke-dasharray="7 4"/>`);
  // pump curves: every installed count stays on the graph; running ones are bold
  for (let n = 1; n <= c.N; n++) {
    if (lv[n - 1] < .02) continue;      // only the curves for the pumps now running are drawn
    const q1 = Math.min(c.xmax, n * c.r * c.fit.Qmax), v = lv[n - 1], col = PM_COL[n - 1], opn = c.ops.lo[n - 1], qr = opn.none ? 0 : Math.min(q1, opn.Q), ptsR = (fn, qa, qb) => { const a = []; for (let i = 0; i <= 70; i++) { const q = qa + (qb - qa) * i / 70; a.push(`${X(q).toFixed(1)},${Y(fn(q)).toFixed(1)}`); } return a; };
    if (qr > 0) o.push(`<polyline points="${ptsR(q => c.curveN(n, q), 0, qr).join(' ')}" fill="none" stroke="${col}" stroke-width="${(1.6 + 1.5 * v).toFixed(2)}" opacity="${(.32 + .68 * v).toFixed(2)}"/>`);
    if (q1 > qr) o.push(`<polyline points="${ptsR(q => c.curveN(n, q), qr, q1).join(' ')}" fill="none" stroke="#a7afbf" stroke-width="1.6" stroke-dasharray="4 4" opacity="${(.3 + .6 * v).toFixed(2)}"/>`);
    const ex = X(q1), ey = Y(c.curveN(n, q1)); const nr = ex > W - m.r - 60; o.push(`<text x="${nr ? ex - 4 : ex + 4}" y="${Math.min(m.t + ph - 4, ey - 6)}" text-anchor="${nr ? 'end' : 'start'}" font-size="10.5" font-weight="700" fill="${col}" opacity="${(.45 + .55 * v).toFixed(2)}">${esc(pmTagN(n))}</text>`);
  }
  // duty point of each pump count: only the one now running is coloured; earlier ones turn grey once the flow has moved past them
  const cur = c.ops.lo, an0 = PM.anim, now = an0 ? (an0.u < PM_T0 ? an0.a : an0.b) : Math.min(PM.n, c.N);
  for (let n = 1; n <= c.N; n++) { const p = cur[n - 1]; if (p.none || n > Math.max(now, an0 ? Math.max(an0.a, an0.b) : 0) || (n > now && !(an0 && lv[n - 1] > .05 && an0.b > an0.a))) continue; const cx = X(p.Q), cy = Y(p.H), live = n === now;
    if (n > now) continue;
    o.push(`<circle cx="${cx}" cy="${cy}" r="${live ? 5.5 : 4}" fill="${live ? PM_COL[n - 1] : '#b5bccb'}" stroke="#fff" stroke-width="1.5"/>`);
    if (!live) o.push(`<text x="${cx + 7}" y="${cy + 16}" font-size="9.5" fill="#d97706" font-weight="700">pump ${n + 1} starts here</text>`);
    if (c.band) { const q = c.ops.hi[n - 1]; if (!q.none) o.push(`<circle cx="${X(q.Q)}" cy="${Y(q.H)}" r="3.5" fill="#fff" stroke="${live ? PM_COL[n - 1] : '#b5bccb'}" stroke-width="2"/>`); } }
  // current / moving duty point
  const an = PM.anim; let Q, Hn, lab;
  if (an) { const A = cur[an.a - 1], B = cur[an.b - 1], e = pmMove(an); Q = A.Q + (B.Q - A.Q) * e; Hn = c.hsys(Q, c.Hlo).h; lab = an.u < PM_T0 ? `${an.a} pump${an.a > 1 ? 's' : ''} running` : `${(an.a + (an.b - an.a) * e).toFixed(1)} pumps`; }
  else { const p = cur[Math.min(PM.n, c.N) - 1]; Q = p.Q; Hn = p.H; lab = pmTagN(PM.n); }
  if (Q > 0) { const cx = X(Q), cy = Y(Hn), bx = Math.min(W - m.r - 150, Math.max(m.l + 4, cx + 14)), by = Math.max(m.t + 6, cy - 46);
    o.push(`<line x1="${cx}" y1="${cy}" x2="${cx}" y2="${m.t + ph}" stroke="#14213d" stroke-dasharray="3 3"/><line x1="${cx}" y1="${cy}" x2="${m.l}" y2="${cy}" stroke="#14213d" stroke-dasharray="3 3"/><circle cx="${cx}" cy="${cy}" r="8" fill="none" stroke="#14213d" stroke-width="2.4"/><circle cx="${cx}" cy="${cy}" r="3.4" fill="#14213d"/>`);
    o.push(`<rect x="${bx}" y="${by}" width="150" height="38" rx="6" fill="#fff" stroke="#14213d" opacity=".95"/><text x="${bx + 8}" y="${by + 15}" font-size="11.5" font-weight="700" fill="#14213d">${lab}</text><text x="${bx + 8}" y="${by + 30}" font-size="11" fill="#14213d">${fr(Q, 1)} ${fL()}  at  ${Hn.toFixed(1)} m</text>`); }
  if (an && an.a !== an.b) { const up = an.b > an.a, A = cur[an.a - 1], B = cur[an.b - 1], pn = up ? an.b : an.a, ph0 = an.u < PM_T0, sp = Math.round(100 * Math.min(1, an.u / (PM_T0 * .8)));
    const ttl = up ? (ph0 ? `PUMP ${pn} STARTING` : `PUMP ${pn} ONLINE`) : (ph0 ? `PUMP ${pn} STOPPING` : `PUMP ${pn} OFF`), col = up ? (ph0 ? '#d97706' : '#17794a') : (ph0 ? '#c62828' : '#6b7280');
    const l1 = up ? (ph0 ? `speed ${sp}%, check valve closed` : 'check valve open, flow shared') : (ph0 ? `speed ${100 - sp}%, flow falling` : 'check valve closed'), l2 = up ? (ph0 ? `needs head above ${A.H.toFixed(1)} m` : `duty point climbing to ${fq(B.Q, 0)}`) : (ph0 ? 'others pick up the flow' : `duty point settles at ${fq(B.Q, 0)}`);
    o.push(`<rect x="${W - m.r - 262}" y="${m.t + 8}" width="254" height="58" rx="7" fill="#fff" stroke="${col}" stroke-width="2.2"/><text x="${W - m.r - 252}" y="${m.t + 27}" font-size="13" font-weight="800" fill="${col}">${ttl}</text><text x="${W - m.r - 252}" y="${m.t + 44}" font-size="11" fill="${HC.k}">${l1}</text><text x="${W - m.r - 252}" y="${m.t + 58}" font-size="11" fill="${HC.k}">${l2}</text>`);
    if (ph0) { const cx = X(A.Q), cy = Y(A.H); o.push(`<circle cx="${cx}" cy="${cy}" r="${(13 + 5 * Math.sin(an.u * 40)).toFixed(1)}" fill="none" stroke="${col}" stroke-width="2.6" opacity=".85"/>`); } }
  // legend
  let lx = m.l; [['System curve' + (c.band ? ' (low static)' : ''), '#c62828', ''], ...(c.band ? [['System curve (high static)', '#c62828', '6 3']] : [])].forEach(([n, col, da]) => { o.push(`<line x1="${lx}" y1="22" x2="${lx + 22}" y2="22" stroke="${col}" stroke-width="3" ${da ? `stroke-dasharray="${da}"` : ''}/><text x="${lx + 27}" y="26" font-size="11.5" fill="${HC.k}">${n}</text>`); lx += 34 + n.length * 6.3; });
  o.push(`<text x="${lx + 8}" y="26" font-size="11.5" fill="${HC.axis}">One curve per pump running. Grey dashes = flow the pumps cannot reach (below the system curve)</text>`);
  return o.join('');
}
function pmEffSVG(c) {
  const W = 980, H = 250, m = { l: 62, r: 20, t: 30, b: 42 }, pw = W - m.l - m.r, ph = H - m.t - m.b, qmax = niceMax(c.fit.Qmax * c.r * 1.15), X = q => m.l + q / qmax * pw, Y = e => m.t + (1 - e / 100) * ph, o = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  [0, 20, 40, 60, 80, 100].forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}" font-size="11">${v}</text>`));
  niceTicks(0, fv(qmax), 8).forEach(vd => o.push(`<text x="${X(fin(vd))}" y="${m.t + ph + 16}" text-anchor="middle" fill="${HC.axis}" font-size="11">${+vd.toPrecision(5)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/><text transform="translate(14,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}" font-size="12">Efficiency (%)</text><text x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle" fill="${HC.axis}" font-size="12">Flow per pump (${fL()})</text>`);
  if (c.fit.hasEff) { const b = c.fit.bep.q * c.r; o.push(`<rect x="${X(.7 * b)}" y="${m.t}" width="${X(1.2 * b) - X(.7 * b)}" height="${ph}" fill="#17794a" opacity=".1"/><text x="${X(.7 * b) + 4}" y="${m.t + 13}" font-size="10.5" fill="#17794a">preferred range 70-120% of BEP</text>`);
    const a = []; for (let i = 0; i <= 90; i++) { const q = c.fit.Qmax * c.r * 1.08 * i / 90; a.push(`${X(q).toFixed(1)},${Y(c.eta(q)).toFixed(1)}`); } o.push(`<polyline points="${a.join(' ')}" fill="none" stroke="${HC.k}" stroke-width="2.4"/>`);
    c.fit.rows.filter(r => r[2] > 0).forEach(r => o.push(`<circle cx="${X(r[0] * c.r)}" cy="${Y(r[2])}" r="3" fill="#fff" stroke="${HC.k}" stroke-width="1.4"/>`)); }
  const lv = pmLevels(), an = PM.anim;
  const nowE = an ? (an.u < PM_T0 ? an.a : an.b) : Math.min(PM.n, c.N); for (let n = 1; n <= nowE; n++) { const p = c.ops.lo[n - 1]; if (p.none) continue; const cl = n === nowE ? PM_COL[n - 1] : '#b5bccb'; o.push(`<circle cx="${X(p.qp)}" cy="${Y(p.eta)}" r="${n === nowE ? 6 : 4}" fill="${cl}" stroke="#fff" stroke-width="1.4"/><text x="${X(p.qp)}" y="${Y(p.eta) - 9}" text-anchor="middle" font-size="10" font-weight="700" fill="${cl}">${n}</text>`); }
  if (an && c.fit.hasEff) { const A = c.ops.lo[an.a - 1], B = c.ops.lo[an.b - 1], e = pmMove(an), qp = A.qp + (B.qp - A.qp) * e; o.push(`<circle cx="${X(qp)}" cy="${Y(c.eta(qp))}" r="7" fill="none" stroke="#14213d" stroke-width="2.4"/>`); }
  o.push(`<text x="${m.l}" y="18" font-size="12" font-weight="600" fill="${HC.k}">Efficiency at the duty point of each pump count (numbers = pumps running)</text></svg>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}`;
}
function pmChangeHTML(c) {   // what happens when the next pump starts (or one stops), in numbers
  if (c.N < 2) return '';
  const an = PM.anim, a = an ? an.a : Math.max(1, Math.min(PM.n, c.N) - 1), bb = an ? an.b : Math.min(PM.n, c.N);
  if (a === bb) return `<div class="pmchg"><b>Single pump running.</b> Step to 2 pumps (the + button) or press Play to see what happens when the next pump starts.</div>`;
  const A = c.ops.lo[a - 1], B = c.ops.lo[bb - 1], Ah = c.ops.hi[a - 1], isUp = bb > a, hi = isUp ? B : A, newN = isUp ? bb : a, f = (v, k = 1) => v.toFixed(k), ff = (v, k = 1) => fr(v, k);
  if (A.none || B.none) return `<div class="pmchg"><b>No stable duty point for one of these pump counts</b> (pump head below the static head).</div>`;
  const H0 = c.r * c.r * c.fit.hp(0), Hsys = A.H, sNeeded = H0 > 0 ? Math.sqrt(Hsys / H0) * 100 : 100, can = H0 > Hsys;
  const step = isUp ? [
    `<b>1. Stable:</b> ${a} pump${a > 1 ? 's' : ''} running at <b>${ff(A.Q)} ${fL()}</b> and <b>${f(A.H)} m</b>, where the ${a}-pump curve crosses the system curve (${ff(A.qp)} ${fL()} per pump, ${A.eta.toFixed(0)}% efficient).`,
    `<b>2. Pump ${newN} starts:</b> the check valve behind it is a one-way door. The pipe is already at <b>${f(Hsys)} m</b> because the other pump${a > 1 ? 's are' : ' is'} running, and the door only opens when pump ${newN} pushes harder than that. A pump that has just started can only push a little, so the door stays <b>shut</b>. At full speed it could push ${f(H0)} m, so ${can ? `it passes ${f(Hsys)} m at about <b>${sNeeded.toFixed(0)}% speed</b> and then the door opens` : '<b style="color:#c62828">it can never beat the pipe and the door will never open</b>'}. Until then nothing flows through pump ${newN} and the duty point does not move.`,
    `<b>3. Check valve opens:</b> pump ${newN} joins. Flow now splits, and as it reaches full speed the duty point <b>climbs the system curve</b> from ${ff(A.Q)} to <b>${ff(B.Q)} ${fL()}</b> (+${ff(B.Q - A.Q)} ${fL()}) and from ${f(A.H)} to <b>${f(B.H)} m</b> (+${f(B.H - A.H)} m).`,
    `<b>4. New balance:</b> each pump now delivers ${ff(B.qp)} ${fL()} (was ${ff(A.qp)} ${fL()}), ${B.eta.toFixed(0)}% efficient, ${B.pct.toFixed(0)}% of best-efficiency flow. The ${ff(A.Q - 0)} ${fL()} duty point of the ${a}-pump curve is left behind, which is why its dot turns grey.`] : [
    `<b>1. Stable:</b> ${a} pumps at <b>${ff(A.Q)} ${fL()}</b> and <b>${f(A.H)} m</b>.`, `<b>2. Pump ${a} stops:</b> its speed ramps down; once its head falls below the system head its check valve <b>closes</b>, so no flow runs backwards.`, `<b>3. The remaining ${bb} pump${bb > 1 ? 's' : ''} pick up the flow:</b> the duty point <b>slides back down the system curve</b> to <b>${ff(B.Q)} ${fL()}</b> (${ff(B.Q - A.Q)} ${fL()}) and ${f(B.H)} m (${f(B.H - A.H)} m).`, `<b>4. New balance:</b> each running pump moves up its curve to ${ff(B.qp)} ${fL()} (${B.pct.toFixed(0)}% of best-efficiency flow, ${B.eta.toFixed(0)}% efficient), against ${ff(A.qp)} ${fL()} before.`];
  return `<div class="pmchg"><b>Changeover ${a} &rarr; ${bb} pump${bb > 1 ? 's' : ''}</b> (pump ${isUp ? newN + ' starting' : a + ' stopping'}).<ol>${step.map(x => `<li>${x}</li>`).join('')}</ol><div class="muted small">Grey dashes on a pump curve are flows that pump can never reach, because they lie below the system curve (the pump head is less than the head the pipework needs). Press <b>Play</b> in the changeover demo above to watch this happen in 3D. Starting and stopping pumps one at a time against closed check valves also limits surge: the Hydraulics tab can test a pump trip.</div></div>`;
}
function pmReadout(c) {
  const an = PM.anim, cur = c.ops.lo; let Q, n, e = 0;
  if (an) { e = pmMove(an); const A = cur[an.a - 1], B = cur[an.b - 1]; Q = A.Q + (B.Q - A.Q) * e; n = an.a + (an.b - an.a) * e; } else { const p = cur[Math.min(PM.n, c.N) - 1]; Q = p.Q; n = PM.n; }
  const H = c.hsys(Q, c.Hlo).h, qp = n > 0 ? Q / n : 0, et = c.eta(qp), P = Q > 0 ? c.fl.rho * G * (Q / 1000) * H / 1000 / (et / 100) : 0;
  return `<div class="pmkpi"><span><b>${Number.isInteger(n) ? n : n.toFixed(1)}</b><small>pumps running</small></span><span><b>${fr(Q, 1)}</b><small>${fL()} total</small></span><span><b>${H.toFixed(1)}</b><small>m head</small></span><span><b>${fr(qp, 1)}</b><small>${fL()} per pump</small></span><span><b>${c.fit.hasEff ? et.toFixed(0) : '-'}</b><small>% efficiency</small></span><span><b>${P.toFixed(0)}</b><small>kW total shaft</small></span></div>`;
}
function pmTable(c) {
  const f = (v, k) => v.toFixed(k), rows = c.ops.lo.map((p, i) => { const q = c.ops.hi[i];
    return `<tr class="${p.n === PM.n && !PM.anim ? 'on' : ''}" data-pmn="${p.n}"><td><b style="color:${PM_COL[i]}">${p.n}</b></td><td class="n">${p.none ? '-' : fr(p.Q, 1)}</td><td class="n">${p.none ? '-' : f(p.H, 1)}</td>${c.band ? `<td class="n">${q.none ? '-' : fr(q.Q, 1)}</td><td class="n">${q.none ? '-' : f(q.H, 1)}</td>` : ''}<td class="n">${p.none ? '-' : fr(p.qp, 1)}</td><td class="n">${p.none || !c.fit.hasEff ? '-' : f(p.eta, 1)}</td><td class="n">${p.none ? '-' : f(p.P, 1)}</td><td class="n">${p.none ? '-' : f(p.Ptot, 1)}</td><td class="n">${p.none ? '-' : f(p.kwh, 3)}</td><td class="n">${p.none ? '-' : f(p.V, 2)}</td><td class="${p.status === 'OK' ? '' : 'warn'}">${esc(p.status)}</td></tr>`; }).join('');
  return `<div class="tw"><table class="t"><thead><tr><th>Pumps</th><th>Flow (${fL()})</th><th>Head (m)</th>${c.band ? '<th>Flow, high static</th><th>Head, high static</th>' : ''}<th>Per pump (${fL()})</th><th>Efficiency (%)</th><th>Shaft power / pump (kW)</th><th>Total (kW)</th><th>kWh / m3</th><th>V last section (m/s)</th><th>Check</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}


/* ---------------- suction diagram ---------------- */
function pmSuctSVG(c) {
  const sc = c.sc, n = Math.max(1, Math.min(c.N, PM.n)), r = sc.rows[n - 1], W = 980, H = 330, col = r.status.startsWith('CAV') ? '#c62828' : r.ok ? '#17794a' : '#d98a00', o = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  const zmax = Math.max(sc.hi, sc.lo, sc.z) + 1.2, zmin = Math.min(sc.z, sc.lo) - 2, Y = z => 52 + (zmax - z) / (zmax - zmin) * 210, f1 = v => (+v).toFixed(1);
  const tx0 = 80, tx1 = 190, tb = Math.min(sc.lo, sc.z) - 1.6, px = 420, py = Y(sc.z);
  o.push(`<text x="20" y="22" font-size="13" font-weight="700" fill="${HC.k}">Suction side: tank to pump (levels in m RL), ${n} pump${n > 1 ? 's' : ''} running</text>`);
  o.push(`<rect x="${tx0}" y="${Y(sc.hi + .4)}" width="${tx1 - tx0}" height="${Y(tb) - Y(sc.hi + .4)}" fill="none" stroke="#14213d" stroke-width="2.4"/><rect x="${tx0 + 1.2}" y="${Y(sc.lo)}" width="${tx1 - tx0 - 2.4}" height="${Y(tb) - Y(sc.lo) - 1.2}" fill="#8ab4f0" opacity=".55"/><rect x="${tx0 + 1.2}" y="${Y(sc.hi)}" width="${tx1 - tx0 - 2.4}" height="${Y(sc.lo) - Y(sc.hi)}" fill="#cfe0fa" opacity=".6"/>`);
  o.push(`<line x1="${tx0 - 8}" y1="${Y(sc.hi)}" x2="${tx1 + 8}" y2="${Y(sc.hi)}" stroke="#1f4fd8" stroke-dasharray="5 3"/><text x="${tx1 + 12}" y="${Y(sc.hi) + 4}" font-size="11" fill="#1f4fd8">High level ${f1(sc.hi)}</text>`);
  o.push(`<line x1="${tx0 - 8}" y1="${Y(sc.lo)}" x2="${tx1 + 8}" y2="${Y(sc.lo)}" stroke="#c2410c" stroke-width="1.8"/><text x="${tx1 + 12}" y="${Y(sc.lo) + 4}" font-size="11" font-weight="700" fill="#c2410c">Low level ${f1(sc.lo)} (design case)</text>`);
  o.push(`<line x1="20" y1="${py}" x2="500" y2="${py}" stroke="#555" stroke-dasharray="7 4"/><text x="${tx1 + 12}" y="${py + 16}" font-size="11" fill="#444">Pump centreline ${f1(sc.z)}</text>`);
  const yo = Y(tb + .4), xb = 310; o.push(`<polyline points="${tx1},${yo} ${xb},${yo} ${xb},${py} ${px - 18},${py}" fill="none" stroke="#14213d" stroke-width="5" stroke-linejoin="round"/><polyline points="${tx1},${yo} ${xb},${yo} ${xb},${py} ${px - 18},${py}" fill="none" stroke="#fff" stroke-width="1.8"/>`);
  o.push(`<circle cx="${px}" cy="${py}" r="18" fill="#fff" stroke="#14213d" stroke-width="2.4"/><polygon points="${px - 7},${py - 9} ${px - 7},${py + 9} ${px + 10},${py}" fill="#14213d"/><line x1="${px + 18}" y1="${py}" x2="${px + 50}" y2="${py}" stroke="#14213d" stroke-width="5"/><text x="${px}" y="${py - 26}" text-anchor="middle" font-size="11" font-weight="700" fill="${HC.k}">PUMP</text>`);
  const dx = 52, ya = Y(sc.lo), yb = py, up = ya < yb;
  o.push(`<line x1="${dx}" y1="${ya}" x2="${dx}" y2="${yb}" stroke="${sc.lift ? '#c62828' : '#17794a'}" stroke-width="2" marker-start="url(#pa)" marker-end="url(#pa)"/><text transform="translate(${dx - 6},${(ya + yb) / 2}) rotate(-90)" text-anchor="middle" font-size="11" font-weight="700" fill="${sc.lift ? '#c62828' : '#17794a'}">${sc.lift ? 'suction lift ' : 'flooded '}${f1(Math.abs(sc.lo - sc.z))} m</text>`);
  o.push(`<defs><marker id="pa" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L6,3 L0,6 z" fill="#555"/></marker></defs>`);
  o.push(`<text x="${xb + 8}" y="${Math.max(yo, py) + 22}" font-size="11" fill="${HC.k}">suction losses ${r.hf.toFixed(2)} m &middot; ${r.V.toFixed(2)} m/s</text>`);
  // waterfall
  const wx = 520, ww = 440, steps = [['Atmos. + tank', sc.hAbs, 'up', '#3b6fd6'], ['Static (low lvl)', sc.lo - sc.z, sc.lo >= sc.z ? 'up' : 'down', '#17794a'], ['Suction losses', -r.hf, 'down', '#c2410c'], ['Vapour pressure', -sc.hPv, 'down', '#7b3fb8']];
  let cum = 0; const bars = []; steps.forEach(([nm, v, , cl]) => { const a = cum, b = cum + v; bars.push({ nm, a, b, v, cl }); cum = b; }); const top = Math.max(...bars.map(b => Math.max(b.a, b.b)), r.nr || 0, cum, 1) * 1.12, bot = Math.min(0, ...bars.map(b => Math.min(b.a, b.b)), cum);
  const WY = v => 60 + (top - v) / (top - bot) * 200, bw = 52, gap = (ww - bw * 7) / 6;
  o.push(`<line x1="${wx - 8}" y1="${WY(0)}" x2="${wx + ww}" y2="${WY(0)}" stroke="${HC.axis}"/>`);
  const col7 = [...bars.map(b => [b.nm, Math.min(b.a, b.b), Math.max(b.a, b.b), b.cl, (b.v >= 0 ? '+' : '') + b.v.toFixed(2)]), ['NPSHa', 0, cum, col, cum.toFixed(2) + ' m'], ['NPSHr', 0, r.nr || 0, '#555', r.nr === null ? 'n/a' : r.nr.toFixed(2) + ' m'], ['Margin', Math.min(cum, r.nr || cum), Math.max(cum, r.nr || cum), col, r.margin === null ? '-' : (r.margin >= 0 ? '+' : '') + r.margin.toFixed(2) + ' m']];
  col7.forEach(([nm, a, b, cl, lab], i) => { const x = wx + i * (bw + gap), y1 = WY(b), y2 = WY(a); o.push(`<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(2, y2 - y1)}" fill="${cl}" opacity="${i >= 4 ? .9 : .75}" rx="2"/><text x="${x + bw / 2}" y="${y1 - 5}" text-anchor="middle" font-size="11" font-weight="700" fill="${HC.k}">${lab}</text><text x="${x + bw / 2}" y="${WY(bot) + 15}" text-anchor="middle" font-size="9.5" fill="${HC.axis}">${nm.split(' ')[0]}</text><text x="${x + bw / 2}" y="${WY(bot) + 26}" text-anchor="middle" font-size="9.5" fill="${HC.axis}">${nm.split(' ').slice(1).join(' ')}</text>`); });
  o.push(`<text x="${wx}" y="22" font-size="13" font-weight="700" fill="${HC.k}">NPSH available vs required (m)</text><text x="${wx}" y="40" font-size="12" font-weight="700" fill="${col}">${esc(r.status)}</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}</svg>`;
}
function pmSuctTable(c) {
  const sc = c.sc, f = (v, k = 2) => v === null ? '-' : v.toFixed(k);
  return `<div class="tw"><table class="t"><thead><tr><th>Pumps</th><th>Per pump (${fL()})</th><th>Suction loss (m)</th><th>NPSHa at low level (m)</th><th>NPSHa at high level (m)</th><th>NPSHr (m)</th><th>Margin (m)</th><th>NPSHa / NPSHr</th><th>Check</th></tr></thead><tbody>${sc.rows.map((r, i) => `<tr class="${r.n === PM.n && !PM.anim ? 'on' : ''}" data-pmn="${r.n}"><td><b style="color:${PM_COL[i]}">${r.n}</b></td><td class="n">${f(r.qp, 1)}</td><td class="n">${f(r.hf)}</td><td class="n">${f(r.naLo)}</td><td class="n">${f(r.naHi)}</td><td class="n">${f(r.nr)}</td><td class="n">${f(r.margin)}</td><td class="n">${f(r.ratio)}</td><td class="${r.ok ? '' : 'warn'}">${esc(r.status)}</td></tr>`).join('')}</tbody></table></div>`;
}
function pmSuctHTML(c, d) {
  const u = d.suct, sc = c.sc, mats = Object.keys(MATH), I = (k, v, w = 70) => `<input class="in" type="number" step="any" style="width:${w}px" data-pmu="${k}" value="${esc(v ?? '')}">`, Is = (i, k, v, w = 64) => `<input class="in" type="number" step="any" style="width:${w}px" data-pmus="${i}.${k}" value="${esc(v ?? '')}">`;
  const rows = u.secs.map((x, i) => `<tr><td><input class="in" style="width:140px" data-pmus="${i}.name" value="${esc(x.name || '')}"></td><td><select class="in" style="width:auto" data-pmus="${i}.mat">${mats.map(m => `<option ${m === x.mat ? 'selected' : ''}>${m}</option>`).join('')}</select></td><td>${Is(i, 'dn', x.dn)}</td><td>${Is(i, 'pn', x.pn, 54)}</td><td>${Is(i, 'len', x.len, 74)}</td><td>${Is(i, 'k', x.k, 60)}</td><td><select class="in" style="width:auto" data-pmus="${i}.carries"><option value="all" ${x.carries !== 'each' ? 'selected' : ''}>all running pumps</option><option value="each" ${x.carries === 'each' ? 'selected' : ''}>one pump only</option></select></td><td><button class="btn sm" style="width:auto" data-pma="delsuc" data-i="${i}">x</button></td></tr>`).join('');
  return `<div class="sec"><h3>Suction side: NPSH available vs required <span class="hint">tank level to pump</span></h3>
    <p class="muted small">NPSHa = (atmospheric + tank pressure &minus; vapour pressure) / (&rho;g) + (tank level &minus; pump centreline) &minus; suction losses. NPSHr comes from the NPSHr column of the pump curve, corrected for speed. The low tank level is the design case.</p>
    <div class="hform" style="flex-wrap:wrap;gap:8px"><label>Tank low level (m RL) ${I('lvl_lo', u.lvl_lo)}</label><label>Tank high level (m RL) ${I('lvl_hi', u.lvl_hi)}</label><label>Pump centreline (m RL) ${I('pump_rl', u.pump_rl)}</label><label>Site altitude (m) ${I('alt', u.alt, 64)}</label><label>Atmospheric override (kPa abs) ${I('patm', u.patm, 74)}</label><label>Tank gauge pressure (kPa) ${I('tank_kpa', u.tank_kpa, 64)}</label><label>Required margin (m) ${I('margin', u.margin, 60)}</label></div>
    <div class="muted small">Atmospheric ${sc.patm.toFixed(1)} kPa abs &middot; vapour pressure ${sc.pv.toFixed(2)} kPa at ${c.fl.T} &deg;C (${sc.hPv.toFixed(2)} m) &middot; ${sc.lift ? '<b style="color:#c62828">pump is above the low level: suction lift</b>' : 'pump is flooded at the low level'}${c.fit.hasNp ? '' : ' &middot; <b style="color:#c2410c">no NPSHr values in the curve table: add the NPSHr column from the vendor curve</b>'}</div>
    <div class="tw"><table class="t"><thead><tr><th>Suction pipework</th><th>Material</th><th>DN</th><th>PN</th><th>Length (m)</th><th>Fittings K (incl. entry)</th><th>Carries</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><button class="btn sm" style="width:auto" data-pma="addsuc">Add suction section</button>
    <div id="pmSuctOut"><div class="chartbox">${pmSuctSVG(c)}</div>${pmSuctTable(c)}</div></div>`;
}

/* ---------------- selected pump vs alternatives ---------------- */
function pmReviewCalc(d) {
  const sel = d.pump || {}, dutyQ = num((d.suct || {}).dutyQ) || 0, req = num((d.suct || {}).margin) ?? 1;
  const cands = [{ id: '__sel', label: `${sel.vendor || ''} ${sel.model || 'Custom curve'}`.trim(), curve: d.curve, speed: d.speed, pump: sel, isSel: true, generic: String(sel.vendor) === 'Generic', kw: sel.kw }];
  PM_GENERIC.concat(pmLib()).forEach(x => { if (x.id !== sel.libId) cands.push({ id: x.id, label: `${x.vendor} ${x.model}`, curve: x.curve, speed: 100, pump: x, generic: !!x.generic, kw: x.kw }); });
  const rows = cands.map(x => {
    const dd = { ...d, curve: JSON.parse(JSON.stringify(x.curve)), speed: x.speed, pump: x.pump }; let c2; try { c2 = pmCalc(dd); } catch (e) { return null; }
    let n = Math.min(PM.n, c2.N); if (dutyQ > 0) { n = c2.N; for (let k = 1; k <= c2.N; k++) { const h = c2.ops.hi[k - 1]; if (!h.none && h.Q >= dutyQ) { n = k; break; } } }
    const hi = c2.ops.hi[n - 1], lo = c2.ops.lo[n - 1], sr = c2.sc.rows[n - 1]; if (hi.none) return { ...x, n, none: true, score: 0 };
    const P = Math.max(lo.P, hi.P), load = x.kw ? P / x.kw * 100 : null, meets = dutyQ > 0 ? hi.Q >= dutyQ : true, hasE = c2.fit.hasEff;
    const bepS = hasE ? Math.max(0, 100 - Math.abs(hi.pct - 100) * 2.5) : 50, etaS = hasE ? hi.eta : 50, npS = sr.nr === null ? 50 : sr.margin >= req ? 100 : sr.margin >= 0 ? 50 : 0, motS = load === null ? 50 : load <= 100 ? 100 : load <= 115 ? 50 : 0;
    let score = .3 * bepS + .3 * etaS + .2 * npS + .1 * (meets ? 100 : 0) + .1 * motS; if (!meets) score = Math.min(score, 40); if (sr.nr !== null && sr.margin < 0) score = Math.min(score, 35);
    return { ...x, n, Q: hi.Q, H: hi.H, qp: hi.qp, pct: hi.pct, eta: hi.eta, hasE, P, load, margin: sr.margin, hasNp: sr.nr !== null, meets, score };
  }).filter(Boolean);
  rows.sort((a, b) => b.score - a.score); const best = rows[0], sel0 = rows.find(r => r.isSel);
  const why = []; if (best && sel0 && best !== sel0) {
    if (!sel0.meets) why.push(`the selected pump does not reach the required ${fq(dutyQ, 1)} with ${d.nInst} pumps at the high static head`);
    if (sel0.hasE && (sel0.pct < 70 || sel0.pct > 120)) why.push(`the selected pump runs at ${sel0.pct.toFixed(0)}% of its best-efficiency flow (preferred 70-120%), the recommended one at ${best.pct.toFixed(0)}%`);
    if (sel0.hasE && best.hasE && best.eta - sel0.eta >= 3) why.push(`efficiency ${sel0.eta.toFixed(0)}% against ${best.eta.toFixed(0)}%`);
    if (sel0.hasNp && sel0.margin < req) why.push(`NPSH margin of the selected pump is ${sel0.margin.toFixed(1)} m (allowance ${req} m)`);
    if (sel0.load !== null && sel0.load > 100) why.push(`the selected motor is loaded to ${sel0.load.toFixed(0)}% at the worst case`);
    if (!why.length) why.push('it scores higher overall on duty match, efficiency, NPSH margin and motor loading');
  }
  return { rows, best, sel: sel0, why, dutyQ, req };
}
function pmReviewHTML(c, d) {
  const R = pmReviewCalc(d), f = (v, k = 0) => v === null || v === undefined ? '-' : v.toFixed(k), u = d.suct;
  let verdict; if (!R.sel) verdict = 'No pump selected.'; else if (R.best === R.sel) verdict = `<b style="color:#17794a">The selected pump is the best fit of the ${R.rows.length} pumps compared</b> (score ${R.sel.score.toFixed(0)}/100).`; else verdict = `<b style="color:#c2410c">A better fit exists: ${esc(R.best.label)}</b> (score ${R.best.score.toFixed(0)} against ${R.sel.score.toFixed(0)} for the selected pump), because ${R.why.join('; ')}.`;
  return `<div class="sec"><h3>Selection review: selected pump vs alternatives <span class="hint">same system, same suction</span></h3>
    <div class="hform" style="flex-wrap:wrap;gap:8px;align-items:center"><label>Required total flow at the high static head (${fL()}, blank = use ${PM.n} pump${PM.n > 1 ? 's' : ''} as set above) <input class="in" type="number" step="any" style="width:80px" data-pmu="dutyQ" value="${esc(fe(u.dutyQ))}"></label><button class="btn pri sm" style="width:auto" data-pma="ai">Ask the AI to review this selection</button></div>
    <p class="small" id="pmVerdict">${verdict}</p>${R.dutyQ ? '' : '<p class="muted small">No required flow entered, so every pump is compared at the number of pumps set above. Enter the required flow to compare them at the pump count each one needs.</p>'}
    <div class="tw"><table class="t"><thead><tr><th></th><th>Pump</th><th>Pumps needed</th><th>Flow (${fL()})</th><th>Head (m)</th><th>% of BEP flow</th><th>Efficiency (%)</th><th>Shaft kW / pump</th><th>Motor load (%)</th><th>NPSH margin (m)</th><th>Duty met</th><th>Score</th></tr></thead><tbody>${R.rows.map(r => r.none ? '' : `<tr class="${r.isSel ? 'on' : ''}"><td>${r.isSel ? 'selected' : r === R.best ? 'recommended' : ''}</td><td>${esc(r.label)}${r.generic ? ' <span class="muted small">(indicative)</span>' : ''}</td><td class="n">${r.n}</td><td class="n">${f(r.Q, 1)}</td><td class="n">${f(r.H, 1)}</td><td class="n">${r.hasE ? f(r.pct) : '-'}</td><td class="n">${r.hasE ? f(r.eta) : '-'}</td><td class="n">${f(r.P, 1)}</td><td class="n">${f(r.load)}</td><td class="n">${r.hasNp ? f(r.margin, 1) : 'n/a'}</td><td class="${r.meets ? '' : 'warn'}">${r.meets ? 'yes' : 'NO'}</td><td class="n"><b>${r.score.toFixed(0)}</b></td></tr>`).join('')}</tbody></table></div>
    <div class="muted small">Score (0-100) = 30% closeness to best-efficiency flow, 30% efficiency, 20% NPSH margin, 10% duty met, 10% motor loading. Only the pumps in the list above are compared, and the generic shapes are indicative, so this ranks what you have entered and is not a vendor selection: add the real candidate curves under "Add a vendor pump" to compare them.</div>
    <div id="pmAI" class="pmai" hidden></div></div>`;
}
function pmAIPrompt(c, d, R) {
  const pu = d.pump || {};
  return `You are a senior mechanical/hydraulic engineer reviewing a pump selection for a mining water-conveyance system in Western Australia. Review it concisely in plain text (no JSON, no markdown headings, 180 to 260 words). Cover: (1) is the selected pump suitable at the duty and operating range, (2) NPSH margin and cavitation risk, (3) parallel operation issues (curve shape, flow split, minimum flow, run-out), (4) the two or three things to confirm with the supplier. Be specific and use the numbers. State assumptions. Do not invent vendor data.
Fluid ${c.fl.T} C, density ${c.fl.rho.toFixed(0)}, viscosity ${(c.fl.nu * 1e6).toFixed(2)} cSt. Static head ${c.Hlo} to ${c.Hhi} m. Selected pump: ${pu.vendor || ''} ${pu.model || 'custom curve'}, ${pu.rpm || '?'} rpm, motor ${pu.kw || '?'} kW, ${d.nInst} installed in parallel, speed ${d.speed}%.
Suction: tank ${c.sc.lo} to ${c.sc.hi} m RL, pump ${c.sc.z} m RL, atmospheric ${c.sc.patm.toFixed(1)} kPa, vapour ${c.sc.pv.toFixed(2)} kPa, required margin ${c.sc.req} m.
Operating points by pump count (low static): ${JSON.stringify(c.ops.lo.map(o => ({ pumps: o.n, Q_Ls: +o.Q.toFixed(1), H_m: +o.H.toFixed(1), per_pump_Ls: +o.qp.toFixed(1), pct_BEP: +o.pct.toFixed(0), eff: +o.eta.toFixed(0), kW_each: +o.P.toFixed(1), note: o.status })))}
NPSH by pump count: ${JSON.stringify(c.sc.rows.map(r => ({ pumps: r.n, NPSHa: +r.naLo.toFixed(2), NPSHr: r.nr === null ? null : +r.nr.toFixed(2), margin: r.margin === null ? null : +r.margin.toFixed(2), status: r.status })))}
Rule-based comparison with other pumps in the library (score 0-100): ${JSON.stringify(R.rows.filter(r => !r.none).map(r => ({ pump: r.label, selected: !!r.isSel, indicative_generic: !!r.generic, pumps_needed: r.n, pct_BEP: r.hasE ? +r.pct.toFixed(0) : null, eff: r.hasE ? +r.eta.toFixed(0) : null, npsh_margin: r.hasNp ? +r.margin.toFixed(1) : null, duty_met: r.meets, score: +r.score.toFixed(0) })))}`;
}
async function pmAskAI(c, d) {
  const box = $('#pmAI'); if (!AI.ready()) return toast('The AI is not available here. In the Claude app it works automatically; elsewhere add an API key in Settings.');
  const R = pmReviewCalc(d); box.hidden = false; box.innerHTML = '<span class="muted">Asking the AI to review the selection...</span>';
  try { const t = await AI.text(pmAIPrompt(c, d, R)); box.innerHTML = `<b>AI review</b> <span class="muted small">(generated from the numbers above: check it against the supplier's data before relying on it)</span><div style="white-space:pre-wrap;margin-top:4px">${esc(t.trim())}</div>`; }
  catch (e) { box.innerHTML = `<span style="color:#c62828">${esc(e.message)}</span>`; }
}

/* ---------------- pane ---------------- */
function pumpRender() {
  const el = $('#pumpPane'); if (!el) return; cancelAnimationFrame(PM.raf); PM.playing = false; PM.anim = null;
  const d = pmData(); if (!d.suct) d.suct = pmSuctDefault(); pmAuto(d); const drawn = pmDrawn(); d.nInst = drawn; let c; try { c = pmCalc(d); } catch (e) { console.error(e); el.innerHTML = `<div class="banner err">Could not calculate: ${esc(e.message)}</div>`; return; } PM.calc = c; PM.n = Math.max(1, Math.min(c.N, PM.n));
  const I = (k, v, w = 80, t = 'number', extra = '') => `<input class="in" type="${t}" step="any" style="width:${w}px" data-pm="${k}" value="${esc(v ?? '')}" ${extra}>`, mats = Object.keys(MATH);
  const secRows = d.secs.map((s, i) => `<tr><td><input class="in" style="width:150px" data-pms="${i}.name" value="${esc(s.name || '')}"></td><td><select class="in" style="width:auto" data-pms="${i}.mat">${mats.map(m => `<option ${m === s.mat ? 'selected' : ''}>${m}</option>`).join('')}</select></td><td>${I(`s${i}.dn`, s.dn, 64).replace('data-pm=', 'data-pms=').replace(`s${i}.dn`, `${i}.dn`)}</td><td>${I(`s${i}.pn`, s.pn, 56).replace('data-pm=', 'data-pms=').replace(`s${i}.pn`, `${i}.pn`)}</td><td>${I(`s${i}.len`, s.len, 80).replace('data-pm=', 'data-pms=').replace(`s${i}.len`, `${i}.len`)}</td><td>${I(`s${i}.k`, s.k, 64).replace('data-pm=', 'data-pms=').replace(`s${i}.k`, `${i}.k`)}</td><td class="n">${c.secs[i] ? (c.secs[i].D * 1000).toFixed(0) : '-'}</td><td><button class="btn sm" style="width:auto" data-pma="delsec" data-i="${i}">x</button></td></tr>`).join('');
  const curRows = d.curve.map((r, i) => `<tr><td>${I(`c${i}.0`, fe(r[0]), 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.0`, `${i}.0`)}</td><td>${I(`c${i}.1`, r[1], 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.1`, `${i}.1`)}</td><td>${I(`c${i}.2`, r[2], 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.2`, `${i}.2`)}</td><td>${I(`c${i}.3`, r[3], 70).replace('data-pm=', 'data-pmc=').replace(`c${i}.3`, `${i}.3`)}</td><td><button class="btn sm" style="width:auto" data-pma="delpt" data-i="${i}">x</button></td></tr>`).join('');
  el.innerHTML = `<div class="pmpane">
    <div class="sec"><h3>Pump selection / performance <span class="hint">identical pumps in parallel, 1 to 6</span></h3>
    ${pmGroupHTML(d)}
    ${pmFlowCheckHTML(c, d)}
    <p class="muted small">System curve = static head + pipe friction (Darcy-Weisbach, Colebrook-White, viscosity from the fluid temperature) + fittings. Pump curves are fitted to the table below and combined in parallel (same head, flows add). Draft values: enter the supplier's curve and your real pipework.</p>
    <div class="pmgrid">
      <fieldset class="inl"><legend>Fluid</legend><div class="small">${esc(sysFluidInfo().preset.name || "")}, ${sysFluidInfo().T} &deg;C, ${Math.round(sysFluidInfo().sg * 1000)} kg/m&sup3;, viscosity ${(num(sysData().nu_mm2s) ?? sysNuCalc(sysFluidInfo().T, sysFluidInfo().sg)).toFixed(3)} mm&sup2;/s <span class="hint">from the System information tab</span></div></fieldset>
      <fieldset class="inl"><legend>Static head and pumps</legend><div class="hform" style="flex-wrap:wrap;gap:8px"><label>Static head, low (m) ${I('static_lo', d.static_lo, 70)}</label><label>Static head, high (m) ${I('static_hi', d.static_hi, 70)}</label><label>Residual head at delivery (m) ${I('resid', d.resid, 70)}</label><label>Pipe roughness factor ${I('rough', d.rough, 60)}</label><label>Pump speed (%) ${I('speed', d.speed, 60)}</label><label>Pumps installed <select class="in" style="width:auto" data-pm="nInst" title="Follows the pumps drawn on the P&amp;ID. Draw more pumps there to add them.">${[1, 2, 3, 4, 5, 6].map(n => `<option ${n === d.nInst ? 'selected' : ''} ${n > drawn ? 'disabled style="color:#8a93a6"' : ''}>${n}</option>`).join('')}</select></label><span class="muted small">${drawn} pump${drawn > 1 ? 's' : ''} drawn on the P&amp;ID; more are added here when you draw them.</span></div><div class="hform" style="gap:8px;flex-wrap:wrap;margin-top:6px"><label class="chk"><input type="checkbox" data-pmlink ${d.link !== false ? 'checked' : ''}> <b>Linked (automatic)</b>: this tab follows System information and the P&amp;ID (pipework, levels, pumps), and sends the pump curve, speed and pumps running to the Hydraulics tab. Untick to type everything by hand.</label><button class="btn sm" style="width:auto" data-pma="push">Apply to the P&amp;ID pumps now</button></div><div class="muted small">Different low / high static heads (tank levels) draw a band of system curves. Roughness factor 1 = design roughness; use about 2 for aged pipe.</div></fieldset>
    </div>
    <div class="pmgrid">
      <div><b class="small">Pipework in series</b><div class="tw"><table class="t"><thead><tr><th>Section</th><th>Material</th><th>DN</th><th>PN</th><th>Length (m)</th><th>Fittings K</th><th>ID (mm)</th><th></th></tr></thead><tbody>${secRows}</tbody></table></div><button class="btn sm" style="width:auto" data-pma="addsec">Add section</button> <button class="btn sm" style="width:auto" data-pma="model" title="Fill the pipework, static head, fluid and pump curve from the P&amp;ID model">Take from the P&amp;ID model</button> <button class="btn sm" style="width:auto" data-pma="reset">Reset example</button><div style="margin-top:12px">${pmInstallHTML(d)}</div>
      <div><b class="small">Pump specification and curve (per pump, at 100% speed)</b>${pmSpecHTML(d)}<b class="small">Curve table</b><div class="tw"><table class="t"><thead><tr><th>Flow (${fL()})</th><th>Head (m)</th><th>Efficiency (%)</th><th>NPSHr (m)</th><th></th></tr></thead><tbody>${curRows}</tbody></table></div><button class="btn sm" style="width:auto" data-pma="addpt">Add point</button><div class="muted small">Fit: H = ${c.fit.H[0].toFixed(2)} ${c.fit.H[1] < 0 ? '-' : '+'} ${Math.abs(c.fit.H[1]).toExponential(2)} Q ${c.fit.H[2] < 0 ? '-' : '+'} ${Math.abs(c.fit.H[2]).toExponential(2)} Q&sup2; (R&sup2; ${c.fit.r2.toFixed(4)}). Best efficiency about ${c.fit.hasEff ? fq(c.fit.bep.q, 0) : 'not given'}.</div></div>
    </div></div>
    ${pmCheckHTML(c, d)}${pmProfileHTML(c, d)}
    <div class="sec"><div class="hform" style="gap:8px;align-items:center;flex-wrap:wrap"><b>Pumps running</b><button class="btn sm" style="width:auto" data-pma="minus">&minus;</button><select class="in" style="width:auto" data-pma="seek">${[1, 2, 3, 4, 5, 6].map(k => `<option value="${k}" ${k === PM.n ? 'selected' : ''} ${k > c.N ? 'disabled style="color:#8a93a6"' : ''}>${pmSelLabel(k)}${k > c.N ? ' (not on the P&amp;ID)' : ''}</option>`).join('')}</select><button class="btn sm" style="width:auto" data-pma="plus">+</button><span id="pmN" class="mono" hidden>${PM.n}</span>
      <span style="flex:1"></span><label>Play <select class="in" style="width:auto" data-pma="mode"><option value="up" ${PM.mode === 'up' ? 'selected' : ''}>Ramp up 1 &rarr; ${c.N}</option><option value="down" ${PM.mode === 'down' ? 'selected' : ''}>Ramp down ${c.N} &rarr; 1</option><option value="updown" ${PM.mode === 'updown' ? 'selected' : ''}>Up then down</option></select></label><button class="btn pri sm" style="width:auto" id="pmPlay" data-pma="play">&#9654; Play</button><button class="btn sm" style="width:auto" data-pma="export">Download curves (Excel)</button></div>
      <div id="pmKpi">${pmReadout(c)}</div>
      <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start"><div style="flex:2 1 520px;min-width:0;overflow:hidden">
      <div class="pmwrap" id="pmWrap"><svg id="pmMain" viewBox="0 0 ${PMG.W} ${PMG.H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${pmMain(c, d)}</svg><svg id="pmOver" viewBox="0 0 ${PMG.W} ${PMG.H}" width="100%" style="position:absolute;left:0;top:0;pointer-events:none"></svg><div id="pmTip" class="pmtip" hidden></div></div>
      <div id="pmChange">${pmChangeHTML(c)}</div><div class="muted small">Hover the graph for the head of the system and of each pump curve at that flow. Dots = duty point for each number of pumps; hollow dots = high static head.</div>
      </div><div style="flex:1 1 380px;min-width:0"><div class="chartbox" id="pmEff">${pmEffSVG(c)}</div></div></div></div>
      <h4 style="margin:10px 0 4px">Operating points</h4><div id="pmTab">${pmTable(c)}</div>
      <ul class="muted small"><li>Pumps are assumed identical, same speed, and the same suction conditions. Parallel head = single-pump head at Q/n.</li><li>The preferred operating range 70-120% of best-efficiency flow is a common rule; confirm with the supplier's allowable operating region, NPSHr and minimum flow.</li><li>Check motor size at run-out and the surge / starting sequence in the Hydraulics tab.</li></ul></div>${pmRecoHTML(c, d)}</div>`;
  pumpBind(c); pmProfileBind(c, d);
}
function npshRender() {
  const el = $('#npshPane'); if (!el) return; cancelAnimationFrame(PM.raf); PM.playing = false; PM.anim = null;
  const d = pmData(); if (!d.suct) d.suct = pmSuctDefault(); let c; try { c = pmCalc(d); } catch (e) { el.innerHTML = `<div class="banner err">Could not calculate: ${esc(e.message)}</div>`; return; } PM.calc = c;
  el.innerHTML = `<div class="pmpane"><p class="muted small">Uses the pump curve, fluid and pipework from the Pump selection tab.</p>${npshAnimHTML()}${nbHTML()}${pmSuctHTML(c, d)}${pmReviewHTML(c, d)}</div>`;
  nbBind(); pumpBind(c, '#npshPane'); try { npshAnimBind(); } catch (e) { console.error(e); }
}
function pmSpecHTML(d) {
  const lib = pmLib(), pu = d.pump || {}, opt = x => `<option value="${esc(x.id)}" ${x.id === pu.libId ? 'selected' : ''}>${esc(x.vendor)} ${esc(x.model)}${x.rpm ? ' (' + x.rpm + ' rpm)' : ''}</option>`;
  const vlink = v => `<a target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(`${v} ${pu.model && !String(pu.vendor).startsWith('Generic') ? pu.model : ''} pump performance curve datasheet`)}">${esc(v)}</a>`;
  return `<div class="pmspec"><label class="small">Pump <select class="in" style="width:100%" data-pml="sel"><optgroup label="Generic shapes (indicative, not vendor data)">${PM_GENERIC.map(opt).join('')}</optgroup><optgroup label="Vendor pumps (entered or imported)">${lib.length ? lib.map(opt).join('') : '<option disabled>none saved yet</option>'}</optgroup>${pu.libId ? '' : '<option selected>Custom (edited curve table)</option>'}</select></label>
    <div class="muted small">${pu.vendor || pu.model ? `<b>${esc(pu.vendor || '')} ${esc(pu.model || '')}</b>` : 'No pump named'}${pu.rpm ? ' &middot; ' + pu.rpm + ' rpm' : ''}${pu.kw ? ' &middot; motor ' + pu.kw + ' kW' : ''}${pu.dia ? ' &middot; impeller ' + pu.dia + ' mm' : ''}${String(pu.vendor) === 'Generic' ? ' &middot; <span style="color:#c2410c">indicative shape, replace with the supplier curve</span>' : ''}${pu.note ? '<br>' + esc(pu.note) : ''}</div>
    <details style="margin:6px 0"><summary class="small"><b>Add a vendor pump / paste a curve</b></summary>
      <div class="hform" style="flex-wrap:wrap;gap:6px;margin-top:6px"><label>Vendor <input class="in" style="width:130px" list="pmVen" id="pmeV" value="${esc(String(pu.vendor).startsWith('Generic') ? '' : pu.vendor || '')}"><datalist id="pmVen">${PM_VENDORS.map(v => `<option>${esc(v)}`).join('')}</datalist></label><label>Model <input class="in" style="width:140px" id="pmeM" value="${esc(String(pu.vendor).startsWith('Generic') ? '' : pu.model || '')}"></label><label>Speed (rpm) <input class="in" type="number" style="width:70px" id="pmeR" value="${esc(pu.rpm || '')}"></label><label>Motor (kW) <input class="in" type="number" style="width:70px" id="pmeK" value="${esc(pu.kw || '')}"></label><label>Impeller (mm) <input class="in" type="number" style="width:70px" id="pmeD" value="${esc(pu.dia || '')}"></label></div>
      <div class="hform" style="flex-wrap:wrap;gap:6px;margin-top:4px"><label>Flow in <select class="in" style="width:auto" id="pmeFU">${Object.keys(PM_FU).map(u => `<option ${(u === 'L/s' && flowUnit() === 'ls') || (u === 'm3/h' && flowUnit() === 'm3h') ? 'selected' : ''}>${u}</option>`).join('')}</select></label><label>Head in <select class="in" style="width:auto" id="pmeHU">${Object.keys(PM_HU).map(u => `<option>${u}</option>`).join('')}</select></label><label>Note (impeller trim, NPSHr...) <input class="in" style="width:200px" id="pmeN"></label></div>
      <textarea class="in" id="pmeT" rows="6" style="width:100%;margin-top:4px" placeholder="Paste the points from the vendor curve, one per line:&#10;flow, head, efficiency, NPSHr (last two optional)&#10;0, 62, 0, 2&#10;20, 60, 45, 2.2&#10;40, 57, 65, 2.8"></textarea>
      <div class="hform" style="gap:6px;margin-top:4px;flex-wrap:wrap"><button class="btn pri sm" style="width:auto" data-pma="libsave">Use and save to library</button><input type="file" id="pmeF" accept=".csv,.txt" style="font-size:12px"><button class="btn sm" style="width:auto" data-pma="libdel">Delete selected from library</button></div>
      <div class="muted small">Leave the text box empty to save the current curve table under this name. Vendors do not publish open data feeds, so look the curve up and paste it here: ${PM_VENDORS.map(vlink).join(' &middot; ')} (opens a search for the pump model). Saved pumps stay in this browser and in the project file.</div></details></div>`;
}
function pumpBind(c, root) {
  const el = $(root || '#pumpPane'), d = pmData();
  const commit = () => { touch(); if (d.link !== false) pmPush(true); };
  el.onchange = ev => { const t = ev.target;
    if (t.dataset.pm) { const k = t.dataset.pm; d[k] = (k === 'nInst') ? +t.value : (k === 'visc_cst' ? t.value : (t.value === '' ? '' : +t.value)); if (k === 'nInst') PM.n = Math.min(PM.n, d.nInst); commit(); }
    else if (t.dataset.pmlink !== undefined) { d.link = t.checked; if (d.link) { d._sig = null; pmFromModel(true); pmPush(true); } touch(); pumpRender(); }
    else if (t.dataset.pmgroup !== undefined) { d.group = t.value; PM.n = 1; d._sig = null; pmFromModel(true); touch(); pumpRender(); }
    else if (t.dataset.pmu) { const k = t.dataset.pmu; d.suct[k] = (t.value === '' ? '' : (k === 'dutyQ' ? +(+fin(t.value)).toFixed(6) : +t.value)); commit(); }
    else if (t.dataset.pmus) { const [i, k] = t.dataset.pmus.split('.'); d.suct.secs[+i][k] = (k === 'name' || k === 'mat' || k === 'carries') ? t.value : +t.value; commit(); }
    else if (t.dataset.pms) { const [i, k] = t.dataset.pms.split('.'); d.secs[+i][k] = (k === 'name' || k === 'mat') ? t.value : +t.value; commit(); }
    else if (t.dataset.pmc) { const [i, k] = t.dataset.pmc.split('.'); d.curve[+i][+k] = t.value === '' ? '' : (k === '0' ? +(+fin(t.value)).toFixed(6) : +t.value); if (d.pump) d.pump.libId = ''; d.src = 'vendor'; commit(); }
    else if (t.dataset.pml === 'sel') { const x = PM_GENERIC.concat(pmLib()).find(y => y.id === t.value); if (x) { d.src = 'vendor'; d.curve = JSON.parse(JSON.stringify(x.curve)); d.pump = { libId: x.id, vendor: x.vendor, model: x.model, rpm: x.rpm, kw: x.kw, dia: x.dia, note: x.note || '' }; d.speed = 100; d.src = 'library'; commit(); } }
    else if (t.id === 'pmeF' && t.files[0]) { const fr = new FileReader(); fr.onload = () => { $('#pmeT').value = fr.result; toast('File read. Check the flow and head units, then press Use and save.'); }; fr.readAsText(t.files[0]); }
    else if (t.dataset.pma === 'mode') PM.mode = t.value; };
  el.oninput = ev => { if (ev.target.dataset.pma === 'seek') { PM.n = +ev.target.value; pmRedraw(); } };
  el.onclick = ev => { const b = ev.target.closest('[data-pma]'); if (!b) { const tr = ev.target.closest('tr[data-pmn]'); if (tr) { PM.n = +tr.dataset.pmn; pmRedraw(); const s = $('[data-pma=seek]', el); if (s) s.value = PM.n; } return; } const a = b.dataset.pma, i = +b.dataset.i;
    if (a === 'addsec') { d.secs.push({ name: 'Section ' + (d.secs.length + 1), mat: S.defaults.material || 'PE100', dn: num(S.defaults.dn) || 300, pn: num(S.defaults.pressure_class) || 16, len: 100, k: 0 }); commit(); }
    else if (a === 'addsuc') { d.suct.secs.push({ name: 'Section ' + (d.suct.secs.length + 1), mat: S.defaults.material || 'carbon_steel_unlined', dn: num(S.defaults.dn) || 300, pn: num(S.defaults.pressure_class) || 16, len: 10, k: 1, carries: 'all' }); commit(); }
    else if (a === 'delsuc') { d.suct.secs.splice(i, 1); commit(); }
    else if (a === 'ai') pmAskAI(c, d);
    else if (a === 'delsec') { d.secs.splice(i, 1); commit(); }
    else if (a === 'addpt') { const l = d.curve[d.curve.length - 1] || [0, 0, 0]; d.curve.push([+(l[0] + 20).toFixed(0), Math.max(0, l[1] - 10), Math.max(0, l[2] - 10), l[3] ? +(l[3] * 1.2).toFixed(1) : '']); commit(); }
    else if (a === 'delpt') { d.curve.splice(i, 1); commit(); }
    else if (a === 'reset') { S.pumpSel = pmDefault(); PM.n = 1; commit(); }
    else if (a === 'trans') { busyRun('Running the transient cases (start-up, power failure, check-valve closing)', () => pmTransient(d)).then(() => pumpRender()); }
    else if (a === 'model') { d._sig = null; if (d.src === 'vendor') d.src = 'model'; pmFromModel(); commit(); }
    else if (a === 'libsave') { const v = id => ($('#' + id) || {}).value || '', vendor = v('pmeV').trim(), model = v('pmeM').trim(); if (!vendor || !model) return toast('Enter the vendor and the pump model.');
      const rows = v('pmeT').trim() ? pmParseCurve(v('pmeT'), v('pmeFU'), v('pmeHU')) : d.curve.map(r => [num(r[0]), num(r[1]), num(r[2]) || 0, num(r[3]) || 0]).filter(r => r[0] !== null && r[1] !== null);
      if (rows.length < 3) return toast('Need at least 3 flow / head points.'); const id = 'v-' + (vendor + '-' + model).toLowerCase().replace(/[^a-z0-9]+/g, '-'), x = { id, vendor, model, rpm: num(v('pmeR')) || 0, kw: num(v('pmeK')) || 0, dia: num(v('pmeD')) || 0, note: v('pmeN'), curve: rows };
      const L = pmLib(), k = L.findIndex(y => y.id === id); if (k >= 0) L[k] = x; else L.push(x); pmLibSave(); d.src = 'vendor'; d.curve = JSON.parse(JSON.stringify(rows)); d.pump = { libId: id, vendor, model, rpm: x.rpm, kw: x.kw, dia: x.dia, note: x.note }; d.speed = 100; d.src = 'vendor'; commit(); toast(`Saved ${vendor} ${model} (${rows.length} points) and selected it.`); }
    else if (a === 'libdel') { const id = d.pump && d.pump.libId, L = pmLib(), k = L.findIndex(y => y.id === id); if (k < 0) return toast('Select a saved vendor pump first (generic shapes cannot be deleted).'); L.splice(k, 1); pmLibSave(); d.pump = { libId: '', vendor: '', model: '', rpm: 0, kw: 0, dia: 0, note: '' }; commit(); }
    else if (a === 'push') { pmPush(); }
    else if (a === 'minus') { PM.n = Math.max(1, PM.n - 1); pmRedraw(); pmSync(); }
    else if (a === 'plus') { PM.n = Math.min(c.N, PM.n + 1); pmRedraw(); pmSync(); }
    else if (a === 'play') pmPlay(c);
    else if (a === 'export') pmExport(c); };
  const wrap = $('#pmWrap'), over = $('#pmOver'), tip = $('#pmTip');
  if (wrap) wrap.onmousemove = ev => { const r = wrap.getBoundingClientRect(), sx = PMG.W / r.width, x = (ev.clientX - r.left) * sx, y = (ev.clientY - r.top) * sx, m = PMG.m, pw = PMG.W - m.l - m.r;
    if (x < m.l || x > PMG.W - m.r || y < m.t || y > PMG.H - m.b) { over.innerHTML = ''; tip.hidden = true; return; }
    const Q = (x - m.l) / pw * c.xmax, o = [`<line x1="${x}" y1="${m.t}" x2="${x}" y2="${PMG.H - m.b}" stroke="#14213d" stroke-dasharray="4 3"/>`], rows = [], lv = pmLevels();
    const hs = c.hsys(Q, c.Hlo).h; o.push(`<circle cx="${x}" cy="${pmY(c, hs)}" r="4.5" fill="#c62828" stroke="#fff" stroke-width="1.5"/>`); rows.push(`<tr><td style="color:#c62828">System${c.band ? ' (low static)' : ''}</td><td class="n">${hs.toFixed(1)} m</td></tr>`);
    if (c.band) rows.push(`<tr><td style="color:#c62828">System (high static)</td><td class="n">${c.hsys(Q, c.Hhi).h.toFixed(1)} m</td></tr>`);
    for (let n = 1; n <= c.N; n++) { if (lv[n - 1] < .02 || Q > n * c.r * c.fit.Qmax) continue; const h = c.curveN(n, Q); o.push(`<circle cx="${x}" cy="${pmY(c, h)}" r="3.8" fill="${PM_COL[n - 1]}" stroke="#fff" stroke-width="1.2" opacity="${lv[n - 1] > .5 ? 1 : .5}"/>`); rows.push(`<tr style="opacity:${lv[n - 1] > .5 ? 1 : .55}"><td style="color:${PM_COL[n - 1]}">${n} pump${n > 1 ? 's' : ''}</td><td class="n">${h.toFixed(1)} m${c.fit.hasEff ? ` &middot; ${c.eta(Q / n).toFixed(0)}% eff` : ''}</td></tr>`); }
    let near = null, nd = 18 * sx; c.ops.lo.forEach(p => { if (p.none) return; const dd = Math.hypot(pmX(c, p.Q) - x, pmY(c, p.H) - y); if (dd < nd) { nd = dd; near = p; } });
    let head = `<b>Flow ${fq(Q, 1)}</b>`; if (near) { head += `<div class="pmnear"><b>${esc(pmTagN(near.n))} duty point</b><br>${fq(near.Q, 1)} at ${near.H.toFixed(1)} m<br>${fq(near.qp, 1)} per pump, ${near.eta.toFixed(0)}% eff, ${near.P.toFixed(0)} kW each<br>${near.pct ? near.pct.toFixed(0) + '% of BEP flow<br>' : ''}${esc(near.status)}</div>`; o.push(`<circle cx="${pmX(c, near.Q)}" cy="${pmY(c, near.H)}" r="10" fill="none" stroke="#14213d" stroke-width="2"/>`); }
    over.innerHTML = o.join(''); tip.innerHTML = head + `<table>${rows.join('')}</table>`; tip.hidden = false; const tw = tip.offsetWidth, left = (ev.clientX - r.left) + 16 + tw > r.width ? (ev.clientX - r.left) - tw - 16 : (ev.clientX - r.left) + 16; tip.style.left = left + 'px'; tip.style.top = Math.max(0, Math.min(r.height - tip.offsetHeight, (ev.clientY - r.top) - 20)) + 'px'; };
  if (wrap) wrap.onmouseleave = () => { over.innerHTML = ''; tip.hidden = true; };
}
function pmSync() { const s = $('[data-pma=seek]'), n = $('#pmN'); if (s) s.value = PM.n; if (n) n.textContent = PM.n; }
function pmRedraw() {
  const c = PM.calc, d = pmData(); if (!c || !$('#pmMain')) return;
  $('#pmMain').innerHTML = pmMain(c, d); $('#pmEff').innerHTML = pmEffSVG(c); $('#pmKpi').innerHTML = pmReadout(c); if ($('#pmChange')) $('#pmChange').innerHTML = pmChangeHTML(c); $('#pmTab').innerHTML = pmTable(c); pmP3Upd(c); if ($('#pmSuctOut')) $('#pmSuctOut').innerHTML = `<div class="chartbox">${pmSuctSVG(c)}</div>${pmSuctTable(c)}`; pmSync();
}
function pmPlay(c) {
  const btn = $('#pmPlay'); if (PM.playing) { PM.playing = false; cancelAnimationFrame(PM.raf); PM.anim = null; btn.innerHTML = '&#9654; Play'; pmRedraw(); return; }
  const N = c.N, up = Array.from({ length: N }, (_, i) => i + 1), seq = PM.mode === 'down' ? up.slice().reverse() : PM.mode === 'updown' ? up.concat(up.slice(0, -1).reverse()) : up;
  if (seq.length < 2) { toast('Install more than one pump to see the changeover.'); return; }
  const hold = 1000, trans = 2800, seg = trans + hold, total = hold + (seq.length - 1) * seg; PM.playing = true; btn.innerHTML = '&#10074;&#10074; Pause'; PM.n = seq[0]; PM.anim = null; const t0 = performance.now();
  const tick = now => { if (!PM.playing) return; const el = now - t0;
    if (el >= total) { PM.playing = false; PM.anim = null; PM.n = seq[seq.length - 1]; btn.innerHTML = '&#9654; Play'; pmRedraw(); return; }
    if (el < hold) { PM.anim = null; PM.n = seq[0]; }
    else { const k = Math.floor((el - hold) / seg), q = (el - hold) - k * seg, a = seq[k], b = seq[k + 1]; if (q < trans) { PM.anim = { a, b, u: q / trans }; PM.n = PM.anim.u > .5 ? b : a; } else { PM.anim = null; PM.n = b; } }
    pmRedraw(); PM.raf = requestAnimationFrame(tick); };
  PM.raf = requestAnimationFrame(tick);
}
function pmPush(quiet) {   // pump tab -> P&ID pumps (so the Hydraulics steady state follows these inputs)
  const d = pmData(), pumps = pmGroupPumps(d); if (!pumps.length) { if (!quiet) toast('No pump in the P&ID model.'); return; }
  let f; try { f = pmFit(d); } catch (e) { return; } if (!f.rows.length) return;
  const pu = d.pump || {}, n = Math.max(1, Math.min(+d.nInst || pumps.length, pumps.length)); let q = f.bep.q > 0 ? f.bep.q : f.Qmax * .75;
  try { const c0 = pmCalc(d), op = c0.ops.lo[n - 1]; if (op && !op.none && op.qp > 0) q = op.qp; } catch (e) { /* keep the BEP flow */ }   // the P&ID pumps take the flow the pump meets on the system curve, so both tabs agree
  pumps.forEach((e, i) => { e.shutoff_head_m = +f.hp(0).toFixed(1); e.duty_flow_ls = +q.toFixed(1); e.duty_head_m = +f.hp(q).toFixed(1); if (f.hasEff && f.bep.e > 0) e.efficiency_pct = +f.bep.e.toFixed(0); if (num(pu.rpm)) e.speed_rpm = +pu.rpm; if (num(pu.kw)) e.power_kw = +pu.kw; e.speed_pct = num(d.speed) || 100; HYD.p.off[e.id] = i >= n; });
  touch(); try { if (HYD.last) { hydDo(HYD.p.scenario); } } catch (e) { /* results stay flagged out of date */ }
  if (!quiet) toast(`Pump data, ${d.speed || 100}% speed and ${n} running pump(s) applied to the P&ID pumps; the Hydraulics results were refreshed.`);
}
function pmFromModel(quiet) {
  const d = pmData(); let net; try { net = hydBuild(); } catch (e) { if (!quiet) toast('Could not read the model: ' + e.message); return; }
  const grp = pmGroup(d), gp = grp ? grp.pumps : S.elements.filter(e => e.type === 'pump'); d.group = grp ? grp.key : '';
  const path = grp && grp.route ? pmUp(gp[0]).concat(grp.route.lines).map(l => l.id) : hydMainPath(net, true); if (!path.length) { if (!quiet) toast('No path from the pumps to a destination in the model yet.'); return; }
  const secs = []; let Ks = 0; path.forEach(id => { const l = S.lines.find(x => x.id === id), to = net.elems && net.elems[l.to]; secs.push({ name: l.id, mat: lget(l, 'material') || 'PE100', dn: num(lget(l, 'dn')) || 100, pn: num(lget(l, 'pressure_class')) || 16, len: num(lget(l, 'length_m')) || 10, k: 0 }); const from = net.elems && net.elems[l.from]; const k = (from && from.K) || 0; if (k) secs[secs.length - 1].k += k; if (!from && E(l.from) && E(l.from).type === 'tee') secs[secs.length - 1].k += .3; });
  const lastL = S.lines.find(x => x.id === path[path.length - 1]); const lastEl = net.elems && net.elems[lastL.to]; if (lastEl && lastEl.K) secs[secs.length - 1].k += lastEl.K;
  // merge consecutive sections with the same material and DN
  const merged = []; secs.forEach(s => { const p = merged[merged.length - 1]; if (p && p.mat === s.mat && p.dn === s.dn && p.pn === s.pn) { p.len += s.len; p.k += s.k; p.name = p.name.split('..')[0] + '..' + s.name; } else merged.push({ ...s }); });
  merged.forEach(s => { s.len = +s.len.toFixed(1); s.k = +s.k.toFixed(2); }); d.secs = merged;
  const fp = fluidProps(S.lines.find(x => x.id === path[0])); d.temp = fp.T; d.sg = fp.sg; d.visc_cst = '';
  try { const sinkE = lastEl ? E(lastL.to) : null, b = sinkE && sinkE.type === 'tank' ? tankGeom(sinkE, 'dst') : null, hs0 = lgSuct(net, gp[0]); let sLo = hs0, sHi = hs0;
    const up = (id, dd) => { if (dd > 8) return null; for (const l of ins(id)) { const e = E(l.from); if (!e) continue; if (e.type === 'tank') return e; const r = up(e.id, dd + 1); if (r) return r; } return null; }, srcT = up(gp[0].id, 0); if (srcT) { const a = tankGeom(srcT, 'src'); sLo = a.base + a.minL; sHi = a.base + a.maxL; }
    const dst = b ? [b.base + b.minL, b.base + b.maxL] : [num(elevOf(sinkE)) ?? 0, num(elevOf(sinkE)) ?? 0];
    d.static_lo = +(dst[0] - sHi).toFixed(1); d.static_hi = +(dst[1] - sLo).toFixed(1); if (d.static_lo > d.static_hi) [d.static_lo, d.static_hi] = [d.static_hi, d.static_lo]; } catch (e) { /* keep */ }
  let desg = null; try { if (num(sysData().flow_ls) > 0) { desg = hydDesign(); if (desg.err) { if (!quiet) toast(desg.err); desg = null; } else hydApplyDesign(desg); } } catch (e) { desg = null; }   // design flow from System information sets the pump duty
  const pe = gp[0];
  if (pe && d.src !== 'vendor') { const Qd = num(pe.duty_flow_ls) || 25, Hd = num(pe.duty_head_m) || 50, Hs = num(pe.shutoff_head_m) ?? 1.25 * Hd, eta = num(pe.efficiency_pct) ?? 75, kp = (Hs - Hd) / (Qd * Qd), fx = [0, .25, .5, .75, 1, 1.25, 1.5], ef = [0, .55, .8, .95, 1, .93, .78];
    d.curve = fx.map((f, i) => [+(Qd * f).toFixed(1), +Math.max(0, Hs - kp * Qd * Qd * f * f).toFixed(1), +(eta * ef[i]).toFixed(0)]); }
  try { const u = d.suct || (d.suct = pmSuctDefault()), pe2 = gp[0], f0 = E(S.lines.find(x => x.id === path[0]).from); if (f0 && f0.type === 'tank') { const a = tankGeom(f0, 'src'); u.lvl_lo = +(a.base + a.minL).toFixed(2); u.lvl_hi = +(a.base + a.maxL).toFixed(2); } if (pe2 && num(elevOf(pe2)) !== null) u.pump_rl = +num(elevOf(pe2)).toFixed(2); } catch (e) { /* keep suction defaults */ }
  try { const ps = gp; if (ps.length) { d.nInst = Math.max(1, Math.min(6, ps.length)); d.speed = num(ps[0].speed_pct) || 100; PM.n = Math.max(1, Math.min(d.nInst, ps.filter(e => !HYD.p.off[e.id]).length || ps.length)); } } catch (e) { /* keep */ }
  d.designQ = null; if (desg) { const gi = new Set(gp.map(e => e.id)); let Qg = desg.pumps.filter(x => gi.has(x.id)).reduce((a, x) => a + x.Q, 0); if (!(Qg > 0)) Qg = num(sysData().flow_ls) * gp.length / Math.max(1, desg.pumps.length); d.designQ = +Qg.toFixed(2); }
  if (desg) { try { d.resid = 0; const Qd = d.designQ, c0 = pmCalc(d); d.static_lo = d.static_hi = +(desg.Hreq - c0.hsys(Qd, 0).h).toFixed(2); } catch (e) { /* keep */ } }   // system curve passes through the hydraulic duty point (back pressure included)
  if (d.src !== 'vendor') d.src = 'model'; if (!quiet) toast('Filled from the P&ID model. Check the static head, K values and replace the pump curve with the supplier\'s.');
}
function pmExport(c) {
  const wb = XLSX.utils.book_new(), add = (n, rows) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map(() => ({ wch: 16 })); XLSX.utils.book_append_sheet(wb, ws, n); };
  add('Operating points', [['Pumps', 'Flow (' + fL() + ')', 'Head (m)', 'Per pump (' + fL() + ')', 'Efficiency (%)', 'Shaft kW / pump', 'Total kW', 'kWh/m3', 'Check'], ...c.ops.lo.map(p => [p.n, +fr(p.Q, 2), +p.H.toFixed(2), +fr(p.qp, 2), +p.eta.toFixed(1), +p.P.toFixed(1), +p.Ptot.toFixed(1), +p.kwh.toFixed(3), p.status])]);
  const q = []; for (let i = 0; i <= 60; i++) q.push(c.xmax * i / 60);
  add('Curves', [['Flow (' + fL() + ')', 'System low static (m)', 'System high static (m)', ...Array.from({ length: c.N }, (_, i) => `${i + 1} pump(s) (m)`)], ...q.map(Q => [+fr(Q, 2), +c.hsys(Q, c.Hlo).h.toFixed(2), +c.hsys(Q, c.Hhi).h.toFixed(2), ...Array.from({ length: c.N }, (_, i) => Q <= (i + 1) * c.r * c.fit.Qmax ? +c.curveN(i + 1, Q).toFixed(2) : '')])]);
  const d = pmData(); add('Inputs', [['Item', 'Value'], ['Pump', `${(d.pump || {}).vendor || ''} ${(d.pump || {}).model || ''} ${(d.pump || {}).rpm || ''} rpm ${(d.pump || {}).kw || ''} kW`.trim()], ['Temperature (C)', d.temp], ['Specific gravity', d.sg], ['Kinematic viscosity (cSt)', +(c.fl.nu * 1e6).toFixed(3)], ['Static head low / high (m)', `${d.static_lo} / ${d.static_hi}`], ['Residual head (m)', d.resid], ['Roughness factor', d.rough], ['Speed (%)', d.speed], [], ['Section', 'Material', 'DN', 'Length (m)', 'K'], ...d.secs.map(s => [s.name, s.mat, s.dn, s.len, s.k]), [], ['Pump curve flow', 'Head', 'Efficiency'], ...d.curve]);
  saveFile(`${S.project.drawing_no}_pump_curves.xlsx`, XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

function pmSig() { try { return JSON.stringify([S.elements, S.lines, sysData().flow_ls, S.defaults]); } catch (e) { return ''; } }
function pmAuto(d) {   // linked: the tab follows the P&ID and System information whenever they change
  if (d.link === false) return; const sg = pmSig(); if (d._sig === sg) return;
  try { pmFromModel(true); } catch (e) { console.error(e); } d._sig = pmSig();
}
function pmGroupHTML(d) {
  const gs = pmGroups(), g = pmGroup(d); if (!g) return '<div class="banner err">There is no pump in the P&amp;ID yet.</div>';
  const others = gs.filter(x => x !== g), f1 = v => (v === null || v === undefined || v === '' ? '?' : (+v).toFixed(1));
  const rows = g.pumps.map(e => `<tr><td><b>${esc(e.id)}</b></td><td>${esc([e.subtype, e.pump_type].filter(Boolean).join(' / ') || 'pump')}</td><td class="n">${f1(num(e.duty_flow_ls))}</td><td class="n">${f1(num(e.duty_head_m))}</td><td class="n">${f1(num(e.shutoff_head_m))}</td><td class="n">${f1(num(e.speed_pct))}</td><td>${HYD.p.off[e.id] ? 'standby' : 'running'}</td></tr>`).join('');
  return `<div class="sec secbox" style="margin:6px 0"><h3>Pumps and pipework from the P&amp;ID <span class="hint">${d.link !== false ? 'linked: updates when the P&amp;ID or System information changes' : 'not linked: values are typed by hand'}</span></h3>
    ${gs.length > 1 ? `<label class="small">Pump group (pumps that deliver to the same destination share one system curve) <select class="in" style="width:auto" data-pmgroup>${gs.map(x => `<option value="${esc(x.key)}" ${x === g ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>` : ''}
    <div class="tw"><table class="t"><thead><tr><th>Pump</th><th>Type</th><th>Duty flow (L/s)</th><th>Duty head (m)</th><th>Shut-off head (m)</th><th>Speed %</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="muted small">Pipework: ${g.route ? esc(g.route.lines.map(l => l.id).join(' > ')) + ' to ' + esc(g.route.sink.id) : 'no route found yet'}. Curve: ${d.src === 'vendor' ? 'the supplier / library curve chosen below, sent to these P&amp;ID pumps' : 'built from the P&amp;ID pump data (shut-off head, duty flow and head); choose a real pump below to replace it'}. The pumps are treated as identical, in parallel. ${others.length ? 'Not in this group: ' + others.map(x => esc(x.label)).join('; ') + ' (see the group selector).' : ''}</p></div>`;
}
function pmFlowCheckHTML(c, d) {   // the design flow, this tab's operating flow and the Hydraulics steady flow must agree
  const Qd = d.designQ > 0 && d.link !== false ? d.designQ : num(sysData().flow_ls), pumps = pmGroupPumps(d), nRun = pumps.filter(e => !HYD.p.off[e.id]).length || pumps.length || 1;
  const op = c.ops.lo[Math.max(0, Math.min(c.N, nRun) - 1)], Qp = op && !op.none ? op.Q : 0, gset = new Set(pumps.map(e => e.id));
  let Qh = null; try { const st = HYD.last && HYD.last.steady; if (st) Qh = st.elems.filter(e => e.el.run && gset.has(e.id)).reduce((a, e) => a + Math.max(0, e.Q), 0); } catch (e) { Qh = null; }
  const ok = (a, b) => a > 0 && b > 0 && Math.abs(a - b) / b < .03, rows = [[d.designQ > 0 && d.link !== false ? 'Design flow for these pumps (System information share)' : 'Design flow (System information)', Qd > 0 ? fr(Qd, 1) : 'not set'], [`This tab: ${nRun} pump(s) on the system curve`, fr(Qp, 1)], ['Hydraulics tab, steady state', Qh === null ? 'run it' : fr(Qh, 1)]];
  const good = (!(Qd > 0) || ok(Qp, Qd)) && (Qh === null || ok(Qp, Qh));
  return `<div class="banner ${good ? 'ok' : 'err'}" style="margin:6px 0"><b>Flow check (${fL()}):</b> ${rows.map(r => `${esc(r[0])}: <b>${esc(r[1])}</b>`).join(' &nbsp;|&nbsp; ')} ${good ? '&nbsp; The tabs agree.' : '<br>These differ. This tab follows the P&amp;ID and System information automatically, so the gap means the pump curve does not meet the design flow on the system curve (or the Hydraulics tab has not been run since the last change). <button class="btn sm" style="width:auto" data-pma="model">Re-fill from the P&amp;ID now</button> then press Run on the Hydraulics tab.'}</div>`;
}

function pmP3Init(c) {
  const host = $('#pm3d'); if (!host) return; PM.p3 = null;
  if (!v3Supported() || typeof p3Make !== 'function') { host.innerHTML = '<div class="hint">3D view needs WebGL, which this browser does not offer here.</div>'; return; }
  try { PM.p3 = p3Make(host, c.N, 'pm3d'); $('#pm3dLeg').innerHTML = '<div class="small" style="margin-top:6px"><b>Parts</b> (the numbers sit on the first pump; use Exploded parts to pull it apart)</div>' + vLegendHTML(PM.p3.legend); pmP3Upd(c); } catch (x) { console.error(x); host.innerHTML = '<div class="hint">3D view could not start: ' + esc(x.message) + '</div>'; }
}
function pmP3Upd(c) {
  if (!PM.p3 || !c) return; const n = Math.max(1, Math.min(c.N, PM.n)), op = c.ops.lo[n - 1]; if (!op) return;
  PM.p3.update({ n, N: c.N, qp: op.qp, qb: c.fit.bep && c.fit.bep.q > 0 ? c.fit.bep.q * c.r : op.qp, head: op.H, eta: op.eta, kw: op.P, speed: num(pmData().speed) || 100, Qt: op.Q, none: !!op.none, txt: op.none ? '' : `${fq(op.qp, 1)} per pump | ${fq(op.Q, 1)} total | ${op.H.toFixed(1)} m head | ${op.eta.toFixed(0)}% efficiency | ${op.P.toFixed(0)} kW each` });
}

/* ---- pump groups read from the P&ID: pumps that deliver to the same destination share one system curve ---- */
const PMGC = { sig: '', groups: [] };
function pmDown(pump) {   // shortest line path from a pump to the first tank (or terminal) downstream; other pumps end a branch
  const seen = new Set([pump.id]); let q = [{ id: pump.id, ls: [] }], term = null;
  while (q.length) { const nq = []; for (const n of q) for (const l of outs(n.id)) { const e = E(l.to); if (!e || seen.has(e.id)) continue; seen.add(e.id); const ls = n.ls.concat([l]); if (e.type === 'tank') return { sink: e, lines: ls }; if (e.type === 'terminal' && !term) term = { sink: e, lines: ls }; if (e.type === 'pump') continue; nq.push({ id: e.id, ls }); } q = nq; }
  return term;
}
function pmUp(pump) {   // line path from the suction tank down to the pump (first source found)
  const seen = new Set([pump.id]); let q = [{ id: pump.id, ls: [] }];
  while (q.length) { const nq = []; for (const n of q) for (const l of ins(n.id)) { const e = E(l.from); if (!e || seen.has(e.id)) continue; seen.add(e.id); const ls = [l].concat(n.ls); if (e.type === 'tank') return ls; nq.push({ id: e.id, ls }); } q = nq; }
  return [];
}
function pmGroups() {
  const sig = JSON.stringify([S.elements.map(e => e.id + e.type), S.lines.map(l => l.id + l.from + l.to)]);
  if (PMGC.sig === sig) return PMGC.groups;
  const pumps = S.elements.filter(e => e.type === 'pump'), m = new Map(), loose = [];
  pumps.forEach(p => { const r = pmDown(p); if (!r) { loose.push(p); return; } let g = m.get(r.sink.id); if (!g) { g = { key: r.sink.id, sink: r.sink, pumps: [], paths: [], route: null }; m.set(r.sink.id, g); } g.pumps.push(p); g.paths.push(r.lines); if (!g.route) g.route = { lines: r.lines, sink: r.sink }; });
  const groups = [...m.values()]; groups.forEach(g => { g.label = `${g.pumps.map(p => p.id).join(' + ')} to ${g.sink.id}`; });
  if (loose.length) groups.push({ key: 'loose', sink: null, pumps: loose, paths: [], route: null, label: `${loose.map(p => p.id).join(' + ')} (no route to a tank yet)` });
  groups.sort((a, b) => b.pumps.length - a.pumps.length);
  PMGC.sig = sig; PMGC.groups = groups; return groups;
}
function pmGroup(d) { const g = pmGroups(); return g.find(x => x.key === (d || S.pumpSel || {}).group) || g[0] || null; }
function pmGroupPumps(d) { const g = pmGroup(d); return g ? g.pumps : S.elements.filter(e => e.type === 'pump'); }
function pmDrawn() { try { return Math.max(1, Math.min(6, pmGroupPumps(S.pumpSel).length)); } catch (e) { return 1; } }
function pmTagN(n) { const ps = pmGroupPumps(S.pumpSel).map(p => p.id); if (!ps.length) return n + ' pump' + (n > 1 ? 's' : ''); return n === 1 ? ps[0] : n === 2 ? ps[0] + ' + ' + (ps[1] || '') : ps[0] + ' to ' + (ps[n - 1] || ps[ps.length - 1]); }
function pmSelLabel(k) { try { const ps = pmGroupPumps(S.pumpSel).map(p => p.id); if (ps.length >= k) return ps.slice(0, k).join(' + '); } catch (e) { /* plain labels */ } if (k === 1) return '1 pump'; const a = []; for (let i = 1; i < k; i++) a.push(i); return a.join(', ') + ' & ' + k + ' pumps'; }


/* ---------------- busy overlay (hour glass) ---------------- */
function busyRun(msg, fn, minMs = 900) {
  let o = $('#busyBox'); if (!o) { o = document.createElement('div'); o.id = 'busyBox'; document.body.appendChild(o); }
  o.innerHTML = `<div class="busycard"><div class="hg"><svg viewBox="0 0 40 56" width="46" height="64"><path d="M6 4h28M6 52h28M9 4c0 14 8 18 11 24-3 6-11 10-11 24M31 4c0 14-8 18-11 24 3 6 11 10 11 24" fill="none" stroke="#2f80ed" stroke-width="3" stroke-linecap="round"/><path class="hg-top" d="M12 8h16c-1 8-6 12-8 18-2-6-7-10-8-18z" fill="#f2b84b"/><path class="hg-bot" d="M20 34c3 5 8 7 9 16H11c1-9 6-11 9-16z" fill="#f2b84b"/></svg></div><div><b>${esc(msg)}</b><div class="small muted">Please wait while the model is solved...</div></div></div>`; o.hidden = false;
  const t0 = performance.now();
  return new Promise(res => setTimeout(() => { let out, err; try { out = fn(); } catch (e) { err = e; console.error(e); } const rest = Math.max(0, minMs - (performance.now() - t0)); setTimeout(() => { o.hidden = true; if (err) toast('Run failed: ' + err.message); res(out); }, rest); }, 60));
}

/* ---------------- installation diagram of the pump type ---------------- */
function pmInstallHTML(d) {
  const gp = pmGroupPumps(d), p0 = gp[0] || {}, bore = lgIsBore(p0), kind = bore ? 'bore' : /vertical|turbine/i.test((p0.pump_type || '') + (p0.subtype || '')) ? 'turbine' : 'centrifugal';
  const u = d.suct || {}, pu = d.pump || {}, kw = pu.kw || p0.power_kw || '?', rpm = pu.rpm || p0.speed_rpm || '?', tags = gp.map(x => x.id).join(', ');
  const T = (x, y, t, o = '') => `<text x="${x}" y="${y}" font-size="11" fill="#14213d" ${o}>${t}</text>`, B = (x, y, t) => `<g><circle cx="${x}" cy="${y}" r="9" fill="#fff" stroke="#2f80ed" stroke-width="1.5"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#2f80ed">${t}</text></g>`;
  let svg, notes;
  if (bore) {
    svg = `<svg viewBox="0 0 760 420" style="width:100%;max-width:760px;background:#fff;border:1px solid #d5dbe8;border-radius:8px" font-family="IBM Plex Sans,Arial"><rect x="0" y="120" width="760" height="300" fill="#efe6d6"/><rect x="0" y="0" width="760" height="120" fill="#f6fbff"/>
      <rect x="330" y="120" width="60" height="285" fill="#fff" stroke="#6b7280" stroke-width="3"/><rect x="333" y="230" width="54" height="172" fill="#bfe0ff"/><path d="M330 230h60" stroke="#2f80ed" stroke-width="2" stroke-dasharray="5 3"/>
      <rect x="318" y="108" width="84" height="14" fill="#6b7280"/><rect x="352" y="130" width="16" height="204" fill="#9ec7e8" stroke="#2457b5" stroke-width="2"/>
      <rect x="338" y="334" width="44" height="36" rx="6" fill="#c9a27a" stroke="#7a5a35" stroke-width="2"/><rect x="341" y="370" width="38" height="28" rx="6" fill="#4a5568"/><line x1="366" y1="130" x2="366" y2="400" stroke="#d97706" stroke-width="2" stroke-dasharray="3 3"/>
      <path d="M368 112V70H560" fill="none" stroke="#2457b5" stroke-width="10"/><path d="M368 112V70H560" fill="none" stroke="#9ec7e8" stroke-width="6"/>
      <rect x="436" y="55" width="26" height="30" fill="#fff" stroke="#0b8f9c" stroke-width="2"/><polygon points="441,60 441,80 457,70" fill="#0b8f9c"/><path d="M490 55l16 30M506 55l-16 30" stroke="#2f5cc0" stroke-width="3"/><rect x="530" y="58" width="22" height="24" rx="4" fill="#fff" stroke="#d98a00" stroke-width="2"/>
      ${B(350, 100, 1)}${B(449, 40, 2)}${B(498, 40, 3)}${B(541, 40, 4)}${B(300, 232, 5)}${B(420, 352, 6)}${B(310, 300, 7)}${B(420, 392, 8)}
      ${T(14, 20, '<tspan font-weight="700">Submersible bore pump installation</tspan>')}${T(14, 38, tags + ' (' + kw + ' kW, ' + rpm + ' rpm)', 'fill="#475569"')}${T(14, 150, 'Ground level')}${T(14, 226, 'Pumping water level')}</svg>`;
    notes = ['Wellhead plate and sanitary seal on the casing.', 'Non-return valve on the discharge: stops the rising main draining back through the pump.', 'Isolation valve on the discharge (sluice or butterfly) so the pump can be pulled.', 'Flow meter and pressure gauge on the straight pipe after the valves (5 pipe diameters straight run each side).', `Set the pump below the lowest pumping water level: keep the minimum submergence over the intake${u.req ? ' (NPSH allowance ' + u.req + ' m)' : ''}.`, 'Motor sits below the bowls (or above the intake) inside a cooling shroud: water must pass the motor, so the intake must not be inside the screen slots only.', 'Rising main (column pipe) with a cable guard and supports every pipe length; a vent / air valve at the wellhead lets the column fill and empty.', 'Do not set the intake deeper than the borehole sump allows: sand and silt below the screen damage the bowls.'];
  } else if (kind === 'turbine') {
    svg = `<svg viewBox="0 0 760 360" style="width:100%;max-width:760px;background:#fff;border:1px solid #d5dbe8;border-radius:8px" font-family="IBM Plex Sans,Arial"><rect x="0" y="230" width="360" height="130" fill="#d4ebff"/><rect x="60" y="100" width="40" height="40" fill="#4a5568"/><rect x="40" y="140" width="80" height="14" fill="#6b7280"/><rect x="72" y="154" width="16" height="190" fill="#9ec7e8" stroke="#2457b5" stroke-width="2"/><rect x="62" y="330" width="36" height="26" rx="6" fill="#c9a27a" stroke="#7a5a35" stroke-width="2"/><path d="M120 147H560" stroke="#2457b5" stroke-width="10"/><path d="M120 147H560" stroke="#9ec7e8" stroke-width="6"/><rect x="250" y="132" width="26" height="30" fill="#fff" stroke="#0b8f9c" stroke-width="2"/><polygon points="255,137 255,157 271,147" fill="#0b8f9c"/><path d="M330 132l16 30M346 132l-16 30" stroke="#2f5cc0" stroke-width="3"/>${B(80, 120, 1)}${B(263, 112, 2)}${B(338, 112, 3)}${B(40, 250, 4)}${B(110, 340, 5)}${T(14, 20, '<tspan font-weight="700">Vertical turbine pump installation</tspan>')}${T(14, 38, tags + ' (' + kw + ' kW, ' + rpm + ' rpm)', 'fill="#475569"')}${T(380, 250, 'Sump / tank water level')}</svg>`;
    notes = ['Motor on the discharge head, above the highest flood level.', 'Check valve on the discharge.', 'Isolation valve after the check valve.', 'Keep the sump water above the minimum submergence for the bell mouth (vortex-free intake).', 'Bowl assembly with strainer: keep the bell mouth clear of the floor and walls (about 0.5 D to 1 D).'];
  } else {
    svg = `<svg viewBox="0 0 760 300" style="width:100%;max-width:760px;background:#fff;border:1px solid #d5dbe8;border-radius:8px" font-family="IBM Plex Sans,Arial"><rect x="10" y="60" width="90" height="170" fill="#bfe0ff" stroke="#2457b5" stroke-width="2"/><text x="55" y="150" text-anchor="middle" font-size="12" font-weight="700">Suction tank</text>
      <path d="M100 200H300" stroke="#2457b5" stroke-width="12"/><path d="M100 200H300" stroke="#9ec7e8" stroke-width="8"/><path d="M146 184l18 32M164 184l-18 32" stroke="#2f5cc0" stroke-width="3"/><polygon points="300,190 330,194 330,206 300,210" fill="#9ec7e8" stroke="#2457b5"/>
      <rect x="330" y="176" width="80" height="48" rx="6" fill="#d9e6fb" stroke="#2457b5" stroke-width="2"/><circle cx="370" cy="200" r="16" fill="#fff" stroke="#2457b5" stroke-width="2"/><rect x="410" y="180" width="92" height="40" fill="#c4cdd9" stroke="#4a5568" stroke-width="2"/><text x="456" y="204" text-anchor="middle" font-size="11" font-weight="700">Motor</text>
      <path d="M350 176V120H620" fill="none" stroke="#2457b5" stroke-width="12"/><path d="M350 176V120H620" fill="none" stroke="#9ec7e8" stroke-width="8"/><rect x="420" y="105" width="26" height="30" fill="#fff" stroke="#0b8f9c" stroke-width="2"/><polygon points="425,110 425,130 441,120" fill="#0b8f9c"/><path d="M500 105l16 30M516 105l-16 30" stroke="#2f5cc0" stroke-width="3"/><rect x="560" y="60" width="26" height="34" rx="4" fill="#fff" stroke="#d98a00" stroke-width="2"/><line x1="573" y1="94" x2="573" y2="120" stroke="#d98a00"/>
      <rect x="320" y="226" width="100" height="16" fill="#6b7280"/>${B(155, 176, 1)}${B(315, 172, 2)}${B(433, 90, 3)}${B(508, 90, 4)}${B(573, 48, 5)}${B(370, 262, 6)}${T(14, 20, '<tspan font-weight="700">Horizontal centrifugal pump installation</tspan>')}${T(14, 38, tags + ' (' + kw + ' kW, ' + rpm + ' rpm)', 'fill="#475569"')}</svg>`;
    notes = ['Isolation valve on the suction, fully open when running. Flooded suction: tank level above the pump centreline.', 'Eccentric reducer on the suction (flat side up) so no air pocket forms. At least 5 pipe diameters of straight pipe before the pump.', 'Check valve on the discharge to protect the pump from reverse flow and water hammer.', 'Isolation valve after the check valve so the pump can be taken out.', 'Pressure gauge on the discharge, and a gauge or transmitter on the suction.', 'Baseplate and grouted foundation, flexible coupling with guard, and pipe supports so the pipework does not load the pump nozzles.'];
  }
  return `<div class="sec"><h3>Pump installation detail <span class="hint">${bore ? 'submersible bore pump' : kind === 'turbine' ? 'vertical turbine pump' : 'horizontal centrifugal pump'}, from the pump type on the P&amp;ID</span></h3><div style="display:flex;flex-wrap:wrap;gap:14px;align-items:flex-start"><div style="flex:2 1 460px;min-width:0">${svg}</div><div style="flex:1 1 300px;min-width:0"><ol class="small" style="padding-left:18px;margin:0">${notes.map(n => `<li style="margin:4px 0">${esc(n)}</li>`).join('')}</ol></div></div></div>`;
}


/* ---------------- cross-check: pump-tab system curve against the Hydraulics network solver ---------------- */
function pmCheckHTML(c, d) {
  let P = null; try { P = pmProfileCalc(c, d); } catch (e) { console.error(e); } PM._P = P; if (!P || !P.length) return '';
  const n = Math.min(PM.n || 1, P.length, c.N), op = c.ops.lo[n - 1], hy = P[n - 1]; if (!op || op.none || !hy) return '';
  const gp = pmGroupPumps(d), e0 = gp[0] || {}, hHyd = num(e0.duty_head_m), qHyd = num(e0.duty_flow_ls), qTab = op.Q, diff = hy.Q > 0 ? (qTab - hy.Q) / hy.Q * 100 : 0, ok = Math.abs(diff) <= 5, f = v => fr(v, 1);
  const hTabAtDuty = Number.isFinite(qHyd) ? c.pump(qHyd) : null;
  const why = [];
  if (hHyd !== null && hTabAtDuty !== null && Math.abs(hTabAtDuty - hHyd) > .03 * hHyd) why.push(`The pump curve differs: the P&ID pump data gives <b>${hHyd.toFixed(0)} m</b> at ${f(qHyd)} ${fL()} but this tab's curve gives <b>${hTabAtDuty.toFixed(0)} m</b>. Hydraulics runs on the P&ID pump data.`);
  if (d.link === false) why.push('Link to the P&ID is switched off on this tab, so the two tabs are not exchanging data.');
  const Hst = op.H, hs = hy.segs; if (hs && hs.length) { const last = hs[hs.length - 1], Hdst = last.h2; if (Math.abs(Hdst - c.Hlo) > 3) why.push(`The static head here is ${c.Hlo.toFixed(0)} m but the network solver ends at ${Hdst.toFixed(0)} m RL; check the tank levels.`); }
  if (!why.length && !ok) why.push('The pipe sizes or minor losses on this tab differ from the P&ID, or other pumps share the pipeline in the network model. Use "Fill from the P&ID" to refresh the pipe sections.');
  return `<div class="sec"><h3>Cross-check against the Hydraulics tab</h3><div class="banner ${ok ? 'ok' : 'err'}" style="margin:6px 0">${n} pump(s): this tab's system curve meets the pumps at <b>${f(qTab)} ${fL()}</b>; the Hydraulics network solver (same P&ID, same pumps) gives <b>${f(hy.Q)} ${fL()}</b> (${diff >= 0 ? '+' : ''}${diff.toFixed(0)}%). ${ok ? 'They agree.' : 'They do not agree.'}</div>
    ${ok ? '' : `<p class="small"><b>Which is right?</b> The Hydraulics tab is the reference: it solves the whole P&ID network with the actual pipe sizes, tank levels and each pump's data. This tab is a single-pipeline estimate that uses the pump curve selected here. They only agree when both use the same pump curve and pipe data. Likely reasons:</p><ul class="small">${why.map(x => `<li>${x}</li>`).join('')}</ul><button class="btn pri sm" data-pma="push">Apply this tab's pump curve to the P&amp;ID pumps</button> <span class="muted small">then re-run Hydraulics</span>`}</div>`;
}
/* ---------------- pipeline performance: head along the pipeline for each number of pumps running ---------------- */
function pmProfileCalc(c, d) {
  const gp = pmGroupPumps(d), grp = pmGroup(d); if (!gp.length) return null;
  const net0 = hydBuild(), ids = grp && grp.route ? pmUp(gp[0]).concat(grp.route.lines).map(l => l.id) : hydMainPath(net0, true), save = { off: Object.assign({}, HYD.p.off), last: HYD.last }, gset = new Set(gp.map(e => e.id)), out = [];
  try {
    for (let k = 1; k <= Math.min(6, gp.length); k++) {
      const off = {}; S.elements.filter(e => e.type === 'pump').forEach(e => { off[e.id] = true; }); gp.slice(0, k).forEach(e => { off[e.id] = false; }); HYD.p.off = off;
      const r = hydRun('steady'), st = r.steady, net = r.net, segs = []; let x = 0, hmin = 1e9, pmax = 0, vmax = 0, ratio = 0;
      ids.map(id => net.pipes.find(q => q.id === id)).filter(Boolean).forEach(p => { const hs = st.H[p.s], ht = st.H[p.t], sp = st.pipes.find(q => q.id === p.id); segs.push({ id: p.id, x0: x, x1: x + p.L, z1: p.z1, z2: p.z2, h1: hs, h2: ht }); x += p.L; hmin = Math.min(hmin, hs - p.z1, ht - p.z2); const pm = Math.max(hs - p.z1, ht - p.z2) * 9.81 * (p.rho || 1000) / 1000; pmax = Math.max(pmax, pm); ratio = Math.max(ratio, p.ratingKPa ? pm / p.ratingKPa : 0); if (sp) vmax = Math.max(vmax, Math.abs(sp.V)); });
      const Q = st.elems.filter(e => e.el.run && gset.has(e.id)).reduce((a, e) => a + Math.max(0, e.Q), 0);
      out.push({ k, tags: gp.slice(0, k).map(e => e.id), Q, segs, hmin, pmax, vmax, ratio });
    }
  } finally { HYD.p.off = save.off; HYD.last = save.last; }
  return out;
}
function pmProfileHTML(c, d) {
  let P = PM._P; PM._P = null; if (P === undefined || P === null) { try { P = pmProfileCalc(c, d); } catch (e) { console.error(e); P = null; } }
  if (!P || !P.length || !P[0].segs.length) return '<div class="sec"><h3>Pipeline performance (steady state)</h3><p class="muted small">Draw a pump with a pipeline to a tank to see the pipeline profile.</p></div>';
  const W = 980, Hh = 430, m = { l: 66, r: 20, t: 20, b: 60 }, pw = W - m.l - m.r, ph = Hh - m.t - m.b, L = P[0].segs[P[0].segs.length - 1].x1 || 1, all = P.flatMap(q => q.segs);
  let lo = Math.min(...all.map(g => Math.min(g.z1, g.z2))) - 10, hi = Math.max(...all.flatMap(g => [g.h1, g.h2, g.z1, g.z2])); const span = hi - lo || 10; lo -= span * .03; hi += span * .06;
  const X = v => m.l + v / L * pw, Y = v => m.t + (1 - (v - lo) / (hi - lo)) * ph, col = ['#2f80ed', '#e07b00', '#16a34a', '#a64ca6', '#0b8f9c', '#c62828'];
  const o = [`<svg viewBox="0 0 ${W} ${Hh}" width="100%" font-family="IBM Plex Sans,Arial" font-size="11"><rect width="${W}" height="${Hh}" fill="#fff"/>`];
  niceTicks(lo, hi, 7).forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="#e5e9f2"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#475569">${+v.toPrecision(5)}</text>`));
  niceTicks(0, L, 8).forEach(v => o.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="#eef1f7"/><text x="${X(v)}" y="${m.t + ph + 15}" text-anchor="middle" fill="#475569">${+v.toPrecision(5)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="#9aa7bd"/>`);
  const g0 = P[0].segs; o.push(`<polygon points="${g0.map(g => `${X(g.x0)},${Y(g.z1)}`).join(' ')} ${X(L)},${Y(g0[g0.length - 1].z2)} ${X(L)},${m.t + ph} ${X(0)},${m.t + ph}" fill="#ece3d2" stroke="none"/><polyline points="${g0.map(g => `${X(g.x0)},${Y(g.z1)}`).join(' ')} ${X(L)},${Y(g0[g0.length - 1].z2)}" fill="none" stroke="#6b5a3a" stroke-width="2.5"/>`);
  P.forEach((q, i) => { const pts = []; q.segs.forEach(g => { pts.push(`${X(g.x0)},${Y(g.h1)}`, `${X(g.x1)},${Y(g.h2)}`); }); o.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${col[i % col.length]}" stroke-width="${i === P.length - 1 ? 3.2 : 2.2}" ${i === P.length - 1 ? '' : 'stroke-dasharray="7 3"'}/>`); });
  const E0 = new Set(); g0.forEach(g => { const l = S.lines.find(x => x.id === g.id); if (!l) return; [[l.from, g.x0], [l.to, g.x1]].forEach(([id, x]) => { const e = E(id); if (!e || E0.has(id) || !['pump', 'tank', 'control_valve', 'isolation_valve', 'check_valve', 'tee', 'flowmeter'].includes(e.type)) return; E0.add(id); o.push(`<line x1="${X(x)}" y1="${m.t}" x2="${X(x)}" y2="${m.t + ph}" stroke="#b6bfd0" stroke-dasharray="2 4"/><text transform="translate(${X(x) - 3},${m.t + 4}) rotate(90)" font-size="10" fill="#14213d" font-weight="${e.type === 'pump' || e.type === 'tank' ? 700 : 400}">${esc(id)}</text>`); }); });
  o.push(`<text x="${m.l + pw / 2}" y="${Hh - 10}" text-anchor="middle" fill="#475569">Chainage along the pipeline (m)</text><text transform="translate(16,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="#475569">Head, m RL (pipe = brown, hydraulic grade line = coloured)</text></svg>`);
  const f1 = v => v.toFixed(1);
  return `<div class="sec"><h3>Pipeline performance (steady state) <span class="hint">the effect of each pump on the pipeline</span></h3>
    <p class="muted small">The vertical axis is head. The brown line is the pipe. Each coloured line is the hydraulic grade line (the pressure the water carries) with that many pumps running. The step up is the pump; the slope down is friction; the gap between the coloured line and the pipe is the pressure in the pipe.</p>
    <div class="chartbox">${o.join('')}</div><div class="lgkey">${P.map((q, i) => `<span><i style="background:${col[i % col.length]}"></i>${esc(q.tags.join(' + '))}: ${f1(fr(q.Q, 1) * 1)} ${fL()}</span>`).join('')}</div>
    <div class="tw"><table class="t"><thead><tr><th>Pumps running</th><th>Flow (${fL()})</th><th>Lowest pressure (m)</th><th>Highest pressure (kPa)</th><th>% of pipe rating</th><th>Max velocity (m/s)</th></tr></thead><tbody>${P.map(q => `<tr><td>${esc(q.tags.join(' + '))}</td><td class="n">${fr(q.Q, 1)}</td><td class="n" style="${q.hmin < 5 ? 'color:#c62828;font-weight:700' : ''}">${f1(q.hmin)}</td><td class="n">${q.pmax.toFixed(0)}</td><td class="n" style="${q.ratio > 1 ? 'color:#c62828;font-weight:700' : ''}">${(q.ratio * 100).toFixed(0)}%</td><td class="n" style="${q.vmax > 2.5 ? 'color:#c62828;font-weight:700' : ''}">${q.vmax.toFixed(2)}</td></tr>`).join('')}</tbody></table></div></div>`;
}
function pmProfileBind() {}

/* ---------------- recommendation: steady state, then transient ---------------- */
function pmSpeedFor(d, n, Qt) {
  try { let lo = 40, hi = 100; const f = sp => { const c2 = pmCalc(Object.assign({}, d, { speed: sp, nInst: Math.max(n, 1) })), o = c2.ops.hi[n - 1]; return o && !o.none ? o.Q : 0; };
    if (f(100) < Qt) return null; for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (f(mid) >= Qt) hi = mid; else lo = mid; } return hi; } catch (e) { return null; }
}
const PMTR = { sig: '', res: null };
function pmTransient(d) {
  const gp = pmGroupPumps(d), save = { off: Object.assign({}, HYD.p.off), last: HYD.last, scen: HYD.p.scenario }, res = {};
  try {
    const off = {}; S.elements.filter(e => e.type === 'pump').forEach(e => { off[e.id] = true; }); gp.forEach(e => { off[e.id] = false; }); HYD.p.off = off;
    ['start', 'trip', 'slam'].forEach(k => { const r = hydRun(k); res[k] = { label: SCEN[k], err: r.error || '', gmax: r.gmax && r.gmax.v > -1e8 ? r.gmax : null, gmin: r.gmin && r.gmin.v < 1e8 ? r.gmin : null, F: (r.findings || []).filter(f => f.sev !== 'INFO').map(f => ({ sev: f.sev, code: f.code, msg: f.msg })), slam: r.tr ? r.tr.slam.length : 0 }; });
  } finally { HYD.p.off = save.off; HYD.last = save.last; HYD.p.scenario = save.scen; }
  PMTR.sig = pmSig(); PMTR.res = res; return res;
}
function pmRecoCalc(c, d) {
  const gp = pmGroupPumps(d), N = c.N, Qd = d.designQ > 0 && d.link !== false ? d.designQ : (num(sysData().flow_ls) || 0), rows = [], ch = [], st = (s, t, x) => rows.push({ s, t, x });
  const hiO = c.ops.hi, loO = c.ops.lo, ok = o => o && !o.none, pu = d.pump || {}, kw = num(pu.kw) || num((gp[0] || {}).power_kw);
  let nn = Qd > 0 ? hiO.findIndex(o => ok(o) && o.Q >= Qd * .97) + 1 : N; if (!nn) nn = 0;
  const useN = nn || N, oh = hiO[useN - 1], ol = loO[useN - 1];
  if (Qd > 0) { if (nn) st('pass', 'Delivers the design flow', `${useN} pump${useN > 1 ? 's' : ''} (${pmSelLabel(useN)}) give ${fr(oh.Q, 1)} ${fL()} at the highest static head, against a design flow of ${fr(Qd, 1)} ${fL()}.`); else { const best = hiO[N - 1]; st('fail', 'Delivers the design flow', `Even with all ${N} pumps the system gives only ${ok(best) ? fr(best.Q, 1) : '0'} ${fL()} at the highest static head, short of ${fr(Qd, 1)} ${fL()}.`); ch.push(`Flow shortfall: select a pump with a higher flow or head at the duty point, or add a pump (${fr(Qd / N, 1)} ${fL()} per pump at about ${ok(best) ? best.H.toFixed(0) : '?'} m).`); } }
  if (ok(oh)) {
    const pc = [oh.pct, ol && ok(ol) ? ol.pct : oh.pct], pmin = Math.min(...pc), pmax = Math.max(...pc);
    if (c.fit.hasEff) { if (pmin >= 70 && pmax <= 120) st('pass', 'Operating range', `${pmin.toFixed(0)}% to ${pmax.toFixed(0)}% of best-efficiency flow (preferred 70 to 120%).`); else { st(pmax > 120 ? 'fail' : 'warn', 'Operating range', `${pmin.toFixed(0)}% to ${pmax.toFixed(0)}% of best-efficiency flow, outside the preferred 70 to 120%.`);
        if (pmax > 120) { const sp = pmSpeedFor(d, useN, Qd || oh.Q * .85); ch.push(`The pump runs out to the right of its curve (${pmax.toFixed(0)}% of BEP). Fit a pressure sustaining or throttling valve, trim the impeller, or run it on a VSD${sp ? ' at about ' + sp.toFixed(0) + '% speed' : ''}.`); } else ch.push(`The pump runs back at ${pmin.toFixed(0)}% of BEP (recirculation, heating and vibration). Choose a smaller pump, a lower speed, or fewer pumps in parallel.`); } }
    if (c.fit.hasEff) st(oh.eta >= 60 ? 'pass' : oh.eta >= 50 ? 'warn' : 'fail', 'Efficiency', `${oh.eta.toFixed(0)}% at the duty point (${oh.P.toFixed(0)} kW shaft per pump).`), oh.eta < 60 && ch.push(`Efficiency is low (${oh.eta.toFixed(0)}%). Look for a pump whose best-efficiency point is near ${fr(oh.qp, 1)} ${fL()} per pump at ${oh.H.toFixed(0)} m.`);
    const Pmax = Math.max(...loO.concat(hiO).filter(ok).map(o => o.P)); if (kw) { const ld = Pmax / kw * 100; st(ld <= 100 ? 'pass' : 'fail', 'Motor size', `Worst case ${Pmax.toFixed(0)} kW per pump (any number of pumps running) on a ${kw} kW motor: ${ld.toFixed(0)}% loaded.`); if (ld > 100) ch.push(`The motor is overloaded at run-out. Use a motor of at least ${(Pmax * 1.1).toFixed(0)} kW or stop the pump running out (throttle, VSD).`); } else st('warn', 'Motor size', `Worst case shaft power is ${Pmax.toFixed(0)} kW per pump. Enter the motor kW in the pump specification to check it (allow at least ${(Pmax * 1.1).toFixed(0)} kW).`);
    const sr = c.sc && c.sc.rows ? c.sc.rows[useN - 1] : null; if (sr && sr.margin !== null && sr.margin !== undefined) { st(sr.margin >= c.sc.req ? 'pass' : 'fail', 'NPSH', `NPSH margin ${sr.margin.toFixed(1)} m against a required allowance of ${c.sc.req} m.`); if (sr.margin < c.sc.req) ch.push(`NPSH margin is short: set the pump deeper or lower, raise the suction level, use a larger suction pipe, or choose a pump with lower NPSHr.`); }
  }
  if (N > 1 && ok(loO[0])) { const o1 = loO[0]; if (c.fit.hasEff && o1.pct > 120) st('warn', 'One pump alone (a trip or standby)', `If only one pump runs it moves to ${o1.pct.toFixed(0)}% of BEP flow (${fr(o1.Q, 1)} ${fL()}). Check the motor and NPSH at that point.`); else st('pass', 'One pump alone', `One pump on its own settles at ${fr(o1.Q, 1)} ${fL()} (${o1.pct.toFixed(0)}% of BEP).`); }
  const fails = rows.filter(r => r.s === 'fail').length, warns = rows.filter(r => r.s === 'warn').length;
  return { rows, ch, verdict: fails ? 'fail' : warns ? 'warn' : 'pass', Qd, useN, oh };
}
function pmTransRows(tr) {
  const rows = [], ch = [];
  Object.keys(tr).forEach(k => { const r = tr[k]; if (r.err) { rows.push({ s: 'warn', t: r.label, x: r.err }); return; }
    const errs = r.F.filter(f => f.sev === 'ERROR'), warns = r.F.filter(f => f.sev === 'WARN'), pr = (r.gmax ? `highest pressure ${r.gmax.v.toFixed(0)} kPa` : '') + (r.gmin ? `, lowest ${r.gmin.v.toFixed(0)} kPa` : '');
    rows.push({ s: errs.length ? 'fail' : warns.length ? 'warn' : 'pass', t: r.label, x: (pr || 'no pressure result') + (errs.length ? `. ${errs.length} problem(s): ${errs.map(f => f.msg.slice(0, 220)).slice(0, 2).join(' ')}` : warns.length ? `. To check: ${warns.map(f => f.msg.slice(0, 200)).slice(0, 1).join(' ')}` : '. No problems found.') });
    r.F.forEach(f => { if (f.code === 'SURGE-HIGH' || f.code === 'SURGE-OVER-PN') ch.push('Surge pressure is above the pipe rating: slow the pump stop with a VSD or soft-starter ramp, add a flywheel, fit a surge vessel / one-way surge tank, or raise the pipe pressure class.'); if (f.code === 'CAVITATION' || f.code === 'NEG-SURGE') ch.push('The line goes to vapour pressure or vacuum on a trip: add air / anti-vacuum valves at the high points, a surge vessel or one-way tank, or a flywheel on the pump.'); });
    if (r.slam > 0 || r.F.some(f => f.code === 'CV-SLAM' || /slam/i.test(f.code || ''))) ch.push('A check valve closes late and slams: use a nozzle or slow-closing (dashpot) check valve, or stage the pump stop.'); });
  return { rows, ch: [...new Set(ch)] };
}
function pmRecoHTML(c, d) {
  const R = pmRecoCalc(c, d), chip = s => `<span class="lgsev" style="background:${s === 'pass' ? '#17794a' : s === 'warn' ? '#d97706' : '#c62828'}">${s === 'pass' ? 'Pass' : s === 'warn' ? 'Check' : 'Fix'}</span>`;
  const verd = { pass: ['#17794a', 'The selection is a good fit for steady-state duty.'], warn: ['#d97706', 'The selection works but has points to check or improve.'], fail: ['#c62828', 'The selection is not a good fit for steady-state duty: changes are recommended.'] }[R.verdict];
  const gp = pmGroupPumps(d).map(e => e.id).join(', '), tr = PMTR.res && PMTR.sig === pmSig() ? PMTR.res : null, T = tr ? pmTransRows(tr) : null;
  const tv = T ? (T.rows.some(r => r.s === 'fail') ? 'fail' : T.rows.some(r => r.s === 'warn') ? 'warn' : 'pass') : null;
  const both = T ? (R.verdict === 'pass' && tv === 'pass' ? 'The steady-state selection also works under transient conditions.' : tv === 'pass' ? 'The steady-state selection survives the transient cases; address the steady-state points above.' : 'The steady-state selection is <b>not yet proven suitable under transient conditions</b>: see the transient changes below.') : '';
  return `<div class="sec"><h3>Recommendation for ${esc(gp)} <span class="hint">is this the best fit?</span></h3>
    <h4 style="margin:6px 0">1. Steady state</h4><div class="banner" style="border-left:5px solid ${verd[0]};margin:4px 0"><b style="color:${verd[0]}">${verd[1]}</b></div>
    <div class="tw"><table class="t"><thead><tr><th></th><th>Check</th><th>Result</th></tr></thead><tbody>${R.rows.map(r => `<tr><td>${chip(r.s)}</td><td><b>${esc(r.t)}</b></td><td>${esc(r.x)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">No result yet.</td></tr>'}</tbody></table></div>
    ${R.ch.length ? `<p class="small"><b>Recommended changes (steady state)</b></p><ul class="small">${R.ch.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <h4 style="margin:12px 0 6px">2. Transient / unsteady state <span class="hint">start-up, power-failure trip and check-valve closing, run for these pumps only</span></h4>
    ${T ? `<div class="banner" style="border-left:5px solid ${tv === 'pass' ? '#17794a' : tv === 'warn' ? '#d97706' : '#c62828'};margin:4px 0">${both}</div><div class="tw"><table class="t"><thead><tr><th></th><th>Case</th><th>Result</th></tr></thead><tbody>${T.rows.map(r => `<tr><td>${chip(r.s)}</td><td><b>${esc(r.t)}</b></td><td>${esc(r.x)}</td></tr>`).join('')}</tbody></table></div>${T.ch.length ? `<p class="small"><b>Recommended changes (transient)</b></p><ul class="small">${T.ch.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted small">No changes needed for the transient cases that were run.</p>'}` : '<p class="muted small">Not run yet. The transient check runs the Hydraulics surge solver for the pumps above and compares the pressures with the pipe ratings.</p>'}
    <button class="btn pri sm" style="width:auto" data-pma="trans">${T ? 'Run the transient check again' : 'Run the transient check'}</button></div>`;
}
