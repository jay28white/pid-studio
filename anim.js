/* Animated explainers with a play button, driven by the real run data:
   1. Air valve operation (Hydraulics tab): float, water level, air in / out, upstream / at-valve / downstream pressure.
   2. NPSH suction (NPSH tab): tank level and the hydraulic grade line as the pump starts and as the tank draws down.
   3. Mitigation device (Mitigation tab): pressure wave through the line and what the relief valve / air valve / bladder vessel does. */

const ANI = {};   // state per panel
const AC = { w: '#bcd9f5', wd: '#2f80ed', air: '#e8f0f8', ink: '#14213d', grid: '#e3e8ef', red: '#c0392b', org: '#e67e22', grn: '#17794a', gray: '#6b7280', pur: '#7b3fb8' };
const aF = (v, d = 1) => { if (v === undefined || v === null || !isFinite(v)) return ''; const r = (+v).toFixed(d); return /^-0(\.0+)?$/.test(r) ? r.slice(1) : r; };
const aClamp = (v, a, b) => Math.max(a, Math.min(b, v));

function aniControls(id, extra) {
  return `<div class="hform" style="gap:8px;align-items:center;flex-wrap:wrap"><button class="btn pri sm" data-ani="play" data-aid="${id}">&#9654; Play</button><button class="btn sm" data-ani="restart" data-aid="${id}">&#8634; Restart</button><label>Speed <select data-ani="speed" data-aid="${id}"><option value="0.25">0.25x</option><option value="0.5">0.5x</option><option value="1" selected>1x</option><option value="2">2x</option><option value="4">4x</option></select></label><input type="range" min="0" max="1000" value="0" data-ani="seek" data-aid="${id}" style="flex:1;min-width:160px">${extra || ''}</div>`;
}
/* generic player: draw(f) is called with the position 0..1 */
function aniBind(id, draw, dur) {
  const root = document.getElementById(id); if (!root) return;
  const st = ANI[id] = Object.assign(ANI[id] || {}, { f: 0, playing: false, speed: 1, dur: dur || 24, draw }); cancelAnimationFrame(st.raf);
  const btn = () => root.querySelector('[data-ani=play]'), seek = () => root.querySelector('[data-ani=seek]');
  const set = f => { st.f = aClamp(f, 0, 1); const sk = seek(); if (sk) sk.value = Math.round(st.f * 1000); try { st.draw(st.f); } catch (e) { console.error(e); } };
  const tick = ts => {
    if (!st.playing) return; if (!document.body.contains(root)) { st.playing = false; return; }
    if (!st.last) st.last = ts; const dt = (ts - st.last) / 1000; st.last = ts; set(st.f + dt * st.speed / st.dur);
    if (st.f >= 1) { st.playing = false; btn().innerHTML = '&#9654; Play'; return; } st.raf = requestAnimationFrame(tick);
  };
  root.onclick = ev => { const b = ev.target.closest('[data-ani]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return; ev.stopPropagation();
    if (b.dataset.ani === 'play') { if (st.playing) { st.playing = false; b.innerHTML = '&#9654; Play'; } else { if (st.f >= 1) st.f = 0; st.playing = true; st.last = 0; b.innerHTML = '&#10074;&#10074; Pause'; st.raf = requestAnimationFrame(tick); } }
    if (b.dataset.ani === 'restart') { st.last = 0; set(0); } };
  root.oninput = ev => { if (ev.target.dataset.ani === 'seek') set(+ev.target.value / 1000); };
  root.addEventListener('change', ev => { ev.stopPropagation(); if (ev.target.dataset.ani === 'speed') st.speed = +ev.target.value; });
  st.set = set; set(st.f || 0);
}
const aniSel = (id, k) => ((ANI[id] || (ANI[id] = {}))[k]);
/* resample (t[], v[]) onto N+1 evenly spaced points over [0, T] */
function aniRes(t, v, T, N = 400) { const o = new Float32Array(N + 1); let j = 0; for (let i = 0; i <= N; i++) { const x = T * i / N; while (j < t.length - 2 && t[j + 1] < x) j++; const t0 = t[j], t1 = t[j + 1] ?? t0, w = t1 > t0 ? aClamp((x - t0) / (t1 - t0), 0, 1) : 0; o[i] = v[j] + ((v[j + 1] ?? v[j]) - v[j]) * w; } return o; }
const aniAt = (arr, f) => { const x = f * (arr.length - 1), i = Math.floor(x), w = x - i; return arr[i] + ((arr[Math.min(arr.length - 1, i + 1)] - arr[i]) * w); };

/* pressures (kPa g) at the pipe ends meeting a node, from the animation frames of a transient run */
function aniNodeP(net, tr, nodeId) {
  const fr = tr && tr.frames, nd = net.node && net.node[nodeId]; if (!fr || !fr.n || !nd) return null;
  const T = tr.tsim, res = {}, tt = Array.from({ length: fr.n }, (_, k) => fr.t[k]);
  nd.pipes.forEach(({ p, end }) => { const f = fr.pipes[p.id]; if (!f) return; const j = end === 's' ? 0 : f.M - 1, z = end === 's' ? p.z1 : p.z2, v = Array.from({ length: fr.n }, (_, k) => (f.H[k * f.M + j] - z) * p.rho * 9.81 / 1000); const key = end === 't' ? 'up' : 'dn'; if (!res[key]) res[key] = aniRes(tt, v, T); if (!res.any) res.any = res[key]; res.rho = p.rho; });
  return Object.assign(res, { T });
}
const aniRecS = (tr, name, T, N = 400) => { const s = tr.rec && tr.rec.series[name]; return s ? aniRes(tr.rec.t, s.v, T, N) : null; };

/* a round dial: value kPa on a scale lo..hi, centre (cx,cy) */
function aniDial(id, cx, cy, lab, lo, hi) {
  const R = 36, a0 = 135, span = 270, ang = v => (a0 + aClamp((v - lo) / (hi - lo), 0, 1) * span) * Math.PI / 180, pt = (a, r) => `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  const z = ang(0), ticks = []; for (let i = 0; i <= 10; i++) { const a = (a0 + span * i / 10) * Math.PI / 180; ticks.push(`<line x1="${pt(a, R - 5).split(',')[0]}" y1="${pt(a, R - 5).split(',')[1]}" x2="${pt(a, R).split(',')[0]}" y2="${pt(a, R).split(',')[1]}" stroke="#555"/>`); }
  return `<g><circle cx="${cx}" cy="${cy}" r="${R + 4}" fill="#fff" stroke="#333" stroke-width="2"/><path d="M${pt(ang(lo), R - 2)} A${R - 2},${R - 2} 0 0 1 ${pt(z, R - 2)}" fill="none" stroke="${AC.org}" stroke-width="5" opacity=".55"/><path d="M${pt(z, R - 2)} A${R - 2},${R - 2} 0 1 1 ${pt(ang(hi), R - 2)}" fill="none" stroke="${AC.wd}" stroke-width="5" opacity=".4"/>${ticks.join('')}<line id="${id}N" x1="${cx}" y1="${cy}" x2="${pt(ang(0), R - 8).split(',')[0]}" y2="${pt(ang(0), R - 8).split(',')[1]}" stroke="${AC.red}" stroke-width="2.4" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="3.5" fill="#333"/><text x="${cx}" y="${cy - R - 9}" text-anchor="middle" font-size="9.5" font-weight="600" fill="${AC.gray}">${lab}</text><text id="${id}T" x="${cx}" y="${cy + R + 20}" text-anchor="middle" font-size="12" font-weight="700" fill="${AC.ink}"></text></g>`;
}
function aniDialSet(id, cx, cy, lo, hi, v, rho) {
  const R = 28, a = (135 + aClamp((v - lo) / (hi - lo), 0, 1) * 270) * Math.PI / 180, n = document.getElementById(id + 'N'), t = document.getElementById(id + 'T'); if (!n) return;
  n.setAttribute('x2', (cx + R * Math.cos(a)).toFixed(1)); n.setAttribute('y2', (cy + R * Math.sin(a)).toFixed(1));
  t.textContent = `${aF(v, 0)} kPa (${aF(v / (rho * 9.81 / 1000), 1)} m)`; t.setAttribute('fill', v < -.5 ? AC.org : AC.ink);
}
function aniTrace(W, H, T, curves, o = {}) {   // static pressure-time strip; the cursor line has id o.id + 'C'
  const m = { l: 62, r: 14, t: 22, b: 26 }, pw = W - m.l - m.r, ph = H - m.t - m.b; let lo = Math.min(0, ...curves.map(c => Math.min(...c.a))), hi = Math.max(...curves.map(c => Math.max(...c.a)), 1); const sp = hi - lo || 1; lo -= sp * .06; hi += sp * .08;
  const X = v => m.l + v / T * pw, Y = v => m.t + (1 - (v - lo) / (hi - lo)) * ph, out = [`<svg viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/>`];
  niceTicks(lo, hi, 5).forEach(v => out.push(`<line x1="${m.l}" y1="${Y(v)}" x2="${W - m.r}" y2="${Y(v)}" stroke="${v === 0 ? '#666' : AC.grid}"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="${AC.gray}">${+v.toPrecision(4)}</text>`));
  (o.noTicks ? [] : niceTicks(0, T, 8)).forEach(v => out.push(`<text x="${X(v)}" y="${m.t + ph + 15}" text-anchor="middle" fill="${AC.gray}">${v}</text>`));
  out.push(`<rect x="${m.l}" y="${m.t}" width="${pw}" height="${ph}" fill="none" stroke="#999"/>`);
  curves.forEach(c => { const n = c.a.length - 1, step = Math.max(1, Math.floor(n / 300)); let pts = []; for (let i = 0; i <= n; i += step) pts.push(`${X(T * i / n).toFixed(1)},${Y(c.a[i]).toFixed(1)}`); out.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${c.col}" stroke-width="${c.w || 2}" ${c.dash ? `stroke-dasharray="${c.dash}"` : ''}/>`); });
  out.push(`<line id="${o.id}C" x1="${X(0)}" y1="${m.t}" x2="${X(0)}" y2="${m.t + ph}" stroke="${AC.ink}" stroke-width="1.4"/>`);
  out.push(`<text x="${m.l}" y="14" font-weight="600" fill="${AC.ink}">${o.title || ''}</text><text x="${m.l + pw / 2}" y="${H - 3}" text-anchor="middle" fill="${AC.gray}">${o.xlab || 'Time (s)'}</text></svg>`);
  return { svg: out.join(''), X, m, pw };
}
function aniCursor(id, tr, f, tr0) { const c = document.getElementById(id + 'C'), g = ANI[id] && ANI[id].tg; if (!c || !g) return; const x = g.m.l + f * g.pw; c.setAttribute('x1', x); c.setAttribute('x2', x); }

/* ======================================================= 1. AIR VALVE (Hydraulics tab) ======================================================= */
function avAnimHTML(r) {
  const net = r.net, tr = r.tr; if (!tr) return '';
  const has_ = (net.avs || []).length;
  const head = `<h3 style="margin:14px 0 4px">Air valve operation <span class="hint">how an air valve works through this run</span></h3>`;
  if (!has_) return `<div class="sec">${head}<p class="hint">There is no air valve in the model. Add an air valve on the P&amp;ID (or insert an anti-surge air valve from the P&amp;ID toolbar) and run a surge case to see its operation here.</p></div>`;
  const list = tr.avs && tr.avs.length ? tr.avs : [];
  if (!list.length) return `<div class="sec">${head}<p class="hint">Air valves are switched off in this run. Tick "Active in simulation" under Air valves and run again.</p></div>`;
  const cur = ANI.av && list.some(a => a.id === ANI.av.id) ? ANI.av.id : list[0].id; ANI.av = ANI.av || {}; ANI.av.id = cur;
  return `<div class="sec" id="aniAVsec">${head}<div class="chartbox" id="aniAV"><div class="hform" style="gap:8px;align-items:center;flex-wrap:wrap"><label>Air valve <select data-ani="avsel">${list.map(a => `<option ${a.id === cur ? 'selected' : ''}>${esc(a.id)}</option>`).join('')}</select></label><span class="muted small">Event: ${esc(r.label)}. Pressures come from the surge model at the valve.</span></div>${aniControls('aniAV')}<div id="aniAVbody"></div></div></div>`;
}
function avAnimBind(r) {
  const host = document.getElementById('aniAV'); if (!host || !r || !r.tr) return; const tr = r.tr, net = r.net, id = ANI.av && ANI.av.id; const a = (tr.avs || []).find(x => x.id === id) || (tr.avs || [])[0]; if (!a) return;
  const T = tr.tsim, N = 400, rec = tr.rec, P = aniRecS(tr, a.id + ' node pressure (kPa)', T, N), V = aniRecS(tr, a.id + ' air volume (L)', T, N), np = aniNodeP(net, tr, a.node);
  if (!P || !V) { document.getElementById('aniAVbody').innerHTML = '<p class="hint">No recorded series for this valve in the run.</p>'; return; }
  const Pu = (np && (np.up || np.any)) || P, Pd = (np && (np.dn || np.any)) || P, rho = (np && np.rho) || 1000, vmax = Math.max(...V), Vref = Math.max(2, vmax * 1.15);
  const pmax = Math.max(...P, ...Pu, ...Pd, 100), pmin = Math.min(...P, ...Pu, ...Pd, -50), lo = Math.min(-100, pmin * 1.1), hi = Math.max(100, pmax * 1.05);
  const kind = tr.kind, tEv = (r.params && r.params.tEvent) || 0;
  const why = {
    in: { t: 'AIR ENTERING', c: AC.org, x: kind === 'start' ? 'During pump start-up the line is not yet full, so air is pushed ahead of the water. Air coming in here is the pressure falling below the atmosphere as water drains away from this point.' : 'The water column is decelerating after the event and the pressure here has fallen below atmospheric. Atmospheric pressure is greater than the pipeline pressure, so it pushes air in through the large orifice. This stops a vacuum and stops the water column separating.' },
    out: { t: 'AIR EXHAUSTING', c: AC.wd, x: 'The pressure in the pipeline is above atmospheric, so the difference pushes the trapped air out. The float drops with the water level and opens the orifice; when the water arrives the float lifts and seals it. A small outlet orifice keeps the air leaving slowly, so the returning water does not slam.' },
    held: { t: 'AIR COLLECTED AT THE HIGH POINT', c: AC.gray, x: 'Air has collected at the high point and the water level in the valve is down. The pipeline is at pressure, so the air wants to escape: it leaves through the orifice at a rate set by the pressure difference to atmosphere.' },
    closed: { t: 'CLOSED', c: AC.grn, x: 'The valve body is full of water, which holds the float up against its seat. Nothing enters or leaves. It needs at least about 5 m of pressure to seal and operate properly.' } };
  const body = document.getElementById('aniAVbody'), W = 700, H = 410;
  const tg = aniTrace(980, 190, T, [{ a: P, col: AC.wd, w: 2 }, { a: V, col: AC.org, dash: '5 3', w: 1.8 }], { id: 'aniAVt', title: `Pressure at ${esc(a.id)} (kPa g, blue) and air in the valve (L, orange dashed)` });
  ANI.aniAV = ANI.aniAV || {}; ANI.aniAV.tg = tg;
  const dials = [[84, 232, 'UPSTREAM', 'avDu'], [532, 232, 'DOWNSTREAM', 'avDd'], [470, 120, 'AT THE VALVE', 'avDn']];
  body.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px"><div style="flex:1.7;min-width:420px"><svg id="avSvg" viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/>
    <rect x="20" y="340" width="610" height="40" fill="${AC.w}" stroke="#333" stroke-width="2"/>
    <rect id="avPocket" x="300" y="341" width="10" height="14" fill="#fff"/>
    <rect x="288" y="296" width="24" height="44" fill="${AC.w}" stroke="#333" stroke-width="2"/>
    <polygon points="288,306 312,306 288,326 312,326" fill="#fff" stroke="#333" stroke-width="2"/><text x="324" y="320" fill="${AC.gray}">isolating valve (open)</text>
    <rect x="250" y="112" width="100" height="184" rx="6" fill="#fff" stroke="#333" stroke-width="3"/>
    <rect id="avWater" x="252" y="150" width="96" height="144" fill="${AC.w}"/>
    <circle id="avFloat" cx="300" cy="140" r="24" fill="#f6c453" stroke="#8a6d1a" stroke-width="2.5"/>
    <rect x="250" y="96" width="32" height="16" fill="#555"/><rect x="318" y="96" width="32" height="16" fill="#555"/><text x="300" y="86" text-anchor="middle" fill="${AC.gray}">orifice (large in / small out)</text>
    <g id="avIn" opacity="0"><path d="M300 36 L300 90" stroke="${AC.org}" stroke-width="12" stroke-dasharray="14 8" id="avInP"/><polygon points="286,86 314,86 300,104" fill="${AC.org}"/><text x="316" y="52" fill="${AC.org}" font-weight="700">AIR IN (large orifice)</text></g>
    <g id="avOut" opacity="0"><path d="M300 90 L300 36" stroke="${AC.wd}" stroke-width="5" stroke-dasharray="9 7" id="avOutP"/><polygon points="292,42 308,42 300,26" fill="${AC.wd}"/><text x="316" y="52" fill="${AC.wd}" font-weight="700">AIR OUT (small orifice)</text></g>
    <text x="360" y="272" fill="${AC.gray}">water in the body</text><text x="360" y="218" fill="${AC.gray}">air in the body</text>
    <line x1="84" y1="268" x2="84" y2="340" stroke="#888" stroke-dasharray="3 3"/><line x1="532" y1="268" x2="532" y2="340" stroke="#888" stroke-dasharray="3 3"/><line x1="470" y1="150" x2="352" y2="200" stroke="#888" stroke-dasharray="3 3"/>
    <text x="30" y="395" fill="${AC.gray}">flow &rarr; pipeline</text><text x="610" y="395" text-anchor="end" fill="${AC.gray}">atmosphere = 0 kPa g</text>
    ${dials.map(([x, y, l, i]) => aniDial(i, x, y, l, lo, hi)).join('')}</svg></div>
    <div style="flex:1;min-width:250px"><div id="avCard" class="card" style="padding:10px"></div></div></div><div class="chartbox" id="avTrace">${tg.svg}</div>
    <div class="muted small">Float and water level follow the air volume the surge model records for the valve. Orange = pressure below atmospheric (air can come in). The dial needle sits at zero for atmospheric pressure.</div>`;
  let lvl = 0, off = 0;
  const draw = f => {
    const p = aniAt(P, f), v = aniAt(V, f), pu = aniAt(Pu, f), pd = aniAt(Pd, f), i0 = Math.max(0, Math.round(f * N) - 4), i1 = Math.min(N, Math.round(f * N) + 4), dv = (V[i1] - V[i0]) / Math.max(1e-6, (i1 - i0) * T / N);
    const state = dv > 0.02 ? 'in' : dv < -0.02 ? 'out' : v > 0.05 ? 'held' : 'closed', S0 = why[state];
    const target = 1 - aClamp(v / Vref, 0, 1) * .85; lvl += (target - lvl) * .35; if (Math.abs(target - lvl) < .002) lvl = target;
    const yTop = 296 - lvl * (296 - 150), $$ = i => document.getElementById(i); if (!$$('avWater')) return;
    $$('avWater').setAttribute('y', yTop); $$('avWater').setAttribute('height', 294 - yTop);
    const fy = aClamp(yTop - 6, 138, 270); $$('avFloat').setAttribute('cy', fy);
    $$('avPocket').setAttribute('width', 10 + 120 * aClamp(v / Vref, 0, 1)); $$('avPocket').setAttribute('x', 305 - (10 + 120 * aClamp(v / Vref, 0, 1)) / 2);
    off = (off + 1.6) % 40; const open = state !== 'closed';
    $$('avIn').setAttribute('opacity', state === 'in' ? 1 : 0); $$('avOut').setAttribute('opacity', state === 'out' || state === 'held' ? (state === 'held' ? .55 : 1) : 0);
    $$('avInP').setAttribute('stroke-dashoffset', -off); $$('avOutP').setAttribute('stroke-dashoffset', off);
    aniDialSet('avDu', 84, 232, lo, hi, pu, rho); aniDialSet('avDd', 532, 232, lo, hi, pd, rho); aniDialSet('avDn', 470, 120, lo, hi, p, rho);
    const t = f * T, sg = (x) => x < 0 ? `<b style="color:${AC.org}">${aF(x, 1)}</b>` : `<b>${aF(x, 1)}</b>`;
    $$('avCard').innerHTML = `<div style="font-weight:700;color:${S0.c};font-size:14px;margin-bottom:4px">${S0.t}</div><div class="small" style="margin-bottom:8px">${S0.x}</div><table class="t" style="width:100%"><tbody>
      <tr><td>Time</td><td class="n">${aF(t, 1)} s ${t < tEv ? '<span class="muted">(before the event)</span>' : ''}</td></tr>
      <tr><td>Upstream of the valve</td><td class="n">${sg(pu)} kPa &nbsp;${aF(pu / (rho * 9.81 / 1000), 1)} m</td></tr>
      <tr><td>At the valve</td><td class="n">${sg(p)} kPa &nbsp;${aF(p / (rho * 9.81 / 1000), 1)} m</td></tr>
      <tr><td>Downstream of the valve</td><td class="n">${sg(pd)} kPa &nbsp;${aF(pd / (rho * 9.81 / 1000), 1)} m</td></tr>
      <tr><td>Atmosphere minus line</td><td class="n">${sg(-p)} kPa</td></tr>
      <tr><td>Air in the valve / line</td><td class="n">${aF(v, 1)} L</td></tr>
      <tr><td>Air flow</td><td class="n">${Math.abs(dv) < .02 ? '0' : (dv > 0 ? 'in ' : 'out ') + aF(fv(Math.abs(dv)), 1)} ${fL()}</td></tr>
      <tr><td>Float</td><td>${open ? 'down, orifice open' : 'up, seated'}</td></tr></tbody></table>
      ${p < 49 && p > -5 ? `<div class="small" style="margin-top:6px;color:${AC.red}">Below about 5 m of pressure an air valve may not seat or vent properly.</div>` : ''}${vmax < .05 ? `<div class="small" style="margin-top:6px">In this run no air is drawn in at this valve: its pressure never falls to atmospheric. Try the pump shutdown or pump start case.</div>` : ''}`;
    aniCursor('aniAV', null, f);
  };
  host.onchange = ev => { if (ev.target.dataset.ani === 'avsel') { ANI.av.id = ev.target.value; ANI.aniAV.f = 0; avAnimBind(r); } };
  aniBind('aniAV', draw, 26);
}

/* ======================================================= 2. NPSH suction (NPSH tab) ======================================================= */
function npAnimState() { const b = nbData(); const A = ANI.np || (ANI.np = { sc: 0, mode: 'start', tr: 5, range: '' }); A.sc = Math.min(A.sc, b.sc.length - 1); return A; }
function npshAnimHTML() {
  const b = nbData(), A = npAnimState();
  return `<div class="sec" id="aniNPsec"><h3>Suction diagram <span class="hint">water level, hydraulic grade line and NPSH as the pump starts to draw from the tank</span></h3>
  <div class="chartbox" id="aniNP"><div class="hform" style="gap:10px;align-items:center;flex-wrap:wrap"><label>Case <select data-ani="npsc">${b.sc.map((s, i) => `<option value="${i}" ${A.sc === i ? 'selected' : ''}>${esc(s.n)} (${fq(s.Q / 3.6, 0)})</option>`).join('')}</select></label>
  <label>Show <select data-ani="npmode"><option value="start" ${A.mode === 'start' ? 'selected' : ''}>Pump start-up (seconds)</option><option value="draw" ${A.mode === 'draw' ? 'selected' : ''}>Tank drawdown (time compressed)</option></select></label>
  ${A.mode === 'start' ? `<label>Pump run-up time (s) <input class="in" type="number" step="any" min="0.5" style="width:60px" data-ani="nptr" value="${A.tr}"></label>` : `<label>Tank level range (m) <input class="in" type="number" step="any" min="0.1" style="width:60px" data-ani="nprange" value="${esc(A.range === '' ? npRange() : A.range)}"></label>`}</div>
  ${aniControls('aniNP')}<div id="aniNPbody"></div></div></div>`;
}
function npRange() { try { const u = S.pumpSel && S.pumpSel.suct; if (u && num(u.lvl_hi) > num(u.lvl_lo)) return +(u.lvl_hi - u.lvl_lo).toFixed(2); } catch (e) { /* default */ } return 2; }
function npshAnimBind() {
  const host = document.getElementById('aniNP'); if (!host) return; const b = nbData(), A = npAnimState(), s = b.sc[A.sc], c = nbCalc(s, b), sh = c.sh, g = 9.81, L = s.L, Af = c.A, Qf = s.Q / 3600;
  const Hs = +s.Hs, Ap = sh.Ap, Vp = sh.Vp, hf0 = sh.hf, nr = +s.nr, tr = Math.max(.5, +A.tr || 5), rng = Math.max(.1, num(A.range) ?? npRange()), start = A.mode === 'start';
  const T = start ? 20 : 1, t0 = 2;     // start mode: the pump starts at 2 s; draw mode: f runs from the high level to the low level
  const st = f => { if (start) { const t = f * T, x = aClamp((t - t0) / tr, 0, 1), q = Qf * (1 - Math.cos(Math.PI * x)) / 2, dq = (t - t0 > 0 && t - t0 < tr) ? Qf * Math.PI / (2 * tr) * Math.sin(Math.PI * x) : 0, hf = hf0 * (q / Qf) ** 2, ha = L / (g * Af) * dq; return { t, q, hf, ha, hs: Hs, na: Ap - Hs - hf - ha - Vp }; }
    const hs = (Hs - rng) + rng * f; return { t: f, q: Qf, hf: hf0, ha: 0, hs, na: Ap - hs - hf0 - Vp }; };
  const series = Array.from({ length: 401 }, (_, i) => st(i / 400).na), W = 980, H = 400, zv = -(Ap - Vp), zTop = 1.6, zBot = zv - 1.2, top = 26, ph = 340, Y = z => top + (zTop - z) / (zTop - zBot) * ph;
  const zb = -(Hs + 1.6), xT0 = 50, xT1 = 230, xR = 540, xP = 600;
  const pathPts = [[xT1, zb], [xR, zb], [xR, 0], [xP - 28, 0]], cum = [0]; for (let i = 1; i < pathPts.length; i++) cum.push(cum[i - 1] + Math.hypot(pathPts[i][0] - pathPts[i - 1][0], (Y(pathPts[i][1]) - Y(pathPts[i - 1][1])) )); const totalPx = cum[cum.length - 1];
  const tg = aniTrace(980, 170, T, [{ a: series, col: AC.wd, w: 2.2 }, { a: series.map(() => nr), col: AC.org, dash: '6 4', w: 1.6 }], { id: 'aniNPt', title: 'NPSH available (m, blue) against NPSH required (m, orange dashed)', xlab: start ? 'Time (s)' : 'Tank level: high at the left, low at the right', noTicks: !start });
  ANI.aniNP = ANI.aniNP || {}; ANI.aniNP.tg = tg;
  const body = document.getElementById('aniNPbody');
  body.innerHTML = `<div style="display:flex;flex-wrap:wrap;gap:10px"><div style="flex:1.8;min-width:460px"><svg id="npSvg" viewBox="0 0 ${W} ${H}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11"><rect width="${W}" height="${H}" fill="#fff"/>
    <rect id="npTankW" x="${xT0}" y="0" width="${xT1 - xT0}" height="10" fill="${AC.w}"/><path id="npSurf" d="" fill="${AC.w}" stroke="${AC.wd}" stroke-width="1.5"/>
    <path d="M${xT0} ${Y(-(Hs - rng) + 1)} L${xT0} ${Y(zb - .3)} L${xT1} ${Y(zb - .3)} L${xT1} ${Y(-(Hs - rng) + 1)}" fill="none" stroke="#333" stroke-width="3"/>
    <polyline points="${pathPts.map(q => `${q[0]},${Y(q[1])}`).join(' ')}" fill="none" stroke="#555" stroke-width="9" stroke-linejoin="round"/><polyline points="${pathPts.map(q => `${q[0]},${Y(q[1])}`).join(' ')}" fill="none" stroke="${AC.w}" stroke-width="5" stroke-linejoin="round"/>
    <circle cx="${xP + 16}" cy="${Y(0)}" r="26" fill="#fff" stroke="#333" stroke-width="3"/><text x="${xP + 16}" y="${Y(0) + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#333">PUMP</text><text x="${xP + 16}" y="${Y(0) + 44}" text-anchor="middle" fill="${AC.gray}">pump centreline</text>
    <line x1="${xT0 - 20}" y1="${Y(zv)}" x2="${W - 20}" y2="${Y(zv)}" stroke="${AC.red}" stroke-dasharray="7 4" stroke-width="1.6"/><text x="${W - 22}" y="${Y(zv) - 5}" text-anchor="end" fill="${AC.red}" font-weight="700">vapour pressure: the water boils below this line</text>
    <line x1="${xT0 - 20}" y1="${Y(zv + nr)}" x2="${W - 20}" y2="${Y(zv + nr)}" stroke="${AC.org}" stroke-dasharray="3 4" stroke-width="1.6"/><text x="${W - 22}" y="${Y(zv + nr) - 5}" text-anchor="end" fill="${AC.org}" font-weight="700">NPSH required (the grade line must stay above this at the pump)</text>
    <line id="npStat" x1="${xT1}" y1="0" x2="${xP - 28}" y2="0" stroke="${AC.gray}" stroke-dasharray="2 4"/>
    <polyline id="npHGL" points="" fill="none" stroke="${AC.ink}" stroke-width="3.2"/><circle id="npDot" r="6" fill="${AC.ink}"/>
    <line id="npMarg" x1="0" y1="0" x2="0" y2="0" stroke="${AC.grn}" stroke-width="5"/><text id="npMargT" font-weight="700" font-size="12" fill="${AC.grn}"></text>
    <text x="${xT0 + 6}" y="${H - 8}" fill="${AC.gray}">tank</text><text x="${xR + 6}" y="${Y(zb) - 14}" fill="${AC.gray}">suction pipe</text></svg></div>
    <div style="flex:1;min-width:250px"><div id="npCard" class="card" style="padding:10px"></div></div></div><div class="chartbox" id="npTrace">${tg.svg}</div>
    <div class="muted small">Black line = hydraulic grade line (HGL). At rest it is the flat tank level. When the pump draws water, friction lowers it along the pipe and, while the pump is still speeding up, the water in the pipe has to be accelerated, which pulls it lower again. NPSHa is the distance from the HGL at the pump down to the vapour pressure line. Spreadsheet basis: NPSHa = Ap &minus; Hs &minus; friction &minus; Vp. The acceleration term is a rigid-column estimate (L/gA &times; dQ/dt): the surge model gives the full start-up.</div>`;
  if (start) {   // why does it fail at start-up, and what fixes it
    const naMin = (tt, sc2) => { const c2 = nbCalc(sc2, b), h2 = c2.sh, A2 = c2.A, Q2 = sc2.Q / 3600; let m = 1e9, pk = 0; for (let i = 0; i <= 200; i++) { const x = i / 200, q = Q2 * (1 - Math.cos(Math.PI * x)) / 2, dq = Q2 * Math.PI / (2 * tt) * Math.sin(Math.PI * x), hf = h2.hf * (q / Q2) ** 2, ha = sc2.L / (g * A2) * dq; pk = Math.max(pk, ha); m = Math.min(m, h2.Ap - sc2.Hs - hf - ha - h2.Vp); } return { m, pk }; };
    const now = naMin(tr, s), steadyNa = sh.na, fails = now.m < nr, mass = 1000 * (s.rho / 1000) * Af * L;
    let tMin = null; if (steadyNa >= nr) { for (let t = .5; t <= 300; t += .5) if (naMin(t, s).m >= nr) { tMin = t; break; } }
    let idNeed = null; for (let d = s.ID; d <= s.ID * 2.2; d += 5) { if (naMin(tr, { ...s, ID: d }).m >= nr) { idNeed = d; break; } }
    const lowerBy = Math.max(0, nr - now.m), fx = [];
    if (fails) {
      if (tMin) fx.push(`<b>Run up slower.</b> Staying above NPSHr needs a flow ramp of about <b>${tMin.toFixed(1)} s</b> or longer (you have ${tr} s). Use a soft starter or VFD ramp, or start against a closed or slowly opening discharge valve.`);
      else fx.push('<b>Run-up time cannot fix this case</b>: NPSHa is already below NPSHr at steady full flow, so the suction conditions themselves must change.');
      if (idNeed) fx.push(`<b>Bigger suction pipe.</b> About <b>ID ${idNeed.toFixed(0)} mm</b> (now ${s.ID} mm) keeps NPSHa above NPSHr at this ${tr} s ramp: friction and acceleration both fall with area.`);
      fx.push(`<b>Reduce the lift or the pipe length.</b> Lowering the pump centreline (or raising the minimum water level) by about <b>${lowerBy.toFixed(1)} m</b>, or shortening the suction pipe, restores the margin. A flooded suction removes the lift term altogether.`);
    }
    body.insertAdjacentHTML('beforeend', `<div class="banner ${fails ? 'err' : 'ok'}" style="margin-top:8px"><b>${fails ? 'Why the pump cavitates at start-up' : 'Start-up check'}</b>
      <div class="small" style="margin-top:4px">${fails ? `At rest, the ${L} m suction pipe holds about <b>${Math.round(mass).toLocaleString()} kg</b> of water that must be accelerated to ${c.v.toFixed(2)} m/s in ${tr} s. The push comes from the pressure at the pump inlet falling below the tank level. That drop is the acceleration head <b>L/(g A) &middot; dQ/dt = ${now.pk.toFixed(2)} m</b> at the steepest part of the ramp, on top of the ${s.Hs} m lift and the friction head. NPSHa dips to <b>${now.m.toFixed(2)} m</b> against NPSHr ${nr} m. At steady full flow it is ${steadyNa.toFixed(2)} m, which is fine, so it is the <b>start-up transient</b>, not the running condition.` : `With a ${tr} s run-up the lowest NPSHa is <b>${now.m.toFixed(2)} m</b> (NPSHr ${nr} m): no cavitation risk during the start.`}</div>
      ${fx.length ? `<ul class="small" style="margin:6px 0 0 18px">${fx.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}
      <div class="small muted" style="margin-top:6px">Honest limits: this is a rigid-column estimate with a smooth (cosine) flow ramp. A real pump only delivers flow once its head exceeds the static head and the check valve opens, so the flow ramp is usually longer than the speed ramp; the surge model gives the full transient. Treat the 5 s default as a severe case and enter your starter or VFD ramp time.</div></div>`);
  }
  const draw = f => {
    const q = st(f), $$ = i => document.getElementById(i); if (!$$('npHGL')) return; const zs = -q.hs, loss = q.hf + q.ha, yS = Y(zs);
    $$('npSurf').setAttribute('d', `M${xT0 + 1.5} ${yS} L${xT1 - 1.5} ${yS} L${xT1 - 1.5} ${Y(zb - .3) - 1.5} L${xT0 + 1.5} ${Y(zb - .3) - 1.5} Z`);
    const hz = pf => zs - loss * pf, pts = pathPts.map((pt, i) => `${pt[0]},${Y(hz(cum[i] / totalPx))}`); $$('npHGL').setAttribute('points', pts.join(' '));
    const pz = hz(1), yP = Y(pz); $$('npDot').setAttribute('cx', xP - 28); $$('npDot').setAttribute('cy', yP);
    $$('npStat').setAttribute('y1', yS); $$('npStat').setAttribute('y2', yS);
    const x = xP + 70, na = q.na, okc = na >= nr; $$('npMarg').setAttribute('x1', x); $$('npMarg').setAttribute('x2', x); $$('npMarg').setAttribute('y1', yP); $$('npMarg').setAttribute('y2', Y(zv)); $$('npMarg').setAttribute('stroke', okc ? AC.grn : AC.red);
    $$('npMargT').setAttribute('x', x + 8); $$('npMargT').setAttribute('y', (yP + Y(zv)) / 2); $$('npMargT').textContent = `NPSHa ${aF(na, 2)} m`; $$('npMargT').setAttribute('fill', okc ? AC.grn : AC.red);
    $$('npCard').innerHTML = `<div style="font-weight:700;font-size:14px;color:${okc ? AC.grn : AC.red};margin-bottom:4px">${okc ? 'NPSHa above NPSHr' : 'NPSHa BELOW NPSHr: cavitation risk'}</div><table class="t" style="width:100%"><tbody>
      <tr><td>${start ? 'Time' : 'Tank level'}</td><td class="n">${start ? aF(q.t, 1) + ' s' + (q.t < t0 ? ' (pump not started)' : '') : aF(100 * f, 0) + '% of the way to low level'}</td></tr>
      <tr><td>Flow</td><td class="n">${fq(q.q * 1000, 0)}</td></tr>
      <tr><td>Suction lift Hs (pump above water)</td><td class="n">${aF(q.hs, 2)} m</td></tr>
      <tr><td>Friction head loss</td><td class="n">${aF(q.hf, 2)} m</td></tr>
      <tr><td>Acceleration head (pump run-up)</td><td class="n">${aF(q.ha, 2)} m</td></tr>
      <tr><td>HGL at the pump inlet</td><td class="n">${aF(-q.hs - loss, 2)} m (gauge head)</td></tr>
      <tr><td>Atmospheric head / vapour head</td><td class="n">${aF(Ap, 2)} / ${aF(Vp, 2)} m</td></tr>
      <tr><td><b>NPSHa</b></td><td class="n"><b>${aF(na, 2)} m</b></td></tr><tr><td>NPSHr</td><td class="n">${aF(nr, 1)} m</td></tr><tr><td>Margin</td><td class="n" style="color:${okc ? AC.grn : AC.red}"><b>${aF(na - nr, 2)} m</b></td></tr></tbody></table>`;
    aniCursor('aniNP', null, f);
  };
  host.onchange = ev => { const d = ev.target.dataset.ani; if (d === 'npsc') A.sc = +ev.target.value; else if (d === 'npmode') A.mode = ev.target.value; else if (d === 'nptr') A.tr = +ev.target.value; else if (d === 'nprange') A.range = +ev.target.value; else return; ANI.aniNP.f = 0; ANI.aniNP.playing = false; document.getElementById('aniNPsec').outerHTML = npshAnimHTML(); npshAnimBind(); };
  aniBind('aniNP', draw, start ? 18 : 16);
}

/* ======================================================= 3. Mitigation device (Mitigation tab) ======================================================= */
function mitAnimHTML(r) {
  const tr = r.tr; if (!tr) return '';
  const devs = []; (tr.rvs || []).forEach(x => devs.push({ k: 'rv', id: x.id, node: x.node, name: 'Relief valve ' + x.id })); (tr.avs || []).forEach(x => devs.push({ k: 'av', id: x.id, node: x.node, name: 'Air valve ' + x.id })); if (tr.vessel) devs.push({ k: 'bv', id: 'vessel', node: tr.vessel.node, name: 'Bladder vessel at ' + tr.vessel.node });
  const head = `<h3 style="margin:14px 0 4px">How the selected device works <span class="hint">the pressure wave passing the device</span></h3>`;
  if (!devs.length) return `<div class="sec">${head}<p class="hint">No device is active in this run. Insert a relief valve, anti-surge air valve or bladder vessel from the P&amp;ID toolbar (or tick one above) and run the event; the pressure wave and the device's action are then shown here.</p></div>`;
  const A = ANI.mt || (ANI.mt = {}); if (!devs.some(d => d.k + d.id === A.dev)) A.dev = devs[0].k + devs[0].id;
  return `<div class="sec">${head}<div class="chartbox" id="aniMT"><div class="hform" style="gap:8px;align-items:center;flex-wrap:wrap"><label>Device <select data-ani="mtsel">${devs.map(d => `<option value="${d.k}${esc(d.id)}" ${A.dev === d.k + d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></label><span class="muted small">Event: ${esc(r.label)}. Solid = with the devices active, dashed = the same event with no mitigation.</span></div>${aniControls('aniMT')}<div id="aniMTbody"></div></div></div>`;
}
function mitAnimBind(r) {
  const host = document.getElementById('aniMT'); if (!host || !r || !r.tr) return; const tr = r.tr, base = r.base || tr, net = r.net, A = ANI.mt, cd = MIT.cd, fr = tr.frames, body = document.getElementById('aniMTbody');
  if (!cd || !fr || !fr.n) { body.innerHTML = '<p class="hint">The profile and animation frames are not available for this run.</p>'; return; }
  const { segs, total, X, Y, m, W } = cd, T = tr.tsim, N = 400, yP = 178, Hh = 250;
  const chain = node => { const g = segs.find(q => q.p.s === node || q.p.from === node); if (g) return g.x0; const g2 = segs.find(q => q.p.t === node || q.p.to === node); return g2 ? g2.x1 : null; };
  const devs = []; (tr.rvs || []).forEach(x => devs.push({ k: 'rv', id: x.id, node: x.node, o: x })); (tr.avs || []).forEach(x => devs.push({ k: 'av', id: x.id, node: x.node, o: x })); if (tr.vessel) devs.push({ k: 'bv', id: 'vessel', node: tr.vessel.node, o: tr.vessel });
  devs.forEach(d => {
    d.x = chain(d.node); const np = aniNodeP(net, tr, d.node), npb = base !== tr ? aniNodeP(net, base, d.node) : null; d.P = np && np.any; d.Pb = npb && npb.any; d.rho = (np && np.rho) || 1000;
    if (d.k === 'rv') { d.S1 = aniRecS(tr, d.id + ' opening (%)', T, N); d.S2 = aniRecS(tr, d.id + ' discharge (L/s)', T, N); }
    if (d.k === 'av') { d.S1 = aniRecS(tr, d.id + ' air volume (L)', T, N); if (d.S1) { d.S2 = new Float32Array(d.S1.length); for (let i = 1; i < d.S1.length; i++) d.S2[i] = (d.S1[i] - d.S1[i - 1]) / (T / N); } }
    if (d.k === 'bv') { d.S1 = aniRecS(tr, 'Vessel gas volume (L)', T, N); d.S2 = aniRecS(tr, 'Vessel flow into vessel (L/s)', T, N); }
  });
  const ok = devs.filter(d => d.x !== null && d.P && d.S1 && d.S2).sort((a, b) => a.x - b.x); if (!ok.length) { body.innerHTML = '<p class="hint">No recorded series for the devices in this run.</p>'; return; }
  const sel = ok.find(d => d.k + d.id === A.dev) || ok[0]; A.dev = sel.k + sel.id;
  // icon positions: at the chainage, nudged apart when devices sit close together
  let lastX = -1e9; ok.forEach((d, i) => { d.xt = X(d.x); d.xi = Math.max(d.xt, lastX + 68); lastX = d.xi; d.i = i; }); const over = lastX - (W - m.r - 40); if (over > 0) ok.slice().reverse().forEach((d, j) => { d.xi = Math.min(d.xi, W - m.r - 40 - j * 68); });
  const pAll = Math.max(...ok.map(d => Math.max(...d.P, ...(d.Pb || []))), 200), col = p => p < 0 ? `hsl(28,90%,${Math.max(35, 60 + p / 3)}%)` : `hsl(210,75%,${Math.round(82 - 50 * aClamp(p / pAll, 0, 1))}%)`;
  const icon = d => { const i = d.i; return { rv: `<line x1="0" y1="-22" x2="0" y2="-60" stroke="#333" stroke-width="4"/><path id="mtSprP${i}" d="" fill="none" stroke="#333" stroke-width="2.5"/><polygon points="-22,-100 22,-100 0,-66" fill="#fff" stroke="#333" stroke-width="2.5"/><g id="mtJet${i}" opacity="0"><path id="mtJetP${i}" d="M12 -100 L70 -128" stroke="${AC.wd}" stroke-width="8" stroke-dasharray="10 6"/><text x="76" y="-124" fill="${AC.wd}" font-weight="700" font-size="11">discharging</text></g>`,
    av: `<line x1="0" y1="-22" x2="0" y2="-50" stroke="#333" stroke-width="4"/><rect x="-24" y="-120" width="48" height="72" rx="5" fill="#fff" stroke="#333" stroke-width="2.5"/><rect id="mtAVw${i}" x="-22" y="-90" width="44" height="40" fill="${AC.w}"/><circle id="mtAVf${i}" cx="0" cy="-100" r="13" fill="#f6c453" stroke="#8a6d1a" stroke-width="2"/><g id="mtAVin${i}" opacity="0"><path id="mtAVinP${i}" d="M0 -160 L0 -126" stroke="${AC.org}" stroke-width="8" stroke-dasharray="9 6"/><text x="12" y="-142" fill="${AC.org}" font-weight="700" font-size="11">air in</text></g><g id="mtAVout${i}" opacity="0"><path id="mtAVoutP${i}" d="M0 -126 L0 -160" stroke="${AC.wd}" stroke-width="4" stroke-dasharray="7 6"/><text x="12" y="-142" fill="${AC.wd}" font-weight="700" font-size="11">air out</text></g>`,
    bv: `<line x1="0" y1="-22" x2="0" y2="-46" stroke="#333" stroke-width="4"/><path d="M-34 -74 Q-34 -130 0 -134 Q34 -130 34 -74 Q34 -44 0 -44 Q-34 -44 -34 -74 Z" fill="#fff" stroke="#333" stroke-width="2.5"/><clipPath id="mtBVc${i}"><path d="M-32 -74 Q-32 -128 0 -132 Q32 -128 32 -74 Q32 -46 0 -46 Q-32 -46 -32 -74 Z"/></clipPath><g clip-path="url(#mtBVc${i})"><rect id="mtBVw${i}" x="-34" y="-90" width="68" height="50" fill="${AC.w}"/></g><text x="0" y="-104" text-anchor="middle" font-size="10" fill="${AC.gray}">gas</text><polygon id="mtBVin${i}" opacity="0" points="-7,-34 7,-34 0,-50" fill="${AC.wd}"/><polygon id="mtBVout${i}" opacity="0" points="-7,-50 7,-50 0,-34" fill="${AC.org}"/>` }[d.k]; };
  const ticks = niceTicks(0, total, 8), selP = sel.P, selPb = sel.Pb;
  const tg = aniTrace(980, 190, T, [...(selPb ? [{ a: selPb, col: AC.red, dash: '5 3', w: 1.8 }] : []), { a: selP, col: AC.wd, w: 2.2 }], { id: 'aniMTt', title: `Pressure at ${sel.k === 'bv' ? 'the vessel' : sel.id} (kPa g): ${selPb ? 'blue with the devices, red dashed with none' : 'blue'}` });
  ANI.aniMT = ANI.aniMT || {}; ANI.aniMT.tg = tg;
  body.innerHTML = `<svg id="mtSvg" viewBox="0 0 ${W} ${Hh}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif" font-size="11" style="display:block"><rect width="${W}" height="${Hh}" fill="#fff"/>
    <g id="mtPipe"></g><rect x="${X(0)}" y="${yP - 12}" width="${X(total) - X(0)}" height="24" fill="none" stroke="#333" stroke-width="2.4"/>
    ${ticks.map(v => `<line x1="${X(v)}" y1="${yP + 12}" x2="${X(v)}" y2="${yP + 18}" stroke="#666"/><text x="${X(v)}" y="${yP + 31}" text-anchor="middle" fill="${AC.gray}">${+v.toPrecision(6)}</text>`).join('')}
    <text x="${X(total) / 2 + X(0) / 2}" y="${yP + 46}" text-anchor="middle" fill="${AC.gray}">Chainage from source (m): same scale as the surge envelope above</text>
    <text x="${X(0)}" y="${yP + 46}" fill="${AC.gray}">pump</text><text x="${X(total)}" y="${yP + 46}" text-anchor="end" fill="${AC.gray}">discharge</text>
    ${ok.map(d => `<g data-mtdev="${d.k}${esc(d.id)}" style="cursor:pointer" opacity="${d === sel ? 1 : .6}"><line x1="${d.xt}" y1="${yP - 12}" x2="${d.xi}" y2="${yP - 24}" stroke="#333" stroke-width="3"/><circle cx="${d.xt}" cy="${yP}" r="4" fill="${d === sel ? AC.red : '#333'}"/><g transform="translate(${d.xi},${yP}) scale(.86)">${icon(d)}</g><text x="${d.xi}" y="${yP - 142}" text-anchor="middle" font-size="11" font-weight="700" fill="${d === sel ? AC.red : AC.ink}">${d.k === 'bv' ? 'Vessel' : esc(d.id)}</text></g>`).join('')}
    <g transform="translate(${m.l},${Hh - 6})"><text fill="${AC.gray}">pipe colour = pressure now:</text><rect x="150" y="-10" width="14" height="12" fill="${col(-50)}"/><text x="168" fill="${AC.gray}">below atmosphere</text><rect x="262" y="-10" width="14" height="12" fill="${col(1)}"/><text x="280" fill="${AC.gray}">low</text><rect x="306" y="-10" width="14" height="12" fill="${col(pAll * .5)}"/><text x="324" fill="${AC.gray}">medium</text><rect x="374" y="-10" width="14" height="12" fill="${col(pAll)}"/><text x="392" fill="${AC.gray}">high</text><text x="440" fill="${AC.gray}">&#183; click a device to select it</text></g></svg>
    <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:6px"><div style="flex:1;min-width:280px"><div id="mtCard" class="card" style="padding:10px"></div></div><div style="flex:2.2;min-width:420px" class="chartbox">${tg.svg}</div></div>
    <div class="muted small">The strip and the surge envelope above share one chainage scale, so each device sits under its place on the profile. Press Play: the bold teal line in the top graph is the head along the pipe at that moment (the pressure wave forming and travelling), the dashed teal line is the steady-state head before the event.</div>`;
  const pipeG = document.getElementById('mtPipe'), cells = [];
  segs.forEach(sg => { const F = fr.pipes[sg.p.id]; if (!F) return; for (let j = 0; j < F.M - 1; j++) { const x0 = X(sg.x0 + sg.p.L * F.idx[j] / sg.p.N), x1 = X(sg.x0 + sg.p.L * F.idx[j + 1] / sg.p.N); cells.push({ sg, F, j, x0, w: Math.max(1, x1 - x0 + .6) }); } });
  pipeG.innerHTML = cells.map((c, i) => `<rect id="mtC${i}" x="${c.x0.toFixed(1)}" y="${yP - 12}" width="${c.w.toFixed(1)}" height="24" fill="#bcd9f5"/>`).join('');
  // the wave in the top graph: live head along the pipe over the envelope
  const chart = document.getElementById('mitChart'); if (chart) { const old = document.getElementById('mtLiveG'); if (old) old.remove(); chart.insertAdjacentHTML('beforeend', `<g id="mtLiveG"><polyline id="mtLiveS" points="" fill="none" stroke="#0b7285" stroke-width="1.6" stroke-dasharray="6 4"/><polyline id="mtLive" points="" fill="none" stroke="#0b7285" stroke-width="3.6" stroke-linejoin="round"/><rect x="${W - m.r - 118}" y="${m.t + 4}" width="114" height="20" rx="4" fill="#fff" opacity=".9"/><text id="mtLiveT" x="${W - m.r - 8}" y="${m.t + 18}" text-anchor="end" font-size="12" font-weight="700" fill="#0b7285">t = 0.0 s</text></g>`); }
  const headPts = (k0, k1, w) => segs.map(sg => { const F = fr.pipes[sg.p.id]; if (!F) return ''; let o = []; for (let j = 0; j < F.M; j++) { const h = F.H[k0 * F.M + j] * (1 - w) + F.H[k1 * F.M + j] * w; o.push(`${X(sg.x0 + sg.p.L * F.idx[j] / sg.p.N).toFixed(1)},${Y(h).toFixed(1)}`); } return o.join(' '); }).join(' ');
  const steady = headPts(0, 0, 0), nF = fr.n;
  const draw = f => {
    const $$ = i => document.getElementById(i); if (!$$('mtCard')) return; const t = f * T, k = aClamp(f * (nF - 1), 0, nF - 1), k0 = Math.floor(k), k1 = Math.min(nF - 1, k0 + 1), w = k - k0, off = (t * 40) % 40;
    cells.forEach((c, i) => { const sg = c.sg, F = c.F, a = F.H[k0 * F.M + c.j] * (1 - w) + F.H[k1 * F.M + c.j] * w, b = F.H[k0 * F.M + c.j + 1] * (1 - w) + F.H[k1 * F.M + c.j + 1] * w, z = (sg.p.z1 + (sg.p.z2 - sg.p.z1) * (F.idx[c.j] + F.idx[c.j + 1]) / 2 / sg.p.N), e = $$('mtC' + i); if (e) e.setAttribute('fill', col(((a + b) / 2 - z) * sg.p.rho * 9.81 / 1000)); });
    if ($$('mtLive')) { $$('mtLive').setAttribute('points', headPts(k0, k1, w)); $$('mtLiveS').setAttribute('points', steady); $$('mtLiveT').textContent = `t = ${aF(t, 1)} s`; }
    let cardState = '', cardInfo = '';
    ok.forEach(d => {
      const i = d.i, v1 = aniAt(d.S1, f), v2 = aniAt(d.S2, f); let state = '', info = '';
      if (d.k === 'rv') { const op = v1 / 100, h = 6 + (1 - op) * 22; $$('mtSprP' + i).setAttribute('d', 'M0 -62 ' + Array.from({ length: 6 }, (_, q) => `l${q % 2 ? -9 : 9} ${h / 6}`).join(' ')); $$('mtJet' + i).setAttribute('opacity', op > .02 ? 1 : 0); $$('mtJetP' + i).setAttribute('stroke-dashoffset', -off); $$('mtJetP' + i).setAttribute('stroke-width', 3 + 9 * op); state = op > .02 ? 'OPEN: the pressure is above the set point, so the spring lifts and water is dumped out of the line' : 'CLOSED: the pressure is below the set point'; info = `<tr><td>Set pressure</td><td class="n">${aF(d.o.set, 0)} kPa</td></tr><tr><td>Opening</td><td class="n">${aF(v1, 0)} %</td></tr><tr><td>Discharge</td><td class="n">${aF(v2, 1)} L/s</td></tr><tr><td>Total discharged</td><td class="n">${aF((d.o.vol || 0) * 1000, 0)} L</td></tr>`; }
      if (d.k === 'av') { const mx = Math.max(...d.S1, 1e-9), lvl = 1 - aClamp(v1 / Math.max(2, mx * 1.15), 0, 1) * .85, y = -52 - lvl * 38, inn = v2 > .02, out = v2 < -.02; $$('mtAVw' + i).setAttribute('y', y); $$('mtAVw' + i).setAttribute('height', -50 - y); $$('mtAVf' + i).setAttribute('cy', aClamp(y - 6, -108, -62)); $$('mtAVin' + i).setAttribute('opacity', inn ? 1 : 0); $$('mtAVout' + i).setAttribute('opacity', out ? 1 : 0); $$('mtAVinP' + i).setAttribute('stroke-dashoffset', -off); $$('mtAVoutP' + i).setAttribute('stroke-dashoffset', off); state = inn ? 'AIR ENTERING: the pressure has fallen below atmospheric, so air is admitted and the vacuum is limited' : out ? 'AIR LEAVING slowly through the small orifice, which cushions the returning water' : 'CLOSED: water holds the float up'; info = `<tr><td>Air in the valve</td><td class="n">${aF(v1, 1)} L</td></tr><tr><td>Air flow</td><td class="n">${aF(v2, 1)} L/s</td></tr>`; }
      if (d.k === 'bv') { const rel = aClamp((v1 - (d.o.VgMin || 0)) / Math.max(1e-6, (d.o.VgMax || 1) - (d.o.VgMin || 0)), 0, 1); $$('mtBVw' + i).setAttribute('y', -50 - (1 - rel) * 38); $$('mtBVw' + i).setAttribute('height', 8 + (1 - rel) * 38); $$('mtBVin' + i).setAttribute('opacity', v2 > .5 ? 1 : 0); $$('mtBVout' + i).setAttribute('opacity', v2 < -.5 ? 1 : 0); state = v2 > .5 ? 'FILLING: the pressure is above the gas pre-charge, so the gas is squeezed and the vessel takes water out of the line, which limits the pressure rise' : v2 < -.5 ? 'EMPTYING: the pressure is falling, the gas expands and pushes water back into the line, which limits the pressure drop' : 'HOLDING: the pressure is close to the pre-charge'; info = `<tr><td>Pre-charge</td><td class="n">${aF(d.o.preKPa, 0)} kPa</td></tr><tr><td>Gas volume</td><td class="n">${aF(v1, 0)} L of ${aF(d.o.Vt * 1000, 0)} L</td></tr><tr><td>Flow to the vessel</td><td class="n">${aF(v2, 1)} L/s</td></tr>`; }
      if (d === sel) { cardState = state; cardInfo = info; }
    });
    const p = aniAt(selP, f), pb = selPb ? aniAt(selPb, f) : null, rho = sel.rho;
    $$('mtCard').innerHTML = `<div style="font-weight:700;font-size:13px;margin-bottom:6px">${esc(sel.k === 'bv' ? 'Vessel' : sel.id)}: ${esc(cardState)}</div><table class="t" style="width:100%"><tbody><tr><td>Time</td><td class="n">${aF(t, 1)} s</td></tr><tr><td>Chainage</td><td class="n">${aF(sel.x, 0)} m</td></tr><tr><td>Pressure at the device</td><td class="n"><b>${aF(p, 0)} kPa</b> (${aF(p / (rho * 9.81 / 1000), 1)} m)</td></tr>${pb !== null ? `<tr><td>Same event, no mitigation</td><td class="n">${aF(pb, 0)} kPa</td></tr><tr><td>Difference</td><td class="n" style="color:${AC.grn}"><b>${aF(pb - p, 0)} kPa</b></td></tr>` : ''}${cardInfo}</tbody></table>`;
    aniCursor('aniMT', null, f);
  };
  host.onclick = null;
  const pick = ev => { const g = ev.target.closest && ev.target.closest('[data-mtdev]'); if (g) { A.dev = g.dataset.mtdev; ANI.aniMT.f = ANI.aniMT.f || 0; mitAnimBind(r); } };
  body.onclick = pick;
  host.onchange = ev => { if (ev.target.dataset.ani === 'mtsel') { A.dev = ev.target.value; ANI.aniMT.f = 0; mitAnimBind(r); } };
  aniBind('aniMT', draw, 26);
}
