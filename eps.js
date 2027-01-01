/* ================= Water balance: extended-period simulation of the tanks and pump groups =================
   Pump flows come from the same network solver as the Hydraulics tab (one solve per pathway, via the Diagram logic pathways).
   The controls are simple, explicit rules the engineer can read and change: call level, divert / stop level,
   high alarm (inlet valve starts to close) and inlet closed level. */
const EPS = { res: null, k: 0, playing: false, speed: 1, sel: null, raf: 0 };
function epsCfg() {
  const c = S.eps = S.eps || {}; c.hours = c.hours || 48; c.tanks = c.tanks || {}; if (!c.step) c.step = 60;
  S.elements.filter(e => e.type === 'tank').forEach(e => { const g = tankGeom(e, 'dst'), t = c.tanks[e.id] = c.tanks[e.id] || {}; const cap = g.A * g.H;
    if (t.init === undefined) t.init = +(g.init / g.H * 100).toFixed(0); if (t.draw === undefined) t.draw = 0; if (t.call === undefined) t.call = 40; if (t.stop === undefined) t.stop = 70; if (t.alarm === undefined) t.alarm = 75; if (t.closed === undefined) t.closed = 90; if (t.min === undefined) t.min = +(g.minL / g.H * 100).toFixed(0); t.cap = cap; });
  return c;
}
function epsUpTank(id) { const seen = new Set(), q = [id]; while (q.length) { const x = q.shift(); if (seen.has(x)) continue; seen.add(x); for (const l of ins(x)) { const e = E(l.from); if (!e) continue; if (e.type === 'tank') return e; q.push(e.id); } } return null; }
function epsPlan() {   // groups, destinations and the flow each pathway really delivers (network solver)
  const R = lgReview(); if (R.err) return { err: R.err }; if (!R.paths || !R.paths.length) return { err: 'No complete pathway from a pump to a tank is drawn yet (see Diagram logic).' };
  const groups = {}; R.paths.forEach(p => { const gk = p.group === 'bores' ? 'bores' : p.pump.id; (groups[gk] = groups[gk] || { key: gk, bore: p.group === 'bores', pumps: new Set(), dests: {}, paths: [] }); const g = groups[gk]; p.pumps.forEach(x => g.pumps.add(x.id)); g.paths.push(p); (g.dests[p.sink.id] = g.dests[p.sink.id] || { sink: p.sink, kind: p.kind, rank: p.kind === 'Primary feed' ? 0 : p.kind.startsWith('Secondary') ? 1 : 2 }); });
  Object.values(groups).forEach(g => { g.pumpList = [...g.pumps].map(E); g.src = epsUpTank(g.pumpList[0].id); g.destList = Object.values(g.dests).sort((a, b) => a.rank - b.rank || a.sink.id.localeCompare(b.sink.id)); });
  return { R, groups: Object.values(groups).sort((a, b) => (b.bore - a.bore) || a.key.localeCompare(b.key)) };
}
function epsQ(plan, g, sinkId, ids) {   // delivered flow (L/s) for the pumps in ids going to sinkId
  const set = new Set(ids), p = g.paths.filter(x => x.sink.id === sinkId).find(x => x.pumps.length === set.size && x.pumps.every(y => set.has(y.id))) || g.paths.filter(x => x.sink.id === sinkId).sort((a, b) => b.pumps.length - a.pumps.length)[0];
  if (!p) return { Q: 0, p: null }; const o = lgSolve(plan.R, p); return { Q: o.err ? 0 : o.Q, p, o };
}
function epsRun() {
  const cfg = epsCfg(), plan = epsPlan(); if (plan.err) return { err: plan.err };
  const tanks = S.elements.filter(e => e.type === 'tank'), V = {}, cap = {}, T = {}; tanks.forEach(e => { T[e.id] = cfg.tanks[e.id]; cap[e.id] = Math.max(1, T[e.id].cap); V[e.id] = cap[e.id] * T[e.id].init / 100; });
  const bores = plan.groups.find(g => g.bore); cfg.bores = (cfg.bores || (bores ? bores.pumpList.filter(p => !HYD.p.off[p.id]).map(p => p.id) : [])).filter(id => E(id));
  const flowTab = {}; plan.groups.forEach(g => g.destList.forEach(d => { const ids = g.bore ? cfg.bores : g.pumpList.map(p => p.id); flowTab[g.key + '>' + d.sink.id] = ids.length ? epsQ(plan, g, d.sink.id, ids).Q : 0; }));
  const dt = cfg.step, N = Math.round(cfg.hours * 3600 / dt), every = Math.max(1, Math.round(300 / dt)), out = { t: [], lev: {}, on: {}, q: {}, ev: [], flowTab, plan, cfg, N: 0 };
  tanks.forEach(e => { out.lev[e.id] = []; out.q[e.id] = []; }); plan.groups.forEach(g => { out.on[g.key] = []; });
  const fill = {}; // hysteresis: is this tank in "filling" mode
  tanks.forEach(e => { fill[e.id] = T[e.id].init < T[e.id].call; });
  const lev = id => V[id] / cap[id] * 100, tap = (id) => { const t = T[id]; return t.closed > t.alarm ? Math.max(0, Math.min(1, 1 - (lev(id) - t.alarm) / (t.closed - t.alarm))) : (lev(id) >= t.alarm ? 0 : 1); };
  const vcache = {}, vset = (g, dest) => { if (!dest) return new Set(); const k = g.key + '>' + dest; if (!vcache[k]) { const ids = g.bore ? cfg.bores : g.pumpList.map(p => p.id), st = new Set(ids); vcache[k] = new Set(); g.paths.filter(p => p.sink.id === dest && p.pumps.every(y => st.has(y.id))).forEach(p => (p.els || []).filter(x => ['isolation_valve', 'control_valve'].includes(x.type)).forEach(x => vcache[k].add(x.id))); } return vcache[k]; };
  const vops = (g, a, b) => { const A = vset(g, a), B = vset(g, b), op = [...B].filter(x => !A.has(x)), cl = [...A].filter(x => !B.has(x)); return (cl.length ? ` Valves closing: ${cl.join(', ')}.` : '') + (op.length ? ` Valves opening: ${op.join(', ')}.` : ''); };
  const logEv = (t, txt) => { if (out.ev.length < 400) out.ev.push({ t, txt }); }, prev = {};
  for (let i = 0; i <= N; i++) {
    const t = i * dt, qin = {}, qout = {}, run = {}; tanks.forEach(e => { qin[e.id] = 0; qout[e.id] = 0; });
    tanks.forEach(e => { const tt = T[e.id]; if (lev(e.id) < tt.call) fill[e.id] = true; if (lev(e.id) >= tt.stop) fill[e.id] = false; });
    let boresRun = false;
    plan.groups.forEach(g => { run[g.key] = null; const src = g.src, srcOK = !src || lev(src.id) > T[src.id].min + .5; if (!srcOK) return;
      if (g.bore) { if (!cfg.bores.length) return; for (let k = 0; k < g.destList.length; k++) { const d = g.destList[k].sink; if (!T[d.id]) continue; const want = k === 0 ? fill[d.id] : (!fill[g.destList[0].sink.id] && lev(d.id) < T[d.id].stop); if (want && tap(d.id) > 0.001) { run[g.key] = d.id; break; } } if (run[g.key]) boresRun = true; } });
    plan.groups.forEach(g => { if (g.bore) return; const src = g.src, srcOK = !src || lev(src.id) > T[src.id].min + .5; if (!srcOK) return; for (const dd of g.destList) { const d = dd.sink; if (!T[d.id]) continue; const needBoresOff = /bores off/.test(dd.kind); if (fill[d.id] && !(needBoresOff && boresRun) && tap(d.id) > 0.001) { run[g.key] = d.id; break; } } });
    plan.groups.forEach(g => { const d = run[g.key]; let q = 0; if (d) { q = (flowTab[g.key + '>' + d] || 0) * tap(d); qin[d] += q; if (g.src && T[g.src.id]) qout[g.src.id] += q; } out._last = out._last || {}; if (i % every === 0) out.on[g.key].push(d ? [d, q] : null);
      if ((prev[g.key] || null) !== (d || null)) { logEv(t, (d ? `${g.bore ? 'Bore pumps (' + cfg.bores.join(', ') + ')' : g.key} start, delivering to ${d} at ${q.toFixed(1)} L/s` : `${g.bore ? 'Bore pumps' : g.key} stop`) + vops(g, prev[g.key] || null, d || null)); prev[g.key] = d; } });
    tanks.forEach(e => { const tt = T[e.id], want = tt.draw, avail = lev(e.id) > tt.min * .2 ? want : 0; qout[e.id] += avail; });
    if (i % every === 0) { out.t.push(t); tanks.forEach(e => { out.lev[e.id].push(lev(e.id)); out.q[e.id].push(qin[e.id] - qout[e.id]); }); }
    tanks.forEach(e => { const tt = T[e.id], l0 = lev(e.id); V[e.id] = Math.max(0, Math.min(cap[e.id], V[e.id] + (qin[e.id] - qout[e.id]) * dt / 1000)); const l1 = lev(e.id);
      [['alarm', 'high alarm: inlet valve starts to close', 1], ['closed', 'inlet valve fully closed', 1], ['stop', 'reaches stop / divert level', 1], ['call', 'falls to call level: calls for water', -1], ['min', 'reaches minimum level', -1]].forEach(([k, txt, dir]) => { const th = tt[k]; if (dir > 0 ? (l0 < th && l1 >= th) : (l0 > th && l1 <= th)) logEv(t, `${e.id} ${txt} (${th}%)`); }); });
    out.N = i;
  }
  tanks.forEach(e => { const L = out.lev[e.id], tt = T[e.id], f = (th, up) => { const k = L.findIndex((v, i) => up ? v >= th : v <= th); return k < 0 ? null : out.t[k] / 3600; }; out['s_' + e.id] = { init: L[0], end: L[L.length - 1], toAlarm: L[0] < tt.alarm ? f(tt.alarm, true) : 0, toStop: L[0] < tt.stop ? f(tt.stop, true) : 0, toClosed: L[0] < tt.closed ? f(tt.closed, true) : 0, toCall: L[0] > tt.call ? f(tt.call, false) : 0, min: Math.min(...L), max: Math.max(...L) }; });
  return out;
}
function epsFrame(k) {   // state at sample k, for the chart cursor and the 3D Play
  const r = EPS.res; if (!r || r.err) return null; k = Math.max(0, Math.min(r.t.length - 1, Math.round(k)));
  const pumps = new Set(), levels = {}; r.plan.groups.forEach(g => { const s = r.on[g.key][k]; if (s && s[1] > 0.05) (g.bore ? r.cfg.bores : g.pumpList.map(p => p.id)).forEach(id => pumps.add(id)); }); Object.keys(r.lev).forEach(id => { levels[id] = r.lev[id][k] / 100; });
  const on = {}; r.plan.groups.forEach(g => { on[g.key] = r.on[g.key][k]; }); const lv = {}; Object.keys(r.lev).forEach(id => { lv[id] = r.lev[id][k]; });
  return { t: r.t[k], pumps, levels, k, on, lv };
}
function epsHrs(h) { return h === null || h === undefined ? 'not reached' : h === 0 ? 'already there' : h < 1 ? Math.round(h * 60) + ' min' : h.toFixed(1) + ' h'; }
const EPSC = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#dc2626', '#4b5563'];
function epsChartHTML(r) {
  const W = 980, Hh = 330, m = { l: 56, r: 16, t: 26, b: 34 }, pw = W - m.l - m.r, ph = Hh - m.t - m.b, tmax = r.t[r.t.length - 1] / 3600 || 1, X = h => m.l + h / tmax * pw, Y = v => m.t + (1 - v / 100) * ph, ids = Object.keys(r.lev), sel = EPS.sel && r.cfg.tanks[EPS.sel] ? EPS.sel : null;
  const o = [`<svg id="epsSvg" viewBox="0 0 ${W} ${Hh}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${Hh}" fill="#fff"/>`];
  [0, 25, 50, 75, 100].forEach(v => o.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="#e2e8f0"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#475569">${v}%</text>`));
  const st = tmax > 72 ? 12 : tmax > 24 ? 6 : tmax > 8 ? 2 : 1; for (let h = 0; h <= tmax + .01; h += st) o.push(`<line x1="${X(h)}" y1="${m.t}" x2="${X(h)}" y2="${m.t + ph}" stroke="#eef2f7"/><text x="${X(h)}" y="${m.t + ph + 14}" text-anchor="middle" fill="#475569">${h}</text>`);
  o.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="#94a3b8"/><text x="${m.l + pw / 2}" y="${Hh - 4}" text-anchor="middle" fill="#475569">Time (hours)</text><text transform="translate(13,${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="#475569">Tank level (% of full)</text>`);
  const tt = sel ? r.cfg.tanks[sel] : null; if (tt) [['alarm', '#d97706', 'high alarm'], ['closed', '#dc2626', 'inlet closed'], ['stop', '#16a34a', 'stop / divert'], ['call', '#2563eb', 'call'], ['min', '#6b7280', 'minimum']].forEach(([k, c, n]) => o.push(`<line x1="${m.l}" y1="${Y(tt[k])}" x2="${W - m.r}" y2="${Y(tt[k])}" stroke="${c}" stroke-dasharray="5 4" opacity=".8"/><text x="${W - m.r - 3}" y="${Y(tt[k]) - 3}" text-anchor="end" font-size="9.5" fill="${c}">${n} ${tt[k]}%</text>`));
  ids.forEach((id, i) => o.push(`<polyline points="${r.t.map((t, k) => `${X(t / 3600).toFixed(1)},${Y(r.lev[id][k]).toFixed(1)}`).join(' ')}" fill="none" stroke="${EPSC[i % 7]}" stroke-width="${id === sel ? 3 : 2}" opacity="${sel && id !== sel ? .45 : 1}"/>`));
  ids.forEach((id, i) => o.push(`<rect x="${m.l + 8 + i * 92}" y="6" width="12" height="3.5" fill="${EPSC[i % 7]}"/><text x="${m.l + 24 + i * 92}" y="11" fill="#0f172a" font-size="10.5">${esc(id)}</text>`));
  o.push(`<line id="epsCur" x1="${m.l}" y1="${m.t}" x2="${m.l}" y2="${m.t + ph}" stroke="#0f172a" stroke-width="1.4"/><text id="epsClock" x="${W - m.r}" y="16" text-anchor="end" font-weight="700" fill="#2563eb"></text></svg>`);
  // pump strips
  const gs = r.plan.groups, sh = 18, H2 = gs.length * (sh + 6) + 24, p2 = [`<svg viewBox="0 0 ${W} ${H2}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="10.5"><rect width="${W}" height="${H2}" fill="#fff"/><text x="${m.l}" y="12" font-weight="600" fill="#0f172a">Pumps running (colour = destination)</text>`];
  const dcol = {}; ids.forEach((id, i) => { dcol[id] = EPSC[i % 7]; });
  gs.forEach((g, gi) => { const y = 20 + gi * (sh + 6); p2.push(`<text x="${m.l - 6}" y="${y + 13}" text-anchor="end" fill="#0f172a">${g.bore ? 'Bores' : esc(g.key)}</text><rect x="${m.l}" y="${y}" width="${pw}" height="${sh}" fill="#f1f5f9"/>`); r.on[g.key].forEach((s, k) => { if (!s || s[1] < .05) return; const w = Math.max(1, pw / r.t.length + .6); p2.push(`<rect x="${(m.l + k / r.t.length * pw).toFixed(1)}" y="${y}" width="${w.toFixed(1)}" height="${sh}" fill="${dcol[s[0]] || '#2563eb'}"/>`); }); });
  p2.push(`<line id="epsCur2" x1="${m.l}" y1="14" x2="${m.l}" y2="${H2}" stroke="#0f172a" stroke-width="1.4"/></svg>`);
  return `<div class="chartbox">${o.join('')}${p2.join('')}</div>`;
}
function epsTableHTML(r, k) {
  const f = epsFrame(k), tanks = Object.keys(r.lev); if (!f) return '';
  const rows = tanks.map(id => { const t = r.cfg.tanks[id], l = r.lev[id][f.k], q = r.q[id][f.k], vol = l / 100 * t.cap, toAl = q > .01 && l < t.alarm ? ((t.alarm - l) / 100 * t.cap) / (q / 1000) / 3600 : null, toFull = q > .01 ? ((100 - l) / 100 * t.cap) / (q / 1000) / 3600 : null, toEmpty = q < -.01 ? (l / 100 * t.cap) / (-q / 1000) / 3600 : null;
    return `<tr><td><b>${esc(id)}</b></td><td class="n">${l.toFixed(1)}%</td><td class="n">${vol.toFixed(0)} / ${t.cap.toFixed(0)} m³</td><td class="n">${((t.alarm - l) / 100 * t.cap).toFixed(0)} m³</td><td class="n">${q >= 0 ? '+' : ''}${q.toFixed(1)}</td><td class="n">${l >= t.alarm ? '<b style="color:#d97706">in alarm</b>' : toAl === null ? '-' : epsHrs(toAl)}</td><td class="n">${toFull !== null ? epsHrs(toFull) : toEmpty !== null ? 'empty in ' + epsHrs(toEmpty) : '-'}</td></tr>`; }).join('');
  return `<div class="tw"><table class="t"><thead><tr><th>Tank (at the cursor)</th><th>Level</th><th>Volume / capacity</th><th>Buffer to high alarm</th><th>Net flow (${fL()})</th><th>Time to high alarm</th><th>Time to full / empty</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function epsCursor(k) {
  const r = EPS.res, sv = document.getElementById('epsSvg'); if (!r || r.err || !sv) return; const f = epsFrame(k); if (!f) return; EPS.k = f.k;
  const m = { l: 56, r: 16 }, pw = 980 - m.l - m.r, x = m.l + f.k / Math.max(1, r.t.length - 1) * pw, c = document.getElementById('epsCur'), c2 = document.getElementById('epsCur2'); if (c) { c.setAttribute('x1', x); c.setAttribute('x2', x); } if (c2) { c2.setAttribute('x1', x); c2.setAttribute('x2', x); }
  const ck = document.getElementById('epsClock'); if (ck) ck.textContent = `t = ${(f.t / 3600).toFixed(2)} h`; const tb = document.getElementById('epsTbl'); if (tb) tb.innerHTML = epsTableHTML(r, f.k);
  const sl = document.getElementById('epsSeek'); if (sl && +sl.value !== f.k) sl.value = f.k; if (typeof EPS.on3d === 'function') EPS.on3d(f); try { epsDiagDraw(f); } catch (x) { console.error(x); }
}
function epsRender() {
  const pane = document.getElementById('epsPane'); if (!pane) return; const cfg = epsCfg(); let plan = epsPlan(), res = EPS.res;
  if (plan.err) { pane.innerHTML = `<div class="sec"><h3>Water balance</h3><div class="banner err">${esc(plan.err)}</div></div>`; return; }
  const num_ = (id, k, v, w = 62) => `<input class="in" style="width:${w}px" data-eps="${esc(id)}.${k}" value="${v}">`;
  const tanks = S.elements.filter(e => e.type === 'tank'), bores = plan.groups.find(g => g.bore);
  const trs = tanks.map(e => { const t = cfg.tanks[e.id]; return `<tr><td><b>${esc(e.id)}</b> <span class="hint">${esc(e.name || '')}</span></td><td class="n">${t.cap.toFixed(0)}</td><td>${num_(e.id, 'init', t.init)}</td><td>${num_(e.id, 'draw', t.draw)}</td><td>${num_(e.id, 'call', t.call)}</td><td>${num_(e.id, 'stop', t.stop)}</td><td>${num_(e.id, 'alarm', t.alarm)}</td><td>${num_(e.id, 'closed', t.closed)}</td><td>${num_(e.id, 'min', t.min)}</td><td><label class="chk"><input type="radio" name="epsSel" data-epssel="${esc(e.id)}" ${EPS.sel === e.id ? 'checked' : ''}> show lines</label></td></tr>`; }).join('');
  const flows = plan.groups.map(g => g.destList.map(d => { const ids = g.bore ? cfg.bores || [] : g.pumpList.map(p => p.id); const q = ids.length ? epsQ(plan, g, d.sink.id, ids) : { Q: 0 }; return `<tr><td>${g.bore ? 'Bores' : esc(g.key)}</td><td>${esc(ids.join(' + ') || 'none selected')}</td><td>${esc(g.src ? g.src.id + ' &rarr; ' : 'pump &rarr; ')}${esc(d.sink.id)}</td><td>${esc(d.kind)}</td><td class="n"><b>${fr(q.Q, 1)}</b> ${fL()}</td></tr>`; }).join('')).join('');
  const boreChk = bores ? bores.pumpList.map(p => `<label class="chk"><input type="checkbox" data-epsb="${esc(p.id)}" ${(cfg.bores || []).includes(p.id) || (!cfg.bores && !HYD.p.off[p.id]) ? 'checked' : ''}> ${esc(p.id)}</label>`).join(' ') : '';
  pane.innerHTML = `<div class="sec"><h3>Water balance (extended-period simulation)</h3><p class="muted small">Shows how the tanks fill and empty over time, when the pumps start, stop and divert, how much buffer is left before each tank reaches its high alarm, and how long that takes. Pump flows come from the network solver (same as the Hydraulics tab) for the pathway in use, so they follow the P&amp;ID sizes and pump data.</p>
  <div class="hform" style="gap:10px;align-items:end;flex-wrap:wrap"><label>Simulate (hours) ${num_('', 'hours', cfg.hours, 70)}</label><label>Bore pumps in service ${boreChk || '<span class="hint">none</span>'}</label><button class="btn pri" data-epsa="run">Run water balance</button><button class="btn" data-epsa="play">&#9654; Play</button><button class="btn" data-epsa="restart">&#8634; Restart</button><label>Speed <select data-epsa="speed"><option value="1">1x</option><option value="4" selected>4x</option><option value="16">16x</option><option value="64">64x</option></select></label><input type="range" id="epsSeek" min="0" max="${res && !res.err ? res.t.length - 1 : 0}" value="0" style="flex:1;min-width:200px"></div></div>
  <div class="sec"><h3>Tank rules</h3><div class="tw"><table class="t"><thead><tr><th>Tank</th><th>Capacity m³</th><th>Start level %</th><th>Draw-off ${fL()}</th><th>Call %</th><th>Stop / divert %</th><th>High alarm % (inlet starts to close)</th><th>Inlet closed %</th><th>Minimum %</th><th></th></tr></thead><tbody>${trs}</tbody></table></div>
  <p class="muted small"><b>How the rules work.</b> A tank calls for water when it falls to its <i>Call</i> level and keeps filling until it reaches <i>Stop / divert</i>. The bore pumps feed the primary tank first; when it is at its stop level they are diverted to the secondary (by-pass) tank, and when that is also full they stop. Transfer pumps (for example P-104) run only when the bores are off. Above the <i>High alarm</i> level the inlet control valve (PSV) closes progressively, reaching fully closed at <i>Inlet closed</i>, so the inflow tapers to zero. Draw-off is a constant demand from the tank.</p>
  <div class="tw"><table class="t"><thead><tr><th>Pump group</th><th>Pumps</th><th>Route</th><th>Duty</th><th>Delivered flow</th></tr></thead><tbody>${flows}</tbody></table></div></div>
  ${epsIvHTML()}
  <div id="epsOut">${res && !res.err ? epsOutHTML(res) : '<div class="sec"><p class="muted">Press <b>Run water balance</b>.</p></div>'}</div>`;
  if (res && !res.err) { epsDiagBind(); epsCursor(EPS.k || 0); }
  pane.onchange = ev => { const t = ev.target; if (t.dataset.eps !== undefined) { const [id, k] = t.dataset.eps.split('.'); if (id === '') cfg[k] = Math.max(1, +t.value || 48); else { cfg.tanks[id][k] = +t.value; } EPS.res = null; touch(); epsRender(); } else if (t.dataset.epsb) { const s = new Set(cfg.bores || (bores ? bores.pumpList.filter(p => !HYD.p.off[p.id]).map(p => p.id) : [])); t.checked ? s.add(t.dataset.epsb) : s.delete(t.dataset.epsb); cfg.bores = [...s]; EPS.res = null; touch(); epsRender(); } else if (t.dataset.epssel) { EPS.sel = t.dataset.epssel; epsRender(); } else if (t.dataset.epsa === 'speed') EPS.speed = +t.value; };
  pane.oninput = ev => { if (ev.target.id === 'epsSeek') { EPS.pos = +ev.target.value; epsCursor(EPS.pos); } };
  pane.onclick = ev => { const b = ev.target.closest('[data-epsa]'); if (!b || b.tagName === 'SELECT') return; const a = b.dataset.epsa;
    if (a === 'run') { busyRun('Running the water balance...', () => { EPS.res = epsRun(); EPS.k = 0; EPS.pos = 0; }).then(() => epsRender()); }
    if (a === 'addiv') { const lid = b.dataset.line, ne = addInline(lid, 'isolation_valve', .5); if (ne) { toast(`${ne.id} inserted in line ${lid}. It is closed whenever its branch is not the active route. Press Accept changes on the P&ID tab, then run the water balance again.`); touch(); EPS.res = null; try { renderDrawing(); } catch (x) { } epsRender(); } return; }
    if (a === 'play') epsPlay(b); if (a === 'restart') { EPS.pos = 0; epsCursor(0); } };
  EPS.speed = EPS.speed || 4; const sp = pane.querySelector('select[data-epsa=speed]'); if (sp) sp.value = String(EPS.speed);
}
function epsOutHTML(r) {
  if (r.err) return `<div class="banner err">${esc(r.err)}</div>`;
  const tanks = Object.keys(r.lev), s = tanks.map(id => { const x = r['s_' + id], t = r.cfg.tanks[id]; return `<tr><td><b>${esc(id)}</b></td><td class="n">${x.init.toFixed(0)}%</td><td class="n">${x.end.toFixed(0)}%</td><td class="n">${x.min.toFixed(0)}% / ${x.max.toFixed(0)}%</td><td class="n">${epsHrs(x.toStop)}</td><td class="n">${epsHrs(x.toAlarm)}</td><td class="n">${epsHrs(x.toClosed)}</td><td class="n">${x.toCall === null ? 'not reached' : epsHrs(x.toCall)}</td></tr>`; }).join('');
  return `<div class="sec"><h3>Animation: pumps, valves and tank filling <span class="hint">follows the time cursor; press Play</span></h3>${epsDiagHTML()}</div>
  <div class="sec"><h3>Valve and pump operations <span class="hint">what opens, closes and throttles at each changeover</span></h3><div id="epsValves"></div></div>
  <div class="sec"><h3>3D model of the plant: valves and pumps operating <span class="hint">drag to turn 360&deg;, wheel to zoom; valve levers turn in-line (open) or across the pipe (closed); follows the time cursor and Play</span></h3><div id="eps3Host" style="height:520px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;overflow:hidden"></div></div>
  <div class="sec"><h3>Tanks filling: 3D model of each tank <span class="hint">water level, volume, used and spare capacity at the time cursor; rings are the control levels</span></h3><div id="epsTk3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px">${tanks.map(id => `<div class="card" style="border:1px solid #cbd5e1;border-radius:8px;background:#fff;overflow:hidden"><div id="epsTkT_${esc(id)}" style="padding:6px 10px;font-weight:700"></div><div id="epsTkH_${esc(id)}" style="height:320px"></div><div id="epsTkB_${esc(id)}" style="padding:6px 10px"></div></div>`).join('')}</div><div id="epsCap" style="margin-top:8px"></div></div>
  <details class="sec"><summary><strong>Level chart and pump timeline</strong> (click the chart to move the time cursor)</summary>${epsChartHTML(r)}<div class="muted small">Black line = time cursor. Dashed lines on the chart are the rules of the tank selected in the table above.</div><div id="epsTbl"></div></details>
  <div class="sec"><h3>Summary over ${r.cfg.hours} hours</h3><div class="tw"><table class="t"><thead><tr><th>Tank</th><th>Start</th><th>End</th><th>Lowest / highest</th><th>Time to stop / divert level</th><th>Time to high alarm</th><th>Time to inlet closed</th><th>Time to call level</th></tr></thead><tbody>${s}</tbody></table></div>
  <h3 style="margin-top:12px">Event log</h3><div class="tw" style="max-height:260px;overflow:auto"><table class="t"><thead><tr><th>Time</th><th>Event</th></tr></thead><tbody>${r.ev.map(e => `<tr><td class="n">${(e.t / 3600).toFixed(2)} h</td><td>${esc(e.txt)}</td></tr>`).join('') || '<tr><td colspan="2">No events.</td></tr>'}</tbody></table></div></div>`;
}
function epsPlay(btn) {
  const r = EPS.res; if (!r || r.err) return toast('Run the water balance first.');
  if (EPS.playing) { EPS.playing = false; cancelAnimationFrame(EPS.raf); btn.innerHTML = '&#9654; Play'; return; }
  EPS.playing = true; btn.innerHTML = '&#10074;&#10074; Pause'; if ((EPS.pos || 0) >= r.t.length - 1) EPS.pos = 0; let last = 0;
  const tick = ts => { if (!EPS.playing) return; if (!document.getElementById('epsSvg')) { EPS.playing = false; return; } if (!last) last = ts; const dt = (ts - last) / 1000; last = ts; EPS.pos = (EPS.pos || 0) + dt * (EPS.speed || 4) * 3; if (EPS.pos >= r.t.length - 1) { EPS.pos = r.t.length - 1; EPS.playing = false; btn.innerHTML = '&#9654; Play'; } epsCursor(EPS.pos); EPS.raf = requestAnimationFrame(tick); };
  EPS.raf = requestAnimationFrame(tick);
}


/* ================= Animation on the 2D isometric: pumps, valves, flows and the tanks filling ================= */
const EPZ = { Z: { z: 0 }, sig: '', o: null };
const EPS_GRN = '#16a34a', EPS_RED = '#f28b82', EPS_AMB = '#fbbf24';
function epsDiagHTML() {
  return `<div class="row" style="gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:4px"><button class="btn sm" data-epsz="out">&minus;</button><button class="btn sm" data-epsz="fit">Fit</button><button class="btn sm" data-epsz="in">+</button>${isoRotHTML()}<button class="btn pri sm" data-epsa="play2" style="font-weight:700">&#9654; Play / Pause</button><span class="hint">Green = open / running, red = closed / off, amber = throttling. Water in the tanks follows the simulated volume.</span></div>
  <div id="epsNarr" class="lg3cap" style="display:block;border-left:4px solid #2563eb;padding:6px 10px;margin:4px 0;min-height:42px"></div>
  <div class="lgpid" id="epsDiag" style="overflow:auto;height:62vh;cursor:grab;background:#fff;border:1px solid #cbd5e1;border-radius:8px"></div>`;
}
function epsDiagBind() {
  const pane = document.getElementById('epsPane'); EPZ.sig = '';
  pane.querySelectorAll('[data-epsz]').forEach(b => b.onclick = () => { const a = b.dataset.epsz, h = document.getElementById('epsDiag'); if (a === 'fit') { EPZ.Z.z = 0; EPZ.sig = ''; epsCursor(EPS.k || 0); } else if (EPZ.Z.apply && h) EPZ.Z.apply(EPZ.Z.z * (a === 'in' ? 1.3 : 1 / 1.3), h.clientWidth / 2, h.clientHeight / 2); });
  const p2 = pane.querySelector('[data-epsa="play2"]'); if (p2) p2.onclick = () => { const pb = pane.querySelector('button[data-epsa="play"]'); if (pb) epsPlay(pb); };
  try { if (EPS.api3d) { EPS.api3d.dispose(); EPS.api3d = null; } const h3 = document.getElementById('eps3Host'); if (h3) { if (typeof v3Supported === 'function' && v3Supported() && typeof p3Make === 'function') EPS.api3d = p3Make(h3, 0, 'eps3d', { n: Math.max(1, S.elements.filter(x => x.type === 'pump').length), h: 520, white: true }); else h3.innerHTML = '<div class="hint" style="padding:20px">3D needs WebGL, which this browser does not offer here.</div>'; } } catch (err) { console.error(err); }
  try { (EPS.tk3 || []).forEach(a => a.dispose()); EPS.tk3 = []; EPS.tkApi = {}; Object.keys(EPS.res.lev).forEach(id => { const h = document.getElementById('epsTkH_' + id); if (h) { const api = tk3Make(h, id, EPS.res.cfg.tanks[id]); EPS.tk3.push(api); EPS.tkApi[id] = api; } }); } catch (err) { console.error(err); }
  EPS.vis = {}; EPS.snap = true;
  isoRotBind(pane, () => { const h = document.getElementById('epsDiag'), sl = h.scrollLeft, st = h.scrollTop; EPZ.sig = ''; epsDiagDraw(epsFrame(EPS.k || 0)); h.scrollLeft = sl; h.scrollTop = st; });
}
const epsTap = (cfg, id, lev) => { const t = cfg.tanks[id]; return t.closed > t.alarm ? Math.max(0, Math.min(1, 1 - (lev - t.alarm) / (t.closed - t.alarm))) : (lev >= t.alarm ? 0 : 1); };
function epsDiagState(f) {
  const r = EPS.res, plan = r.plan, R = plan.R, cfg = r.cfg, P = { lines: {}, els: {}, badge: {} }, plabels = {}, lineData = {}, RC = { ok: '#16a34a', amb: '#d97706', bad: '#dc2626', none: '#6b7280' }, notes = [];
  const merge = (pp) => { ['lines', 'els', 'badge'].forEach(k => Object.keys(pp[k]).forEach(id => { if (k === 'badge') { if (!P.badge[id] || pp.els[id] === EPS_GRN) P.badge[id] = pp.badge[id]; } else if (!P[k][id] || pp[k][id] === EPS_GRN) P[k][id] = pp[k][id]; })); };
  const thr = {}, taps = {}; Object.keys(f.lv).forEach(id => { taps[id] = epsTap(cfg, id, f.lv[id]); });
  let any = false;
  plan.groups.forEach(g => { const s = f.on[g.key]; if (!s || !(s[1] > .05)) return; const ids = g.bore ? cfg.bores : g.pumpList.map(p => p.id), q = epsQ(plan, g, s[0], ids); if (!q.p || !q.o || q.o.err) return; any = true;
    merge(lgPaint(R, q.p)); const full = r.flowTab[g.key + '>' + s[0]] || 1, ratio = Math.max(0, Math.min(1, s[1] / full));
    Object.keys(q.o.lines).forEach(id => { const x = q.o.lines[id]; if (Math.abs(x.Q) * ratio < .05) return; plabels[id] = lgRows(id, x, ratio); lineData[id] = { Q: x.Q * ratio, V: x.V * ratio, pS: x.pS, pT: x.pT, rating: x.rating }; });
    q.p.els.forEach(e => { if (e.type === 'check_valve') { P.els[e.id] = EPS_GRN; P.badge[e.id] = 'OPEN'; } });
    const dst = s[0], tp = taps[dst], cvs = q.p.els.filter(e => e.type === 'control_valve'), inl = cvs.length ? cvs[cvs.length - 1] : null;
    if (inl && tp < 0.999) { thr[inl.id] = tp; P.els[inl.id] = tp <= .001 ? EPS_RED : EPS_AMB; P.badge[inl.id] = tp <= .001 ? 'CLOSED' : `THROTTLING ${Math.round(tp * 100)}%`; const lu = ins(inl.id)[0], ld = outs(inl.id)[0], du = lu && q.o.lines[lu.id], dd2 = ld && q.o.lines[ld.id], kp = (x, w) => x ? ` ${Math.round(Math.min(x.pS, x.pT))} kPa` : ''; notes.push(`${inl.id} (inlet to ${dst}) is closing: ${Math.round(tp * 100)}% open as ${dst} passes its high alarm${du && dd2 ? `; pressure at the valve: upstream${kp(du)}, downstream${kp(dd2)}` : ''}`); }
    notes.push(`${g.bore ? 'Bore pumps ' + ids.join(' + ') : g.key} &rarr; <b>${esc(dst)}</b> at ${fr(s[1], 1)} ${fL()}${g.destList[0] && dst !== g.destList[0].sink.id ? ' <b>(diverted to the by-pass)</b>' : ''}`); });
  S.elements.filter(e => e.type === 'pump').forEach(p => { const on = f.pumps.has(p.id); if (on) { P.els[p.id] = EPS_GRN; P.badge[p.id] = 'RUN'; } else { P.els[p.id] = EPS_RED; P.badge[p.id] = 'OFF'; } });
  S.elements.filter(e => e.type === 'check_valve').forEach(e => { if (!P.els[e.id]) { P.els[e.id] = EPS_RED; P.badge[e.id] = 'CLOSED'; } });
  S.elements.filter(e => ['isolation_valve', 'control_valve'].includes(e.type)).forEach(e => { if (!P.els[e.id]) { P.els[e.id] = EPS_RED; P.badge[e.id] = 'CLOSED'; } });
  if (!any) notes.push('All pumps stopped (tanks are at their stop levels or the source is at minimum).');
  const vt = {}; S.elements.filter(e => ['isolation_valve', 'control_valve'].includes(e.type)).forEach(e => { vt[e.id] = thr[e.id] !== undefined ? thr[e.id] : (P.els[e.id] === EPS_GRN ? 1 : 0); });
  const sig = JSON.stringify([ISO.yaw, ISO.pitch, view.isoScale, Object.keys(P.els).sort().map(k => P.els[k] + P.badge[k]), Object.keys(plabels).sort().map(k => k + plabels[k][0][0]), Object.keys(lineData).sort().map(k => Math.round(lineData[k].Q * 10))]);
  return { P, plabels, sig, notes, vt, elabels: lgNodeLabels(id => lineData[id]) };
}
function epsDiagDraw(f, fromTick) {
  const host = document.getElementById('epsDiag'); if (!host || !f || !EPS.res || EPS.res.err) return;
  const st = epsDiagState(f), cfg = EPS.res.cfg;
  if (!fromTick) { epsVSet(st.vt, EPS.snap || Math.abs(f.k - (EPS.lastK === undefined ? f.k : EPS.lastK)) > 40, f); EPS.lastK = f.k; EPS.snap = false; }
  { const ov = []; Object.keys(EPS.vis).forEach(id => { const v = EPS.vis[id]; if (Math.abs(v.cur - v.tgt) > .01 && st.P.els[id] !== undefined) { st.P.els[id] = EPS_AMB; const pc = Math.round(v.cur * 4) * 25; st.P.badge[id] = (v.tgt > v.cur ? 'OPENING ' : 'CLOSING ') + pc + '%'; ov.push(id + pc); } }); st.sig += '|' + ov.join(','); }
  if (EPS.ops && Math.abs(f.t - EPS.ops.t) < 1500 && (EPS.ops.open.length || EPS.ops.close.length)) st.notes.unshift(`<b>Changeover:</b> the filling tank has reached its stop level, so the pressure at the inlet valve falls away and the flow is sent another way. ${EPS.ops.close.length ? 'Closing: <b>' + EPS.ops.close.map(esc).join(', ') + '</b>. ' : ''}${EPS.ops.open.length ? 'Opening: <b>' + EPS.ops.open.map(esc).join(', ') + '</b>.' : ''}`);
  epsValvesDraw(st);
  if (st.sig !== EPZ.sig || !host.querySelector('svg')) { const sl = host.scrollLeft, sp = host.scrollTop, o = renderIso({ scaleMode: view.isoScale, mode: view.layoutMode, findings: [], selected: null, paint: st.P, plabels: st.plabels, elabels: st.elabels }); host.innerHTML = o.svg; EPZ.o = o; EPZ.sig = st.sig; zoomHost(host, EPZ.Z, o.w, o.h, null); host.scrollLeft = sl; host.scrollTop = sp; }
  // tanks: water level and volume
  host.querySelectorAll('.tw-body').forEach((el, i) => { const id = el.dataset.tk, e = E(id), pct = f.lv[id]; if (pct === undefined || !e) return; const fr_ = Math.max(0, Math.min(1, pct / 100)), g = tankGeom(e, 'dst'), cap = cfg.tanks[id].cap, w = (el.dataset.nest === '1' ? tankWaterN : tankWaterD)(+el.dataset.cx, +el.dataset.cy, fr_);
    el.setAttribute('d', w.body); const top = host.querySelectorAll('.tw-top')[i]; if (top) { top.setAttribute('cy', w.top); top.setAttribute('rx', w.rx); top.setAttribute('ry', w.ry); }
    const mk = host.querySelectorAll('.tw-mark')[i]; if (mk) mk.setAttribute('transform', `translate(0,${+mk.dataset.yb - 68 * fr_})`);
    let lb = host.querySelector(`.tw-lbl[data-tk="${id}"]`) || host.querySelector(`.tw-lbl2[data-tk="${id}"]`);
    if (!lb) { lb = document.createElementNS('http://www.w3.org/2000/svg', 'text'); lb.setAttribute('class', 'tw-lbl2'); lb.dataset.tk = id; lb.dataset.yb = (+el.dataset.cy + 34); lb.setAttribute('x', +el.dataset.cx + 62); lb.setAttribute('font-size', '9'); lb.setAttribute('font-weight', '700'); lb.setAttribute('fill', '#0b5fd6'); lb.setAttribute('stroke', '#fff'); lb.setAttribute('stroke-width', '3'); lb.setAttribute('paint-order', 'stroke'); el.parentNode.appendChild(lb); }
    if (lb) { lb.setAttribute('y', +lb.dataset.yb - 68 * fr_ - 6); lb.textContent = `${id}  ${(fr_ * g.H).toFixed(2)} m · ${(fr_ * cap).toFixed(0)} m³ · ${pct.toFixed(0)}%`; } });
  try { if (EPS.api3d) EPS.api3d.playState(Object.assign({}, f, { active: new Set(Object.keys(st.plabels)), valves: st.vt })); } catch (err) { console.error(err); }
  epsCapDraw(f); epsTankDraw(f);
  const nar = document.getElementById('epsNarr'); if (nar) nar.innerHTML = `<div style="font-weight:700">t = ${(f.t / 3600).toFixed(2)} h &nbsp; ${Object.keys(f.lv).map(id => `${esc(id)} ${f.lv[id].toFixed(0)}%`).join(' &nbsp; ')}</div>` + st.notes.map(x => `<div>${x}</div>`).join('');
}


/* Capacity used and spare capacity of every tank, live with the time cursor */
function epsCapDraw(f) {
  const host = document.getElementById('epsCap'), r = EPS.res; if (!host || !r || r.err) return; const k = f.k, t = r.t;
  const rows = Object.keys(r.lev).map(id => { const c = r.cfg.tanks[id], cap = c.cap, pct = r.lev[id][k], used = cap * pct / 100, spare = cap - used, e = E(id), g = tankGeom(e, 'dst');
    const k0 = Math.max(0, k - 3), dt = t[k] - t[k0], rate = dt > 0 ? (r.lev[id][k] - r.lev[id][k0]) / 100 * cap / dt : 0;   // m3/s
    const tgt = c.alarm > 0 ? c.alarm : 100, left = cap * (tgt - pct) / 100, eta = rate > 1e-6 && left > 0 ? left / rate : null;
    const col = pct >= c.alarm && c.alarm > 0 ? '#dc2626' : pct >= c.stop ? '#d97706' : '#2563eb';
    return `<tr><td><b>${esc(id)}</b></td><td class="n">${(pct / 100 * g.H).toFixed(2)} m</td><td class="n">${used.toFixed(0)} m&sup3;</td><td class="n">${spare.toFixed(0)} m&sup3;</td><td class="n">${cap.toFixed(0)} m&sup3;</td><td style="min-width:160px"><div style="height:12px;background:#e2e8f0;border-radius:6px;overflow:hidden"><div style="height:100%;width:${Math.max(0, Math.min(100, pct)).toFixed(0)}%;background:${col}"></div></div><div class="muted small">${pct.toFixed(0)}% used &middot; ${(100 - pct).toFixed(0)}% spare</div></td><td class="n">${rate > 1e-6 ? '+' : ''}${(rate * 3600).toFixed(0)} m&sup3;/h</td><td>${eta !== null ? 'full to ' + tgt + '% in ' + (eta / 3600).toFixed(1) + ' h' : rate < -1e-6 ? 'draining' : 'steady'}</td></tr>`; }).join('');
  host.innerHTML = `<div class="tw"><table class="t"><thead><tr><th>Tank</th><th>Level</th><th>Used</th><th>Spare</th><th>Capacity</th><th>Fill</th><th>Net inflow</th><th>Outlook</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}


/* ---- valve states: each isolation / control valve moves toward its target (open / closed / throttled) over a couple of seconds, so the changeover is seen happening */
function epsVSet(tg, snap, f) {
  let moving = false, op = [], cl = [];
  Object.keys(tg).forEach(id => { const v = EPS.vis[id]; if (!v) { EPS.vis[id] = { cur: tg[id], tgt: tg[id] }; return; } if (Math.abs(v.tgt - tg[id]) > .02) { if (tg[id] > v.tgt) op.push(id); else cl.push(id); } v.tgt = tg[id]; if (snap) v.cur = v.tgt; if (Math.abs(v.cur - v.tgt) > .01) moving = true; });
  if (!snap && (op.length || cl.length)) EPS.ops = { t: f.t, open: op, close: cl };
  if (snap) EPS.ops = EPS.ops && EPS.ops.keep ? EPS.ops : EPS.ops;
  if (moving && !EPS.vraf) epsVLoop();
}
function epsVLoop() {
  let last = performance.now();
  const tick = now => { const dt = Math.min(.1, (now - last) / 1000); last = now; let moving = false;
    Object.keys(EPS.vis).forEach(id => { const v = EPS.vis[id]; if (v.cur !== v.tgt) { const d = v.tgt - v.cur, s = dt * .45; v.cur = Math.abs(d) <= s ? v.tgt : v.cur + Math.sign(d) * s; if (v.cur !== v.tgt) moving = true; } });
    if (!document.getElementById('epsDiag') || !EPS.res) { EPS.vraf = 0; return; }
    try { epsDiagDraw(epsFrame(EPS.k || 0), true); } catch (x) { console.error(x); }
    EPS.vraf = moving ? requestAnimationFrame(tick) : 0; };
  EPS.vraf = requestAnimationFrame(tick);
}
function epsValvesDraw(st) {
  const host = document.getElementById('epsValves'); if (!host) return; const ids = Object.keys(st.vt).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const chip = id => { const v = EPS.vis[id] || { cur: st.vt[id], tgt: st.vt[id] }, mv = Math.abs(v.cur - v.tgt) > .01, f = v.cur, col = mv ? '#d97706' : f > .97 ? '#16a34a' : f < .03 ? '#dc2626' : '#d97706', txt = mv ? (v.tgt > v.cur ? 'OPENING ' : 'CLOSING ') + Math.round(v.cur * 100) + '%' : f > .97 ? 'OPEN' : f < .03 ? 'CLOSED' : 'THROTTLING ' + Math.round(f * 100) + '%';
    return `<span style="display:inline-flex;align-items:center;gap:5px;border:1.5px solid ${col};color:${col};border-radius:12px;padding:1px 9px;margin:2px 4px 2px 0;font-size:12px;font-weight:700;background:#fff"><span style="width:9px;height:9px;border-radius:50%;background:${col}"></span>${esc(id)} ${txt}</span>`; };
  const pumps = S.elements.filter(e => e.type === 'pump').map(p => { const on = EPS.res && epsFrame(EPS.k || 0).pumps.has(p.id); return `<span style="display:inline-flex;align-items:center;gap:5px;border:1.5px solid ${on ? '#16a34a' : '#dc2626'};color:${on ? '#16a34a' : '#dc2626'};border-radius:12px;padding:1px 9px;margin:2px 4px 2px 0;font-size:12px;font-weight:700;background:#fff">${esc(p.id)} ${on ? 'RUNNING' : 'OFF'}</span>`; }).join('');
  const o = EPS.ops, ops = o ? `<div style="border-left:4px solid #d97706;background:#fffbeb;padding:5px 10px;margin:4px 0;font-size:12.5px"><b>Last changeover (t = ${(o.t / 3600).toFixed(2)} h):</b> ${o.close.length ? 'closing <b>' + o.close.map(esc).join(', ') + '</b>' : ''}${o.close.length && o.open.length ? '; ' : ''}${o.open.length ? 'opening <b>' + o.open.map(esc).join(', ') + '</b>' : ''}.</div>` : '';
  host.innerHTML = ops + `<div>${pumps}</div><div>${ids.map(chip).join('')}</div>`;
}
/* ---- a check valve fed straight from a tee: offer an isolation valve between them so the tank cannot discharge back */
function epsBackflow() { return S.elements.filter(e => e.type === 'check_valve').map(e => { const i = ins(e.id); if (i.length !== 1) return null; const up = E(i[0].from); return up && up.type === 'tee' ? { nrv: e, tee: up, line: i[0] } : null; }).filter(Boolean); }
function epsIvHTML() { const b = epsBackflow(); if (!b.length) return ''; return b.map(x => `<div style="border-left:4px solid #dc2626;background:#fef2f2;padding:5px 10px;margin:6px 0;font-size:12.5px"><b>${esc(x.nrv.id)}</b> is fed straight from <b>${esc(x.tee.id)}</b> with no isolation valve between them, so nothing stops the tank discharging back through the branch when it is not in use. <button class="btn sm pri" data-epsa="addiv" data-line="${esc(x.line.id)}">Insert IV between ${esc(x.tee.id)} and ${esc(x.nrv.id)}</button></div>`).join(''); }
/* ---- tank cards */
function epsTankDraw(f) {
  const r = EPS.res; if (!r || r.err || !EPS.tkApi) return;
  Object.keys(r.lev).forEach(id => { const c = r.cfg.tanks[id], e = E(id), g = tankGeom(e, 'dst'), pct = r.lev[id][f.k], cap = c.cap, used = cap * pct / 100, q = r.q[id][f.k], api = EPS.tkApi[id]; if (api) api.set({ pct, inQ: Math.max(0, q), outQ: Math.max(0, -q) });
    const t = document.getElementById('epsTkT_' + id), b = document.getElementById('epsTkB_' + id); if (!t || !b) return;
    const state = q > .05 ? `<span style="color:#16a34a">FILLING +${q.toFixed(1)} L/s</span>` : q < -.05 ? `<span style="color:#dc2626">EMPTYING ${q.toFixed(1)} L/s</span>` : '<span style="color:#64748b">STEADY</span>', col = pct >= c.alarm ? '#dc2626' : pct >= c.stop ? '#d97706' : '#2563eb';
    t.innerHTML = `${esc(id)} <span style="font-weight:500">${tkKind(e) === 'turkeys_nest' ? "turkey's nest" : 'tank'} &middot; ${(pct / 100 * g.H).toFixed(2)} m &middot; ${used.toFixed(0)} m&sup3; &middot; ${pct.toFixed(0)}%</span> <span style="float:right;font-size:12px">${state}</span>`;
    b.innerHTML = `<div style="height:12px;background:#e2e8f0;border-radius:6px;overflow:hidden"><div style="height:100%;width:${Math.max(0, Math.min(100, pct)).toFixed(0)}%;background:${col}"></div></div><div class="small" style="margin-top:3px">Used <b>${used.toFixed(0)} m&sup3;</b> (${pct.toFixed(0)}%) &middot; spare <b>${(cap - used).toFixed(0)} m&sup3;</b> (${(100 - pct).toFixed(0)}%) of ${cap.toFixed(0)} m&sup3; &middot; ${pct >= c.alarm ? '<b style="color:#dc2626">above the high alarm</b>' : (((c.alarm - pct) / 100 * cap).toFixed(0) + ' m&sup3; to the high alarm')}</div>`; });
}
