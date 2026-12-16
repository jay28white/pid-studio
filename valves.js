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
  const body = `<p class="small">On <b class="mono">${esc(l.id)}</b>, about ${Math.round(f * 100)}% along the pipe. The valve goes in line (never on a bend) and shows on the P&amp;ID and the isometric. Size it afterwards in the Valve sizing tab.</p><div class="fld"><label>Make / series</label><select data-mf="ser">${opts}</select></div><div class="fld"><label>Valve DN (mm)</label><input data-mf="dn" value="${mainDn}"><span class="hint">Pipe is DN${mainDn}. A smaller valve than the pipe is normal for control valves.</span></div>${setf}`;
  const r = await modal('Insert ' + VFN[fn].toLowerCase() + ' valve', body, [{ label: 'OK, insert', value: 'ok', pri: true }, { label: 'Cancel', value: 'no' }]); if (r.value !== 'ok') return;
  const I = r.inputs, props = { cv_function: fn, cv_series: I.ser, dn: +I.dn || mainDn, dn_own: true, manual: true, actuation: VSER[I.ser].self ? 'hydraulic_pilot' : 'electric' };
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
  const WB = '#bcd9f5', WD = '#2f80ed', BODY = '#c9ced6', INK = '#14213d', lift = th * 40, open = th > .04, bub = d.sg < 1.5 && open && d.dH > 1;
  let o = `<svg viewBox="0 0 680 340" style="width:100%;max-width:680px;background:#fff;border:1px solid #e3e8ef;border-radius:6px" id="vxs"><defs><marker id="vxa" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="${INK}"/></marker></defs>`;
  const parts = [];
  const gauge = (x, y, lab, val) => `<g><line x1="${x}" y1="${y + 18}" x2="${x}" y2="${y + 38}" stroke="${INK}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="20" fill="#fff" stroke="${INK}" stroke-width="2"/><text x="${x}" y="${y - 2}" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">${vF(val, 1)}</text><text x="${x}" y="${y + 9}" text-anchor="middle" font-size="8" fill="#6b7280">m H2O</text><text x="${x}" y="${y - 25}" text-anchor="middle" font-size="9" fill="#6b7280">${lab}</text></g>`;
  const dots = (path, n, speed) => { let q = ''; if (!open) return q; for (let i = 0; i < n; i++) { const t = ((i / n) + f * speed) % 1, L = path.reduce((a, p, k) => k ? a + Math.hypot(p[0] - path[k - 1][0], p[1] - path[k - 1][1]) : 0, 0); let acc = t * L, pt = path[0]; for (let k = 1; k < path.length; k++) { const sl = Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]); if (acc <= sl) { pt = [path[k - 1][0] + (path[k][0] - path[k - 1][0]) * acc / sl, path[k - 1][1] + (path[k][1] - path[k - 1][1]) * acc / sl]; break; } acc -= sl; pt = path[k]; } q += `<circle cx="${pt[0].toFixed(1)}" cy="${pt[1].toFixed(1)}" r="3" fill="${WD}" opacity=".85"/>`; } return q; };
  if (s.body === 'globe') {
    const L = th * 36, py = 158 - L;
    o += `<rect x="150" y="100" width="380" height="200" rx="14" fill="${BODY}" stroke="${INK}" stroke-width="2"/>`;
    o += `<rect x="40" y="213" width="112" height="64" fill="${BODY}" stroke="${INK}" stroke-width="2"/><rect x="528" y="123" width="112" height="54" fill="${BODY}" stroke="${INK}" stroke-width="2"/>`;
    o += `<rect x="48" y="219" width="104" height="52" fill="${WB}"/><rect x="152" y="219" width="150" height="52" fill="${WB}"/><rect x="300" y="170" width="60" height="101" fill="${WB}"/>`;
    o += `<rect x="190" y="108" width="342" height="62" fill="${WB}"/><rect x="528" y="129" width="104" height="42" fill="${WB}"/>`;
    o += `<rect x="288" y="168" width="12" height="14" fill="#8a919c" stroke="${INK}"/><rect x="360" y="168" width="12" height="14" fill="#8a919c" stroke="${INK}"/>`;
    o += `<rect x="290" y="${py}" width="80" height="12" rx="3" fill="${INK}"/><rect x="326" y="${s.top === 'diaphragm' ? 100 - L * .9 : 66}" width="8" height="${py - (s.top === 'diaphragm' ? 100 - L * .9 : 66)}" fill="#3a4258"/>`;
    if (s.top === 'diaphragm') {
      const dy = 100 - L * .9;
      o += `<path d="M262 108 Q262 34 330 34 Q398 34 398 108 Z" fill="${BODY}" stroke="${INK}" stroke-width="2"/><path d="M272 104 Q272 42 330 42 Q388 42 388 104 Z" fill="#f4f6f9"/>`;
      o += `<path d="M272 ${dy} Q330 ${dy - 10} 388 ${dy}" fill="none" stroke="#8b4a2b" stroke-width="3"/><path d="M272 ${dy} L388 ${dy} L388 104 L272 104 Z" fill="${WB}" opacity=".9"/><path d="M272 ${dy} Q330 ${dy - 10} 388 ${dy}" fill="none" stroke="#8b4a2b" stroke-width="3"/>`;
      let sp = `M330 ${dy - 4}`; const n = 8, top = 48; for (let i = 1; i <= n; i++) sp += ` L${330 + (i % 2 ? 14 : -14)} ${(dy - 4) - (dy - 4 - top) * i / n}`; o += `<path d="${sp}" fill="none" stroke="#555" stroke-width="2"/>`;
      o += `<text x="330" y="26" text-anchor="middle" font-size="10" fill="${INK}">control chamber and spring</text>`;
      o += `<rect x="410" y="18" width="120" height="44" rx="6" fill="#fff6e5" stroke="#e67e22" stroke-width="2"/><text x="470" y="36" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">Pilot</text><text x="470" y="51" text-anchor="middle" font-size="9" fill="${INK}">${s.model === '770' || s.model === '727' ? 'flow set point' : s.model === '730' ? 'upstream set point' : 'downstream set point'}</text>`;
      o += `<path d="M410 40 H388 Q380 40 380 60" fill="none" stroke="#e67e22" stroke-width="2"/><path d="M530 40 H580 V100" fill="none" stroke="#e67e22" stroke-width="2" stroke-dasharray="4 3"/>`;
    } else {
      o += `<rect x="296" y="14" width="72" height="52" rx="6" fill="#e8eefb" stroke="#2f6fed" stroke-width="2"/><text x="332" y="32" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">Actuator</text><text x="332" y="48" text-anchor="middle" font-size="9" fill="${INK}">${vF(th * 100, 0)}% open</text>`;
      o += ctrlBox(430, 14, d);
    }
    o += dots([[70, 245], [330, 245], [330, 142], [610, 150]], 9, 1);
    if (bub) for (let i = 0; i < 7; i++) o += `<circle cx="${375 + ((i * 17 + f * 300) % 90)}" cy="${120 + (i * 7) % 36}" r="${2 + i % 3}" fill="#fff" stroke="#6aa6e8" stroke-width="1"/>`;
    o += gauge(110, 175, 'inlet', d.Hu) + gauge(580, 72, 'outlet', d.Hd);
  } else {
    const cx = 330, cy = 200, r = 56;
    o += `<rect x="40" y="${cy - 34}" width="600" height="68" fill="${BODY}" stroke="${INK}" stroke-width="2"/><rect x="48" y="${cy - 28}" width="584" height="56" fill="${WB}"/>`;
    if (s.body === 'ball') {
      const ang = (1 - th) * 90;
      o += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${BODY}" stroke="${INK}" stroke-width="2"/><g transform="rotate(${ang} ${cx} ${cy})"><clipPath id="vbc"><circle cx="${cx}" cy="${cy}" r="${r - 1}"/></clipPath><g clip-path="url(#vbc)"><rect x="${cx - r}" y="${cy - 26}" width="${2 * r}" height="52" fill="${WB}"/><path d="M${cx - r} ${cy - 26} L${cx} ${cy - 8} L${cx + r} ${cy - 26} M${cx - r} ${cy + 26} L${cx} ${cy + 8} L${cx + r} ${cy + 26}" stroke="${INK}" stroke-width="1.5" fill="none"/></g></g>`;
      o += `<rect x="${cx - 6}" y="64" width="12" height="${cy - r - 64}" fill="#3a4258"/>`;
    } else {
      const ang = (1 - th) * 90;
      o += `<g transform="rotate(${ang} ${cx} ${cy})"><ellipse cx="${cx}" cy="${cy}" rx="7" ry="${r + 6}" fill="${INK}"/></g><circle cx="${cx}" cy="${cy}" r="8" fill="#3a4258"/><rect x="${cx - 6}" y="64" width="12" height="${cy - r - 64}" fill="#3a4258"/>`;
    }
    o += `<rect x="${cx - 46}" y="14" width="92" height="52" rx="8" fill="#e8eefb" stroke="#2f6fed" stroke-width="2"/><text x="${cx}" y="32" text-anchor="middle" font-size="10" font-weight="700" fill="${INK}">Rotork-type</text><text x="${cx}" y="45" text-anchor="middle" font-size="10" fill="${INK}">actuator</text><text x="${cx}" y="58" text-anchor="middle" font-size="8" fill="${INK}">${vF(th * 100, 0)}% open</text>`;
    o += ctrlBox(450, 14, d);
    o += dots([[60, cy], [600, cy]], 10, 1.2) + (bub ? [0, 1, 2, 3, 4, 5].map(i => `<circle cx="${cx + 60 + ((i * 19 + f * 260) % 80)}" cy="${cy - 16 + (i * 9) % 32}" r="${2 + i % 3}" fill="#fff" stroke="#6aa6e8"/>`).join('') : '');
    o += gauge(110, 130, 'inlet', d.Hu) + gauge(580, 130, 'outlet', d.Hd);
  }
  o += `<path d="M20 ${s.body === 'globe' ? 245 : 200} H44" stroke="${INK}" stroke-width="2" marker-end="url(#vxa)"/><text x="22" y="${s.body === 'globe' ? 300 : 262}" font-size="10" fill="${INK}">flow</text>`;
  o += `<text x="12" y="330" font-size="10" fill="${INK}">Opening ${vF(th * 100, 0)}%   Q ${fv(d.Q) !== undefined ? vF(fv(d.Q), 1) : ''} ${fL()}   drop ${vF(d.dH, 1)} m   velocity ${vF(d.vel, 2)} m/s   cavitation index ${d.sg > 50 ? '-' : vF(d.sg, 2)} ${bub ? '(bubbles forming)' : ''}</text></svg>`;
  return o;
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
  VLV.sw = sw; VLV.sig = sig; return sw;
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
  <button class="btn pri sm" data-vact="apply"${s ? '' : ' disabled'} title="Write this make, series and DN into the P&amp;ID item">Use this on the P&amp;ID</button></div>
  <div class="muted small">On the P&amp;ID: ${esc(e.id)} is ${s ? 'a ' + esc(VSER[e.cv_series] ? VSER[e.cv_series].label : 'valve with no make chosen') : 'not given a make yet'}, DN${num(e.dn) || '?'}. What you choose above is a trial until you press Use this on the P&amp;ID.</div>`;
  if (!s) { host.innerHTML = head + `<div class="hmsg">Choose a function and a make / series to size this valve.</div></div>`; bindV(host); return; }
  if (fn && !s.fns.includes(fn)) { host.innerHTML = head + `<div class="hmsg" style="color:#c0392b">${esc(s.label)} does not do ${esc(VFN[fn])}. Pick another series.</div></div>`; bindV(host); return; }
  const sw = vlvCompute(e);
  if (sw.error) { host.innerHTML = head + `<div class="hmsg">${esc(sw.error)}</div></div>`; bindV(host); return; }
  const reg = sw.reg, rows = sw.sizeRows || [], pts = sw.pts, regI = sw.regInfo;
  const stateTxt = !regI ? 'No set point entered: valve fully open in the model.' : regI.state === 'regulating' ? 'Regulating to the set point.' : regI.state === 'open' ? 'Fully open: the set point is not reached or not needed.' : regI.state === 'no flow' ? 'No flow through the valve.' : 'At its limit: ' + regI.state + '.';
  const rowHTML = r => { const c = vSigmaTxt(r.sg), okv = r.v <= (s.vmax > 5 ? 4 : s.vmax) && r.v >= s.vmin, tc = r.th > .85 ? 'warn' : r.th < .12 ? 'warn' : 'ok'; return `<tr><td>${esc(r.nm)}</td><td class="n">${fq(r.Q, 1)}</td><td class="n">${vF(r.dH, 1)}</td><td class="n">${vF(r.dH * 9.81 / 100, 2)}</td><td class="n">${vF(r.kvr, 0)}</td><td class="n" style="color:${lvl[tc][0]}">${vF(r.th * 100, 0)}%</td><td class="n" style="color:${okv ? '' : lvl.warn[0]}">${vF(r.v, 2)}</td><td class="n" style="color:${lvl[c[1]][0]}">${r.sg > 50 || r.dH < 1.5 ? '-' : vF(r.sg, 2)}</td></tr>`; };
  const sizing = `<h4>1. Sizing at the system duty</h4><div class="muted small">Pressures and flows come from the Hydraulics model of this P&amp;ID (steady state, valve regulating to its set point). Kv needed = Q / sqrt(drop in bar), the IEC 60534 liquid equation. Opening is read from an equal-percentage curve (rangeability ${s.R}:1).</div>
  <div class="grid-scroll"><table class="tbl"><thead><tr><th>Case</th><th>Flow (${fL()})</th><th>Drop (m)</th><th>Drop (bar)</th><th>Kv needed</th><th>Opening</th><th>Velocity (m/s)</th><th>Cavitation index</th></tr></thead><tbody>${rows.map(rowHTML).join('')}</tbody></table></div>
  <div class="small">Kv fully open (${esc(s.label)} DN${dn}): <b>${vF(sw.kvs, 0)}</b>${num(e.cv_kv) > 0 && ser === e.cv_series ? ' (your catalogue Kv)' : ' (indicative catalogue value)'}. ${esc(stateTxt)} ${reg && regI && regI.state !== 'no flow' ? `Working point: ${vF(reg.theta * 100, 0)}% open, ${vF(reg.Hu, 1)} m upstream, ${vF(reg.Hd, 1)} m downstream, ${vF(Math.abs(reg.dH) * 1000 * 9.81 * Math.abs(reg.Q) / 1000 / 1000, 1)} kW of head burned across the valve.` : ''}</div>
  <details class="small"><summary>Which size fits? (DN table)</summary><div class="grid-scroll"><table class="tbl"><thead><tr><th>DN</th><th>Kv open</th><th>Opening low / normal / max</th><th>Velocity at normal (m/s)</th><th>Verdict</th></tr></thead><tbody>${sw.dnTab.map(r => `<tr${r.d === dn ? ' style="background:#eef5ff"' : ''}><td>${r.d}</td><td class="n">${vF(r.kvs, 0)}</td><td class="n">${vF(r.thL * 100, 0)} / ${vF(r.th * 100, 0)} / ${vF(r.thM * 100, 0)}%</td><td class="n">${vF(r.v, 2)}</td><td>${r.ok ? '<b style="color:#17794a">suitable</b>' : r.th < .3 ? 'oversized' : r.th > .8 ? 'too small' : 'velocity out of range'}</td></tr>`).join('')}</tbody></table></div></details>`;
  /* swap comparison */
  const ftf0 = has(e.cv_ftf0) ? +e.cv_ftf0 : null, curFtf = (() => { const c = vcvFtf({ cv_series: e.cv_series }, dn); return c ? c.ftf : vNearFtf(dn); })(), nrm = rows[1];
  const cand = Object.keys(VSER).filter(k => !fn || VSER[k].fns.includes(fn));
  const swapRows = cand.map(k => { const q = VSER[k], kvs = vcvKvTab(q, dn), th = kvs && nrm ? vcvTheta(nrm.kvr, kvs, q.R) : null, f = vcvFtf({ cv_series: k }, dn), ftf = f ? f.ftf : vNearFtf(dn), ref = ftf0 !== null ? ftf0 : curFtf, d = ftf !== null && ref !== null ? ftf - ref : null, dpOk = nrm ? nrm.dH * 9.81 / 100 >= q.minDp : true, pnOk = true;
    return `<tr${k === ser ? ' style="background:#eef5ff"' : ''}><td><b>${esc(q.make)}</b> ${esc(q.model)}</td><td class="n">${vF(kvs, 0)}</td><td class="n" style="color:${th === null ? '' : th > .85 || th < .15 ? lvl.warn[0] : ''}">${th === null ? '-' : vF(th * 100, 0) + '%'}</td><td class="n">${ftf === null ? '-' : ftf}</td><td class="n" style="color:${d === null ? '' : Math.abs(d) <= 10 ? lvl.ok[0] : lvl.warn[0]}">${d === null ? '-' : (d > 0 ? '+' : '') + d + ' mm'}</td><td class="n">PN${q.pn >= 25 ? q.pn : q.pn}</td><td class="n" style="color:${dpOk ? '' : lvl.bad[0]}">${q.minDp} bar</td><td class="small">${esc(q.resp)}</td><td class="small">${esc(q.fail)}</td><td class="small">${esc(q.power)}</td><td><button class="btn sm" data-vact="swap" data-key="${k}">Swap</button></td></tr>`; }).join('');
  const swap = `<h4>2. Swap and interchange</h4><div class="muted small">Compare every make that can do this job at the same size. Face-to-face difference tells you whether the new valve fits the existing spool without a spacer or pipework change. Enter the face-to-face of the valve you are replacing if it differs.</div>
  <div class="hform"><label>Existing valve face-to-face (mm) <input style="width:90px" data-vset="cv_ftf0" value="${ftf0 === null ? '' : ftf0}" placeholder="${curFtf ?? ''}"></label><span class="muted small">Press Swap to put the make into the P&amp;ID: the P&amp;ID, isometric, hydraulics and spool lengths all follow.</span></div>
  <div class="grid-scroll"><table class="tbl"><thead><tr><th>Make / type</th><th>Kv open</th><th>Opening at duty</th><th>Face-to-face (mm)</th><th>Change in length</th><th>Rating</th><th>Min. drop</th><th>Response</th><th>Fail-safe</th><th>Supply and signals</th><th></th></tr></thead><tbody>${swapRows}</tbody></table></div>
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
  <div id="aniVC">${aniControls('aniVC')}<div id="vxsHost" style="margin-top:6px"></div><div id="vlvLive" class="small" style="margin:6px 0"></div><div class="vcharts" style="display:flex;flex-wrap:wrap;gap:8px">${charts}</div></div>
  <div class="small" id="vlvImpact"></div>`;
  /* logic tests and suitability */
  const T = VLV.tests && VLV.tests.id === e.id ? VLV.tests.rows : null;
  const suit = vSuit().filter(r => r.id === e.id || true);
  const logic = `<h4>4. Logic tests: opening, closing and failure</h4><div class="muted small">Runs this valve fully open, closed, then a pump trip, and reports what the system does: overpressure, dead-head, backflow, vacuum, cavitation and minimum drop.</div><div class="hform"><button class="btn pri" data-vact="tests">Run logic tests for ${esc(e.id)}</button></div>${T ? `<table class="tbl"><thead><tr><th>Test</th><th>Result</th><th>What happens</th></tr></thead><tbody>${T.map(r => `<tr><td>${esc(r.t)}</td><td style="color:${lvl[r.lvl][0]};font-weight:700">${lvl[r.lvl][1]}</td><td class="small">${esc(r.d)}</td></tr>`).join('')}</tbody></table>` : ''}
  <h4>5. Are the valves in the model suitable?</h4>${suit.length ? `<table class="tbl"><thead><tr><th>Valve</th><th></th><th>Finding</th></tr></thead><tbody>${suit.map(r => `<tr><td class="mono">${esc(r.id)}</td><td style="color:${lvl[r.sev][0]};font-weight:700">${lvl[r.sev][1]}</td><td class="small">${esc(r.msg)}</td></tr>`).join('')}</tbody></table>` : '<div class="muted small">No concerns found on the isolation, check or control valves.</div>'}
  <div class="small" style="margin-top:8px;color:#6b7280">Open method: IEC 60534 liquid sizing, equal-percentage characteristic, cavitation index sigma = (upstream absolute pressure - vapour pressure) / drop. Catalogue values are indicative: the Bermad 730 body data come from a distributor submittal and are used for the whole 700 series; actuated bodies use typical Kv = c x DN^2. This tool does not replace the Bermad or Rotork sizing programs. Confirm Kv, rating, face-to-face, minimum drop and cavitation limits with the supplier before ordering. In the surge model a regulating valve is held at its steady-state setting.</div></div>`;
  host.innerHTML = head + sizing + swap + xs + logic; bindV(host);
  /* animation */
  const dd = th => ({ Q: vLook(pts, th, 'Q'), Hu: vLook(pts, th, 'Hu'), Hd: vLook(pts, th, 'Hd'), dH: vLook(pts, th, 'dH'), sg: vLook(pts, th, 'sg'), vel: vLook(pts, th, 'vel'), pumpH: vLook(pts, th, 'pumpH') });
  const draw = f => {
    const th = f < .5 ? 1 - 1.8 * f : .1 + 1.8 * (f - .5), d = dd(th), box = $('#vxsHost'); if (!box) return;
    box.innerHTML = vXsec(s, th, d, f * 6);
    const q0 = pts[0].Q, qn = d.Q;
    $('#vlvLive').innerHTML = `<b>${vF(th * 100, 0)}% open</b>: flow ${fq(d.Q, 1)} (${vF(q0 ? d.Q / q0 * 100 : 0, 0)}% of wide-open), upstream ${vF(d.Hu, 1)} m, downstream ${vF(d.Hd, 1)} m, drop ${vF(d.dH, 1)} m${d.pumpH !== null ? `, pump head ${vF(d.pumpH, 1)} m` : ''}. ${d.sg < 1.5 && d.dH > 1 ? `<span style="color:#c0392b">Cavitation index ${vF(d.sg, 2)}: bubbles form and collapse at the seat.</span>` : ''}`;
    ['vm1', 'vm2', 'vm3', 'vm4'].forEach(id => { const ln = document.getElementById(id); if (ln) { const x = 44 + (330 - 54) * th; ln.setAttribute('x1', x); ln.setAttribute('x2', x); } });
  };
  aniBind('aniVC', draw, 20);
  const lo = pts[pts.length - 1], hi = pts[0];
  $('#vlvImpact').innerHTML = `<b>Impact on the system:</b> closing from 100% to 10% cuts the flow from ${fq(hi.Q, 1)} to ${fq(lo.Q, 1)}, moves the upstream pressure from ${vF(hi.Hu, 1)} to ${vF(lo.Hu, 1)} m and the downstream pressure from ${vF(hi.Hd, 1)} to ${vF(lo.Hd, 1)} m${hi.pumpH !== null ? `, and the pump moves from ${vF(hi.pumpH, 1)} m to ${vF(lo.pumpH, 1)} m head (${vF(hi.pumpP, 0)} to ${vF(lo.pumpP, 0)} kW)` : ''}. The loss across the valve rises from ${vF(hi.dH, 1)} to ${vF(lo.dH, 1)} m.`;
}
function bindV(host) {
  host.onchange = ev => {
    const t = ev.target, e = E(VLV.id); if (!t || !e) return;
    if (t.dataset.vsel) { const k = t.dataset.vsel; if (k === 'id') { VLV.id = t.value; VLV.ser = null; VLV.dn = null; VLV.tests = null; } else if (k === 'ser') VLV.ser = t.value || null; else if (k === 'dn') VLV.dn = +t.value; vlvRender(); return; }
    if (t.dataset.vset) { const k = t.dataset.vset; let v = t.value.trim(); if (k === 'cv_function') { if (v) e[k] = v; else delete e[k]; } else if (v === '') delete e[k]; else if (k === 'cv_set_flow') e[k] = +(+fin(v)).toFixed(6); else e[k] = +v; VLV.tests = null; touch(); }
  };
  host.onclick = ev => {
    const b = ev.target.closest('[data-vact]'); if (!b) return; const e = E(VLV.id); if (!e) return; const a = b.dataset.vact;
    if (a === 'apply' || a === 'swap') { const k = a === 'swap' ? b.dataset.key : (VLV.ser || e.cv_series); if (!VSER[k]) return; const dn = VLV.dn || num(e.dn); e.cv_series = k; if (dn) { e.dn = dn; e.dn_own = true; } delete e.cv_kv; e.actuation = VSER[k].self ? 'hydraulic_pilot' : (e.actuation && e.actuation !== 'hydraulic_pilot' ? e.actuation : 'electric'); e.manual = true; VLV.ser = null; VLV.dn = null; VLV.tests = null; touch(); toast(`${e.id} is now ${VSER[k].label}, DN${e.dn}. The P&ID, isometric, hydraulics and spool lengths follow.`); }
    if (a === 'tests') withBusy('Running the valve logic tests…', async () => { try { VLV.tests = { id: e.id, rows: await vlvRunTests(e) }; } catch (x) { console.error(x); VLV.tests = { id: e.id, rows: [{ t: 'Tests', lvl: 'bad', d: x.message }] }; } vlvRender(); });
  };
}
