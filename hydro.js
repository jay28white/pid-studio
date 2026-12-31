/* Hydraulics: steady-state (Darcy-Weisbach + Colebrook-White, global gradient solver) and transient (method of characteristics).
   Pure calculation, no DOM. All inputs come from the model S (lines, elements). EVERY default below is an assumption for a first look:
   the responsible engineer must replace them with real pump curves, pipe-supplier dimensions/moduli and valve curves before relying on any result. */

const G = 9.81;
const HYD = {
  last: null,                       // last result set
  steadyQ: null,                    // last steady flows by line id (m3/s), used by the isometric Play view
  p: { scenario: 'trip', tsim: 60, tEvent: 2, valve: '', closeT: 3, cvDelay: 1.5, off: {}, chart: 'hgl', av: true, compare: false },
};

/* ---------------- pipe data (STARTER VALUES, verify against the supplier catalogue) ---------------- */
const PE_OD = { 50: 63, 80: 90, 100: 110, 150: 160, 200: 225, 250: 280, 300: 315, 350: 355, 400: 400, 450: 450, 500: 500, 600: 630, 700: 710, 750: 800, 800: 800, 900: 900, 1000: 1000 };
const STEEL_OD = { 50: 60.3, 80: 88.9, 100: 114.3, 150: 168.3, 200: 219.1, 250: 273.1, 300: 323.9, 350: 355.6, 400: 406.4, 450: 457.2, 500: 508, 600: 610, 700: 711, 750: 762, 800: 813, 900: 914, 1000: 1016 };
const PE_SDR = { 6.3: 26, 8: 21, 10: 17, 12.5: 13.6, 16: 11, 20: 9, 25: 7.4 };
// family: E in MPa at 20 C, eps = design roughness (mm), surge = allowable occasional pressure / PN
const MATH = {
  'PE100': { fam: 'pe', E: 1000, eps: .06, surge: 1.5 }, 'PVC-U': { fam: 'pvc', E: 3000, sg: 12.5, eps: .06, surge: 1.4 }, 'PVC-M': { fam: 'pvc', E: 3000, sg: 17.5, eps: .06, surge: 1.4 },
  'PVC-O': { fam: 'pvc', E: 4000, sg: 25, eps: .06, surge: 1.4 }, 'GRP': { fam: 'grp', E: 12000, eps: .06, surge: 1.4 },
  'MSCL': { fam: 'steel', E: 200000, eps: .1, lining: 6, surge: 1.1 }, 'steel_epoxy_lined': { fam: 'steel', E: 200000, eps: .06, lining: .5, surge: 1.1 },
  'carbon_steel_unlined': { fam: 'steel', E: 200000, eps: .3, lining: 0, surge: 1.1 }, 'DICL': { fam: 'di', E: 170000, eps: .1, surge: 1.1 },
  'SS316': { fam: 'ss', E: 200000, eps: .05, surge: 1.1 }, 'duplex': { fam: 'ss', E: 200000, eps: .05, surge: 1.1 }, 'super_duplex': { fam: 'ss', E: 200000, eps: .05, surge: 1.1 },
};
const KOPEN = { isolation_valve: { butterfly: .4, gate_resilient_seat: .2, knife_gate: .2, ball: .1, plug: .5, other: .4 }, control_valve: 4, flowmeter: .1, bend: .3, check_valve: { swing: 1.5, dual_plate: 1.2, nozzle: .8, tilting_disc: 1.0, ball: 1.5, other: 1.5 } };

function fluidProps(l) {
  const fl = (l && fluidOf(l)) || {}, sg = num(fl.sg) ?? REF.fluidPresets[fl.preset]?.sg ?? 1, T = num(fl.temp_c) ?? 25;
  const rho = 1000 * sg, nuO = num(sysData().nu_mm2s), mu = nuO ? nuO * 1e-6 * rho : 2.414e-5 * Math.pow(10, 247.8 / (T + 273.15 - 140)) * (1 + 3 * Math.max(0, sg - 1));
  return { sg, T, rho, nu: mu / rho, K: 2.2e9 * (1 + .3 * (sg - 1)) };
}
function pipeGeom(l) {
  const dn = num(lget(l, 'dn')) || 100, mat = lget(l, 'material') || 'PE100', m = MATH[mat] || MATH.PE100, pn = num(lget(l, 'pressure_class')) || 16, fp = fluidProps(l);
  let OD, e, D, notes = [];
  if (m.fam === 'pe' || m.fam === 'pvc') {
    OD = PE_OD[dn] || dn * 1.05;
    if (m.fam === 'pe') e = OD / (PE_SDR[pn] || 11); else e = OD * (pn / 10) / (2 * m.sg + pn / 10);
    e = Math.max(e, 1.8); D = OD - 2 * e;
  } else if (m.fam === 'steel' || m.fam === 'ss') {
    OD = STEEL_OD[dn] || dn * 1.05; e = m.fam === 'ss' ? (dn <= 200 ? 3 : 4) : (OD <= 115 ? 3.6 : OD <= 220 ? 4.5 : OD <= 330 ? 6 : OD <= 510 ? 6.4 : 7.9);
    D = OD - 2 * e - 2 * (m.lining || 0);
  } else if (m.fam === 'di') { e = Math.max(6, 9 * (.5 + .001 * dn)); D = dn - 8; OD = D + 2 * e + 8; }
  else { D = dn; e = 3 + dn * .02 * Math.max(pn, 10) / 16; OD = D + 2 * e; }   // GRP sized by internal diameter
  const dT = Math.max(0, fp.T - 20), Ef = (m.fam === 'pe' ? 1 - .012 * dT : m.fam === 'pvc' ? 1 - .006 * dT : 1) * m.E * 1e6;
  if (num(l.id_mm) > 0) D = num(l.id_mm);
  const Dm = D / 1000, em = e / 1000, a = Math.sqrt((fp.K / fp.rho) / (1 + (fp.K / Ef) * (Dm / em) / (1 - Math.pow(({ pe: .45, pvc: .38, steel: .3, di: .28, ss: .3 })[m.fam] ?? .3, 2))));
  const eps = (num(l.roughness_mm) ?? m.eps) / 1000;
  const derate = (m.fam === 'pe' || m.fam === 'pvc') ? Math.max(.4, 1 - .0125 * dT) : 1;
  return { dn, mat, pn, D: Dm, e: em, OD: OD / 1000, A: Math.PI * Dm * Dm / 4, eps, E: Ef, a, rho: fp.rho, nu: fp.nu, K: fp.K, T: fp.T, derate, ratingKPa: pn * 100 * derate, surgeFactor: m.surge, fam: m.fam };
}

/* Colebrook-White friction factor (Darcy). Laminar below Re 2000, blended 2000-4000. */
function colebrook(Re, rel) {
  Re = Math.max(Re, 1e-9);
  const turb = () => { let f = Math.pow(-1.8 * Math.log10(Math.pow(rel / 3.7, 1.11) + 6.9 / Re), -2); for (let i = 0; i < 30; i++) { const n = Math.pow(-2 * Math.log10(rel / 3.7 + 2.51 / (Re * Math.sqrt(f))), -2); if (Math.abs(n - f) < 1e-9) { f = n; break; } f = n; } return f; };
  if (Re < 2000) return 64 / Re; if (Re > 4000) return turb();
  const t = (Re - 2000) / 2000; return (1 - t) * 64 / 2000 + t * turb();
}

/* ---------------- network build ---------------- */
const INLINE_H = new Set(['pump', 'check_valve', 'isolation_valve', 'control_valve', 'flowmeter', 'bend', 'scour_valve']);
function elevOf(e) { return num(e.elev_m) ?? num(e.base_elev_m) ?? 0; }
function leadsToTank(id, seen = new Set()) { if (seen.has(id)) return false; seen.add(id); return outs(id).some(l => (E(l.to) && E(l.to).type === 'tank') || leadsToTank(l.to, seen)); }
function hydBuild() {
  const warn = [], assume = [], pipes = [], elems = {}, node = {}, idx = {};
  const noElev = S.elements.filter(e => !has(e.elev_m) && !has(e.base_elev_m) && e.type !== 'terminal').length;
  if (noElev) assume.push(`${noElev} element(s) have no elevation (m RL): assumed 0 m. Enter elevations in the Item tab for a real profile.`);
  const inl = id => { const e = E(id); return e && INLINE_H.has(e.type) && ins(id).length === 1 && outs(id).length === 1; };
  const nIn = (id) => inl(id) ? id + ':u' : id, nOut = (id) => inl(id) ? id + ':d' : id;
  S.lines.forEach((l, i) => {
    if (!E(l.from) || !E(l.to)) return;
    const g = pipeGeom(l); let L = num(lget(l, 'length_m'));
    if (L === null || L <= 0) { L = 10; assume.push(`${l.id}: no length entered, assumed 10 m.`); }
    if (!has(lget(l, 'dn'))) assume.push(`${l.id}: no DN entered, assumed 100.`);
    if (!MATH[lget(l, 'material')]) assume.push(`${l.id}: material "${lget(l, 'material') ?? 'none'}" unknown to the hydraulics model, PE100 assumed.`);
    const p = { i: pipes.length, id: l.id, l, from: l.from, to: l.to, s: nOut(l.from), t: nIn(l.to), L, z1: elevOf(E(l.from)), z2: elevOf(E(l.to)), ...g };
    p.f0 = colebrook(Math.max(.5, 1) * g.D / g.nu, g.eps / g.D);   // friction factor at ~1 m/s, used by the transient solver
    pipes.push(p);
  });
  // element nodes
  S.elements.forEach(e => {
    const t = e.type, fp = pipes.find(p => p.to === e.id || p.from === e.id), gD = fp ? fp.D : .1;
    const o = { id: e.id, e, type: t, u: null, d: null };
    if (t !== 'scour_valve' && inl(e.id)) { o.mode = 'inline'; o.u = e.id + ':u'; o.d = e.id + ':d'; }
    else if (t === 'scour_valve' && ins(e.id).length === 1 && outs(e.id).length === 1) { o.u = e.id + ':u'; o.d = e.id + ':d'; o.mode = leadsToTank(e.id) ? 'inline' : 'closed'; o.K = num(e.k_open) ?? .2; }   // a scour valve on a branch to a drain is shut in service; one on the main route passes flow
    else if (t === 'scour_valve') o.mode = 'dead';
    const A = Math.PI * gD * gD / 4;
    if (t === 'isolation_valve') { o.K = num(e.k_open) ?? (KOPEN.isolation_valve[e.style] ?? .4); o.closeT = num(e.closing_time_s); }
    else if (t === 'control_valve') { o.K = num(e.k_open) ?? (typeof vcvKopen === 'function' ? vcvKopen(e, gD) : null) ?? KOPEN.control_valve; o.reg = typeof vcvRegSpec === 'function' ? vcvRegSpec(e) : null; o.failMode = e.fail_position; o.failT = num(e.fail_time_s) ?? 10; }
    else if (t === 'flowmeter') o.K = num(e.k_open) ?? KOPEN.flowmeter;
    else if (t === 'bend') o.K = .3;
    else if (t === 'check_valve') { o.K = num(e.k_open) ?? (KOPEN.check_valve[e.style] ?? 1.5); o.delay = num(e.closure_delay_s) ?? 0; }
    if (t === 'pump') {
      const Qd = (num(e.duty_flow_ls) || 25) / 1000, Hd = num(e.duty_head_m) || 50;
      if (!has(e.duty_flow_ls) || !has(e.duty_head_m)) assume.push(`${e.id}: no duty point entered, assumed ${fq(Qd * 1000, 1)} at ${Hd} m.`);
      let Hs = num(e.shutoff_head_m) ?? 1.25 * Hd; if (Hs < Hd * 1.02) { assume.push(`CHECK ${e.id}: shut-off head ${Hs} m is not above the duty head ${Hd} m, which gives a flat or impossible curve. The model used ${(1.25 * Hd).toFixed(0)} m (125% of duty head) instead. Correct the pump data, because parallel pumps split flow very unevenly on flat curves.`); Hs = 1.25 * Hd; }
      const eta = (num(e.efficiency_pct) ?? 75) / 100;
      const rpm = num(e.speed_rpm) ?? 1480, Pk = num(e.power_kw) ?? (1000 * G * Qd * Hd / eta / 1000) * 1.1;
      const I = num(e.inertia_kgm2) ?? 1.5e7 * Math.pow(Pk / Math.pow(rpm, 3), .9556);
      const sp = Math.max(.3, Math.min(1.2, (num(e.speed_pct) || 100) / 100)); if (sp !== 1) assume.push(`${e.id}: running at ${(sp * 100).toFixed(0)}% speed (affinity laws on the curve).`);
      Object.assign(o, { Qd, Hd, Hs: Hs * sp * sp, kp: Math.max(1e-6, (Hs - Hd) / (Qd * Qd)), sp, eta, rpm, w0: rpm * sp * 2 * Math.PI / 60, Pk, I, fixed: !/vsd/.test(e.drive || ''), run: !HYD.p.off[e.id] });
      if (!has(e.shutoff_head_m)) assume.push(`${e.id}: no pump curve entered: shut-off head assumed 125% of duty head, parabolic curve through the duty point, efficiency ${Math.round(eta * 100)}%.`);
      if (!has(e.inertia_kgm2)) assume.push(`${e.id}: rotating inertia assumed ${I.toFixed(2)} kg m2 (Thorley estimate from ${Pk.toFixed(0)} kW at ${rpm} rpm).`);
      if (/vsd/.test(e.drive || '')) assume.push(`${e.id}: VSD drive modelled as a fixed-speed pump (soft-start / trip ramps not included).`);
      if (!ins(e.id).length) { o.sump = num(e.suction_level_m) ?? elevOf(e); assume.push(`${e.id}: no suction line: suction head taken as ${o.sump} m RL (set "Suction level" on the pump).`); }
      if (!(outs(e.id).length === 1)) warn.push(`${e.id}: pump must have exactly one discharge line.`);
    }
    if (t === 'tank') { const role = !ins(e.id).length ? 'src' : 'dst', g = tankGeom(e, role); o.head = g.base + g.init; o.geom = g; o.role = role; if (role === 'dst' && num(sysData().backp_m) !== null) { o.head = elevOf(e) + num(sysData().backp_m); assume.push(`${e.id}: discharge back pressure of ${num(sysData().backp_m)} m H2O from System information is used in place of the tank water level.`); } }
    if (t === 'tank' && o.geom) { const gg = o.geom, md = e.hyd_lvl; if (md && md !== 'init') { const lv = md === 'min' ? gg.minL : md === 'max' ? gg.maxL : md === 'mid' ? (gg.minL + gg.maxL) / 2 : num(e.hyd_lvl_m); if (lv !== null && lv !== undefined) { o.head = gg.base + lv; assume.push(`${e.id}: water level ${lv.toFixed(1)} m above the floor (${md}) chosen for this run.`); } } if (num(e.hyd_back_kpa)) { o.head += num(e.hyd_back_kpa) / 9.81; assume.push(`${e.id}: ${num(e.hyd_back_kpa)} kPa of extra back pressure applied.`); } }
    if (t === 'terminal') { o.head = elevOf(e); if (num(sysData().backp_m) !== null && !outs(e.id).length) { o.head += num(sysData().backp_m); assume.push(`${e.id}: discharge back pressure of ${num(sysData().backp_m)} m H2O from System information applied at this point.`); } }
    elems[e.id] = o;
  });
  // nodes
  const add = (id, k, head) => { if (!node[id]) node[id] = { id, kind: k, head, pipes: [] }; return node[id]; };
  Object.values(elems).forEach(o => {
    if (o.type === 'tank' || o.type === 'terminal') add(o.id, 'fixed', o.head);
    else if (o.u) { add(o.u, 'free'); add(o.d, 'free'); }
    else add(o.id, 'free');
  });
  pipes.forEach(p => { if (!node[p.s]) add(p.s, 'free'); if (!node[p.t]) add(p.t, 'free'); node[p.s].pipes.push({ p, end: 's' }); node[p.t].pipes.push({ p, end: 't' }); });
  // pump without a suction line: virtual fixed-head suction node
  Object.values(elems).forEach(o => { if (o.type === 'pump' && !ins(o.id).length) { o.u = o.id + ':u'; o.d = o.id + ':d'; o.mode = 'inline'; add(o.u, 'fixed', o.sump); add(o.d, 'free'); const outp = pipes.find(p => p.from === o.id); if (outp) { outp.s = o.d; node[o.id] && delete node[o.id]; } } });
  // rebuild pipe lists after any change
  Object.values(node).forEach(n => n.pipes = []);
  pipes.forEach(p => { if (!node[p.s]) add(p.s, 'free'); if (!node[p.t]) add(p.t, 'free'); node[p.s].pipes.push({ p, end: 's' }); node[p.t].pipes.push({ p, end: 't' }); });
  Object.values(node).forEach(n => { if (n.kind === 'free' && n.pipes.length === 1 && !Object.values(elems).some(o => o.u === n.id || o.d === n.id)) n.kind = 'dead'; });
  // air valves: each sits on the node (tee) its branch line leaves from; the transient solver lets air in/out there
  const avs = [];
  S.elements.filter(e => e.type === 'air_valve').forEach(e => {
    const l = S.lines.find(x => x.from === e.id || x.to === e.id); if (!l) return; const nid = l.from === e.id ? l.to : l.from;
    if (!node[nid] || node[nid].kind === 'fixed') { assume.push(`${e.id}: not on a pipe junction, so it is ignored by the transient model.`); return; }
    const din = num(e.air_in_mm) ?? 50, dout = num(e.air_out_mm) ?? 25;
    if (!has(e.air_in_mm) || !has(e.air_out_mm)) assume.push(`${e.id}: air orifices assumed ${din} mm inflow / ${dout} mm outflow (enter the supplier's values in the Item tab).`);
    const A = d => Math.PI * (d / 1000) ** 2 / 4, c = (Cd, d) => Cd * A(d) * Math.sqrt(2 * G * 830);
    const av = { id: e.id, node: nid, z: elevOf(E(nid)), cin: c(.6, din), cout: c(.5, dout), din, dout, Va: 0 }; node[nid].av = av; avs.push(av);
  });
  // spring-loaded relief valves: on the tee their branch line leaves from; transient cases only (the steady state ignores them)
  const rvs = [];
  S.elements.filter(e => e.type === 'relief_valve').forEach(e => {
    const l = S.lines.find(x => x.from === e.id || x.to === e.id); if (!l) return; const nid = l.from === e.id ? l.to : l.from;
    if (!node[nid] || node[nid].kind === 'fixed') { assume.push(`${e.id}: not on a pipe junction, so it is ignored by the transient model.`); return; }
    const ps = node[nid].pipes.map(q => q.p.ratingKPa).filter(v => v > 0), rate = ps.length ? Math.min(...ps) : 1600, set = num(e.set_kpa) ?? Math.round(.95 * rate), dmm = num(e.relief_dn_mm) ?? (num(e.dn) ? num(e.dn) * .8 : 80);
    if (!has(e.set_kpa)) assume.push(`${e.id}: set pressure assumed ${set} kPa (95% of the lowest pipe rating at its junction). Enter the real set pressure in the Item tab.`);
    if (!has(e.relief_dn_mm)) assume.push(`${e.id}: relief orifice assumed ${dmm.toFixed(0)} mm (80% of the valve size).`);
    assume.push(`${e.id}: spring-loaded relief valve is simulated in the transient cases only; it opens from ${set} kPa to full lift at ${Math.round(set * 1.1)} kPa and discharges to atmosphere.`);
    const A = Math.PI * (dmm / 1000) ** 2 / 4, rv = { id: e.id, node: nid, z: elevOf(E(nid)), set, setM: set / 9.81, kv: .6 * A * Math.sqrt(2 * G), dmm, vol: 0, qmax: 0, open: 0 }; node[nid].rv = rv; rvs.push(rv);
  });
  const pumps = Object.values(elems).filter(o => o.type === 'pump');
  if (!pumps.length) warn.push('No pump in the model: flow can only be driven by tank levels.');
  if (!pipes.length) warn.push('No pipelines to analyse.');
  const tanks = Object.values(elems).filter(o => o.type === 'tank');
  tanks.forEach(o => { if (!has(o.e.base_elev_m) && !has(o.e.elev_m)) {} });
  return { pipes, elems, node, warn, assume, pumps, tanks, avs, rvs };
}

/* ---------------- steady state: global gradient algorithm ---------------- */
function hydSteadyCore(net, o = {}) {
  const RB = 1e7, links = [];
  net.pipes.forEach(p => links.push({ k: 'pipe', id: p.id, a: p.s, b: p.t, p, r: 0 }));
  Object.values(net.elems).forEach(el => {
    if (!el.u) return;
    const A = (() => { const q = net.pipes.find(p => p.t === el.u || p.s === el.d); return q ? q.A : .01; })();
    const base = { id: el.id, a: el.u, b: el.d, el };
    if (el.type === 'pump') links.push(el.run ? { ...base, k: 'pump' } : { ...base, k: 'minor', kk: 10 / (2 * G * A * A) });   // stopped pump = open passage, K=10
    else if (el.type === 'check_valve') links.push({ ...base, k: 'cv', kk: el.K / (2 * G * A * A) });
    else if (el.mode === 'closed' || ((E(el.id) || {}).state === 'closed' && (el.type === 'isolation_valve' || el.type === 'control_valve'))) links.push({ ...base, k: 'closed' });
    else links.push({ ...base, k: 'minor', kk: ((el.Kreg ?? el.K) || 0) / (2 * G * A * A), closedV: o.closedValve === el.id });
  });
  const ids = Object.keys(net.node), unk = ids.filter(i => net.node[i].kind !== 'fixed'), ix = {}; unk.forEach((i, n) => ix[i] = n);
  const Hn = {}; ids.forEach(i => Hn[i] = net.node[i].kind === 'fixed' ? net.node[i].head : (o.H0 ?? 0));
  const meanFixed = (() => { const f = ids.filter(i => net.node[i].kind === 'fixed'); return f.length ? f.reduce((s, i) => s + net.node[i].head, 0) / f.length : 0; })();
  unk.forEach(i => Hn[i] = meanFixed);
  links.forEach(l => l.Q = l.k === 'closed' ? 0 : .005);
  const FN = l => {                                              // loss F (head a minus head b) and slope N for link flow Q
    const Q = l.Q;
    if (l.k === 'pipe' && sysData().method === 'hw') { const p = l.p, C = (REF.materials[lget(p.l, 'material')] || {}).hw || 130, r = 10.67 * p.L / (Math.pow(C, 1.852) * Math.pow(p.D, 4.871)); l.f = 0; l.Re = Math.abs(Q) / p.A * p.D / p.nu; return [r * Q * Math.pow(Math.abs(Q), .852), Math.max(1.852 * r * Math.pow(Math.abs(Q), .852), .05)]; }
    if (l.k === 'pipe') { const p = l.p, Re = Math.abs(Q) / p.A * p.D / p.nu, f = colebrook(Math.max(Re, 1), p.eps / p.D), r = f * p.L / (2 * G * p.D * p.A * p.A); l.f = f; l.Re = Re; return [r * Q * Math.abs(Q), Math.max(2 * r * Math.abs(Q), .5)]; }
    if (l.k === 'minor') return l.closedV ? [RB * Q, RB] : [l.kk * Q * Math.abs(Q), Math.max(2 * l.kk * Math.abs(Q), .05)];
    if (l.k === 'cv') return Q >= 0 ? [l.kk * Q * Q, Math.max(2 * l.kk * Q, .05)] : [RB * Q, RB];
    if (l.k === 'pump') { const e = l.el, hs = e.Hs + (o.dH || 0); return Q >= 0 ? [-hs + e.kp * Q * Q, Math.max(2 * e.kp * Q, 1)] : [-hs + RB * Q, RB]; }
    return [RB * Q, RB];
  };
  let it = 0, conv = false;
  for (; it < 400; it++) {
    const n = unk.length, M = Array.from({ length: n }, () => new Float64Array(n + 1));
    const gcond = 1e-10;
    unk.forEach(i => { M[ix[i]][ix[i]] += gcond; M[ix[i]][n] += gcond * meanFixed; });
    links.forEach(l => {
      const [F, N] = FN(l), c = 1 / N, s = l.Q - F * c; l._c = c; l._s = s;
      const ia = ix[l.a], ib = ix[l.b];
      if (ia !== undefined) { M[ia][ia] += c; M[ia][n] -= s; if (ib !== undefined) M[ia][ib] -= c; else M[ia][n] += c * Hn[l.b]; }
      if (ib !== undefined) { M[ib][ib] += c; M[ib][n] += s; if (ia !== undefined) M[ib][ia] -= c; else M[ib][n] += c * Hn[l.a]; }
    });
    for (let c = 0; c < n; c++) {                                  // gaussian elimination, partial pivoting
      let pv = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[pv][c])) pv = r;
      [M[c], M[pv]] = [M[pv], M[c]];
      const d = M[c][c] || 1e-12;
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / d; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const X = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * X[k]; X[r] = s / (M[r][r] || 1e-12); }
    let dmax = 0; unk.forEach((i, k) => { dmax = Math.max(dmax, Math.abs(X[k] - Hn[i])); Hn[i] = X[k]; });
    links.forEach(l => { const q = l._s + l._c * (Hn[l.a] - Hn[l.b]); dmax = Math.max(dmax, Math.abs(q - l.Q) * 1e3); l.Q = q; });
    if (dmax < 1e-7) { conv = true; break; }
  }
  const Q = {}, res = { H: Hn, links, iter: it, conv, pipes: [], elems: [] };
  links.forEach(l => { Q[l.id] = l.Q; });
  net.pipes.forEach(p => {
    const q = Q[p.id], V = q / p.A, hf = Hn[p.s] - Hn[p.t], Re = Math.abs(V) * p.D / p.nu, f = colebrook(Math.max(Re, 1), p.eps / p.D);
    const pr = h => (h - (h === Hn[p.s] ? p.z1 : p.z2)) * p.rho * G / 1000;
    res.pipes.push({ id: p.id, Q: q * 1000, V, hf, hfkm: hf / p.L * 1000, Re, f, pS: (Hn[p.s] - p.z1) * p.rho * G / 1000, pT: (Hn[p.t] - p.z2) * p.rho * G / 1000, p });
  });
  net.pumps.forEach(el => {
    const q = Q[el.id] || 0, Hp = Hn[el.d] - Hn[el.u];
    res.elems.push({ id: el.id, type: 'pump', Q: q * 1000, H: Hp, P: q > 0 ? HYD_P(el, q, Hp) : 0, el });
  });
  net.steady = res; HYD.steadyQ = Q;
  return res;
}
function HYD_P(el, q, H) { return 1000 * G * q * H / el.eta / 1000; }       // kW at the shaft (approx, rho = 1000)

/* ---------------- transient: method of characteristics ---------------- */
function hydTransient(net, sc) {
  const t0 = performance.now(), sol = sc.initial, tsim = sc.tsim, tEv = sc.tEvent;
  const pipes = net.pipes, nodes = net.node, els = Object.values(net.elems); els.forEach(el => { el.revMax = 0; el.revT = 0; }); els.forEach(el => { if (el.type === 'control_valve') el.Kreg = sc.regK && sc.regK[el.id] !== undefined ? sc.regK[el.id] : undefined; });
  // time step: shortest "real" pipe sets it; very short pipes use one reach with adjusted wave speed
  const Lmax = Math.max(...pipes.map(p => p.L)), Lref = 2;
  let dt = Math.min(...pipes.filter(p => p.L >= Lref).map(p => p.L / p.a)); if (!isFinite(dt)) dt = Math.min(...pipes.map(p => p.L / p.a));
  const cells = dt0 => pipes.reduce((s, p) => s + Math.max(1, Math.round(p.L / (p.a * dt0))), 0);
  const pl = pipes.reduce((a, b) => b.L > a.L ? b : a); dt = Math.min(dt, pl.L / (pl.a * 20));   // at least 20 reaches in the longest pipe; pipes shorter than 2 m are lumped
  while (cells(dt) > 9000) dt *= 1.25;
  while (tsim / dt > 400000) dt *= 1.25;
  pipes.forEach(p => {
    p.N = Math.max(1, Math.round(p.L / (p.a * dt))); p.aa = p.L / (p.N * dt); p.dx = p.L / p.N;
    { const v = Math.abs(sol.Q[p.id] || 0) / p.A; p.f0 = colebrook((v > .3 ? v : 1) * p.D / p.nu, p.eps / p.D); }
    p.Bc = p.aa / (G * p.A); p.R = p.f0 * p.dx / (2 * G * p.D * p.A * p.A);
    const q0 = sol.Q[p.id] || 0, Hs = sol.H[p.s], Ht = sol.H[p.t];
    p.H = new Float64Array(p.N + 1); p.Qa = new Float64Array(p.N + 1); p.H2 = new Float64Array(p.N + 1); p.Q2 = new Float64Array(p.N + 1);
    for (let i = 0; i <= p.N; i++) { p.H[i] = Hs + (Ht - Hs) * i / p.N; p.Qa[i] = q0; }
    p.Hmax = new Float64Array(p.N + 1).fill(-1e9); p.Hmin = new Float64Array(p.N + 1).fill(1e9); p.Vmax = 0;
    p.zz = i => p.z1 + (p.z2 - p.z1) * i / p.N;
    p.pmax = -1e9; p.pmin = 1e9; p.pmaxAt = 0; p.pminAt = 0; p.pmaxT = 0; p.pminT = 0;
  });
  // element dynamic state
  els.forEach(el => {
    if (el.type === 'pump') { el.w = el.run && sc.kind !== 'start' ? 1 : 0; el.on = sc.kind === 'start' ? false : el.run; el.tripped = false; }
    if (el.type === 'check_valve') { const q = sol.Q[el.id] || 0; el.st = q > 1e-6 ? 'open' : 'closed'; el.tRev = 0; el.delayUsed = sc.kind === 'slam' ? sc.cvDelay : el.delay; }
    if (el.type === 'isolation_valve' || el.type === 'control_valve') el.tau = 1;
  });
  const valveEl = sc.kind === 'valve' ? net.elems[sc.valve] : null;
  const cavTol = 10.0, rec = { t: [], series: {} };
  const recEvery = Math.max(1, Math.round(tsim / dt / 1500));
  const keyU = el => el.id + ' U', keyD = el => el.id + ' D';
  const ser = (k, u) => rec.series[k] || (rec.series[k] = { u, v: [] });
  const ptrs = {};
  // node classification: which element sits on which node
  const elOfU = {}, elOfD = {}; els.forEach(el => { if (el.u) { elOfU[el.u] = el; elOfD[el.d] = el; } });
  const nid = Object.keys(nodes);
  let cav = 0, cavNodes = {}, nStep = 0;
  const pHead = (H, z) => H - z;
  const tauFn = t => Math.max(0, Math.min(1, 1 - (t - tEv) / Math.max(sc.closeT, 1e-3)));
  const quad = (k, B, X) => X <= 0 ? 0 : (k < 1e-12 ? X / B : (-B + Math.sqrt(B * B + 4 * k * X)) / (2 * k));
  const stepN = Math.ceil(tsim / dt);
  // bladder (gas-charged) vessel on a junction node: gas follows P V^n = const, water goes in when the pressure rises above the pre-charge and comes out when it falls
  const VS = sc.vessel && nodes[sc.vessel.node] && nodes[sc.vessel.node].kind !== 'fixed' && !(elOfU[sc.vessel.node] || elOfD[sc.vessel.node]) ? sc.vessel : null;
  if (VS) { const nd = VS.nodeRef = nodes[VS.node], zN = VS.z, hatm = 10.33, hp = VS.preKPa / (9.81) + hatm, nn = VS.n || 1.2, Vt = VS.Vt;
    VS.gasAt = H => Math.min(Vt, Vt * Math.pow(hp / Math.max(0.5, H - zN + hatm), 1 / nn));
    VS.Vg = VS.gasAt(sol.H[VS.node] ?? zN); VS.Vg0 = VS.Vg; VS.VgMin = VS.Vg; VS.pk = -1e9; VS.qin = 0; VS.qmax = 0; VS.qout = 0; VS.Hn = sol.H[VS.node] ?? zN; VS.Hmaxn = -1e9; VS.Hminn = 1e9; VS.VgMax = VS.Vg; }
  const rvOn = sc.rv !== false && !!(net.rvs && net.rvs.length); (net.rvs || []).forEach(r => { r.vol = 0; r.qmax = 0; r.open = 0; });
  const avOn = !!(sc.av && net.avs && net.avs.length); (net.avs || []).forEach(a => { a.Va = 0; a.vmax = 0; a.inMax = 0; a.outMax = 0; });
  // animation frames: H along every pipe (decimated) with the envelopes built up so far
  const frEvery = Math.max(1, Math.ceil(stepN / 260)), nFr = Math.floor(stepN / frEvery) + 2, fr = { t: [], pipes: {}, n: 0 };
  pipes.forEach(p => { const M = Math.min(p.N + 1, 48), idx = []; for (let j = 0; j < M; j++) idx.push(Math.round(j * p.N / Math.max(1, M - 1))); fr.pipes[p.id] = { idx, M, H: new Float32Array(nFr * M), HX: new Float32Array(nFr * M), HN: new Float32Array(nFr * M) }; });
  for (let n = 0; n <= stepN; n++) {
    const t = n * dt;
    // 1. interior points
    pipes.forEach(p => {
      const N = p.N, H = p.H, Q = p.Qa, H2 = p.H2, Q2 = p.Q2, Bc = p.Bc, R = p.R;
      for (let i = 1; i < N; i++) {
        const cp = H[i - 1] + Bc * Q[i - 1] - R * Q[i - 1] * Math.abs(Q[i - 1]), cm = H[i + 1] - Bc * Q[i + 1] + R * Q[i + 1] * Math.abs(Q[i + 1]);
        H2[i] = .5 * (cp + cm); Q2[i] = .5 * (cp - cm) / Bc;
      }
    });
    // helper: characteristic constants at the two ends of a pipe
    const Cp = p => { const N = p.N, q = p.Qa[N - 1]; return p.H[N - 1] + p.Bc * q - p.R * q * Math.abs(q); };
    const Cm = p => { const q = p.Qa[1]; return p.H[1] - p.Bc * q + p.R * q * Math.abs(q); };
    const setEnd = (p, end, H, Q) => { if (end === 's') { p.H2[0] = H; p.Q2[0] = Q; } else { p.H2[p.N] = H; p.Q2[p.N] = Q; } };
    // 2. boundary nodes
    nid.forEach(id => {
      const nd = nodes[id], el = elOfU[id] || elOfD[id];
      if (el && el.u) return;                                     // handled with its element below
      if (nd.kind === 'fixed') { nd.pipes.forEach(({ p, end }) => { if (end === 't') setEnd(p, 't', nd.head, (Cp(p) - nd.head) / p.Bc); else setEnd(p, 's', nd.head, (nd.head - Cm(p)) / p.Bc); }); return; }
      if (nd.kind === 'dead') { nd.pipes.forEach(({ p, end }) => { if (end === 't') setEnd(p, 't', Cp(p), 0); else setEnd(p, 's', Cm(p), 0); }); return; }
      let sw = 0, sb = 0; nd.pipes.forEach(({ p, end }) => { const C = end === 't' ? Cp(p) : Cm(p); sw += C / p.Bc; sb += 1 / p.Bc; });
      let H = sw / sb;
      if (VS && id === VS.node) {                                 // bladder vessel: solve the node head so that pipe flow imbalance = flow into the vessel
        const zN = VS.z, dtt = dt, f = h => (sw - h * sb) - (VS.Vg - VS.gasAt(h)) / dtt; let lo = zN - 9.5, hi = Math.max(H, zN) + 300;
        if (f(lo) < 0) H = lo; else { for (let it = 0; it < 60; it++) { const m = .5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; } H = .5 * (lo + hi); }
        const Vn = VS.gasAt(H), q = (VS.Vg - Vn) / dtt; VS.Vg = Vn; VS.VgMin = Math.min(VS.VgMin, Vn); VS.VgMax = Math.max(VS.VgMax, Vn); VS.qin = q; VS.qmax = Math.max(VS.qmax, q); VS.qout = Math.max(VS.qout, -q); VS.Hn = H; VS.Hmaxn = Math.max(VS.Hmaxn, H); VS.Hminn = Math.min(VS.Hminn, H);
      }
      if (avOn && nd.av) {                                        // air valve: orifice flow balances the water imbalance at the junction
        const av = nd.av, z = av.z, H0 = H, act = av.Va > 0;
        if (act || H0 < z) {
          const g = h => (act && h > z ? av.cout * Math.sqrt(h - z) : 0) - (h < z ? av.cin * Math.sqrt(Math.min(z - h, 4.8)) : 0);
          let lo = Math.min(H0, z), hi = Math.max(H0, z);
          for (let it = 0; it < 40; it++) { const m = .5 * (lo + hi); if (sw - m * sb - g(m) > 0) lo = m; else hi = m; }
          H = .5 * (lo + hi); const net_in = sw - H * sb; av.Va = Math.max(0, av.Va - net_in * dt); av.q = net_in; av.vmax = Math.max(av.vmax, av.Va); av.inMax = Math.max(av.inMax, -net_in); av.outMax = Math.max(av.outMax || 0, net_in);
        } else av.q = 0;
        av.H = H;
      }
      if (rvOn && nd.rv) {                                        // spring-loaded relief valve: opens as the junction pressure passes the set pressure
        const rv = nd.rv, hz = H - rv.z, fo = Math.max(0, Math.min(1, (hz - rv.setM) / (.1 * rv.setM))); rv.fo = fo; rv.qNow = 0;
        if (fo > 0) {
          const g = h => { const x = h - rv.z, f = Math.max(0, Math.min(1, (x - rv.setM) / (.1 * rv.setM))); return f * rv.kv * Math.sqrt(Math.max(0, x)); };
          let lo = rv.z + rv.setM * .9, hi = H; if (sw - lo * sb - g(lo) < 0) { H = lo; } else { for (let it = 0; it < 40; it++) { const m = .5 * (lo + hi); if (sw - m * sb - g(m) > 0) lo = m; else hi = m; } H = .5 * (lo + hi); }
          const q = g(H); rv.qNow = q; rv.vol += q * dt; rv.qmax = Math.max(rv.qmax, q); rv.open = Math.max(rv.open, Math.min(1, (H - rv.z - rv.setM) / (.1 * rv.setM)));
        }
      }
      if (rvOn && nd.rv) nd.rv.Hn = H;
      nd.pipes.forEach(({ p, end }) => { if (end === 't') setEnd(p, 't', H, (Cp(p) - H) / p.Bc); else setEnd(p, 's', H, (H - Cm(p)) / p.Bc); });
    });
    // 3. in-line elements
    els.forEach(el => {
      if (!el.u) return;
      const pu = nodes[el.u].pipes[0] && nodes[el.u].pipes[0].p, pd = nodes[el.d].pipes[0] && nodes[el.d].pipes[0].p;
      const uFixed = nodes[el.u].kind === 'fixed';
      if (!pd) return;
      const cd = pd ? Cm(pd) : 0, Bd = pd.Bc;
      let Q = 0;
      const cu = uFixed ? nodes[el.u].head : (pu ? Cp(pu) : 0), Bu = uFixed ? 0 : (pu ? pu.Bc : 0), Bs = Bu + Bd, Cd = cu - cd;
      const A = (pu || pd).A;
      if (el.type === 'pump') {
        let al = el.w, X = Cd + al * al * el.Hs;
        if (el.on || al >= .02) Q = X >= 0 ? quad(el.kp, Bs, X) : -quad(5 * el.kp, Bs, -X);
        else { const ks = 10 / (2 * G * A * A); Q = Cd >= 0 ? quad(ks, Bs, Cd) : -quad(ks, Bs, -Cd); }   // stopped pump: open passage (K = 10)
      } else if (el.type === 'check_valve') {
        const k = el.K / (2 * G * A * A);
        if (el.st === 'closed') { Q = 0; if (Cd > .2) { el.st = 'open'; } }
        if (el.st === 'open' || el.st === 'rev') {
          Q = Cd >= 0 ? quad(k, Bs, Cd) : -quad(k, Bs, -Cd);
          if (Q <= 1e-5 && el.st === 'open') { if (el.delayUsed <= dt) { el.st = 'closed'; Q = 0; el.slamT = t; } else { el.st = 'rev'; el.tRev = t; } }
          else if (el.st === 'rev') { if (Q > 1e-5) el.st = 'open'; else if (t - el.tRev >= el.delayUsed) { el.st = 'closed'; Q = 0; el.slamT = t; } }
        }
      } else if (el.mode === 'closed') Q = 0;
      else {
        let K = (el.Kreg ?? el.K) || 0, tau = 1;
        if (el === valveEl) { tau = tauFn(t); el.tau = tau; }
        else if (el.type === 'control_valve' && sc.failOn) { const fm = (typeof VFAIL !== 'undefined' && VFAIL.force) || el.failMode; if (fm === 'fail_closed' || fm === 'fail_open') { const ff = Math.max(0, Math.min(1, (t - tEv) / Math.max(.1, ((typeof VFAIL !== 'undefined' && VFAIL.T) || el.failT) || 10))); if (fm === 'fail_closed') { tau = 1 - ff; el.tau = tau; } else if (ff > 0 && el.Kreg !== undefined) { K = el.Kreg + (el.K - el.Kreg) * ff; el.tau = 1; } } }
        if (tau <= .002) Q = 0; else { const eff = tau >= .999 ? 1 : Math.pow(tau, 1.5); K = K / (eff * eff); const k = K / (2 * G * A * A); Q = Cd >= 0 ? quad(k, Bs, Cd) : -quad(k, Bs, -Cd); }
      }
      el.Q = Q; if (Q < -1e-4) { el.revMax = Math.max(el.revMax || 0, -Q); el.revT = (el.revT || 0) + dt; }
      const Hu = uFixed ? nodes[el.u].head : cu - Bu * Q, Hd = cd + Bd * Q;
      if (pu && !uFixed) setEnd(pu, 't', Hu, Q); else if (pu) setEnd(pu, 't', Hu, Q);
      setEnd(pd, 's', Hd, Q);
      el.Hu = Hu; el.Hd = Hd;
    });
    // 4. vapour clamp + swap + envelopes
    pipes.forEach(p => {
      for (let i = 0; i <= p.N; i++) {
        const z = p.zz(i), lo = z - cavTol;
        if (p.H2[i] < lo) { p.H2[i] = lo; cav++; cavNodes[p.id] = (cavNodes[p.id] || 0) + 1; }
        if (p.H2[i] > p.Hmax[i]) p.Hmax[i] = p.H2[i]; if (p.H2[i] < p.Hmin[i]) p.Hmin[i] = p.H2[i];
        const pr = (p.H2[i] - z) * p.rho * G / 1000;
        if (pr > p.pmax) { p.pmax = pr; p.pmaxAt = i * p.dx; p.pmaxT = t; } if (pr < p.pmin) { p.pmin = pr; p.pminAt = i * p.dx; p.pminT = t; }
        const v = Math.abs(p.Q2[i]) / p.A; if (v > p.Vmax) p.Vmax = v;
      }
      let a = p.H; p.H = p.H2; p.H2 = a; a = p.Qa; p.Qa = p.Q2; p.Q2 = a;
    });
    if (n % frEvery === 0 && fr.n < nFr) { const k = fr.n++; fr.t.push(+t.toFixed(3)); pipes.forEach(p => { const f = fr.pipes[p.id], o = k * f.M; for (let j = 0; j < f.M; j++) { f.H[o + j] = p.H[f.idx[j]]; f.HX[o + j] = Math.max(p.Hmax[f.idx[j]], -1e8); f.HN[o + j] = Math.min(p.Hmin[f.idx[j]], 1e8); } }); }
    // 5. pump speed
    els.forEach(el => {
      if (el.type !== 'pump') return;
      const Q = el.Q || 0, Hp = (el.Hd !== undefined && el.Hu !== undefined) ? el.Hd - el.Hu : 0, Tr = el.Pk * 1000 / el.w0;
      const ow = el.w;
      if (sc.kind === 'start' && el.run) {
        if (!el.on && t >= tEv) el.on = true;
        if (el.on) { const al = ow, Tm = Tr * Math.max(1, 2 - al), Tp = (Q > 0 && al > .05) ? Math.min(3 * Tr, 1000 * G * Q * Math.max(Hp, 0) / (el.eta * al * el.w0)) : .35 * Tr * al * al; el.w = Math.min(1, ow + dt * (Tm - Tp) / el.I / el.w0); }
      } else if (sc.kind === 'trip' || sc.kind === 'slam') {
        if (t >= tEv && el.run) { el.on = false; const al = ow, Tp = (Q > 0 && al > .02) ? Math.min(3 * Tr, 1000 * G * Q * Math.max(Hp, 0) / (el.eta * al * el.w0)) : .35 * Tr * al * al; el.w = Math.max(0, ow - dt * Tp / el.I / el.w0); }
      }
    });
    // 6. record
    if (n % recEvery === 0) {
      rec.t.push(+t.toFixed(3));
      if (VS) { ser('Vessel gas volume (L)', 'L').v.push(+(VS.Vg * 1000).toFixed(2)); ser('Vessel flow into vessel (L/s)', 'L/s').v.push(+(VS.qin * 1000).toFixed(2)); ser('Vessel node pressure (kPa)', 'kPa').v.push(+((VS.Hn - VS.z) * 9.81).toFixed(1)); }
      if (rvOn) net.rvs.forEach(r => { ser(r.id + ' node pressure (kPa)', 'kPa').v.push(+(((r.Hn ?? r.z) - r.z) * 9.81).toFixed(1)); ser(r.id + ' opening (%)', '%').v.push(+((r.fo || 0) * 100).toFixed(1)); ser(r.id + ' discharge (L/s)', 'L/s').v.push(+((r.qNow || 0) * 1000).toFixed(2)); });
      if (avOn) net.avs.forEach(a => { ser(a.id + ' air volume (L)', 'L').v.push(+(a.Va * 1000).toFixed(3)); ser(a.id + ' node pressure (kPa)', 'kPa').v.push(+(((a.H ?? a.z) - a.z) * 9.81).toFixed(2)); });
      els.forEach(el => {
        if (el.type === 'pump') { ser(el.id + ' speed (%)', '%').v.push(+(el.w * 100).toFixed(2)); ser(el.id + ' flow (L/s)', 'L/s').v.push(+((el.Q || 0) * 1000).toFixed(3)); }
        if (el.type === 'check_valve') ser(el.id + ' flow (L/s)', 'L/s').v.push(+((el.Q || 0) * 1000).toFixed(3));
        if (el.type === 'control_valve') ser(el.id + ' flow (L/s)', 'L/s').v.push(+((el.Q || 0) * 1000).toFixed(3));
        if (el.u && el.Hu !== undefined) {
          const pu = nodes[el.u].pipes[0] && nodes[el.u].pipes[0].p, pd = nodes[el.d].pipes[0] && nodes[el.d].pipes[0].p;
          if (el.type === 'pump' || el.type === 'check_valve' || el.type === 'control_valve' || el === valveEl) { ser(el.id + ' upstream (kPa)', 'kPa').v.push(+((el.Hu - (pu ? pu.z2 : elevOf(el.e))) * (pd || pu).rho * G / 1000).toFixed(2)); ser(el.id + ' downstream (kPa)', 'kPa').v.push(+((el.Hd - (pd ? pd.z1 : elevOf(el.e))) * (pd || pu).rho * G / 1000).toFixed(2)); }
          if (el === valveEl || (el.type === 'control_valve' && sc.failOn)) ser(el.id + ' opening (%)', '%').v.push(+((el.tau ?? 1) * 100).toFixed(1));
          if (el.type === 'flowmeter') ser(el.id + ' flow (L/s)', 'L/s').v.push(+((el.Q || 0) * 1000).toFixed(3));
        }
      });
    }
    nStep++;
  }
  const out = { rvs: rvOn ? net.rvs.map(r => ({ id: r.id, node: r.node, set: r.set, vol: r.vol, qmax: r.qmax, open: r.open, dmm: r.dmm })) : [], vessel: VS ? { node: VS.node, Vt: VS.Vt, preKPa: VS.preKPa, n: VS.n || 1.2, Vg0: VS.Vg0, VgMin: VS.VgMin, VgMax: VS.VgMax, qmax: VS.qmax, qout: VS.qout, pmaxKPa: (VS.Hmaxn - VS.z) * 9.81, pminKPa: (VS.Hminn - VS.z) * 9.81 } : null, kind: sc.kind, av: avOn, avs: avOn ? net.avs.map(a => ({ id: a.id, node: a.node, z: a.z, vmax: a.vmax, inMax: a.inMax, outMax: a.outMax || 0, din: a.din, dout: a.dout })) : [], frames: fr, dt, steps: nStep, tsim, rec, cav, cavPipes: cavNodes, ms: performance.now() - t0, cells: cells(dt) };
  out.pipes = pipes.map(p => ({ id: p.id, pmax: p.pmax, pmin: p.pmin, pmaxAt: p.pmaxAt, pminAt: p.pminAt, pmaxT: p.pmaxT, pminT: p.pminT, Vmax: p.Vmax, Hmax: Array.from(p.Hmax), Hmin: Array.from(p.Hmin), N: p.N, L: p.L, z1: p.z1, z2: p.z2, rating: p.ratingKPa, surge: p.surgeFactor, a: p.aa, mat: p.mat, pn: p.pn, rho: p.rho }));
  out.slam = els.filter(e => e.type === 'check_valve' && e.slamT !== undefined).map(e => ({ id: e.id, t: e.slamT }));
  return out;
}

/* ---------------- run a scenario and judge it ---------------- */
const SCEN = {
  steady: 'Steady state: friction head loss (Colebrook-White, Darcy-Weisbach)',
  start: 'Pump start-up, fixed-speed pumps (direct on line)',
  trip: 'Pump shutdown on power failure',
  valve: 'Isolation valve sudden closure',
  slam: 'Check valve closing during pump shutdown (slam)',
};
function hydRun(kind, opt = {}) {
  const net = hydBuild(), p = HYD.p;
  if (opt.avBig) net.avs.forEach(a => { const A = d => Math.PI * (d / 1000) ** 2 / 4; a.cin = .6 * A(opt.avBig) * Math.sqrt(2 * G * 830); a.cout = .5 * A(opt.avBig) * Math.sqrt(2 * G * 830); });   // sizing run: unrestricted air valves
  const res = { kind, label: SCEN[kind], net, assume: net.assume, warn: net.warn.slice(), findings: [], when: new Date().toISOString() };
  if (!net.pipes.length) { res.error = 'No pipelines in the model.'; return res; }
  const vlv = kind === 'valve' ? (p.valve && E(p.valve) ? p.valve : (S.elements.find(e => e.type === 'isolation_valve') || {}).id) : null;
  if (kind === 'valve' && !vlv) { res.error = 'Pick an isolation valve to close (none found in the model).'; return res; }
  // pumps may be stopped for the initial condition of the start-up case
  const saveRun = {}; net.pumps.forEach(el => { saveRun[el.id] = el.run; });
  res.steady = hydSteady(net, { closedValve: null });
  res.regK = {}; Object.values(net.elems).forEach(el => { if (el.Kreg !== undefined) res.regK[el.id] = el.Kreg; });
  if (!res.steady.conv) res.warn.push('Steady-state solver did not fully converge.');
  res.steadyRunning = res.steady;
  if (kind === 'steady') { judgeSteady(net, res); HYD.last = res; return res; }
  let initial;
  if (kind === 'start') { net.pumps.forEach(el => el.run = false); const st = hydSteady(net); net.pumps.forEach(el => el.run = saveRun[el.id]); res.initialNote = 'Initial condition: pumps stopped, check valves closed.'; HYD.steadyQ = res.steady.links.reduce((o, l) => (o[l.id] = l.Q, o), {}); initial = { H: st.H, Q: st.links.reduce((o, l) => (o[l.id] = l.Q, o), {}) }; res.static = st; }
  else initial = { H: res.steady.H, Q: res.steady.links.reduce((o, l) => (o[l.id] = l.Q, o), {}) };
  const sc = { kind, initial, tsim: Math.max(5, +p.tsim || 60), tEvent: Math.max(0, +p.tEvent || 0), valve: vlv, closeT: Math.max(.05, +p.closeT || 3), cvDelay: Math.max(0, +p.cvDelay || 0), regK: res.regK, failOn: kind === 'trip' || kind === 'slam' };
  res.params = { tsim: sc.tsim, tEvent: sc.tEvent, valve: vlv, closeT: sc.closeT, cvDelay: sc.cvDelay };
  sc.rv = opt.noRv ? false : p.rv !== false; sc.av = opt.avBig ? true : p.av !== false; sc.vessel = opt.vesselVt ? mitVesselCfg(net, res.steady.H, opt.vesselVt) : opt.vessel !== undefined ? opt.vessel : mitVesselCfg(net, res.steady.H); res.mitVessel = sc.vessel ? { node: sc.vessel.node, Vt: sc.vessel.Vt, preKPa: sc.vessel.preKPa } : null; res.tr = hydTransient(net, sc);
  res.base = opt.noBase ? res.tr : (sc.vessel || (sc.av && net.avs.length) || (sc.rv && net.rvs.length)) ? hydTransient(net, { ...sc, av: false, vessel: null, rv: false }) : res.tr;   // the same event with no mitigation
  res.sc = sc; try { res.sig = JSON.stringify([S.elements, S.lines]); } catch (e) { res.sig = ''; }
  if (!opt.noBase && p.compare && net.avs.length) { const alt = hydTransient(net, { ...sc, av: !sc.av }); res.alt = { av: !sc.av, tr: alt }; }
  judgeTransient(net, res);
  if (!opt.noKeep) HYD.last = res; return res;
}

function judgeSteady(net, res) {
  const F = (sev, code, ids, msg) => res.findings.push({ sev, code, ids, msg });
  const vmax = REF.criteria.vMax, vmin = REF.criteria.vMin;
  try { Object.values(net.elems).forEach(o => { if (o.type !== 'check_valve' || !o.u) return; const hu = res.steady.H[o.u], hd = res.steady.H[o.d], q = (res.steady.elems.find(x => x.id === o.id) || {}).Q; if (hd - hu > 1 && Math.abs(q || 0) < 0.0005) { const pm = Object.values(net.elems).filter(x => x.type === 'pump').map(x => x.id).join(', '); F('warn', 'NRV-CLOSED', [o.id], `${o.id} is closed in the steady state: the head downstream (${hd.toFixed(1)} m RL) is higher than upstream (${hu.toFixed(1)} m RL), so no flow passes. The pump behind it is running against its shut-off head while another pump or the tank holds the header higher. Check that the parallel pumps (${pm}) have the same suction level, duty and curve, and that the downstream tank level is right.`); } }); } catch (e) { /* ignore */ }
  const hi = [], lo = [];
  res.steady.pipes.forEach(r => {
    const p = r.p, V = Math.abs(r.V), qn = Math.abs(r.Q);
    if (qn > 0.5 && V > vmax) hi.push({ id: r.id, V }); if (qn > 0.5 && V < vmin) lo.push({ id: r.id, V });
    const maxP = Math.max(r.pS, r.pT);
    if (maxP > p.ratingKPa) F('ERROR', 'PRESSURE-RATING', [r.id], `${r.id}: steady pressure ${maxP.toFixed(0)} kPa exceeds the pipe rating ${p.ratingKPa.toFixed(0)} kPa (PN${p.pn}${p.derate < 1 ? ` derated for ${p.T} °C` : ''}).`);
    if (Math.min(r.pS, r.pT) < -5 && qn > 0.5) F('WARN', 'NEG-PRESSURE', [r.id], `${r.id}: steady pressure below atmospheric (${Math.min(r.pS, r.pT).toFixed(0)} kPa): check suction conditions / vacuum rating.`);
  });
  const avMin = num(sysData().av_min_m) ?? 5;
  net.avs.forEach(a => { const H = res.steady.H[a.node]; if (H === undefined) return; const m = H - a.z; if (m < avMin) F('WARN', 'AV-LOW-PRESSURE', [a.id], `${a.id}: steady pressure at the air valve is only ${m.toFixed(1)} m H2O, below the ${avMin} m an air valve needs to seat and release air (it may not open or close properly). Check the profile, the back pressure and the pump head, or move the valve.`); });
  { const low = res.steady.pipes.filter(r => Math.abs(r.Q) > .5 && Math.min(r.pS, r.pT) / (r.p.rho * G / 1000) < avMin && Math.min(r.pS, r.pT) >= -5).map(r => ({ id: r.id, m: Math.min(r.pS, r.pT) / (r.p.rho * G / 1000) })); if (low.length) F('WARN', 'P-LOW-5M', low.map(x => x.id), `${low.length} line(s) run below ${avMin} m H2O steady pressure: ${low.slice(0, 8).map(x => x.id + ' ' + x.m.toFixed(1) + ' m').join(', ')}${low.length > 8 ? ' and more' : ''}. Air valves on these lines will not work reliably.`); }
  const list = a => a.slice(0, 10).map(x => `${x.id} ${x.V.toFixed(2)}`).join(', ') + (a.length > 10 ? ` and ${a.length - 10} more` : '');
  if (hi.length) F('WARN', 'VELOCITY-HIGH', hi.map(x => x.id), `${hi.length} line(s) above ${vmax} m/s: ${list(hi)} (m/s). Check DN, flow, or the pump duty.`);
  if (lo.length) F('WARN', 'VELOCITY-LOW', lo.map(x => x.id), `${lo.length} line(s) below ${vmin} m/s: ${list(lo)} (m/s).`);
  res.steady.elems.forEach(r => {
    const el = r.el;
    if (el.run && r.Q > 0) {
      const dq = (r.Q - el.Qd * 1000) / (el.Qd * 1000);
      if (Math.abs(dq) > .1) F('WARN', 'PUMP-DUTY', [r.id], `${r.id} operates at ${fq(r.Q, 1)}, ${(dq * 100).toFixed(0)}% from its ${fq(el.Qd * 1000, 0)} duty flow: check system curve or pump curve.`);
      if (r.Q < .3 * el.Qd * 1000) F('WARN', 'PUMP-LOW-FLOW', [r.id], `${r.id} operates at less than 30% of duty flow.`);
    } else if (el.run) F('WARN', 'PUMP-NOFLOW', [r.id], `${r.id} produces no flow: shut-off head ${el.Hs.toFixed(0)} m is below the static head or a valve/check valve blocks the path.`);
  });
  if (!res.findings.some(f => f.sev !== 'INFO')) F('INFO', 'OK', [], 'No steady-state issues against the starter criteria.');
}
function judgeTransient(net, res) {
  const F = (sev, code, ids, msg) => res.findings.push({ sev, code, ids, msg });
  judgeSteady(net, res); res.findings = res.findings.filter(f => f.code !== 'OK');
  const tr = res.tr; let gmax = { v: -1e9 }, gmin = { v: 1e9 };
  tr.pipes.forEach(r => {
    if (r.pmax > gmax.v) gmax = { v: r.pmax, id: r.id, x: r.pmaxAt, t: r.pmaxT }; if (r.pmin < gmin.v) gmin = { v: r.pmin, id: r.id, x: r.pminAt, t: r.pminT };
    const lim = r.rating * r.surge;
    if (r.pmax > lim) F('ERROR', 'SURGE-HIGH', [r.id], `${r.id}: maximum surge pressure ${r.pmax.toFixed(0)} kPa at ${r.pmaxAt.toFixed(0)} m along the line exceeds the allowable ${lim.toFixed(0)} kPa (${r.surge} x rating ${r.rating.toFixed(0)} kPa, ${r.mat} PN${r.pn}).`);
    else if (r.pmax > r.rating) F('WARN', 'SURGE-OVER-PN', [r.id], `${r.id}: surge pressure ${r.pmax.toFixed(0)} kPa is above the PN rating ${r.rating.toFixed(0)} kPa (within the ${r.surge} x occasional-surge allowance): confirm with the pipe supplier.`);
    if (r.pmin <= -95) F('ERROR', 'CAVITATION', [r.id], `${r.id}: pressure reaches vapour pressure (${r.pmin.toFixed(0)} kPa) at ${r.pminAt.toFixed(0)} m: water-column separation is likely and the closing collapse can cause a much larger surge. This model clamps at vapour pressure and does not predict the rejoining surge.`);
    else if (r.pmin < -50) F('WARN', 'NEG-SURGE', [r.id], `${r.id}: minimum pressure ${r.pmin.toFixed(0)} kPa (vacuum): check pipe vacuum rating and consider air valves or a surge-control device.`);
  });
  res.gmax = gmax; res.gmin = gmin;
  tr.slam.forEach(s => F('INFO', 'CV-SLAM', [s.id], `${s.id} closed at t = ${s.t.toFixed(2)} s.`));
  if (res.kind === 'valve') { const p = net.pipes.find(q => q.to === res.params.valve || q.from === res.params.valve); if (p) { const V = Math.abs((res.steady.pipes.find(r => r.id === p.id) || {}).V || 0); F('INFO', 'JOUKOWSKY', [res.params.valve], `For reference, instantaneous closure would give about ${(p.aa * V / G).toFixed(0)} m (${(p.aa * V / G * p.rho * G / 1000).toFixed(0)} kPa) rise (a = ${p.aa.toFixed(0)} m/s, V = ${V.toFixed(2)} m/s). Closure over ${res.params.closeT} s vs wave reflection time 2L/a = ${(2 * p.L / p.aa).toFixed(2)} s.`); } }
  if (tr.cav) F('WARN', 'CAV-STEPS', [], `Vapour-pressure clamping was applied ${tr.cav} times: results after the first column separation are indicative only.`);
  if (!res.findings.some(f => f.sev === 'ERROR' || f.sev === 'WARN')) F('INFO', 'OK', [], 'Pressures stay within the starter allowances for this event.');
}

/* chainage of the main path source -> pump -> destination, for the profile charts */
function hydMainPath(net, full) {
  if (!full && Array.isArray(S.hydSec) && S.hydSec.length) { const ok = S.hydSec.filter(id => net.pipes.some(q => q.id === id)); if (ok.length) return ok; }
  const reach = new Map(), tanks = new Set(net.tanks.map(t => t.id)), term = new Set(S.elements.filter(e => e.type === 'terminal').map(e => e.id));
  const toDest = id => { if (reach.has(id)) return reach.get(id); reach.set(id, false); const e = E(id); let ok = false; if (e && (e.type === 'tank' && ins(id).length) ) ok = true; else outs(id).forEach(l => { if (toDest(l.to)) ok = true; }); reach.set(id, ok); return ok; };
  const start = S.elements.find(e => !ins(e.id).length && e.type !== 'air_valve' && toDest(e.id)); if (!start) return [];
  const path = []; let cur = start.id, guard = 0;
  while (guard++ < 200) { const o = outs(cur).find(l => toDest(l.to) || (E(l.to) && E(l.to).type === 'tank' && ins(l.to).length)); if (!o) break; path.push(o.id); cur = o.to; if (E(cur) && E(cur).type === 'tank') break; }
  return path;
}

/* ---------------- design pump head from the discharge back pressure ----------------
   Works from the discharge end: the back pressure (m H2O) is fixed at the tank / discharge point, the pump curve is shifted until the
   system passes the design flow, and the head the pump has to add at that flow is the required duty head. */
function hydDesign() {
  const sy = sysData(), Qd = num(sy.flow_ls);
  if (!Qd || Qd <= 0) return { err: 'Enter the design flow (' + fL() + ') in System information first.' };
  const keep = HYD.steadyQ; let out;
  try {
    const net = hydBuild();
    if (!net.pumps.length) return { err: 'There is no pump in the model.' };
    if (!net.pumps.some(p => p.run)) return { err: 'All pumps are switched off in the Hydraulics tab.' };
    const run = dH => { const r = hydSteady(net, { dH }); return { r, Q: r.elems.filter(e => e.el.run).reduce((s, e) => s + Math.max(0, e.Q), 0) }; };
    let lo = -300, hi = 800, a = run(hi);
    if (a.Q < Qd) return { err: `The system cannot pass ${fq(Qd, 1)} even with +800 m of extra head: check pipe sizes, closed valves and levels.` };
    let m = null;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; m = run(mid); if (m.Q > Qd) hi = mid; else lo = mid; if (Math.abs(m.Q - Qd) < .002) break; }
    const r = m.r, Hn = r.H, mOf = (kpa, rho) => kpa / (rho * G / 1000);
    const pumps = r.elems.filter(e => e.el.run).map(e => ({ id: e.id, Q: e.Q, H: e.H, kW: e.P }));
    const path = hydMainPath(net, true).slice().reverse();
    const rows = path.map(id => { const q = r.pipes.find(x => x.id === id); return q ? { id, Q: q.Q, V: Math.abs(q.V), hf: q.hf, pS: mOf(q.pS, q.p.rho), pT: mOf(q.pT, q.p.rho), z1: q.p.z1, z2: q.p.z2, L: q.p.L } : null; }).filter(Boolean);
    const fit = Object.values(net.elems).filter(o => o.u && o.type !== 'pump' && o.mode === 'inline').map(o => ({ id: o.id, type: o.type, dH: Hn[o.u] - Hn[o.d] })).filter(x => Math.abs(x.dH) > .005);
    const avs = net.avs.map(a2 => ({ id: a2.id, z: a2.z, m: Hn[a2.node] - a2.z }));
    const dest = Object.values(net.elems).find(o => o.type === 'tank' && o.role === 'dst') || Object.values(net.elems).find(o => o.type === 'terminal');
    const src = pumps.length ? net.pumps[0] : null;
    const suct = src ? (src.u && Hn[src.u] !== undefined ? Hn[src.u] : null) : null;
    out = { Qd, pumps, rows, fit, avs, nRun: pumps.length, Hreq: pumps.length ? pumps.reduce((s, p) => s + p.H, 0) / pumps.length : 0, backHead: dest ? dest.head : null, backM: dest ? dest.head - elevOf(dest.e) : null, suctionHead: suct, minM: Math.min(...r.pipes.filter(x => Math.abs(x.Q) > .1).map(x => mOf(Math.min(x.pS, x.pT), x.p.rho))), net, r };
  } finally { HYD.steadyQ = keep; }
  return out;
}
function hydApplyDesign(d) {
  if (!d || d.err) return 0; let n = 0;
  d.pumps.forEach(p => { const e = E(p.id); if (!e) return; e.duty_flow_ls = +p.Q.toFixed(1); e.duty_head_m = +p.H.toFixed(1); const hs = num(e.shutoff_head_m); if (hs === null || hs < 1.1 * p.H) e.shutoff_head_m = +(1.25 * p.H).toFixed(1); n++; });
  return n;
}
