/* ================= Build stages, progress chart (System information tab), System Review tab, item links, pump duty check =================
   Order of work (the order of the tabs): P&ID -> System information -> Isometric -> Diagram logic -> Pump selection -> NPSH -> Valve sizing
   -> Hydraulics -> Mitigation -> System Review.  Every stage is scored from the model itself (no typing of percentages). */

const STG_PID_RULES = new Set(['STRUCT', 'TEE-3', 'INLINE-2', 'NOT-INLINE', 'VALVE-ON-BEND', 'BEND-COUNT', 'BEND-2', 'UNCONFIRMED', 'ISLAND', 'NO-SOURCE', 'DEAD-END', 'PARALLEL-LINES', 'BACKFLOW-IV',
  'PUMP-SUCTION', 'PUMP-PRESSURE', 'PUMP-NRV', 'PUMP-ORDER', 'PUMP-ISO', 'PUMP-SUC-NRV', 'PUMP-SUC-ISO', 'TEE-BRANCH', 'REDUCER', 'CV-ISO-UP', 'CV-ISO-DN', 'FT-ISO', 'AV-TEE', 'SV-TEE', 'PRV-TEE', 'SV-DISCH', 'UV']);
const STG_ISO_RULES = new Set(['BEND-FLAT', 'BEND-JOG', 'FT-LAYOUT', 'AV-LOC', 'SV-LOC']);
const STGC = { sig: '', steady: null, mit: null, mitSig: '' };

function stgSig() { try { return JSON.stringify([S.elements, S.lines, S.defaults, S.sys, S.fluids, S.pumpSel && [S.pumpSel.curve, S.pumpSel.src]]); } catch (e) { return String(Math.random()); } }
function stgItem(sev, msg, id, tab) { return { sev, msg, id: id || '', tab: tab || '' }; }
const stgPct = (a, b) => b > 0 ? Math.max(0, Math.min(100, Math.round(100 * a / b))) : 0;

/* ---- the scoring of each stage ---- */
function stgCalcOne(k) {
  const items = []; let pct = 0, summary = '', ran = true;
  const fnd = (view.findings || []);
  if (k === 'pid') {
    const n = S.elements.length + S.lines.length, pf = fnd.filter(f => STG_PID_RULES.has(f.rule) && f.sev !== 'QUESTION'), flag = new Set(); pf.forEach(f => (f.ids || []).forEach(i => flag.add(i)));
    pf.sort((a, b) => ORDER[a.sev] - ORDER[b.sev]).forEach(f => items.push(stgItem(f.sev === 'ERROR' ? 'err' : 'warn', f.msg, (f.ids || [])[0], 'pid')));
    pct = n ? stgPct(n - flag.size, n) : 0; summary = n ? `${S.elements.length} items, ${S.lines.length} lines; ${flag.size} with a connection or symbol issue` : 'Nothing drawn yet';
    const unc = S.elements.filter(e => e.status === 'unconfirmed' || e.confirmed === false).length; if (unc) summary += `; ${unc} symbols to confirm`;
  } else if (k === 'sys') {
    const miss = missingItems(), req = S.elements.reduce((a, e) => a + (tdef(e).req || []).length, 0) + S.lines.length * LINE_REQ.length, y = sysData(), d = S.defaults || {}, fl = sysFluidInfo();
    const sysReq = [['Design flow', num(y.flow_ls) > 0, 'Enter the design flow in System information.'], ['Fluid and temperature', !!fl.f && fl.T !== null, 'Choose the fluid.'], ['Default pipe material', !!(d.material || d.pipe_material), 'Set the default pipe material.'], ['Default DN', num(d.dn) > 0, 'Set the default DN.'], ['Default PN', num(d.pressure_class) > 0 || num(d.pn) > 0, 'Set the default PN.'], ['Project title and site', !!(S.project && S.project.name && S.project.site), 'Fill in the project title and site on the Data tab.']];
    const sm = sysReq.filter(x => !x[1]); sm.forEach(x => items.push(stgItem('warn', x[2], '', 'sys')));
    miss.slice(0, 40).forEach(m => items.push(stgItem('warn', `${m.target}: ${m.prompt}`, m.target, 'sys')));
    const tot = req + sysReq.length; pct = tot ? stgPct(tot - miss.length - sm.length, tot) : 0; summary = `${miss.length + sm.length} of ${tot} required data items still empty`;
  } else if (k === 'iso') {
    const key = S.elements.filter(e => ['tank', 'pump', 'terminal'].includes(e.type)), noLen = S.lines.filter(l => !has(lget(l, 'length_m'))), noEl = key.filter(e => !has(e.elev_m) && !has(e.base_elev_m));
    noLen.forEach(l => items.push(stgItem('warn', `${l.id}: length not entered (drives friction loss).`, l.id, 'iso'))); noEl.forEach(e => items.push(stgItem('warn', `${e.id}: elevation (m RL) not entered (drives static head).`, e.id, 'iso')));
    fnd.filter(f => STG_ISO_RULES.has(f.rule)).forEach(f => items.push(stgItem('warn', f.msg, (f.ids || [])[0], 'iso')));
    const tot = S.lines.length + key.length; pct = tot ? stgPct(tot - noLen.length - noEl.length, tot) : 0; summary = `${noLen.length} lines without a length, ${noEl.length} of ${key.length} tanks / pumps without an elevation`;
  } else if (k === 'logic') {
    const R = lgReview(); if (R.err) { items.push(stgItem('err', R.err, '', 'logic')); pct = 0; summary = 'Could not review the flow paths'; }
    else { const er = R.F.filter(f => f.sev === 'ERR'), wa = R.F.filter(f => f.sev === 'WARN'); er.forEach(f => items.push(stgItem('err', `${f.topic}: ${f.text}`, f.id, 'logic'))); wa.forEach(f => items.push(stgItem('warn', `${f.topic}: ${f.text}`, f.id, 'logic')));
      pct = R.routes.length ? Math.max(10, 100 - 25 * er.length - 3 * wa.length) : 0; summary = `${R.routes.length} routes, ${er.length} errors, ${wa.length} warnings`; }
  } else if (k === 'pump') {
    const pumps = S.elements.filter(e => e.type === 'pump'); if (!pumps.length) { summary = 'No pump drawn'; items.push(stgItem('err', 'No pump is drawn.', '', 'pid')); }
    else { const d = pmData(), c = pmCalc(d), iss = pmCurveIssues(d, c), gp = pmGroupPumps(d); let s = 25;
      if (d.src === 'vendor') s += 25; else items.push(stgItem('warn', 'The pump curve is generated from the P&ID duty point, not from a supplier curve. Paste the vendor curve on the Pump selection tab.', gp[0] && gp[0].id, 'pump'));
      const Qd = num(sysData().flow_ls), hi = c.ops.hi[c.N - 1], lo = c.ops.lo[c.N - 1]; if (Qd > 0 && hi && !hi.none && hi.Q >= Qd * .98) s += 25; else items.push(stgItem('err', `All ${c.N} pumps deliver only ${hi && !hi.none ? hi.Q.toFixed(1) : '0'} ${fL()} at the highest static head, short of the ${Qd > 0 ? Qd : '?'} ${fL()} design flow.`, gp[0] && gp[0].id, 'pump'));
      iss.forEach(x => items.push(stgItem(x[0], x[1], gp[0] && gp[0].id, 'pump'))); if (!iss.some(x => x[0] === 'err')) s += 25;
      [...c.ops.lo, ...c.ops.hi].filter(o => !o.none && /Beyond|Above 120/.test(o.status)).slice(0, 1).forEach(o => items.push(stgItem('warn', `${o.n} pump(s): ${o.status}.`, gp[0] && gp[0].id, 'pump')));
      pct = s; summary = `${pumps.length} pumps; curve ${d.src === 'vendor' ? 'from the supplier' : 'generated'}; ${iss.length} curve issues`; }
  } else if (k === 'npsh') {
    const pumps = S.elements.filter(e => e.type === 'pump'); if (!pumps.length) { summary = 'No pump drawn'; }
    else { const d = pmData(), c = pmCalc(d), rows = c.sc.rows, gp = pmGroupPumps(d); if (!c.fit.hasNp) items.push(stgItem('warn', 'NPSHr is not entered in the pump curve table, so NPSH margin cannot be checked.', gp[0] && gp[0].id, 'npsh'));
      rows.filter(r => !r.ok).forEach(r => items.push(stgItem(/CAVITATION/.test(r.status) ? 'err' : 'warn', `${r.n} pump(s) running: ${r.status}${r.margin !== null ? ` (margin ${r.margin.toFixed(1)} m)` : ''}.`, gp[0] && gp[0].id, 'npsh')));
      pct = rows.length ? stgPct(rows.filter(r => r.ok).length, rows.length) : 0; if (!c.fit.hasNp) pct = Math.min(pct, 40); summary = `${rows.filter(r => r.ok).length} of ${rows.length} pump-count cases have adequate NPSH margin`; }
  } else if (k === 'valve') {
    const V = S.elements.filter(e => ['control_valve', 'isolation_valve', 'check_valve', 'air_valve', 'scour_valve'].includes(e.type)), noDn = V.filter(e => !(num(e.dn) > 0 || (ins(e.id)[0] || outs(e.id)[0]) && num(lget(ins(e.id)[0] || outs(e.id)[0], 'dn')) > 0)), CV = V.filter(e => e.type === 'control_valve'), noCv = CV.filter(e => !has(e.cv_series) && !has(e.cv_kv));
    noDn.forEach(e => items.push(stgItem('warn', `${e.id}: no size (DN).`, e.id, 'valve'))); noCv.forEach(e => items.push(stgItem('warn', `${e.id}: control valve not selected (no series / Kv): open it on the Valve sizing tab.`, e.id, 'valve')));
    fnd.filter(f => f.rule === 'VALVE-SIZE' || f.rule === 'PN-LOW').forEach(f => items.push(stgItem(f.sev === 'ERROR' ? 'err' : 'warn', f.msg, (f.ids || [])[0], 'valve')));
    const tot = V.length + CV.length; pct = tot ? stgPct(tot - noDn.length - noCv.length - fnd.filter(f => f.rule === 'VALVE-SIZE').length, tot) : 0; summary = `${V.length} valves, ${CV.length} control valves; ${noDn.length} without a size, ${noCv.length} control valves not selected`;
  } else if (k === 'hyd') {
    const sg = stgSig(); if (STGC.sig !== sg || !STGC.steady) { const keep = HYD.last; try { STGC.steady = hydRun('steady'); } catch (e) { STGC.steady = { error: e.message }; } HYD.last = keep; STGC.sig = sg; }
    const r = STGC.steady; if (r.error) { items.push(stgItem('err', r.error, '', 'hyd')); summary = 'Steady state could not run'; pct = 0; }
    else { const P = r.steady.pipes, bad = new Set(); (r.findings || []).forEach(f => { (f.ids || []).forEach(i => bad.add(i)); items.push(stgItem(/ERR/i.test(f.sev) ? 'err' : 'warn', f.msg, (f.ids || [])[0], 'hyd')); });
      if (!r.steady.conv) items.push(stgItem('warn', 'The steady-state solver did not fully converge.', '', 'hyd')); pct = P.length ? stgPct(P.length - [...bad].filter(i => P.some(p => p.id === i)).length, P.length) : 0; summary = `${P.length} pipes solved; ${(r.findings || []).length} findings (steady state)`; }
  } else if (k === 'mit') {
    if (STGC.mit && STGC.mitSig === stgSig()) { const rows = STGC.mit; rows.forEach(r => { if (r.err) items.push(stgItem('err', `${r.k}: ${r.err}`, '', 'mit')); else if (!r.ok) items.push(stgItem('err', `Surge case "${r.k}": ${r.over && r.over.length ? 'pressure above the allowance in ' + r.over.slice(0, 4).join(', ') : 'pressure outside the limits'}; maximum ${Math.round(r.pmax)} kPa, minimum ${Math.round(r.pmin)} kPa${r.cav ? '; column separation' : ''}.`, r.worst && r.worst.id, 'mit')); });
      pct = rows.length ? stgPct(rows.filter(r => !r.err && r.ok).length, rows.length) : 0; summary = `${rows.filter(r => !r.err && r.ok).length} of ${rows.length} surge cases pass`; }
    else { ran = false; summary = 'Surge cases not run for the current model'; }
  }
  const er = items.filter(i => i.sev === 'err').length, wa = items.filter(i => i.sev === 'warn').length;
  const status = !ran ? 'todo' : pct === 0 && !items.length && !summary ? 'todo' : er ? 'err' : (pct >= 100 && !wa) ? 'ok' : pct >= 95 && !wa ? 'ok' : 'warn';
  return { pct: ran ? pct : null, items, summary, status, ran, er, wa };
}
const STG_DEF = [
  { k: 'pid', n: 1, name: 'P&ID', tab: 'pid', what: 'Symbols confirmed, every pipe joined, valves and instruments in line, pump protection drawn.' },
  { k: 'sys', n: 2, name: 'System information', tab: 'sys', what: 'Design flow, fluid, defaults and every required item and line data field.' },
  { k: 'iso', n: 3, name: 'Isometric views', tab: 'iso', what: 'Lengths, elevations and layout so static head and friction are real.' },
  { k: 'logic', n: 4, name: 'Diagram logic', tab: 'logic', what: 'Every pump has a route to a tank; start-up, valve and check-valve logic reviewed.' },
  { k: 'pump', n: 5, name: 'Pump selection', tab: 'pump', what: 'Supplier curve, duty met, curve data healthy.' },
  { k: 'npsh', n: 6, name: 'NPSH', tab: 'npsh', what: 'NPSHa exceeds NPSHr plus margin at every pump count.' },
  { k: 'valve', n: 7, name: 'Valve sizing', tab: 'valve', what: 'Every valve sized; control valves selected; no sizing warnings.' },
  { k: 'hyd', n: 8, name: 'Hydraulics (steady state)', tab: 'hyd', what: 'Velocity, pressure and flow inside the criteria on every pipe.' },
  { k: 'mit', n: 9, name: 'Mitigation (surge)', tab: 'mit', what: 'Surge cases run; pressures inside pipe rating and above vacuum.' },
];
const STG_COMMENTS = [
  ['Your order is sound: P&ID, System information, Isometric, Diagram logic, then the equipment stages.', 'Only two moves are worth making. (a) Hydraulics (steady) should come <b>before Valve sizing</b>, because a control valve is sized from the flow and pressure drop the steady run gives it; size valves by the default rules first, then confirm after the steady run. (b) Treat Pump selection, Hydraulics and Valve sizing as a loop, not a line: pump duty depends on the system curve, and the system curve depends on valve losses.'],
  ['Hydraulics covers two different jobs.', 'Steady state belongs before Valve sizing; the surge (transient) runs belong <b>after</b> pump, valve and air valve choices, because the surge depends on them. Label them "Hydraulics (steady)" and "Hydraulics (surge)" so the progress chart can track them separately. Mitigation is the surge loop: run, fix, re-run.'],
  ['Add an operating-modes stage: Water balance.', 'Tank rules decide which pumps run and where the water goes, which sets each pump\'s duty and the flows the valves see. It fits straight after Diagram logic and before Pump selection.'],
  ['Names.', '"Isometric check view" is really the elevations and lengths stage: "Isometric and elevations" says what it feeds. "General instructions" is help, not a stage. Spool drawings, the Excel lists and Bentley calibration are outputs or verification: do them after System Review is Accepted or Updated.'],
  ['Close the loop with System Review.', 'It should be the last tab, and any edit after a review should put it back to "not reviewed" (this tool marks the review stale when the model changes).'],
];

function stgCalc() { return STG_DEF.map(d => { let r; try { r = stgCalcOne(d.k); } catch (e) { console.error(d.k, e); r = { pct: 0, items: [stgItem('err', 'Could not be assessed: ' + e.message, '', d.tab)], summary: 'Could not be assessed', status: 'err', ran: true, er: 1, wa: 0 }; } return { ...d, ...r }; }); }
const STG_COL = { ok: '#16a34a', warn: '#d97706', err: '#dc2626', todo: '#94a3b8' };
const STG_TXT = { ok: 'Complete', warn: 'Needs work', err: 'Errors', todo: 'Not run' };

function stgLinkTag(id, tab, text) { return id ? `<a href="#" class="idlink" data-stgid="${esc(id)}" data-stgtab="${esc(tab || '')}">${esc(text || id)}</a>` : ''; }
function stgChartHTML(st, opt) {
  st = st || stgCalc(); opt = opt || {}; const done = st.filter(x => x.ran), avg = Math.round(st.reduce((a, x) => a + (x.pct || 0), 0) / st.length);
  const bars = st.map(x => { const col = STG_COL[x.status], top = x.items.slice(0, opt.n || 3);
    return `<div style="display:grid;grid-template-columns:200px 1fr 70px 90px;gap:8px;align-items:center;margin:7px 0"><div><b>${x.n}. ${esc(x.name)}</b><div class="muted small">${esc(x.what)}</div></div>
      <div><div style="height:16px;background:#e2e8f0;border-radius:8px;overflow:hidden"><div style="height:100%;width:${x.pct || 0}%;background:${col}"></div></div><div class="muted small" style="margin-top:2px">${esc(x.summary)}</div></div>
      <div style="font-weight:800;font-size:17px;color:${col};text-align:right">${x.pct === null ? '–' : x.pct + '%'}</div><div><button class="btn sm" data-stgtab="${x.tab}">${STG_TXT[x.status]} &rarr;</button></div></div>
      ${top.length ? `<ul class="small" style="margin:0 0 4px 210px;padding-left:16px">${top.map(i => `<li style="color:${i.sev === 'err' ? '#b91c1c' : '#92400e'}">${i.id ? stgLinkTag(i.id, i.tab || x.tab) + ': ' : ''}${esc(String(i.msg).replace(/<[^>]+>/g, '').slice(0, 170))}</li>`).join('')}${x.items.length > top.length ? `<li class="muted">+ ${x.items.length - top.length} more on the ${esc(x.name)} tab</li>` : ''}</ul>` : ''}`; }).join('');
  return `<div class="sec" id="stgChart"><h3>System design progress <span class="hint">where the model is complete, and where information is missing or wrong</span></h3>
    <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin:4px 0 8px"><div style="font-size:30px;font-weight:800">${avg}%</div><div class="muted small">overall (${done.length} of ${st.length} stages scored; surge cases are scored once run)</div>
      <button class="btn sm pri" data-stgact="runall">Run all checks</button><button class="btn sm" data-stgtab="rev">Open System Review</button></div>${bars}
    <details style="margin-top:8px"><summary><b>Review of the stage order and labels</b></summary><div class="small" style="margin-top:6px"><div class="muted">Recommended order: <b>P&ID &rarr; System information &rarr; Isometric &amp; elevations &rarr; Diagram logic &rarr; Water balance &rarr; Pump selection &rarr; NPSH &rarr; Hydraulics (steady) &rarr; Valve sizing &rarr; Hydraulics (surge) / Mitigation &rarr; System Review</b></div>
    ${STG_COMMENTS.map(c => `<p style="margin:6px 0"><b>${c[0]}</b> ${c[1]}</p>`).join('')}</div></details></div>`;
}
/* the chart sits at the top of System information */
const sysRender0 = sysRender;
sysRender = function () { sysRender0(); const el = $('#sysPane'); if (!el) return; try { el.insertAdjacentHTML('afterbegin', stgChartHTML()); } catch (e) { console.error(e); } };

/* ---- run everything that is slow (steady hydraulics, surge cases) ---- */
function stgRunAll(done) {
  const go = () => { const keep = HYD.last; try { STGC.steady = null; STGC.sig = ''; try { STGC.mit = mitAssess(); STGC.mitSig = stgSig(); } catch (e) { STGC.mit = [{ k: 'surge', err: e.message }]; STGC.mitSig = stgSig(); } } finally { HYD.last = keep; } if (done) done(); };
  try { busyRun('Running the steady-state and surge checks', go); } catch (e) { go(); }
}

/* ================= System Review tab ================= */
const REV = { outcome: null, ai: '', sig: '' };
function stgOutcome(st) {
  const crit = [], upd = [];
  st.forEach(x => { if (!x.ran) { upd.push(`${x.name}: not run yet.`); return; } if (x.er) crit.push(`${x.name}: ${x.er} error${x.er > 1 ? 's' : ''}.`); if (x.pct < 100 || x.wa) upd.push(`${x.name}: ${x.pct}% complete, ${x.wa} warning${x.wa === 1 ? '' : 's'}.`); });
  const low = st.filter(x => x.ran && x.pct < 50 && ['pid', 'sys', 'iso', 'pump', 'valve', 'mit'].includes(x.k));
  const cnt = (view.findings || []).filter(f => f.sev === 'ERROR').length;
  let out = 'Accepted'; if (crit.length || low.length) out = 'Rejected'; else if (upd.length || (view.findings || []).some(f => f.sev === 'WARN')) out = 'Update with Comments';
  return { out, crit, upd, low, cnt };
}
function stgRecs(st) {   // prioritised recommendations, each linked to its item
  const R = []; st.forEach(x => x.items.forEach(i => R.push({ p: i.sev === 'err' ? 1 : 2, stage: x, ...i }))); R.sort((a, b) => a.p - b.p || a.stage.n - b.stage.n);
  const q = (view.findings || []).filter(f => f.sev === 'QUESTION').length; return { list: R, q };
}
function stgReviewRender() {
  const el = $('#revPane'); if (!el) return; const sg = stgSig(), st = stgCalc(), o = stgOutcome(st), rc = stgRecs(st), stale = REV.sig && REV.sig !== sg, col = { Accepted: '#16a34a', 'Update with Comments': '#d97706', Rejected: '#dc2626' }[o.out];
  const mitRan = st.find(x => x.k === 'mit').ran;
  const rows = st.map(x => `<tr><td><b>${x.n}. ${esc(x.name)}</b></td><td style="color:${STG_COL[x.status]};font-weight:700">${STG_TXT[x.status]}</td><td class="n">${x.pct === null ? '–' : x.pct + '%'}</td><td>${esc(x.summary)}</td><td class="n">${x.er}</td><td class="n">${x.wa}</td></tr>`).join('');
  const recs = rc.list.slice(0, 60).map((r, i) => `<tr><td class="n">${i + 1}</td><td style="color:${r.sev === 'err' ? '#dc2626' : '#d97706'};font-weight:700">${r.sev === 'err' ? 'Must fix' : 'Should fix'}</td><td>${esc(r.stage.name)}</td><td>${r.id ? stgLinkTag(r.id, r.tab || r.stage.tab) : ''}</td><td>${esc(String(r.msg).replace(/<[^>]+>/g, ''))}</td></tr>`).join('');
  el.innerHTML = `<div class="pmpane"><div class="sec"><h3>System Review <span class="hint">summary report of every stage</span></h3>
    <div class="banner" style="border-left:8px solid ${col};background:#f8fafc;padding:12px 16px;margin:6px 0"><div style="font-size:26px;font-weight:800;color:${col}">${o.out.toUpperCase()}</div>
      <div class="small">${o.out === 'Accepted' ? 'Every stage is complete with no errors or warnings. Questions still open: ' + rc.q + '.' : o.out === 'Rejected' ? 'Not ready to issue: ' + (o.crit.concat(o.low.map(x => x.name + ' is under 50% complete.')).slice(0, 5).join(' ')) : 'Usable with the comments below: ' + o.upd.slice(0, 4).join(' ')}</div>
      ${!mitRan ? '<div class="small" style="margin-top:4px;color:#92400e"><b>The surge cases have not been run for this model,</b> so the review cannot be Accepted yet. Press Run full review.</div>' : ''}
      ${stale ? '<div class="small" style="color:#b91c1c;margin-top:4px"><b>The model has changed since this review was run.</b> Run the review again.</div>' : ''}</div>
    <div class="row" style="gap:8px;margin:6px 0"><button class="btn pri" data-stgact="review">Run full review</button><button class="btn" data-stgact="ai">Ask the AI for engineering commentary</button><button class="btn" data-stgact="print">Print / save as PDF</button><button class="btn" data-stgact="html">Download report (.html)</button></div>
    <div id="revAI">${REV.ai ? `<div class="banner" style="white-space:pre-wrap"><b>AI commentary</b> <span class="muted small">(written from the results below: check it against the supplier data)</span>\n${esc(REV.ai)}</div>` : ''}</div></div>
    <div class="sec"><h3>Stage results</h3><div class="tw"><table class="t"><thead><tr><th>Stage</th><th>Result</th><th>Complete</th><th>Summary</th><th>Errors</th><th>Warnings</th></tr></thead><tbody>${rows}</tbody></table></div></div>
    <div class="sec"><h3>Recommendations <span class="hint">in priority order; click an item to open it and amend it</span></h3>${recs ? `<div class="tw"><table class="t"><thead><tr><th>#</th><th>Priority</th><th>Stage</th><th>Item</th><th>Recommendation</th></tr></thead><tbody>${recs}</tbody></table></div>${rc.list.length > 60 ? `<div class="muted small">+ ${rc.list.length - 60} more.</div>` : ''}` : '<div class="muted">No open errors or warnings.</div>'}
      <div class="muted small" style="margin-top:6px">${rc.q} open engineering questions are listed on the Checks tab (they do not block acceptance).</div></div>
    <div class="sec"><h3>How the outcome is decided</h3><ul class="small"><li><b>Rejected</b>: any stage has an error (for example a pipe over its pressure rating, a pump that cannot deliver the design flow, NPSH below NPSHr, a surge case outside the limits, an unjoined pipe) or a stage is under 50% complete.</li><li><b>Update with Comments</b>: no errors, but a stage is incomplete, has warnings, or the surge cases have not been run.</li><li><b>Accepted</b>: every stage complete, surge cases run and passing, no errors or warnings.</li></ul></div></div>`;
}
function stgReportHTML() {
  const st = stgCalc(), o = stgOutcome(st), rc = stgRecs(st), p = S.project || {};
  return `<!doctype html><meta charset="utf-8"><title>System Review</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #bbb;padding:4px 6px;text-align:left}h1{margin:0}.o{font-size:28px;font-weight:800}</style>
  <h1>System Review</h1><div>${esc(p.name || '')} &middot; ${esc(p.drawing_no || '')} rev ${esc(p.revision || '')} &middot; ${esc(p.site || '')} &middot; ${new Date().toLocaleString()}</div><p class="o">${o.out.toUpperCase()}</p>
  <h3>Stage results</h3><table><tr><th>Stage</th><th>Result</th><th>Complete</th><th>Summary</th></tr>${st.map(x => `<tr><td>${x.n}. ${esc(x.name)}</td><td>${STG_TXT[x.status]}</td><td>${x.pct === null ? '-' : x.pct + '%'}</td><td>${esc(x.summary)}</td></tr>`).join('')}</table>
  <h3>Recommendations</h3><table><tr><th>#</th><th>Priority</th><th>Stage</th><th>Item</th><th>Recommendation</th></tr>${rc.list.map((r, i) => `<tr><td>${i + 1}</td><td>${r.sev === 'err' ? 'Must fix' : 'Should fix'}</td><td>${esc(r.stage.name)}</td><td>${esc(r.id)}</td><td>${esc(String(r.msg).replace(/<[^>]+>/g, ''))}</td></tr>`).join('')}</table>
  ${REV.ai ? `<h3>AI commentary</h3><pre style="white-space:pre-wrap;font-family:inherit">${esc(REV.ai)}</pre>` : ''}<p style="font-size:11px;color:#555">Screening review generated by Sketch to P&amp;ID Studio. It does not replace a checked design by a licensed engineer.</p>`;
}
async function stgAI() {
  const st = stgCalc(), o = stgOutcome(st), rc = stgRecs(st), box = $('#revAI'); if (!box) return; box.innerHTML = '<div class="hint">Asking the AI to review the results...</div>';
  const txt = `You are a senior hydraulic and mechanical engineer reviewing a mining water-conveyance system model (Western Australia). Write a concise review (plain text, no markdown, under 350 words) giving: 1) an overall verdict that agrees or disagrees with "${o.out}" and why, 2) the three most important things to fix first and the engineering reason, 3) anything the checks below cannot see that the engineer should still verify. Use the tags given (P-101, L-012 ...).\nStages:\n${st.map(x => `${x.n}. ${x.name}: ${x.status}, ${x.pct === null ? 'not run' : x.pct + '%'}; ${x.summary}`).join('\n')}\nTop findings:\n${rc.list.slice(0, 25).map(r => `- [${r.stage.name}] ${r.id ? r.id + ': ' : ''}${String(r.msg).replace(/<[^>]+>/g, '').slice(0, 220)}`).join('\n')}\nDesign flow ${sysData().flow_ls || 'not set'} L/s.`;
  try { REV.ai = (await AI.text(txt)).trim(); } catch (e) { REV.ai = ''; box.innerHTML = `<div class="banner err">The AI review could not run (${esc(e.message || e)}). Check the API key on the Project menu. The rule-based review above is unaffected.</div>`; return; }
  stgReviewRender();
}

/* ================= clicks: go to a tab / to an item ================= */
function stgGoTab(tab) { const b = $$('.dtab').find(x => x.dataset.d === tab); if (b) b.click(); }
function stgSelect(id, tab) {
  if (!id || !(E(id) || S.lines.find(l => l.id === id))) return;
  if (tab && view.dtab !== tab && ['pid', 'iso', 'logic', 'pump', 'npsh', 'valve', 'hyd', 'mit', 'sys'].includes(tab) && ['rev', 'sys'].includes(view.dtab)) { stgGoTab(tab); }
  view.sel = id; view.tab = 'item'; try { renderSide(); } catch (e) { console.error(e); }
  if (['pid', 'iso'].includes(view.dtab)) { try { renderDrawing(); locate(id); } catch (e) { } }
  toast(`${id} opened in the Item tab on the right. Edit it there.`);
}
document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-stgid],[data-stgtab],[data-stgact]'); if (!t) return;
  if (t.dataset.stgid) { ev.preventDefault(); stgSelect(t.dataset.stgid, t.dataset.stgtab); return; }
  if (t.dataset.stgact) { const a = t.dataset.stgact;
    if (a === 'runall') stgRunAll(() => { if (view.dtab === 'sys') sysRender(); });
    else if (a === 'review') stgRunAll(() => { REV.sig = stgSig(); REV.ai = ''; stgReviewRender(); });
    else if (a === 'ai') stgAI(); else if (a === 'print') { const w = window.open('', '_blank'); if (w) { w.document.write(stgReportHTML()); w.document.close(); setTimeout(() => w.print(), 400); } }
    else if (a === 'html') { const b = new Blob([stgReportHTML()], { type: 'text/html' }), u = URL.createObjectURL(b), a2 = document.createElement('a'); a2.href = u; a2.download = `system_review_${(S.project && S.project.drawing_no) || 'PID'}.html`; a2.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
    else if (a === 'pmdesign') stgPumpFix('design'); else if (a === 'pmrebuild') stgPumpFix('rebuild');
    return; }
  if (t.dataset.stgtab) stgGoTab(t.dataset.stgtab);
});

/* ================= every tag in a warning becomes a link to that item ================= */
const STGL = { busy: false, t: 0, obs: null };
function stgLinkify(root) {
  if (!root || STGL.busy) return; const ids = S.elements.map(e => e.id).concat(S.lines.map(l => l.id)).filter(x => x && x.length > 2); if (!ids.length) return;
  const set = new Set(ids), re = new RegExp('(?<![A-Za-z0-9_-])(' + ids.sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![A-Za-z0-9_-])', 'g');
  STGL.busy = true;
  try { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => { const p = n.parentElement; if (!p || !n.nodeValue || n.nodeValue.length < 3) return NodeFilter.FILTER_REJECT; if (p.closest('svg,input,textarea,select,button,a,script,style,option,canvas,.nolink,[contenteditable],.idlink,th')) return NodeFilter.FILTER_REJECT; re.lastIndex = 0; return re.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT; } }), nodes = []; let n; while ((n = w.nextNode()) && nodes.length < 1500) nodes.push(n);
    nodes.forEach(t => { const f = document.createDocumentFragment(); let last = 0, s = t.nodeValue; re.lastIndex = 0; let m; while ((m = re.exec(s))) { if (m.index > last) f.appendChild(document.createTextNode(s.slice(last, m.index))); const a = document.createElement('a'); a.href = '#'; a.className = 'idlink'; a.dataset.stgid = m[1]; a.title = 'Open ' + m[1] + ' to amend it'; a.textContent = m[1]; f.appendChild(a); last = m.index + m[1].length; } if (last < s.length) f.appendChild(document.createTextNode(s.slice(last))); t.parentNode.replaceChild(f, t); });
  } catch (e) { console.error(e); } finally { STGL.busy = false; if (STGL.obs) STGL.obs.takeRecords(); }
}
function stgLinkInit() {
  const v = document.getElementById('drViewer'); if (!v || STGL.obs) return;
  STGL.obs = new MutationObserver(() => { if (STGL.busy) return; clearTimeout(STGL.t); STGL.t = setTimeout(() => { const pane = { logic: 'logicPane', hyd: 'hydPane', pump: 'pumpPane', npsh: 'npshPane', valve: 'valvePane', mit: 'mitPane', sys: 'sysPane', rev: 'revPane', spool: 'spoolPane', cal: 'calPane' }[view.dtab]; if (pane) stgLinkify(document.getElementById(pane)); }, 250); });
  STGL.obs.observe(v, { childList: true, subtree: true });
}
setTimeout(stgLinkInit, 1500); document.addEventListener('DOMContentLoaded', () => setTimeout(stgLinkInit, 500));

/* ================= pump curve and duty check ================= */
function pmCurveIssues(d, c) {
  const out = [], fit = c.fit, rows = fit.rows, gp = pmGroupPumps(d), pe = gp[0] || {};
  if (rows.length < 3) out.push(['err', 'The pump curve has fewer than 3 usable points.']);
  for (let i = 1; i < rows.length; i++) if (rows[i][0] - rows[i - 1][0] < 1e-9) { out.push(['err', 'Two curve points have the same flow, which breaks the curve fit.']); break; }
  const all = c.ops.lo.concat(c.ops.hi).filter(o => !o.none), run = all.reduce((a, o) => Math.max(a, o.qp), 0);
  if (fit.Qmax > 0 && run > fit.Qmax * c.r * 1.001) out.push(['err', `The system asks each pump for ${fr(run, 1)} ${fL()}, beyond the last point of the pump curve (${fr(fit.Qmax, 1)} ${fL()}). The curve table is too short, or the duty flow on the P&ID pump is too small.`]);
  if (fit.hasEff) { const mx = Math.max(...rows.map(r => r[2] || 0)); if (mx <= 5) out.push(['err', `Efficiency values peak at ${mx}%. They look like fractions (0.75) rather than percent (75), which gives absurd power and 1% efficiency.`]); }
  const ee = num(pe.efficiency_pct); if (ee !== null && ee <= 5) out.push(['err', `${pe.id}: efficiency on the P&ID pump is ${ee}%. Enter it in percent (for example 75).`]);
  if (c.ops.lo[0] && c.ops.lo[0].none) out.push(['err', 'A single pump cannot lift the water to the static head (shut-off head below the static head). Only combined pumps or a higher-head pump will deliver.']);
  const hs = c.r * c.r * fit.hp(0); if (Math.max(c.Hlo, c.Hhi) > hs * .95) out.push(['warn', `Shut-off head ${hs.toFixed(0)} m is within 5% of the static head ${Math.max(c.Hlo, c.Hhi).toFixed(0)} m: the pump will run far back on its curve.`]);
  return out;
}
function stgDuty(d, c) {   // what the design calculation asks of each pump against what the pump data gives
  let desg = null; try { if (num(sysData().flow_ls) > 0) { desg = hydDesign(); if (desg.err) desg = null; } } catch (e) { desg = null; }
  const gp = pmGroupPumps(d), pe = gp[0]; if (!pe) return null; const want = desg && desg.pumps.find(x => x.id === pe.id), Qd = num(pe.duty_flow_ls), Hd = num(pe.duty_head_m), Hs = num(pe.shutoff_head_m), eta = num(pe.efficiency_pct);
  const atWant = want ? c.pump(want.Q) : null;
  return { pe, want, Qd, Hd, Hs, eta, atWant, short: want && atWant !== null ? want.H - atWant : null };
}
function stgPumpBanner(c, d) {
  const iss = pmCurveIssues(d, c), du = stgDuty(d, c); if (!du) return ''; const rows = [];
  if (du.want) rows.push(`<tr><td>P&amp;ID pump data (${stgLinkTag(du.pe.id, 'pump')})</td><td class="n">${du.Qd !== null ? fr(du.Qd, 1) : '–'}</td><td class="n">${du.Hd !== null ? du.Hd.toFixed(0) : '–'}</td><td class="n">${du.Hs !== null ? du.Hs.toFixed(0) : '–'}</td><td class="n">${du.eta !== null ? du.eta : '–'}</td></tr><tr><td>The system needs (design flow ${fr(num(sysData().flow_ls), 1)} ${fL()})</td><td class="n">${fr(du.want.Q, 1)}</td><td class="n">${du.want.H.toFixed(0)}</td><td class="n">–</td><td class="n">–</td></tr><tr><td>This tab's pump curve gives, at that flow</td><td class="n">${fr(du.want.Q, 1)}</td><td class="n">${du.atWant.toFixed(0)}</td><td class="n">${(c.r * c.r * c.fit.hp(0)).toFixed(0)}</td><td class="n">${c.fit.hasEff ? c.fit.ef(du.want.Q).toFixed(0) : '–'}</td></tr>`);
  const short = du.short !== null && du.short > 3, bad = iss.some(x => x[0] === 'err') || short; if (!iss.length && !short) return '';
  return `<div class="banner ${bad ? 'err' : ''}" style="margin:6px 0"><b>${short ? `Pump duty check: the pump curve is ${du.short.toFixed(0)} m short of what the system needs at ${fr(du.want.Q, 1)} ${fL()} per pump.` : 'Pump curve check'}</b>
    <ul class="small" style="margin:4px 0 4px 16px">${iss.map(x => `<li style="color:${x[0] === 'err' ? '#b91c1c' : '#92400e'}">${esc(x[1])}</li>`).join('')}${short ? `<li>The design calculation (pipework, static head, design flow) has moved on but the pump's duty head has not, or the curve on this tab is from an earlier duty. Either the pump is undersized for the system or its data is stale.</li>` : ''}</ul>
    ${du.want ? `<div class="tw"><table class="t"><thead><tr><th></th><th>Flow per pump (${fL()})</th><th>Head (m)</th><th>Shut-off (m)</th><th>Efficiency (%)</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>` : ''}
    <div class="row" style="gap:8px;margin-top:6px"><button class="btn sm pri" data-stgact="pmdesign">Set the P&amp;ID pump duty from the design calculation</button><button class="btn sm" data-stgact="pmrebuild">Rebuild a generic curve from that duty (drops a supplier curve)</button><span class="muted small">The first keeps your supplier curve and only updates the duty point it is checked against.</span></div></div>`;
}
function stgPumpFix(kind) {
  const d = pmData(); let desg = null; try { desg = hydDesign(); if (desg.err) { toast(desg.err); return; } } catch (e) { toast('Could not run the design calculation: ' + e.message); return; }
  const n = hydApplyDesign(desg); S.elements.filter(e => e.type === 'pump').forEach(e => { const x = num(e.efficiency_pct); if (x !== null && x <= 1) e.efficiency_pct = +(x * 100).toFixed(0); if (x !== null && x <= 5 && x > 1) e.efficiency_pct = 75; });
  if (kind === 'rebuild') { d.src = 'model'; } try { pmFromModel(true); } catch (e) { console.error(e); } touch(); if (view.dtab === 'pump') pumpRender(); toast(`${n} pump${n === 1 ? '' : 's'} set to the design duty. ${kind === 'rebuild' ? 'A generic curve was rebuilt from it: replace it with the supplier curve.' : 'Your curve was kept.'}`);
}
const pumpRender0 = pumpRender;
pumpRender = function () { pumpRender0(); const el = $('#pumpPane'); if (!el) return; try { const c = PM.calc, d = pmData(); if (c) { const h = stgPumpBanner(c, d); if (h) { const box = el.querySelector('.pmpane') || el; box.insertAdjacentHTML('afterbegin', h); } } } catch (e) { console.error(e); } };
