/* ================= Bentley calibration: compare this model with WaterGEMS / HAMMER results =================
   The engineer supplies screenshots (or types the numbers) of the Bentley input and output. The AI reads the screenshots into a
   table of values, each value is matched to the same item in this model, and the table shows the difference and whether it is
   inside the tolerance. Suggested calibration changes (roughness, wave speed) are derived from the differences. */
const CAL = { imgs: { in: [], out: [] }, busy: false };
const CAL_Q = {
  pump_flow: { n: 'Pump flow', u: 'L/s', tol: [2, 0.3], scen: 'steady' }, pump_head: { n: 'Pump head (lift)', u: 'm', tol: [2, 1], scen: 'steady' },
  pipe_flow: { n: 'Pipe flow', u: 'L/s', tol: [2, 0.3], scen: 'steady' }, pipe_velocity: { n: 'Pipe velocity', u: 'm/s', tol: [3, .03], scen: 'steady' }, pipe_headloss: { n: 'Pipe head loss', u: 'm', tol: [5, .3], scen: 'steady' },
  node_pressure: { n: 'Node pressure', u: 'kPa', tol: [2, 5], scen: 'steady' }, node_hgl: { n: 'Node HGL', u: 'm', tol: [1, .5], scen: 'steady' },
  max_pressure: { n: 'Surge: maximum pressure', u: 'kPa', tol: [8, 20], scen: 'trip' }, min_pressure: { n: 'Surge: minimum pressure', u: 'kPa', tol: [10, 20], scen: 'trip' }
};
const CAL_SC = { steady: 'Steady state', start: 'Pump start-up', trip: 'Pump trip', valve: 'Valve closure', slam: 'Check valve slam' };
function calData() { const c = S.cal = S.cal || {}; c.rows = c.rows || []; c.notes = c.notes || ''; c.sw = c.sw || 'WaterGEMS / HAMMER CONNECT Edition'; return c; }
const calRunCache = {};
function calRes(kind) { if (!calRunCache[kind]) calRunCache[kind] = hydRun(kind); return calRunCache[kind]; }
function calOurs(row) {   // the value this model gives for one row, or {err}
  const q = CAL_Q[row.q]; if (!q) return { err: 'unknown quantity' }; const id = String(row.id || '').trim(); if (!id) return { err: 'no item' };
  let r; try { r = calRes(row.scen || q.scen); } catch (e) { return { err: 'run failed: ' + e.message }; }
  const st = r.steady, net = r.net, rg = G / 1000;
  const pump = st.elems.find(e => e.id === id && e.el.type === 'pump'), pipe = st.pipes.find(p => p.id === id), np = net.pipes.find(p => p.id === id);
  switch (row.q) {
    case 'pump_flow': return pump ? { v: Math.max(0, pump.Q) } : { err: 'pump not found' };
    case 'pump_head': { const hu = st.H[id + ':u'], hd = st.H[id + ':d']; return hu !== undefined ? { v: hd - hu } : { err: 'pump not found' }; }
    case 'pipe_flow': return pipe ? { v: Math.abs(pipe.Q) } : { err: 'line not found' };
    case 'pipe_velocity': return pipe ? { v: Math.abs(pipe.V) } : { err: 'line not found' };
    case 'pipe_headloss': return np ? { v: st.H[np.s] - st.H[np.t] } : { err: 'line not found' };
    case 'node_pressure': case 'node_hgl': {
      const nd = hydNodes(r).find(n => n.id === id); if (nd) return { v: row.q === 'node_hgl' ? nd.H : nd.pS };
      const e = E(id); if (e) { const key = [id, id + ':d', id + ':u'].find(k => st.H[k] !== undefined); if (key) { const H = st.H[key], z = (typeof elevOf === 'function' ? elevOf(e) : 0) || 0; return { v: row.q === 'node_hgl' ? H : (H - z) * 9.81 * 1 }; } }
      return { err: 'node not found' }; }
    case 'max_pressure': case 'min_pressure': {
      if (!r.tr) return { err: 'run a transient scenario' };
      const nd = hydNodes(r).find(n => n.id === id); if (nd && nd.pmax !== undefined) return { v: row.q === 'max_pressure' ? nd.pmax : nd.pmin };
      const t = r.tr.pipes.find(p => p.id === id); if (t) return { v: row.q === 'max_pressure' ? t.pmax : t.pmin };
      if (/^(all|max|min|system)$/i.test(id)) { const g = row.q === 'max_pressure' ? r.gmax : r.gmin; return g ? { v: g.v } : { err: 'no result' }; }
      return { err: 'node or line not found' }; }
  }
  return { err: 'unsupported' };
}
function calStatus(row, o) {
  if (o.err) return { c: '#6b7280', t: o.err }; const b = num(row.b); if (b === null) return { c: '#6b7280', t: 'enter the Bentley value' };
  const q = CAL_Q[row.q], tp = num(row.tolp) ?? q.tol[0], ta = num(row.tola) ?? q.tol[1], d = o.v - b, ok = Math.abs(d) <= Math.max(ta, Math.abs(b) * tp / 100);
  return ok ? { c: '#15803d', t: 'PASS', ok: true, d } : { c: '#c62828', t: 'CHECK', ok: false, d };
}
function calRows() { const c = calData(); return c.rows.map(r => { const o = calOurs(r), s = calStatus(r, o); return { r, o, s }; }); }
function calSuggest(rows) {
  const out = [], sv = rows.filter(x => !x.o.err && num(x.r.b) !== null);
  const ratio = (q) => { const a = sv.filter(x => x.r.q === q && Math.abs(num(x.r.b)) > 1e-6); if (!a.length) return null; return a.reduce((s, x) => s + x.o.v / num(x.r.b), 0) / a.length; };
  const hl = ratio('pipe_headloss'); if (hl !== null && Math.abs(hl - 1) > .03) out.push(`Pipe head loss here is ${(hl * 100).toFixed(0)}% of Bentley's on average. ${hl > 1 ? 'This model is losing more head per metre: check the roughness (material ε or Hazen-Williams C), internal diameters (Bentley uses the ID from the pipe table; compare it with this model\'s ID for DN and PN) and minor loss K values.' : 'This model loses less head: check roughness, ID and minor losses, and whether Bentley includes fittings as K.'} Scale the pipe roughness by about ${hl > 1 ? 'x' + (1 / Math.pow(hl, .6)).toFixed(2) : 'x' + (1 / Math.pow(hl, .6)).toFixed(2)} (head loss varies roughly with roughness^0.6) and re-run.`);
  const pf = sv.filter(x => x.r.q === 'pump_flow'); if (pf.length) { const f = pf.reduce((s, x) => s + x.o.v / num(x.r.b), 0) / pf.length; if (Math.abs(f - 1) > .03) out.push(`Pump flow here is ${(f * 100).toFixed(0)}% of Bentley's. If head loss agrees, the pump curve differs: enter the same curve points in both tools (Bentley's three-point or extended curve versus this model's duty point and shut-off head).`); }
  const mx = ratio('max_pressure'), mn = ratio('min_pressure'); if (mx !== null && Math.abs(mx - 1) > .08) out.push(`Surge maximum pressure is ${(mx * 100).toFixed(0)}% of HAMMER's. Compare the wave speed (HAMMER computes it from pipe material, wall thickness and fluid; this model uses the same inputs from the pipe table), the pump inertia (WR²) and the check valve closing characteristic.`);
  if (mn !== null && Math.abs(mn - 1) > .1) out.push(`Surge minimum pressure is ${(mn * 100).toFixed(0)}% of HAMMER's. Check vapour pressure and whether HAMMER allows cavitation (discrete vapour cavity) in that run, and the air valve settings.`);
  if (!sv.length) out.push('No row has both a Bentley value and a matching item in this model yet.');
  else if (!out.length) out.push('All compared groups agree within tolerance. Add more points (a node near each pump, the highest point and the tank ends) for a stronger verification.');
  return out;
}
function calStats(rows) { const a = rows.filter(x => x.s.ok !== undefined); if (!a.length) return null; const pass = a.filter(x => x.s.ok).length, ape = a.map(x => { const b = num(x.r.b); return Math.abs(b) > 1e-9 ? Math.abs(x.o.v - b) / Math.abs(b) * 100 : 0; }); return { n: a.length, pass, mape: ape.reduce((s, v) => s + v, 0) / ape.length, worst: Math.max(...ape) }; }
function calPrompt(kind) {
  const ids = [...S.elements.map(e => e.id), ...S.lines.map(l => l.id)].join(', ');
  return `You read screenshots of Bentley WaterGEMS or HAMMER (${kind === 'in' ? 'INPUT data: pipe table, pump definition, tank, demand, boundary data' : 'OUTPUT results: node / pipe / pump result tables, pressure or HGL profiles, transient envelopes'}).
Extract every numeric value you can read with certainty and return ONLY JSON: {"summary":"one line","rows":[{"id":"item label exactly as shown","q":"pump_flow|pump_head|pipe_flow|pipe_velocity|pipe_headloss|node_pressure|node_hgl|max_pressure|min_pressure","value":number,"unit":"as shown","scen":"steady|start|trip|valve|slam","note":"optional"}]}
Rules: convert units to L/s for flows, m for head and head loss, m/s for velocity, kPa for pressure (1 psi = 6.895 kPa, 1 m H2O = 9.81 kPa, m3/s x 1000 = L/s, m3/h / 3.6 = L/s, 1 bar = 100 kPa). Pressures are gauge. HAMMER maximum and minimum pressures use max_pressure and min_pressure with scen = trip for a pump trip. The items in this model are: ${ids}. If the Bentley label looks like one of these (for example P-1 for P-101), use this model's id; otherwise keep the Bentley label. Never guess a number you cannot read.${kind === 'in' ? ' For INPUT screenshots use the same keys and put the value of pipe flows, pump duty points, etc. only if a result is shown; otherwise add a row with q "note" and the text in note describing the input (diameter, roughness, length, wave speed, pump curve points).' : ''}`;
}
async function calRead(kind) {
  const files = CAL.imgs[kind]; if (!files.length) return toast('Add at least one screenshot first.'); if (!AI.ready()) return toast('The AI needs access: add an API key under Project → Settings. You can also type the values into the table.');
  const c = calData(); CAL.busy = true;
  try {
    const r = await withBusy('Reading the screenshots…', () => AI.json(calPrompt(kind), files.map(f => f.file)));
    if (!r || !Array.isArray(r.rows)) return toast('The AI could not read values from those screenshots. Try a closer crop of the table, or type the values.');
    let n = 0, notes = [];
    r.rows.forEach(x => { if (x.q === 'note' || !CAL_Q[x.q]) { if (x.note) notes.push(`${x.id || ''}: ${x.note}`); return; } if (!isFinite(+x.value)) return; c.rows.push({ id: String(x.id || ''), q: x.q, b: +x.value, scen: CAL_Q[x.q].scen === 'steady' ? 'steady' : (CAL_SC[x.scen] ? x.scen : 'trip'), src: kind === 'in' ? 'input' : 'output' }); n++; });
    if (notes.length) c.notes = (c.notes ? c.notes + '\n' : '') + notes.join('\n');
    touch(); toast(`${n} value(s) read${notes.length ? ', ' + notes.length + ' input note(s) saved' : ''}. Check them against the screenshot, fix the item names if needed, then read the comparison.`); calRender();
  } finally { CAL.busy = false; }
}
function calThumbs(kind) { return CAL.imgs[kind].map((f, i) => `<span class="calth"><img src="${f.url}" alt="screenshot"><button class="btn sm" data-calx="${kind}.${i}" title="Remove">&times;</button></span>`).join(''); }
function calRender() {
  const pane = document.getElementById('calPane'); if (!pane) return; const c = calData(); Object.keys(calRunCache).forEach(k => delete calRunCache[k]);
  let rows = []; try { rows = calRows(); } catch (e) { console.error(e); }
  const st = calStats(rows), sug = calSuggest(rows), opt = (m, v) => Object.keys(m).map(k => `<option value="${k}" ${k === v ? 'selected' : ''}>${typeof m[k] === 'string' ? m[k] : m[k].n}</option>`).join('');
  const body = rows.map(({ r, o, s }, i) => `<tr><td><input class="in" style="width:96px" data-calf="${i}.id" value="${esc(r.id)}"></td><td><select class="in" style="width:170px" data-calf="${i}.q">${opt(CAL_Q, r.q)}</select></td><td><select class="in" style="width:130px" data-calf="${i}.scen">${opt(CAL_SC, r.scen || 'steady')}</select></td><td><input class="in" style="width:80px" data-calf="${i}.b" value="${r.b ?? ''}"></td><td class="n">${o.err ? '-' : (+o.v).toFixed(2)}</td><td class="n">${o.err || num(r.b) === null ? '-' : ((o.v - r.b) >= 0 ? '+' : '') + (o.v - r.b).toFixed(2)}</td><td class="n">${o.err || !num(r.b) ? '-' : ((o.v - r.b) / r.b * 100).toFixed(1) + '%'}</td><td><b style="color:${s.c}">${esc(s.t)}</b></td><td class="hint">${esc(CAL_Q[r.q] ? CAL_Q[r.q].u : '')}</td><td><button class="btn sm" data-calx="row.${i}" title="Remove row">&times;</button></td></tr>`).join('');
  pane.innerHTML = `<div class="sec"><h3>Bentley calibration</h3><p class="muted small">Use this to prove the P&amp;ID model against WaterGEMS (steady state) and HAMMER (transient). Give it screenshots of the Bentley <b>input</b> and <b>output</b>, or type the values; the model is run for the same items and the difference, pass / check status and suggested calibration changes are shown. Tolerances are editable per row through the quantity defaults: flow 2%, pressure 2% or 5 kPa, surge 8-10%.</p>
  <div class="hform" style="gap:14px;align-items:flex-start;flex-wrap:wrap"><div class="calbox"><b>1. Bentley input screenshots</b><div class="hint">Pipe table, pump curve, tank levels, wave speed, demands.</div><div>${calThumbs('in')}</div><input type="file" accept="image/*" multiple data-calup="in"><button class="btn sm" data-cala="read-in">Read input notes</button></div>
  <div class="calbox"><b>2. Bentley output screenshots</b><div class="hint">Node / pipe / pump result tables, HAMMER max / min envelope.</div><div>${calThumbs('out')}</div><input type="file" accept="image/*" multiple data-calup="out"><button class="btn pri sm" data-cala="read-out">Read results into the table</button></div>
  <div class="calbox" style="flex:1;min-width:260px"><b>Bentley run details</b><div class="hform"><label>Software and version<input class="in" data-calnote="sw" value="${esc(c.sw)}"></label></div><label>Notes (scenario, friction method, wave speed, pump curve points)<textarea class="in" rows="4" style="width:100%" data-calnote="notes">${esc(c.notes)}</textarea></label></div></div></div>
  <div class="sec"><h3>Comparison</h3>${st ? `<div class="banner ${st.pass === st.n ? 'ok' : 'err'}" style="margin:6px 0"><b>${st.pass} of ${st.n}</b> values inside tolerance. Mean difference ${st.mape.toFixed(1)}%, worst ${st.worst.toFixed(1)}%.</div>` : '<p class="muted small">No values to compare yet.</p>'}
  <div class="tw"><table class="t"><thead><tr><th>Item (id)</th><th>Quantity</th><th>Scenario</th><th>Bentley</th><th>This model</th><th>Difference</th><th>%</th><th>Status</th><th>Unit</th><th></th></tr></thead><tbody>${body || '<tr><td colspan="10" class="muted">No rows. Read a screenshot or add a row.</td></tr>'}</tbody></table></div>
  <div class="row" style="gap:8px;margin-top:8px"><button class="btn sm" data-cala="add">Add row</button><button class="btn sm" data-cala="run">Re-run comparison</button><button class="btn sm" data-cala="xls">Export report (Excel)</button><button class="btn sm" data-cala="clear">Clear rows</button></div>
  <p class="muted small">Item ids: pump (P-101), line (L-003, for flow, velocity, head loss and surge), node (N-01 from the Hydraulics tab, or an element tag such as NRV-101). For surge use "Surge: maximum / minimum pressure" with the node or line, or the word <i>all</i> for the system maximum / minimum.</p></div>
  <div class="sec"><h3>What to change to calibrate</h3><ul class="small">${sug.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  pane.onchange = ev => { const t = ev.target;
    if (t.dataset.calf) { const [i, k] = t.dataset.calf.split('.'); const r = c.rows[+i]; r[k] = k === 'b' ? (t.value === '' ? null : +t.value) : t.value; if (k === 'q') r.scen = CAL_Q[r.q].scen === 'steady' ? 'steady' : (r.scen === 'steady' ? 'trip' : r.scen); touch(); calRender(); }
    else if (t.dataset.calnote) { c[t.dataset.calnote] = t.value; touch(); }
    else if (t.dataset.calup) { const kind = t.dataset.calup; [...t.files].forEach(f => CAL.imgs[kind].push({ file: f, url: URL.createObjectURL(f) })); calRender(); } };
  pane.onclick = ev => { const b = ev.target.closest('[data-cala],[data-calx]'); if (!b) return;
    if (b.dataset.calx) { const [k, i] = b.dataset.calx.split('.'); if (k === 'row') c.rows.splice(+i, 1); else CAL.imgs[k].splice(+i, 1); touch(); calRender(); return; }
    const a = b.dataset.cala; if (a === 'add') { c.rows.push({ id: '', q: 'pump_flow', scen: 'steady', b: null }); calRender(); } else if (a === 'run') calRender(); else if (a === 'clear') { c.rows = []; touch(); calRender(); } else if (a === 'read-in') calRead('in'); else if (a === 'read-out') calRead('out'); else if (a === 'xls') calXls(rows, sug, st); };
}
function calXls(rows, sug, st) {
  if (typeof XLSX === 'undefined') return toast('The Excel library did not load (needs internet).'); const c = calData();
  const a = [['Bentley calibration report'], ['Project', S.project.name], ['Bentley software', c.sw], ['Notes', c.notes], [], ['Item', 'Quantity', 'Scenario', 'Bentley', 'This model', 'Difference', '%', 'Status', 'Unit']];
  rows.forEach(({ r, o, s }) => a.push([r.id, CAL_Q[r.q].n, CAL_SC[r.scen || 'steady'], num(r.b), o.err ? o.err : +(+o.v).toFixed(3), o.err || num(r.b) === null ? '' : +(o.v - r.b).toFixed(3), o.err || !num(r.b) ? '' : +((o.v - r.b) / r.b * 100).toFixed(2), s.t, CAL_Q[r.q].u]));
  a.push([], ['Summary', st ? `${st.pass} of ${st.n} inside tolerance; mean difference ${st.mape.toFixed(1)}%` : 'no comparisons'], []); sug.forEach(x => a.push(['Suggestion', x]));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), 'Calibration'); XLSX.writeFile(wb, (S.project.drawing_no || 'PID') + '_bentley_calibration.xlsx');
}
