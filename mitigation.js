/* Surge mitigation: anti-surge (dual-function) air valves and a bladder (gas-charged) vessel.
   Sizing runs the same method-of-characteristics model used in the Hydraulics tab, so the numbers are consistent with the surge results.
   DRAFT calculation aids: confirm sizes with the valve / vessel supplier and an independent surge study before relying on them. */

const MIT = { sizing: null, vsizing: null, cd: null };
const MIT_VSIZES = [0.2, 0.3, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 80, 120];   // m3 total vessel volume (typical bladder vessel range; confirm with supplier)
const MIT_AV_IN = [25, 50, 80, 100, 150, 200, 250, 300];                                            // mm, inlet (large orifice) nominal sizes
const MIT_AV_OUT = [5, 6, 8, 10, 12, 15, 20, 25, 32, 40, 50, 65, 80];                              // mm, controlled outlet orifice

function mitData() {
  if (!S.mit) S.mit = { vOn: false, v: { node: '', Vt: 5, frac: .85, n: 1.2, pre_kpa: '' }, lim: { pmaxMode: 'rating', pmin: -80, hIn: 2, hOut: 10 }, sel: 'av', all: false };
  return S.mit;
}
function hydVesselNodes(net) {   // junctions a vessel can be connected to (tees and similar), main path first
  const tied = new Set(); Object.values(net.elems).forEach(o => { if (o.u) { tied.add(o.u); tied.add(o.d); } });
  const order = []; hydMainPath(net, true).forEach(id => { const p = net.pipes.find(q => q.id === id); if (p) { order.push(p.s); order.push(p.t); } });
  const ok = id => { const nd = net.node[id], e = E(id); return nd && nd.kind === 'free' && nd.pipes.length >= 2 && !tied.has(id) && e && e.type !== 'air_valve' && e.type !== 'scour_valve' && e.type !== 'relief_valve'; };
  const seen = new Set(), res = [];
  [...order, ...Object.keys(net.node)].forEach(id => { if (!seen.has(id) && ok(id)) { seen.add(id); res.push(id); } });
  return res.sort((a, b) => (E(a).type === 'tee' ? 0 : 1) - (E(b).type === 'tee' ? 0 : 1)).map(id => ({ id, type: E(id).type, z: elevOf(E(id)) }));
}
function mitVesselCfg(net, H, VtOver) {
  const m = mitData(), bv = mitVesselEl(net), bvOn = !!bv && m.bvOff !== true; if (!m.vOn && !VtOver && !bvOn) return null;
  const nodes = hydVesselNodes(net); if (!nodes.length) return null;
  const v = m.v, id = bvOn && nodes.some(x => x.id === bv.node) ? bv.node : (nodes.some(x => x.id === v.node) ? v.node : nodes[0].id), z = elevOf(E(id)), Hss = H && H[id] !== undefined ? H[id] : z, popAbs = (Hss - z) * 9.81 + 101.325;
  const pk = bvOn ? num(bv.e.precharge_kpa) : (v.pre_kpa !== '' && v.pre_kpa !== null && v.pre_kpa !== undefined && isFinite(+v.pre_kpa) ? +v.pre_kpa : null), manual = pk !== null, pre = manual ? pk : Math.max(0, (num(v.frac) ?? .85) * popAbs - 101.325);
  return { node: id, z, Vt: VtOver || (bvOn ? num(bv.e.vessel_vol_m3) : null) || num(v.Vt) || 1, preKPa: pre, n: num(v.n) || 1.2, popKPa: popAbs - 101.325 };
}
function mitVesselEl(net) {   // a bladder vessel drawn on the P&ID (added by the Mitigation tool): the tee its branch line leaves from
  const e = S.elements.find(x => x.type === 'bladder_vessel'); if (!e) return null; const l = S.lines.find(x => x.from === e.id || x.to === e.id); if (!l) return null; const nid = l.from === e.id ? l.to : l.from;
  return net.node[nid] && net.node[nid].kind === 'free' ? { e, node: nid } : null;
}
function mitKind() { const k = HYD.p.scenario; return k === 'steady' ? 'trip' : k; }
function mitLimits(pr) { const m = mitData().lim; return { hi: pr.rating * (m.pmaxMode === 'surge' ? pr.surge : 1), lo: num(m.pmin) ?? -80 }; }
function mitEval(tr) {   // pass / fail against the pipe rating (derated) and the minimum allowed pressure
  let pmax = -1e9, pmin = 1e9, hiM = 1e9, loM = 1e9, over = []; tr.pipes.forEach(r => { const L = mitLimits(r); pmax = Math.max(pmax, r.pmax); pmin = Math.min(pmin, r.pmin); hiM = Math.min(hiM, L.hi - r.pmax); loM = Math.min(loM, r.pmin - L.lo); if (r.pmax > L.hi) over.push(r.id); });
  return { pmax, pmin, hiM, loM, over, cav: tr.cav, ok: hiM >= 0 && loM >= 0 };
}

/* ---------------- sizing ---------------- */
function mitSizeAV() {
  const m = mitData(), kind = mitKind(), lim = m.lim, kinds = m.all ? ['trip', 'valve', 'slam', 'start'] : [kind], K = Cd => Cd * Math.sqrt(2 * G * 830);
  const rows = {}; let err = '';
  kinds.forEach(k => { const r = hydRun(k, { avBig: 400, noBase: true, noKeep: true, vessel: null }); if (r.error) { if (!m.all) err = r.error; return; }
    r.tr.avs.forEach(a => { const o = rows[a.id] || (rows[a.id] = { id: a.id, node: a.node, inMax: 0, outMax: 0, vmax: 0, din: a.din, dout: a.dout, kind: k }); if (a.inMax > o.inMax) { o.inMax = a.inMax; o.kind = k; } o.outMax = Math.max(o.outMax, a.outMax); o.vmax = Math.max(o.vmax, a.vmax); }); });
  const list = Object.values(rows).map(o => { const hIn = Math.min(4.8, Math.max(.2, num(lim.hIn) || 2)), hOut = Math.max(1, num(lim.hOut) || 10), needed = o.inMax > 1e-5;
    const dIn = needed ? Math.sqrt(4 * o.inMax / (K(.6) * Math.sqrt(hIn)) / Math.PI) * 1000 : 0, dOut = o.outMax > 1e-5 ? Math.sqrt(4 * o.outMax / (K(.5) * Math.sqrt(hOut)) / Math.PI) * 1000 : 0;
    return { ...o, hIn, hOut, needed, dIn, dOut, stdIn: needed ? (MIT_AV_IN.find(x => x >= dIn) || MIT_AV_IN[MIT_AV_IN.length - 1]) : 0, stdOut: dOut ? (MIT_AV_OUT.find(x => x >= dOut) || MIT_AV_OUT[MIT_AV_OUT.length - 1]) : 0, atLimit: dIn > MIT_AV_IN[MIT_AV_IN.length - 1] }; });
  MIT.sizing = { kind: m.all ? 'all cases' : kind, list, err, at: Date.now() };
}
function mitApplyAV() {
  const s = MIT.sizing; if (!s) return 0; let n = 0;
  s.list.forEach(r => { const e = E(r.id); if (!e || !r.needed) return; e.air_in_mm = r.stdIn; if (r.stdOut) e.air_out_mm = r.stdOut; n++; });
  if (n) { touch(); } return n;
}
function mitSizeVessel() {
  const m = mitData(), kinds = m.all ? ['trip', 'valve', 'slam', 'start'] : [mitKind()], rows = []; let first = -1, base = { ok: true, pmax: -1e9, pmin: 1e9 }, err = '';
  kinds.forEach(k => { const r = hydRun(k, { vessel: null, noBase: true, noKeep: true }); if (r.error) { if (!m.all) err = r.error; return; } const e = mitEval(r.tr); base = { pmax: Math.max(base.pmax, e.pmax), pmin: Math.min(base.pmin, e.pmin), ok: base.ok && e.ok, over: (base.over || []).concat(e.over) }; });
  if (!err && !base.ok) for (let i = 0; i < MIT_VSIZES.length; i++) {
    const Vt = MIT_VSIZES[i]; let ok = true, pmax = -1e9, pmin = 1e9, pre = 0, vs = null;
    kinds.forEach(k => { const r = hydRun(k, { vesselVt: Vt, noBase: true, noKeep: true }); if (r.error) return; const e = mitEval(r.tr); ok = ok && e.ok; pmax = Math.max(pmax, e.pmax); pmin = Math.min(pmin, e.pmin); if (r.tr.vessel) { pre = r.tr.vessel.preKPa; if (!vs || (r.tr.vessel.VgMax - r.tr.vessel.Vg0) > (vs.VgMax - vs.Vg0)) vs = r.tr.vessel; } });
    rows.push({ Vt, ok, pmax, pmin, pre, vs }); if (ok && first < 0) first = i; if (first >= 0 && i >= first + 2) break;
  }
  const pick = first >= 0 ? rows[first] : null;
  MIT.vsizing = { rows, base, pick, err, none: base.ok, kinds: kinds.join(', '), at: Date.now() };
}

/* ---------------- diagrams ---------------- */
function mitAVSVG(r) {
  const W = 520, H = 330, o = [`<rect width="${W}" height="${H}" fill="#fff"/>`], c = HC.k, f1 = v => (+v).toFixed(v < 10 ? 1 : 0);
  o.push(`<text x="14" y="22" font-size="13" font-weight="700" fill="${c}">${esc(r.id)}: dual-function anti-surge air valve</text>`);
  // body
  o.push(`<rect x="170" y="150" width="140" height="110" rx="10" fill="#eef3fc" stroke="${c}" stroke-width="2.4"/><rect x="190" y="52" width="100" height="98" rx="8" fill="#eef3fc" stroke="${c}" stroke-width="2.4"/>`);
  o.push(`<ellipse cx="240" cy="205" rx="34" ry="30" fill="#bcd3f7" stroke="${c}" stroke-width="2"/><text x="240" y="209" text-anchor="middle" font-size="10" fill="${c}">float</text>`);
  o.push(`<rect x="214" y="68" width="52" height="12" rx="3" fill="#fff" stroke="${c}" stroke-width="1.6"/><line x1="240" y1="80" x2="240" y2="116" stroke="${c}" stroke-width="2.4"/><circle cx="240" cy="124" r="9" fill="#e8f0ff" stroke="${c}" stroke-width="1.8"/>`);
  o.push(`<rect x="150" y="260" width="180" height="16" fill="${c}"/><text x="240" y="296" text-anchor="middle" font-size="11" fill="${c}">to the pipeline (tee off the main)</text>`);
  // arrows: inlet (air in) via large orifice, outlet via small orifice
  const arr = (x1, y1, x2, y2, col) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="3" marker-end="url(#mav)"/>`;
  o.push(`<defs><marker id="mav" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="#555"/></marker></defs>`);
  o.push(arr(214, 28, 214, 66, '#17794a') + arr(266, 66, 266, 28, '#c2410c'));
  o.push(`<text x="340" y="48" font-size="11.5" font-weight="700" fill="#17794a">INLET (large orifice)</text><text x="340" y="64" font-size="11" fill="${c}">${r.needed ? `DN${r.stdIn} (needs ${f1(r.dIn)} mm)` : 'not needed for this event'}</text><text x="340" y="79" font-size="11" fill="${c}">${r.needed ? `admits ${fq(r.inMax * 1000, 0)} of air at ${r.hIn} m vacuum` : ''}</text>`);
  o.push(`<text x="340" y="112" font-size="11.5" font-weight="700" fill="#c2410c">OUTLET (small orifice)</text><text x="340" y="128" font-size="11" fill="${c}">${r.stdOut ? `${r.stdOut} mm (needs ${f1(r.dOut)} mm)` : '-'}</text><text x="340" y="143" font-size="11" fill="${c}">${r.stdOut ? `expels ${fq(r.outMax * 1000, 0)} of air at up to ${r.hOut} m head` : ''}</text>`);
  o.push(`<line x1="318" y1="52" x2="296" y2="54" stroke="${HC.gray}"/><line x1="318" y1="112" x2="270" y2="76" stroke="${HC.gray}"/>`);
  o.push(`<text x="340" y="185" font-size="11" fill="${HC.axis}">Air volume admitted: ${(r.vmax * 1000).toFixed(0)} L</text><text x="340" y="201" font-size="11" fill="${HC.axis}">Sized for: ${esc(MIT.sizing ? MIT.sizing.kind : '')}</text>`);
  o.push(`<text x="340" y="228" font-size="10.5" fill="${HC.axis}">The large orifice lets air in as the pressure</text><text x="340" y="242" font-size="10.5" fill="${HC.axis}">falls (no column separation). On the return</text><text x="340" y="256" font-size="10.5" fill="${HC.axis}">wave air leaves slowly through the small</text><text x="340" y="270" font-size="10.5" fill="${HC.axis}">orifice, cushioning the water column.</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}</svg>`;
}
function mitVesselSVG(v, node, Vt) {
  const W = 760, H = 340, o = [`<rect width="${W}" height="${H}" fill="#fff"/>`], c = HC.k, L = x => x < 1 ? (x * 1000).toFixed(0) + ' L' : x.toFixed(2) + ' m3';
  o.push(`<text x="14" y="22" font-size="13" font-weight="700" fill="${c}">Bladder vessel at ${esc(node)}: ${Vt} m3, pre-charge ${v.preKPa.toFixed(0)} kPa</text>`);
  const states = [['Pre-charge / empty of water', Vt, 'gas fills the shell'], ['Operating (steady pressure)', v.Vg0, 'water held at line pressure'], ['Maximum compression (surge peak)', v.VgMin, 'gas squeezed by the pressure rise'], ['Maximum delivery (low pressure)', v.VgMax, 'water pushed back into the line']];
  states.forEach(([nm, gas, sub], i) => { const x = 40 + i * 180, top = 70, h = 190, w = 100, gh = h * Math.min(1, gas / Vt), wh = h - gh;
    o.push(`<rect x="${x}" y="${top}" width="${w}" height="${h}" rx="26" fill="#fff" stroke="${c}" stroke-width="2.6"/><clipPath id="vc${i}"><rect x="${x + 2}" y="${top + 2}" width="${w - 4}" height="${h - 4}" rx="24"/></clipPath>`);
    o.push(`<g clip-path="url(#vc${i})"><rect x="${x}" y="${top}" width="${w}" height="${gh}" fill="#ffd9a8"/><rect x="${x}" y="${top + gh}" width="${w}" height="${wh}" fill="#8ab4f0"/><path d="M${x},${top + gh} q${w / 4},-8 ${w / 2},0 t${w / 2},0" fill="none" stroke="#14213d" stroke-width="2.4"/></g>`);
    o.push(`<rect x="${x + w / 2 - 12}" y="${top + h}" width="24" height="26" fill="#8ab4f0" stroke="${c}" stroke-width="2"/><line x1="${x + w / 2}" y1="${top + h + 26}" x2="${x + w / 2}" y2="${top + h + 40}" stroke="${c}" stroke-width="5"/>`);
    o.push(`<text x="${x + w / 2}" y="${top + gh / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#7a3d00">gas ${L(gas)}</text><text x="${x + w / 2}" y="${top + gh + wh / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#14346b">${wh > 22 ? 'water ' + L(Vt - gas) : ''}</text>`);
    o.push(`<text x="${x + w / 2}" y="46" text-anchor="middle" font-size="10.5" font-weight="700" fill="${c}">${nm.split(' (')[0]}</text><text x="${x + w / 2}" y="${top + h + 62}" text-anchor="middle" font-size="10" fill="${HC.axis}">${sub}</text>`); });
  const dl = (v.VgMax - v.Vg0), ds = (v.Vg0 - v.VgMin);
  o.push(`<text x="40" y="${H - 14}" font-size="11.5" fill="${c}">Absorbs up to ${L(ds)} on the pressure rise and delivers up to ${L(dl)} during the low-pressure phase. Pressure at the vessel: ${v.pminKPa.toFixed(0)} to ${v.pmaxKPa.toFixed(0)} kPa (g).</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}</svg>`;
}
function mitProfileSVG(r) {   // envelopes without and with mitigation along the main path, against the pipe rating and the vapour limit
  const net = r.net, path = hydMainPath(net), tr = r.tr, bs = r.base || r.tr, active = bs !== tr, rg = G / 1000; if (!path.length || !tr) return '';
  const segs = []; let off = 0;
  path.map(id => net.pipes.find(q => q.id === id)).filter(Boolean).forEach(p => {
    const t = tr.pipes.find(q => q.id === p.id), b = bs.pipes.find(q => q.id === p.id); if (!t || !b) return; const N = t.N, pts = [], rh = p.rho * rg;
    for (let i = 0; i <= N; i++) { const f = i / N, z = p.z1 + (p.z2 - p.z1) * f; pts.push({ x: off + p.L * f, z, hr: z + p.ratingKPa * (mitData().lim.pmaxMode === 'surge' ? p.surgeFactor : 1) / rh, hv: z + (num(mitData().lim.pmin) ?? -80) / rh, bx: b.Hmax[i], bn: b.Hmin[i], mx: t.Hmax[i], mn: t.Hmin[i], rh }); }
    segs.push({ p, x0: off, x1: off + p.L, pts }); off += p.L; });
  if (!segs.length) return '';
  const total = off, all = segs.flatMap(g => g.pts), W = 980, m = { l: 66, r: 16, t: 58, b: 44 }, ph = 300, H = m.t + ph + m.b, pw = W - m.l - m.r;
  let ymin = Math.min(...all.map(q => Math.min(q.z - 10.5, q.bn, q.mn))), ymax = Math.max(...all.map(q => Math.max(q.bx, q.mx, q.z))); const top = Math.max(...all.map(q => q.hr)); if (top < ymax * 1.6 + 50) ymax = Math.max(ymax, top); const sp = ymax - ymin || 10; ymin -= sp * .05; ymax += sp * .08;
  const X = v => m.l + v / total * pw, Y = v => m.t + (1 - (v - ymin) / (ymax - ymin)) * ph, o = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  niceTicks(ymin, ymax, 7).forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${HC.axis}" font-size="11">${+v.toPrecision(5)}</text>`));
  niceTicks(0, total, 8).forEach(v => o.push(`<line x1="${X(v)}" y1="${m.t}" x2="${X(v)}" y2="${m.t + ph}" stroke="${HC.grid}" stroke-width=".6"/><text x="${X(v)}" y="${m.t + ph + 15}" text-anchor="middle" fill="${HC.axis}" font-size="11">${+v.toPrecision(6)}</text>`));
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="${HC.axis}"/>`);
  const P = (g, key) => g.pts.map(q => `${X(q.x).toFixed(1)},${Y(q[key]).toFixed(1)}`).join(' ');
  o.push(`<polygon points="${X(0)},${m.t + ph} ${segs.map(g => P(g, 'z')).join(' ')} ${X(total)},${m.t + ph}" fill="#d9c7a8" opacity=".5"/>`);
  segs.forEach(g => { o.push(`<polygon points="${P(g, 'bx')} ${g.pts.slice().reverse().map(q => `${X(q.x).toFixed(1)},${Y(q.bn).toFixed(1)}`).join(' ')}" fill="#9aa3b5" opacity="${active ? .28 : .2}"/>`);
    if (active) o.push(`<polygon points="${P(g, 'mx')} ${g.pts.slice().reverse().map(q => `${X(q.x).toFixed(1)},${Y(q.mn).toFixed(1)}`).join(' ')}" fill="#2f80ed" opacity=".2"/>`); });
  segs.forEach(g => { o.push(`<polyline points="${P(g, 'hr')}" fill="none" stroke="${HC.r}" stroke-width="1.6" stroke-dasharray="6 4"/><polyline points="${P(g, 'hv')}" fill="none" stroke="${HC.p}" stroke-width="1.6" stroke-dasharray="3 3"/><polyline points="${P(g, 'z')}" fill="none" stroke="${HC.k}" stroke-width="3.2" opacity=".8"/>`);
    o.push(`<polyline points="${P(g, 'bx')}" fill="none" stroke="#7b8497" stroke-width="${active ? 1.6 : 2.4}" ${active ? 'stroke-dasharray="5 3"' : ''}/><polyline points="${P(g, 'bn')}" fill="none" stroke="#b98a4a" stroke-width="${active ? 1.6 : 2.4}" ${active ? 'stroke-dasharray="5 3"' : ''}/>`);
    if (active) o.push(`<polyline points="${P(g, 'mx')}" fill="none" stroke="${HC.b}" stroke-width="2.6"/><polyline points="${P(g, 'mn')}" fill="none" stroke="${HC.o}" stroke-width="2.6"/>`); });
  // device markers
  const at = id => { const g = segs.find(q => q.p.s === id || q.p.from === id); if (g) return g.x0; const g2 = segs.find(q => q.p.t === id || q.p.to === id); return g2 ? g2.x1 : null; };
  if (tr.av) (tr.avs || []).forEach(a => { const x = at(a.node); if (x === null) return; o.push(`<line x1="${X(x)}" y1="${m.t}" x2="${X(x)}" y2="${m.t + ph}" stroke="#17794a" stroke-dasharray="2 4"/><polygon points="${X(x) - 6},${m.t + 14} ${X(x) + 6},${m.t + 14} ${X(x)},${m.t + 2}" fill="#17794a"/><text x="${X(x)}" y="${m.t + 28}" text-anchor="middle" font-size="10" font-weight="700" fill="#17794a">${esc(a.id)}</text>`); });
  if (tr.rvs && tr.rvs.length) tr.rvs.forEach(q => { const x = at(q.node); if (x === null) return; o.push(`<line x1="${X(x)}" y1="${m.t}" x2="${X(x)}" y2="${m.t + ph}" stroke="#7b3fb8" stroke-dasharray="2 4"/><polygon points="${X(x) - 7},${m.t + 3} ${X(x) + 7},${m.t + 3} ${X(x)},${m.t + 17}" fill="#ffe08a" stroke="#7b3fb8" stroke-width="1.6"/><text x="${X(x) + (X(x) < m.l + 40 ? 8 : 0)}" y="${m.t + 40}" text-anchor="${X(x) < m.l + 40 ? 'start' : 'middle'}" font-size="10" font-weight="700" fill="#7b3fb8">${esc(q.id)}</text>`); });
  S.elements.filter(e => e.type === 'control_valve').forEach(e => { const g = segs.find(q => q.p.t === e.id + ':u'); if (g && typeof vMarker === 'function') o.push(vMarker(X(g.x1), m.t, ph, e.id)); });
  if (tr.vessel) { const x = at(tr.vessel.node); if (x !== null) o.push(`<line x1="${X(x)}" y1="${m.t}" x2="${X(x)}" y2="${m.t + ph}" stroke="#c2410c" stroke-dasharray="2 4"/><circle cx="${X(x)}" cy="${m.t + 10}" r="8" fill="#ffd9a8" stroke="#c2410c" stroke-width="2"/><text x="${X(x)}" y="${m.t + 32}" text-anchor="middle" font-size="10" font-weight="700" fill="#c2410c">vessel ${esc(tr.vessel.node)}</text>`); }
  const lg = [['Ground', HC.k, ''], ['Pipe rating limit', HC.r, '6 4'], [`Min pressure limit (${num(mitData().lim.pmin) ?? -80} kPa)`, HC.p, '3 3'], [active ? 'No mitigation: max' : 'Max surge', active ? '#7b8497' : '#7b8497', active ? '5 3' : ''], [active ? 'No mitigation: min' : 'Min surge', '#b98a4a', active ? '5 3' : ''], ...(active ? [['With mitigation: max', HC.b, ''], ['With mitigation: min', HC.o, '']] : [])];
  let lx = m.l; lg.forEach(([n, col, da]) => { o.push(`<line x1="${lx}" y1="30" x2="${lx + 18}" y2="30" stroke="${col}" stroke-width="2.6" ${da ? `stroke-dasharray="${da}"` : ''}/><text x="${lx + 22}" y="34" font-size="10.5" fill="${HC.axis}">${n}</text>`); lx += 36 + n.length * 5.6; });
  o.push(`<text x="${m.l}" y="16" font-size="12.5" font-weight="600" fill="${HC.k}">Surge envelope along the main path: ${active ? 'without and with mitigation' : 'no mitigation active'} (${esc(r.label.split(':')[0])})</text><text transform="translate(14,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${HC.axis}" font-size="12">Head (m RL)</text><text x="${m.l + pw / 2}" y="${H - 6}" text-anchor="middle" fill="${HC.axis}" font-size="12">Chainage from source (m)</text>`);
  MIT.cd = { m, W, H, total, segs, ph, X, Y, ymin, ymax, active };
  return `<div class="pmwrap" id="mitWrap"><svg id="mitChart" viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}</svg><svg id="mitOver" viewBox="0 0 ${W} ${H}" width="100%" style="position:absolute;left:0;top:0;pointer-events:none"></svg><div id="mitTip" class="pmtip" hidden></div></div>`;
}

/* ---------------- section ---------------- */
function mitHTML(r) {
  const m = mitData(), tr = r.tr; if (!tr) return `<div class="sec"><h3>Mitigation <span class="hint">surge protection</span></h3><p class="hint">Run a transient case (pump shutdown, valve closure or similar) to see where the surge exceeds the derated pipe rating or reaches vapour pressure, and to size mitigation.</p></div>`;
  const net = r.net, base = mitEval((r.base || tr)), cur = mitEval(tr), active = (r.base || tr) !== tr, hasAV = net.avs.length > 0, vnodes = hydVesselNodes(net), lim = m.lim, f0 = v => (+v).toFixed(0);
  const need = !base.ok ? `<div class="banner err" style="margin:6px 0">Without mitigation this event ${base.hiM < 0 ? `reaches <b>${f0(base.pmax)} kPa</b>, <b>${f0(-base.hiM)} kPa above</b> the ${lim.pmaxMode === 'surge' ? 'surge allowance' : 'derated pipe rating'}${base.over.length ? ` (${base.over.slice(0, 6).join(', ')}${base.over.length > 6 ? '...' : ''})` : ''}` : ''}${base.hiM < 0 && base.loM < 0 ? ' and ' : ''}${base.loM < 0 ? `falls to <b>${f0(base.pmin)} kPa</b>, ${f0(-base.loM)} kPa below the ${lim.pmin} kPa limit${base.pmin <= -95 ? ' (vapour pressure: water-column separation)' : ''}` : ''}. Mitigation is needed.</div>` : `<div class="banner ok" style="margin:6px 0;padding:8px 12px;background:#e7f6ec;border:1px solid #bfe3cc;border-radius:8px">Without mitigation this event stays inside the limits (max ${f0(base.pmax)} kPa, min ${f0(base.pmin)} kPa). Check the other cases (pump start, valve closure, check-valve slam) before deciding that none is needed.</div>`;
  const I = (g, k, v, w = 70, st = 'any') => `<input class="in" type="number" step="${st}" style="width:${w}px" data-mk="${g}.${k}" value="${esc(v ?? '')}">`;
  const row = (lab, a, b, ok) => `<tr><td>${lab}</td><td class="n">${a}</td><td class="n ${ok === false ? 'warn' : ''}">${b}</td></tr>`;
  const cmp = `<div class="tw"><table class="t"><thead><tr><th></th><th>No mitigation</th><th>${active ? 'With the mitigation selected' : 'Selected (none active)'}</th></tr></thead><tbody>${row('Maximum pressure (kPa)', f0(base.pmax), f0(cur.pmax), cur.hiM >= 0)}${row('Margin to pipe limit (kPa)', f0(base.hiM), f0(cur.hiM), cur.hiM >= 0)}${row('Minimum pressure (kPa g)', f0(base.pmin), f0(cur.pmin), cur.loM >= 0)}${row('Margin to the minimum-pressure limit (kPa)', f0(base.loM), f0(cur.loM), cur.loM >= 0)}${row('Vapour-pressure clamp steps (column separation)', (r.base || tr).cav, tr.cav, tr.cav === 0)}${row('Lines over the limit', base.over.length, cur.over.length, cur.over.length === 0)}${row('Result', base.ok ? 'passes' : '<b style="color:#c62828">FAILS</b>', cur.ok ? '<b style="color:#17794a">passes</b>' : '<b style="color:#c62828">FAILS</b>', cur.ok)}</tbody></table></div>`;
  const v = m.v, vsel = vnodes.length ? `<select class="in" style="width:auto" data-mk="v.node">${vnodes.map(n => `<option value="${esc(n.id)}" ${n.id === (vnodes.some(x => x.id === v.node) ? v.node : vnodes[0].id) ? 'selected' : ''}>${esc(n.id)} (${esc(n.type)}, ${n.z.toFixed(1)} m)</option>`).join('')}</select>` : '<span class="muted small">no tee or junction found: add a T-piece off the main line</span>';
  const sel = m.sel === 'bladder' ? 'bladder' : 'av';
  let tool = '';
  if (sel === 'av') {
    const s = MIT.sizing;
    tool = `<div class="hform" style="flex-wrap:wrap;gap:8px"><label>Allowed vacuum while air is admitted (m of water, max 4.8) ${I('lim', 'hIn', lim.hIn, 64)}</label><label>Allowed pressure at the valve while air is expelled (m) ${I('lim', 'hOut', lim.hOut, 64)}</label><label class="chk"><input type="checkbox" data-mk="all" ${m.all ? 'checked' : ''}> Size for all transient cases (slower)</label><button class="btn pri" data-mact="avsize" ${hasAV ? '' : 'disabled'}>Size the air valves</button></div>`;
    if (!hasAV) tool += `<p class="hint">There is no air valve in the model. Add an air valve (tee with isolating valve) at the high points on the P&amp;ID, then size it here.</p>`;
    else if (s) tool += `${s.err ? `<div class="banner err">${esc(s.err)}</div>` : ''}<div class="tw"><table class="t"><thead><tr><th>Air valve</th><th>Peak air in (${fL()})</th><th>Peak air out (${fL()})</th><th>Air admitted (L)</th><th>Inlet orifice needed (mm)</th><th>Standard inlet</th><th>Outlet needed (mm)</th><th>Standard outlet (mm)</th><th>Now in the model (in / out mm)</th></tr></thead><tbody>${s.list.map(x => `<tr><td>${esc(x.id)}</td><td class="n">${fr(x.inMax * 1000, 0)}</td><td class="n">${fr(x.outMax * 1000, 0)}</td><td class="n">${(x.vmax * 1000).toFixed(0)}</td><td class="n">${x.needed ? x.dIn.toFixed(0) : '-'}</td><td class="n"><b>${x.needed ? 'DN' + x.stdIn : 'none needed'}</b>${x.atLimit ? ' <span class="warn">above the largest standard size: use two valves</span>' : ''}</td><td class="n">${x.dOut ? x.dOut.toFixed(0) : '-'}</td><td class="n"><b>${x.stdOut || '-'}</b></td><td class="n">${x.din} / ${x.dout}</td></tr>`).join('')}</tbody></table></div><div class="hform" style="gap:8px"><button class="btn" data-mact="avapply">Apply these sizes to the air valves and re-run</button></div><div class="mitdiag">${s.list.filter(x => x.needed).slice(0, 2).map(x => `<div class="chartbox">${mitAVSVG(x)}</div>`).join('') || ''}</div><p class="muted small">Method: the event is run with unrestricted air valves to find the peak air that must be admitted (to stop the pressure falling to vapour) and the peak air that must leave when the water column returns. The inlet orifice is sized from the admitted flow at the allowed vacuum (Cd 0.6); the outlet from the expelled flow at the allowed pressure (Cd 0.5), air velocity sqrt(2 dP / rho air). A small outlet orifice cushions the water-column slam, a large one gives less cushioning. Confirm with the valve supplier's air-flow curves.</p>`;
    else tool += `<p class="hint">Press "Size the air valves" to calculate the inlet and outlet orifices from this event.</p>`;
  } else {
    const s = MIT.vsizing, cfgNow = tr.vessel;
    tool = `<div class="hform" style="flex-wrap:wrap;gap:8px"><label>Connected at ${vsel}</label><label>Pre-charge as a fraction of the operating (absolute) pressure ${I('v', 'frac', v.frac, 60, '0.01')}</label><label>or pre-charge override (kPa g) ${I('v', 'pre_kpa', v.pre_kpa, 70)}</label><label>Gas exponent n (1 = slow, 1.4 = fast) ${I('v', 'n', v.n, 56, '0.05')}</label><label>Vessel volume (m3) ${I('v', 'Vt', v.Vt, 70)}</label></div><div class="hform" style="flex-wrap:wrap;gap:8px"><label>Minimum pressure to hold (kPa g) ${I('lim', 'pmin', lim.pmin, 64)}</label><label>Maximum pressure limit <select class="in" style="width:auto" data-mk="lim.pmaxMode"><option value="rating" ${lim.pmaxMode !== 'surge' ? 'selected' : ''}>derated pipe rating</option><option value="surge" ${lim.pmaxMode === 'surge' ? 'selected' : ''}>rating x occasional-surge allowance</option></select></label><label class="chk"><input type="checkbox" data-mk="all" ${m.all ? 'checked' : ''}> Size for all transient cases (slower)</label><button class="btn pri" data-mact="vsize" ${vnodes.length ? '' : 'disabled'}>Size the bladder vessel</button></div>`;
    if (s) { tool += s.err ? `<div class="banner err">${esc(s.err)}</div>` : s.none ? `<p class="small"><b style="color:#17794a">No vessel is needed</b> for ${esc(s.kinds)} against the limits set.</p>` : `<div class="tw"><table class="t"><thead><tr><th>Vessel volume (m3)</th><th>Pre-charge (kPa g)</th><th>Max pressure (kPa)</th><th>Min pressure (kPa)</th><th>Result</th></tr></thead><tbody><tr><td>No vessel</td><td class="n">-</td><td class="n">${f0(s.base.pmax)}</td><td class="n">${f0(s.base.pmin)}</td><td class="warn">fails</td></tr>${s.rows.map(x => `<tr class="${s.pick === x ? 'on' : ''}"><td class="n"><b>${x.Vt}</b></td><td class="n">${f0(x.pre)}</td><td class="n">${f0(x.pmax)}</td><td class="n">${f0(x.pmin)}</td><td class="${x.ok ? '' : 'warn'}">${x.ok ? (s.pick === x ? '<b>smallest that passes</b>' : 'passes') : 'fails'}</td></tr>`).join('')}</tbody></table></div>${s.pick ? `<div class="hform" style="gap:8px"><button class="btn" data-mact="vapply">Use ${s.pick.Vt} m3 and turn the vessel on</button></div>` : '<p class="small warn">No standard size up to ' + MIT_VSIZES[MIT_VSIZES.length - 1] + ' m3 meets the limits at this connection: combine with air valves, move the vessel closer to the pump, or review the pump inertia.</p>'}`; }
    else tool += `<p class="hint">Press "Size the bladder vessel": the event is simulated with each standard size until the pressures stay inside the limits.</p>`;
    if (cfgNow) tool += `<div class="mitdiag"><div class="chartbox">${mitVesselSVG(cfgNow, cfgNow.node, cfgNow.Vt)}</div></div>`;
    tool += `<p class="muted small">Method: the vessel is a node on the main line. Its gas follows P V^n = constant from the pre-charge, so it absorbs water as the pressure rises and delivers it as the pressure falls, and the node pressure is solved at every time step of the surge model. Pre-charge is usually set at about 80-90% of the operating pressure. Sizes tried are typical standard volumes; confirm the shell rating, bladder and the pre-charge with the vessel supplier.</p>`;
  }
  return `<div class="sec mit"><h3>Mitigation <span class="hint">surge protection: air valves and bladder vessel</span></h3>${need}
    ${(() => {
      const hasRV = !!(net.rvs && net.rvs.length), avOn = HYD.p.av !== false && hasAV, rvOn = HYD.p.rv !== false && hasRV, bvOn = !!m.vOn && vnodes.length > 0, n = (avOn ? 1 : 0) + (rvOn ? 1 : 0) + (bvOn ? 1 : 0);
      const cur = n === 0 ? 'none' : n > 1 ? 'all' : avOn ? 'av' : rvOn ? 'rv' : 'bv';
      const det = [hasAV ? `<b>Air valves:</b> ${net.avs.map(a => a.id + ' ' + a.din + '/' + a.dout + ' mm').join(', ')} (${avOn ? 'ON' : 'OFF'})` : '', hasRV ? `<b>Relief valve:</b> ${net.rvs.map(x => x.id + ' set ' + x.set + ' kPa, ' + x.dmm.toFixed(0) + ' mm').join(', ')} (${rvOn ? 'ON' : 'OFF'})${tr.rvs && tr.rvs.length ? ' ' + tr.rvs.map(x => x.id + (x.vol > 0 ? ' opened, ' + (x.vol * 1000).toFixed(0) + ' L released, peak ' + fq(x.qmax * 1000, 0) : ' did not open')).join('; ') : ''}` : '', vnodes.length && m.vOn && tr.vessel ? `<b>Bladder vessel:</b> ${tr.vessel.Vt} m3 at ${esc(tr.vessel.node)}, pre-charge ${f0(tr.vessel.preKPa)} kPa (ON)` : '', !hasRV ? '<span class="muted">No relief valve in the model: insert one from the P&amp;ID toolbar.</span>' : '', !hasAV ? '<span class="muted">No air valve in the model.</span>' : ''].filter(Boolean);
      return `<div class="hform" style="flex-wrap:wrap;gap:10px;align-items:center"><label><b>Mitigation device in the simulation</b> <select class="in" style="width:auto;min-width:260px" data-mact="mitsel"><option value="none" ${cur === 'none' ? 'selected' : ''}>None (no mitigation)</option><option value="av" ${cur === 'av' ? 'selected' : ''} ${hasAV ? '' : 'disabled'}>Anti-surge air valves${hasAV ? '' : ' (none in the model)'}</option><option value="rv" ${cur === 'rv' ? 'selected' : ''} ${hasRV ? '' : 'disabled'}>Spring-loaded relief valve${hasRV ? '' : ' (none in the model)'}</option><option value="bv" ${cur === 'bv' ? 'selected' : ''} ${vnodes.length ? '' : 'disabled'}>Bladder vessel${vnodes.length ? '' : ' (no tee to connect to)'}</option><option value="all" ${cur === 'all' ? 'selected' : ''}>All devices in the model</option></select></label></div><div class="small" style="margin:4px 0">${det.join(' &nbsp;|&nbsp; ')}</div>`;
    })()}
    <p class="muted small">Choose the device to simulate from the list: the event is re-run and the chart and table compare it with no mitigation at all.</p>
    ${mitProfileSVG(r)}${mitAnimHTML(r)}${cmp}
    <h4 style="margin:12px 0 4px">Sizing tool</h4><div class="chips" role="radiogroup"><button class="chip ${sel === 'av' ? 'on' : ''}" data-mact="sel" data-k="av">Anti-surge air valve</button><button class="chip ${sel === 'bladder' ? 'on' : ''}" data-mact="sel" data-k="bladder">Bladder vessel</button></div>${tool}</div>`;
}
function mitRefresh() { if (view.dtab === 'mit') mitRender(); else hydRender(); }
function mitRerun() { if (HYD.p.scenario === 'steady') HYD.p.scenario = 'trip'; hydDo(HYD.p.scenario); mitRefresh(); }
function hydPumpChips() {   // choose how many of the pumps run in the simulation (the others are switched off)
  const pumps = S.elements.filter(e => e.type === 'pump'); if (pumps.length < 2) return '';
  const run = pumps.filter(e => !HYD.p.off[e.id]).length;
  return `<div class="chips" role="radiogroup" aria-label="Pumps in operation"><span class="muted small" style="align-self:center;margin-right:6px">Pumps in operation</span>${pumps.map((e, i) => `<button class="chip ${run === i + 1 ? 'on' : ''}" data-mact="npump" data-k="${i + 1}">${i + 1 === pumps.length ? 'All ' + pumps.length + ' pumps' : (i + 1) + ' pump' + (i ? 's' : '') + ' (' + pumps.slice(0, i + 1).map(x => x.id).join(' + ') + ')'}</button>`).join('')}</div>`;
}
function mitRender() {
  const el = $('#mitPane'); if (!el) return; const r = HYD.last, p = HYD.p, kinds = ['trip', 'valve', 'slam', 'start'];
  el.innerHTML = `<div class="hyd"><div class="hbar"><div class="chips" role="radiogroup" aria-label="Surge case">${kinds.map(k => `<button class="chip ${p.scenario === k ? 'on' : ''}" data-mact="case" data-k="${k}">${esc(SCEN[k].split(':')[0])}</button>`).join('')}</div>
    <div class="muted small">${esc(SCEN[p.scenario] || '')}</div><div class="hform">${hydPumpChips()}<button class="btn pri" data-mact="run">Run ${p.scenario === 'steady' ? 'pump shutdown' : 'simulation'}</button></div></div>
    ${r && r.tr ? mitHTML(r) : `<div class="hmsg">Pick a surge case and press Run. The Mitigation tab then shows where the surge goes past the pipe rating or toward vapour pressure, and sizes air valves, a bladder vessel or relief valve.</div>`}</div>`;
  el.onclick = ev => { if (!mitClick(ev)) { /* nothing else */ } }; el.onchange = ev => { mitChange(ev); };
  try { mitHoverBind(); } catch (e) { console.error(e); }
  if (r && r.tr) try { mitAnimBind(r); } catch (e) { console.error(e); }
}
function mitClick(ev) {
  const b = ev.target.closest('[data-mact]'); if (!b) return false; const a = b.dataset.mact, m = mitData();
  if (a === 'avtoggle' || a === 'vtoggle' || a === 'rvtoggle' || a === 'mitsel') return true;      // handled on change
  if (a === 'npump') { const ps = S.elements.filter(e => e.type === 'pump'), n = +b.dataset.k; ps.forEach((e, i) => { HYD.p.off[e.id] = i >= n; }); touch(); if (HYD.last) mitRerun(); else mitRefresh(); return true; }
  if (a === 'case') { HYD.p.scenario = b.dataset.k; mitRerun(); return true; }
  if (a === 'run') { mitRerun(); return true; }
  if (a === 'sel') { m.sel = b.dataset.k; mitRefresh(); }
  else if (a === 'avsize') { withBusy('Sizing the air valves...', async () => { await new Promise(r => setTimeout(r, 30)); mitSizeAV(); }).then(() => mitRefresh()); }
  else if (a === 'vsize') { withBusy('Sizing the bladder vessel (running the surge model for each size)...', async () => { await new Promise(r => setTimeout(r, 30)); mitSizeVessel(); }).then(() => mitRefresh()); }
  else if (a === 'avapply') { const n = mitApplyAV(); if (n) { HYD.p.av = true; mitRerun(); toast(`Sizes applied to ${n} air valve(s) and the event re-run.`); } else toast('No sized valve to apply.'); }
  else if (a === 'vapply') { const s = MIT.vsizing; if (s && s.pick) { m.v.Vt = s.pick.Vt; m.vOn = true; touch(); mitRerun(); } }
  return true;
}
function mitChange(ev) {
  const t = ev.target, k = t.dataset.mk, m = mitData();
  if (t.dataset.mact === 'mitsel') { const v = t.value; HYD.p.av = v === 'av' || v === 'all'; HYD.p.rv = v === 'rv' || v === 'all'; m.vOn = v === 'bv' || v === 'all'; touch(); mitRerun(); return true; }
  if (t.dataset.mact === 'rvtoggle') { HYD.p.rv = t.checked; touch(); mitRerun(); return true; }
  if (t.dataset.mact === 'avtoggle') { HYD.p.av = t.checked; touch(); mitRerun(); return true; }
  if (t.dataset.mact === 'vtoggle') { m.vOn = t.checked; touch(); mitRerun(); return true; }
  if (!k) return false;
  if (k === 'all') m.all = t.checked; else { const [g, f] = k.split('.'); const val = t.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value; (g === 'v' ? m.v : m.lim)[f] = val; }
  touch(); if (['v.node', 'v.frac', 'v.pre_kpa', 'v.n', 'v.Vt', 'lim.pmin', 'lim.pmaxMode'].includes(k) && HYD.last && HYD.last.tr) { if (m.vOn || k.startsWith('lim')) mitRerun(); else mitRefresh(); } return true;
}
function mitHoverBind() {
  const w = $('#mitWrap'), cd = MIT.cd; if (!w || !cd) return; const over = $('#mitOver'), tip = $('#mitTip');
  w.onmousemove = ev => { const r = w.getBoundingClientRect(), s = cd.W / r.width, x = (ev.clientX - r.left) * s, { m } = cd; if (x < m.l || x > cd.W - m.r) { over.innerHTML = ''; tip.hidden = true; return; }
    const ch = (x - m.l) / (cd.W - m.l - m.r) * cd.total; let best = null; cd.segs.forEach(g => g.pts.forEach(q => { const d = Math.abs(q.x - ch); if (!best || d < best.d) best = { d, q, g }; })); if (!best) return; const q = best.q, k = v => ((v - q.z) * q.rh * 0 + (v - q.z) * best.g.p.rho * G / 1000).toFixed(0);
    over.innerHTML = `<line x1="${cd.X(q.x)}" y1="${m.t}" x2="${cd.X(q.x)}" y2="${m.t + cd.ph}" stroke="#14213d" stroke-dasharray="4 3"/>`;
    tip.innerHTML = `<b>${q.x.toFixed(0)} m</b> on ${esc(best.g.p.id)}<table><tr><td>Ground</td><td class="n">${q.z.toFixed(1)} m</td></tr><tr><td>Rating limit</td><td class="n">${((q.hr - q.z) * best.g.p.rho * G / 1000).toFixed(0)} kPa</td></tr><tr><td>No mitigation max / min</td><td class="n">${k(q.bx)} / ${k(q.bn)} kPa</td></tr>${cd.active ? `<tr><td style="color:#1f4fd8">With mitigation max / min</td><td class="n">${k(q.mx)} / ${k(q.mn)} kPa</td></tr>` : ''}</table>`; tip.hidden = false;
    const tw = tip.offsetWidth, left = (ev.clientX - r.left) + 16 + tw > r.width ? (ev.clientX - r.left) - tw - 16 : (ev.clientX - r.left) + 16; tip.style.left = left + 'px'; tip.style.top = Math.max(0, Math.min(r.height - tip.offsetHeight, (ev.clientY - r.top) - 20)) + 'px'; };
  w.onmouseleave = () => { over.innerHTML = ''; tip.hidden = true; };
}

/* ---------------- add the mitigation devices to the P&ID after the surge analysis ----------------
   The user does not draw these: the tool places them on the pump discharge (relief valve, vessel) and at the low-pressure point (anti-surge air valve),
   sizes them with the surge model, re-runs every event and reports pass or fail. They are drawn on the P&ID and the isometric like any other item. */
const MITK = ['trip', 'valve', 'slam', 'start'], MITN = { trip: 'Pump trip', valve: 'Valve closure', slam: 'Check valve slam', start: 'Pump start' };
const MITD = { opt: { prv: true, asv: true, ves: true }, res: null, busy: false };

function mitAssess() {
  return MITK.map(k => {
    const r = hydRun(k, { noBase: true, noKeep: true });
    if (r.error) return { k, err: r.error };
    const e = mitEval(r.tr), worst = r.tr.pipes.reduce((a, p) => (!a || p.pmin < a.pmin) ? p : a, null);
    return { k, ...e, worst, rvs: r.tr.rvs || [], tr: r.tr };
  });
}
const mitFailing = rows => rows.filter(r => !r.err && !r.ok);
function mitIsMit(e) { return e && (e.mit || e.mit_up !== undefined); }
function mitDischarge() {
  const pump = S.elements.find(e => e.type === 'pump' && outs(e.id).length); if (!pump) return null;
  let l = outs(pump.id)[0], nrv = null, g = 0;
  while (l && g++ < 6) { const e = E(l.to); if (!e) break; if (e.type === 'check_valve') { nrv = e; break; } if (['isolation_valve', 'flowmeter', 'control_valve'].includes(e.type) && outs(e.id)[0]) l = outs(e.id)[0]; else break; }
  return { pump, nrv, line: nrv && outs(nrv.id)[0] ? outs(nrv.id)[0] : outs(pump.id)[0] };
}
function mitRename(e, base) {
  let n = 101; while (E(base + '-' + n) && E(base + '-' + n) !== e) n++; const nid = base + '-' + n;
  S.lines.forEach(l => { if (l.from === e.id) l.from = nid; if (l.to === e.id) l.to = nid; }); e.id = nid; return nid;
}
function mitDnFor(d, list) { return list.find(x => x >= d) || list[list.length - 1]; }
function mitAddBranch(lid, type, frac, over) {
  const parent = S.lines.find(l => l.id === lid); if (!parent) return null;
  const e = addBranchOnLine(lid, type, frac); if (!e) return null;
  e.mit = true; Object.assign(e, over || {});
  const bl = S.lines.find(l => l.to === e.id), mainDn = num(lget(parent, 'dn')) || 100;
  if (type === 'bladder_vessel') e.dn = mitDnFor(mainDn * .6, [50, 80, 100, 150, 200]);
  if (bl) { bl.dn = e.dn || mitDnFor(mainDn * .5, [50, 80, 100, 150]); bl.material = lget(parent, 'material'); bl.pressure_class = lget(parent, 'pressure_class'); bl.length_m = 2; bl.flow_ls = 0; }
  if (!has(e.pressure_class)) e.pressure_class = lget(parent, 'pressure_class');
  return e;
}
function mitRemoveEl(e) {
  const bl = S.lines.find(l => l.to === e.id || l.from === e.id), tee = bl && E(bl.from === e.id ? bl.to : bl.from);
  S.elements = S.elements.filter(x => x !== e); if (bl) S.lines = S.lines.filter(l => l !== bl);
  if (tee && tee.type === 'tee') {
    const li = ins(tee.id), lo = outs(tee.id);
    if (li.length === 1 && lo.length === 1) { const a = li[0], b = lo[0]; if (num(a.length_m) > 0 && num(b.length_m) > 0) a.length_m = +(a.length_m + b.length_m).toFixed(1); a.to = b.to; S.lines = S.lines.filter(l => l !== b); S.elements = S.elements.filter(x => x !== tee); }
  }
}
function mitRemoveAll() {
  let n = 0;
  S.elements.filter(e => e.mit).forEach(e => { mitRemoveEl(e); n++; });
  S.elements.filter(e => e.mit_up !== undefined).forEach(e => { if (e.mit_up === '') delete e.style; else e.style = e.mit_up; delete e.mit_up; n++; });
  return n;
}
function mitPlace(opt) {
  const m = mitData(), keepAll = m.all, log = [], added = []; m.all = true;
  try {
    mitRemoveAll();
    let rows = mitAssess(), before = rows; const dl = mitDischarge();
    if (!mitFailing(rows).length) { log.push('Every surge event is within the pipe rating and the minimum pressure limit, so nothing is needed.'); return { before, after: rows, added, log }; }
    // 1. spring-loaded relief valve between the check valve and the isolation valve
    if (opt.prv && rows.some(r => !r.err && r.hiM < 0)) {
      if (!dl) log.push('No pump found: the relief valve was not placed.');
      else {
        const e = mitAddBranch(dl.line.id, 'relief_valve', .5, { style: 'spring_loaded' }); mitRename(e, 'PRV');
        const tee = E(S.lines.find(l => l.to === e.id).from), net = hydBuild(), rate = Math.min(...net.node[tee.id].pipes.map(q => q.p.ratingKPa).filter(v => v > 0));
        e.set_kpa = Math.round(.9 * rate / 10) * 10; let pick = null;
        for (const d of [25, 40, 50, 80, 100, 150, 200]) { e.relief_dn_mm = d; e.dn = mitDnFor(d * 1.25, [50, 80, 100, 150, 200, 250]); rows = mitAssess(); if (!rows.some(r => !r.err && r.hiM < 0)) { pick = d; break; } }
        if (!pick) log.push(`${e.id}: with the largest orifice tried (${e.relief_dn_mm} mm) the relief valve alone does not bring every event under the pipe rating, so the other devices complete the protection.`);
        added.push(e); log.push(`${e.id} placed between ${dl.nrv ? dl.nrv.id : dl.pump.id} and the next valve: set ${e.set_kpa} kPa (${(e.set_kpa / 9.81).toFixed(0)} m), ${e.relief_dn_mm} mm orifice.`);
      }
    }
    // 2. anti-surge air valves where the pressure goes lowest
    if (opt.asv && rows.some(r => !r.err && (r.loM < 0 || r.cav))) {
      S.elements.filter(e => e.type === 'air_valve' && !e.mit).forEach(e => { if (e.style !== 'anti_surge') { e.mit_up = e.style || ''; e.style = 'anti_surge'; } added.push(e); });
      const mitSeen = {};
      for (let it = 0; it < 4; it++) {
        if (S.elements.some(e => e.type === 'air_valve')) { mitSizeAV(); mitApplyAV(); }
        rows = mitAssess(); if (!rows.some(r => !r.err && (r.loM < 0 || r.cav)) || it === 3) break;
        const bad = rows.filter(r => !r.err && (r.loM < 0 || r.cav)).map(r => r.worst).filter(Boolean).sort((a, b) => a.pmin - b.pmin)[0]; if (!bad) break;
        const L = bad.L || 100, frac = Math.min(.85, Math.max(.15, (bad.pminAt || L / 2) / L));
        if (S.elements.filter(e => e.type === 'air_valve' && e.mit).length >= 3 || (mitSeen[bad.id])) break; mitSeen[bad.id] = 1;
        const e = mitAddBranch(bad.id, 'air_valve', frac, { style: 'anti_surge', dn: 80 }); if (!e) break; mitRename(e, 'ASV'); added.push(e); log.push(`${e.id} placed on ${bad.id} where the surge minimum is lowest.`);
      }
      if (MIT.sizing) MIT.sizing.list.forEach(r => { const e = E(r.id); if (e && r.needed) log.push(`${e.id}: anti-surge air valve, ${e.air_in_mm} mm inflow orifice, ${e.air_out_mm || '-'} mm controlled outflow orifice.`); });
    }
    // 3. bladder vessel if events still fail
    if (opt.ves && mitFailing(rows).length) {
      const prv = added.find(x => x.type === 'relief_valve'); let hdr = dl ? dl.line : null; if (prv) { const tl = S.lines.find(l => l.to === prv.id); hdr = (tl && outs(tl.from).find(l => l.to !== prv.id)) || hdr; }
      if (!hdr) log.push('No pump discharge line found: the vessel was not placed.');
      else {
        const e = mitAddBranch(hdr.id, 'bladder_vessel', .5, { vessel_vol_m3: 1 }); mitRename(e, 'BV');
        mitSizeVessel(); const pk = MIT.vsizing && MIT.vsizing.pick;
        if (pk) { e.vessel_vol_m3 = pk.Vt; e.precharge_kpa = Math.round(pk.pre); added.push(e); log.push(`${e.id} placed on ${hdr.id}: ${e.vessel_vol_m3} m3 total volume, gas pre-charge ${e.precharge_kpa} kPa.`); }
        else { const id = e.id; mitRemoveEl(e); log.push(`No bladder vessel up to ${MIT_VSIZES[MIT_VSIZES.length - 1]} m3 makes every event pass, so none was added (the remaining failure is not one a vessel cures: see the Mitigation tab).`); }
      }
    }
    return { before, after: mitAssess(), added, log };
  } finally { m.all = keepAll; }
}
function mitDlgRows(rows) {
  const f = v => (v / 9.81).toFixed(1);
  return `<div class="tw"><table class="t"><thead><tr><th>Event</th><th>Max pressure</th><th>Margin to rating, kPa</th><th>Min pressure</th><th>Margin to limit, kPa</th><th>Result</th></tr></thead><tbody>${rows.map(r => r.err ? `<tr><td>${MITN[r.k]}</td><td colspan="5" class="muted">${esc(r.err)}</td></tr>` : `<tr><td>${MITN[r.k]}</td><td class="n">${f(r.pmax)} m (${Math.round(r.pmax)} kPa)</td><td class="n" style="color:${r.hiM < 0 ? '#b42318' : 'inherit'}">${Math.round(r.hiM)}</td><td class="n">${f(r.pmin)} m (${Math.round(r.pmin)} kPa)</td><td class="n" style="color:${r.loM < 0 ? '#b42318' : 'inherit'}">${Math.round(r.loM)}</td><td><b style="color:${r.ok ? '#17794a' : '#b42318'}">${r.ok ? 'Pass' : 'Fail'}</b></td></tr>`).join('')}</tbody></table></div>`;
}
function mitDlg() {
  const root = $('#modalRoot'), res = MITD.res, has_ = S.elements.some(e => e.mit || e.mit_up !== undefined), man = S.elements.filter(e => e.manual);
  let cur = null; try { cur = mitAssess(); } catch (e) { cur = []; } MITD.res = null;
  const bad = mitFailing(cur), worst = bad.length ? bad.map(r => r.worst).filter(Boolean).sort((x, y) => x.pmin - y.pmin)[0] : null;
  const btn = (t, d, why) => `<button class="mitcard" data-mdo="ins:${t}" style="text-align:left;cursor:pointer"><b>${d}</b><div class="small">${why}</div><div class="small" style="color:#2563eb;margin-top:4px">Select, then click the pipe on the P&amp;ID where it goes</div></button>`;
  const body = `<p class="small">Run the surge events first. The results below show which events pass or fail with what is in the model now. <b>Nothing is added for you</b>: choose the device, close this window, click the pipe where you want it, enter its data and press OK. It is installed vertically like an air valve, joins the model, shows on the isometric, and the events are re-run.</p>
  <h3 style="margin:10px 0 4px">Current model</h3>${mitDlgRows(cur)}
  ${bad.length ? `<div class="banner err">${bad.length} event(s) fail.${worst ? ` The lowest pressure is on <b>${esc(worst.id)}</b> (${(worst.pmin / 9.81).toFixed(1)} m), a candidate place for an anti-surge air valve.` : ''} Surge pressures above the rating are usually handled at the pump discharge (relief valve or vessel).</div>` : '<div class="banner ok">Every event passes with the devices in the model.</div>'}
  <h3 style="margin:10px 0 4px">Choose a device to insert</h3>
  <div class="mitpick">${btn('relief_valve', 'Spring-loaded relief valve', 'Limits high surge pressure. Normally on the pump discharge, between the check valve and the isolation valve.')}${btn('air_valve', 'Anti-surge air valve', 'Admits air at low pressure and vents it slowly. Place at high points and where the pressure goes lowest.')}${btn('bladder_vessel', 'Bladder vessel', 'Absorbs and returns water as the pressure changes. Normally at the pump discharge.')}</div>
  ${man.length ? `<p class="small">Inserted by you: ${man.map(e => `<b>${esc(e.id)}</b>`).join(', ')}. Select one and press Delete to remove it.</p>` : ''}`;
  root.innerHTML = `<div class="modal-bg"><div class="modal" style="width:min(940px,96vw);max-width:none;max-height:90vh;overflow:auto" role="dialog" aria-modal="true" aria-label="Add mitigation"><h2>Add mitigation to the P&amp;ID</h2><div>${body}</div><div class="row" style="justify-content:flex-end;margin-top:10px">${has_ ? '<button class="btn" data-mdo="remove">Remove auto-placed devices</button>' : ''}<button class="btn" data-mdo="close">Close</button></div></div></div>`;
  root.querySelectorAll('[data-mdo]').forEach(b => b.onclick = () => {
    const a = b.dataset.mdo;
    if (a === 'close') { root.innerHTML = ''; return; }
    if (a === 'remove') { const n = mitRemoveAll(); MIT.sizing = null; MIT.vsizing = null; touch(); toast(n ? 'Auto-placed devices removed.' : 'Nothing to remove.'); mitDlg(); return; }
    if (a.startsWith('ins:')) { root.innerHTML = ''; insStart(a.slice(4)); }
  });
}

/* ================= manual insertion of the mitigation devices + Delete key ================= */
const INS_NAMES = { tank: 'Storage tank', turkeys_nest: "Turkey's nest", bend: 'Bend', tee: 'T-piece', pump: 'Pump', flowmeter: 'Flowmeter', control_valve: 'Control valve', scour_valve: 'Scour valve', isolation_valve: 'Isolation valve', check_valve: 'Check valve', relief_valve: 'Spring-loaded relief valve', air_valve: 'Anti-surge air valve', bladder_vessel: 'Bladder vessel', cv_prv: 'Pressure reducing valve', cv_psv: 'Pressure sustaining valve', cv_fcv: 'Flow control valve' };
function updateInsBar() {
  const bar = $('#insBar'); if (!bar) return;
  if (view.dtab !== 'pid') view.ins = null;
  bar.hidden = view.dtab !== 'pid'; try { connRender(); } catch (e) { }
  bar.querySelectorAll('[data-ins]').forEach(b => { b.classList.toggle('on', view.ins === b.dataset.ins); b.onclick = () => insStart(view.ins === b.dataset.ins ? null : b.dataset.ins); });
  const st = $('#drStage'); if (st) st.classList.toggle('inserting', !!view.ins);
}
function insStart(type) {
  if (type && view.dtab !== 'pid') { const t = document.querySelector('.dtab[data-d=pid]'); if (t) t.click(); }
  view.ins = type; updateInsBar();
  if (type) { view.conn = false; view.connFrom = null; toast(type === 'tank' || type === 'turkeys_nest' ? `${INS_NAMES[type]}: click an empty spot on the P&ID to place it, then join it with Mark up → Pipeline (Esc to cancel).` : `${INS_NAMES[type]}: now click the pipe on the P&ID where it goes (Esc to cancel).`); }
}
function placeTank(ev) {
  let q = null; try { const sv = $('#drStage').querySelector('svg'), pt = sv.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; q = pt.matrixTransform(sv.getScreenCTM().inverse()); } catch (e) { q = null; }
  const kind = view.ins, e = { id: nextTag('tank'), type: 'tank', tank_kind: kind === 'turkeys_nest' ? 'turkeys_nest' : 'storage_tank', conf: 1, manual: true, confirmed: true };
  S.elements.push(e); touch(); renderDrawing();
  try { const p = computeLayout(view.layoutMode).pos[e.id]; if (p && q) { e.mx = Math.round((q.x - p[0]) / 10) * 10; e.my = Math.round((q.y - p[1]) / 10) * 10; } } catch (x) { console.error(x); }
  view.ins = null; updateInsBar(); touch(); renderDrawing(); select(e.id); connCheck(e.id, 'added'); toast(`${e.id} placed. Join it with Mark up → Pipeline, set its levels in the Item tab, then press Accept changes.`); return true;
}
function insClick(ev) {
  if (!view.ins || view.dtab !== 'pid') return false;
  if (view.ins === 'tank' || view.ins === 'turkeys_nest') return placeTank(ev);
  const g = ev.target.closest('[data-id]'), l = g && S.lines.find(x => x.id === g.dataset.id);
  if (!l) { toast('Click on a pipe (a line) to place the ' + INS_NAMES[view.ins].toLowerCase() + ', or press Esc to cancel.'); return true; }
  let f = .5;
  try {
    const sv = $('#drStage').querySelector('svg'), m = sv.getScreenCTM(), pt = sv.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(m.inverse());
    const r = computeLayout(view.layoutMode).routes[l.id]; let tot = 0, bestD = 1e18, bestS = 0;
    for (let i = 0; i < r.length - 1; i++) {
      const a = r[i], b = r[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, len = Math.sqrt(L2), t = L2 ? Math.max(0, Math.min(1, ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / L2)) : 0, d = Math.hypot(q.x - (a[0] + dx * t), q.y - (a[1] + dy * t));
      if (d < bestD) { bestD = d; bestS = tot + len * t; } tot += len;
    }
    if (tot > 0) f = Math.min(.9, Math.max(.1, bestS / tot));
  } catch (e) { f = .5; }
  insDlg(view.ins, l, f); return true;
}
async function insDlg(type, l, f) {
  if (['isolation_valve', 'check_valve', 'control_valve', 'pump', 'flowmeter', 'scour_valve', 'bend', 'tee'].includes(type)) { const e = type === 'scour_valve' ? addBranchOnLine(l.id, type, f) : addInline(l.id, type, f); touch(); renderDrawing(); if (e) { select(e.id); try { connCheck(e.id, 'added'); } catch (x) { console.error(x); } toast(`${e.id} added to ${l.id}. Click another pipe to add another, Esc to stop. Set its data in the Item tab, then press Accept changes.`); } return; }
  if (/^cv_/.test(type)) return vcvInsDlg(type, l, f);
  const mainDn = num(lget(l, 'dn')) || 100, pn = num(lget(l, 'pressure_class')) || 16, nm = INS_NAMES[type];
  const fld = (k, lab, v, unit, hint) => `<div class="fld"><label>${lab}${unit ? ' (' + unit + ')' : ''}</label><input data-mf="${k}" value="${esc(v)}">${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  let body = `<p class="small">On <b class="mono">${esc(l.id)}</b> (${esc(l.from)} → ${esc(l.to)}), about ${Math.round(f * 100)}% along the pipe. A tee is added and the device is installed vertically above the pipe, like an air valve.</p>`;
  if (type === 'relief_valve') {
    const dn = mitDnFor(mainDn * .5, [50, 80, 100, 150, 200]);
    body += fld('dn', 'Valve size DN', dn, 'mm') + fld('set_kpa', 'Set (opening) pressure', Math.round(.9 * pn * 100 / 10) * 10, 'kPa g', 'About 90% of the pipe rating') + fld('relief_dn_mm', 'Relief orifice diameter', 50, 'mm', 'Larger passes more flow: the surge check below tells you if it is enough') + fld('pressure_class', 'Pressure class PN', pn);
  } else if (type === 'air_valve') {
    const dn = num(sysData().av_dn) || mitDnFor(mainDn * .5, [50, 80, 100, 150]);
    body += fld('dn', 'Valve size DN', dn, 'mm', num(sysData().av_dn) ? 'From System information' : '') + fld('air_in_mm', 'Air inflow orifice', Math.round(dn * .8), 'mm', 'Large: lets air in fast when the line drains or the pressure drops') + fld('air_out_mm', 'Air outflow orifice', 10, 'mm', 'Small: lets air out slowly so the water column does not slam') + fld('pressure_class', 'Pressure class PN', pn);
  } else {
    body += fld('vessel_vol_m3', 'Vessel total volume', 2, 'm³', 'Use the Mitigation tab sizing as a guide') + fld('precharge_kpa', 'Gas pre-charge', 300, 'kPa g', 'Normally just under the lowest steady pressure at the vessel') + fld('dn', 'Connection DN', mitDnFor(mainDn * .6, [50, 80, 100, 150, 200]), 'mm') + fld('pressure_class', 'Pressure class PN', pn);
  }
  const r = await modal('Insert ' + nm.toLowerCase(), body, [{ label: 'OK, insert', value: 'ok', pri: true }, { label: 'Cancel', value: 'no' }]);
  if (r.value !== 'ok') return;
  const I = r.inputs, over = { manual: true }; Object.keys(I).forEach(k => { const v = String(I[k]).trim(); if (v !== '' && !isNaN(+v)) over[k] = +v; });
  const e = mitAddBranch(l.id, type, f, over); if (!e) { toast('Could not insert on this line.'); return; }
  delete e.mit; e.manual = true; if (type === 'air_valve') e.style = 'anti_surge'; if (type === 'relief_valve') e.style = 'spring_loaded';
  view.ins = null; MIT.sizing = null; MIT.vsizing = null; touch(); select(e.id); updateInsBar();
  let msg = `${e.id} inserted on ${l.id}. It is now in the model and shows on the isometric.`;
  await withBusy('Re-running the surge events with the new device…', async () => {
    await new Promise(q => setTimeout(q, 30));
    try { const rows = mitAssess(), bad = mitFailing(rows); msg += bad.length ? ` Surge check: ${bad.length} event(s) still fail.` : ' Surge check: every event passes.'; } catch (x) { }
  });
  toast(msg);
}
function delElSmart(id) {
  const e = E(id); if (!e) return false;
  const li = ins(id), lo = outs(id), sn = typeof connSnap === 'function' ? connSnap(id) : null;
  if (li.length === 1 && !lo.length && E(li[0].from) && E(li[0].from).type === 'tee') { mitRemoveEl(e); }   // a branch device: remove it and close up the tee
  else if (li.length === 1 && lo.length === 1) { const a = li[0], b = lo[0]; if (num(a.length_m) > 0 && num(b.length_m) > 0) a.length_m = +(a.length_m + b.length_m).toFixed(1); a.to = b.to; S.lines = S.lines.filter(x => x !== b); S.elements = S.elements.filter(x => x !== e); }   // in-line item: the pipe stays continuous
  else delEl(id);
  if (view.sel === id) view.sel = null; try { if (sn) connRemoved(id, sn); } catch (x) { console.error(x); } return true;
}
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && view.ins) { insStart(null); return; }
  if (ev.key === 'Escape' && view.conn && view.dtab === 'pid') { view.conn = false; view.connFrom = null; toast('Pipeline mode off.'); return; }
  if (ev.key !== 'Delete' && ev.key !== 'Backspace') return;
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const t = ev.target, typing = /^(input|textarea|select)$/i.test(t.tagName || '') || t.isContentEditable;
  if (typing || $('#modalRoot').innerHTML.trim() || !['pid', 'iso'].includes(view.dtab) || !view.sel) return;
  const id = view.sel;
  if (E(id)) { ev.preventDefault(); delElSmart(id); touch(); renderSide(); toast(`${id} deleted (Ctrl+Z brings it back).`); }
  else if (S.lines.some(l => l.id === id)) { ev.preventDefault(); connDelLine(id); view.sel = null; touch(); renderSide(); toast(`Line ${id} deleted (Ctrl+Z brings it back).`); }
});
