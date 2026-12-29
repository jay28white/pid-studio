/* Control valves: catalogue, sizing (IEC 60534 style), swap comparison, cross-section animation,
   system impact and logic tests. Open engineering method: this is NOT the manufacturer's sizing software.
   Catalogue numbers are indicative (Bermad 730 body data from a distributor submittal, the rest generic):
   confirm every valve with the manufacturer's sizing tool or the supplier before ordering. */

const VK = { rho: 1000, patm: 10.33, pv: 0.3, std: [50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600] };
const VT_B = { 40: [46, 230, 12], 50: [48, 230, 14], 65: [73, 290, 27], 80: [102, 310, 35], 100: [140, 350, 55], 150: [453, 480, 96], 200: [767, 600, 158], 250: [1310, 730, 256], 300: [1940, 850, 403], 350: [1857, 980, 457], 400: [2970, 1100, 974] };
const VSER = {
  bermad_720: { make: 'Bermad', model: '720', label: 'Bermad 720 pressure reducing', fns: ['pressure_reducing'], body: 'globe', top: 'diaphragm', self: true, R: 30, minDp: .7, vmin: .1, vmax: 6, pn: 25, resp: 'Pilot-driven, stroke set by needle valves (about 5 to 30 s)', fail: 'Closes if line pressure is lost; no power needed', power: 'None: powered by line pressure', note: 'Hydraulic diaphragm globe valve with a pressure-reducing pilot. Put a strainer upstream. Add a 73Q relief downstream if the downstream rating is below the upstream pressure.' },
  bermad_720pd: { make: 'Bermad', model: '720-PD', label: 'Bermad 720-PD proportional PRV', fns: ['pressure_reducing'], body: 'globe', top: 'diaphragm', self: true, R: 30, minDp: .7, vmin: .1, vmax: 6, pn: 25, resp: 'Pilot-driven, proportional (smooth at low flow)', fail: 'Closes if line pressure is lost', power: 'None', note: 'Proportional pressure reducing: the outlet pressure drifts with flow instead of holding flat, which keeps the valve stable at low demand.' },
  bermad_723: { make: 'Bermad', model: '723', label: 'Bermad 723 reducing and sustaining', fns: ['pressure_reducing', 'pressure_sustaining'], body: 'globe', top: 'diaphragm', self: true, R: 30, minDp: .7, vmin: .1, vmax: 6, pn: 25, resp: 'Pilot-driven (two pilots)', fail: 'Closes if line pressure is lost', power: 'None', note: 'Does both jobs: holds downstream pressure down and upstream pressure up. Use where a low zone must not drain the high-level line.' },
  bermad_730: { make: 'Bermad', model: '730', label: 'Bermad 730 pressure sustaining / relief', fns: ['pressure_sustaining'], body: 'globe', top: 'diaphragm', self: true, R: 30, minDp: .7, vmin: .1, vmax: 6, pn: 25, resp: 'Pilot-driven; opens as upstream pressure rises above set', fail: 'Closes if line pressure is lost', power: 'None', note: 'In-line it keeps the upstream pressure at the set value (stops the line draining). Fitted on a branch it works as a pressure relief valve.' },
  bermad_727: { make: 'Bermad', model: '727', label: 'Bermad 727 flow control', fns: ['flow_control'], body: 'globe', top: 'diaphragm', self: true, R: 30, minDp: .7, vmin: .1, vmax: 6, pn: 25, resp: 'Pilot-driven; limits flow to the set value', fail: 'Closes if line pressure is lost', power: 'None', note: 'Hydraulic flow limiter (orifice-plate or venturi sensing). Needs straight pipe upstream of the sensing element.' },
  bermad_770: { make: 'Bermad', model: '770', label: 'Bermad 770 flow control', fns: ['flow_control'], body: 'globe', top: 'diaphragm', self: true, R: 30, minDp: .7, vmin: .1, vmax: 6, pn: 25, resp: 'Pilot-driven, adjustable flow set point', fail: 'Closes if line pressure is lost', power: 'None', note: 'Hydraulic flow control with an adjustable pilot.' },
  actuated_ball_vee: { make: 'Rotork-type actuated', model: 'V-notch ball', label: 'Actuated V-notch ball (Rotork actuator + positioner)', fns: ['pressure_reducing', 'pressure_sustaining', 'flow_control'], body: 'ball', top: 'actuator', self: false, R: 50, c: .035, minDp: .1, vmin: .3, vmax: 5, pn: 40, resp: 'Electric or pneumatic actuator, 10 to 120 s stroke; a PID loop closes on a pressure or flow transmitter', fail: 'Fail-last (electric) unless spring-return or battery fitted', power: 'Electrical supply plus 4-20 mA / bus signal, pressure or flow transmitter and a controller', note: 'Rotork supplies the actuator, positioner and control loop; the ball, butterfly or globe body comes from a valve maker. Fully controllable and remote, but needs power and tuning.' },
  actuated_butterfly: { make: 'Rotork-type actuated', model: 'Butterfly', label: 'Actuated butterfly (Rotork actuator + positioner)', fns: ['pressure_reducing', 'pressure_sustaining', 'flow_control'], body: 'butterfly', top: 'actuator', self: false, R: 20, c: .045, minDp: .1, vmin: .3, vmax: 5, pn: 25, resp: 'Electric or pneumatic actuator, 10 to 120 s stroke', fail: 'Fail-last unless spring-return fitted', power: 'Electrical supply plus signal and transmitter', note: 'Cheap and short, but the flow control range is narrow (poor below about 20% open) and it cavitates sooner than a ball or globe.' },
  actuated_globe: { make: 'Rotork-type actuated', model: 'Globe', label: 'Actuated globe (Rotork actuator + positioner)', fns: ['pressure_reducing', 'pressure_sustaining', 'flow_control'], body: 'globe', top: 'actuator', self: false, R: 50, c: .019, minDp: .1, vmin: .3, vmax: 5, pn: 40, resp: 'Linear electric or pneumatic actuator', fail: 'Spring return available (fail closed or open)', power: 'Electrical or air supply plus signal and transmitter', note: 'Best control accuracy and cavitation resistance of the actuated types; the heaviest and longest.' },
  generic_globe: { make: 'Generic', model: 'Globe', label: 'Generic control valve (globe)', fns: ['pressure_reducing', 'pressure_sustaining', 'flow_control'], body: 'globe', top: 'actuator', self: false, R: 50, c: .019, minDp: .1, vmin: .3, vmax: 5, pn: 25, resp: 'Depends on actuator', fail: 'Depends on actuator', power: 'Depends on actuator', note: 'Placeholder using a typical globe valve Kv, for early design.' },
};
const VFN = { pressure_reducing: 'Pressure reducing (PRV)', pressure_sustaining: 'Pressure sustaining (PSV)', flow_control: 'Flow control (FCV)' };
const vF = (v, d = 1) => (v === null || v === undefined || !isFinite(v)) ? '-' : (+v).toFixed(d);

function vcvSer(e) { return VSER[e.cv_series] || null; }
function vcvKvTab(s, dn) {                       // Kv at fully open, from the catalogue table or c * DN^2
  if (!s) return null; dn = +dn; if (!dn) return null;
  if (s.make === 'Bermad') { const ks = Object.keys(VT_B).map(Number).sort((a, b) => a - b); let lo = ks[0]; ks.forEach(k => { if (k <= dn) lo = k; }); const v = VT_B[lo][0]; return lo === dn ? v : v * Math.pow(dn / lo, 2); }
  return s.c * dn * dn;
}
function vcvKv(e, dn) { const o = num(e.cv_kv); if (o > 0) return o; return vcvKvTab(vcvSer(e), dn || num(e.dn)); }
function vcvFtf(e, dn) { const s = vcvSer(e); if (!s || s.make !== 'Bermad') return null; const ks = Object.keys(VT_B).map(Number); let b = ks[0]; ks.forEach(k => { if (Math.abs(k - dn) < Math.abs(b - dn)) b = k; }); return { ftf: VT_B[b][1], src: 'catalogue (indicative)', ref: s.label, mass: VT_B[b][2] }; }
function vcvKvAt(kvs, th, R) { th = Math.max(0, Math.min(1, th)); if (th >= .1) return kvs * Math.pow(R, th - 1); return kvs * Math.pow(R, -.9) * th / .1; }
function vcvTheta(kv, kvs, R) { if (kv >= kvs) return 1; const k1 = kvs * Math.pow(R, -.9); if (kv <= k1) return .1 * kv / k1; return 1 + Math.log(kv / kvs) / Math.log(R); }
function vcvKfromKv(kv, A) { return 10.197 * 3600 * 3600 * 2 * 9.81 * A * A / (kv * kv); }
function vcvKvFromK(K, A) { return Math.sqrt(10.197 * 3600 * 3600 * 2 * 9.81 * A * A / Math.max(K, 1e-9)); }
function vcvKopen(e, gD) { const kv = vcvKv(e); if (!kv) return null; return vcvKfromKv(kv, Math.PI * gD * gD / 4); }
function vcvRegSpec(e) {
  const fn = e.cv_function; if (!['pressure_reducing', 'pressure_sustaining', 'flow_control'].includes(fn)) return null;
  if (fn === 'flow_control') { const s = num(e.cv_set_flow); return s > 0 ? { fn, set: s } : null; }
  const s = num(e.cv_set); return s > 0 ? { fn, set: s } : null;
}
function vcvLabel(e) { const s = vcvSer(e), r = vcvRegSpec(e), f = { pressure_reducing: 'PRV', pressure_sustaining: 'PSV', flow_control: 'FCV' }[e.cv_function]; if (!s && !r) return ''; return [s ? s.make.split(' ')[0] + ' ' + s.model : '', r ? (r.fn === 'flow_control' ? fe(r.set) + ' ' + fL() : r.set + ' m') : ''].filter(Boolean).join(' '); }

/* ---------- regulating steady solver: wraps the Newton solver so control valves hold their set point ---------- */
function vnodeZ(net, id) { const p = net.pipes.find(q => q.t === id) || net.pipes.find(q => q.s === id); return p ? (p.t === id ? p.z2 : p.z1) : 0; }
function hydSteady(net, o = {}) {
  const cvs = Object.values(net.elems).filter(el => el.type === 'control_valve' && el.u);
  cvs.forEach(el => { el.Kreg = o.fixK && o.fixK[el.id] !== undefined ? o.fixK[el.id] : undefined; el.regState = null; });
  const regs = o.noReg ? [] : cvs.filter(el => el.reg && el.mode !== 'closed' && !(o.fixK && o.fixK[el.id] !== undefined));
  let r = hydSteadyCore(net, o); if (!regs.length) { r.regs = {}; return r; }
  const info = {};
  for (let pass = 0; pass < (regs.length > 1 ? 3 : 1); pass++) {
    regs.forEach(el => {
      const A = (() => { const q = net.pipes.find(p => p.t === el.u || p.s === el.d); return q ? q.A : .01; })(), zu = vnodeZ(net, el.u), zd = vnodeZ(net, el.d), fn = el.reg.fn, set = el.reg.set;
      const meas = rr => fn === 'pressure_reducing' ? rr.H[el.d] - zd : fn === 'pressure_sustaining' ? rr.H[el.u] - zu : Math.abs((rr.links.find(l => l.id === el.id) || { Q: 0 }).Q) * 1000;
      const KHI = 1e7, K0 = el.K || .5; el.Kreg = undefined; const r0 = hydSteadyCore(net, o), m0 = meas(r0), q0 = Math.abs((r0.links.find(l => l.id === el.id) || { Q: 0 }).Q);
      let st = 'regulating', Kf;
      if (q0 < 1e-7 && fn !== 'pressure_sustaining') { info[el.id] = { fn, set, state: 'no flow', K: K0, m: m0 }; return; }
      const wantDown = fn !== 'pressure_sustaining';          // measure falls as K rises for PRV and FCV, rises for PSV
      const open = wantDown ? m0 <= set + .01 : m0 >= set - .01;
      if (open) { st = 'open'; Kf = undefined; info[el.id] = { fn, set, state: st, K: K0, m: m0 }; el.Kreg = undefined; return; }
      el.Kreg = KHI; const mh = meas(hydSteadyCore(net, o));
      if (wantDown ? mh > set : mh < set) { st = fn === 'pressure_sustaining' ? 'closed: cannot sustain' : 'closed: cannot hold'; Kf = KHI; }
      else { let lo = Math.log(K0), hi = Math.log(KHI); for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; el.Kreg = Math.exp(mid); const m = meas(hydSteadyCore(net, o)); if (wantDown ? m > set : m < set) lo = mid; else hi = mid; } Kf = Math.exp((lo + hi) / 2); }
      el.Kreg = Kf; el.regState = st; info[el.id] = { fn, set, state: st, K: Kf, m0 };
    });
  }
  r = hydSteadyCore(net, o); r.regs = info; Object.keys(info).forEach(id => { const el = net.elems[id], A = (() => { const q = net.pipes.find(p => p.t === el.u || p.s === el.d); return q ? q.A : .01; })(); info[id].kv = info[id].K ? vcvKvFromK(info[id].K, A) : null; });
  net.steady = r; return r;
}

/* ---------- state of one valve in a steady result ---------- */
function vState(net, r, id) {
  const el = net.elems[id]; if (!el || !el.u) return null;
  const zu = vnodeZ(net, el.u), zd = vnodeZ(net, el.d), l = r.links.find(x => x.id === id), Q = l ? l.Q : 0;
  const A = (() => { const q = net.pipes.find(p => p.t === el.u || p.s === el.d); return q ? q.A : .01; })();
  const Hu = r.H[el.u] - zu, Hd = r.H[el.d] - zd, dH = r.H[el.u] - r.H[el.d];
  const pump = r.elems.filter(x => x.type === 'pump' && x.Q > 1e-6);
  return { Q: Q * 1000, Hu, Hd, dH, A, K: el.Kreg ?? el.K, pumpH: pump.length ? pump.reduce((s, x) => s + x.H, 0) / pump.length : null, pumpP: pump.reduce((s, x) => s + x.P, 0), reg: r.regs && r.regs[id] };
}
function vSigma(Hu, dH) { if (!(dH > .01)) return 99; return (Hu + VK.patm - VK.pv) / dH; }
function vSigmaTxt(s) { return s >= 2.5 ? ['none', 'ok'] : s >= 1.5 ? ['incipient noise', 'ok'] : s >= 1 ? ['constant cavitation: damage likely', 'warn'] : ['critical / choked: not acceptable', 'bad']; }

/* temporarily apply properties to an element while a function runs */
function vWith(e, props, fn) { const keep = {}; Object.keys(props).forEach(k => { keep[k] = [k in e, e[k]]; if (props[k] === null) delete e[k]; else e[k] = props[k]; }); try { return fn(); } finally { Object.keys(keep).forEach(k => { if (keep[k][0]) e[k] = keep[k][1]; else delete e[k]; }); } }

/* sweep the opening of one valve against the whole system */
function vSweep(e, props) {
  return vWith(e, props || {}, () => {
    const net = hydBuild(), el = net.elems[e.id]; if (!el || !el.u) return { error: 'This valve is not in line on a pipe, so the system cannot be solved through it.' };
    const s = vcvSer(e), dn = num(e.dn) || 100, kvs = vcvKv(e, dn); if (!kvs || !s) return { error: 'Choose a valve make / series first (Valve make / series).' };
    const A = (() => { const q = net.pipes.find(p => p.t === el.u || p.s === el.d); return q ? q.A : .01; })();
    const reg = hydSteady(net, {}), sr = vState(net, reg, e.id); const out = { pts: [], s, dn, kvs, A, reg: sr, regInfo: reg.regs && reg.regs[e.id], net };
    if (sr) { const kvr = vcvKvFromK(sr.K, A); sr.kv = kvr; sr.theta = vcvTheta(kvr, kvs, s.R); sr.sigma = vSigma(sr.Hu, sr.dH); sr.vel = Math.abs(sr.Q) / 1000 / (Math.PI * (dn / 1000) ** 2 / 4); }
    [1, .9, .8, .7, .6, .5, .4, .3, .2, .15, .1].forEach(th => {
      const K = vcvKfromKv(vcvKvAt(kvs, th, s.R), A), r = hydSteady(net, { fixK: { [e.id]: K } }), st = vState(net, r, e.id);
      out.pts.push({ th, K, Q: st.Q, Hu: st.Hu, Hd: st.Hd, dH: st.dH, sg: vSigma(st.Hu, st.dH), pumpH: st.pumpH, pumpP: st.pumpP, vel: Math.abs(st.Q) / 1000 / (Math.PI * (dn / 1000) ** 2 / 4) });
    });
    return out;
  });
}
function vLook(pts, th, key) { const a = pts; if (th >= a[0].th) return a[0][key]; for (let i = 0; i < a.length - 1; i++) if (th <= a[i].th && th >= a[i + 1].th) { const w = (a[i].th - th) / (a[i].th - a[i + 1].th), x0 = a[i][key], x1 = a[i + 1][key]; return x0 == null || x1 == null ? null : x0 + (x1 - x0) * w; } return a[a.length - 1][key]; }

/* ---------- sizing for one series / DN, using the model's duty ---------- */
function vSizeAt(sw, kvs, R, dn) {
  const reg = sw.reg; if (!reg) return null; const pts = sw.pts, Qn = Math.abs(reg.Q);
  const rows = [], mk = (nm, Q, dH, Hu) => { const kvr = dH > .001 ? Q * 3.6 / Math.sqrt(dH / 10.197) : 0, th = kvr ? vcvTheta(kvr, kvs, R) : 0, v = Q / 1000 / (Math.PI * (dn / 1000) ** 2 / 4); return { nm, Q, dH, Hu, kvr, th, v, sg: vSigma(Hu, dH) }; };
  rows.push(mk('Normal (regulated)', Qn, Math.max(0, reg.dH), reg.Hu));
  let qmin = Qn * .4, nmLow = 'Low flow (40% of normal)'; const last = pts[pts.length - 1]; if (qmin < last.Q) { qmin = last.Q; nmLow = 'Lowest flow the valve reaches (10% open)'; } let lo = { dH: last.dH, Hu: last.Hu }; for (let i = 0; i < pts.length - 1; i++) if (pts[i].Q >= qmin && pts[i + 1].Q < qmin) { const w = (pts[i].Q - qmin) / (pts[i].Q - pts[i + 1].Q); lo = { dH: pts[i].dH + (pts[i + 1].dH - pts[i].dH) * w, Hu: pts[i].Hu + (pts[i + 1].Hu - pts[i].Hu) * w }; }
  rows.unshift(mk(nmLow, qmin, lo.dH, lo.Hu)); rows.push(mk('Valve wide open (maximum)', pts[0].Q, pts[0].dH, pts[0].Hu));
  return rows;
}
function vDnTable(sw, e) {
  const s = sw.s, reg = sw.reg; if (!reg) return []; const rows = sw && sw.sizeRows || [], nrm = rows[1]; if (!nrm) return [];
  return VK.std.filter(d => d >= 40 && d <= 600).map(d => {
    const kvs = e.cv_kv ? vcvKvTab(s, d) : vcvKvTab(s, d), th = vcvTheta(nrm.kvr, kvs, s.R), thL = vcvTheta(rows[0].kvr, kvs, s.R), thM = vcvTheta(rows[2].kvr, kvs, s.R), v = Math.abs(reg.Q) / 1000 / (Math.PI * (d / 1000) ** 2 / 4);
    const ok = th >= .3 && th <= .8 && thL >= .1 && v <= (s.vmax > 5 ? 4 : s.vmax) && v >= s.vmin;
    return { d, kvs, th, thL, thM, v, ok };
  });
}


/* ---------- recommendation: best make and DN for the duty (the user still decides) ---------- */
function vSigCrit(q) { return q.body === 'butterfly' ? 2.0 : q.body === 'ball' ? 1.6 : 1.3; }
function vScore(q, dn, nrm, lowR, maxQ, ftfDelta) {
  const kvs = vcvKvTab(q, dn); if (!kvs || !nrm || !(nrm.kvr > 0)) return null; const why = []; let sc = 100;
  const th = vcvTheta(nrm.kvr, kvs, q.R), thL = lowR ? vcvTheta(lowR.kvr, kvs, q.R) : th, v = Math.abs(nrm.Q) / 1000 / (Math.PI * (dn / 1000) ** 2 / 4), vmax = q.vmax > 5 ? 4 : q.vmax;
  if (th < .3) { sc -= (.3 - th) * 100; why.push('oversized (' + Math.round(th * 100) + '% open)'); } else if (th > .8) { sc -= (th - .8) * 150; why.push('little reserve (' + Math.round(th * 100) + '% open)'); } else why.push('works at ' + Math.round(th * 100) + '% open');
  if (thL < .1) { sc -= 10; why.push('poor control at low flow'); }
  if (v > vmax) { sc -= 30; why.push('velocity ' + vF(v, 1) + ' m/s too high'); } else if (v < q.vmin) { sc -= 10; why.push('velocity low'); }
  const sg = vSigma(nrm.Hu, nrm.dH), crit = vSigCrit(q); if (nrm.dH > 1.5 && sg < crit) { sc -= Math.min(40, (crit - sg) * 25); why.push('cavitation risk (index ' + vF(sg, 2) + ' under ' + crit + ')'); } else if (nrm.dH > 1.5) why.push('cavitation index ' + vF(sg, 2) + ' is safe');
  if (nrm.dH * 9.81 / 100 < q.minDp) { sc -= 40; why.push('drop under the ' + q.minDp + ' bar minimum'); }
  const dOpen = 10.197 * Math.pow(Math.abs(nrm.Q) * 3.6 / kvs, 2); if (dOpen > 2) { sc -= Math.min(20, dOpen - 2); why.push('permanent loss ' + vF(dOpen, 1) + ' m wide open'); }
  if (ftfDelta !== null && ftfDelta !== undefined && Math.abs(ftfDelta) > 10) { sc -= Math.min(15, Math.abs(ftfDelta) / 20); why.push('length changes ' + (ftfDelta > 0 ? '+' : '') + ftfDelta + ' mm'); }
  sc -= dn / 150 + Math.abs(th - .55) * 10;
  return { score: Math.max(0, sc), th, v, sg, why };
}
function vRecommend(sw, e, ftf0, curSerKey) {
  const rows = sw.sizeRows || []; if (rows.length < 3) return null; const nrm = rows[1], lowR = rows[0], fn = e.cv_function, out = { bySeries: {}, best: null };
  Object.keys(VSER).filter(k => !fn || VSER[k].fns.includes(fn)).forEach(k => {
    const q = VSER[k]; let best = null;
    VK.std.filter(d => d >= 40 && d <= 600).forEach(d => { const f = vcvFtf({ cv_series: k }, d), ftf = f ? f.ftf : vNearFtf(d), ref = ftf0 !== null ? ftf0 : null, r = vScore(q, d, nrm, lowR, null, ref !== null && ftf !== null && d === (sw.dnUsed) ? ftf - ref : null); if (r && (!best || r.score > best.score)) best = { ...r, dn: d, key: k }; });
    if (best) out.bySeries[k] = best;
  });
  Object.values(out.bySeries).forEach(b => { if (!out.best || b.score > out.best.score) out.best = b; });
  return out;
}

/* ---------- suitability rules for every valve in the model ---------- */
function vSuit() {
  const R = [], add = (id, sev, msg) => R.push({ id, sev, msg });
  let net = null, st = null; try { net = hydBuild(); st = hydSteady(net, {}); } catch (x) { }
  S.elements.forEach(e => {
    if (!['isolation_valve', 'check_valve', 'control_valve'].includes(e.type)) return;
    const dn = num(e.dn) || num(lget((ins(e.id)[0] || {}), 'dn')), s = vState(net || { elems: {} }, st || { links: [], H: {}, elems: [] }, e.id);
    const nxt = [...ins(e.id), ...outs(e.id)].map(l => E(l.from === e.id ? l.to : l.from)).filter(Boolean);
    if (e.type === 'isolation_valve') {
      if (['butterfly', 'gate_resilient_seat', 'knife_gate'].includes(e.style) && e.closing_time_s && +e.closing_time_s < 10 && dn >= 300) add(e.id, 'warn', `Quick closure (${e.closing_time_s} s) on DN${dn}: surge risk. Use a gearbox or slow closing actuator, and check Valve closure in Hydraulics.`);
      if (e.style === 'butterfly' && !e.vendor) add(e.id, 'info', 'Isolation duty: a butterfly is fine fully open or closed. Do not use it to throttle; use a control valve.');
      if (s && Math.abs(s.Q) > 0 && dn) { const v = Math.abs(s.Q) / 1000 / (Math.PI * (dn / 1000) ** 2 / 4); if (v > 3.5) add(e.id, 'warn', `Velocity through the valve is ${vF(v, 1)} m/s: large for an isolation valve (wear and surge sensitivity).`); }
    }
    if (e.type === 'check_valve') {
      if (e.style === 'swing' && nxt.some(x => x.type === 'pump')) add(e.id, 'warn', 'Swing check next to a pump: it can slam on pump trip. Prefer a nozzle, dual-plate or anti-slam check, and run the Check valve slam case.');
      if (!e.style) add(e.id, 'info', 'Check valve type not set; the slam risk depends on type (nozzle < dual plate < swing).');
    }
    if (e.type === 'control_valve') {
      const sr = vcvSer(e), fn = e.cv_function, rs = vcvRegSpec(e);
      if (!fn) add(e.id, 'info', 'No control function set. Choose pressure reducing, sustaining or flow control.');
      if (['pressure_reducing', 'pressure_sustaining', 'flow_control'].includes(fn) && !rs) add(e.id, 'warn', 'No set point entered, so the valve stays fully open in the hydraulic model.');
      if (['pressure_reducing', 'pressure_sustaining', 'flow_control'].includes(fn) && ['manual_handwheel', 'manual_gearbox'].includes(e.actuation)) add(e.id, 'bad', 'A manual handwheel cannot regulate automatically. Use a hydraulic pilot (Bermad type) or an electric or pneumatic actuator with a controller.');
      if (sr && fn && !sr.fns.includes(fn)) add(e.id, 'bad', `${sr.label} is not built for ${VFN[fn] || fn}. Pick a series that supports this function.`);
      if (sr && sr.self && e.actuation && e.actuation !== 'hydraulic_pilot') add(e.id, 'info', 'Actuation is set to ' + nice(e.actuation) + ' but a Bermad series is hydraulic-pilot actuated.');
      if (sr && s && s.reg) {
        const kv = vcvKv(e, dn), th = kv ? vcvTheta(vcvKvFromK(s.K, s.A), kv, sr.R) : null, sg = vSigma(s.Hu, s.dH);
        if (th !== null && th < .15 && s.reg.state !== 'open' && s.reg.state !== 'no flow') add(e.id, 'warn', `Working at only ${vF(th * 100, 0)}% open: oversized, poor control and seat wear. Use the Valve sizing tab to pick a smaller valve.`);
        if (th !== null && th > .85 && s.reg.state === 'regulating') add(e.id, 'warn', `Working at ${vF(th * 100, 0)}% open: little reserve to control. A larger valve gives a margin.`);
        if (sg < 1.5 && s.dH > 1) add(e.id, sg < 1 ? 'bad' : 'warn', `Cavitation index ${vF(sg, 2)}: ${vSigmaTxt(sg)[0]}. Reduce the pressure in two stages (series valves) or use anti-cavitation trim.`);
        if (sr.minDp && s.dH * 9.81 / 100 < sr.minDp * 1 && sr.self) add(e.id, 'warn', `Pressure drop ${vF(s.dH, 1)} m is under the ${sr.minDp} bar (about ${vF(sr.minDp * 10.2, 0)} m) a hydraulic valve needs to work reliably.`);
        if (s.reg.state && /closed/.test(s.reg.state)) add(e.id, 'bad', `Set point cannot be held (${s.reg.state}). The valve shuts to the limit: check the set point against the pressures in the system.`);
      }
      if (sr && sr.self) add(e.id, 'info', 'Self-acting hydraulic valve: install a strainer upstream, keep 5 x DN straight pipe, and size for a minimum drop of ' + sr.minDp + ' bar.');
    }
  });
  return R;
}

/* ---------- insert on a pipe ---------- */
function addInlineOnLine(lid, type, frac, props) {
  const l = S.lines.find(x => x.id === lid); if (!l || !TYPES[type]) return null; const a = E(l.from), b = E(l.to); if (!a || !b) return null;
  const c = e => [has(e.px) ? e.px : e.x + e.w / 2, has(e.py) ? e.py : e.y + e.h / 2], f = frac > 0 && frac < 1 ? frac : .5, sk = [a, b].every(e => has(e.x)), pa = sk ? c(a) : [0, 0], pb = sk ? c(b) : [0, 0], pt = [pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f];
  const e = Object.assign({ id: nextTag(type), type, w: 24, h: 24, conf: 1 }, props || {}); if (sk) { e.x = pt[0] - 12; e.y = pt[1] - 12; e.px = pt[0]; e.py = pt[1]; }
  S.elements.push(e); const second = { ...l, id: nextLineId(), from: e.id }; delete second.branch; if (has(l.corners)) second.corners = 0;
  if (num(l.length_m) > 0) { const L0 = +l.length_m, f1 = Math.min(.9, Math.max(.1, f)); l.length_m = +(L0 * f1).toFixed(1); second.length_m = +(L0 - l.length_m).toFixed(1); }
  l.to = e.id; S.lines.push(second); return e;
}
async function vcvInsDlg(type, l, f) {
  const fn = { cv_prv: 'pressure_reducing', cv_psv: 'pressure_sustaining', cv_fcv: 'flow_control' }[type], mainDn = num(lget(l, 'dn')) || 100;
  const opts = Object.keys(VSER).filter(k => VSER[k].fns.includes(fn)).map(k => `<option value="${k}">${esc(VSER[k].label)}</option>`).join('');
  const setf = fn === 'flow_control' ? `<div class="fld"><label>Flow set point (${fL()})</label><input data-mf="set" value="${fe(num(lget(l, 'flow_ls')) || 20)}"></div>` : `<div class="fld"><label>${fn === 'pressure_reducing' ? 'Downstream pressure set point' : 'Upstream pressure to sustain'} (m H2O)</label><input data-mf="set" value="${fn === 'pressure_reducing' ? 40 : 30}"><span class="hint">10 m = about 98 kPa = 0.98 bar</span></div>`;
  const body = `<p class="small">On <b class="mono">${esc(l.id)}</b>, about ${Math.round(f * 100)}% along the pipe. The valve goes in line (never on a bend) and shows on the P&amp;ID and the isometric. Size it afterwards in the Valve sizing tab.</p><div class="fld"><label>Make / series</label><select data-mf="ser">${opts}</select></div><div class="fld"><label>Valve DN (mm)</label><input data-mf="dn" value="${mainDn}"><span class="hint">Pipe is DN${mainDn}. A smaller valve than the pipe is normal for control valves.</span></div>${setf}<div class="fld"><label>If the valve fails (loss of power or signal)</label><select data-mf="fail"><option value="fail_closed">Fail closed (holds the line full, stops drain-back)</option><option value="fail_open">Fail open (lets the surge pass)</option><option value="fail_last">Stay in last position</option></select></div>`;
  const r = await modal('Insert ' + VFN[fn].toLowerCase() + ' valve', body, [{ label: 'OK, insert', value: 'ok', pri: true }, { label: 'Cancel', value: 'no' }]); if (r.value !== 'ok') return;
  const I = r.inputs, props = { fail_position: I.fail, cv_function: fn, cv_series: I.ser, dn: +I.dn || mainDn, dn_own: true, manual: true, actuation: VSER[I.ser].self ? 'hydraulic_pilot' : 'electric' };
  if (fn === 'flow_control') props.cv_set_flow = +(+fin(I.set)).toFixed(6); else props.cv_set = +I.set;
  const e = addInlineOnLine(l.id, 'control_valve', f, props); if (!e) { toast('Could not insert on this line.'); return; }
  view.ins = null; touch(); select(e.id); updateInsBar(); toast(`${e.id} inserted on ${l.id}. Open the Valve sizing tab to size it, swap the make, and test the logic.`);
}

/* ======================================================================
   Valve sizing tab
   ====================================================================== */
const VLV = { id: null, ser: null, dn: null, sw: null, tests: null };
function vcvList() { return S.elements.filter(e => e.type === 'control_valve'); }
function vlvChart(w, h, title, xlab, series, mark, ylab) {
  const m = { l: 44, r: 10, t: 22, b: 30 }, W = w - m.l - m.r, H = h - m.t - m.b; let lo = Infinity, hi = -Infinity;
  series.forEach(s => s.p.forEach(q => { if (q[1] !== null && isFinite(q[1])) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } })); if (!isFinite(lo)) return '';
  if (hi - lo < 1e-6) hi = lo + 1; const pad = (hi - lo) * .08; lo -= pad; hi += pad; if (lo > 0 && lo < (hi - lo) * .6) lo = 0;
  const X = x => m.l + W * x, Y = y => m.t + H * (1 - (y - lo) / (hi - lo)), ticks = niceTicks(lo, hi, 4);
  let o = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;background:#fff;border:1px solid #e3e8ef;border-radius:6px"><text x="${m.l}" y="14" font-size="11" font-weight="700" fill="#14213d">${esc(title)}</text>`;
  ticks.forEach(t => { if (t < lo || t > hi) return; o += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(t)}" y2="${Y(t)}" stroke="#e3e8ef"/><text x="${m.l - 4}" y="${Y(t) + 3}" text-anchor="end" font-size="9" fill="#6b7280">${vF(t, Math.abs(hi - lo) < 10 ? 1 : 0)}</text>`; });
  [0, .2, .4, .6, .8, 1].forEach(x => { o += `<text x="${X(x)}" y="${h - 14}" text-anchor="middle" font-size="9" fill="#6b7280">${Math.round(x * 100)}</text>`; });
  o += `<text x="${m.l + W / 2}" y="${h - 3}" text-anchor="middle" font-size="9" fill="#6b7280">${esc(xlab)}</text>`;
  series.forEach(s => { const d = s.p.filter(q => q[1] !== null && isFinite(q[1])).map((q, i) => `${i ? 'L' : 'M'}${X(q[0]).toFixed(1)},${Y(q[1]).toFixed(1)}`).join(' '); o += `<path d="${d}" fill="none" stroke="${s.c}" stroke-width="2"${s.dash ? ' stroke-dasharray="5 3"' : ''}/>`; });
  if (mark && mark.op !== undefined) { const x = X(mark.op); o += `<line x1="${x}" x2="${x}" y1="${m.t}" y2="${m.t + H}" stroke="#17794a" stroke-width="2"/><text x="${x + 3}" y="${m.t + H - 4}" font-size="8" fill="#17794a">working point</text>`; }
  if (mark && mark.th !== undefined) { const x = X(mark.th); o += `<line id="${mark.id || ''}" x1="${x}" x2="${x}" y1="${m.t}" y2="${m.t + H}" stroke="#c0392b" stroke-dasharray="3 3"/>`; }
  const lx = m.l + 4; series.forEach((s, i) => { o += `<rect x="${lx}" y="${m.t + 2 + i * 12}" width="10" height="3" fill="${s.c}"/><text x="${lx + 14}" y="${m.t + 7 + i * 12}" font-size="9" fill="#14213d">${esc(s.n)}</text>`; });
  return o + '</svg>';
}

/* ---------- cross-section drawing; th = opening 0..1, f = animation phase for the moving water ---------- */
function vXsec(s, th, d, f) {
  const INK = '#14213d', open = th > .04, bub = d.sg < 1.5 && open && d.dH > 1, rev = !!d.rev, alarm = !!d.alarm, STEEL = '#cfd5df', BRASS = '#d9a93b';
  const hm = Math.max(d.Hu, d.Hd, 10), wc = h => `hsl(210,78%,${Math.round(90 - 32 * Math.max(0, Math.min(1, h / hm)))}%)`, cU = wc(d.Hu), cD = wc(d.Hd), mixc = wc((d.Hu * (1 - th) + d.Hd * th)), WD = '#1f5fbf';
  let dn = '', ftf = ''; try { dn = (VLV && VLV.dn) || num(E(VLV.id).dn) || ''; const q = vcvFtf(E(VLV.id), dn || 100); if (q) ftf = q.ftf; } catch (x) { }
  const parts = vPartList(s), model = (s.make ? s.make.split(' ')[0] + ' ' : '') + s.model, glb = s.body === 'globe', dia = glb && s.top === 'diaphragm';
  const cy = 380, ow = alarm ? 2.2 : 1.3, ol = alarm ? '#c0392b' : INK;
  let o = `<svg viewBox="0 0 840 560" style="width:100%;max-width:900px;background:#fff;border:1px solid #c9d1dd;border-radius:4px" id="vxs" font-family="IBM Plex Sans, Arial, sans-serif"><defs><pattern id="vhat" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f7f8fa"/><line x1="0" y1="0" x2="0" y2="6" stroke="#5b6475" stroke-width=".9"/></pattern><marker id="vxa" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${INK}"/></marker><marker id="vxb" markerWidth="8" markerHeight="8" refX="1" refY="4" orient="auto"><path d="M8,0 L0,4 L8,8 z" fill="${INK}"/></marker></defs>`;
  const H = (x, y, w, h, r) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"${r ? ` rx="${r}"` : ''} fill="url(#vhat)" stroke="${ol}" stroke-width="${ow}"/>`, Wt = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
  const cl = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#c0392b" stroke-width=".7" stroke-dasharray="16 3 3 3"/>`;
  const dots = (path, n, speed) => { let q = ''; if (!open) return q; const pp = rev ? path.slice().reverse() : path, L = pp.reduce((a, p, k) => k ? a + Math.hypot(p[0] - pp[k - 1][0], p[1] - pp[k - 1][1]) : 0, 0); for (let i = 0; i < n; i++) { const t = ((i / n) + f * speed) % 1; let acc = t * L, pt = pp[0]; for (let k = 1; k < pp.length; k++) { const sl = Math.hypot(pp[k][0] - pp[k - 1][0], pp[k][1] - pp[k - 1][1]); if (acc <= sl) { const u = sl ? acc / sl : 0; pt = [pp[k - 1][0] + (pp[k][0] - pp[k - 1][0]) * u, pp[k - 1][1] + (pp[k][1] - pp[k - 1][1]) * u]; break; } acc -= sl; pt = pp[k]; } q += `<circle cx="${pt[0].toFixed(1)}" cy="${pt[1].toFixed(1)}" r="2.4" fill="#fff" stroke="${WD}" stroke-width="1"/>`; } return q; };
  const bal = (n, bx, by, tx, ty) => `<g><line x1="${bx}" y1="${by}" x2="${tx}" y2="${ty}" stroke="#44506a" stroke-width=".8"/><circle cx="${tx}" cy="${ty}" r="2.2" fill="#44506a"/><circle cx="${bx}" cy="${by}" r="11" fill="#fff" stroke="${INK}" stroke-width="1.3"/><text x="${bx}" y="${by + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${INK}">${n}</text></g>`;
  const tube = (p, c) => `<path d="${p}" fill="none" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="${p}" fill="none" stroke="${c}" stroke-width="4" stroke-linejoin="round"/>`;
  const gauge = (x, y, lab, val, c) => { const fr = Math.max(0, Math.min(1, val / hm)), a = (-210 + 240 * fr) * Math.PI / 180; return `<g><line x1="${x}" y1="${y + 20}" x2="${x}" y2="${y + 40}" stroke="${INK}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="21" fill="#fff" stroke="${INK}" stroke-width="1.5"/><line x1="${x}" y1="${y}" x2="${(x + 15 * Math.cos(a)).toFixed(1)}" y2="${(y + 15 * Math.sin(a)).toFixed(1)}" stroke="${c}" stroke-width="2.5"/><text x="${x}" y="${y + 12}" text-anchor="middle" font-size="8" font-weight="700" fill="${INK}">${vF(val, 1)} m</text><text x="${x}" y="${y - 25}" text-anchor="middle" font-size="9" fill="#44506a">${lab}</text></g>`; };
  const dimH = (x1, x2, y, t) => `<g><line x1="${x1}" y1="${y - 8}" x2="${x1}" y2="${y + 6}" stroke="${INK}" stroke-width=".7"/><line x1="${x2}" y1="${y - 8}" x2="${x2}" y2="${y + 6}" stroke="${INK}" stroke-width=".7"/><line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${INK}" stroke-width=".8" marker-start="url(#vxb)" marker-end="url(#vxa)"/><rect x="${(x1 + x2) / 2 - 38}" y="${y - 7}" width="76" height="14" fill="#fff"/><text x="${(x1 + x2) / 2}" y="${y + 3.5}" text-anchor="middle" font-size="10" fill="${INK}">${t}</text></g>`;
  const dimV = (x, y1, y2, t) => `<g><line x1="${x - 6}" y1="${y1}" x2="${x + 6}" y2="${y1}" stroke="${INK}" stroke-width=".7"/><line x1="${x - 6}" y1="${y2}" x2="${x + 6}" y2="${y2}" stroke="${INK}" stroke-width=".7"/><line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${INK}" stroke-width=".8" marker-start="url(#vxb)" marker-end="url(#vxa)"/><rect x="${x - 17}" y="${(y1 + y2) / 2 - 7}" width="34" height="14" fill="#fff"/><text x="${x}" y="${(y1 + y2) / 2 + 3.5}" text-anchor="middle" font-size="10" fill="${INK}">${t}</text></g>`;
  const bolt = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="7" fill="${STEEL}" stroke="${INK}" stroke-width="1"/><rect x="${x - 6}" y="${y - 2}" width="6" height="11" fill="#9aa1ad" stroke="${INK}" stroke-width=".8"/><rect x="${x + w}" y="${y - 2}" width="6" height="11" fill="#9aa1ad" stroke="${INK}" stroke-width=".8"/>`;
  const dial = (x, y, r) => { const a = Math.PI - th * Math.PI; return `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="#2f6fed" stroke-width="1.6"/><path d="M${x - r + 4} ${y + 3} A${r - 4} ${r - 4} 0 0 1 ${x + r - 4} ${y + 3}" fill="none" stroke="#c9d1dd"/><line x1="${x}" y1="${y + 3}" x2="${(x + (r - 5) * Math.cos(a)).toFixed(1)}" y2="${(y + 3 - (r - 5) * Math.sin(a)).toFixed(1)}" stroke="#c0392b" stroke-width="2"/><text x="${x}" y="${y + r - 5}" text-anchor="middle" font-size="7" fill="${INK}">${vF(th * 100, 0)}%</text>`; };
  // pipes, flanges, bolts (common)
  const pipes = (xa, xb, fl) => { let q = Wt(40, cy - 44, xa - 40, 88, cU) + Wt(xb, cy - 44, 800 - xb, 88, cD) + H(40, cy - 56, xa - 40, 12) + H(40, cy + 44, xa - 40, 12) + H(xb, cy - 56, 800 - xb, 12) + H(xb, cy + 44, 800 - xb, 12); q += H(xa - 20, cy - 80, 20, 160) + H(xb, cy - 80, 20, 160); q += `<path d="M44 ${cy - 62} l8 -10 l8 20 l8 -20 l8 10 M44 ${cy + 62} l8 -10 l8 20 l8 -20 l8 10" fill="none" stroke="${INK}" stroke-width=".9"/>`; return q; };
  if (glb) {
    const L = th * 34, py = 246 - L, dia_y = 214 - L;
    o += `<path d="M200 460 L200 300 L222 300 L222 176 L618 176 L618 300 L640 300 L640 460 Z" fill="url(#vhat)" stroke="${ol}" stroke-width="${ow}"/>`;
    o += `<path d="M200 336 L230 336 L230 296 L420 296 L420 424 L200 424 Z" fill="${cU}" stroke="${ol}" stroke-width="${ow}"/><path d="M440 250 L610 250 L610 336 L640 336 L640 424 L610 424 L440 424 Z" fill="${cD}" stroke="${ol}" stroke-width="${ow}"/><path d="M300 296 V250 H400 V296 Z" fill="${cU}"/>`;
    o += `<path d="M236 ${dia_y} V176 H604 V${dia_y} Z" fill="none"/><path d="M236 250 V176 H610 V250 H440 H400 V250 H300 V250 Z" fill="${cD}" stroke="none"/><path d="M236 250 H286 M414 250 H610" stroke="${ol}" stroke-width="${ow}"/>`;
    o += Wt(237, 177, 372, dia_y - 177 > 0 ? dia_y - 177 : 0, mixc);
    o += `<path d="M300 296 V250 M400 296 V250" stroke="${ol}" stroke-width="${ow}"/>` + `<rect x="286" y="246" width="16" height="16" fill="${STEEL}" stroke="${INK}" stroke-width="1.2"/><rect x="398" y="246" width="16" height="16" fill="${STEEL}" stroke="${INK}" stroke-width="1.2"/>`;
    // pipes and flanges
    o += Wt(40, cy - 44, 160, 88, cU) + Wt(640, cy - 44, 160, 88, cD) + H(40, cy - 56, 140, 12) + H(40, cy + 44, 140, 12) + H(660, cy - 56, 140, 12) + H(660, cy + 44, 140, 12) + H(180, cy - 80, 20, 160) + H(640, cy - 80, 20, 160);
    o += bolt(176, 304, 54) + bolt(176, 449, 54) + bolt(612, 304, 54) + bolt(612, 449, 54);
    // cover and plug
    if (dia) {
      o += `<path d="M226 178 L226 150 Q226 100 420 100 Q614 100 614 150 L614 178 Z" fill="url(#vhat)" stroke="${ol}" stroke-width="${ow}"/><path d="M242 ${dia_y} L242 152 Q242 114 420 114 Q598 114 598 152 L598 ${dia_y} Z" fill="${mixc}" stroke="${ol}" stroke-width="${ow}"/>`;
      o += `<path d="M242 ${dia_y} Q330 ${dia_y + 6} 380 ${dia_y} Q420 ${dia_y - 4} 460 ${dia_y} Q520 ${dia_y + 6} 598 ${dia_y}" fill="none" stroke="#111" stroke-width="3.4"/>`;
      let sp = `M420 ${dia_y - 4}`; const nn = 9, top = 122; for (let i = 1; i <= nn; i++) sp += ` L${420 + (i % 2 ? 26 : -26)} ${(dia_y - 4) - (dia_y - 4 - top) * i / nn}`; o += `<path d="${sp} L420 ${top}" fill="none" stroke="#6b7280" stroke-width="2.2"/>`;
      o += `<rect x="352" y="${dia_y - 2}" width="136" height="${py + 10 - dia_y}" fill="${BRASS}" stroke="${INK}" stroke-width="1.2" opacity="0"/>`;
      o += `<rect x="406" y="60" width="12" height="${py - 60}" fill="${STEEL}" stroke="${INK}" stroke-width="1.1"/><rect x="402" y="${60 - 0}" width="20" height="8" fill="#e74c3c" stroke="${INK}" stroke-width="1"/><text x="448" y="68" font-size="8" fill="#44506a">travel ${vF(th * 100, 0)}%</text>`;
    } else {
      o += `<path d="M226 178 L226 150 L290 130 L350 130 L350 108 L490 108 L490 130 L550 130 L614 150 L614 178 Z" fill="url(#vhat)" stroke="${ol}" stroke-width="${ow}"/>`;
      o += `<rect x="${406}" y="60" width="16" height="${py - 60}" fill="${STEEL}" stroke="${INK}" stroke-width="1.1"/>`;
      o += `<rect x="368" y="40" width="102" height="68" rx="3" fill="#dde8fb" stroke="#2f6fed" stroke-width="1.6" opacity="0"/>`;
      o += ``;
      // yoke posts and actuator
      o += `<rect x="352" y="60" width="10" height="48" fill="${STEEL}" stroke="${INK}" stroke-width="1.1"/><rect x="470" y="60" width="10" height="48" fill="${STEEL}" stroke="${INK}" stroke-width="1.1"/>`;
    }
    o += `<rect x="282" y="${py - 16}" width="140" height="16" rx="2" fill="${BRASS}" stroke="${INK}" stroke-width="1.3"/><path d="M304 ${py} L396 ${py} L386 ${py + 16} L314 ${py + 16} Z" fill="${BRASS}" stroke="${INK}" stroke-width="1.3" transform="translate(10 0)"/>`.replace('translate(10 0)', '');
    // the main flow path through the valve
    o += dots([[60, cy], [220, cy], [350, cy], [350, 272], [350, 234 - L], [520, 234 - L], [520, 330], [560, cy], [780, cy]], 14, 1);
    if (open && th < .5) for (let i = 0; i < 4; i++) o += `<path d="M${430 + i * 22} ${232 - L} q6 -5 12 0 t12 0" fill="none" stroke="${WD}" stroke-width="1.2"/>`;
    if (bub) for (let i = 0; i < 8; i++) o += `<circle cx="${402 + ((i * 17 + f * 300) % 90)}" cy="${224 - L + (i * 7) % 20}" r="${2 + i % 3}" fill="#fff" stroke="#c0392b" stroke-width=".8"/>`;
    o += cl(40, cy, 800, cy);
    if (dia) {
      // pilot circuit
      o += tube(`M130 ${cy - 56} V150 H226`, cU) + `<rect x="122" y="${cy - 118}" width="16" height="22" rx="3" fill="#fff" stroke="${INK}" stroke-width="1.3"/><path d="M122 ${cy - 112} L138 ${cy - 102} M138 ${cy - 112} L122 ${cy - 102}" stroke="${INK}" stroke-width="1"/>`;
      o += `<g transform="translate(130,215)"><path d="M-8 -7 L8 7 L8 -7 L-8 7 Z" fill="#fff" stroke="${INK}" stroke-width="1.3"/></g>`;
      o += `<rect x="650" y="84" width="124" height="62" rx="5" fill="#fff6e5" stroke="#e67e22" stroke-width="1.6"/><text x="712" y="106" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">PILOT</text><text x="712" y="121" text-anchor="middle" font-size="8.5" fill="#44506a">${d.set !== undefined && d.set !== null ? 'set ' + vF(d.set, 1) : 'spring and diaphragm'}</text><text x="712" y="134" text-anchor="middle" font-size="8" fill="#44506a">senses downstream</text>`;
      o += tube(`M650 112 H598`, mixc) + `<g transform="translate(626,112)"><path d="M-8 -7 L8 7 L8 -7 L-8 7 Z" fill="#fff" stroke="${INK}" stroke-width="1.3"/></g>`;
      o += tube(`M730 146 V${cy - 56}`, cD) + tube(`M756 146 V${cy - 56}`, cD) + `<text x="762" y="200" font-size="8" fill="#44506a">sense / drain</text>`;
      o += dots([[130, cy - 56], [130, 150], [226, 150]], 5, .3) + dots([[650, 112], [600, 112]], 3, .3);
      o += bal(1, 330, 472, 330, 452) + bal(2, 270, 276, 292, 255) + bal(3, 180, 238, 288, py - 6) + bal(4, 190, 110, 240, 130) + bal(5, 500, 80, 440, 140) + bal(6, 470, 40, 420, 56) + bal(7, 790, 70, 770, 100) + bal(8, 80, 200, 122, 215) + bal(9, 80, 130, 130, 120) + bal(10, 165, 250, 136, cy - 96) + bal(11, 150, 472, 190, 456) + bal(12, 700, 472, 650, 456);
    } else {
      o += `<rect x="352" y="26" width="128" height="34" rx="4" fill="#dde8fb" stroke="#2f6fed" stroke-width="1.6"/><text x="416" y="39" text-anchor="middle" font-size="9" font-weight="700" fill="${INK}">LINEAR ACTUATOR</text><text x="416" y="51" text-anchor="middle" font-size="7.5" fill="#44506a">Rotork-type</text>` + dial(520, 44, 15) + `<rect x="480" y="30" width="26" height="26" fill="#cfe0ff" stroke="#2f6fed"/><circle cx="330" cy="44" r="15" fill="#fff" stroke="#1c3f94" stroke-width="2"/><line x1="315" y1="44" x2="345" y2="44" stroke="#1c3f94"/><line x1="330" y1="29" x2="330" y2="59" stroke="#1c3f94"/>`;
      o += bal(1, 330, 472, 330, 452) + bal(2, 270, 276, 292, 255) + bal(3, 360, 150, 380, py - 8) + bal(4, 440, 90, 412, 90) + bal(5, 560, 140, 500, 120) + bal(6, 330, 96, 356, 90) + bal(7, 600, 40, 480, 40) + bal(8, 570, 72, 506, 46) + bal(9, 280, 44, 316, 44) + bal(10, 560, 100, 530, 50) + bal(11, 150, 472, 190, 456) + bal(12, 700, 472, 650, 456);
    }
    o += dimH(200, 640, 486, ftf ? `${ftf} mm` : 'face to face');
  } else {
    const cx = 420, ang = (1 - th) * 90, sr = Math.max(3, 42 * Math.sin(th * Math.PI / 2)), ball = s.body === 'ball', xa = 288, xb = 552;
    o += Wt(40, cy - 44, xa - 40, 88, cU) + Wt(xb, cy - 44, 800 - xb, 88, cD) + H(40, cy - 56, xa - 60, 12) + H(40, cy + 44, xa - 60, 12) + H(xb + 20, cy - 56, 800 - xb - 20, 12) + H(xb + 20, cy + 44, 800 - xb - 20, 12) + H(xa - 20, cy - 80, 20, 160) + H(xb, cy - 80, 20, 160);
    o += `<path d="M44 ${cy - 62} l8 -10 l8 20 l8 -20 l8 10 M44 ${cy + 62} l8 -10 l8 20 l8 -20 l8 10" fill="none" stroke="${INK}" stroke-width=".9"/>`;
    o += H(xa, cy - 80, 24, 160) + H(xb - 24, cy - 80, 24, 160) + H(312, cy - 62, 216, 20) + H(312, cy + 42, 216, 20);
    o += Wt(xa, cy - 44, xb - xa, 88, mixc) + Wt(xa, cy - 44, cx - xa, 88, cU) + Wt(cx, cy - 44, xb - cx, 88, cD);
    o += H(390, 296, 60, 28) + H(392, 436, 56, 26) + `<rect x="394" y="${cy - 62}" width="52" height="4" fill="none"/>`;
    o += `<rect x="312" y="${cy - 44}" width="216" height="4" fill="#15171b"/><rect x="312" y="${cy + 40}" width="216" height="4" fill="#15171b"/>`;
    o += bolt(xa - 26, cy - 72, 58) + bolt(xa - 26, cy + 66, 58) + bolt(xb - 32, cy - 72, 58) + bolt(xb - 32, cy + 66, 58);
    if (ball) { o += `<rect x="364" y="${cy - 44}" width="10" height="88" fill="#f2f2ee" stroke="${INK}" stroke-width="1"/><rect x="466" y="${cy - 44}" width="10" height="88" fill="#f2f2ee" stroke="${INK}" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="48" fill="#dfe5ee" stroke="${INK}" stroke-width="1.6"/><g transform="rotate(${ang} ${cx} ${cy})"><rect x="${cx - 48}" y="${cy - 26}" width="96" height="52" fill="${mixc}" stroke="${INK}" stroke-width="1"/><path d="M${cx - 48} ${cy - 26} L${cx - 30} ${cy} L${cx - 48} ${cy + 26} Z" fill="#ffb347" stroke="${INK}" stroke-width=".8"/></g>`; }
    else o += `<g><ellipse cx="${cx}" cy="${cy}" rx="${sr.toFixed(1)}" ry="43" fill="${BRASS}" stroke="${INK}" stroke-width="1.4"/><ellipse cx="${cx}" cy="${cy}" rx="${Math.max(1, sr * .55).toFixed(1)}" ry="40" fill="#f2d27b" opacity=".8"/></g>`;
    o += `<rect x="${cx - 7}" y="150" width="14" height="${cy + 52 - 150}" fill="${STEEL}" stroke="${INK}" stroke-width="1.2" opacity=".92"/><circle cx="${cx}" cy="${cy}" r="9" fill="#9aa1ad" stroke="${INK}" stroke-width="1.2"/>`;
    o += H(384, 284, 72, 12) + `<rect x="${cx - 24}" y="248" width="48" height="12" fill="${STEEL}" stroke="${INK}" stroke-width="1.2"/><rect x="${cx - 18}" y="262" width="36" height="20" fill="#9aa1ad" stroke="${INK}" stroke-width="1.2"/>` + H(380, 238, 80, 10);
    o += `<rect x="372" y="164" width="96" height="74" rx="5" fill="#dde8fb" stroke="#2f6fed" stroke-width="1.8"/>` + dial(cx, 202, 20) + `<rect x="468" y="186" width="92" height="40" rx="5" fill="#cfe0ff" stroke="#2f6fed" stroke-width="1.8"/>` + [0, 1, 2, 3, 4].map(i => `<line x1="${480 + i * 14}" y1="188" x2="${480 + i * 14}" y2="224" stroke="#7aa0e8"/>`).join('') + `<circle cx="338" cy="204" r="24" fill="none" stroke="#1c3f94" stroke-width="3"/><line x1="314" y1="204" x2="362" y2="204" stroke="#1c3f94" stroke-width="2"/><line x1="338" y1="180" x2="338" y2="228" stroke="#1c3f94" stroke-width="2"/><rect x="362" y="198" width="10" height="12" fill="#9aa1ad" stroke="${INK}"/><rect x="440" y="146" width="52" height="18" rx="3" fill="#e8eefb" stroke="#2f6fed" stroke-width="1.6"/>`;
    const px = 690; o += `<line x1="${px}" y1="${cy - 56}" x2="${px}" y2="300" stroke="${INK}" stroke-width="3"/><circle cx="${px}" cy="288" r="14" fill="#fff" stroke="#7b3fb8" stroke-width="2"/><text x="${px}" y="291" text-anchor="middle" font-size="9" font-weight="700" fill="#7b3fb8">PT</text>`;
    o += `<rect x="600" y="64" width="160" height="60" rx="5" fill="#f3eaff" stroke="#7b3fb8" stroke-width="1.8"/><text x="680" y="84" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">PID CONTROLLER</text><text x="680" y="99" text-anchor="middle" font-size="8.5" fill="#44506a">${d.set !== undefined && d.set !== null ? 'set ' + vF(d.set, 1) + '  ' : ''}process ${vF(d.Hd, 1)} m</text><text x="680" y="113" text-anchor="middle" font-size="8" fill="#44506a">4-20 mA out to actuator</text>`;
    o += `<path d="M${px} 274 V124" fill="none" stroke="#7b3fb8" stroke-width="1.6" stroke-dasharray="5 3"/><path d="M600 94 H530 V186" fill="none" stroke="#7b3fb8" stroke-width="1.6" stroke-dasharray="5 3"/>`;
    if (open) { const sp = (Math.sin(f * 6) * .5 + .5); o += `<circle cx="${px}" cy="${(274 - sp * 150).toFixed(1)}" r="3.5" fill="#7b3fb8"/>`; }
    o += [-24, 0, 24].map(y => dots([[60, cy + y], [cx - 50, cy + y], [cx, cy + y * Math.max(.15, th * .8)], [cx + 50, cy + y], [780, cy + y]], 6, 1.2)).join('') + cl(40, cy, 800, cy);
    const B = ball ? [[1, 330, 472, 360, 460], [2, 300, 250, 369, 340], [3, 330, 300, 395, 345], [4, 500, 300, 435, 290], [5, 500, 290, 440, 254], [6, 540, 270, 450, 243], [7, 470, 140, 450, 170], [8, 580, 170, 540, 190], [9, 330, 150, 330, 182], [10, 520, 110, 490, 150], [11, 790, 96, 762, 96], [12, 740, 288, 704, 288], [13, 745, 205, 692, 205], [14, 220, 472, 270, 458], [15, 640, 472, 560, 458]] : [[1, 330, 472, 360, 460], [2, 300, 250, 345, cy + 44], [3, 330, 300, cx + 2, cy - 24], [4, 520, 300, 427, 250], [5, 500, 290, 440, 270], [6, 540, 270, 456, 243], [7, 470, 140, 450, 170], [8, 580, 170, 540, 190], [9, 330, 150, 322, 190], [10, 520, 110, 484, 155], [11, 790, 96, 762, 96], [12, 740, 288, 704, 288], [13, 745, 205, 692, 205], [14, 220, 472, 270, 458], [15, 640, 472, 560, 458]];
    B.forEach(b => o += bal(b[0], b[1], b[2], b[3], b[4]));
    o += dimH(xa, xb, 486, 'face to face');
  }
  o += gauge(glb ? 70 : 110, 262, 'inlet', d.Hu, '#c0392b') + gauge(glb ? 790 : 640, 262, 'outlet', d.Hd, '#17794a');
  o += dimV(36, cy - 44, cy + 44, dn ? 'DN' + dn : 'bore');
  o += `<path d="M44 ${cy + 80} H110" stroke="${rev ? '#c0392b' : '#1f5fbf'}" stroke-width="3" marker-${rev ? 'start' : 'end'}="url(#vxa)"/><text x="116" y="${cy + 84}" font-size="10" font-weight="700" fill="${rev ? '#c0392b' : INK}">${rev ? 'REVERSE FLOW' : 'FLOW'}</text>`;
  if (alarm) o += `<text x="420" y="${cy + 108}" text-anchor="middle" font-size="11" font-weight="700" fill="#c0392b">${esc(d.alarm)}</text>`;
  // sheet frame and title block
  o += `<rect x="3" y="3" width="834" height="554" fill="none" stroke="${INK}" stroke-width="1.6"/><rect x="520" y="498" width="316" height="58" fill="#fff" stroke="${INK}" stroke-width="1.2"/><line x1="520" y1="514" x2="836" y2="514" stroke="${INK}"/><line x1="520" y1="535" x2="836" y2="535" stroke="${INK}"/><line x1="660" y1="535" x2="660" y2="556" stroke="${INK}"/><line x1="750" y1="535" x2="750" y2="556" stroke="${INK}"/>`;
  o += `<text x="528" y="510" font-size="10.5" font-weight="700" fill="${INK}">SECTION THROUGH ${esc(model.toUpperCase())}${dn ? ' DN' + dn : ''}</text><text x="528" y="527" font-size="8.2" fill="#44506a">${esc(s.label || '')} | opening ${vF(th * 100, 0)}% | Q ${vF(fv(d.Q), 1)} ${fL()} | drop ${vF(d.dH, 1)} m</text><text x="528" y="548" font-size="8.5" fill="#44506a">Scale: NTS</text><text x="668" y="548" font-size="8.5" fill="#44506a">Rev: A</text><text x="758" y="548" font-size="8.5" fill="#44506a">Sheet 1 of 1</text>`;
  o += `<text x="12" y="15" font-size="8" fill="#6b7280">Section view. Hatching = cast metal in section; blue = water, darker blue = higher pressure. Item numbers match the 3D model and the parts list. Indicative, not for manufacture.</text>`;
  return o + '</svg>';
}
function ctrlBox(x, y, d) { return `<rect x="${x}" y="${y}" width="150" height="50" rx="6" fill="#f3eaff" stroke="#7b3fb8" stroke-width="2"/><text x="${x + 75}" y="${y + 18}" text-anchor="middle" font-size="10" font-weight="700" fill="#14213d">Controller (PID)</text><text x="${x + 75}" y="${y + 33}" text-anchor="middle" font-size="9" fill="#14213d">4-20 mA to the actuator</text><path d="M${x + 150} ${y + 25} H${x + 170}" stroke="#7b3fb8" stroke-width="2" stroke-dasharray="4 3"/><text x="${x + 75}" y="${y + 45}" text-anchor="middle" font-size="8" fill="#6b7280">transmitter on the outlet</text>`; }

/* ---------- logic tests: what can happen when the valve opens, closes or fails ---------- */
function vRatingM(l) { const pn = num(lget(l, 'pressure_class')); return pn ? pn * 10.197 : null; }
async function vlvRunTests(e) {
  const rows = [], add = (t, lvl, d) => rows.push({ t, lvl, d });
  const net = hydBuild(), base = hydSteady(net, {}), b = vState(net, base, e.id), sr = vcvSer(e), dn = num(e.dn) || 100, fn = e.cv_function;
  if (!b) return [{ t: 'Model', lvl: 'bad', d: 'The valve is not in line on a connected pipe, so no test can run.' }];
  const upL = ins(e.id)[0], dnL = outs(e.id)[0], rU = upL ? vRatingM(upL) : null, rD = dnL ? vRatingM(dnL) : null, A = b.A, kvs = vcvKv(e, dn);
  const Kopen = kvs ? vcvKfromKv(kvs, A) : net.elems[e.id].K, reg = base.regs && base.regs[e.id];
  add('Normal operation', reg && /closed/.test(reg.state) ? 'bad' : 'ok', `Flow ${fq(b.Q, 1)}, upstream ${vF(b.Hu, 1)} m, downstream ${vF(b.Hd, 1)} m, drop ${vF(b.dH, 1)} m. ${reg ? 'Regulation: ' + reg.state + '.' : 'No set point entered: the valve is fully open in the model.'}`);
  const ro = hydSteady(net, { fixK: { [e.id]: Kopen } }), so = vState(net, ro, e.id);
  { const over = rD && so.Hd > rD, lvl = over ? 'bad' : (so.Hd - b.Hd > 5 || so.Q > b.Q * 1.3) ? 'warn' : 'ok';
    add('Valve fails or is forced fully open', lvl, `Flow rises from ${fq(b.Q, 1)} to ${fq(so.Q, 1)}; downstream pressure goes from ${vF(b.Hd, 1)} to ${vF(so.Hd, 1)} m${rD ? ` against a downstream rating of ${vF(rD, 0)} m` : ''}. ${over ? 'The downstream pipe is overpressured: fit a relief (Bermad 73Q type) or a second pressure reducing stage.' : fn === 'pressure_reducing' && so.Hd - b.Hd > 5 ? 'Downstream sees much higher pressure than the set point: confirm the downstream rating and add a relief valve.' : 'The downstream side tolerates it.'}`); }
  const rc = hydSteady(net, { fixK: { [e.id]: 1e7 } }), sc = vState(net, rc, e.id);
  { const over = rU && sc.Hu > rU, lvl = over ? 'bad' : sc.Hu - b.Hu > 10 ? 'warn' : 'ok';
    add('Valve closes (or fails closed)', lvl, `Flow stops. Upstream pressure goes from ${vF(b.Hu, 1)} to ${vF(sc.Hu, 1)} m${rU ? ` against an upstream rating of ${vF(rU, 0)} m` : ''}${sc.pumpH ? `; the pump runs back toward shut-off head (${vF(sc.pumpH, 0)} m)` : ''}. ${over ? 'Dead-head pressure exceeds the pipe rating: add a pressure relief or a pump control interlock.' : 'The upstream rating holds.'} Downstream of the valve the line is cut off from supply: if it drains to a lower point it can go to vacuum, so check air valves downstream (see the surge test).`); }
  if (reg && fn === 'pressure_sustaining' && /closed/.test(reg.state)) add('Sustaining set point reachable', 'bad', `The source cannot lift the upstream pressure to ${reg.set} m: the valve would stay shut and starve the downstream. Lower the set point or add pumping head.`);
  if (reg && fn === 'pressure_reducing' && reg.state === 'open') add('Reducing set point', 'warn', `Downstream pressure is already below ${reg.set} m with the valve fully open, so the valve is not reducing anything. Check the set point or whether the valve is needed.`);
  const dsg = vSigma(b.Hu, b.dH), cav = vSigmaTxt(dsg); add('Cavitation at the working point', cav[1] === 'ok' ? 'ok' : cav[1], `Index sigma = ${dsg > 50 ? 'no pressure drop' : vF(dsg, 2)} (${cav[0]}). Rule of thumb: above 2.5 clean, 1.5 to 2.5 noisy, below 1.5 damaging, below 1 choked.`);
  if (sr && sr.minDp && b.dH * 9.81 / 100 < sr.minDp) add('Minimum pressure drop for a hydraulic valve', 'warn', `Drop ${vF(b.dH, 1)} m is below ${sr.minDp} bar (${vF(sr.minDp * 10.2, 0)} m). The pilot may hunt or the valve may not open fully.`);
  const kvr = b.dH > .001 ? Math.abs(b.Q) * 3.6 / Math.sqrt(b.dH / 10.197) : 0, th = kvs && kvr ? vcvTheta(kvr, kvs, sr ? sr.R : 50) : null;
  if (th !== null) add('Valve size against duty', th < .15 || th > .9 ? 'warn' : 'ok', `Needs Kv ${vF(kvr, 0)} against ${vF(kvs, 0)} when fully open: about ${vF(th * 100, 0)}% open. Good control sits between 30 and 80%.`);
  await new Promise(r => setTimeout(r, 20));
  try {
    const res = hydRun('trip', { noKeep: true, noBase: true }), el = res.net.elems[e.id], ids = [upL, dnL].filter(Boolean).map(x => x.id), pr = res.tr.pipes.filter(p => ids.includes(p.id));
    const rev = el ? el.revMax * 1000 : 0, revT = el ? el.revT : 0, pmin = pr.length ? Math.min(...pr.map(p => p.pmin)) : null, pmax = pr.length ? Math.max(...pr.map(p => p.pmax)) : null;
    const bf = rev > Math.max(.2, Math.abs(b.Q) * .005);
    add('Pump trip: backflow through the valve', bf ? 'bad' : 'ok', bf ? `Flow reverses through the valve (peak ${fq(rev, 1)} for ${vF(revT, 1)} s). A pressure reducing, sustaining or flow control valve does not stop backflow by itself. Use the version with a check feature (Bermad option with check) or put a check valve in series, and expect the pipeline to drain back toward the source.` : 'No reverse flow through this valve during the pump shutdown run.');
    const vac = pmin !== null && pmin < -50;
    add('Pump trip: vacuum at the valve', pmin !== null && pmin <= -95 ? 'bad' : vac ? 'warn' : 'ok', pmin === null ? 'No pipe data.' : `Lowest pressure next to the valve ${vF(pmin, 0)} kPa${pmin <= -95 ? ' (vapour pressure: column separation)' : ''}. ${vac ? 'Add an anti-surge air valve on the high point near the valve.' : 'No vacuum concern.'}`);
    const rating = rU || rD, ov = rating && pmax !== null && pmax > rating * 9.81;
    add('Pump trip: surge pressure at the valve', ov ? 'bad' : 'ok', pmax === null ? '-' : `Highest pressure next to the valve ${vF(pmax, 0)} kPa${rating ? ` against a rating of ${vF(rating * 9.81, 0)} kPa` : ''}.`);
  } catch (x) { add('Pump trip simulation', 'warn', 'Could not run: ' + x.message); }
  return rows;
}

/* ======================================================================
   Pane
   ====================================================================== */
const lvl = { ok: ['#17794a', 'OK'], warn: ['#c26a10', 'CHECK'], bad: ['#c0392b', 'FAIL'], info: ['#6b7280', 'NOTE'] };
function vNearFtf(dn) { try { const t = FTF.control; return t[nearestDN(t, dn)]; } catch (x) { return null; } }
function vlvCompute(e) {
  const ser = VLV.ser && VSER[VLV.ser] ? VLV.ser : e.cv_series, dn = VLV.dn || num(e.dn) || 100;
  const sig = JSON.stringify([S.elements, S.lines, S.defaults, S.sys, e.id, ser, dn, HYD.p.off]);
  if (VLV.sw && VLV.sig === sig) return VLV.sw;
  const props = { cv_series: ser, dn }; if (ser !== e.cv_series) props.cv_kv = null;
  let sw; try { sw = vSweep(e, props); } catch (x) { console.error(x); sw = { error: x.message }; }
  if (sw && !sw.error) { sw.sizeRows = vSizeAt(sw, sw.kvs, sw.s.R, dn); sw.dnTab = vDnTable(sw, e); sw.ser = ser; sw.dnUsed = dn; }
  VLV.sw = sw; if (VLV.sig !== sig) VLV.surge = null; VLV.sig = sig; return sw;
}
function vlvRender() {
  const host = $('#valvePane'); if (!host) return; const cvs = vcvList();
  if (!cvs.length) { host.innerHTML = `<div class="hyd"><h3>Valve sizing</h3><div class="hmsg">There is no control valve on the P&amp;ID yet. On the P&amp;ID tab use <b>Insert on a pipe</b> and pick <b>Pressure reducing</b>, <b>Pressure sustaining</b> or <b>Flow control</b>, then click the pipe where it goes. The valve then shows on the isometric and appears here to size and test.</div></div>`; host.onclick = ev => { }; return; }
  if (!VLV.id || !E(VLV.id) || E(VLV.id).type !== 'control_valve') { VLV.id = cvs[0].id; VLV.ser = null; VLV.dn = null; }
  const e = E(VLV.id), ser = VLV.ser && VSER[VLV.ser] ? VLV.ser : e.cv_series, s = VSER[ser], dn = VLV.dn || num(e.dn) || 100, fn = e.cv_function;
  const head = `<div class="hyd"><div class="hbar"><h3 style="margin:0">Valve sizing, interchange and test</h3></div>
  <div class="hform" style="gap:10px;flex-wrap:wrap;align-items:end"><label>Valve <select data-vsel="id">${cvs.map(c => `<option value="${c.id}"${c.id === e.id ? ' selected' : ''}>${esc(c.id)}${c.cv_function ? ' (' + esc(nice(c.cv_function)) + ')' : ''}</option>`).join('')}</select></label>
  <label>Function <select data-vset="cv_function"><option value="">choose</option>${Object.keys(VFN).map(k => `<option value="${k}"${fn === k ? ' selected' : ''}>${VFN[k]}</option>`).join('')}</select></label>
  <label>Make / series to try <select data-vsel="ser"><option value="">choose</option>${Object.keys(VSER).filter(k => !fn || VSER[k].fns.includes(fn)).map(k => `<option value="${k}"${ser === k ? ' selected' : ''}>${esc(VSER[k].label)}</option>`).join('')}</select></label>
  <label>Valve DN <select data-vsel="dn">${VK.std.map(d => `<option value="${d}"${d === dn ? ' selected' : ''}>${d}</option>`).join('')}${VK.std.includes(dn) ? '' : `<option value="${dn}" selected>${dn}</option>`}</select></label>
  ${fn === 'flow_control' ? `<label>Flow set point (${fL()}) <input style="width:90px" data-vset="cv_set_flow" value="${has(e.cv_set_flow) ? fe(e.cv_set_flow) : ''}"></label>` : fn ? `<label>${fn === 'pressure_reducing' ? 'Downstream' : 'Upstream'} set point (m) <input style="width:90px" data-vset="cv_set" value="${has(e.cv_set) ? e.cv_set : ''}"></label>` : ''}
  <label>On failure <select data-vset="fail_position"><option value="">not set</option>${Object.keys(VFAILN).map(k => `<option value="${k}"${e.fail_position === k ? ' selected' : ''}>${VFAILN[k]}</option>`).join('')}</select></label><label>Fail stroke (s) <input style="width:70px" data-vset="fail_time_s" value="${has(e.fail_time_s) ? e.fail_time_s : ''}" placeholder="10"></label>
  <button class="btn pri sm" data-vact="apply"${s ? '' : ' disabled'} title="Write this make, series and DN into the P&amp;ID item">Use this on the P&amp;ID</button></div>
  <div class="muted small">On the P&amp;ID: ${esc(e.id)} is ${s ? 'a ' + esc(VSER[e.cv_series] ? VSER[e.cv_series].label : 'valve with no make chosen') : 'not given a make yet'}, DN${num(e.dn) || '?'}. What you choose above is a trial until you press Use this on the P&amp;ID.</div>`;
  if (!s) { host.innerHTML = head + `<div class="hmsg">Choose a function and a make / series to size this valve.</div></div>`; bindV(host); return; }
  if (fn && !s.fns.includes(fn)) { host.innerHTML = head + `<div class="hmsg" style="color:#c0392b">${esc(s.label)} does not do ${esc(VFN[fn])}. Pick another series.</div></div>`; bindV(host); return; }
  const sw = vlvCompute(e);
  if (sw.error) { host.innerHTML = head + `<div class="hmsg">${esc(sw.error)}</div></div>`; bindV(host); return; }
  const reg = sw.reg, rows = sw.sizeRows || [], pts = sw.pts, regI = sw.regInfo;
  const stateTxt = !regI ? 'No set point entered: valve fully open in the model.' : regI.state === 'regulating' ? 'Regulating to the set point.' : regI.state === 'open' ? 'Fully open: the set point is not reached or not needed.' : regI.state === 'no flow' ? 'No flow through the valve.' : 'At its limit: ' + regI.state + '.';
  const rowHTML = r => { const c = vSigmaTxt(r.sg), okv = r.v <= (s.vmax > 5 ? 4 : s.vmax) && r.v >= s.vmin, tc = r.th > .85 ? 'warn' : r.th < .12 ? 'warn' : 'ok'; return `<tr><td>${esc(r.nm)}</td><td class="n">${fq(r.Q, 1)}</td><td class="n">${vF(r.dH, 1)}</td><td class="n">${vF(r.dH * 9.81 / 100, 2)}</td><td class="n">${vF(r.kvr, 0)}</td><td class="n" style="color:${lvl[tc][0]}">${vF(r.th * 100, 0)}%</td><td class="n" style="color:${okv ? '' : lvl.warn[0]}">${vF(r.v, 2)}</td><td class="n" style="color:${lvl[c[1]][0]}">${r.sg > 50 || r.dH < 1.5 ? '-' : vF(r.sg, 2)}</td></tr>`; };
  const rec = vRecommend(sw, e, has(e.cv_ftf0) ? +e.cv_ftf0 : null), recB = rec && rec.best, recS = rec && rec.bySeries[ser];
  const sizing = `<h4>1. Sizing at the system duty</h4><div class="muted small">Pressures and flows come from the Hydraulics model of this P&amp;ID (steady state, valve regulating to its set point). Kv needed = Q / sqrt(drop in bar), the IEC 60534 liquid equation. Opening is read from an equal-percentage curve (rangeability ${s.R}:1).</div>
  <div class="grid-scroll"><table class="tbl"><thead><tr><th>Case</th><th>Flow (${fL()})</th><th>Drop (m)</th><th>Drop (bar)</th><th>Kv needed</th><th>Opening</th><th>Velocity (m/s)</th><th>Cavitation index</th></tr></thead><tbody>${rows.map(rowHTML).join('')}</tbody></table></div>
  <div class="small">Kv fully open (${esc(s.label)} DN${dn}): <b>${vF(sw.kvs, 0)}</b>${num(e.cv_kv) > 0 && ser === e.cv_series ? ' (your catalogue Kv)' : ' (indicative catalogue value)'}. ${esc(stateTxt)} ${reg && regI && regI.state !== 'no flow' ? `Working point: ${vF(reg.theta * 100, 0)}% open, ${vF(reg.Hu, 1)} m upstream, ${vF(reg.Hd, 1)} m downstream, ${vF(Math.abs(reg.dH) * 1000 * 9.81 * Math.abs(reg.Q) / 1000 / 1000, 1)} kW of head burned across the valve.` : ''}</div>
  <details class="small"><summary>Which size fits? (DN table)</summary><div class="grid-scroll"><table class="tbl"><thead><tr><th>DN</th><th>Kv open</th><th>Opening low / normal / max</th><th>Velocity at normal (m/s)</th><th>Verdict</th></tr></thead><tbody>${sw.dnTab.map(r => `<tr${r.d === dn ? ' class="vsel"' : ''}><td>${r.d}</td><td class="n">${vF(r.kvs, 0)}</td><td class="n">${vF(r.thL * 100, 0)} / ${vF(r.th * 100, 0)} / ${vF(r.thM * 100, 0)}%</td><td class="n">${vF(r.v, 2)}</td><td>${recS && recS.dn === r.d ? '<span class="vrec">Recommended</span> ' : ''}${r.ok ? '<b style="color:#17794a">suitable</b>' : r.th < .3 ? 'oversized' : r.th > .8 ? 'too small' : 'velocity out of range'}</td></tr>`).join('')}</tbody></table></div></details>`;
  /* swap comparison */
  const ftf0 = has(e.cv_ftf0) ? +e.cv_ftf0 : null, curFtf = (() => { const c = vcvFtf({ cv_series: e.cv_series }, dn); return c ? c.ftf : vNearFtf(dn); })(), nrm = rows[1];
  const cand = Object.keys(VSER).filter(k => !fn || VSER[k].fns.includes(fn));
  const swapRows = cand.map(k => { const q = VSER[k], kvs = vcvKvTab(q, dn), th = kvs && nrm ? vcvTheta(nrm.kvr, kvs, q.R) : null, f = vcvFtf({ cv_series: k }, dn), ftf = f ? f.ftf : vNearFtf(dn), ref = ftf0 !== null ? ftf0 : curFtf, d = ftf !== null && ref !== null ? ftf - ref : null, dpOk = nrm ? nrm.dH * 9.81 / 100 >= q.minDp : true, pnOk = true;
    return `<tr${k === ser ? ' class="vsel"' : ''}><td><b>${esc(q.make)}</b> ${esc(q.model)}${recB && recB.key === k ? '<span class="vrec">Recommended</span>' : ''}</td><td class="n">${rec && rec.bySeries[k] ? 'DN' + rec.bySeries[k].dn + ' (' + Math.round(rec.bySeries[k].score) + ')' : '-'}</td><td class="n">${vF(kvs, 0)}</td><td class="n" style="color:${th === null ? '' : th > .85 || th < .15 ? lvl.warn[0] : ''}">${th === null ? '-' : vF(th * 100, 0) + '%'}</td><td class="n">${ftf === null ? '-' : ftf}</td><td class="n" style="color:${d === null ? '' : Math.abs(d) <= 10 ? lvl.ok[0] : lvl.warn[0]}">${d === null ? '-' : (d > 0 ? '+' : '') + d + ' mm'}</td><td class="n">PN${q.pn >= 25 ? q.pn : q.pn}</td><td class="n" style="color:${dpOk ? '' : lvl.bad[0]}">${q.minDp} bar</td><td class="small">${esc(q.resp)}</td><td class="small">${esc(q.fail)}</td><td class="small">${esc(q.power)}</td><td><button class="btn sm" data-vact="swap" data-key="${k}">Swap</button></td></tr>`; }).join('');
  const recBox = recB ? `<div class="vrecbox"><b>Recommended for this duty: ${esc(VSER[recB.key].label)}, DN${recB.dn}</b> (fit score ${Math.round(recB.score)} of 100). ${esc(recB.why.join('; '))}.${recB.key !== ser || recB.dn !== dn ? ` It is a suggestion only: you are trying ${esc(s.label)} DN${dn}${recS ? ` (best DN for that make is DN${recS.dn}, score ${Math.round(recS.score)})` : ''}.` : ' This is the valve you are trying now.'} The score rewards working between 30 and 80% open, safe cavitation index, velocity in range, enough pressure drop, low permanent loss and little change in face-to-face length; it is a guide, so also weigh power supply, SCADA control, price and your maintenance preference.</div>` : '';
  const swap = `<h4>2. Swap and interchange</h4>${recBox}<div class="muted small">Compare every make that can do this job at the same size. Face-to-face difference tells you whether the new valve fits the existing spool without a spacer or pipework change. Enter the face-to-face of the valve you are replacing if it differs.</div>
  <div class="hform"><label>Existing valve face-to-face (mm) <input style="width:90px" data-vset="cv_ftf0" value="${ftf0 === null ? '' : ftf0}" placeholder="${curFtf ?? ''}"></label><span class="muted small">Press Swap to put the make into the P&amp;ID: the P&amp;ID, isometric, hydraulics and spool lengths all follow.</span></div>
  <div class="grid-scroll"><table class="tbl"><thead><tr><th>Make / type</th><th>Best DN (fit score)</th><th>Kv open</th><th>Opening at duty</th><th>Face-to-face (mm)</th><th>Change in length</th><th>Rating</th><th>Min. drop</th><th>Response</th><th>Fail-safe</th><th>Supply and signals</th><th></th></tr></thead><tbody>${swapRows}</tbody></table></div>
  <div class="small"><b>Bermad and Rotork are different things.</b> Bermad makes the self-acting hydraulic valve complete with its pilot: line pressure does the work, so it needs no power, but it needs a minimum drop (about 0.7 bar) and slow adjustment. Rotork makes actuators, positioners and control loops that you fit to a ball, butterfly or globe body: you get fast remote control, set points from SCADA and tight accuracy, but you need power, a transmitter and tuning. Pressure release (relief) duty is a separate valve on a branch, normally a spring or pilot relief such as the Bermad 73Q type, placed from the Relief valve button on the P&amp;ID.<br>${esc(s.note)}</div>`;
  /* cross-section and impact */
  const th0 = reg && reg.theta ? Math.max(.1, Math.min(1, reg.theta)) : .5;
  const mk = (k, c, n, dash) => ({ n, c, dash, p: pts.map(p => [p.th, p[k]]) });
  const flowP = pts.map(p => [p.th, fv(p.Q)]);
  const charts = [
    vlvChart(330, 200, `Flow (${fL()}) against opening`, 'valve opening %', [{ n: 'Flow', c: '#2f80ed', p: flowP }], { id: 'vm1', op: th0 }),
    vlvChart(330, 200, 'Pressure at the valve (m H2O)', 'valve opening %', [{ n: 'Upstream', c: '#c0392b', p: pts.map(p => [p.th, p.Hu]) }, { n: 'Downstream', c: '#17794a', p: pts.map(p => [p.th, p.Hd]) }], { id: 'vm2', op: th0 }),
    vlvChart(330, 200, 'Pressure drop across the valve (m)', 'valve opening %', [{ n: 'Drop', c: '#7b3fb8', p: pts.map(p => [p.th, p.dH]) }], { id: 'vm3', op: th0 }),
    pts.some(p => p.pumpH !== null) ? vlvChart(330, 200, 'Pump head (m) and shaft power (kW)', 'valve opening %', [{ n: 'Pump head', c: '#e67e22', p: pts.map(p => [p.th, p.pumpH]) }, { n: 'Power', c: '#6b7280', dash: true, p: pts.map(p => [p.th, p.pumpP]) }], { id: 'vm4', op: th0 }) : vlvChart(330, 200, 'Cavitation index (capped at 6)', 'valve opening %', [{ n: 'sigma', c: '#e67e22', p: pts.map(p => [p.th, Math.min(6, p.sg)]) }], { id: 'vm4', op: th0 }),
  ].join('');
  const xs = `<h4>3. Cross-section and what it does to the system</h4><div class="muted small">Play closes the valve from 100% down to 10% and back. The cross-section, gauges and the red marker on the charts follow the real model: every point is a full system solution with the valve held at that opening.</div>
  <div id="aniVC">${aniControls('aniVC')}<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;margin-top:6px"><div style="flex:2 1 520px;min-width:0;overflow:hidden"><div id="vxsHost"></div>${vLegendHTML(vPartList(s))}<div id="vlvLive" class="small" style="margin:6px 0"></div><div class="vcharts" style="display:flex;flex-wrap:wrap;gap:8px">${charts}</div></div><div style="flex:1.25 1 420px;min-width:0;max-width:100%;position:sticky;top:8px;overflow:hidden;z-index:1;isolation:isolate"><div class="muted small">3D model (drag to turn through 360 degrees, wheel to zoom, See-through to look inside):</div><div id="v3a" style="margin-top:4px"></div><div id="v3aLeg"></div></div></div></div>
  <div class="small" id="vlvImpact"></div>`;
  /* logic tests and suitability */
  const T = VLV.tests && VLV.tests.id === e.id ? VLV.tests.rows : null;
  const suit = vSuit().filter(r => r.id === e.id || true);
  const logic = vlvSurgeHTML(e) + `<h4>5. Logic tests: opening, closing and failure</h4><div class="muted small">Runs this valve fully open, closed, then a pump trip, and reports what the system does: overpressure, dead-head, backflow, vacuum, cavitation and minimum drop.</div><div class="hform"><button class="btn pri" data-vact="tests">Run logic tests for ${esc(e.id)}</button></div>${T ? `<table class="tbl"><thead><tr><th>Test</th><th>Result</th><th>What happens</th></tr></thead><tbody>${T.map(r => `<tr><td>${esc(r.t)}</td><td style="color:${lvl[r.lvl][0]};font-weight:700">${lvl[r.lvl][1]}</td><td class="small">${esc(r.d)}</td></tr>`).join('')}</tbody></table>` : ''}
  <h4>6. Are the valves in the model suitable?</h4>${suit.length ? `<table class="tbl"><thead><tr><th>Valve</th><th></th><th>Finding</th></tr></thead><tbody>${suit.map(r => `<tr><td class="mono">${esc(r.id)}</td><td style="color:${lvl[r.sev][0]};font-weight:700">${lvl[r.sev][1]}</td><td class="small">${esc(r.msg)}</td></tr>`).join('')}</tbody></table>` : '<div class="muted small">No concerns found on the isolation, check or control valves.</div>'}
  <div class="small" style="margin-top:8px;color:#6b7280">Open method: IEC 60534 liquid sizing, equal-percentage characteristic, cavitation index sigma = (upstream absolute pressure - vapour pressure) / drop. Catalogue values are indicative: the Bermad 730 body data come from a distributor submittal and are used for the whole 700 series; actuated bodies use typical Kv = c x DN^2. This tool does not replace the Bermad or Rotork sizing programs. Confirm Kv, rating, face-to-face, minimum drop and cavitation limits with the supplier before ordering. In the surge model a regulating valve is held at its steady-state setting.</div></div>`;
  try { v3Dispose(); } catch (x) { }
  host.innerHTML = head + sizing + swap + xs + logic; bindV(host);
  /* animation */
  const dd = th => ({ Q: vLook(pts, th, 'Q'), Hu: vLook(pts, th, 'Hu'), Hd: vLook(pts, th, 'Hd'), dH: vLook(pts, th, 'dH'), sg: vLook(pts, th, 'sg'), vel: vLook(pts, th, 'vel'), pumpH: vLook(pts, th, 'pumpH') });
  const draw = f => {
    const th = f < .5 ? 1 - 1.8 * f : .1 + 1.8 * (f - .5), d = dd(th), box = $('#vxsHost'); if (!box) return;
    box.innerHTML = vXsec(s, th, d, f * 6); draw3(th, d);
    const q0 = pts[0].Q, qn = d.Q;
    $('#vlvLive').innerHTML = `<b>${vF(th * 100, 0)}% open</b>: flow ${fq(d.Q, 1)} (${vF(q0 ? d.Q / q0 * 100 : 0, 0)}% of wide-open), upstream ${vF(d.Hu, 1)} m, downstream ${vF(d.Hd, 1)} m, drop ${vF(d.dH, 1)} m${d.pumpH !== null ? `, pump head ${vF(d.pumpH, 1)} m` : ''}. ${d.sg < 1.5 && d.dH > 1 ? `<span style="color:#c0392b">Cavitation index ${vF(d.sg, 2)}: bubbles form and collapse at the seat.</span>` : ''}`;
    ['vm1', 'vm2', 'vm3', 'vm4'].forEach(id => { const ln = document.getElementById(id); if (ln) { const x = 44 + (330 - 54) * th; ln.setAttribute('x1', x); ln.setAttribute('x2', x); } });
  };
  let ratK = 1600; try { const ps = sw.net.pipes.filter(q => [ins(e.id)[0], outs(e.id)[0]].filter(Boolean).some(l => l.id === q.id)); if (ps.length) ratK = Math.min(...ps.map(q => q.ratingKPa)); } catch (x) { }
  let a3 = null; if (v3Supported()) { try { a3 = v3Make($('#v3a'), s, 'v3a'); $('#v3aLeg').innerHTML = '<div class="muted small">Item numbers match the drawing and parts list. Use Exploded parts to pull the valve apart.</div>'; } catch (x) { console.error(x); } } else $('#v3a').innerHTML = '<div class="hint">3D view needs WebGL, which this browser does not offer here.</div>';
  const draw3 = (th, d) => { if (a3) a3.update({ th, pu: d.Hu * 9.81, pd: d.Hd * 9.81, q: d.Q, qmax: pts[0].Q, rating: ratK, alarm: d.sg < 1 && d.dH > 1 ? 'CAVITATION' : '', text: `${vF(th * 100, 0)}% open | flow ${fq(d.Q, 1)} | drop ${vF(d.dH, 1)} m | upstream ${vF(d.Hu, 1)} m, downstream ${vF(d.Hd, 1)} m` }); };
  aniBind('aniVC', draw, 20); try { vlvSurgeBind(e, th0); } catch (x) { console.error(x); }
  const lo = pts[pts.length - 1], hi = pts[0];
  $('#vlvImpact').innerHTML = `<b>Impact on the system:</b> closing from 100% to 10% cuts the flow from ${fq(hi.Q, 1)} to ${fq(lo.Q, 1)}, moves the upstream pressure from ${vF(hi.Hu, 1)} to ${vF(lo.Hu, 1)} m and the downstream pressure from ${vF(hi.Hd, 1)} to ${vF(lo.Hd, 1)} m${hi.pumpH !== null ? `, and the pump moves from ${vF(hi.pumpH, 1)} m to ${vF(lo.pumpH, 1)} m head (${vF(hi.pumpP, 0)} to ${vF(lo.pumpP, 0)} kW)` : ''}. The loss across the valve rises from ${vF(hi.dH, 1)} to ${vF(lo.dH, 1)} m.`;
}
function bindV(host) {
  host.onchange = ev => {
    const t = ev.target, e = E(VLV.id); if (!t || !e) return;
    if (t.dataset.vcc) { VLV.cct = t.value; return; }
    if (t.dataset.vsel) { const k = t.dataset.vsel; if (k === 'id') { VLV.id = t.value; VLV.ser = null; VLV.dn = null; VLV.tests = null; } else if (k === 'ser') VLV.ser = t.value || null; else if (k === 'dn') VLV.dn = +t.value; vlvRender(); return; }
    if (t.dataset.vset) { const k = t.dataset.vset; let v = t.value.trim(); if (k === 'cv_function' || k === 'fail_position') { if (v) e[k] = v; else delete e[k]; } else if (v === '') delete e[k]; else if (k === 'cv_set_flow') e[k] = +(+fin(v)).toFixed(6); else e[k] = +v; VLV.tests = null; touch(); }
  };
  host.onclick = ev => {
    const b = ev.target.closest('[data-vact]'); if (!b) return; const e = E(VLV.id); if (!e) return; const a = b.dataset.vact;
    if (a === 'apply' || a === 'swap') { const k = a === 'swap' ? b.dataset.key : (VLV.ser || e.cv_series); if (!VSER[k]) return; const dn = VLV.dn || num(e.dn); e.cv_series = k; if (dn) { e.dn = dn; e.dn_own = true; } delete e.cv_kv; e.actuation = VSER[k].self ? 'hydraulic_pilot' : (e.actuation && e.actuation !== 'hydraulic_pilot' ? e.actuation : 'electric'); e.manual = true; VLV.ser = null; VLV.dn = null; VLV.tests = null; touch(); toast(`${e.id} is now ${VSER[k].label}, DN${e.dn}. The P&ID, isometric, hydraulics and spool lengths follow.`); }
    if (a === 'cccmp') { vlvClosureCompare(e); return; }
    if (a === 'failcmp') { vlvFailCompare(e); return; }
    if (a === 'skind') { VLV.skind = b.dataset.k; vlvRender(); return; }
    if (a === 'surge') { vlvSurgeRun(e); return; }
    if (a === 'tests') withBusy('Running the valve logic tests…', async () => { try { VLV.tests = { id: e.id, rows: await vlvRunTests(e) }; } catch (x) { console.error(x); VLV.tests = { id: e.id, rows: [{ t: 'Tests', lvl: 'bad', d: x.message }] }; } vlvRender(); });
  };
}

/* ---------- surge event on the valve: pipeline wave and valve response (like the Mitigation tab) ---------- */
const VSURGE = [['trip', 'Pump shutdown'], ['valve', 'Isolation valve closure'], ['slam', 'Check valve slam'], ['start', 'Pump start-up']];
function vlvSurgeHTML(e) {
  const sg = VLV.surge && VLV.surge.id === e.id ? VLV.surge : null, kind = VLV.skind || 'trip';
  let o = `<h4>4. Surge event: what the wave does to the pipeline and this valve</h4><div class="muted small">Runs the same surge model as the Hydraulics and Mitigation tabs (times and closing settings come from the Hydraulics tab), then plays the pressure wave along the pipeline with ${esc(e.id)} marked. The cross-section shows the valve's pressures, flow direction and alarms at each moment. A regulating valve is held at its steady opening in the surge model.</div>
  <div class="hform" style="gap:6px;flex-wrap:wrap;align-items:center">${VSURGE.map(([k, n]) => `<button class="chip ${kind === k ? 'on' : ''}" data-vact="skind" data-k="${k}">${n}</button>`).join('')}<button class="btn pri" data-vact="surge">Run ${esc((VSURGE.find(x => x[0] === kind) || [])[1] || '')} and animate</button><button class="btn" data-vact="failcmp" title="Run the same event with the valve failing open, closed and staying put">Compare fail open / closed / last</button></div>${vFailHTML(e)}${vClosureHTML(e)}`;
  if (!sg) return o + `<div class="hmsg">Choose an event and press Run.</div>`;
  if (sg.err) return o + `<div class="hmsg" style="color:#c0392b">${esc(sg.err)}</div>`;
  return o + `<div class="small" id="vsSummary"></div><div id="aniVS">${aniControls('aniVS')}<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;margin-top:6px"><div style="flex:2 1 520px;min-width:0;overflow:hidden"><div id="vsProf"></div><div id="vsRow" style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px"><div style="flex:1;min-width:340px" id="vsX"></div><div style="flex:1;min-width:300px"><div id="vsLive" class="small" style="margin-bottom:6px"></div><div id="vsT1"></div><div id="vsT2" style="margin-top:6px"></div></div></div></div><div style="flex:1.25 1 420px;min-width:0;max-width:100%;position:sticky;top:8px;overflow:hidden;z-index:1;isolation:isolate"><div class="muted small">3D view of the same event (drag to turn through 360 degrees):</div><div id="v3s"></div><div id="v3sLeg"></div></div></div></div>`;
}
async function vlvSurgeRun(e) {
  VLV.surge = { id: e.id, kind: VLV.skind || 'trip' };
  await withBusy('Running the surge event…', async () => {
    await new Promise(q => setTimeout(q, 30));
    try { const r = hydRun(VLV.surge.kind, { noKeep: true, noBase: true }); if (r.error) VLV.surge.err = r.error; else VLV.surge.res = r; } catch (x) { console.error(x); VLV.surge.err = 'The surge run failed: ' + x.message; }
  });
  vlvRender();
}
function vlvSurgeBind(e, th0) {
  const sg = VLV.surge; if (!sg || !sg.res || sg.id !== e.id || !$('#aniVS')) return;
  const r = sg.res, tr = r.tr, net = r.net, fr = tr.frames, T = tr.tsim, el = net.elems[e.id], s = vcvSer(e) || VSER[VLV.ser], dn = num(e.dn) || 100;
  const path = hydMainPath(net, true).map(id => net.pipes.find(q => q.id === id)).filter(Boolean), Hu = aniRecS(tr, e.id + ' upstream (kPa)', T), Hd = aniRecS(tr, e.id + ' downstream (kPa)', T), Qs = aniRecS(tr, e.id + ' flow (L/s)', T);
  if (!fr || !fr.n || !path.length || !el || !Hu || !Hd || !Qs || !s) { $('#vsProf').innerHTML = '<p class="hint">This valve is not on the main pipeline path or no frames were recorded, so the wave cannot be drawn. The numbers below still apply.</p>'; return; }
  let off = 0; const segs = path.map(p => { const g = { p, x0: off, x1: off + p.L, t: tr.pipes.find(q => q.id === p.id) }; off += p.L; return g; }), total = off;
  const vx = (() => { const a = segs.find(g => g.p.t === el.u); if (a) return a.x1; const b = segs.find(g => g.p.s === el.d); return b ? b.x0 : null; })();
  const rating = Math.min(...[ins(e.id)[0], outs(e.id)[0]].filter(Boolean).map(l => { const p = net.pipes.find(q => q.id === l.id); return p ? p.ratingKPa : 1e9; })), nF = fr.n, rg = 9.81 / 1000;
  const W = 980, m = { l: 62, r: 16, t: 30, b: 34 }, ph = 190, H = m.t + ph + m.b, pw = W - m.l - m.r;
  const env = segs.flatMap(g => g.t ? [...g.t.Hmax, ...g.t.Hmin] : []), zs = segs.flatMap(g => [g.p.z1, g.p.z2]);
  let ymin = Math.min(...zs, ...env.filter(x => isFinite(x) && Math.abs(x) < 1e8)) - 5, ymax = Math.max(...zs, ...env.filter(x => isFinite(x) && Math.abs(x) < 1e8)) + 8; if (ymax - ymin < 20) ymax = ymin + 20;
  const X = v => m.l + v / total * pw, Y = v => m.t + (1 - (v - ymin) / (ymax - ymin)) * ph;
  const zp = segs.map(g => `${X(g.x0).toFixed(1)},${Y(g.p.z1).toFixed(1)} ${X(g.x1).toFixed(1)},${Y(g.p.z2).toFixed(1)}`).join(' '), ratePts = segs.map(g => `${X(g.x0).toFixed(1)},${Y(g.p.z1 + g.p.ratingKPa / (g.p.rho * rg)).toFixed(1)} ${X(g.x1).toFixed(1)},${Y(g.p.z2 + g.p.ratingKPa / (g.p.rho * rg)).toFixed(1)}`).join(' ');
  const band = (key) => segs.map(g => { const t = g.t; if (!t) return ''; const N = t.N; let a = []; for (let i = 0; i <= N; i += Math.max(1, Math.floor(N / 40))) a.push(`${X(g.x0 + g.p.L * i / N).toFixed(1)},${Y(g.p.z1 + (g.p.z2 - g.p.z1) * i / N + 0 * i).toFixed(1)}`); return ''; }).join('');
  const envPts = key => segs.map(g => { const t = g.t; if (!t) return ''; const N = t.N; let a = []; for (let i = 0; i <= N; i += Math.max(1, Math.floor(N / 40))) a.push(`${X(g.x0 + g.p.L * i / N).toFixed(1)},${Y(t[key][i]).toFixed(1)}`); return a.join(' '); }).join(' ');
  const ticks = niceTicks(ymin, ymax, 6), xt = niceTicks(0, total, 8);
  $('#vsProf').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11" style="background:#fff;border:1px solid #e3e8ef;border-radius:6px"><text x="${m.l}" y="16" font-weight="700" fill="#14213d">Head along the pipeline (m): the wave moving after the event; thin lines are the worst-case envelope</text>
    ${ticks.map(v => `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3e8ef"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#6b7280">${+v.toPrecision(5)}</text>`).join('')}${xt.map(v => `<text x="${X(v)}" y="${m.t + ph + 15}" text-anchor="middle" fill="#6b7280">${+v.toPrecision(6)}</text>`).join('')}<text x="${m.l + pw / 2}" y="${H - 4}" text-anchor="middle" fill="#6b7280">Chainage along the main path (m)</text>
    <clipPath id="vsClip"><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}"/></clipPath><rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="#999"/><g clip-path="url(#vsClip)"><polygon points="${X(0)},${m.t + ph} ${zp} ${X(total)},${m.t + ph}" fill="#d9c7a8" opacity=".55"/>
    <polyline points="${ratePts}" fill="none" stroke="#c0392b" stroke-width="1.5" stroke-dasharray="6 4"/><polyline points="${envPts('Hmax')}" fill="none" stroke="#7b8497" stroke-width="1.3"/><polyline points="${envPts('Hmin')}" fill="none" stroke="#b98a4a" stroke-width="1.3"/>
    <polyline id="vsLiveP" points="" fill="none" stroke="#1f5fbf" stroke-width="3"/><polyline id="vsSteadyP" points="" fill="none" stroke="#6aa6e8" stroke-width="1.4" stroke-dasharray="4 3"/></g>
    ${vx !== null ? vMarker(X(vx), m.t, ph, e.id + ' (ch ' + Math.round(vx) + ' m)') + `<circle id="vsDot" cx="${X(vx)}" cy="${m.t + ph - 8}" r="5" fill="#f3eaff" stroke="#7b3fb8" stroke-width="2"/>` : `<text x="${m.l + 8}" y="${m.t + 34}" fill="#7b3fb8" font-weight="700">${esc(e.id)} is on a branch off this main path</text>`}
    <text id="vsClock" x="${W - m.r - 6}" y="${m.t + 16}" text-anchor="end" font-weight="700" fill="#14213d"></text><g transform="translate(${m.l + 6},${m.t + ph - 8})"><text fill="#6b7280">dashed red: pipe rating | grey / brown: highest and lowest head reached | blue: head now | pale blue dashed: before the event</text></g></svg>`;
  const headPts = (k0, k1, w) => segs.map(g => { const F = fr.pipes[g.p.id]; if (!F) return ''; let a = []; for (let j = 0; j < F.M; j++) { const h = F.H[k0 * F.M + j] * (1 - w) + F.H[k1 * F.M + j] * w; a.push(`${X(g.x0 + g.p.L * F.idx[j] / g.p.N).toFixed(1)},${Y(h).toFixed(1)}`); } return a.join(' '); }).join(' ');
  const steady = headPts(0, 0, 0), t1 = aniTrace(520, 150, T, [{ a: Hu, col: '#c0392b', w: 2 }, { a: Hd, col: '#17794a', w: 2 }], { id: 'vsT1', title: 'Pressure at the valve (kPa g): red upstream, green downstream' }), t2 = aniTrace(520, 130, T, [{ a: Qs, col: '#2f80ed', w: 2 }], { id: 'vsT2', title: 'Flow through the valve (' + 'L/s' + '): below zero means reversed' });
  $('#vsT1').innerHTML = t1.svg; $('#vsT2').innerHTML = t2.svg;
  const mx = Math.max(...Hu, ...Hd), mn = Math.min(...Hu, ...Hd), qrev = Math.min(0, ...Qs), over = mx > rating, vac = mn < -50;
  $('#vsSummary').innerHTML = `<b>${esc(r.label)}:</b> pressure next to ${esc(e.id)} reaches <b style="color:${over ? '#c0392b' : '#17794a'}">${vF(mx, 0)} kPa</b> (rating ${vF(rating, 0)} kPa) and falls to <b style="color:${mn <= -95 ? '#c0392b' : vac ? '#c26a10' : '#17794a'}">${vF(mn, 0)} kPa</b>${qrev < -.2 ? `; flow <b style="color:#c0392b">reverses</b> through the valve (peak ${fq(-qrev, 1)})` : '; no reverse flow'}. ${over ? 'The valve and pipe are overpressured by the surge: add mitigation (Mitigation tab) or a surge-anticipating valve.' : ''} ${qrev < -.2 && s.fns ? 'This valve type does not stop backflow by itself: use a check feature or a check valve in series.' : ''}${qrev < -.2 ? '<br><b>Where the reverse water goes:</b> ' + esc(vBackflowPath(e).txt) : ''}${mn < -50 ? `<br><b>Negative pressure:</b> yes, the pipe next to the valve falls to ${vF(mn, 0)} kPa gauge${mn <= -95 ? ', which is vapour pressure, so the water column separates and a vapour cavity forms; it collapses when the water returns and gives the second pressure peak' : ''}. The downstream water keeps moving after the pump stops, so it pulls the pressure down behind it.` : ''}`;
  let a3s = null; if (v3Supported()) { try { a3s = v3Make($('#v3s'), s, 'v3s'); $('#v3sLeg').innerHTML = '<div class="muted small">Item numbers match the parts list in section 3.</div>'; } catch (x) { console.error(x); } } else $('#v3s').innerHTML = '<div class="hint">3D view needs WebGL.</div>';
  const draw = f => {
    const k = aClamp(f * (nF - 1), 0, nF - 1), k0 = Math.floor(k), k1 = Math.min(nF - 1, k0 + 1), w = k - k0, t = f * T, pu = aniAt(Hu, f), pd = aniAt(Hd, f), q = aniAt(Qs, f);
    const lp = document.getElementById('vsLiveP'); if (!lp) return; lp.setAttribute('points', headPts(k0, k1, w)); document.getElementById('vsSteadyP').setAttribute('points', steady); document.getElementById('vsClock').textContent = `t = ${vF(t, 1)} s`;
    const huM = pu / 9.81, hdM = pd / 9.81, dH = huM - hdM, alarm = pu > rating ? `OVERPRESSURE ${vF(pu, 0)} kPa > ${vF(rating, 0)} kPa rating` : pu < -95 ? 'VAPOUR PRESSURE: column separation' : pu < -50 || pd < -50 ? `VACUUM ${vF(Math.min(pu, pd), 0)} kPa` : '';
    const d = { Q: Math.abs(q), Hu: huM, Hd: hdM, dH: Math.abs(dH), sg: vSigma(huM, Math.abs(dH)), vel: Math.abs(q) / 1000 / (Math.PI * (dn / 1000) ** 2 / 4), rev: q < -.2, alarm, set: (vcvRegSpec(e) || {}).set };
    $('#vsX').innerHTML = vXsec(s, th0, d, f * 8);
    if (a3s) a3s.update({ th: th0, pu, pd, q, qmax: Math.max(1, ...Qs.map(Math.abs)), rating, rev: d.rev, alarm, wave: (side, dx) => aniAt(side < 0 ? Hu : Hd, Math.max(0, Math.min(1, f - dx * .012))), text: `t = ${vF(t, 1)} s | upstream ${vF(pu, 0)} kPa | downstream ${vF(pd, 0)} kPa | flow ${fq(q, 1)}` });
    $('#vsLive').innerHTML = `<b>t = ${vF(t, 1)} s</b>: upstream ${vF(pu, 0)} kPa, downstream ${vF(pd, 0)} kPa, flow ${fq(q, 1)}${q < -.2 ? ' <span style="color:#c0392b">(reversed)</span>' : ''}. ${alarm ? `<span style="color:#c0392b;font-weight:700">${esc(alarm)}</span>` : 'Within the pipe rating.'}`;
    [[t1, 'vsT1C'], [t2, 'vsT2C']].forEach(([g, id]) => { const c = document.getElementById(id); if (c) { const x = g.m.l + f * g.pw; c.setAttribute('x1', x); c.setAttribute('x2', x); } });
    const dot = document.getElementById('vsDot'); if (dot) dot.setAttribute('fill', alarm ? '#f7c6c0' : '#f3eaff');
  };
  aniBind('aniVS', draw, 24);
}

const VFAIL = { force: null };
const VFAILN = { fail_open: 'Fail open', fail_closed: 'Fail closed', fail_last: 'Fail last position' };
function vMarker(x, top, ph, id) {   // valve location on a long section
  return `<g><line x1="${x}" y1="${top}" x2="${x}" y2="${top + ph}" stroke="#7b3fb8" stroke-width="2" stroke-dasharray="4 3"/><g transform="translate(${x},${top + 20})"><path d="M-11 -8 L11 8 L11 -8 L-11 8 Z" fill="#f3eaff" stroke="#7b3fb8" stroke-width="2"/><line x1="0" y1="0" x2="0" y2="-13" stroke="#7b3fb8" stroke-width="2"/><rect x="-7" y="-19" width="14" height="6" fill="#7b3fb8"/></g><rect x="${x + 14}" y="${top + 8}" width="${String(id).length * 7 + 10}" height="16" rx="3" fill="#7b3fb8"/><text x="${x + 19}" y="${top + 20}" font-size="11" font-weight="700" fill="#fff">${esc(id)}</text></g>`;
}
function vBackflowPath(e) {   // where reverse water goes: walk upstream from the valve
  const names = []; let cur = e.id, guard = 0;
  while (guard++ < 40) { const l = ins(cur)[0]; if (!l) break; const u = E(l.from); if (!u) break; cur = u.id;
    if (u.type === 'check_valve') return { txt: `Reverse water is stopped by the check valve ${u.id}${names.length ? ' after passing ' + names.join(', ') : ''}. Only the short pipe between ${u.id} and ${e.id} can drain back.`, stop: u.id };
    if (u.type === 'pump') return { txt: `Reverse water runs back up the line${names.length ? ' past ' + names.join(', ') : ''} to pump ${u.id}. With no check valve in between it passes backwards through the stopped pump (or spins it in reverse) toward the suction.`, stop: null };
    if (u.type === 'tank') return { txt: `Reverse water runs back up the line${names.length ? ' past ' + names.join(', ') : ''} into ${u.id}: the downstream pipe drains back to the tank.`, stop: null };
    if (['isolation_valve', 'control_valve', 'tee', 'reducer'].includes(u.type)) names.push(u.id);
  }
  return { txt: 'Reverse water runs back up the line toward the source.', stop: null };
}
function vSurgeStats(res, e) {
  const el = res.net.elems[e.id], ids = [ins(e.id)[0], outs(e.id)[0]].filter(Boolean).map(x => x.id), pr = res.tr.pipes.filter(p => ids.includes(p.id));
  const hu = aniRecS(res.tr, e.id + ' upstream (kPa)', res.tr.tsim), hd = aniRecS(res.tr, e.id + ' downstream (kPa)', res.tr.tsim);
  return { rev: el ? el.revMax * 1000 : 0, revT: el ? el.revT : 0, pmax: pr.length ? Math.max(...pr.map(p => p.pmax)) : null, pmin: pr.length ? Math.min(...pr.map(p => p.pmin)) : null, rating: Math.min(...pr.map(p => p.p ? p.p.ratingKPa : (res.net.pipes.find(q => q.id === p.id) || { ratingKPa: 1e9 }).ratingKPa)), };
}
async function vlvFailCompare(e) {
  VLV.fc = { id: e.id, rows: [] };
  await withBusy('Running the surge event for each fail position…', async () => {
    for (const [k, n] of [['fail_open', 'Fail open'], ['fail_closed', 'Fail closed'], ['fail_last', 'Fail last position']]) {
      await new Promise(q => setTimeout(q, 20)); VFAIL.force = k;
      try { const r = hydRun(VLV.skind === 'slam' ? 'slam' : 'trip', { noKeep: true, noBase: true }); VLV.fc.rows.push({ k, n, ...vSurgeStats(r, e) }); } catch (x) { VLV.fc.rows.push({ k, n, err: x.message }); }
    }
    VFAIL.force = null;
  });
  vlvRender();
}
function vFailHTML(e) {
  const fc = VLV.fc && VLV.fc.id === e.id ? VLV.fc : null; if (!fc) return '';
  const ok = fc.rows.filter(r => !r.err), score = r => (r.pmax > r.rating ? 1000 : 0) + (r.pmin < -95 ? 300 : r.pmin < -50 ? 100 : 0) + r.rev * 5 + r.revT;
  const best = ok.length ? ok.slice().sort((a, b) => score(a) - score(b))[0] : null, cl = ok.find(r => r.k === 'fail_closed'), op = ok.find(r => r.k === 'fail_open');
  return `<div class="muted small" style="margin-top:6px">Same event, three different fail positions (the valve moves over its fail stroke time, starting when the event starts):</div><div class="grid-scroll"><table class="tbl"><thead><tr><th>Fail position</th><th>Highest pressure (kPa)</th><th>Lowest pressure (kPa)</th><th>Peak reverse flow</th><th>Time reversed (s)</th></tr></thead><tbody>${fc.rows.map(r => r.err ? `<tr><td>${r.n}</td><td colspan="4">${esc(r.err)}</td></tr>` : `<tr${best && best.k === r.k ? ' class="vsel"' : ''}><td>${r.n}${best && best.k === r.k ? '<span class="vrec">Best for this event</span>' : ''}</td><td class="n" style="color:${r.pmax > r.rating ? '#c0392b' : ''}">${vF(r.pmax, 0)}</td><td class="n" style="color:${r.pmin <= -95 ? '#c0392b' : r.pmin < -50 ? '#c26a10' : ''}">${vF(r.pmin, 0)}</td><td class="n">${fq(r.rev, 1)}</td><td class="n">${vF(r.revT, 1)}</td></tr>`).join('')}</tbody></table></div>
  <div class="small">${best ? `For this event ${esc(best.n.toLowerCase())} gives the gentlest result. ` : ''}${cl && op ? `Closing stops the reverse flow (${fq(cl.rev, 1)} against ${fq(op.rev, 1)} open) and keeps the pipeline full for the refill, but a valve that shuts quickly adds its own surge; opening lets the wave pass and gives the lowest pressures when the pump trips, but the line can drain back. A common compromise is fail closed with a long, slow stroke, or fail open with a check valve in series.` : ''} The result also depends on the stroke time set on the valve.</div>`;
}

/* ---------- slam shut against slow actuator closure ---------- */
function vLegendHTML(list) { return `<div class="small" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:6px 10px;margin-top:8px">${list.map(a => `<div style="display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border:1px solid #e3e8ef;border-radius:6px;background:#fff;color:#14213d"><span style="flex:none;width:20px;height:20px;line-height:17px;text-align:center;border-radius:50%;border:2px solid #e67e22;background:#fff;font-weight:700;font-size:10px">${a[0]}</span><span><b>${esc(a[1])}</b>${a[2] ? `<br><span style="color:#6b7280">${esc(a[2])}</span>` : ''}</span></div>`).join('')}</div>`; }
const VCC_COL = ['#7b8497', '#c0392b', '#e67e22', '#2f80ed', '#17794a', '#7b3fb8'];
function vTraceChart(w, h, title, T, series, unit) {
  const m = { l: 48, r: 10, t: 22, b: 28 }, pw = w - m.l - m.r, ph = h - m.t - m.b; let lo = Infinity, hi = -Infinity; series.forEach(q => q.a.forEach(v => { lo = Math.min(lo, v); hi = Math.max(hi, v); })); if (!isFinite(lo)) return ''; const pd = (hi - lo || 1) * .06; lo -= pd; hi += pd;
  const X = t => m.l + t / T * pw, Y = v => m.t + (1 - (v - lo) / (hi - lo)) * ph;
  let o = `<svg viewBox="0 0 ${w} ${h}" style="width:100%;max-width:${w}px;background:#fff;border:1px solid #e3e8ef;border-radius:6px" font-family="IBM Plex Sans, Arial" font-size="10"><text x="${m.l}" y="14" font-weight="700" fill="#14213d">${esc(title)}</text>`;
  niceTicks(lo, hi, 4).forEach(v => { if (v < lo || v > hi) return; o += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3e8ef"/><text x="${m.l - 4}" y="${Y(v) + 3}" text-anchor="end" fill="#6b7280">${+v.toPrecision(4)}</text>`; });
  niceTicks(0, T, 6).forEach(t => { o += `<text x="${X(t)}" y="${h - 14}" text-anchor="middle" fill="#6b7280">${t}</text>`; }); o += `<text x="${m.l + pw / 2}" y="${h - 3}" text-anchor="middle" fill="#6b7280">Time (s)</text>`;
  if (lo < 0 && hi > 0) o += `<line x1="${m.l}" x2="${w - m.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="#999"/>`;
  series.forEach(q => { const n = q.a.length, d = Array.from(q.a).map((v, i) => `${i ? 'L' : 'M'}${X(i / (n - 1) * T).toFixed(1)},${Y(v).toFixed(1)}`).join(' '); o += `<path d="${d}" fill="none" stroke="${q.c}" stroke-width="1.8"/>`; });
  return o + '</svg>';
}
async function vlvClosureCompare(e) {
  const times = String(VLV.cct || '0.3, 5, 15, 40').split(/[ ,;]+/).map(Number).filter(x => x > 0 && x < 600).slice(0, 5), kind = VLV.skind === 'slam' ? 'slam' : 'trip'; VLV.cc = { id: e.id, rows: [] };
  await withBusy('Comparing closure speeds…', async () => {
    const cases = [{ n: 'Valve stays open', force: 'fail_last' }, ...times.map(t => ({ n: t <= 1 ? `Slam shut (${t} s)` : `Actuator closes in ${t} s`, force: 'fail_closed', T: t }))];
    for (const c of cases) {
      await new Promise(q => setTimeout(q, 20)); VFAIL.force = c.force; VFAIL.T = c.T || null;
      try { const r = hydRun(kind, { noKeep: true, noBase: true }), T = r.tr.tsim; VLV.cc.T = T; VLV.cc.rows.push({ n: c.n, ...vSurgeStats(r, e), Q: aniRecS(r.tr, e.id + ' flow (L/s)', T), Hu: aniRecS(r.tr, e.id + ' upstream (kPa)', T), Hd: aniRecS(r.tr, e.id + ' downstream (kPa)', T) }); } catch (x) { VLV.cc.rows.push({ n: c.n, err: x.message }); }
    }
    VFAIL.force = null; VFAIL.T = null;
  });
  vlvRender();
}
function vClosureHTML(e) {
  const cc = VLV.cc && VLV.cc.id === e.id ? VLV.cc : null;
  let o = `<details class="small" style="margin-top:8px"${cc ? ' open' : ''}><summary><b>Optional: slam shut against slow actuator closure</b></summary><div class="muted small">Runs the pump trip (or check slam, whichever is chosen above) once with the valve staying open and again with it closing at each stroke time you list. A very short time is a slam shut; longer times are an actuator closing slowly. It shows whether a slower closure reduces or removes the reverse flow, and what each one does to the pressure.</div><div class="hform" style="align-items:end"><label>Closing times in seconds (up to 5) <input style="width:170px" data-vcc="1" value="${esc(VLV.cct || '0.3, 5, 15, 40')}"></label><button class="btn pri" data-vact="cccmp">Compare closure speeds</button></div>`;
  if (!cc) return o + '</details>';
  const ok = cc.rows.filter(r => !r.err), open = ok[0], score = r => (r.pmax > r.rating ? 1000 : 0) + (r.pmin < -95 ? 300 : r.pmin < -50 ? 100 : 0) + r.rev * 5 + r.revT, best = ok.length ? ok.slice().sort((a, b) => score(a) - score(b))[0] : null;
  o += `<div class="grid-scroll"><table class="tbl"><thead><tr><th>Case</th><th>Highest pressure (kPa)</th><th>Lowest pressure (kPa)</th><th>Peak reverse flow</th><th>Time reversed (s)</th></tr></thead><tbody>${cc.rows.map((r, i) => r.err ? `<tr><td>${esc(r.n)}</td><td colspan="4">${esc(r.err)}</td></tr>` : `<tr${best && best.n === r.n ? ' class="vsel"' : ''}><td><span style="display:inline-block;width:10px;height:10px;background:${VCC_COL[i % 6]};margin-right:6px"></span>${esc(r.n)}${best && best.n === r.n ? '<span class="vrec">Best</span>' : ''}</td><td class="n" style="color:${r.pmax > r.rating ? '#c0392b' : ''}">${vF(r.pmax, 0)}</td><td class="n" style="color:${r.pmin <= -95 ? '#c0392b' : r.pmin < -50 ? '#c26a10' : ''}">${vF(r.pmin, 0)}</td><td class="n">${fq(r.rev, 1)}</td><td class="n">${vF(r.revT, 1)}</td></tr>`).join('')}</tbody></table></div>`;
  const cs = ok.map((r, i) => ({ r, c: VCC_COL[i % 6] }));
  o += `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${vTraceChart(330, 190, 'Flow through the valve (L/s, below zero = reversed)', cc.T, cs.map(x => ({ a: x.r.Q, c: x.c })))}${vTraceChart(330, 190, 'Pressure upstream of the valve (kPa)', cc.T, cs.map(x => ({ a: x.r.Hu, c: x.c })))}${vTraceChart(330, 190, 'Pressure downstream of the valve (kPa)', cc.T, cs.map(x => ({ a: x.r.Hd, c: x.c })))}</div>`;
  const slam = ok.find(r => /Slam/.test(r.n)), slow = ok.filter(r => /Actuator/.test(r.n)).sort((a, b) => score(a) - score(b))[0];
  if (open && slam && slow) o += `<div class="small" style="margin-top:6px"><b>Reading it:</b> staying open lets ${fq(open.rev, 1)} run backwards for ${vF(open.revT, 1)} s. A slam shut cuts the reverse flow to ${fq(slam.rev, 1)} but the sudden stop gives ${vF(slam.pmax, 0)} kPa at the top end${slam.pmax > open.pmax ? ' (more than staying open)' : ''}. ${esc(slow.n)} gives ${fq(slow.rev, 1)} reverse flow and ${vF(slow.pmax, 0)} kPa: ${score(slow) < score(slam) ? 'the slower closure is the better compromise here.' : 'the slam shut is not worse than the slower stroke here.'} The valve only helps if it reaches closed before the water column turns round; compare the times in the table.</div>`;
  return o + '</details>';
}
