/* NPSH, pump power and wave speed basis calculation (from the project workbook NPSH_Power_Wavespeed_calc_A.xlsx).
   Same formulas as the spreadsheet, shown beside the tool's own method so differences are visible. The spreadsheet is the basis. */

const NB_SRC = 'NPSH_Power_Wavespeed_calc_A.xlsx';
function nbDefault() {
  const sc = (n, Q, nr) => ({ n, Q, rho: 1010, ID: 307.8, dn: 'DN400', pn: 20, L: 40, z: 476.8, T: 45, Hs: 2.8, nr });
  return { src: NB_SRC, sc: [sc('Max flow', 750, 3.8), sc('Min flow', 400, 3.2)], eps_mm: .045, nu_mm2s: 1, tdh: [140, 95], eta: .77,
    wave: [{ n: 'HDPE PN20 DN400', D: 307.8, e: 44.7, K: 2.2e9, rho: 1000, E: 1e9, nu: .45 }, { n: 'HDPE PN16 DN355', D: 288.8, e: 32.2, K: 2.2e9, rho: 1000, E: 1e9, nu: .45 }] };
}
function nbData() { if (!S.nb) S.nb = nbDefault(); return S.nb; }
function nbCalc(s, b) {   // s = one scenario; b = the basis block
  const D = s.ID / 1000, A = Math.PI * D * D / 4, v = s.Q / (3600 * A), g = 9.81, eps = b.eps_mm / 1000;
  const out = { v, A };
  // the spreadsheet method: fixed viscosity, Swamee-Jain f, 10.332 - 0.0019 z, polynomial vapour head
  { const nu = b.nu_mm2s * 1e-6, Re = v * D / nu, f = .25 / Math.pow(Math.log10(eps / (3.7 * D) + 5.74 / Math.pow(Re, .9)), 2), hf = f * s.L * v * v / (2 * g * D);
    const Ap = 10.332 - .0019 * s.z, Vp = 1e-7 * Math.pow(s.T, 4) - 3.9e-6 * Math.pow(s.T, 3) + 4e-4 * s.T * s.T + .0019 * s.T + .0678, na = Ap - s.Hs - hf - Vp;
    out.sh = { nu, Re, f, hf, Ap, Vp, na, margin: na - s.nr, pass: na > s.nr }; }
  // the tool's method: viscosity from temperature, Colebrook-White, barometric pressure, Magnus vapour pressure, density-corrected heads
  { const sg = s.rho / 1000, nu = sysNuCalc(s.T, sg) * 1e-6, Re = v * D / nu, f = colebrook(Re, eps / D), hf = f * s.L * v * v / (2 * g * D), rg = s.rho * g / 1000;
    const patm = 101.325 * Math.pow(1 - 2.25577e-5 * s.z, 5.25588), pv = .61078 * Math.exp(17.27 * s.T / (s.T + 237.3)), Ap = patm / rg, Vp = pv / rg, na = Ap - s.Hs - hf - Vp;
    out.tl = { nu, Re, f, hf, Ap, Vp, na, margin: na - s.nr, pass: na > s.nr }; }
  return out;
}
function nbWave(w, poisson = true) { return Math.sqrt((w.K / w.rho) / (1 + (w.K * w.D) / (w.E * w.e * (poisson ? (1 - w.nu * w.nu) : 1)))); }

function nbHTML() {
  const b = nbData(), f = (v, n = 2) => (+v).toFixed(n), inp = (path, v, w = 78) => `<input class="in" type="number" step="any" style="width:${w}px" data-nb="${path}" value="${esc(v ?? '')}">`;
  const C = b.sc.map(s => nbCalc(s, b)), th = b.sc.map(s => `<th>${esc(s.n)}</th>`).join('');
  const row = (lab, cells, unit = '', cls = '') => `<tr class="${cls}"><td>${lab}</td>${cells.map(c => `<td class="n">${c}</td>`).join('')}<td class="muted">${unit}</td></tr>`;
  const inRow = (lab, key, unit, w) => row(lab, b.sc.map((s, i) => inp(`sc.${i}.${key}`, s[key], w)), unit);
  const diff = (a, c, n = 2) => { const d = c - a; return `<span class="muted">${d >= 0 ? '+' : ''}${d.toFixed(n)}</span>`; };
  const res = r => `<b style="color:${r.pass ? '#17794a' : '#b42318'}">${r.pass ? 'Pass' : 'Fail'}</b>`;
  const margin = num(S.pmData && S.pmData.suct && S.pmData.suct.margin) ?? 1;
  const inputs = `<div class="tw"><table class="t"><thead><tr><th>Input</th>${th}<th>Unit</th></tr></thead><tbody>
  ${row('Flow', b.sc.map((s, i) => inp(`sc.${i}.Q`, +(flowUnit() === 'ls' ? s.Q / 3.6 : s.Q).toFixed(3))), fL())}${inRow('Density', 'rho', 'kg/m³')}${inRow('Suction pipe ID', 'ID', 'mm')}${inRow('Suction length', 'L', 'm')}${inRow('Source elevation', 'z', 'm RL')}${inRow('Fluid temperature', 'T', '°C')}${inRow('Suction head (static lift)', 'Hs', 'm')}${inRow('NPSHr (vendor curve)', 'nr', 'm')}
  ${row('Roughness', [inp('eps_mm', b.eps_mm), ''], 'mm')}${row('Viscosity used by the spreadsheet', [inp('nu_mm2s', b.nu_mm2s), ''], 'mm²/s (fixed)')}</tbody></table></div>`;
  const cmp = `<div class="tw"><table class="t"><thead><tr><th>Result</th>${b.sc.map(s => `<th>${esc(s.n)}: spreadsheet</th><th>Tool method</th>`).join('')}<th>Unit</th></tr></thead><tbody>
  <tr><td>Velocity</td>${C.map(c => `<td class="n">${f(c.v)}</td><td class="n">${f(c.v)}</td>`).join('')}<td class="muted">m/s</td></tr>
  <tr><td>Reynolds number</td>${C.map(c => `<td class="n">${Math.round(c.sh.Re).toLocaleString()}</td><td class="n">${Math.round(c.tl.Re).toLocaleString()}</td>`).join('')}<td></td></tr>
  <tr><td>Friction factor f</td>${C.map(c => `<td class="n">${f(c.sh.f, 4)}</td><td class="n">${f(c.tl.f, 4)}</td>`).join('')}<td></td></tr>
  <tr><td>Atmospheric head Ap</td>${C.map(c => `<td class="n">${f(c.sh.Ap)}</td><td class="n">${f(c.tl.Ap)}</td>`).join('')}<td class="muted">m</td></tr>
  <tr><td>Vapour head Vp</td>${C.map(c => `<td class="n">${f(c.sh.Vp)}</td><td class="n">${f(c.tl.Vp)}</td>`).join('')}<td class="muted">m</td></tr>
  <tr><td>Friction head loss</td>${C.map(c => `<td class="n">${f(c.sh.hf)}</td><td class="n">${f(c.tl.hf)}</td>`).join('')}<td class="muted">m</td></tr>
  <tr><td><b>NPSHa</b></td>${C.map(c => `<td class="n"><b>${f(c.sh.na)}</b></td><td class="n"><b>${f(c.tl.na)}</b> ${diff(c.sh.na, c.tl.na)}</td>`).join('')}<td class="muted">m</td></tr>
  <tr><td>NPSHr</td>${b.sc.map(s => `<td class="n">${f(s.nr, 1)}</td><td class="n">${f(s.nr, 1)}</td>`).join('')}<td class="muted">m</td></tr>
  <tr><td>Margin (NPSHa − NPSHr)</td>${C.map(c => `<td class="n">${f(c.sh.margin)}</td><td class="n">${f(c.tl.margin)}</td>`).join('')}<td class="muted">m</td></tr>
  <tr><td>Result (spreadsheet rule: NPSHa &gt; NPSHr)</td>${C.map(c => `<td>${res(c.sh)}</td><td>${res(c.tl)}</td>`).join('')}<td></td></tr>
  <tr><td>With ${margin} m margin (tool rule)</td>${C.map((c, i) => `<td>${res({ pass: c.sh.margin >= margin })}</td><td>${res({ pass: c.tl.margin >= margin })}</td>`).join('')}<td></td></tr></tbody></table></div>`;
  const P = b.sc.map((s, i) => { const H = b.tdh[i], hyd = s.rho * s.Q * 9.81 * H / (3600 * 1000); return { hyd, sh: hyd / b.eta, c: C[i] }; });
  const power = `<div class="tw"><table class="t"><thead><tr><th>Pump power</th>${th}<th>Unit</th></tr></thead><tbody>
  ${row('Flow', b.sc.map(s => fr(s.Q / 3.6, 0)), fL())}${row('Total dynamic head (TDH)', b.tdh.map((v, i) => inp('tdh.' + i, v)), 'm')}${row('NPSHa (from the calculation above)', C.map(c => f(c.sh.na)), 'm')}${row('Pump efficiency', [inp('eta', b.eta), ''], 'fraction')}
  ${row('Hydraulic power (no efficiency)', P.map(p => f(p.hyd, 1)), 'kW')}${row('<b>Absorbed shaft power</b> = ρ Q g H / (3600 · 1000 · η)', P.map(p => `<b>${f(p.sh, 1)}</b>`), 'kW')}</tbody></table></div>`;
  const wv = b.wave.map((w, i) => ({ w, a: nbWave(w), a0: nbWave(w, false) }));
  const wave = `<div class="tw"><table class="t"><thead><tr><th>Wave speed</th>${b.wave.map(w => `<th>${esc(w.n)}</th>`).join('')}<th>Unit</th></tr></thead><tbody>
  ${row('Internal diameter D', b.wave.map((w, i) => inp(`wave.${i}.D`, w.D)), 'mm')}${row('Wall thickness e', b.wave.map((w, i) => inp(`wave.${i}.e`, w.e)), 'mm')}${row('Bulk modulus K', b.wave.map((w, i) => inp(`wave.${i}.K`, w.K, 96)), 'Pa')}${row('Density ρ', b.wave.map((w, i) => inp(`wave.${i}.rho`, w.rho)), 'kg/m³')}${row('Young’s modulus E', b.wave.map((w, i) => inp(`wave.${i}.E`, w.E, 96)), 'Pa')}${row('Poisson’s ratio ν', b.wave.map((w, i) => inp(`wave.${i}.nu`, w.nu)), '')}
  ${row('<b>Wave speed a</b> = √((K/ρ) / (1 + K D / (E e (1 − ν²))))', wv.map(x => `<b>${f(x.a, 1)}</b>`), 'm/s')}${row('Without the Poisson term (old tool formula)', wv.map(x => `${f(x.a0, 1)} ${diff(x.a, x.a0, 1)}`), 'm/s')}</tbody></table></div>`;
  const c0 = C[0], notes = [
    `The spreadsheet labels its friction method Colebrook-White but the formula is the Swamee-Jain explicit approximation. The tool uses true Colebrook-White (difference in friction head: ${f(c0.tl.hf - c0.sh.hf, 3)} m at ${b.sc[0].n.toLowerCase()}).`,
    `The spreadsheet fixes the viscosity at ${b.nu_mm2s} mm²/s; at ${b.sc[0].T} °C the fluid is about ${(sysNuCalc(b.sc[0].T, b.sc[0].rho / 1000)).toFixed(2)} mm²/s, so its Reynolds number is lower than the true one.`,
    `Atmospheric head 10.332 − 0.0019 z is for water at 1000 kg/m³. At ${b.sc[0].rho} kg/m³ the head is ${(c0.tl.Ap).toFixed(2)} m, against ${(c0.sh.Ap).toFixed(2)} m in the spreadsheet.`,
    `NPSHa only has to exceed NPSHr in the spreadsheet (no margin). A margin of about 1 m (or 1.3 × NPSHr) is common practice: with ${margin} m the margin check above shows the outcome.`,
    `The Power sheet types NPSHa as 4.7 and 5.2 m; the calculation gives ${f(c0.sh.na, 2)} and ${f(C[1].sh.na, 2)} m. Link them, as here, so they cannot drift apart.`,
    `"Pump hydraulic power" in the Power sheet already divides by efficiency, so it is the absorbed shaft power, not hydraulic power.`,
    `The first sheet takes the roughness term from 0.307 m and the friction from 0.3078 m; this tool uses the one internal diameter (0.3078 m) throughout, as the "Both" sheet does.`,
  ];
  return `<div class="sec" id="nbBox"><h3>Basis calculation: NPSH, power and wave speed <span class="hint">imported from ${esc(b.src)}</span></h3>
  <p class="small muted">These are the spreadsheet's formulas, kept as the basis. The "Tool method" columns show what this tool's own method gives for the same inputs. The surge model now uses the same wave speed formula (with the Poisson term).</p>
  <div class="row"><label class="btn sm" for="nbFile">Import a workbook…</label><input type="file" id="nbFile" accept=".xlsx,.xls" hidden><button class="btn sm" data-nbact="reset">Reload this workbook's values</button><button class="btn sm" data-nbact="pipe" title="Set the suction pipe inside diameter from the default pipe size, material and PN in System information">Use the System information pipe</button><button class="btn sm" data-nbact="sys" title="Copy the temperature, density and the maximum flow into System information">Send fluid and flow to System information</button></div>
  <h4 style="margin:10px 0 4px">NPSH available</h4>${inputs}${cmp}<h4 style="margin:10px 0 4px">Pump power</h4>${power}<h4 style="margin:10px 0 4px">Wave speed</h4>${wave}
  <h4 style="margin:10px 0 4px">Review notes</h4><ul class="small">${notes.map(n => `<li>${n}</li>`).join('')}</ul></div>`;
}
function nbMount() {
  const box = $('#nbBox'); if (!box) return; const parent = box.parentNode; const tmp = document.createElement('div'); tmp.innerHTML = nbHTML(); parent.replaceChild(tmp.firstElementChild, box); nbBind();
}
function nbBind() {
  const box = $('#nbBox'); if (!box) return; const b = nbData();
  box.onchange = e => { const t = e.target; if (!t.dataset.nb) return; const p = t.dataset.nb.split('.'); let o = b; for (let i = 0; i < p.length - 1; i++) o = o[p[i]]; o[p[p.length - 1]] = t.value === '' ? '' : (p[0] === 'sc' && p[2] === 'Q' && flowUnit() === 'ls' ? +t.value * 3.6 : +t.value); autosave(); nbMount(); };
  box.onclick = e => {
    const a = e.target.closest('[data-nbact]'); if (!a) return;
    if (a.dataset.nbact === 'pipe') { const d = S.defaults || {}; if (!num(d.dn)) { toast('Set a default pipe size in System information first.'); return; } const g = pipeGeom({ dn: num(d.dn), material: d.material || 'PE100', pressure_class: num(d.pressure_class) || 16, id_mm: 0 }); b.sc.forEach(x => { x.ID = +(g.D * 1000).toFixed(1); x.dn = 'DN' + d.dn; x.pn = num(d.pressure_class) || 16; }); autosave(); nbMount(); toast(`Suction pipe set to DN${d.dn} (inside diameter ${(g.D * 1000).toFixed(1)} mm) from System information.`); return; }
    if (a.dataset.nbact === 'reset') { S.nb = nbDefault(); autosave(); nbMount(); }
    if (a.dataset.nbact === 'sys') { const s = b.sc[0], f = sysFluid(), y = sysData(); f.temp_c = s.T; f.sg = s.rho / 1000; y.flow_ls = +(Math.max(...b.sc.map(x => x.Q)) / 3.6).toFixed(1); y.ref = y.ref || {}; ['temp', 'density', 'flow'].forEach(k => y.ref[k] = `NPSH calculation workbook (${b.src}), project PDC document`); touch(); toast('Fluid temperature, density and the maximum flow were copied to System information.'); }
  };
  const fi = $('#nbFile'); if (fi) fi.onchange = async () => { const file = fi.files[0]; if (!file) return; try { nbImport(await file.arrayBuffer(), file.name); } catch (err) { toast('Could not read that workbook: ' + (err.message || err)); } fi.value = ''; };
}
function nbImport(buf, name) {
  if (typeof XLSX === 'undefined') throw new Error('the spreadsheet reader did not load');
  const wb = XLSX.read(buf, { type: 'array' }), nb = nbDefault(); nb.src = name; let got = 0;
  const grid = ws => XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, blankrows: false });
  const find = (re) => wb.SheetNames.find(n => re.test(n));
  const sn = find(/both/i) || find(/npsh/i);
  if (sn) {
    const g = grid(wb.Sheets[sn]), map = { 'flow': 'Q', 'density': 'rho', 'suction pipe id': 'ID', 'suction length': 'L', 'source elevation': 'z', 'temperature': 'T', 'suction head': 'Hs', 'npshr': 'nr' };
    g.forEach(r => { const idx = r.findIndex(c => typeof c === 'string' && map[c.trim().toLowerCase()]); if (idx < 0) return; const k = map[r[idx].trim().toLowerCase()]; nb.sc.forEach((s, i) => { const v = r[idx + 1 + i]; if (typeof v === 'number') { s[k] = k === 'ID' && v < 5 ? v * 1000 : v; got++; } }); });
    const hdr = g.find(r => r.some(c => typeof c === 'string' && /max flow/i.test(c))); if (hdr) { const h = hdr.filter(c => typeof c === 'string' && /flow/i.test(c)); nb.sc.forEach((s, i) => { if (h[i]) s.n = h[i].trim(); }); }
  }
  const pn = find(/power/i);
  if (pn) { const g = grid(wb.Sheets[pn]); g.forEach(r => { const idx = r.findIndex(c => typeof c === 'string' && /^tdh|^efficiency/i.test(c.trim())); if (idx < 0) return; const lab = r[idx].trim().toLowerCase(); if (lab.startsWith('tdh')) { nb.tdh = [r[idx + 1], r[idx + 2]].map(Number); got++; } else { nb.eta = +r[idx + 1]; got++; } }); }
  const wn = find(/wave/i);
  if (wn) {
    const g = grid(wb.Sheets[wn]), rows = {}; g.forEach(r => r.forEach((c, i) => { if (typeof c === 'string') { const l = c.trim().toLowerCase(); if (/^(id|thickness|bulk modulus of water|density of water|young's modulus of hdpe|poisson's ratio of hdpe)$/.test(l) && !rows[l + '|' + i]) rows[l + '|' + i] = r; } }));
    const pick = (l, col) => { const k = Object.keys(rows).filter(x => x.startsWith(l + '|')).map(x => rows[x]); const r = k[0]; return r ? r[col] : null; };
    [[0, 3], [1, 7]].forEach(([i, col]) => { const w = nb.wave[i], g2 = (l) => pick(l, col); const m = { D: g2('id'), e: g2('thickness'), K: g2('bulk modulus of water'), rho: g2('density of water'), E: g2("young's modulus of hdpe"), nu: g2("poisson's ratio of hdpe") }; Object.keys(m).forEach(k => { if (typeof m[k] === 'number') { w[k] = m[k]; got++; } }); });
  }
  S.nb = nb; autosave(); nbMount(); toast(got ? `Imported ${got} values from ${name}.` : 'No recognisable NPSH values were found in that workbook.');
}
