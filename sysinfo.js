/* System information (single source for the fluid and design basis) and the General instructions guide.
   Everything entered on the System information tab is read by the other tabs (pipe friction, pump selection, NPSH, surge) and by the checks and the AI review. */

function sysData() { if (typeof S === 'undefined' || !S) return {}; if (!S.sys) S.sys = {}; return S.sys; }
function sysFluid() {
  if (!S.fluids) S.fluids = {}; if (!S.defaults) S.defaults = {};
  let k = S.defaults.fluid; if (!k || !S.fluids[k]) { k = Object.keys(S.fluids)[0]; if (!k) { k = 'F1'; S.fluids.F1 = { preset: 'raw_fresh', name: REF.fluidPresets.raw_fresh.name }; } S.defaults.fluid = k; }
  return S.fluids[k];
}
function sysFluidInfo() { const f = sysFluid(), pr = REF.fluidPresets[f.preset] || {}; return { f, preset: pr, sg: num(f.sg) ?? pr.sg ?? 1, T: num(f.temp_c) ?? 25 }; }
function sysNuCalc(T, sg) { return 2.414e-5 * Math.pow(10, 247.8 / (T + 273.15 - 140)) * (1 + 3 * Math.max(0, sg - 1)) / (1000 * sg) * 1e6; }   // mm2/s
const mFromKPa = (kpa, sg) => kpa / (9.81 * (sg || 1)), kPaFromM = (m, sg) => m * 9.81 * (sg || 1);
function pfmt(kpa, sg) { const s = sg || sysFluidInfo().sg; return `${(kpa / (9.81 * s)).toFixed(1)} m (${Math.round(kpa)} kPa)`; }
function sysSummary() { const i = sysFluidInfo(), y = sysData(); return { fluid: i.preset.name || i.f.name, temperature_c: i.T, outside_temp_c: num(y.outside_c), density_kg_m3: Math.round(i.sg * 1000), viscosity_mm2_s: num(y.nu_mm2s) ?? +sysNuCalc(i.T, i.sg).toFixed(3), headloss_method: y.method === 'hw' ? 'Hazen-Williams' : 'Darcy-Weisbach with Colebrook-White', design_flow_ls: num(y.flow_ls), back_pressure_m_h2o: num(y.backp_m), min_air_valve_pressure_m: num(y.av_min_m) ?? 5, references: y.ref || {} }; }

const SYS_ROWS = [
  ['fluid', 'Fluid type', 'select', ''], ['temp', 'Fluid temperature', 'num', '°C'], ['outside', 'Outside (ambient) temperature', 'num', '°C'],
  ['density', 'Fluid density', 'num', 'kg/m³'], ['visc', 'Kinematic viscosity', 'num', 'mm²/s'], ['method', 'Head-loss method', 'select', ''],
  ['flow', 'Design flow', 'num', 'L/s'], ['backp', 'Discharge back pressure', 'num', 'm H2O'], ['avmin', 'Minimum steady pressure for air valves', 'num', 'm H2O'],
];
function sysChecks(out, F) {
  const y = sysData(), i = sysFluidInfo(), ref = y.ref || {}, add = (sev, code, msg) => out.push(F(sev, code, 'SYS', msg));
  if (!S.fluids || !Object.keys(S.fluids).length || !has(i.f.temp_c)) add('WARN', 'SYS-FLUID', 'System information: the fluid type and temperature are not set. Density and viscosity (and so friction, NPSH and surge wave speed) are using defaults.');
  const need = { fluid: has(i.f.preset), temp: has(i.f.temp_c), outside: has(y.outside_c), density: has(i.f.sg), visc: has(y.nu_mm2s), flow: has(y.flow_ls), backp: has(y.backp_m) };
  Object.keys(need).forEach(k => { if (need[k] && !has(ref[k])) add('INFO', 'SYS-REF', `System information: "${SYS_ROWS.find(r => r[0] === k)[1]}" has no source or reference. Say where the number came from.`); });
  if (!has(y.flow_ls)) add('WARN', 'SYS-FLOW', 'System information: enter the design flow (L/s). The pump head calculation and the pump check use it.');
  const dk = S.defaults && S.defaults.fluid; const odd = S.lines.filter(l => has(lget(l, 'fluid')) && lget(l, 'fluid') !== dk);
  if (odd.length) add('WARN', 'SYS-FLUID-LINE', `${odd.length} line(s) use a different fluid from the System information fluid (${odd.slice(0, 6).map(l => l.id).join(', ')}). Confirm this is intended, otherwise set them to the project fluid.`);
  const Qd = num(y.flow_ls); const pumps = S.elements.filter(e => e.type === 'pump'), tot = pumps.reduce((s, p) => s + (num(p.duty_flow_ls) || 0), 0);
  if (Qd && pumps.length && tot > 0) { const nPar = Math.max(1, pumps.filter(p => !(HYD && HYD.p && HYD.p.off && HYD.p.off[p.id])).length); const per = pumps.reduce((m, p) => Math.max(m, num(p.duty_flow_ls) || 0), 0); if (Math.abs(per * nPar - Qd) / Qd > .05 && Math.abs(tot - Qd) / Qd > .05 && Math.abs(per - Qd) / Qd > .05) add('WARN', 'SYS-PUMP-FLOW', `Pump duty flows (${pumps.map(p => p.id + ' ' + (p.duty_flow_ls ?? '?') + ' L/s').join(', ')}) do not add up to the system design flow of ${Qd} L/s. Use "Calculate pump head" on the System information tab to set them from one source.`); }
  pumps.forEach(p => { const l = outs(p.id)[0]; if (l && Qd) { const q = num(lget(l, 'flow_ls')); if (q !== null && Math.abs(q - Qd) / Qd > .05 && pumps.length === 1) add('WARN', 'SYS-LINE-FLOW', `${l.id} is labelled ${q} L/s but the System information design flow is ${Qd} L/s.`); } });
  const T = Math.max(i.T, num(y.outside_c) ?? -99); S.lines.forEach(l => { const dt = num(lget(l, 'design_temp_c')); if (dt !== null && dt < i.T) add('WARN', 'SYS-TEMP', `${l.id}: design temperature ${dt} °C is below the fluid temperature ${i.T} °C in System information.`); });
  if (num(y.backp_m) !== null) { const t = S.elements.find(e => e.type === 'tank' && ins(e.id).length); if (t && has(t.init_level_m)) add('INFO', 'SYS-BACKP', `${t.id} has a start level of ${t.init_level_m} m but System information sets the discharge back pressure to ${y.backp_m} m H2O. The back pressure is used for the steady state: confirm they agree.`); }
  if (y.method === 'hw') add('INFO', 'SYS-METHOD', 'Hazen-Williams is selected: steady-state friction uses it, but the transient (surge) solver always uses Darcy-Weisbach with Colebrook-White.');
}

const SYS = { design: null };
function sysRender() {
  const el = $('#sysPane'); if (!el) return;
  const y = sysData(), i = sysFluidInfo(), ref = y.ref || {}, nuC = sysNuCalc(i.T, i.sg);
  const R = k => `<input class="in" data-sysref="${k}" value="${esc(ref[k] || '')}" placeholder="Source: e.g. lab report, bore log, design basis, standard" aria-label="Reference for ${k}">`;
  const row = (k, lab, ctl, unit) => `<tr><td><b>${lab}</b></td><td>${ctl}</td><td class="muted">${unit}</td><td>${R(k)}</td></tr>`;
  const fOpts = Object.keys(REF.fluidPresets).map(k => `<option value="${k}" ${i.f.preset === k ? 'selected' : ''}>${esc(REF.fluidPresets[k].name)}</option>`).join('');
  const num2 = (key, val, ph) => `<input class="in" type="number" step="any" data-sys="${key}" value="${val ?? ''}" placeholder="${ph || ''}">`;
  const fs = []; sysChecks(fs, (sev, code, id, msg) => ({ sev, code, msg }));
  const chk = fs.length ? fs.map(f => `<div class="card ${f.sev === 'WARN' ? 'warn' : ''}"><span><b class="mono">${f.code}</b> ${esc(f.msg)}</span></div>`).join('') : '<div class="card ok"><span>No conflicts or missing references found.</span></div>';
  const d = SYS.design, m = v => v.toFixed(1);
  let dh = '';
  if (d && d.err) dh = `<div class="banner err">${esc(d.err)}</div>`;
  else if (d) {
    const sgD = i.sg;
    dh = `<div class="kpis"><div class="kpi"><div class="kl">Design flow</div><div class="kv">${d.Qd} <small>L/s</small></div></div><div class="kpi"><div class="kl">Back pressure used</div><div class="kv">${d.backM !== null ? m(d.backM) : 'n/a'} <small>m H2O</small></div></div><div class="kpi"><div class="kl">Required pump head</div><div class="kv">${m(d.Hreq)} <small>m each, ${d.nRun} pump(s)</small></div></div><div class="kpi ${d.minM < (num(y.av_min_m) ?? 5) ? 'bad' : ''}"><div class="kl">Lowest steady pressure</div><div class="kv">${m(d.minM)} <small>m H2O</small></div></div></div>
    <p class="hint">Worked from the discharge end: the back pressure is held at the tank / discharge point, and the pump head is whatever is needed to push the design flow through the pipework and valves against it.</p>
    <div class="tw"><table class="t"><thead><tr><th>Line (discharge to pump)</th><th>Q L/s</th><th>V m/s</th><th>Head loss m</th><th>Pressure at downstream end, m</th><th>Pressure at upstream end, m</th></tr></thead><tbody>${d.rows.map(r => `<tr><td class="mono">${esc(r.id)}</td><td class="n">${m(r.Q)}</td><td class="n">${r.V.toFixed(2)}</td><td class="n">${r.hf.toFixed(2)}</td><td class="n">${m(r.pT)}</td><td class="n">${m(r.pS)}</td></tr>`).join('')}</tbody></table></div>
    ${d.fit.length ? `<div class="tw"><table class="t"><thead><tr><th>Fitting / valve</th><th>Head loss m</th></tr></thead><tbody>${d.fit.map(f => `<tr><td class="mono">${esc(f.id)} <span class="muted">${esc(f.type)}</span></td><td class="n">${f.dH.toFixed(2)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="tw"><table class="t"><thead><tr><th>Pump</th><th>Flow L/s</th><th>Head m</th><th>Power kW (shaft)</th></tr></thead><tbody>${d.pumps.map(p => `<tr><td class="mono">${esc(p.id)}</td><td class="n">${m(p.Q)}</td><td class="n">${m(p.H)}</td><td class="n">${p.kW.toFixed(1)}</td></tr>`).join('')}</tbody></table></div>
    ${d.avs.length ? `<div class="tw"><table class="t"><thead><tr><th>Air valve</th><th>Steady pressure at the valve, m H2O</th><th>Check</th></tr></thead><tbody>${d.avs.map(a => `<tr><td class="mono">${esc(a.id)}</td><td class="n">${m(a.m)}</td><td>${a.m < (num(y.av_min_m) ?? 5) ? `<b style="color:#b42318">Below ${num(y.av_min_m) ?? 5} m: valve may not open or seat</b>` : 'OK'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="row"><button class="btn pri" data-sact="apply">Use this as the pump duty point</button><span class="hint">Writes the flow and head to the pump items (and the pump selection tab), so the steady and surge runs start from this duty.</span></div>`;
  }
  el.innerHTML = `<div class="hyd"><h2>System information</h2>
  <p class="hint">Enter the design basis once here. The Hydraulics, Pump selection, NPSH and Mitigation tabs, the rule checks and the AI review all read these values, so you never retype them and they cannot disagree. Give a source for each number. Flow is in L/s and pressure in m H2O (1 m H2O = ${(9.81 * i.sg).toFixed(2)} kPa for this fluid).</p>
  <div class="tw"><table class="t sysT"><thead><tr><th>Item</th><th>Value</th><th>Unit</th><th>Source / reference</th></tr></thead><tbody>
  ${row('fluid', 'Fluid type', `<select class="in" data-sys="preset">${fOpts}</select>`, '')}
  ${row('temp', 'Fluid temperature', num2('temp_c', has(i.f.temp_c) ? i.f.temp_c : '', '25'), '°C')}
  ${row('outside', 'Outside (ambient) temperature', num2('outside_c', y.outside_c, '45'), '°C')}
  ${row('density', 'Fluid density', num2('rho', has(i.f.sg) ? Math.round(i.f.sg * 1000) : '', String(Math.round(i.sg * 1000))), 'kg/m³ <span class="hint">(preset ' + Math.round((i.preset.sg || 1) * 1000) + ')</span>')}
  ${row('visc', 'Kinematic viscosity', num2('nu_mm2s', y.nu_mm2s, nuC.toFixed(3)), 'mm²/s <span class="hint">(from temperature: ' + nuC.toFixed(3) + ')</span>')}
  ${row('method', 'Head-loss method', `<select class="in" data-sys="method"><option value="cw" ${y.method !== 'hw' ? 'selected' : ''}>Darcy-Weisbach / Colebrook-White</option><option value="hw" ${y.method === 'hw' ? 'selected' : ''}>Hazen-Williams (steady state only)</option></select>`, '')}
  ${row('flow', 'Design flow', num2('flow_ls', y.flow_ls, '25'), 'L/s')}
  ${row('backp', 'Discharge back pressure', num2('backp_m', y.backp_m, 'use tank level'), 'm H2O')}
  ${row('avmin', 'Minimum steady pressure for air valves', num2('av_min_m', y.av_min_m, '5'), 'm H2O')}
  </tbody></table></div>
  <p class="hint">Leave the viscosity blank to calculate it from the fluid temperature. Leave the back pressure blank to use the discharge tank level. The back pressure is the pressure at the discharge point (for a tank, the water depth above its inlet): it sets the pump head the system needs.</p>
  <div class="sec"><h3>Consistency check <span class="hint">the same checks run in the Checks tab and the AI review</span></h3>${chk}</div>
  <div class="sec"><h3>Pump head from the back pressure</h3><div class="row"><button class="btn pri" data-sact="calc">Calculate pump head</button><button class="btn" data-sact="hyd">Open the Hydraulics tab</button></div>${dh}</div>
  <div class="sec"><h3>Where each value is used</h3><ul class="small"><li><b>Fluid, temperature, density, viscosity</b>: pipe friction (Reynolds number), pump selection, NPSH (vapour pressure), surge wave speed, material and salinity checks.</li><li><b>Head-loss method</b>: steady-state friction in Hydraulics, the design calculation here and the Pump selection system curve.</li><li><b>Design flow and back pressure</b>: the required pump head, the pump duty points and the check that the pumps match the system.</li><li><b>Minimum air valve pressure</b>: the alert when steady pressure at an air valve is too low for it to open and seat.</li></ul></div></div>`;
  el.onchange = e => {
    const t = e.target, k = t.dataset.sys, rk = t.dataset.sysref;
    if (rk) { y.ref = y.ref || {}; y.ref[rk] = t.value; autosave(); sysRender(); return; }
    if (!k) return; const v = t.value, f = sysFluid();
    if (k === 'preset') { f.preset = v; f.name = REF.fluidPresets[v].name; delete f.sg; }
    else if (k === 'temp_c') { if (v === '') delete f.temp_c; else f.temp_c = +v; }
    else if (k === 'rho') { if (v === '') delete f.sg; else f.sg = +v / 1000; }
    else if (k === 'method') y.method = v;
    else if (v === '') delete y[k]; else y[k] = +v;
    SYS.design = null; touch();
  };
  el.onclick = e => {
    const b = e.target.closest('[data-sact]'); if (!b) return; const a = b.dataset.sact;
    if (a === 'calc') { SYS.design = hydDesign(); sysRender(); }
    else if (a === 'apply') { const n = hydApplyDesign(SYS.design); if (n) { SYS.design = null; touch(); toast(`Pump duty set on ${n} pump(s) from the design calculation.`); } }
    else if (a === 'hyd') { document.querySelector('.dtab[data-d="hyd"]').click(); }
  };
}

function infoRender() {
  const el = $('#infoPane'); if (!el) return;
  const step = (n, t, d) => `<div class="istep"><span class="inum">${n}</span><div><b>${t}</b><div class="small">${d}</div></div></div>`;
  el.innerHTML = `<div class="hyd info"><h2>General instructions</h2>
  <p class="hint">Sketch to P&amp;ID Studio turns a hand sketch into a P&amp;ID, an isometric check view, a hydraulic and surge study, spool drawings and the equipment lists. Everything is a draft aid: check results against your own calculations and the suppliers' data before issuing.</p>
  <div class="sec"><h3>The workflow</h3>
  ${step(1, 'Enter the System information', 'Open the System information tab. Set the fluid, temperatures, viscosity and density, head-loss method, design flow and the discharge back pressure, with a source for each. Every other tab uses these.')}
  ${step(2, 'Load the sketch and recognise it', 'Paste or open your OneNote sketch (Win+Shift+S, then Ctrl+V), crop if needed, and press <i>Recognise sketch</i>. Do not draw the surge mitigation devices (relief valve, anti-surge air valve, bladder vessel): they are added later.')}
  ${step(3, 'Confirm symbols and add data', 'Use the Symbols, Item and Data tabs. Check every red or amber item, then enter DN, material, PN, lengths and elevations (m RL) for lines and items. Use the Connect tool and Mark up pen to correct the drawing; the pen can add branch valves too.')}
  ${step(4, 'Set the pump head from the back pressure', 'In System information press <i>Calculate pump head</i>. The tool starts at the discharge back pressure, works back through the pipework and shows the pump head needed at the design flow and the steady pressure along the line. Press <i>Use this as the pump duty point</i> to copy it to the pumps.')}
  ${step(5, 'Run the steady and transient analyses', 'On the Hydraulics tab run the steady state, then the surge events (pump trip, valve closure, check valve slam, pump start). Read the findings. Watch the 5 m alert: an air valve needs at least 5 m of steady pressure to open and seat.')}
  ${step(6, 'Add mitigation to the P&ID', 'Go to the P&amp;ID tab and press <i>Add mitigation</i>. The tool shows what each surge event does without protection, places and sizes the spring-loaded relief valve, anti-surge air valve and bladder vessel that are needed, re-runs every event and reports pass or fail. The devices then appear on the P&amp;ID and the isometric. <i>Remove mitigation</i> takes them all out again.')}
  ${step(7, 'Check, list and issue', 'Press <i>Check</i> for the rule checks and the AI review (it also compares your drawing with the System information). Download the Excel lists and the SVG drawings.')}
  </div>
  <div class="sec"><h3>What each tab does</h3><div class="tw"><table class="t"><tbody>
  <tr><td><b>System information</b></td><td>The design basis, entered once. Calculates the pump head from the back pressure.</td></tr>
  <tr><td><b>P&amp;ID</b></td><td>The drawing. Drag items to move them; valves and instruments stay in line, branch items hang off tees. Mark up, Connect and Add branch valve are in the toolbar and the Item tab.</td></tr>
  <tr><td><b>Isometric check view</b></td><td>A 3D view from the lengths and elevations. Mouse wheel zooms, drag rotates. Play flow shows the flow direction.</td></tr>
  <tr><td><b>Hydraulics</b></td><td>Steady state and surge (method of characteristics). Pressure envelopes, hydraulic grade line, air valve and pump behaviour, with findings.</td></tr>
  <tr><td><b>Spool drawings</b></td><td>Pipe spool sections with flanges, valves and a cut list.</td></tr>
  <tr><td><b>Pump selection</b></td><td>System curve against 1 to 6 pumps in parallel. Link it to the Hydraulics tab to use the same duty.</td></tr>
  <tr><td><b>NPSH</b></td><td>Suction conditions and available against required NPSH.</td></tr>
  <tr><td><b>Mitigation</b></td><td>Sizing, comparison and diagrams for the anti-surge air valves and bladder vessel; switch each device on or off in the surge run.</td></tr>
  </tbody></table></div></div>
  <div class="sec"><h3>Units and conventions</h3><ul class="small"><li>Flow in L/s. Pressure in m H2O (metres of the system fluid); kPa is shown beside it where the pipe rating is compared.</li><li>Elevations are m RL. Tank levels are metres above the tank floor; levels entered as RL are converted automatically.</li><li>Drawing rules: valves and instruments sit in line and never on a bend; parallel trains stay parallel; an air valve is a tee, an isolating valve and the vent symbol standing square to the pipe.</li><li>Air valve rule: steady pressure at the valve must be at least 5 m H2O, otherwise it may not open or seat.</li><li>Save the project (Ctrl+S) to keep a file you can reopen. Your work is also kept in this browser automatically.</li></ul></div>
  <div class="sec"><h3>Mitigation symbols</h3><p class="small">The three devices that are added by the Add mitigation tool use these symbols (from your sketch): spring-loaded pressure relief valve, anti-surge air valve, bladder vessel.</p><img src="mitigation_symbols.png" alt="Hand sketch of the spring-loaded relief valve, anti-surge air valve and bladder vessel symbols" style="max-width:340px;border:1px solid var(--line,#ddd);border-radius:6px;background:#fff"></div>
  </div>`;
}
