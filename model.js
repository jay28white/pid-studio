/* Model, helpers, logic rules, missing-data finder and list builders. Pure functions over the global state S. */

let S = null;
function newState() {
  return {
    project: { name: 'New P&ID', drawing_no: 'PID-001', revision: 'A', site: '' },
    defaults: {}, fluids: {}, sys: {}, elements: [], lines: [],
    custom: {}, unknown: [], aiNotes: [], issued: false, example: false,
  };
}
const num = v => (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v;
const has = v => v !== null && v !== undefined && v !== '';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nice = s => String(s ?? '').replace(/_/g, ' ');

/* Plain-English description of an item, built from its data unless the user typed their own. */
function autoDesc(e) {
  const t = tdef(e), n = nice, a = [];
  const dn = has(e.dn) ? `DN${e.dn} ` : '';
  const tail = [has(e.pressure_class) ? `PN${e.pressure_class}` : '', has(e.body_material) ? n(e.body_material) : '', has(e.actuation) ? n(e.actuation) : ''].filter(Boolean);
  let core;
  switch (e.type) {
    case 'pump': core = `${has(e.subtype) ? n(e.subtype) + ' ' : ''}${has(e.pump_type) ? n(e.pump_type) + ' ' : ''}pump`; a.push(...[has(e.duty_flow_ls) ? fq(e.duty_flow_ls, 1) : '', has(e.duty_head_m) ? `${e.duty_head_m} m head` : '', has(e.drive) ? n(e.drive) : '', has(e.casing_material) ? n(e.casing_material) : ''].filter(Boolean)); break;
    case 'check_valve': core = `${dn}${has(e.style) ? n(e.style) + ' ' : ''}non-return (check) valve`; a.push(...tail); break;
    case 'isolation_valve': core = `${dn}${has(e.style) ? n(e.style) + ' ' : ''}isolation valve`; a.push(...tail); break;
    case 'control_valve': core = `${dn}${has(e.cv_function) ? n(e.cv_function) + ' ' : ''}control valve${typeof vcvLabel === 'function' && vcvLabel(e) ? ' (' + vcvLabel(e) + ')' : ''}`; a.push(...tail, ...(has(e.fail_position) ? [n(e.fail_position)] : [])); break;
    case 'air_valve': core = `${dn}${has(e.style) ? n(e.style) + ' ' : ''}air valve`; a.push(...tail); break;
    case 'bladder_vessel': core = `${has(e.vessel_vol_m3) ? e.vessel_vol_m3 + ' m3 ' : ''}bladder surge vessel`; a.push(...(has(e.precharge_kpa) ? ['pre-charge ' + e.precharge_kpa + ' kPa'] : [])); break;
    case 'relief_valve': core = `${dn}${has(e.style) ? n(e.style) + ' ' : ''}pressure relief valve`; a.push(...tail, ...(has(e.set_kpa) ? ['set ' + e.set_kpa + ' kPa'] : [])); break;
    case 'scour_valve': core = `${dn}${has(e.style) ? n(e.style) + ' ' : ''}scour valve`; a.push(...tail, ...(has(e.discharge_to) ? ['discharges to ' + e.discharge_to] : [])); break;
    case 'flowmeter': core = `${dn}${has(e.meter_type) ? n(e.meter_type) + ' ' : ''}flowmeter`; if (has(e.signal)) a.push(n(e.signal)); break;
    case 'tank': core = `${has(e.volume_kl) ? e.volume_kl + ' kL ' : ''}${has(e.tank_material) ? n(e.tank_material) + ' ' : ''}${tkKind(e) === 'turkeys_nest' ? "turkey's nest" : 'tank'}`; break;
    case 'tee': core = 'T-piece (branch connection)'; break;
    case 'bend': core = '90° bend'; break;
    case 'terminal': core = `${has(e.kind) ? n(e.kind) : 'boundary'} point`; break;
    default: core = t.name;
  }
  const s = [core.trim(), ...a].join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
const descOf = e => has(e.desc) ? String(e.desc) : autoDesc(e);

function tdef(e) { const t = typeof e === 'string' ? e : e.type; return TYPES[t] || (S.custom[t] && { rot: true, req: [], ...S.custom[t] }) || { name: t === 'unknown' ? 'Unconfirmed symbol' : t, prefix: t === 'unknown' ? 'UNK' : 'X', cat: 'custom', rot: true, req: [] }; }
function E(id) { return S.elements.find(e => e.id === id); }
function ins(id) { return S.lines.filter(l => l.to === id); }
function outs(id) { return S.lines.filter(l => l.from === id); }
function ofType(...t) { return S.elements.filter(e => t.includes(e.type)); }
function isInline(e) { return INLINE.has(e.type) || !!(S.custom[e.type] && S.custom[e.type].inline); }
function lget(l, k) { return has(l[k]) ? l[k] : S.defaults[k]; }
function fluidOf(l) { const f = S.fluids[lget(l, 'fluid')]; return f ? { ...(REF.fluidPresets[f.preset] || {}), ...f } : null; }
function matOf(l) { return REF.materials[lget(l, 'material')] || null; }

function nextTag(type) {
  const p = tdef(type).prefix;
  let n = 101;
  while (S.elements.some(e => e.id === `${p}-${n}`)) n++;
  return `${p}-${n}`;
}
function nextLineId() {
  let n = 1;
  while (S.lines.some(l => l.id === 'L-' + String(n).padStart(3, '0'))) n++;
  return 'L-' + String(n).padStart(3, '0');
}

/* walk from `start` (excluded) through in-line items; returns {items, stop} */
function chain(start, forward) {
  const items = [], seen = new Set([start]);
  let cur = start;
  for (;;) {
    const nx = forward ? outs(cur) : ins(cur);
    if (nx.length !== 1) return { items, stop: null };
    const el = E(forward ? nx[0].to : nx[0].from);
    if (!el || seen.has(el.id)) return { items, stop: null };
    if (isInline(el)) { items.push(el); seen.add(el.id); cur = el.id; }
    else return { items, stop: el };
  }
}
const types = els => els.map(e => e.type);

/* ---------------- hydraulics (first pass) ---------------- */
function velocity(q, id) { if (!q || !id) return null; const a = Math.PI * (id / 1000) ** 2 / 4; return (q / 1000) / a; }
function suggestDN(q, lo = 1.0, hi = 2.0) { return STD_DN.filter(d => { const v = velocity(q, d); return v >= lo && v <= hi; }); }
function hwLoss(q, id, c) { if (!q || !id || !c) return null; return 10.67 * 1000 * Math.pow(q / 1000, 1.852) / (Math.pow(c, 1.852) * Math.pow(id / 1000, 4.87)); }

/* ---------------- choices & missing data ---------------- */
function choicesFor(attr, el) {
  const d = ATTRS[attr] || {}; let c = d.choices;
  if (c === 'fluids') return Object.keys(S.fluids);
  if (c === 'materials') return Object.keys(REF.materials);
  if (c === 'bodyMat') return REF.bodyMaterials;
  if (c === 'subtypes') return (el && tdef(el).subtypes) || [];
  if (c === 'styles') return (el && tdef(el).styles) || [];
  if (c === 'vendors') { const vc = el && tdef(el).vc; return (vc && REF.vendors[vc]) || []; }
  return c || [];
}
function hint(scope, owner, attr) {
  if (attr === 'dn' && scope === 'line') { const q = num(lget(owner, 'flow_ls')); if (q) { const s = suggestDN(q, ...REF.criteria.vTarget); if (s.length) return ` Suggest DN${s.join(' / ')} for ${fq(q)}.`; } }
  if (attr === 'dn' && scope === 'element') { const i = ins(owner.id)[0]; if (i && has(lget(i, 'dn'))) return ` Connected line is DN${lget(i, 'dn')}.`; }
  return '';
}
function missingItems() {
  const items = [];
  S.elements.forEach(e => (tdef(e).req || []).forEach(a => { if (!has(e[a])) items.push({ target: e.id, scope: 'element', attr: a, prompt: (ATTRS[a]?.prompt || a) + hint('element', e, a) }); }));
  S.lines.forEach(l => LINE_REQ.forEach(a => { if (!has(lget(l, a))) items.push({ target: l.id, scope: 'line', attr: a, prompt: (ATTRS[a]?.prompt || a) + hint('line', l, a) }); }));
  return items;
}

/* ---------------- logic rules ---------------- */
const ORDER = { ERROR: 0, WARN: 1, QUESTION: 2 };
function F(sev, rule, target, msg, ids) {
  const list = ids || String(target).split(',').map(s => s.trim()).filter(Boolean);
  let label = target;
  if (list.length > 3) { msg += ` (applies to: ${list.join(', ')})`; label = `${list.length} lines`; }
  return { sev, rule, target: label, msg, ids: list };
}

function runRules() {
  const out = [];
  const crit = REF.criteria;
  // ---- two lines joining the same pair of items (in either direction): the flow splits between them, and one is often drawn backwards
  { const seenPair = {}; S.lines.forEach(l => { const k = [l.from, l.to].sort().join('|'); (seenPair[k] = seenPair[k] || []).push(l); });
    Object.keys(seenPair).forEach(k => { const ls = seenPair[k]; if (ls.length > 1) { const ids = ls.map(l => l.id), [a, b] = k.split('|'), opp = ls.some(l => l.from !== ls[0].from); out.push(F('WARN', 'PARALLEL-LINES', ids, `${ids.join(' and ')} both join ${a} and ${b}${opp ? ' (one is drawn the opposite way, so the solver shows it as reverse flow)' : ''}: the flow splits between them, so each carries about half the flow and velocity. If one is a duplicate, delete it; if they are genuinely parallel pipes, ignore this.`)); } }); }
  // ---- a check valve fed straight from a tee with no isolation valve: nothing stops the tank flowing back if it leaks or sticks
  S.elements.filter(e => e.type === 'check_valve').forEach(e => { const i = ins(e.id); if (i.length !== 1) return; const up = E(i[0].from); if (!up || up.type !== 'tee') return; let x = e, end = null, guard = 0; while (x && guard++ < 12) { const o = outs(x.id)[0]; if (!o) break; x = E(o.to); if (x && x.type === 'tank') { end = x; break; } if (x && !['isolation_valve', 'control_valve', 'flowmeter', 'bend', 'check_valve'].includes(x.type)) break; }
    if (end) out.push(F('WARN', 'BACKFLOW-IV', [e.id, up.id, i[0].id], `${e.id} is fed directly from ${up.id} with no isolation valve between them. Insert an isolation valve (use "Insert IV" on the Water balance tab, or Mark up > add in-line on line ${i[0].id}) so it can be closed to stop ${end.id} discharging back into the system when that branch is not in use.`)); });
  // ---- structure
  S.elements.forEach(e => {
    const i = ins(e.id), o = outs(e.id), n = i.length + o.length, t = e.type;
    if (t === 'tee' && n !== 3) out.push(F('ERROR', 'TEE-3', e.id, `T-piece ${e.id} has ${n} connections; a tee needs exactly 3.`));
    if (t === 'bend' && (i.length !== 1 || o.length !== 1)) out.push(F('ERROR', 'BEND-2', e.id, `Bend ${e.id} needs one inlet and one outlet (has ${i.length} in / ${o.length} out).`));
    if (isInline(e) && t !== 'bend' && (i.length !== 1 || o.length !== 1)) out.push(F('ERROR', 'INLINE-2', e.id, `${e.id} is an in-line item: needs one inlet and one outlet line (has ${i.length} in / ${o.length} out).`));
    if (!o.length && !['tank', 'terminal', 'air_valve', 'relief_valve', 'bladder_vessel'].includes(t)) out.push(F('WARN', 'DEAD-END', e.id, `Flow ends at ${e.id} (${tdef(e).name}). Add a terminal/tank or confirm it is a deliberate dead end.`));
    if (!i.length && !['pump', 'tank', 'terminal'].includes(t)) out.push(F('WARN', 'NO-SOURCE', e.id, `Nothing feeds ${e.id} (${tdef(e).name}). Check the line direction or add a source.`));
    if (t === 'pump' && e.subtype !== 'bore' && !i.length) out.push(F('ERROR', 'PUMP-SUCTION', e.id, `${e.id} has no suction source (only a bore pump may sit at the source).`));
    if (t === 'tank') out.push(F('QUESTION', 'TANK-DESIGN', e.id, `${e.id}: define inlet arrangement, outlet, overflow, vent, drain/scour, level instrument and any valve pit. None are drawn yet.`));
  });
  ofType('unknown').forEach(e => out.push(F('ERROR', 'UNCONFIRMED', e.id, `${e.id} is a symbol the AI could not identify. Confirm what it is in the Symbols tab before issuing.`)));
  S.lines.forEach(l => { [l.from, l.to].forEach(x => { if (!E(x)) out.push(F('ERROR', 'STRUCT', l.id, `${l.id} connects to unknown element '${x}'.`)); }); });
  // connectivity
  if (S.elements.length > 1) {
    const adj = {}; S.elements.forEach(e => adj[e.id] = new Set());
    S.lines.forEach(l => { if (adj[l.from] && adj[l.to]) { adj[l.from].add(l.to); adj[l.to].add(l.from); } });
    const seen = new Set(), st = [S.elements[0].id];
    while (st.length) { const x = st.pop(); if (seen.has(x)) continue; seen.add(x); adj[x].forEach(y => st.push(y)); }
    S.elements.filter(e => !seen.has(e.id)).forEach(e => out.push(F('WARN', 'ISLAND', e.id, `${e.id} is not connected to the rest of the drawing.`)));
  }
  // ---- pumps
  ofType('pump').forEach(p => {
    const fw = chain(p.id, true), ft = types(fw.items);
    if (!ft.includes('check_valve')) out.push(F('ERROR', 'PUMP-NRV', p.id, `No check (non-return) valve on the discharge of ${p.id} before the first tee/termination.`));
    else {
      const ci = ft.indexOf('check_valve');
      if (ft.slice(0, ci).includes('isolation_valve')) out.push(F('WARN', 'PUMP-ORDER', p.id, `Isolation valve sits between ${p.id} and its check valve. Usual order: pump → NRV → isolation valve.`));
      if (!ft.slice(ci + 1).includes('isolation_valve')) out.push(F('WARN', 'PUMP-ISO', p.id, `No isolation valve downstream of the check valve on ${p.id}.`));
    }
    if (p.subtype !== 'bore' && ins(p.id).length) {
      const bt = types(chain(p.id, false).items);
      if (!bt.includes('isolation_valve')) out.push(F('WARN', 'PUMP-SUC-ISO', p.id, `No isolation valve on the suction of ${p.id}.`));
      if (bt.includes('check_valve')) out.push(F('WARN', 'PUMP-SUC-NRV', p.id, `Check valve on the suction side of ${p.id}: confirm this is a deliberate foot-valve arrangement.`));
    }
    const o = outs(p.id)[0];
    if (o) {
      const fl = fluidOf(o) || {}, head = num(p.duty_head_m), dp = num(lget(o, 'design_pressure_kpag'));
      if (head && dp !== null) { const kpa = head * (fl.sg || 1) * 9.81; if (dp < kpa) out.push(F('ERROR', 'PUMP-PRESSURE', p.id, `${p.id} duty head ${head} m ≈ ${kpa.toFixed(0)} kPa but discharge line ${o.id} design pressure is ${dp} kPa. Shut-off head and suction pressure are higher still.`)); }
      const q = num(p.duty_flow_ls), lf = num(lget(o, 'flow_ls'));
      if (q && lf !== null && Math.abs(q - lf) > 0.02 * q) out.push(F('WARN', 'PUMP-FLOW', p.id, `${p.id} duty flow ${fq(q)} differs from line ${o.id} flow ${fq(lf)}.`));
    }
    out.push(F('QUESTION', 'PUMP-SURGE', p.id, `${p.id}: has pump-trip surge / water hammer been assessed? Long WA conveyance lines with NRVs often need surge vessels, slow-closing NRVs or anti-slam air valves.`));
    out.push(F('QUESTION', 'PUMP-STBY', p.id, `${p.id}: is a standby unit required? Consider the consequence of losing the water supply (dust suppression, process, camp).`));
    if (p.subtype === 'bore') out.push(F('QUESTION', 'BORE', p.id, `${p.id} (bore): confirm bore yield/draw-down, dry-run / low-level protection, where the NRV sits (column vs surface), wellhead pressure gauge and sample point.`));
  });
  // ---- valves / instruments
  ofType('control_valve').forEach(e => {
    if (!types(chain(e.id, false).items).includes('isolation_valve')) out.push(F('WARN', 'CV-ISO-UP', e.id, `No isolation valve upstream of control valve ${e.id}.`));
    if (!types(chain(e.id, true).items).includes('isolation_valve')) out.push(F('WARN', 'CV-ISO-DN', e.id, `No isolation valve downstream of control valve ${e.id}.`));
    out.push(F('QUESTION', 'CV-BYPASS', e.id, `${e.id}: is a bypass needed so the process can run while the valve is serviced? Also check cavitation/noise at minimum and maximum flow and the pressure tapping points.`));
  });
  ofType('flowmeter').forEach(e => {
    if (!types(chain(e.id, false).items).includes('isolation_valve') && !types(chain(e.id, true).items).includes('isolation_valve')) out.push(F('WARN', 'FT-ISO', e.id, `${e.id} has no isolation valve either side. How will it be removed or verified?`));
    out.push(F('QUESTION', 'FT-LAYOUT', e.id, `${e.id}: confirm the pipe is always full at the meter (not at a high point or free-discharge), required straight lengths up/downstream, and earthing for the meter type.`));
  });
  ofType('air_valve').forEach(e => {
    const b = chain(e.id, false);
    if (types(b.items).includes('isolation_valve')) out.push(F('QUESTION', 'AV-ISO', e.id, `${e.id}: the air valve symbol already includes its own isolating valve, so the separate isolation valve under it is probably a duplicate. Remove it, or confirm a second valve is intended.`));
    if (!b.stop || b.stop.type !== 'tee') out.push(F('WARN', 'AV-TEE', e.id, `Air valve ${e.id} should branch from the main line via a tee/tapping.`));
    out.push(F('QUESTION', 'AV-LOC', e.id, `${e.id}: confirm it sits at a high point or grade change (give chainage and elevation), the style needed (air release / large-orifice / triple-function) and any anti-slam or vacuum-protection need.`));
  });
  ofType('scour_valve').forEach(e => {
    const b = chain(e.id, false), f = chain(e.id, true);
    if (!b.stop || b.stop.type !== 'tee') out.push(F('WARN', 'SV-TEE', e.id, `Scour valve ${e.id} should branch from the main line via a tee at a low point.`));
    if (!f.stop || !['terminal', 'tank'].includes(f.stop.type)) out.push(F('WARN', 'SV-DISCH', e.id, `Scour ${e.id} does not discharge to a drawn terminal or sump.`));
    out.push(F('QUESTION', 'SV-LOC', e.id, `${e.id}: confirm it sits at a low point (chainage/elevation), the discharge location, erosion/energy dissipation and, for saline or hypersaline water, containment and environmental approval.`));
  });
  ofType('relief_valve').forEach(e => {
    const b = chain(e.id, false);
    if (!b.stop || b.stop.type !== 'tee') out.push(F('WARN', 'PRV-TEE', e.id, `Relief valve ${e.id} should branch from the main line via a tee, between the check valve and the isolation valve.`));
    out.push(F('QUESTION', 'PRV-SET', e.id, `${e.id}: confirm the set pressure (just below the pipe/flange rating), the discharge point and capacity, and that the surge study shows it opening on pump trip. It is modelled in the transient cases only.`));
  });
  sysChecks(out, F);
  ofType('bladder_vessel').forEach(e => out.push(F('QUESTION', 'BV-CHECK', e.id, `${e.id}: confirm the vessel volume, gas pre-charge, bladder material and the supplier's maximum working pressure. Sized by the surge model in the Mitigation tab (draft).`)));
  ofType('check_valve').forEach(e => out.push(F('QUESTION', 'NRV-SLAM', e.id, `${e.id}: confirm the check valve style suits the surge case (non-slam types for pump trip) and any minimum-flow chatter risk.`)));
  // ---- sizes
  S.elements.forEach(e => {
    const i = ins(e.id), o = outs(e.id);
    if (['pump', 'tank', 'terminal', 'air_valve', 'scour_valve', 'relief_valve', 'bladder_vessel'].includes(e.type)) return;
    if (e.type === 'tee' && i.length === 1) {
      const run = num(lget(i[0], 'dn'));
      o.forEach(l => { const d = num(lget(l, 'dn')); if (run && d && d > run) out.push(F('WARN', 'TEE-BRANCH', e.id, `Branch ${l.id} (DN${d}) is larger than the inlet ${i[0].id} (DN${run}) at tee ${e.id}.`)); });
      return;
    }
    if (i.length === 1 && o.length === 1) {
      const a = num(lget(i[0], 'dn')), b = num(lget(o[0], 'dn')), ed = num(e.dn);
      if (a && b && a !== b) out.push(F('WARN', 'REDUCER', e.id, `Line size changes DN${a} → DN${b} at ${e.id} (${tdef(e).name}) with no reducer drawn. Add a reducer/expander or confirm the size.`));
      if (ed && ['check_valve', 'isolation_valve', 'control_valve', 'flowmeter'].includes(e.type))
        [[i[0], 'inlet'], [o[0], 'outlet']].forEach(([l, side]) => { const d = num(lget(l, 'dn')); if (d && d !== ed) out.push(F('WARN', 'VALVE-SIZE', e.id, `${e.id} is DN${ed} but its ${side} line ${l.id} is DN${d}. Reducer needed or wrong size.`)); });
    }
  });
  // ---- flow balance
  S.elements.forEach(e => {
    if (['pump', 'tank', 'terminal', 'air_valve', 'relief_valve', 'bladder_vessel'].includes(e.type)) return;
    const i = ins(e.id), o = outs(e.id); if (!i.length || !o.length) return;
    const fi = i.map(l => num(lget(l, 'flow_ls'))), fo = o.map(l => num(lget(l, 'flow_ls')));
    if ([...fi, ...fo].some(v => v === null)) return;
    const si = fi.reduce((a, b) => a + b, 0), so = fo.reduce((a, b) => a + b, 0);
    if (Math.abs(si - so) > crit.flowTol * Math.max(si, 1e-9)) out.push(F('WARN', 'FLOW-BAL', e.id, `Flow does not balance at ${e.id}: in ${fq(si)} vs out ${fq(so)}.`));
  });
  // ---- lines
  const above = [], buried = [], uv = [], temp = [];
  S.lines.forEach(l => {
    const fl = fluidOf(l), mat = matOf(l), mname = lget(l, 'material');
    if (has(mname) && !mat) out.push(F('WARN', 'MAT-UNKNOWN', l.id, `Material '${mname}' is not in the reference table.`));
    if (fl && mat && has(fl.salinity)) {
      const cls = mat.sal[REF.salIndex[fl.salinity]];
      if (cls === 'poor') out.push(F('ERROR', 'MAT-SALINE', l.id, `${mname} is a poor choice for ${fl.salinity} water (${fl.name}). Consider PE100, GRP, lined steel or duplex/super-duplex.`));
      else if (cls === 'caution') out.push(F('WARN', 'MAT-SALINE', l.id, `${mname} in ${fl.salinity} water needs confirmation of lining/coating, pitting resistance and joint materials.`));
    }
    const pn = num(lget(l, 'pressure_class')), dp = num(lget(l, 'design_pressure_kpag')), op = num(lget(l, 'op_pressure_kpag'));
    if (pn && dp !== null && dp > pn * 100) out.push(F('ERROR', 'PN-LOW', l.id, `Design pressure ${dp} kPa exceeds the PN${pn} rating (${pn * 100} kPa) before any temperature derating.`));
    if (dp !== null && op !== null && dp < op) out.push(F('ERROR', 'DP-LT-OP', l.id, `Design pressure ${dp} kPa is below operating pressure ${op} kPa.`));
    const dt = num(lget(l, 'design_temp_c')), inst = lget(l, 'installation');
    if (mat && dt !== null && dt > mat.derate) temp.push(l.id);
    if (inst === 'above_ground') {
      above.push(l.id);
      if (dt !== null && dt < REF.climate.ambientMax) out.push(F('WARN', 'TEMP-AMBIENT', l.id, `Design temperature ${dt} °C is below the WA summer maximum used here (${REF.climate.ambientMax} °C). Pipe in direct sun can exceed ambient.`));
      if (mat && mat.uv && !l.uv_protection) uv.push(l.id);
    }
    if (inst === 'buried' && mat && ['steel', 'iron'].includes(mat.kind)) buried.push(l.id);
    const dn = num(l.id_mm) || num(lget(l, 'dn')), q = num(lget(l, 'flow_ls')), v = velocity(q, dn);
    if (v) {
      if (v > crit.vMax) out.push(F('WARN', 'VEL-HIGH', l.id, `Velocity ${v.toFixed(2)} m/s in DN${dn} exceeds ${crit.vMax} m/s (erosion, surge, noise). Suggested DN: ${suggestDN(q, ...crit.vTarget).join(' / ') || 'n/a'}.`));
      else if (v < crit.vMin) out.push(F('WARN', 'VEL-LOW', l.id, `Velocity ${v.toFixed(2)} m/s in DN${dn} is below ${crit.vMin} m/s (air entrainment, settling, poor meter accuracy).`));
    }
  });
  if (temp.length) out.push(F('QUESTION', 'TEMP-DERATE', temp.join(', '), `Design temperature is above the material's derating threshold. Apply the manufacturer's pressure derating and confirm PN still holds.`));
  if (uv.length) out.push(F('WARN', 'UV', uv.join(', '), `UV-sensitive pipe (e.g. PVC) above ground. Specify UV-resistant coating/cover or change material.`));
  if (above.length) {
    out.push(F('QUESTION', 'THERMAL', above.join(', '), `Above-ground lines in WA sun: allow for thermal expansion (anchors, guides, expansion joints / snaking) and thermal relief for any section that can be blocked in between closed valves.`));
    out.push(F('QUESTION', 'FLOOD', above.join(', '), `Any creek/floodway crossings or cyclone exposure on these lines? Washout protection, supports and flood level for instruments.`));
  }
  if (buried.length) out.push(F('QUESTION', 'SOIL', buried.join(', '), `Buried steel/iron: soil resistivity, saline/acid-sulfate ground, external coating and cathodic protection requirement?`));
  // ---- data completeness
  const by = {};
  missingItems().forEach(it => (by[it.target] = by[it.target] || []).push(it.attr));
  Object.entries(by).forEach(([t, a]) => out.push(F('QUESTION', 'DATA', t, `Missing data: ${a.map(x => ATTRS[x]?.label || x).join(', ')}`)));

  // ---- drawing rules: in-line valves/instruments, no valve on a bend, fewest bends, never more bends than the sketch
  try {
    const L = computeLayout(typeof view !== 'undefined' ? view.layoutMode : 'sketch'), st = L.stats;
    st.onBend.forEach(id => out.push(F('ERROR', 'VALVE-ON-BEND', id, `${id} sits on a bend in the sketch (the pipe turns at the symbol). Valves and instruments must be in-line on a straight run. The drawing keeps ${id} straight and moves the turn clear of it: add a bend symbol on the sketch before or after ${id}.`)));
    st.multi.forEach(id => out.push(F('ERROR', 'NOT-INLINE', id, `${id} has more than one inlet or outlet. Valves, instruments and pumps must be in-line with one pipe in and one out: add a tee and branch from that.`)));
    st.flatBend.forEach(id => out.push(F('WARN', 'BEND-FLAT', id, `Bend ${id} does not change the pipe direction, so it is not needed. Remove it to reduce bends.`)));
    st.dogleg.forEach(x => out.push(F('QUESTION', 'BEND-JOG', x.split(' > ')[0], `Bends ${x} follow each other directly (a dog-leg). Can the pipe run straight, or be moved in line, to save bends?`, x.split(' > '))));
    if (L.mode === 'sketch' && st.sketch !== null && st.total > st.sketch) out.push(F('ERROR', 'BEND-COUNT', 'drawing', `The drawing has ${st.total} bends but the hand sketch has only ${st.sketch}. Rule: never more bends than the sketch. Check the sketch positions of the items around the extra corners (turns drawn at the pipe ends, ${st.implied} implied).`, []));
  } catch (err) { /* layout not available */ }
  return out.sort((a, b) => ORDER[a.sev] - ORDER[b.sev] || String(a.target).localeCompare(String(b.target)) || a.rule.localeCompare(b.rule));
}

/* ---------------- lists ---------------- */
function openCounts() { const c = {}; missingItems().forEach(i => c[i.target] = (c[i.target] || 0) + 1); return c; }
const numish = x => (x !== '' && !isNaN(+x)) ? +x : x;
function buildLists() {
  const oc = openCounts();
  const L = {};
  const firstLine = id => (outs(id)[0] || ins(id)[0] || null);
  L.equipment = { head: ['Tag', 'Description', 'Equipment', 'Sub-type', 'Type', 'Fluid', 'Duty flow (' + fL() + ')', 'Duty head (m)', 'Drive', 'Power (kW)', 'Standby', 'Material', 'Volume (kL)', 'Vendor', 'Model', 'Open items'], rows: [] };
  S.elements.filter(e => tdef(e).cat === 'equipment' || tdef(e).cat === 'custom').forEach(e => {
    const ln = firstLine(e.id), fl = ln && fluidOf(ln);
    L.equipment.rows.push([e.id, descOf(e), tdef(e).name, e.subtype ?? '', e.pump_type ?? '', fl ? fl.name : '', (has(e.duty_flow_ls) ? +fr(e.duty_flow_ls, 3) : ''), e.duty_head_m ?? '', e.drive ?? '', e.power_kw ?? '', e.standby ?? '', e.casing_material ?? e.tank_material ?? '', e.volume_kl ?? '', e.vendor ?? '', e.model ?? '', oc[e.id] || 0]);
  });
  L.valves = { head: ['Tag', 'Description', 'Valve type', 'Style / function', 'DN', 'PN', 'Body material', 'Actuation', 'Fail position', 'Line', 'Fluid', 'Location (from > to)', 'Discharge to', 'Vendor', 'Model', 'Open items'], rows: [] };
  S.elements.filter(e => VALVES.has(e.type)).forEach(e => {
    const i = ins(e.id), o = outs(e.id), ln = i[0] || o[0], fl = ln && fluidOf(ln);
    L.valves.rows.push([e.id, descOf(e), tdef(e).name, e.style ?? e.cv_function ?? '', e.dn ?? '', e.pressure_class ?? '', e.body_material ?? '', e.actuation ?? '', e.fail_position ?? '', ln ? ln.id : '', fl ? fl.name : '', `${i[0] ? i[0].from : '-'} > ${o[0] ? o[0].to : '-'}`, e.discharge_to ?? '', e.vendor ?? '', e.model ?? '', oc[e.id] || 0]);
  });
  L.valves.rows.sort((a, b) => String(a[2]).localeCompare(b[2]) || String(a[0]).localeCompare(b[0]));
  L.instruments = { head: ['Tag', 'Description', 'Instrument', 'Type', 'DN', 'Signal', 'Line', 'Fluid', 'Vendor', 'Model', 'Open items'], rows: [] };
  ofType('flowmeter').forEach(e => { const i = ins(e.id)[0], fl = i && fluidOf(i); L.instruments.rows.push([e.id, descOf(e), 'Flowmeter', e.meter_type ?? '', e.dn ?? '', e.signal ?? '', i ? i.id : '', fl ? fl.name : '', e.vendor ?? '', e.model ?? '', oc[e.id] || 0]); });
  L.lines = { head: ['Line', 'From', 'To', 'Fluid', 'DN', 'Material', 'PN', 'Installation', 'Length (m)', 'Flow (' + fL() + ')', 'Velocity (m/s)', 'HW loss (m/km, indicative)', 'Op P (kPa g)', 'Design P (kPa g)', 'Design T (°C)', 'Differs from System information default', 'Open items'], rows: [] };
  S.lines.forEach(l => {
    const fl = fluidOf(l), mat = matOf(l), dn = num(l.id_mm) || num(lget(l, 'dn')), q = num(lget(l, 'flow_ls')), v = velocity(q, dn), hl = hwLoss(q, dn, mat && mat.hw);
    L.lines.rows.push([l.id, l.from, l.to, fl ? fl.name : '', lget(l, 'dn') ?? '', lget(l, 'material') ?? '', lget(l, 'pressure_class') ?? '', lget(l, 'installation') ?? '', lget(l, 'length_m') ?? '', (q !== null && q !== undefined ? +fr(q, 3) : ''), v ? +v.toFixed(2) : '', hl ? +hl.toFixed(1) : '', lget(l, 'op_pressure_kpag') ?? '', lget(l, 'design_pressure_kpag') ?? '', lget(l, 'design_temp_c') ?? '', (typeof lineOvr === 'function' ? lineOvr(l).map(a => a + ' = ' + l[a] + ' (default ' + S.defaults[a] + ')').join('; ') : ''), oc[l.id] || 0]);
  });
  // ---- MTO
  const pipe = {};
  S.lines.forEach(l => { const k = [lget(l, 'material') ?? '?', lget(l, 'dn') ?? '?', lget(l, 'pressure_class') ?? '?', lget(l, 'installation') ?? '?'].join('|'); pipe[k] = (pipe[k] || 0) + (num(lget(l, 'length_m')) || 0); });
  const mto = [];
  mto.push({ title: 'A. PIPE (from line list)', head: ['Material', 'DN', 'PN', 'Installation', 'Net length (m)', 'Incl. wastage (m)'], pipe: true,
    rows: Object.entries(pipe).sort().map(([k, v]) => [...k.split('|').map(numish), v, +(v * (1 + REF.criteria.wastage)).toFixed(1)]) });
  const bends = {}, tees = {}, red = {};
  ofType('bend').forEach(e => { const i = ins(e.id)[0]; const k = `${e.dn ?? (i ? lget(i, 'dn') : '?') ?? '?'}|${e.angle ?? 90}`; bends[k] = (bends[k] || 0) + 1; });
  ofType('tee').forEach(e => { const i = ins(e.id)[0], o = outs(e.id); const run = i ? lget(i, 'dn') : '?', br = e.dn_branch ?? (o.length ? lget(o[o.length - 1], 'dn') : '?'); const k = `${run ?? '?'} x ${br ?? '?'}`; tees[k] = (tees[k] || 0) + 1; });
  S.elements.forEach(e => {
    if (['pump', 'tank', 'terminal', 'tee', 'air_valve', 'scour_valve', 'relief_valve', 'bladder_vessel'].includes(e.type)) return;
    const i = ins(e.id), o = outs(e.id); if (i.length !== 1 || o.length !== 1) return;
    const a = num(lget(i[0], 'dn')), b = num(lget(o[0], 'dn')), ed = num(e.dn);
    if (ed && e.type !== 'bend') [i[0], o[0]].forEach(l => { const d = num(lget(l, 'dn')); if (d && d !== ed) { const k = `${Math.max(d, ed)} x ${Math.min(d, ed)}`; red[k] = (red[k] || 0) + 1; } });
    else if (a && b && a !== b) { const k = `${Math.max(a, b)} x ${Math.min(a, b)}`; red[k] = (red[k] || 0) + 1; }
  });
  mto.push({ title: 'B. FITTINGS (derived from drawing)', head: ['Item', 'Size (DN)', 'Qty'], rows: [
    ...Object.entries(bends).map(([k, q]) => [`Bend ${k.split('|')[1]}°`, k.split('|')[0], q]),
    ...Object.entries(tees).map(([k, q]) => ['Tee (run x branch)', k, q]),
    ...Object.entries(red).map(([k, q]) => ['Reducer (large x small)', k, q])] });
  const vt = {};
  S.elements.filter(e => VALVES.has(e.type)).forEach(e => { const k = [tdef(e).name, e.style ?? e.cv_function ?? '', e.dn ?? '', e.pressure_class ?? '', e.body_material ?? ''].join('|'); vt[k] = (vt[k] || 0) + 1; });
  mto.push({ title: 'C. VALVES (summary; see Valve list)', head: ['Valve', 'Style / function', 'DN', 'PN', 'Body material', 'Qty'], rows: Object.entries(vt).sort().map(([k, q]) => [...k.split('|').map(numish), q]) });
  const jt = {};
  S.elements.filter(e => ['check_valve', 'isolation_valve', 'control_valve', 'flowmeter', 'scour_valve'].includes(e.type) && e.dn).forEach(e => jt[e.dn] = (jt[e.dn] || 0) + 2);
  ofType('pump').filter(p => p.subtype !== 'bore').forEach(p => [...ins(p.id), ...outs(p.id)].forEach(l => { const d = lget(l, 'dn'); if (d) jt[d] = (jt[d] || 0) + 1; }));
  mto.push({ title: 'D. FLANGED JOINTS (assumption: 2 per in-line valve/meter, 1 per non-bore pump port)', head: ['DN', 'Flange pairs', 'Gaskets', 'Bolt sets'], rows: Object.entries(jt).sort((a, b) => a[0] - b[0]).map(([d, q]) => [d, q, q, q]) });
  mto.push({ title: 'E. INSTRUMENTS', head: ['Tag', 'Type', 'DN'], rows: ofType('flowmeter').map(e => [e.id, e.meter_type ?? '', e.dn ?? '']) });
  L.mto = mto;
  return L;
}

/* ---------------- xlsx export (SheetJS) ---------------- */
function buildWorkbook(findings, aiNotes) {
  const L = buildLists(), wb = XLSX.utils.book_new();
  const P = S.project;
  const sum = [[P.name], ['Drawing no.', P.drawing_no], ['Revision', P.revision], ['Site', P.site], ['Status', stampMain() + (S.issued ? ' - ISSUED FOR REVIEW' : '') + ' - NOT FOR CONSTRUCTION'],
    ['Elements', S.elements.length], ['Lines', S.lines.length], ['Errors', findings.filter(f => f.sev === 'ERROR').length], ['Warnings', findings.filter(f => f.sev === 'WARN').length],
    ['Questions', findings.filter(f => f.sev === 'QUESTION').length], ['Open data items', missingItems().length],
    ['Note', 'Generated from a hand-drawn P&ID. Starter defaults must be verified by the responsible engineer.']];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sum), 'Summary');
  const add = (name, o) => { const ws = XLSX.utils.aoa_to_sheet([o.head, ...o.rows]); ws['!cols'] = o.head.map((h, i) => ({ wch: Math.min(48, Math.max(String(h).length, ...o.rows.map(r => String(r[i] ?? '').length)) + 2) })); XLSX.utils.book_append_sheet(wb, ws, name); };
  add('Equipment List', L.equipment); add('Valve List', L.valves); add('Instrument List', L.instruments); add('Line List', L.lines);
  const rows = [['Pipe wastage factor', REF.criteria.wastage, '(input)'], []];
  let pipeStart = -1;
  L.mto.forEach(sec => {
    rows.push([sec.title]); rows.push(sec.head);
    if (sec.pipe) pipeStart = rows.length;
    sec.rows.forEach(r => rows.push(r)); rows.push([]);
  });
  const ws = XLSX.utils.aoa_to_sheet(rows);
  const pipeRows = L.mto[0].rows.length;
  for (let k = 0; k < pipeRows; k++) { const r = pipeStart + k + 1; ws['F' + r] = { t: 'n', f: `ROUND(E${r}*(1+$B$1),1)`, v: rows[pipeStart + k][5] }; }
  ws['!cols'] = [{ wch: 34 }, { wch: 22 }, { wch: 12 }, { wch: 16 }, { wch: 16 }, { wch: 18 }];
  XLSX.utils.book_append_sheet(wb, ws, 'MTO');
  const fr = [['Severity', 'Rule', 'Target', 'Finding / question'], ...findings.map(f => [f.sev, f.rule, f.target, f.msg])];
  const w2 = XLSX.utils.aoa_to_sheet(fr); w2['!cols'] = [{ wch: 10 }, { wch: 14 }, { wch: 16 }, { wch: 120 }]; XLSX.utils.book_append_sheet(wb, w2, 'Review Findings');
  if (aiNotes && aiNotes.length) {
    const w3 = XLSX.utils.aoa_to_sheet([['Severity', 'Target', 'Observation', 'Suggestion'], ...aiNotes.map(n => [n.severity, n.target, n.message, n.suggestion || ''])]);
    w3['!cols'] = [{ wch: 10 }, { wch: 16 }, { wch: 80 }, { wch: 80 }]; XLSX.utils.book_append_sheet(wb, w3, 'AI Suggestions');
  }
  const oi = [['Target', 'Attribute', 'Question', 'Answer'], ...missingItems().map(i => [i.target, i.attr, i.prompt, ''])];
  const w4 = XLSX.utils.aoa_to_sheet(oi); w4['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 80 }, { wch: 30 }]; XLSX.utils.book_append_sheet(wb, w4, 'Open Items');
  return wb;
}

/* tank geometry for level visuals and hydraulics. Heights in m above the tank floor. */
function tankGeom(e, role) {
  /* Levels are metres above the tank floor. If the floor RL is given and the levels look like RLs (all at or above the floor,
     e.g. floor 100, levels 102 / 103 / 108), they are converted to heights above the floor. */
  const base0 = num(e.base_elev_m) ?? num(e.elev_m) ?? 0, mx = num(e.max_level_m), mn = num(e.min_level_m), it = num(e.init_level_m);
  const asRL = base0 > 20 && mx !== null && mx > base0 && (mn === null || mn >= base0) && (it === null || it >= base0), off = asRL ? base0 : 0;
  const mxA = mx !== null ? mx - off : null, mnA = mn !== null ? mn - off : null, itA = it !== null ? it - off : null;
  const H = mxA ? Math.max(mxA, 0.5) : 6, minL = mnA ?? Math.min(0.5, H * .2);
  const vol = num(e.volume_kl) || 300, A = vol / H;
  const init = itA ?? (role === 'src' ? H * .9 : role === 'dst' ? H * .15 : H * .5);
  return { H, maxL: H, minL, A, init: Math.max(0, Math.min(H, init)), base: num(e.base_elev_m) ?? num(e.elev_m) ?? 0 };
}
