/* Diagram logic (build 10p): a flow-regime review of the P&ID.
   Reads the drawn network, finds every route a pump can take to a tank / turkey's nest / delivery point, checks the pump can
   actually drive each route, finds diversion (bypass) points and spells out the switching logic, reviews the valves against their
   function (isolation, check, pressure sustaining, flow control) and flags choke points. Unknowns become questions; the answers
   are saved with the project and feed the review. Screening level, steady state, fluid and pipes from the model. */
const LG = { sel: '' };
function lgData() { if (!S.logic) S.logic = {}; if (!S.logic.ans) S.logic.ans = {}; return S.logic; }
const lgAns = (k, d = '') => { const a = lgData().ans[k]; return a === undefined || a === '' ? d : a; };
const lgIsSink = e => e && (e.type === 'tank' || e.type === 'terminal');
const lgSinkKind = e => e.type === 'tank' ? (tkKind(e) === 'turkeys_nest' ? "turkey's nest" : 'storage tank') : (e.kind === 'drain' ? 'drain' : 'delivery point');
const lgIsStore = e => e && (e.type === 'tank' || (e.type === 'terminal' && e.kind !== 'drain' && e.kind !== 'atmosphere'));
const lgM = (v, d = 1) => (+v).toFixed(d);

/* ---------- network helpers ---------- */
function lgSuct(net, pump) {
  const o = net.elems[pump.id]; if (o && o.sump !== undefined) return o.sump;
  const up = (id, d) => { if (d > 8) return null; for (const l of ins(id)) { const e = E(l.from); if (!e) continue; if (e.type === 'tank') return net.elems[e.id].head; const r = up(e.id, d + 1); if (r !== null) return r; } return null; };
  const r = up(pump.id, 0); return r !== null ? r : elevOf(pump);
}
function lgLoss(net, els, lns, Q) {   // Q in m3/s; els = elements along the route (first = start), lns = the lines between them
  const items = []; let hf = 0, hm = 0, vmax = 0;
  lns.forEach((l, i) => {
    const p = net.pipes.find(x => x.id === l.id); if (!p) return; const V = Q / p.A, Re = Math.max(1, V * p.D / p.nu), f = Q > 0 ? colebrook(Re, p.eps / p.D) : 0, h = f * p.L / p.D * V * V / (2 * G);
    hf += h; vmax = Math.max(vmax, V); items.push({ id: l.id, kind: 'line', dn: p.dn, V, loss: h, L: p.L, z1: p.z1, z2: p.z2, rating: p.ratingKPa });
    const el = els[i + 1]; if (el && !lgIsSink(el) && el.type !== 'pump') { const o = net.elems[el.id], K = o && o.K !== undefined ? o.K : (el.type === 'tee' ? .5 : el.type === 'bend' ? .3 : 0), m = K * V * V / (2 * G); hm += m; if (K) items.push({ id: el.id, kind: 'fit', type: el.type, dn: num(el.dn) || p.dn, V, loss: m, K, e: el }); }
  });
  return { hf, hm, vmax, items, tot: hf + hm };
}
function lgPumpHead(net, rt, Q) {   // total pump head at total flow Q (m3/s)
  const pu = net.elems[rt.pump.id], ser = rt.els.slice(1, -1).filter(e => e.type === 'pump').map(e => net.elems[e.id]);
  return Math.max(0, pu.Hs - pu.kp * (Q / rt.n) ** 2) + ser.reduce((a, s) => a + Math.max(0, s.Hs - s.kp * Q * Q), 0);
}
function lgRouteCalc(net, rt) {
  const pu = net.elems[rt.pump.id], hs = lgSuct(net, rt.pump), sk = net.elems[rt.sink.id], hsink = sk.geom ? sk.geom.base + sk.geom.maxL : sk.head;
  const psv = rt.els.find(e => e.type === 'control_valve' && e.cv_function === 'pressure_sustaining'), fcv = rt.els.find(e => e.type === 'control_valve' && e.cv_function === 'flow_control');
  const pi = psv ? rt.els.indexOf(psv) : -1, hold = psv && num(psv.cv_set) !== null ? elevOf(psv) + num(psv.cv_set) : null;
  const req = Q => { const L = lgLoss(net, rt.els, rt.lines, Q); let r = hsink - hs + L.tot; if (hold !== null) { const U = lgLoss(net, rt.els.slice(0, pi + 1), rt.lines.slice(0, pi), Q); r = Math.max(r, hold - hs + U.tot); } return r; };
  const f = Q => lgPumpHead(net, rt, Q) - req(Q); let Q = 0, none = f(0) <= 0;
  if (!none) { let lo = 0, hi = rt.n * Math.sqrt(pu.Hs / pu.kp) * 1.02; for (let i = 0; i < 60; i++) { const m = .5 * (lo + hi); if (f(m) > 0) lo = m; else hi = m; } Q = .5 * (lo + hi); }
  let capped = false; if (fcv && num(fcv.cv_set_flow) > 0 && Q > num(fcv.cv_set_flow) / 1000) { Q = num(fcv.cv_set_flow) / 1000; capped = true; }
  const L = lgLoss(net, rt.els, rt.lines, Q), Hp = lgPumpHead(net, rt, Q), prof = []; let hgl = hs + Hp, minP = { p: 1e9, id: '' };
  rt.lines.forEach((l, i) => { const it = L.items.filter(x => x.id === l.id || (rt.els[i + 1] && x.id === rt.els[i + 1].id)); const p = net.pipes.find(x => x.id === l.id); if (!p) return; const lf = it.find(x => x.kind === 'line'), fit = it.find(x => x.kind === 'fit');
    hgl -= lf ? lf.loss : 0; const el = rt.els[i + 1], z = p.z2, pr = hgl - z; prof.push({ id: el.id, z, hgl, p: pr }); if (pr < minP.p && !lgIsSink(el)) minP = { p: pr, id: el.id, z }; hgl -= fit ? fit.loss : 0; });
  const zmax = Math.max(...rt.els.map(e => elevOf(e))), sg = 1;
  let dead = 0, deadAt = ''; rt.lines.forEach(l => { const p = net.pipes.find(x => x.id === l.id); if (!p || !p.ratingKPa) return; const pr = (hs + pu.Hs - Math.min(p.z1, p.z2)) * 9.81 * sg; if (pr > p.ratingKPa && pr - p.ratingKPa > dead) { dead = pr - p.ratingKPa; deadAt = l.id; } });
  const Qd = pu.Qd, perPump = Q / rt.n, pct = Qd > 0 ? perPump / Qd * 100 : 0;
  const choke = L.items.map(x => ({ ...x, share: L.tot > 0 ? x.loss / L.tot * 100 : 0 }));
  return { hs, hsink, hstat: hsink - hs, Q: Q * 1000, Hp, perPump: perPump * 1000, pct, none, capped, psv, fcv, hold, L, prof, minP, zmax, dead, deadAt, choke, Qd: Qd * 1000, Hd: pu.Hd, Hs: pu.Hs, nowHead: sk.head };
}

/* ---------- routes: every way a pump can reach a sink ---------- */
function lgRawRoutes() {
  const raw = [], isDrain = e => e.type === 'terminal' && (e.kind === 'drain' || e.kind === 'atmosphere');
  S.elements.filter(e => e.type === 'pump').forEach(p => {
    const walk = (id, els, lns, seen) => outs(id).forEach(l => { const nx = E(l.to); if (!nx || seen.has(nx.id)) return; const e2 = els.concat([nx]), l2 = lns.concat([l]); if (lgIsSink(nx)) { if (!isDrain(nx)) raw.push({ pump: p, els: e2, lines: l2, sink: nx }); } else walk(nx.id, e2, l2, new Set([...seen, nx.id])); });
    walk(p.id, [p], [], new Set([p.id]));
  });
  return raw;
}
function lgRoutes(net) {
  const raw = lgRawRoutes();
  const groups = new Map();   // pumps sharing a manifold give the same route: keep one, count the pumps
  raw.forEach(r => { let j = r.els.findIndex((e, i) => i > 0 && ins(e.id).length >= 2); const key = r.sink.id + '|' + r.els.slice(j > 0 ? j : 1).map(e => e.id).join(','); if (!groups.has(key)) { r.key = key; r.pumps = [r.pump]; groups.set(key, r); } else groups.get(key).pumps.push(r.pump); });
  const out = [...groups.values()]; out.forEach(r => { r.n = Math.max(1, r.pumps.filter(p => net.elems[p.id] && net.elems[p.id].run).length || r.pumps.length); });
  return out;
}
const lgValves = r => r.els.filter(e => ['isolation_valve', 'check_valve', 'control_valve', 'scour_valve'].includes(e.type));
function lgPath(r) { return r.els.map(e => e.id).join(' → '); }


/* ---------- pathways: every pump combination on every route variant ---------- */
const lgIsBore = e => /bore|submers/i.test((e.subtype || '') + ' ' + (e.pump_type || ''));
const lgGroupOf = p => lgIsBore(p) ? 'bores' : p.id;
function lgVerdict(c) { return c.none ? ['#c62828', 'Pump cannot deliver', 'fail'] : c.pct > 120 ? ['#d97706', 'Pump runs out', 'warn'] : c.pct < 70 ? ['#d97706', 'Pump heavily throttled', 'warn'] : ['#17794a', 'Pump can drive it', 'pass']; }
function lgPaths(net, dutyId) {
  const raw = lgRawRoutes(), bk = new Map();
  raw.forEach(r => { let j = -1; r.els.forEach((e, i) => { if (i > 0 && i < r.els.length - 1 && ins(e.id).length >= 2) j = i; }); const tail = r.els.slice(j > 0 ? j : 1).map(e => e.id).join(','), k = lgGroupOf(r.pump) + '|' + r.sink.id + '|' + tail; if (!bk.has(k)) bk.set(k, { group: lgGroupOf(r.pump), sink: r.sink, raws: new Map() }); const b = bk.get(k); if (!b.raws.has(r.pump.id)) b.raws.set(r.pump.id, r); });
  const out = [];
  bk.forEach((b, k) => {
    const pumps = [...b.raws.keys()].map(id => E(id)), n = pumps.length, subs = [];
    if (n <= 5) for (let m = 1; m < (1 << n); m++) subs.push(pumps.filter((_, i) => m & (1 << i))); else { pumps.forEach(p => subs.push([p])); subs.push(pumps); }
    subs.sort((a, c) => a.length - c.length);
    subs.forEach(S0 => { const r0 = b.raws.get(S0[0].id), rt = { pump: S0[0], pumps: S0, n: S0.length, els: r0.els, lines: r0.lines, sink: b.sink, raws: S0.map(p => b.raws.get(p.id)), group: b.group, key: k };
      rt.c = lgRouteCalc(net, rt); rt.v = lgVerdict(rt.c); rt.kind = b.group !== 'bores' ? (lgIsStore(b.sink) && E(S0[0].id) ? 'Transfer pump (bores off)' : 'Pump') : (b.sink.id === dutyId ? 'Primary feed' : 'Secondary / by-pass feed');
      const via = r0.els.filter(e => e.type === 'control_valve' || e.type === 'isolation_valve').slice(-1)[0]; rt.via = via ? via.id : ''; rt.label = `${S0.map(p => p.id).join(' + ')} to ${b.sink.id}${via ? ' via ' + via.id : ''}`; out.push(rt); });
  });
  out.sort((a, c) => (a.kind === 'Primary feed' ? 0 : a.kind === 'Secondary / by-pass feed' ? 1 : 2) - (c.kind === 'Primary feed' ? 0 : c.kind === 'Secondary / by-pass feed' ? 1 : 2) || a.sink.id.localeCompare(c.sink.id) || (a.via || '').localeCompare(c.via || '') || a.n - c.n);
  out.forEach((r, i) => { r.no = i + 1; }); return out;
}
/* things the diagram is missing, drawn brown */
function lgSuggest(R) {
  const sg = [], add = (kind, id, text, topic) => { if (!sg.some(x => x.id === id && x.text === text)) sg.push({ kind, id, text, topic }); };
  R.pumps.forEach(p => { const o = outs(p.id)[0]; const hasNRV = (function w(id, d) { if (d > 4) return false; return outs(id).some(l => { const e = E(l.to); return e && (e.type === 'check_valve' || (!['tee', 'tank', 'terminal'].includes(e.type) && w(e.id, d + 1))); }); })(p.id, 0);
    if (!hasNRV && o) add('line', o.id, `Add a check valve on the discharge of ${p.id}.`, 'Pump protection'); });
  R.splits.forEach(sp => sp.branches.forEach(b => { if (!b.first && b.lines[0]) add('line', b.lines[0].id, `Add an isolating or control valve at the start of the branch from ${sp.tee.id} to ${b.sink.id}, so it can be shut or opened.`, 'Diversion'); }));
  const bores = R.paths.filter(x => x.group === 'bores'), reach = new Set(bores.map(x => x.sink.id));
  if (bores.length) R.stores.forEach(st => { if (reach.has(st.id) || !ins(st.id).length) return; const last = bores[0].els.filter(e => e.type === 'tee').slice(-1)[0], c = bores[0].els.filter(e => e.type === 'control_valve').slice(-1)[0];
    add('el', st.id, `The bore pumps cannot reach ${st.id} on the drawing. To feed it when ${bores[0].sink.id} is full, draw a by-pass from ${last ? last.id : 'the bore header'} (upstream of ${c ? c.id : 'the inlet'}) to ${st.id}, with an isolating valve at the tee and an inlet valve at ${st.id}.`, 'By-pass'); if (last) add('el', last.id, `Tee for the by-pass to ${st.id}.`, 'By-pass'); });
  R.routes.forEach(r => { const c = r.c; if (!c.none && c.minP.p < 5 && !c.psv && r.lines.length) add('line', r.lines[r.lines.length - 1].id, `Add a pressure sustaining valve near ${r.sink.id}: the line only keeps ${lgM(c.minP.p, 1)} m of pressure at ${c.minP.id} and may not stay full.`, 'Valve selection'); });
  return sg;
}
function lgPaint(R, pw) {
  const P = { lines: {}, els: {}, badge: {}, notes: [] }, GRN = '#16a34a', RED = '#f28b82', BRN = '#8b5a2b', GRY = '#9aa3b5';
  if (pw) {
    const onL = new Set(), onE = new Set(); pw.raws.forEach(r => { r.lines.forEach(l => onL.add(l.id)); r.els.forEach(e => onE.add(e.id)); });
    onL.forEach(id => { P.lines[id] = GRN; });
    onE.forEach(id => { const e = E(id); if (!e) return; P.els[id] = GRN; if (e.type === 'pump') P.badge[id] = 'RUN'; else if (['isolation_valve', 'control_valve'].includes(e.type)) P.badge[id] = 'OPEN'; else if (e.type === 'check_valve') P.badge[id] = 'OPEN'; });
    const redLine = id => { if (!onL.has(id)) P.lines[id] = RED; }, shut = new Set();
    const walkOff = (l, depth) => { redLine(l.id); let cur = E(l.to), g = 0; const seen = new Set(); while (cur && g++ < 25 && !seen.has(cur.id) && !onE.has(cur.id)) { seen.add(cur.id); if (!shut.size || true) { if (['isolation_valve', 'control_valve'].includes(cur.type) && !P.badge[cur.id]) { P.els[cur.id] = RED; P.badge[cur.id] = 'CLOSED'; shut.add(cur.id); return; } } if (lgIsSink(cur)) return; const nx = outs(cur.id); if (!nx.length) return; if (nx.length > 1) { nx.forEach(l2 => walkOff(l2, depth + 1)); return; } redLine(nx[0].id); cur = E(nx[0].to); } };
    onE.forEach(id => { const e = E(id); if (!e || lgIsSink(e) && id === pw.sink.id) return; outs(id).forEach(l => { if (!onL.has(l.id)) walkOff(l, 0); }); });
    // pumps of the same group not in this pathway: stopped, their branch up to the manifold is shut off
    R.pumps.forEach(p => { if (onE.has(p.id)) return; if (lgGroupOf(p) !== pw.group && !onE.has(p.id)) { const r = lgRawRoutes().find(x => x.pump.id === p.id); if (!r) return; P.els[p.id] = GRY; P.badge[p.id] = 'OFF'; return; }
      const r = lgRawRoutes().find(x => x.pump.id === p.id); P.els[p.id] = RED; P.badge[p.id] = 'STOPPED'; if (r) for (let i = 0; i < r.lines.length; i++) { if (onE.has(r.els[i + 1].id)) break; if (!onL.has(r.lines[i].id)) P.lines[r.lines[i].id] = RED; const e2 = r.els[i + 1]; if (e2 && e2.type === 'check_valve') { P.els[e2.id] = RED; P.badge[e2.id] = 'SHUT'; } } });
  }
  R.sug.forEach(x => { if (x.kind === 'line') { P.lines[x.id] = BRN; P.notes.push({ line: x.id, text: 'ADD' }); } else P.els[x.id] = P.els[x.id] === GRN ? GRN : BRN; if (x.kind === 'el' && !P.badge[x.id]) P.badge[x.id] = 'ADD'; });
  return P;
}
const LGP = { i: 0 };

/* network-solver result for one pathway: same solver as the Hydraulics tab, with that pathway's pumps on and its closed valves shut */
const LGS = {};
function lgSolve(R, pw) {
  const P = lgPaint(R, pw), key = pw.no + '|' + JSON.stringify([S.elements.length, S.lines.length, S.defaults, HYD.p.off, S.elements.map(e => e.state || '')]) + JSON.stringify(S.elements.filter(e => e.type === 'pump').map(e => [e.duty_flow_ls, e.duty_head_m, e.shutoff_head_m, e.speed_pct]));
  if (LGS[key]) return LGS[key];
  const save = { off: Object.assign({}, HYD.p.off), last: HYD.last }, st0 = {}; let out;
  try {
    S.elements.filter(e => e.type === 'pump').forEach(e => { HYD.p.off[e.id] = !pw.pumps.some(p => p.id === e.id); });
    S.elements.forEach(e => { if (P.badge[e.id] === 'CLOSED' && (e.type === 'isolation_valve' || e.type === 'control_valve')) { st0[e.id] = e.state; e.state = 'closed'; }
      else if ((e.type === 'isolation_valve' || e.type === 'control_valve') && e.state === 'closed' && P.els[e.id] === '#16a34a') { st0[e.id] = e.state; delete e.state; } });   // a normally-closed valve that this pathway uses is opened for the solve
    const r = hydRun('steady'), st = r.steady, pq = st.elems.filter(e => e.el.type === 'pump' && e.el.run).map(e => ({ id: e.id, Q: Math.max(0, e.Q) })), tp = st.pipes.filter(q => Math.abs(q.Q) > 1e-4);
    const net = r.net; let pmax = 0, util = 0, pmin = 1e9, vmax = 0; tp.forEach(q => { const pp = net.pipes.find(x => x.id === q.id); const pm = Math.max(q.pS, q.pT); pmax = Math.max(pmax, pm); pmin = Math.min(pmin, q.pS, q.pT); if (pp && pp.ratingKPa) util = Math.max(util, pm / pp.ratingKPa); vmax = Math.max(vmax, Math.abs(q.V)); });
    const lines = {}; st.pipes.forEach(q => { const ln = S.lines.find(z => z.id === q.id); let s2 = 'none'; try { s2 = hydResStat(q, null, ln, REF.criteria.vMax, true); } catch (e2) { } lines[q.id] = { Q: q.Q, V: q.V, pS: q.pS, pT: q.pT, rating: q.p.ratingKPa, st: s2 }; });
    const els = {}; st.elems.forEach(x => { els[x.id] = x.Q; });
    out = { Q: pq.reduce((a, x) => a + x.Q, 0), pumps: pq, pmax, pmin: pmin === 1e9 ? 0 : pmin, util, vmax, lines, els };
  } catch (e) { out = { err: e.message }; }
  finally { HYD.p.off = save.off; HYD.last = save.last; Object.keys(st0).forEach(id => { const e = E(id); if (st0[id] === undefined) delete e.state; else e.state = st0[id]; }); }
  LGS[key] = out; return out;
}
function lgSolveTxt(R, pw) {
  const o = lgSolve(R, pw); if (o.err) return '<span class="hint">not solved</span>';
  const f = v => fr(v, 1); return `<b>${f(o.Q)}</b> ${fL()} <span class="hint">(${o.pumps.map(x => x.id + ' ' + f(x.Q)).join(', ')})</span><br><span class="hint">max ${Math.round(o.pmax)} kPa = <b style="color:${o.util > 1 ? '#c62828' : o.util > .8 ? '#b45309' : '#15803d'}">${Math.round(o.util * 100)}%</b> of rating, min ${Math.round(o.pmin)} kPa, ${o.vmax.toFixed(2)} m/s</span>`;
}
function lgPathTable(R) {
  if (!R.paths.length) return '<p class="muted small">No complete pathway from a pump to a tank or delivery point is drawn yet.</p>';
  const rows = R.paths.map(r => { const c = r.c, v = r.v; return `<tr class="${r.no - 1 === LGP.i ? 'sel' : ''}"><td>${r.no}</td><td><b>${esc(r.pumps.map(p => p.id).join(' + '))}</b></td><td>${esc(r.sink.id)} <span class="hint">${esc(lgSinkKind(r.sink))}</span></td><td>${esc(r.via || '-')}</td><td>${esc(r.kind)}</td><td class="n">${c.none ? '-' : fr(c.Q, 1)}</td><td class="n">${c.none ? '-' : lgM(c.Hp, 0)}</td><td class="n">${c.none ? '-' : lgM(c.pct, 0) + '%'}</td><td><span class="lgv" style="background:${v[0]};margin:0">${v[1]}</span></td><td class="small">${lgSolveTxt(R, r)}</td><td><button class="btn sm" style="width:auto" data-lgp="${r.no - 1}">Show on P&amp;ID</button></td></tr>`; }).join('');
  return `<div class="tw"><table class="t lgpt"><thead><tr><th>#</th><th>Pumps running</th><th>Destination</th><th>Via</th><th>Duty</th><th>${fL()}</th><th>Pump head m</th><th>% of duty per pump</th><th>Result</th><th>Network solver: flow and pressure</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><p class="muted small">Bore pumps may run together (every combination is listed). Other pumps run on their own, because they take over when the bores are off.</p>`;
}

/* ---------- list of things the drawing can step through: every pathway, or the start-up sequence ---------- */
function lgSeq(R) {
  const bores = R.paths.filter(x => x.group === 'bores'); if (!bores.length) return [];
  const prim = bores.filter(x => x.kind === 'Primary feed'); if (!prim.length) return [];
  const key0 = prim[0].key, same = prim.filter(x => x.key === key0), ids = [...new Set(same.flatMap(x => x.pumps.map(p => p.id)))].sort();
  const steps = [];
  for (let k = 1; k <= ids.length; k++) { const want = ids.slice(0, k).join(','), p = same.find(x => x.pumps.map(q => q.id).sort().join(',') === want); if (p) steps.push({ path: p, k, kind: 'start', title: `Step ${steps.length + 1}: ${k === 1 ? ids[0] + ' starts' : ids[k - 1] + ' starts and joins ' + ids.slice(0, k - 1).join(' + ')}` }); }
  const sec = bores.filter(x => x.key !== key0 && x.pumps.length === ids.length).sort((a, b) => (a.via || '').localeCompare(b.via || ''))[0], pr = same.find(x => x.pumps.length === ids.length) || same[same.length - 1];
  if (sec && pr) { const vv = r => r.els.filter(e => ['isolation_valve', 'control_valve'].includes(e.type)).map(e => e.id), a = vv(pr), b = vv(sec), closes = a.filter(x => !b.includes(x)), opens = b.filter(x => !a.includes(x));
    steps.push({ path: sec, kind: 'change', closes, opens, title: `Step ${steps.length + 1}: changeover to ${sec.sink.id}: ${opens.join(', ') || 'by-pass'} opens, ${closes.join(', ') || 'duty valve'} closes`, from: pr, to: sec }); }
  return steps;
}
function lgList(R) {
  if (LGP.mode === 'seq') { if (!R.seq) R.seq = lgSeq(R); if (R.seq.length) return R.seq; LGP.mode = 'scn'; }
  return R.paths.map(p => ({ path: p, kind: 'scn', title: `${p.no}. ${p.label} (${p.kind}): ${p.v[1]}` }));
}
const lgHd = kpa => (kpa / 9.81);
const lgQe = (so, id) => { const u = ins(id)[0]; return u && so.lines && so.lines[u.id] ? Math.abs(so.lines[u.id].Q) : 0; };
function lgStepText(R, st) {
  const pw = st.path, so = lgSolve(R, pw); if (!so || so.err) return '';
  const o = [], psv = S.elements.find(e => e.type === 'control_valve' && e.cv_function === 'pressure_sustaining' && pw.els.some(x => x.id === e.id));
  const nrvs = S.elements.filter(e => e.type === 'check_valve'), nOpen = nrvs.filter(e => lgQe(so, e.id) > .05), nShut = nrvs.filter(e => !(lgQe(so, e.id) > .05));
  if (st.kind === 'start') {
    const pid = pw.pumps[pw.pumps.length - 1].id;
    if (st.k === 1) o.push(`<b>${pid}</b> starts against closed check valves on the idle pumps (${nShut.map(e => esc(e.id)).join(', ') || 'none'}). They stay <b style="color:#b91c1c">CLOSED</b>, so the line pressure is held and the water is pushed through ${psv ? esc(psv.id) : 'the line'} to ${esc(pw.sink.id)}.`);
    else o.push(`<b>${pid}</b> starts. Its check valve opens once the pump discharge pressure passes the pressure already in the line from ${pw.pumps.slice(0, -1).map(p => esc(p.id)).join(' + ')}; it then joins that flow at the manifold. ${nShut.length ? `Still closed: ${nShut.map(e => esc(e.id)).join(', ')}.` : 'Every pump check valve is now open.'}`);
    o.push(`Running: ${pw.pumps.map(p => esc(p.id)).join(' + ')} delivering <b>${fr(so.Q, 1)} ${fL()}</b>.`);
    if (psv) { const up = ins(psv.id)[0], u = up && so.lines[up.id], set = num(psv.cv_set), h = u ? lgHd(u.pT) : null; if (h !== null) o.push(`${esc(psv.id)} (pressure sustaining): upstream ${h.toFixed(1)} m${set !== null ? ` against its set point of ${set} m: ${h >= set ? '<b style="color:#15803d">it opens and passes the flow</b>' : '<b style="color:#b91c1c">it holds shut/throttles until the line reaches the set point</b>'}` : ' (no set point entered: add one on the valve)'}.`); }
  } else {
    const th = S.lgTrig === undefined ? 3 : S.lgTrig, cl = st.closes.join(', '), op = st.opens.join(', ');
    o.push(`<b>Changeover trigger:</b> when the pressure at the delivery falls to <input type="number" step="0.5" min="0" value="${th}" data-lgtrig style="width:64px"> m, <b>${esc(op || 'the by-pass valve')}</b> (normally closed) <b style="color:#15803d">opens</b> and <b>${esc(cl || 'the duty valve')}</b> <b style="color:#b91c1c">closes</b> (open the new route first, then close the old one).`);
    o.push(`All pumps keep running: <b>${fr(so.Q, 1)} ${fL()}</b> now goes to <b>${esc(pw.sink.id)}</b> via ${esc(op || 'the by-pass')}.`);
  }
  return o.map(x => `<div style="margin:3px 0">${x}</div>`).join('');
}


/* one label for a line: flow, velocity, pressure, head, and the reason when something is outside the acceptable range */
function lgRows(id, x, ratio) {
  ratio = ratio === undefined ? 1 : ratio; const Q = x.Q * ratio, V = x.V * ratio, RC = { ok: '#16a34a', amb: '#d97706', bad: '#dc2626', none: '#6b7280' };
  const st = hydResStat({ Q, V, pS: x.pS, pT: x.pT, p: { ratingKPa: x.rating } }, null, null, REF.criteria.vMax, true);
  const rows = [[`${id}  ${fr(Math.abs(Q), 1)} ${fL()}`, RC[st.q]], [`${Math.abs(V).toFixed(2)} m/s`, RC[st.v]], [`${hydFmt(x.pS)} → ${hydFmt(x.pT)} kPa`, RC[st.p]], [`head ${(x.pS / 9.81).toFixed(1)} → ${(x.pT / 9.81).toFixed(1)} m`, RC[st.p]]];
  if (st.why.length) rows.push(['⚠ ' + st.why[0], st.w === 'bad' ? RC.bad : RC.amb]);
  rows.worst = RC[st.w]; return rows;
}

/* node read-outs: every T-piece, bend and control valve shows the pressure, head, flows and velocities that meet there */
function lgNodeLabels(lineOf) {
  const out = {}, RC = { ok: '#16a34a', amb: '#d97706', bad: '#dc2626', none: '#475569' }, pk = v => v === null || v === undefined ? '–' : hydFmt(v), hd = v => v === null || v === undefined ? '–' : (v / 9.81).toFixed(1);
  S.elements.forEach(e => { if (!['tee', 'bend', 'control_valve'].includes(e.type)) return;
    const pick = ls => ls.map(l => [l, lineOf(l.id)]).filter(x => x[1] && Math.abs(x[1].Q) >= 0.05), li = pick(ins(e.id)), lo = pick(outs(e.id)); if (!li.length && !lo.length) return;
    const pIn = li.length ? li[0][1].pT : null, pOut = lo.length ? lo[0][1].pS : null, p = pIn !== null ? pIn : pOut, rat = (li[0] || lo[0])[1].rating, qs = a => a.map(x => fr(Math.abs(x[1].Q), 1)).join(' + ') || '0', vs = a => a.map(x => Math.abs(x[1].V).toFixed(2)).join(' / ') || '0';
    const pc = p !== null && (p < 0 || (has(rat) && p > rat)) ? RC.bad : p !== null && has(rat) && p > rat * HRES.pAmb ? RC.amb : RC.ok; let rows;
    if (e.type === 'control_valve') { const q = li.length ? li[0][1].Q : lo[0][1].Q; rows = [[`${e.id} ${e.cv_function === 'pressure_sustaining' ? '(PSV)' : '(control valve)'}`, '#0f172a'], [`up ${pk(pIn)} kPa · ${hd(pIn)} m`, pc], [`down ${pk(pOut)} kPa · ${hd(pOut)} m`, pc], [`ΔP ${pIn !== null && pOut !== null ? hydFmt(pIn - pOut) : '–'} kPa · ${fr(Math.abs(q), 1)} ${fL()}`, '#0f172a']]; }
    else rows = [[`${e.id} ${e.type === 'tee' ? '(T-piece)' : '(bend)'} node`, '#0f172a'], [`P ${pk(p)} kPa · head ${hd(p)} m`, pc], [`in ${qs(li)} → out ${qs(lo)} ${fL()}`, '#0f172a'], [`V in ${vs(li)} · out ${vs(lo)} m/s`, '#0f172a']];
    rows.worst = pc; out[e.id] = rows; });
  return out;
}
/* ---------- Manual mode: switch any pump on or off and open or close any valve on the 2D view, then run ---------- */
const LGM = { off: null, closed: {}, res: null, Z: { z: 0 } };
const lgManValves = () => S.elements.filter(e => ['isolation_valve', 'control_valve', 'scour_valve'].includes(e.type));
function lgManInitState() { if (LGM.off) return; LGM.off = {}; S.elements.filter(e => e.type === 'pump').forEach(p => { LGM.off[p.id] = true; }); LGM.closed = {}; lgManValves().forEach(v => { if (v.state === 'closed') LGM.closed[v.id] = true; }); }
function lgManRun() {
  lgManInitState(); const save = { off: Object.assign({}, HYD.p.off), last: HYD.last }, st0 = {}; let out;
  try {
    S.elements.filter(e => e.type === 'pump').forEach(e => { HYD.p.off[e.id] = !!LGM.off[e.id]; });
    lgManValves().forEach(v => { st0[v.id] = v.state; if (LGM.closed[v.id]) v.state = 'closed'; else delete v.state; });
    const r = hydRun('steady'), st = r.steady, lines = {}; st.pipes.forEach(q => { const ln = S.lines.find(z => z.id === q.id); let s2 = {}; try { s2 = hydResStat(q, null, ln, REF.criteria.vMax, true); } catch (e2) { } lines[q.id] = { Q: q.Q, V: q.V, pS: q.pS, pT: q.pT, rating: q.p.ratingKPa, st: s2 }; });
    const pumps = st.elems.filter(e => e.el.type === 'pump' && e.el.run).map(e => ({ id: e.id, Q: Math.max(0, e.Q) }));
    out = { lines, pumps, Q: pumps.reduce((a, x) => a + x.Q, 0), findings: r.findings.filter(f => f.sev === 'ERROR').length };
  } catch (e) { out = { err: e.message }; }
  finally { HYD.p.off = save.off; HYD.last = save.last; Object.keys(st0).forEach(id => { const e = E(id); if (st0[id] === undefined) delete e.state; else e.state = st0[id]; }); }
  LGM.res = out; return out;
}
function lgManHTML(R) {
  lgManInitState(); const pumps = S.elements.filter(e => e.type === 'pump'), r = LGM.res;
  const chips = `<span class="chips"><button class="chip" data-lgp="m:scn">All scenarios</button><button class="chip" data-lgp="m:seq">Start-up sequence</button><button class="chip on" data-lgp="m:man">Manual: switch pumps and valves</button></span>`;
  return `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">${chips}</div>
  <div class="lg3cap" style="display:block;border-left:4px solid #2563eb;padding:6px 10px;margin:6px 0"><b>Manual mode (this view only).</b> Click a pump button or a pump / valve on the drawing to switch it ON / OFF or OPEN / CLOSED, then press <b>Run simulation</b>. Nothing here changes the P&amp;ID or the other tabs.</div>
  <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">${pumps.map(p => `<button class="btn sm ${LGM.off[p.id] ? '' : 'pri'}" data-lgman="p:${esc(p.id)}" style="min-width:92px">${esc(p.id)}: ${LGM.off[p.id] ? 'OFF' : 'ON'}</button>`).join('')}
    <button class="btn sm" data-lgman="allon">All pumps ON</button><button class="btn sm" data-lgman="alloff">All OFF</button><button class="btn sm" data-lgman="reset">Reset valves</button><button class="btn pri sm" data-lgman="run" style="font-weight:700">&#9654; Run simulation</button></div>
  <div class="lg3cap"><span id="lgManMsg">${!r ? '<span class="hint">Set the pumps and valves, then press Run simulation.</span>' : r.err ? `<b style="color:#b91c1c">Not solved: ${esc(r.err)}</b>` : r.stale ? '<b style="color:#b45309">States changed: press Run simulation to update the flows and pressures.</b>' : `<b>${fr(r.Q, 1)} ${fL()}</b> total from ${r.pumps.map(x => esc(x.id) + ' ' + fr(x.Q, 1)).join(', ') || 'no pump running'}`}</span></div>
  <div class="lgkey"><span><i style="background:#16a34a"></i>&#10003; ON / OPEN</span><span><i style="background:#f28b82"></i>&#10005; OFF / CLOSED</span><span>Labels: flow, velocity, pressure, head</span></div>
  <div class="row" style="gap:4px;margin:4px 0"><button class="btn sm" data-lgz="out">&minus;</button><button class="btn sm" data-lgz="fit">Fit</button><button class="btn sm" data-lgz="in">+</button>${isoRotHTML()}<span class="hint">Wheel zooms, drag moves, click a pump or valve to switch it.</span></div>
  <div class="lgpid" id="lgPid" style="overflow:auto;height:68vh;cursor:grab;background:#fff;border:1px solid #cbd5e1;border-radius:8px"></div>`;
}
function lgManDraw(host) {
  const r = LGM.res, GRN = '#16a34a', RED = '#f28b82', paint = { lines: {}, els: {}, badge: {} }, plabels = {}, RC = { ok: '#16a34a', amb: '#d97706', bad: '#dc2626', none: '#6b7280' };
  S.elements.filter(e => e.type === 'pump').forEach(p => { paint.els[p.id] = LGM.off[p.id] ? RED : GRN; paint.badge[p.id] = LGM.off[p.id] ? 'OFF' : 'ON'; });
  lgManValves().forEach(v => { paint.els[v.id] = LGM.closed[v.id] ? RED : GRN; paint.badge[v.id] = LGM.closed[v.id] ? 'CLOSED' : 'OPEN'; });
  if (r && !r.err && !r.stale) {
    Object.keys(r.lines).forEach(id => { const x = r.lines[id]; if (Math.abs(x.Q) < 0.05) return; paint.lines[id] = GRN; const st = x.st || {};
      plabels[id] = lgRows(id, x); });
    S.elements.filter(e => e.type === 'check_valve').forEach(e => { const u = ins(e.id)[0], q = u && r.lines[u.id] ? Math.abs(r.lines[u.id].Q) : 0; paint.els[e.id] = q > .05 ? GRN : RED; paint.badge[e.id] = q > .05 ? 'OPEN' : 'CLOSED'; });
  }
  const o = renderIso({ scaleMode: view.isoScale, mode: view.layoutMode, findings: [], selected: null, paint, plabels, elabels: r && !r.err && !r.stale ? lgNodeLabels(id => r.lines[id]) : null }); host.innerHTML = o.svg; return o;
}
function lgManInit(R, host) {
  lgManInitState(); const o = lgManDraw(host);
  zoomHost(host, LGM.Z, o.w, o.h, ev => { const g = ev.target.closest('[data-id]'); if (!g) return; const id = g.dataset.id, e = E(id); if (!e) return;
    if (e.type === 'pump') LGM.off[id] = !LGM.off[id]; else if (lgManValves().some(v => v.id === id)) LGM.closed[id] = !LGM.closed[id]; else return;
    if (LGM.res) LGM.res.stale = true; logicRender(); });
  const pane = $('#logicPane');
  pane.querySelectorAll('[data-lgman]').forEach(b => b.onclick = () => { const a = b.dataset.lgman;
    if (a.startsWith('p:')) LGM.off[a.slice(2)] = !LGM.off[a.slice(2)];
    else if (a === 'allon' || a === 'alloff') S.elements.filter(e => e.type === 'pump').forEach(p => { LGM.off[p.id] = a === 'alloff'; });
    else if (a === 'reset') { LGM.closed = {}; lgManValves().forEach(v => { if (v.state === 'closed') LGM.closed[v.id] = true; }); }
    else if (a === 'run') { busyRun('Running the simulation...', () => lgManRun()).then(() => logicRender()); return; }
    if (LGM.res) LGM.res.stale = true; logicRender(); });
  pane.querySelectorAll('[data-lgz]').forEach(b => b.onclick = () => { const a = b.dataset.lgz; if (a === 'fit') { LGM.Z.z = 0; lgManInit(R, host); } else if (LGM.Z.apply) LGM.Z.apply(LGM.Z.z * (a === 'in' ? 1.3 : 1 / 1.3), host.clientWidth / 2, host.clientHeight / 2); });
  isoRotBind(pane, () => { const sl = host.scrollLeft, st = host.scrollTop; lgManInit(R, host); host.scrollLeft = sl; host.scrollTop = st; });
}
function lgPidHTML(R) {
  if (!R.paths.length) return '<p class="muted small">No pathways to draw.</p>';
  if (LGP.mode === 'man') return lgManHTML(R);
  const LST = lgList(R); if (LGP.i >= LST.length) LGP.i = 0;
  const hasSeq = (R.seq || (R.seq = lgSeq(R))).length > 0, cur = LST[LGP.i], pw = cur.path, c = pw.c, v = pw.v;
  return `<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><span class="chips"><button class="chip ${LGP.mode !== 'seq' ? 'on' : ''}" data-lgp="m:scn">All scenarios</button><button class="chip ${LGP.mode === 'seq' ? 'on' : ''}" data-lgp="m:seq" ${hasSeq ? '' : 'disabled title="Needs two or more bore pumps on one route"'}>Start-up sequence</button><button class="chip ${LGP.mode === 'man' ? 'on' : ''}" data-lgp="m:man">Manual: switch pumps and valves</button></span><label><b>${LGP.mode === 'seq' ? 'Step' : 'Pathway'}</b> <select class="in" style="width:auto;max-width:720px" id="lgPathSel">${LST.map((r, i) => `<option value="${i}" ${i === LGP.i ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</select></label>
    <button class="btn sm" data-lgp="prev">&lsaquo; Previous</button><button class="btn sm" data-lgp="next">Next &rsaquo;</button><button class="btn sm ${LGP.play ? 'on' : ''}" data-lgp="play" style="font-weight:700">${LGP.play ? '&#10074;&#10074; Pause' : '&#9654; Play ' + (LGP.mode === 'seq' ? 'start-up' : 'scenarios')}</button><label class="hint">Speed <select class="in" id="lgSpd" style="width:auto"><option value="6000" ${LGP.spd == 6000 ? 'selected' : ''}>Slow</option><option value="3500" ${!LGP.spd || LGP.spd == 3500 ? 'selected' : ''}>Normal</option><option value="1800" ${LGP.spd == 1800 ? 'selected' : ''}>Fast</option></select></label><span class="hint">${LGP.mode === 'seq' ? 'Step' : 'Scenario'} ${LGP.i + 1} of ${LST.length}</span></div>
  ${cur.kind !== 'scn' ? `<div class="lg3cap" style="display:block;border-left:4px solid #2563eb;padding:6px 10px;margin:6px 0"><div style="font-weight:700;margin-bottom:3px">${esc(cur.title)}</div>${lgStepText(R, cur)}</div>` : ''}
  <div class="lgkey"><span><i style="background:#16a34a"></i>&#10003; Open / running: the water path</span><span><i style="background:#f28b82"></i>&#10005; Closed or stopped</span><span><i style="background:#8b5a2b"></i>Missing: add this</span><span><i style="background:#9aa3b5"></i>Not part of this pathway</span></div>
  <div class="lg3cap"><span class="lgv" style="background:${v[0]};margin:0">${v[1]}</span><span><b>${esc(pw.label)}</b></span>${c.none ? `<span>Needs ${lgM(c.hstat, 1)} m static head; pump shut-off ${lgM(c.Hs, 0)} m.</span>` : `<span>${fr(c.Q, 1)} ${fL()} total at ${lgM(c.Hp, 1)} m pump head</span><span>${lgM(c.pct, 0)}% of duty per pump</span><span>lowest pressure ${lgM(c.minP.p, 1)} m at ${esc(c.minP.id)}</span>`}</div>
  <div class="lg3cap"><span><b>Network solver (same as Hydraulics tab):</b></span><span>${lgSolveTxt(R, pw)}</span></div>
  <div class="row" style="gap:4px;margin:4px 0"><button class="btn sm" data-lgz="out">&minus;</button><button class="btn sm" data-lgz="fit">Fit</button><button class="btn sm" data-lgz="in">+</button>${isoRotHTML()}<span class="hint">Isometric (2D) layout. Labels: flow, velocity, pressure and head (green in range, amber near the limit, red out of range). Mouse wheel zooms, drag moves.</span></div>
  <div class="lgpid" id="lgPid" style="overflow:auto;height:68vh;cursor:grab;background:#fff;border:1px solid #cbd5e1;border-radius:8px"></div>`;
}
function lgPidInit(R) {
  const host = $('#lgPid'); if (!host || !R.paths.length) return; const LST = lgList(R), pw = (LST[LGP.i] || LST[0]).path;
  if (LGP.mode === 'man') lgManInit(R, host); else {
  let rw = 1000, rh = 600;
  try { const paint = lgPaint(R, pw), plabels = {}, so = lgSolve(R, pw), RC = { ok: '#16a34a', amb: '#d97706', bad: '#dc2626', none: '#6b7280' };
    if (so && so.lines) Object.keys(so.lines).forEach(id => { const x = so.lines[id]; if (Math.abs(x.Q) < 0.05) return; plabels[id] = lgRows(id, x); });
    if (so && so.lines) { const GRN = '#16a34a', RED = '#f28b82';
      S.elements.forEach(e => { const q = lgQe(so, e.id);
        if (e.type === 'check_valve') { const op = q > .05; paint.els[e.id] = op ? GRN : RED; paint.badge[e.id] = op ? 'OPEN' : 'CLOSED'; }
        else if (e.type === 'control_valve' && e.cv_function === 'pressure_sustaining' && paint.els[e.id] === GRN) { const up = ins(e.id)[0], u = up && so.lines[up.id], set = num(e.cv_set); paint.badge[e.id] = `OPEN${u ? ' ' + lgHd(u.pT).toFixed(1) + ' m' : ''}${set !== null ? ' (set ' + set + ' m)' : ''}`; } }); }
    const r = renderIso({ scaleMode: view.isoScale, mode: view.layoutMode, findings: [], selected: null, paint, plabels, elabels: so && so.lines ? lgNodeLabels(id => so.lines[id]) : null }); host.innerHTML = r.svg; rw = r.w; rh = r.h; } catch (e) { console.error(e); host.innerHTML = '<div class="hint">Could not draw the P&ID.</div>'; }
  host.classList.add('zm'); const sv = host.querySelector('svg'); if (sv) {
    const fit = () => Math.min(host.clientWidth / rw, host.clientHeight / rh) || 1, apply = (z, cx, cy) => { const old = LGP.z || fit(), ax = (host.scrollLeft + cx) / old, ay = (host.scrollTop + cy) / old; LGP.z = Math.max(.05, Math.min(6, z)); sv.setAttribute('width', rw * LGP.z); sv.setAttribute('height', rh * LGP.z); sv.style.maxWidth = 'none'; host.scrollLeft = ax * LGP.z - cx; host.scrollTop = ay * LGP.z - cy; };
    if (!LGP.z) { LGP.z = 0; } sv.removeAttribute('style'); sv.style.maxWidth = 'none';
    const z0 = LGP.z || fit(); sv.setAttribute('width', rw * z0); sv.setAttribute('height', rh * z0); LGP.z = z0; LGP.pw = pw.no;
    const cx = () => host.clientWidth / 2, cy = () => host.clientHeight / 2;
    host.onwheel = ev => { ev.preventDefault(); const b = host.getBoundingClientRect(); apply(LGP.z * (ev.deltaY < 0 ? 1.15 : 1 / 1.15), ev.clientX - b.left, ev.clientY - b.top); };
    host.onpointerdown = ev => { if (ev.button > 1) return; LGP.dr = { x: ev.clientX, y: ev.clientY, sl: host.scrollLeft, st: host.scrollTop, m: false, pan: !!(ISOSPIN.pan || ev.shiftKey || ev.button === 1), yaw: ISO.yaw, pitch: ISO.pitch }; };
    host.onpointermove = ev => { const dr = LGP.dr; if (!dr) return; const dx = ev.clientX - dr.x, dy = ev.clientY - dr.y; if (!dr.m && Math.hypot(dx, dy) < 4) return; if (!dr.m) { dr.m = true; try { host.setPointerCapture(ev.pointerId); } catch (x) { } host.style.cursor = 'grabbing'; if (ISOSPIN.t) { clearInterval(ISOSPIN.t); ISOSPIN.t = 0; } }
      if (dr.pan) { host.scrollLeft = dr.sl - dx; host.scrollTop = dr.st - dy; return; }
      ISO.yaw = (((dr.yaw + dx * 0.5) % 360) + 360) % 360; ISO.pitch = Math.max(-90, Math.min(90, dr.pitch + dy * 0.3));   // drag to turn the model, as in the 3D view
      if (!LGP.raf) LGP.raf = requestAnimationFrame(() => { LGP.raf = 0; const sl = host.scrollLeft, st = host.scrollTop; lgPidInit(R); const h2 = $('#lgPid'); if (h2) { h2.scrollLeft = sl; h2.scrollTop = st; } }); };
    host.onpointerup = host.onpointercancel = () => { LGP.dr = null; host.style.cursor = 'grab'; };
    $('#lgPidSec') && document.querySelectorAll('[data-lgz]').forEach(b => b.onclick = () => { const a = b.dataset.lgz; if (a === 'fit') { LGP.z = 0; lgPidInit(R); } else apply(LGP.z * (a === 'in' ? 1.3 : 1 / 1.3), cx(), cy()); });
  }
  isoRotBind($('#logicPane'), () => lgPidInit(R));
  }
  const el = $('#logicPane'), go = (i, quiet) => { const N = lgList(R).length; LGP.i = ((i % N) + N) % N; logicRender(); const t = $('#lgPidSec'); if (t && !quiet) t.scrollIntoView({ block: 'nearest' }); };
  const stop = () => { clearInterval(LGP.timer); LGP.timer = 0; LGP.play = false; };
  const spd = $('#lgSpd'); if (spd) spd.onchange = () => { LGP.spd = +spd.value; if (LGP.play) { clearInterval(LGP.timer); LGP.timer = setInterval(tick, LGP.spd); } };
  const tick = () => { if (!$('#lgPid') || !LGP.play) { stop(); return; } go(LGP.i + 1, true); };
  if (LGP.play && !LGP.timer) LGP.timer = setInterval(tick, LGP.spd || 3500);
  el.querySelectorAll('[data-lgtrig]').forEach(i => i.onchange = () => { S.lgTrig = +i.value || 0; touch(); logicRender(); });
  const sel = $('#lgPathSel'); if (sel) sel.onchange = () => go(+sel.value);
  el.querySelectorAll('[data-lgp]').forEach(b => b.onclick = () => { const a = b.dataset.lgp; if (a === 'play') { if (LGP.play) stop(); else { LGP.play = true; LGP.timer = setInterval(tick, LGP.spd || 3500); } logicRender(); return; } if (LGP.play) stop(); if (a.startsWith('m:')) { LGP.mode = a.slice(2); LGP.i = 0; logicRender(); return; } if (a !== 'next' && a !== 'prev' && LGP.mode === 'seq') LGP.mode = 'scn'; go(a === 'next' ? LGP.i + 1 : a === 'prev' ? LGP.i - 1 : +a); });
}

/* ---------- diversion points: a tee whose branches reach more than one storage / delivery point ---------- */
function lgSplits(net, routes) {
  const tees = new Map();
  routes.forEach(r => r.els.forEach((e, i) => { if (e.type !== 'tee' || i === 0) return; const nxt = r.els[i + 1]; if (!nxt) return; const t = tees.get(e.id) || { tee: e, br: new Map(), common: r.els.slice(0, i + 1), commonLines: r.lines.slice(0, i), route: r }; const bi = r.els.slice(i + 1), bl = r.lines.slice(i); if (lgIsStore(r.sink) && !t.br.has(nxt.id)) t.br.set(nxt.id, { sink: r.sink, els: bi, lines: bl, rt: r }); tees.set(e.id, t); }));
  const res = [];
  tees.forEach(t => { if (t.br.size < 2) return; const branches = [...t.br.values()]; branches.forEach(b => { b.first = b.els.find(e => ['isolation_valve', 'control_valve'].includes(e.type)); b.nvalve = b.els.slice(0, -1).filter(e => ['isolation_valve', 'control_valve'].includes(e.type)).length; });
    res.push(lgSplitSolve(net, t, branches)); });
  return res;
}
function lgSplitSolve(net, t, branches) {   // flow split if every branch valve were open
  const r0 = t.route, pu = net.elems[r0.pump.id], hs = lgSuct(net, r0.pump), n = r0.n;
  const brLoss = (b, q) => lgLoss(net, [t.tee, ...b.els], b.lines, q);
  const brReq = (b, q) => { const sk = net.elems[b.sink.id], hsink = sk.geom ? sk.geom.base + sk.geom.maxL : sk.head; let r = hsink + brLoss(b, q).tot; const psv = b.els.find(e => e.type === 'control_valve' && e.cv_function === 'pressure_sustaining'); if (psv && num(psv.cv_set) !== null) { const k = b.els.indexOf(psv), U = lgLoss(net, [t.tee, ...b.els.slice(0, k + 1)], b.lines.slice(0, k + 1), q); r = Math.max(r, elevOf(psv) + num(psv.cv_set) + U.tot); } return r; };
  const flowAt = (b, H) => { if (H <= brReq(b, 0)) return 0; let lo = 0, hi = 3; while (H > brReq(b, hi) && hi < 50) hi *= 2; for (let i = 0; i < 50; i++) { const m = .5 * (lo + hi); if (brReq(b, m) < H) lo = m; else hi = m; } return .5 * (lo + hi); };
  const HT = Q => hs + lgPumpHead(net, { pump: r0.pump, els: r0.els, n }, Q) - lgLoss(net, t.common, t.commonLines, Q).tot;
  const g = Q => branches.reduce((a, b) => a + flowAt(b, HT(Q)), 0) - Q; let lo = 0, hi = n * Math.sqrt(pu.Hs / pu.kp) * 1.02;
  if (g(1e-6) <= 0) { branches.forEach(b => b.q = 0); return { ...t, branches, Q: 0, HT: HT(0) }; }
  for (let i = 0; i < 60; i++) { const m = .5 * (lo + hi); if (g(m) > 0) lo = m; else hi = m; } const Q = .5 * (lo + hi), H = HT(Q); branches.forEach(b => { b.q = flowAt(b, H) * 1000; b.share = Q > 0 ? b.q / (Q * 1000) * 100 : 0; });
  // each branch on its own
  branches.forEach(b => { b.solo = lgRouteCalc(net, { pump: r0.pump, n, els: [...t.common, ...b.els], lines: [...t.commonLines, ...b.lines], sink: b.sink, pumps: r0.pumps }); });
  return { ...t, branches, Q: Q * 1000, HT: H };
}
const lgRoom = (net, sink) => { const o = net.elems[sink.id]; if (!o || !o.geom) return null; const g = o.geom; return Math.max(0, g.A * (g.maxL - g.init)); };

/* ---------- findings ---------- */
function lgReview() {
  let net; try { net = hydBuild(); } catch (e) { return { err: e.message }; }
  const routes = lgRoutes(net), pumps = S.elements.filter(e => e.type === 'pump'), sinks = S.elements.filter(lgIsSink), F = [], Qdes = num(sysData().flow_ls) || 0;
  routes.forEach(r => { r.c = lgRouteCalc(net, r); });
  const splits = lgSplits(net, routes), duty = lgAns('duty', ''), dutyRt = routes.find(r => r.sink.id === duty) || routes.filter(r => lgIsStore(r.sink)).sort((a, b) => b.lines.length - a.lines.length)[0];
  const add = (sev, topic, id, text) => F.push({ sev, topic, id, text });
  if (!pumps.length) add('WARN', 'Sources', '', 'No pump is drawn, so there is no pumped route to review. Only gravity flow between tanks is possible.');
  if (!routes.length && pumps.length) add('ERR', 'Routes', '', 'No pump has a drawn path to a tank or delivery point. Check that the lines are joined and run in the flow direction.');
  // pumps and their immediate protection
  pumps.forEach(p => { const dn = outs(p.id)[0] && E(outs(p.id)[0].to); const hasNRV = (function w(id, d) { if (d > 4) return false; return outs(id).some(l => { const e = E(l.to); return e && (e.type === 'check_valve' || (!['tee', 'tank', 'terminal'].includes(e.type) && w(e.id, d + 1))); }); })(p.id, 0);
    if (!hasNRV) add('WARN', 'Pump protection', p.id, `${p.id} has no check valve on its discharge before the first tee. With a parallel pump or a bypass running, water can run back through a stopped pump.`);
    const iso = (function w(id, d, dir) { if (d > 4) return false; return (dir > 0 ? outs(id) : ins(id)).some(l => { const e = E(dir > 0 ? l.to : l.from); return e && (e.type === 'isolation_valve' || (!['tee', 'tank', 'terminal'].includes(e.type) && w(e.id, d + 1, dir))); }); });
    if (!iso(p.id, 0, 1)) add('INFO', 'Pump protection', p.id, `No isolating valve on the discharge side of ${p.id}: the pump cannot be taken out for maintenance while the line is live.`); });
  // routes
  routes.forEach(r => { const c = r.c, tag = `${r.pumps.map(p => p.id).join(' + ')} → ${r.sink.id}`, np = r.n; const store = lgIsStore(r.sink);
    if (c.none) add('ERR', 'Pump can drive the route', r.sink.id, `${tag}: <b>the pump cannot deliver here.</b> Its shut-off head is ${lgM(c.Hs, 0)} m but the route needs ${lgM(c.hstat, 1)} m static head even before friction${c.hold !== null ? ' (the pressure sustaining valve also holds ' + lgM(c.hold - c.hs, 0) + ' m)' : ''}.`);
    else { const q = fr(c.Q, 1) + ' ' + fL(); if (c.pct > 120) add('WARN', 'Pump can drive the route', r.sink.id, `${tag}: with ${np} pump(s) running the flow settles at <b>${q}</b>, ${lgM(c.pct, 0)}% of each pump's duty flow (${fq(c.Qd, 1)}). The route is too easy for the pump, which runs out to the right of its curve${store && !c.psv && !c.fcv ? ': a pressure sustaining or flow control valve is needed, or the pump flow and power will be far above duty' : ''}.`);
      else if (c.pct < 70) add('WARN', 'Pump can drive the route', r.sink.id, `${tag}: flow settles at <b>${q}</b>, only ${lgM(c.pct, 0)}% of the duty flow. The pump is working hard against this route (low-flow heating, recirculation and vibration risk). Check the route head losses and valve positions.`);
      else add('OK', 'Pump can drive the route', r.sink.id, `${tag}: the pump drives this route at <b>${q}</b> (${lgM(c.pct, 0)}% of duty), pump head ${lgM(c.Hp, 1)} m against ${lgM(c.hstat + c.L.tot, 1)} m needed.`);
      if (c.capped) add('INFO', 'Valve selection', c.fcv.id, `${c.fcv.id} (flow control) caps the route at ${fq(c.Q, 1)}; the pump runs back up its curve to match.`);
      if (c.minP.p < 0) add('ERR', 'Pressure', c.minP.id, `${tag}: at the design flow the hydraulic grade falls <b>${lgM(-c.minP.p, 1)} m below the pipe at ${c.minP.id}</b> (${lgM(c.minP.z, 1)} m RL). That is a vacuum: the line will not run full, and column separation is possible on a trip. ${c.psv ? c.psv.id + ' is on the route: check it sits upstream of this point and its set point is high enough.' : 'A pressure sustaining valve upstream of the downhill section (or at the end of the line) would hold the line full.'}`);
      else if (c.minP.p < 5) add('WARN', 'Pressure', c.minP.id, `${tag}: only ${lgM(c.minP.p, 1)} m of pressure at ${c.minP.id}. Low margin to vacuum on a pump trip.`);
      if (c.dead > 0) add('WARN', 'Pressure', c.deadAt, `${tag}: with the discharge closed against the pump the pressure reaches about ${lgM(c.dead, 0)} kPa above the rating of ${c.deadAt}. Pumps must not run against a closed valve unless a relief device or the sequence prevents it.`);
      const yld = num(lgAns('yield:' + r.pump.id)); if (yld > 0 && c.Q / np > yld) add('WARN', 'Source limit', r.pump.id, `${r.pump.id}: this route pulls about ${fq(c.Q / np, 1)} per pump but you gave a sustainable bore yield of ${fq(yld, 1)}. Draw-down will drop the water level faster than the aquifer recovers.`);
      if (Qdes > 0 && store && r === dutyRt && c.Q < Qdes * .97) add('WARN', 'Pump can drive the route', r.sink.id, `Design flow is ${fq(Qdes, 1)} but this route only passes ${fq(c.Q, 1)}.`); }
    if (store) { const room = lgRoom(net, r.sink); if (room !== null && c.Q > 0) add('INFO', 'Storage', r.sink.id, `${r.sink.id} (${lgSinkKind(r.sink)}) has about ${lgM(room, 0)} kL of room to its high level: ${lgM(room * 1000 / c.Q / 3600, 1)} h at ${fq(c.Q, 1)}.`); } });
  // diversion logic
  const stores = sinks.filter(lgIsStore);
  if (pumps.length && stores.length === 1 && !splits.length) add('ASK', 'Diversion', stores[0].id, `Only one place to deliver to is drawn (${stores[0].id}). When it reaches high level the pumps must stop. If you want the pumps to keep running, draw a bypass to another tank or turkey's nest from a tee, with a valve at the start of the branch.`);
  splits.forEach(sp => { const nm = sp.tee.id;
    sp.branches.forEach(b => { if (!b.first) add('WARN', 'Diversion', nm, `The branch from ${nm} to ${b.sink.id} has no isolating or control valve: it can never be shut, so the flow always splits and the bypass cannot be used as an alternative.`); });
    const hi = sp.branches.slice().sort((a, b) => b.q - a.q)[0]; if (sp.Q > 0 && hi && hi.share > 85) add('WARN', 'Diversion', nm, `If both branches at ${nm} are open, ${lgM(hi.share, 0)}% of the flow goes to ${hi.sink.id} (the lower-resistance branch). The other branch is starved: it needs a throttling valve or must be isolated.`);
    sp.branches.forEach(b => { const c = b.solo; if (!c) return; const hasCtl = b.els.some(e => e.type === 'control_valve' && ['pressure_sustaining', 'flow_control'].includes(e.cv_function)), runout = c.pct > 120;
      if (c.none) add('ERR', 'Diversion', b.sink.id, `<b>The pumps cannot drive the bypass to ${b.sink.id}</b>: shut-off ${lgM(c.Hs, 0)} m < ${lgM(c.hstat, 1)} m static head to that sink. The pumps would deadhead.`);
      else if (runout && !hasCtl) add('WARN', 'Diversion', b.sink.id, `On the route to ${b.sink.id} alone, each pump runs out to ${lgM(c.pct, 0)}% of duty (${fq(c.perPump, 1)}). This lower sink makes the line too easy for the pumps. The branch has no pressure sustaining or flow control valve to hold the pump on its curve.`);
      else if (!c.none) add('OK', 'Diversion', b.sink.id, `Pumps can drive the bypass to ${b.sink.id}: ${fq(c.Q, 1)} (${lgM(c.pct, 0)}% of duty)${hasCtl ? ' with a control valve on the branch' : ''}.`); }); });
  // valve selection
  const seen = new Set(); routes.forEach(r => lgValves(r).forEach(v => { if (seen.has(v.id)) return; seen.add(v.id); const dnV = num(v.dn), li = r.lines[r.els.indexOf(v)] || r.lines[r.els.indexOf(v) - 1], dnL = li ? num(lget(li, 'dn')) : null;
    if (dnV && dnL && dnV < dnL) add('WARN', 'Valve selection', v.id, `${v.id} is DN${dnV} on a DN${dnL} line: it is a choke point (higher velocity and head loss) unless a reducer is drawn on purpose.`);
    if (v.type === 'control_valve') { const fn = v.cv_function; if (fn === 'pressure_sustaining' && num(v.cv_set) === null) add('ASK', 'Valve selection', v.id, `${v.id} is a pressure sustaining valve but has no pressure set point. Enter it in the Item tab (it decides the pressure the pumps must overcome).`); if (fn === 'flow_control' && num(v.cv_set_flow) === null) add('ASK', 'Valve selection', v.id, `${v.id} is a flow control valve with no flow set point.`); if (!fn) add('ASK', 'Valve selection', v.id, `${v.id} has no control function (pressure reducing, sustaining, flow control, level control).`); } }));
  const sustained = routes.filter(r => r.c.minP.p < 5 && !r.c.psv); if (sustained.length && !routes.some(r => r.c.psv)) add('ASK', 'Valve selection', '', 'There is no pressure sustaining valve anywhere on the pumped routes. It is needed where the line runs downhill past the pressure the pump gives, or when a bypass delivers to a lower sink; see the pressure findings.');
  const seenF = new Set(); const F2 = F.filter(f => { const k = f.sev + f.topic + f.id + f.text.replace(/^[^:]*: /, ''); if (seenF.has(k)) return false; seenF.add(k); return true; });
  routes.forEach(r => { const c = r.c; if (c.psv && c.hold !== null && !c.none) { const U = lgLoss(net, r.els.slice(0, r.els.indexOf(c.psv) + 1), r.lines.slice(0, r.els.indexOf(c.psv)), c.Q / 1000), need = c.hold - c.hs + U.tot, nat = c.hsink - c.hs + c.L.tot; F2.push({ sev: need > nat ? 'INFO' : 'WARN', topic: 'Valve selection', id: c.psv.id, text: need > nat ? `${c.psv.id} (pressure sustaining, ${num(c.psv.cv_set)} m) is controlling on the route to ${r.sink.id}: the pump has to deliver ${lgM(need, 1)} m instead of the ${lgM(nat, 1)} m the line needs on its own, so the line stays full and the pump cannot run out.` : `${c.psv.id}'s set point (${num(c.psv.cv_set)} m) is below what the route to ${r.sink.id} already needs, so it holds nothing at this flow. Raise it if you want it to keep the line full.` }); } });
  const R0 = { net, routes, splits, F: F2, duty: dutyRt, stores, pumps, Qdes }; R0.paths = lgPaths(net, dutyRt ? dutyRt.sink.id : ''); R0.sug = lgSuggest(R0);
  return R0;
}

/* ---------- questions ---------- */
function lgQuestions(R) {
  const Q = [], dec = ['not decided'];
  const stores = R.stores; if (stores.length > 1) Q.push({ k: 'duty', t: `Which place is the normal duty delivery point (where the water goes when everything is healthy)?`, opts: ['', ...stores.map(s => s.id)], why: 'The other sinks are then read as alternative / bypass destinations.' });
  R.splits.forEach(sp => { Q.push({ k: 'trigger:' + sp.tee.id, t: `What makes the water change direction at ${sp.tee.id}?`, opts: ['', 'tank high level', 'operator or SCADA command', 'bore draw-down / low level', 'pressure or flow limit', 'not decided'], why: 'The logic below needs a trigger, and the valves that must move.' });
    sp.branches.forEach(b => { if (b.first) Q.push({ k: 'pos:' + b.first.id, t: `Normal position of ${b.first.id} (start of the branch to ${b.sink.id})?`, opts: ['', 'open', 'closed', 'modulating', 'not decided'], why: 'A branch valve that is normally closed makes that branch the standby route.' }); }); });
  if (R.splits.length) Q.push({ k: 'deadhead', t: 'During the changeover, can the pumps ever run against a fully closed discharge?', opts: ['', 'No: the new valve opens before the old one closes', 'Briefly, during changeover', 'An interlock prevents it', 'not decided'], why: 'Closing the duty valve before the bypass is open deadheads the pumps and spikes the pressure.' });
  R.pumps.forEach(p => { if (/bore|submersible/.test(`${p.subtype || ''} ${p.pump_type || ''}`)) Q.push({ k: 'yield:' + p.id, t: `Sustainable yield of the bore for ${p.id} (${fL()}) before draw-down becomes a problem?`, num: 1, why: 'The review compares the route flow with this limit.' }); });
  const done = new Set(); R.routes.forEach(r => r.c.choke.filter(x => x.V > 2.5 || (x.kind === 'fit' && x.share > 10)).sort((a, b) => b.share - a.share).slice(0, 3).forEach(x => { if (done.has(x.id)) return; done.add(x.id); Q.push({ k: 'choke:' + x.id, t: `${x.id} is a choke point (${lgM(x.V, 1)} m/s, ${lgM(x.share, 0)}% of the head loss on its route). Is that intended?`, opts: ['', 'intended (reduction by design)', 'not intended: upsize it', 'not sure'], why: 'Velocities above about 2.5 m/s mean erosion, noise and surge.' }); }));
  R.stores.forEach(s => { if (s.type === 'tank') Q.push({ k: 'ovf:' + s.id, t: `Is there an overflow or high-level cut-out on ${s.id}?`, opts: ['', 'overflow to a safe place', 'high-level trip stops the pumps', 'high-level diverts to another sink', 'none yet'], why: 'What happens when a tank fills is the root of the diversion logic.' }); });
  return Q;
}

/* ---------- display ---------- */
const lgSev = { ERR: ['#c62828', 'Fix'], WARN: ['#d97706', 'Check'], ASK: ['#1f4fd8', 'Question'], INFO: ['#5b6579', 'Note'], OK: ['#17794a', 'OK'] };
const lgTag = s => `<span class="lgsev" style="background:${lgSev[s][0]}">${lgSev[s][1]}</span>`;
function lgChip(e, bad) { const c = { pump: '#1f4fd8', check_valve: '#0b8f9c', isolation_valve: '#2f5cc0', control_valve: '#7b3fb8', tank: '#17794a', terminal: '#5b6579', tee: '#9aa3b5', flowmeter: '#d98a00', air_valve: '#9aa3b5', bend: '#c5ccdb' }[e.type] || '#9aa3b5'; return `<span class="lgchip" style="border-color:${bad ? '#c62828' : c};color:${bad ? '#c62828' : '#14213d'}"><i style="background:${c}"></i>${esc(e.id)}${e.type === 'control_valve' && e.cv_function ? ' <small>' + esc(e.cv_function.replace('pressure_', 'P ').replace('flow_control', 'F control')) + '</small>' : ''}</span>`; }
function lgRouteHTML(r, R) {
  const c = r.c, bad = new Set(R.F.filter(f => ['ERR', 'WARN'].includes(f.sev) && f.id).map(f => f.id)), st = r.els.some(e => lgAns('pos:' + e.id) === 'closed') ? 'Standby (valve normally closed)' : (r === R.duty ? 'Normal duty route' : 'Route');
  const verdict = c.none ? ['#c62828', 'Pump cannot deliver'] : c.pct > 120 ? ['#d97706', 'Pump runs out'] : c.pct < 70 ? ['#d97706', 'Pump heavily throttled'] : ['#17794a', 'Pump can drive it'];
  return `<div class="lgroute"><div class="lgrh"><b>${esc(r.pumps.map(p => p.id).join(' + '))} → ${esc(r.sink.id)}</b> <span class="hint">${esc(lgSinkKind(r.sink))} &middot; ${esc(st)}</span><span class="lgv" style="background:${verdict[0]}">${verdict[1]}</span></div>
    <div class="lgstrip">${r.els.map((e, i) => (i ? '<span class="lgarr">›</span>' : '') + lgChip(e, bad.has(e.id))).join('')}</div>
    <div class="lgnums">${c.none ? `Needs ${lgM(c.hstat, 1)} m static head; pump shut-off ${lgM(c.Hs, 0)} m.` : `<span><b>${fr(c.Q, 1)}</b> ${fL()} total (${r.n} pump${r.n > 1 ? 's' : ''})</span><span><b>${lgM(c.pct, 0)}%</b> of duty per pump</span><span><b>${lgM(c.Hp, 1)}</b> m pump head</span><span><b>${lgM(c.hstat, 1)}</b> m static</span><span><b>${lgM(c.L.tot, 1)}</b> m losses</span><span><b>${lgM(c.L.vmax, 2)}</b> m/s max</span><span>lowest pressure <b>${lgM(c.minP.p, 1)}</b> m at ${esc(c.minP.id)}</span>`}</div></div>`;
}
function lgRegimeHTML(R) {
  if (!R.routes.length) return '<p class="muted small">No complete route from a pump to a tank or delivery point is drawn yet.</p>';
  const o = []; const duty = R.duty, dn = duty ? duty.sink.id : '';
  o.push(`<li><b>Normal duty.</b> ${R.pumps.length > 1 ? 'Pumps ' : 'Pump '}${R.pumps.map(p => esc(p.id)).join(', ')} ${duty ? `${R.pumps.length > 1 ? 'deliver' : 'delivers'} to <b>${esc(dn)}</b> through ${duty.els.filter(e => ['check_valve', 'isolation_valve', 'control_valve', 'flowmeter'].includes(e.type)).map(e => esc(e.id)).join(', ') || 'plain pipe'}. At the design point the flow is ${fq(duty.c.Q, 1)} at ${lgM(duty.c.Hp, 1)} m pump head.` : 'have no storage to deliver to.'}</li>`);
  if (!R.splits.length) {
    o.push(`<li><b>When ${esc(dn || 'the tank')} is full.</b> There is no bypass drawn, so the only choice is to stop the pumps (high-level trip). A bore pump stopped and restarted often means more starts and a longer draw-down recovery. To keep the pumps running, add a tee after the pump header with a valve and a line to a second tank or turkey's nest.</li>`);
  }
  R.splits.forEach((sp, i) => {
    const bs = sp.branches, dutyB = bs.find(b => b.sink.id === dn) || bs[0], alt = bs.filter(b => b !== dutyB), trg = lgAns('trigger:' + sp.tee.id, 'not decided'), dh = lgAns('deadhead', 'not decided');
    o.push(`<li><b>Diversion at ${esc(sp.tee.id)}.</b> The water can go to ${bs.map(b => `<b>${esc(b.sink.id)}</b> (${esc(lgSinkKind(b.sink))}${b.first ? ', valve ' + esc(b.first.id) : ', <span style="color:#c62828">no valve</span>'})`).join(' or ')}. Trigger: <b>${esc(trg)}</b>.</li>`);
    alt.forEach(b => { const c = b.solo, room = lgRoom(R.net, b.sink), hrs = room !== null && c && c.Q > 0 ? room * 1000 / c.Q / 3600 : null;
      o.push(`<li><b>Switching to ${esc(b.sink.id)} without stopping the pumps.</b>
        <ol type="a"><li>Open ${b.first ? '<b>' + esc(b.first.id) + '</b>' : 'the branch valve (none drawn: add one)'}, and confirm it is open.</li>
        <li>Only then close ${dutyB && dutyB.first ? '<b>' + esc(dutyB.first.id) + '</b>' : 'the duty branch valve'} (make before break). ${dh.startsWith('No') || dh.startsWith('An interlock') ? 'You said the pumps are never run against a closed valve.' : `<span style="color:#c2410c">Closing first would deadhead the pumps at ${lgM(c ? c.Hs : 0, 0)} m shut-off head.</span> ${dh === 'not decided' ? '(Question below.)' : ''}`}</li>
        <li>Pumps ${c && !c.none ? `then run at <b>${fq(c.Q, 1)}</b> (${lgM(c.pct, 0)}% of duty, ${lgM(c.Hp, 1)} m head)${c.pct > 120 ? ', which is <span style="color:#c62828">beyond the duty flow</span>' : ''}` : '<span style="color:#c62828">cannot drive this route</span>'}.</li>
        <li>${b.nvalve && b.els.some(e => e.type === 'control_valve' && e.cv_function === 'pressure_sustaining') ? 'A pressure sustaining valve on the branch holds the line full and keeps the pumps on their curve.' : `<span style="color:#c2410c">No pressure sustaining valve on this branch.</span> ${c && c.pct > 120 ? 'It is needed: the lower sink pulls the pumps out to the right of their curve.' : 'Check the line stays full at the high points.'}`}</li>
        <li>${hrs !== null ? `${esc(b.sink.id)} has room for about <b>${lgM(hrs, 1)} h</b> at that flow, so the bypass only buys time. Decide what happens after (swap back, trip pumps, or overflow).` : 'Capacity of the alternative sink is not known: enter its volume and levels.'}</li></ol></li>`); });
    o.push(`<li><b>If both branches are left open</b> at ${esc(sp.tee.id)}: ${sp.Q > 0 ? bs.map(b => `${esc(b.sink.id)} takes ${fq(b.q, 1)} (${lgM(b.share, 0)}%)`).join(', ') + ' (total ' + fq(sp.Q, 1) + ')' : 'no flow'}.</li>`);
  });
  const pf = R.paths.filter(x => x.kind === 'Primary feed'), sf = R.paths.filter(x => x.kind === 'Secondary / by-pass feed'), tf = R.paths.filter(x => x.kind.startsWith('Transfer'));
  const cnt = a => `${a.length} pathway${a.length === 1 ? '' : 's'} (${a.filter(x => x.v[2] === 'pass').length} pass, ${a.filter(x => x.v[2] === 'warn').length} to check, ${a.filter(x => x.v[2] === 'fail').length} fail)`;
  o.push(`<li><b>Primary feed.</b> ${pf.length ? `The bore pumps fill <b>${esc(pf[0].sink.id)}</b> when it calls for water: ${cnt(pf)}, one for each combination of the bore pumps and each valve route. Choose them in section 3.` : 'No pathway from the bore pumps to a tank is drawn.'}</li>`);
  o.push(`<li><b>Secondary feed.</b> ${sf.length ? `When the primary tank is full the bores can by-pass it to <b>${esc(sf[0].sink.id)}</b>: ${cnt(sf)}.` : '<span class="lgbrown">The bore pumps have no drawn pathway to a second tank.</span> If the primary tank must be by-passed when it is full, the by-pass line and its valves are missing (brown on the P&amp;ID).'}</li>`);
  if (tf.length) o.push(`<li><b>Transfer.</b> ${tf.map(x => esc(x.label)).join('; ')}: these run when the bores are off (${cnt(tf)}). They must not run together with the bores unless the changeover sequence allows it.</li>`);
  if (R.sug && R.sug.length) o.push(`<li><b class="lgbrown">Suggested additions</b> (shown brown on the P&amp;ID in section 3):<ul>${R.sug.map(x => `<li><span class="lgbrown">${esc(x.id)}</span> ${esc(x.text)}</li>`).join('')}</ul></li>`);
  return `<ol class="lgreg">${o.join('')}</ol>`;
}
function lgChokeHTML(R) {
  const rows = []; const seen = new Set(); R.routes.forEach(r => r.c.choke.forEach(x => { if (seen.has(x.id)) return; seen.add(x.id); const why = []; if (x.V > 2.5) why.push(`velocity ${lgM(x.V, 1)} m/s`); if (x.kind === 'fit' && x.share > 10) why.push(`${lgM(x.share, 0)}% of route loss in one fitting`); if (x.kind === 'fit' && x.e && num(x.e.dn) && x.dn && num(x.e.dn) < x.dn) why.push('valve smaller than the line'); if (!why.length) return; rows.push(`<tr><td><b>${esc(x.id)}</b></td><td>${esc(x.kind === 'line' ? 'line' : (TYPES[x.type] || {}).name || x.type)}</td><td class="n">${x.dn || ''}</td><td class="n">${lgM(x.V, 2)}</td><td class="n">${lgM(x.loss, 2)}</td><td class="n">${lgM(x.share, 0)}</td><td>${why.join(', ')}</td><td>${esc(lgAns('choke:' + x.id, '') || 'unanswered')}</td></tr>`); }));
  return rows.length ? `<div class="tw"><table class="t"><thead><tr><th>Item</th><th>Type</th><th>DN</th><th>Velocity (m/s)</th><th>Head loss (m)</th><th>% of route loss</th><th>Why it is a choke</th><th>Your answer</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '<p class="muted small">No line or fitting stands out as a choke at the route flows (velocity under 2.5 m/s and no item above 35% of the route loss).</p>';
}
function lgValveHTML(R) {
  const rows = [], seen = new Set(); R.routes.forEach(r => lgValves(r).forEach(v => { if (seen.has(v.id)) return; seen.add(v.id); const fs = R.F.filter(f => f.id === v.id && f.topic === 'Valve selection'), fn = v.type === 'control_valve' ? (v.cv_function || 'no function set') : (v.style || '');
    const role = v.type === 'isolation_valve' ? 'Isolates a section. Must be fully open or fully shut; do not throttle with it.' : v.type === 'check_valve' ? 'Stops reverse flow when a pump stops or another pump / the bypass is live.' : v.type === 'control_valve' ? ({ pressure_sustaining: 'Holds pressure upstream so the line stays full and the pump stays on its curve.', pressure_reducing: 'Holds a set pressure downstream.', flow_control: 'Limits the flow to a set value.', level_control: 'Fills / stops at a tank level.' }[v.cv_function] || 'Control function not set.') : 'Drain / scour.';
    const used = R.routes.filter(x => x.els.includes(v)).map(x => x.sink.id).join(', ');
    rows.push(`<tr><td><b>${esc(v.id)}</b></td><td>${esc((TYPES[v.type] || {}).name || v.type)}${fn ? ' <span class="hint">' + esc(fn) + '</span>' : ''}</td><td>${esc(used)}</td><td>${esc(role)}</td><td>${fs.length ? fs.map(f => lgTag(f.sev) + ' ' + f.text).join('<br>') : lgTag('OK') + ' no issue found'}</td></tr>`); }));
  return rows.length ? `<div class="tw"><table class="t"><thead><tr><th>Valve</th><th>Type</th><th>On route to</th><th>What it must do</th><th>Review</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '<p class="muted small">No valves on the pumped routes.</p>';
}
function lgQuestionHTML(Qs) {
  if (!Qs.length) return '<p class="muted small">Nothing to ask yet.</p>';
  return Qs.map(q => `<div class="lgq"><div><b>${esc(q.t)}</b><div class="hint">${esc(q.why || '')}</div></div>${q.num ? `<input class="in" type="number" step="any" style="width:110px" data-lg="${esc(q.k)}" value="${esc(lgAns(q.k, ''))}">` : `<select class="in" style="width:auto;max-width:330px" data-lg="${esc(q.k)}">${q.opts.map(o => `<option value="${esc(o)}" ${o === lgAns(q.k, '') ? 'selected' : ''}>${esc(o || 'choose…')}</option>`).join('')}</select>`}</div>`).join('');
}
function logicRender() {
  const el = $('#logicPane'); if (!el) return; const R = lgReview();
  if (R.err) { el.innerHTML = `<div class="banner err">Could not read the model: ${esc(R.err)}</div>`; return; }
  const Qs = lgQuestions(R), open = Qs.filter(q => !lgAns(q.k, '') || lgAns(q.k, '') === 'not decided').length, cnt = s => R.F.filter(f => f.sev === s).length;
  const bySev = ['ERR', 'WARN', 'ASK', 'INFO', 'OK'], findings = bySev.flatMap(s => R.F.filter(f => f.sev === s)).filter(f => f.sev !== 'OK');
  el.innerHTML = `<div class="pmpane"><div class="sec"><h3>Diagram logic <span class="hint">flow regime review of the P&amp;ID</span></h3>
    <p class="muted small">This tab reads the drawn diagram the way a commissioning engineer would: where the water starts, every place it can end up, which valves decide that, whether the pumps can actually drive each route, and where the line chokes. It is a steady-state screening check using the pump curves, pipes and levels in the model. Anything it cannot know becomes a question at the bottom, and your answers feed the review.</p>
    <div class="banner ${cnt('ERR') ? 'err' : cnt('WARN') ? '' : 'ok'}" style="margin:6px 0"><b>${cnt('ERR')}</b> to fix &middot; <b>${cnt('WARN')}</b> to check &middot; <b>${open}</b> question${open === 1 ? '' : 's'} open &middot; ${R.paths.length} pathway${R.paths.length === 1 ? '' : 's'}, ${R.splits.length} diversion point${R.splits.length === 1 ? '' : 's'}</div></div>
    <div class="sec"><h3>1. Where the water starts and ends</h3>
      <div class="lgroles"><div><b>Sources</b>${R.pumps.length ? R.pumps.map(p => `<div>${esc(p.id)} <span class="hint">${esc(p.pump_type || p.subtype || 'pump')}, duty ${fq(num(p.duty_flow_ls), 1)} at ${num(p.duty_head_m) ?? '?'} m</span></div>`).join('') : '<div class="hint">none</div>'}</div>
      <div><b>Places the water can go</b>${S.elements.filter(lgIsSink).map(s => `<div>${esc(s.id)} <span class="hint">${esc(lgSinkKind(s))}${s.type === 'tank' ? '' : ''}</span></div>`).join('') || '<div class="hint">none</div>'}</div>
      <div><b>Diversion points</b>${R.splits.length ? R.splits.map(s => `<div>${esc(s.tee.id)} <span class="hint">to ${s.branches.map(b => esc(b.sink.id)).join(' / ')}</span></div>`).join('') : '<div class="hint">none drawn</div>'}</div></div></div>
    <div class="sec"><h3>2. Pathways the pumps can take <span class="hint">${R.paths.length} pathways: every pump combination on every route</span></h3>${lgPathTable(R)}</div>
    <div class="sec" id="lgPidSec"><h3>3. P&amp;ID check of each pathway <span class="hint">green = open, light red = closed, brown = missing</span></h3>${lgPidHTML(R)}</div>
    <div class="sec"><h3>4. Flow regime logic <span class="hint">in order</span></h3>${lgRegimeHTML(R)}</div>
    <div class="sec"><h3>5. Are these the right valves for the job?</h3>${lgValveHTML(R)}</div>
    <div class="sec"><h3>6. Choke points</h3>${lgChokeHTML(R)}</div>
    <div class="sec"><h3>7. Findings</h3>${findings.length ? `<div class="lgfind">${findings.map(f => `<div>${lgTag(f.sev)} <span class="hint">${esc(f.topic)}${f.id ? ' &middot; ' + esc(f.id) : ''}</span><br>${f.text}</div>`).join('')}</div>` : '<p class="muted small">Nothing to flag.</p>'}</div>
    <div class="sec"><h3>8. Questions for you <span class="hint">${open} open</span></h3><div id="lgQs">${lgQuestionHTML(Qs)}</div></div></div>`;
  try { lgPidInit(R); } catch (e) { console.error(e); }
  el.onchange = ev => { const t = ev.target; if (!t.dataset.lg) return; lgData().ans[t.dataset.lg] = t.type === 'number' ? (t.value === '' ? '' : +fin(t.value)) : t.value; touch(); };
}

/* ---------- 3D view of each option: pumps running, valves open / closed, the route lit, everything else dimmed ---------- */
const LG3 = { i: 0 };
const lgIsV = e => e && ['isolation_valve', 'control_valve', 'check_valve'].includes(e.type);
function lg3dState(r) {
  const onIds = new Set(r.els.map(e => e.id)), onLines = new Set(r.lines.map(l => l.id)), open = r.els.filter(lgIsV).map(e => e.id), closed = [];
  r.els.forEach((e, i) => { if (e.type !== 'tee' || i === 0 || i === r.els.length - 1) return;
    outs(e.id).forEach(l => { if (onLines.has(l.id)) return; let cur = E(l.to), guard = 0, seen = new Set();   // an off-route branch: its first valve is the one that is shut
      while (cur && guard++ < 12 && !seen.has(cur.id)) { seen.add(cur.id); if (cur.type === 'isolation_valve' || cur.type === 'control_valve') { if (!onIds.has(cur.id)) closed.push(cur.id); break; } const nx = outs(cur.id)[0]; cur = nx && E(nx.to); } }); });
  return { open, closed };
}
function lg3dLabel(r) { const via = r.els.filter(e => e.type === 'control_valve' || e.type === 'isolation_valve').slice(-1)[0]; return `${r.pumps.map(p => p.id).join(' + ')} to ${r.sink.id}${via ? ' via ' + via.id : ''}`; }
function lg3dHTML(R) {
  if (!R.routes.length) return '<p class="muted small">No routes found, so there is nothing to show.</p>';
  if (LG3.i >= R.routes.length) LG3.i = 0;
  return `<p class="muted small">One button per option the pumps have. The model shows that option only: running pumps spin, the route is lit blue, closed valves are red, open valves green, everything else is greyed out. Turn it through 360 degrees to check the valves really sit where the logic says.</p>
  <div class="lg3sel row" style="gap:6px;flex-wrap:wrap">${R.routes.map((r, i) => `<button class="btn sm ${i === LG3.i ? 'pri' : ''}" data-lg3="${i}">${i + 1}. ${esc(lg3dLabel(r))}</button>`).join('')}</div>
  <div class="lg3"><div class="lg3cap" id="lg3cap"></div><div class="iso3host" id="lg3host"></div></div>`;
}
function lg3dInit(R) {
  const host = $('#lg3host'); if (!host || !R.routes.length) return;
  const el = $('#logicPane'); el.querySelectorAll('[data-lg3]').forEach(b => b.onclick = () => { LG3.i = +b.dataset.lg3; logicRender(); });
  const r = R.routes[LG3.i], st = lg3dState(r), c = r.c || {};
  const stat = c.none ? 'No flow: the pump cannot reach this sink' : `${fq(c.Q, 1)} total at ${lgM(c.Hp, 1)} m pump head`;
  $('#lg3cap').innerHTML = `<span><b>Option ${LG3.i + 1}:</b> ${esc(lg3dLabel(r))}</span><span class="lg3st on">${r.pumps.length} pump${r.pumps.length > 1 ? 's' : ''} running</span><span>${stat}</span><span>Open: ${st.open.map(esc).join(', ') || 'none'}</span><span>Closed: ${st.closed.length ? st.closed.map(esc).join(', ') : 'none drawn on the other branches'}</span>`;
  if (!v3Supported() || typeof p3Make !== 'function') { host.innerHTML = '<div class="hint" style="padding:20px">3D needs WebGL, which this browser does not offer here.</div>'; return; }
  p3Make(host, 0, 'lg3d', { n: r.pumps.length, h: 460, white: true, route: { pumps: r.pumps.map(p => p.id), lines: r.lines.map(l => l.id), open: st.open, closed: st.closed, title: `Option ${LG3.i + 1}: ${lg3dLabel(r)}` } });
}
