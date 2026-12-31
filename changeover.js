/* Pump changeover demo (build 10n).
   Pump 1 starts, pump 2 joins, pump 2 stops again. One check valve is a one-way door: it opens only when the pump behind it
   pushes harder than the pipe pushes back. 3D model from the suction tank to the flow meter, a plain-English explanation that
   follows the numbers, and a pressure / flow strip chart. Quasi-steady: at every instant the pumps and the system curve are
   balanced at the current pump speeds (no pipeline inertia: the Hydraulics tab does the real surge). */
const DM = { k: 1, t: 0, playing: false, spd: 1, loop: true, raf: 0, last: 0, c: null, tl: null, ser: null, d3: null, nm: null, Ntr: 2, H1: 0, hmax: 100, qmax: 10, ui: 0, ev: null };
const dmEase = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
const dmLab = n => n === 1 ? 'pump 1' : (typeof pmSelLabel === 'function' ? pmSelLabel(n) : n + ' pumps');

/* ---------- names from the P&ID (demo items are flagged) ---------- */
function dmNames(Ntr) {
  const els = S.elements || [], pumps = (typeof pmGroupPumps === 'function' ? pmGroupPumps(S.pumpSel) : els.filter(e => e.type === 'pump'));
  const find = (id, types, dir, depth) => { if (depth > 8) return null; const ls = dir > 0 ? outs(id) : ins(id); for (const l of ls) { const nid = dir > 0 ? l.to : l.from, e = E(nid); if (!e) continue; if (types.includes(e.type)) return e; const r = find(nid, types, dir, depth + 1); if (r) return r; } return null; };
  const o = { pumps: [], nrv: [], iso: [], demo: [], fm: 'FT-101', fmReal: false, tank: 'Tank 1', tankReal: false };
  for (let i = 0; i < Ntr; i++) {
    const p = pumps[i], n = p ? find(p.id, ['check_valve'], 1, 0) : null, v = p ? find(n ? n.id : p.id, ['isolation_valve'], 1, 0) : null;
    o.pumps.push(p ? p.id : 'P-' + (101 + i)); o.nrv.push(n ? n.id : 'NRV-' + (101 + i)); o.iso.push(v ? v.id : 'IV-' + (101 + i)); o.demo.push(!p);
  }
  const fm = els.find(e => e.type === 'flowmeter' && (!pumps[0] || find(pumps[0].id, ['flowmeter'], 1, 0) === e)) || els.find(e => e.type === 'flowmeter'); if (fm) { o.fm = fm.id; o.fmReal = true; }
  const tk = pumps[0] ? find(pumps[0].id, ['tank'], -1, 0) : null; if (tk) { o.tank = tk.id; o.tankReal = true; }
  return o;
}

/* ---------- physics: pumps at given speeds feeding one header ---------- */
function dmFlow(c, sf, Hs) {
  const r = c.r, hp = c.fit.hp, Qm = c.fit.Qmax, n = sf.length, push = sf.map(s => (r * s) ** 2 * hp(0)), Hst = c.hsys(0, Hs).h;
  const qAt = (H, i) => { const s = r * sf[i]; if (s < 1e-3 || H >= push[i]) return 0; let lo = 0, hi = s * Qm * 1.3; for (let k = 0; k < 36; k++) { const m = .5 * (lo + hi); if (s * s * hp(m / s) > H) lo = m; else hi = m; } return .5 * (lo + hi); };
  const Qp = H => { let a = 0; for (let i = 0; i < n; i++) a += qAt(H, i); return a; };
  let Q = 0;
  if (Qp(Hst) > 1e-6) { let lo = 0, hi = sf.reduce((a, s) => a + r * s * Qm * 1.3, 0); for (let k = 0; k < 42; k++) { const m = .5 * (lo + hi); if (Qp(c.hsys(m, Hs).h) > m) lo = m; else hi = m; } Q = .5 * (lo + hi); }
  const H = c.hsys(Q, Hs).h; let q = sf.map((_, i) => Q > 0 ? qAt(H, i) : 0); const sq = q.reduce((a, b) => a + b, 0); if (sq > 0) q = q.map(x => x * Q / sq);
  return { H, Q, q, push, Hst, open: q.map(x => x > 1e-3), sf };
}

/* ---------- the scenario ---------- */
function dmTimeline(Ntr, k) {
  const j = k + 1, st = [], add = (kind, name, dur) => { const t0 = st.length ? st[st.length - 1].t1 : 0; st.push({ kind, name, t0, t1: t0 + dur }); };
  if (k === 1) { add('rest', 'Everything stopped', 1.5); add('start1', 'Pump 1 starts', 6); add('hold', 'Pump 1 alone', 3.5); } else add('hold', cap(dmLab(k)) + ' running', 3.5);
  add('start', 'Pump ' + j + ' starts', 7); add('run', cap(dmLab(j)) + ' running', 3.5); add('stop', 'Pump ' + j + ' stops', 7); add('back', k === 1 ? 'Back to pump 1 alone' : 'Back to ' + dmLab(k), 3.5);
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  return { st, T: st[st.length - 1].t1, k, j, Ntr };
}
function dmState(c, tl, t) {
  const sf = new Array(tl.Ntr).fill(0), k = tl.k, j = tl.j; let i = tl.st.findIndex(s => t < s.t1); if (i < 0) i = tl.st.length - 1;
  const s = tl.st[i], u = Math.max(0, Math.min(1, (t - s.t0) / (s.t1 - s.t0))), e = dmEase(u), base = n => { for (let x = 0; x < n; x++) sf[x] = 1; };
  switch (s.kind) { case 'start1': sf[0] = e; break; case 'hold': case 'back': base(k); break; case 'start': base(k); sf[j - 1] = e; break; case 'run': base(j); break; case 'stop': base(k); sf[j - 1] = 1 - e; break; }
  const f = dmFlow(c, sf, c.Hlo); f.i = i; f.s = s; f.u = u; f.t = t; f.sub = (s.kind === 'rest' || s.kind === 'start1') ? 0 : j - 1; return f;
}
function dmSetup(c, d) {
  const drawn = pmDrawn(), Ntr = Math.max(2, Math.min(6, drawn)); DM.Ntr = Ntr; if (DM.k > Ntr - 1) DM.k = 1;
  let c2 = c; if (c.N !== Ntr) { try { c2 = pmCalc(Object.assign({}, d, { nInst: Ntr })); } catch (e) { c2 = c; } }
  DM.c = c2; DM.nm = dmNames(Ntr); DM.tl = dmTimeline(Ntr, DM.k);
  const sfk = new Array(Ntr).fill(0); for (let i = 0; i < DM.k; i++) sfk[i] = 1; DM.H1 = dmFlow(c2, sfk, c2.Hlo).H;
  const ser = []; for (let t = 0; t <= DM.tl.T + 1e-6; t += .15) ser.push(dmState(c2, DM.tl, Math.min(t, DM.tl.T - 1e-6))); DM.ser = ser;
  DM.hmax = Math.max(10, c2.r * c2.r * c2.fit.hp(0) * 1.08, ...ser.map(s => s.H * 1.08)); DM.qmax = Math.max(1, ...ser.map(s => s.Q * 1.1));
}

/* ---------- plain-English text that follows the numbers ---------- */
function dmText(st) {
  const tl = DM.tl, c = DM.c, nm = DM.nm, kind = st.s.kind, j = tl.j, k = tl.k, sub = st.sub, pn = sub + 1, f1 = v => v.toFixed(1), fl = v => fq(v, 1);
  const H0 = c.r * c.r * c.fit.hp(0), ref = (kind === 'rest' || kind === 'start1') ? st.Hst : DM.H1, sNeed = H0 > ref ? Math.sqrt(ref / H0) * 100 : null;
  const pl = `pump ${pn} (${nm.pumps[sub]})`, cv = `check valve ${nm.nrv[sub]}`, sp = Math.round(st.sf[sub] * 100), push = st.push[sub], open = st.open[sub];
  const needTxt = sNeed === null ? `<b style="color:#c62828">This pump can never push above ${f1(ref)} m, so its check valve will never open. Pick a bigger pump or a higher speed.</b>` : `It needs to be turning at about <b>${sNeed.toFixed(0)}%</b> of full speed before it can push above ${f1(ref)} m.`;
  switch (kind) {
    case 'rest': return `Everything is stopped and the pipe is full. The water in the pipe pushes back with <b>${f1(st.Hst)} m</b> of head (the static head plus the residual head at the delivery). Pump 1 is off and its ${cv} is <b>shut</b>.`;
    case 'start1': return open ? `The ${cv} has <b>opened</b>: ${pl} now pushes harder (${f1(push)} m) than the pipe (${f1(st.Hst)} m), so water flows. Flow is building: <b>${fl(st.Q)}</b> at <b>${f1(st.H)} m</b> (pump speed ${sp}%).`
      : `${cap1(pl)} is speeding up (${sp}%). It can only push <b>${f1(push)} m</b> so far, but the pipe pushes back with <b>${f1(st.Hst)} m</b>. The ${cv} stays <b>shut</b>, so nothing flows yet. ${needTxt}`;
    case 'hold': return `${k === 1 ? 'Pump 1 runs alone' : cap1(dmLab(k)) + ' running'}: <b>${fl(st.Q)}</b> at <b>${f1(st.H)} m</b>. This ${f1(st.H)} m is how hard the pipe pushes back now. It is the number pump ${j} has to beat before its check valve will open.`;
    case 'start': return open ? `${cap1(pl)} now pushes <b>${f1(push)} m</b>, harder than the pipe (<b>${f1(st.H)} m</b>), so its ${cv} has <b>opened</b>. It adds <b>${fl(st.q[sub])}</b>, and the total climbs to <b>${fl(st.Q)}</b> as it reaches full speed.`
      : `${cap1(pl)} is starting from rest (${sp}% speed). It pushes only <b>${f1(push)} m</b>, less than the <b>${f1(DM.H1)} m</b> the pipe is already at because the other pump${k > 1 ? 's are' : ' is'} running. So its ${cv} stays <b>shut</b> and no water goes through it yet. ${needTxt}`;
    case 'run': return `${cap1(dmLab(j))} are sharing the work: <b>${fl(st.Q)}</b> in total at <b>${f1(st.H)} m</b>. The pipe is at a higher pressure than before (${f1(DM.H1)} m with ${dmLab(k)}), because more flow means more friction. Each pump delivers less than it did alone, but the total is more.`;
    case 'stop': return open ? `${cap1(pl)} is slowing down (${sp}%). It still pushes <b>${f1(push)} m</b> against the pipe's <b>${f1(st.H)} m</b>, but delivers less and less (<b>${fl(st.q[sub])}</b>).`
      : `${cap1(pl)} has dropped to ${sp}% speed and now pushes only <b>${f1(push)} m</b>, less than the pipe's <b>${f1(st.H)} m</b>. Water would start to run backwards through it, so the ${cv} has <b>shut</b>. ${dmLab(k)} carries all the flow: <b>${fl(st.Q)}</b> at <b>${f1(st.H)} m</b>.`;
    default: return `Back to ${dmLab(k)}: <b>${fl(st.Q)}</b> at <b>${f1(st.H)} m</b>. ${cap1(pl)} is off and its ${cv} is shut.`;
  }
  function cap1(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
}
function dmSimpleHTML(st) {   // one row per pump: pump > check valve > header > tank, with plain colours
  const nm = DM.nm, n = DM.Ntr, rh = 84, W = 760, H = 50 + n * rh, hx = 520, yc = i => 36 + i * rh;
  let o = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:${W}px;display:block;background:#fff;border:1px solid #d5dbe8;border-radius:8px" font-family="IBM Plex Sans,Arial">`;
  o += `<rect x="12" y="${H / 2 - 28}" width="70" height="56" rx="8" fill="#cfe4ff" stroke="#2457b5" stroke-width="2"/><text x="47" y="${H / 2 + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="#14213d">${esc(nm.tank)}</text><text x="47" y="${H / 2 + 20}" text-anchor="middle" font-size="9" fill="#475569">suction</text>`;
  const anyQ = st.Q > .05; o += `<line x1="${hx}" y1="${yc(0)}" x2="${hx}" y2="${yc(n - 1)}" stroke="${anyQ ? '#2f80ed' : '#9aa7bd'}" stroke-width="8"/><line x1="${hx}" y1="${H / 2}" x2="690" y2="${H / 2}" stroke="${anyQ ? '#2f80ed' : '#9aa7bd'}" stroke-width="8"/><rect x="690" y="${H / 2 - 28}" width="60" height="56" rx="8" fill="#e8f3e4" stroke="#3b8f3b" stroke-width="2"/><text x="720" y="${H / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#14213d">Delivery</text><text x="${(hx + 690) / 2}" y="${H / 2 - 12}" text-anchor="middle" font-size="12" font-weight="700" fill="#14213d">${fr(st.Q, 1)} ${fL()}</text>`;
  for (let i = 0; i < n; i++) {
    const y = yc(i), on = st.sf[i] > .03, op = st.open[i], q = st.q[i] || 0;
    o += `<line x1="82" y1="${H / 2}" x2="140" y2="${y}" stroke="#9aa7bd" stroke-width="5"/><line x1="140" y1="${y}" x2="${hx}" y2="${y}" stroke="${op ? '#2f80ed' : '#9aa7bd'}" stroke-width="6"/>`;
    o += `<circle cx="190" cy="${y}" r="22" fill="${on ? '#bfe8c8' : '#e3e7ef'}" stroke="${on ? '#2e9d57' : '#7b879c'}" stroke-width="2.5"/><polygon points="182,${y - 10} 182,${y + 10} 202,${y}" fill="${on ? '#2e9d57' : '#7b879c'}"/><text x="190" y="${y + 37}" text-anchor="middle" font-size="11" font-weight="700" fill="#14213d">${esc(nm.pumps[i])}${nm.demo[i] ? ' (demo)' : ''}</text><text x="190" y="${y + 51}" text-anchor="middle" font-size="10" fill="#475569">${on ? 'running ' + Math.round(st.sf[i] * 100) + '%' : 'stopped'}</text>`;
    const cx = 340; o += `<rect x="${cx - 22}" y="${y - 16}" width="44" height="32" rx="6" fill="${op ? '#c9f0d3' : '#fbd5d0'}" stroke="${op ? '#2e9d57' : '#d6453b'}" stroke-width="2.5"/><text x="${cx}" y="${y + 4}" text-anchor="middle" font-size="12" font-weight="800" fill="${op ? '#1b6b3a' : '#a3261d'}">${op ? 'OPEN' : 'SHUT'}</text><text x="${cx}" y="${y + 36}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#14213d">${esc(nm.nrv[i])}</text>`;
    if (q > .05) o += `<text x="430" y="${y - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="#1b4fb8">${fr(q, 1)} ${fL()}</text>`;
  }
  return o + '</svg>';
}
function dmLiveHTML(st) {
  const c = DM.c, nm = DM.nm, sub = st.sub, push = st.push[sub], open = st.open[sub], off = st.sf[sub] < .005, mx = Math.max(DM.hmax, st.H * 1.05), f1 = v => v.toFixed(1);
  const bar = (lab, v, col) => `<div class="dmbar"><span>${lab}</span><div><i style="width:${Math.min(100, v / mx * 100).toFixed(1)}%;background:${col}"></i></div><b>${f1(v)} m</b></div>`;
  const verdict = open ? `<b>${esc(nm.nrv[sub])} is OPEN</b>: pump ${sub + 1} pushes harder than the pipe, so water goes through.` : off ? `<b>${esc(nm.nrv[sub])} is SHUT</b>: pump ${sub + 1} is off.` : `<b>${esc(nm.nrv[sub])} is SHUT</b>: pump ${sub + 1} does not push hard enough yet.`;
  const kp = st.sf.map((s, i) => `<span><b>${Math.round(s * 100)}%</b><small>${esc(nm.pumps[i])} speed${nm.demo[i] ? ' (demo)' : ''}</small></span>`).join('');
  return `<div class="dmdoor ${open ? 'o' : 'c'}">${verdict}</div>${bar('Pump ' + (sub + 1) + ' can push', push, '#d97706')}${bar('Pipe pushes back', st.H, '#14213d')}
    <div class="dmtxt">${dmText(st)}</div><div class="pmkpi"><span><b>${fr(st.Q, 1)}</b><small>${fL()} total</small></span><span><b>${st.H.toFixed(1)}</b><small>m pipe pressure</small></span>${kp}</div>`;
}

/* ---------- strip chart ---------- */
function dmFit(t, w) { const n = Math.max(3, Math.floor(w / 6.1)); return t.length <= n ? t : t.slice(0, n - 1).trim() + '…'; }
function dmChartHTML() {
  const ser = DM.ser, tl = DM.tl, T = tl.T, W = 980, Hh = 380, m = { l: 62, r: 20 }, pw = W - m.l - m.r, X = t => m.l + t / T * pw;
  const p0 = 40, p1 = 200, f0 = 236, f1y = 332, pmax = niceMax(DM.hmax), qmax = niceMax(DM.qmax), YP = h => p1 - h / pmax * (p1 - p0), YF = q => f1y - q / qmax * (f1y - f0), sub = tl.j - 1, o = [`<rect width="${W}" height="${Hh}" fill="#fff"/>`];
  tl.st.forEach((s, i) => { o.push(`<rect x="${X(s.t0)}" y="${p0 - 22}" width="${X(s.t1) - X(s.t0)}" height="${f1y - p0 + 22}" fill="${i % 2 ? '#f3f6fc' : '#fff'}"/><text x="${(X(s.t0) + X(s.t1)) / 2}" y="${p0 - 8}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#14213d">${esc(dmFit(`${i + 1}. ${s.name}`, X(s.t1) - X(s.t0)))}</text>`); });
  niceTicks(0, pmax, 5).forEach(v => o.push(`<line x1="${m.l}" y1="${YP(v)}" x2="${W - m.r}" y2="${YP(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${YP(v) + 4}" text-anchor="end" font-size="11" fill="${HC.axis}">${+v.toPrecision(4)}</text>`));
  niceTicks(0, fv(qmax), 4).forEach(vd => { const v = fin(vd); o.push(`<line x1="${m.l}" y1="${YF(v)}" x2="${W - m.r}" y2="${YF(v)}" stroke="${HC.grid}"/><text x="${m.l - 6}" y="${YF(v) + 4}" text-anchor="end" font-size="11" fill="${HC.axis}">${+vd.toPrecision(4)}</text>`); });
  for (let t = 0; t <= T; t += 5) o.push(`<text x="${X(t)}" y="${f1y + 15}" text-anchor="middle" font-size="11" fill="${HC.axis}">${t}</text>`);
  o.push(`<text x="${m.l + pw / 2}" y="${Hh - 6}" text-anchor="middle" font-size="11.5" fill="${HC.axis}">Time (s)</text><text transform="translate(14,${(p0 + p1) / 2}) rotate(-90)" text-anchor="middle" font-size="11.5" fill="${HC.axis}">Pressure (m head)</text><text transform="translate(14,${(f0 + f1y) / 2}) rotate(-90)" text-anchor="middle" font-size="11.5" fill="${HC.axis}">Flow (${fL()})</text>`);
  const line = (fn, col, w, dash) => `<polyline points="${ser.map(s => `${X(s.t).toFixed(1)},${fn(s).toFixed(1)}`).join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ''} stroke-linejoin="round"/>`;
  // shade where the changing pump's check valve is open
  let a = null; ser.forEach((s, i) => { const op = s.open[sub]; if (op && a === null) a = s.t; if ((!op || i === ser.length - 1) && a !== null) { o.push(`<rect x="${X(a)}" y="${p0}" width="${X(s.t) - X(a)}" height="${p1 - p0}" fill="#17794a" opacity=".1"/>`); a = null; } });
  o.push(line(s => YP(s.H), '#14213d', 3));
  o.push(line(s => YP(Math.min(s.push[sub], s.H)), '#d97706', 2.6));
  o.push(line(s => YF(s.Q), '#14213d', 2.8)); o.push(line(s => YF(s.q[0]), '#1f4fd8', 2.2)); o.push(line(s => YF(s.q[sub]), '#d97706', 2.2));
  // when the changing pump's valve opens and shuts
  ser.forEach((s, i) => { if (!i) return; const p = ser[i - 1]; if (s.open[sub] !== p.open[sub]) { const on = s.open[sub], x = X(s.t); o.push(`<line x1="${x}" y1="${p0}" x2="${x}" y2="${f1y}" stroke="${on ? '#17794a' : '#c62828'}" stroke-dasharray="4 3" stroke-width="1.6"/><text x="${x + (on ? 5 : -5)}" y="${p0 + 14}" text-anchor="${on ? 'start' : 'end'}" font-size="11" font-weight="700" fill="${on ? '#17794a' : '#c62828'}">${esc(DM.nm.nrv[sub])} ${on ? 'opens' : 'shuts'}</text>`); } });
  let lx = m.l, ly = Hh - 26; [['Pipe pressure (what pump ' + (sub + 1) + ' must beat)', '#14213d'], ['Gauge at pump ' + (sub + 1) + ' outlet', '#d97706'], ['Total flow', '#14213d'], ['Pump 1 flow', '#1f4fd8'], ['Pump ' + (sub + 1) + ' flow', '#d97706']].forEach(([n, cl]) => { o.push(`<line x1="${lx}" y1="${ly - 4}" x2="${lx + 20}" y2="${ly - 4}" stroke="${cl}" stroke-width="3"/><text x="${lx + 25}" y="${ly}" font-size="11" fill="${HC.k}">${esc(n)}</text>`); lx += 40 + n.length * 6; });
  o.push(`<rect x="${lx}" y="${ly - 11}" width="16" height="11" fill="#17794a" opacity=".25"/><text x="${lx + 21}" y="${ly}" font-size="11" fill="${HC.k}">check valve open</text>`);
  o.push(`<line id="dmCur" x1="${X(0)}" y1="${p0 - 22}" x2="${X(0)}" y2="${f1y}" stroke="#c62828" stroke-width="1.8"/>`);
  DM.xf = t => X(t); DM.cy = [p0 - 22, f1y];
  return `<svg viewBox="0 0 ${W} ${Hh}" width="100%" font-family="IBM Plex Sans, Arial, sans-serif">${o.join('')}</svg>`;
}

/* ---------- section HTML ---------- */
function dmHTML(c, d) {
  if (typeof pmDrawn !== 'function') return '';
  try { dmSetup(c, d); } catch (e) { console.error(e); return `<div class="sec"><h3>Pump changeover demo</h3><div class="banner err">Could not set up the demo: ${esc(e.message)}</div></div>`; }
  const tl = DM.tl, nm = DM.nm, drawn = pmDrawn(), c2 = DM.c, first = c2.ops.lo[0];
  const opts = []; for (let k = 1; k < DM.Ntr; k++) opts.push(`<option value="${k}" ${k === DM.k ? 'selected' : ''}>${k === 1 ? 'Pump 1 starts, pump 2 joins, pump 2 stops' : `${dmLab(k)} running, pump ${k + 1} joins, pump ${k + 1} stops`}</option>`);
  const demoNote = drawn < 2 ? `<div class="banner" style="margin:6px 0;border-color:#e0b13a;background:#fffaf0">Only ${drawn} pump is drawn on the P&amp;ID. The demo shows a second pump (<b>${esc(nm.pumps[1])}, demo only</b>) so you can see a changeover. It is not part of your design until you draw it.</div>` : '';
  const sup = !nm.tankReal ? `No suction tank is drawn upstream of the pump on the P&amp;ID, so a generic tank is shown.` : `Tank ${esc(nm.tank)} is the suction tank on the P&amp;ID.`;
  return `<div class="sec" id="dmSec"><h3>Pump changeover demo <span class="hint">suction tank to flow meter: pump 1 starts, pump 2 joins, pump 2 stops</span></h3>
    <div class="dmkey"><b>The one idea:</b> a check valve is a one-way door. It opens only when the pump behind it <b>pushes harder than the water already in the pipe</b> pushes back. A pump that has only just started cannot do that yet, so its door stays shut until it has speeded up enough. Pushes are shown as head in metres.</div>
    ${demoNote}${first && first.none ? '<div class="banner err" style="margin:6px 0">Pump 1 cannot overcome the static head with this curve and speed, so nothing flows. Fix the pump curve or the static head first.</div>' : ''}
    <div class="hform" style="gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0"><button class="btn pri sm" style="width:auto" id="dmPlay" data-dm="play">&#9654; Play</button><button class="btn sm" style="width:auto" data-dm="restart">Restart</button>
      ${DM.Ntr > 2 ? `<label>Changeover <select class="in" style="width:auto" data-dm="k">${opts.join('')}</select></label>` : ''}
      <label>Speed <select class="in" style="width:auto" data-dm="spd"><option value=".5" ${DM.spd === .5 ? 'selected' : ''}>Slow</option><option value="1" ${DM.spd === 1 ? 'selected' : ''}>Normal</option><option value="2" ${DM.spd === 2 ? 'selected' : ''}>Fast</option></select></label>
      <label class="chk"><input type="checkbox" data-dm="loop" ${DM.loop ? 'checked' : ''}> Repeat</label>
      <input type="range" id="dmScrub" data-dm="scrub" min="0" max="${Math.round(tl.T * 100)}" value="0" style="flex:1;min-width:160px"><span class="mono small" id="dmClock">0.0 s</span></div>
    <div class="dmstages" id="dmStages">${tl.st.map((s, i) => `<button class="dmchip" data-dm="stage" data-i="${i}">${i + 1}. ${esc(s.name)}</button>`).join('')}</div>
    <div class="dmrow3"><div class="dmleft"><div id="dmSimple"></div></div><div class="dmright" id="dmLive"></div></div>
    <details id="dmDet3d" style="margin-top:8px"><summary><b>Show the 3D model</b> (the P&amp;ID pump station, same pumps and valves)</summary><div id="dm3d"></div><div class="small" style="margin-top:4px">${sup} Drag to turn it, wheel to zoom.</div></details>
    <details style="margin-top:8px"><summary><b>Show the pressure and flow chart</b></summary><div class="chartbox" id="dmChart" style="margin-top:8px">${dmChartHTML()}</div>
    <div class="muted small">Dark line = pressure the pumps must beat. Orange = pressure at the pump outlet, before its check valve: when it meets the dark line the check valve opens. Quasi-steady (no pipeline inertia): the Hydraulics tab does the real surge.</div></details></div>`;
}

/* ---------- run / bind ---------- */
/* the demo runs on the same 3D pump station as the P&ID (same pumps, valves, tank and layout); only the pumps/valves of the chosen group are live */
function dmPid(host) {
  const gp = typeof pmGroupPumps === 'function' ? pmGroupPumps(S.pumpSel) : []; if (gp.length < 2 || typeof p3Make !== 'function') return null;
  const ids = gp.slice(0, DM.Ntr).map(p => p.id), lines = new Set(); let sink = '';
  try { const g = pmGroup(S.pumpSel); sink = g && g.sink ? g.sink.id : ''; gp.slice(0, DM.Ntr).forEach(pp => { const r = pmDown(pp); if (r) r.lines.forEach(l => lines.add(l.id)); }); } catch (e) { return null; }
  if (!lines.size) return null;
  const api = p3Make(host, ids.length, 'dm3d', { n: ids.length, h: 540, white: false, demo: { pumps: ids }, route: { pumps: ids, lines: [...lines], open: [], closed: [], title: 'Changeover demo: ' + ids.join(' + ') + (sink ? ' to ' + sink : '') } });
  const up = api.update; api.update = st => up({ sf: st.sf, open: st.open, head: st.H, qp: st.Q, qb: Math.max(1, DM.qmax / 1.5), speed: 100, n: ids.length }); return api;
}
function dmInit(c, d) {
  cancelAnimationFrame(DM.raf); DM.playing = false; DM.t = 0; DM.ui = 0; const sec = $('#dmSec'); if (!sec || !DM.tl) return;
  const host = $('#dm3d'); DM.d3 = null; DM.mk3 = () => { if (DM.d3 || !host) return; host.innerHTML = '';
  { if (!v3Supported() || typeof dmMake !== 'function') host.innerHTML = '<div class="hint">3D view needs WebGL, which this browser does not offer here.</div>'; else { try { DM.d3 = dmPid(host) || dmMake(host, { Ntr: DM.Ntr, nm: DM.nm, hmax: DM.hmax, qmax: DM.qmax, Hz: DM.c, hp0: DM.c.r * DM.c.r * DM.c.fit.hp(0) }); } catch (x) { console.error(x); host.innerHTML = '<div class="hint">3D view could not start: ' + esc(x.message) + '</div>'; } } }
  };
  const dt = $('#dmDet3d'); if (dt) dt.addEventListener('toggle', () => { if (dt.open) { DM.mk3(); if (DM.d3) DM.d3.update(dmState(DM.c, DM.tl, DM.t)); } });
  sec.addEventListener('click', ev => { const b = ev.target.closest('[data-dm]'); if (!b) return; const a = b.dataset.dm;
    if (a === 'play') { if (!DM.playing && DM.t >= DM.tl.T - .05) DM.t = 0; DM.playing = !DM.playing; DM.last = performance.now(); dmPaint(true); }
    else if (a === 'restart') { DM.t = 0; DM.playing = true; DM.last = performance.now(); dmPaint(true); }
    else if (a === 'stage') { DM.t = DM.tl.st[+b.dataset.i].t0 + .02; dmPaint(true); } });
  sec.addEventListener('input', ev => { const t = ev.target; if (t.dataset.dm === 'scrub') { DM.playing = false; DM.t = +t.value / 100; dmPaint(true); } });
  sec.addEventListener('change', ev => { const t = ev.target, a = t.dataset.dm; if (a === 'k') { DM.k = +t.value; dmRebuild(); } else if (a === 'spd') DM.spd = +t.value; else if (a === 'loop') DM.loop = t.checked; });
  dmPaint(true); DM.last = performance.now(); DM.raf = requestAnimationFrame(dmTick);
}
function dmRebuild() {   // a different changeover was chosen: rebuild the timeline, chart and 3D
  const pane = $('#pumpPane'); if (!pane) return; const c = PM.calc, d = pmData(), old = $('#dmSec'); if (!old) return;
  const keep = { spd: DM.spd, loop: DM.loop }; cancelAnimationFrame(DM.raf); const holder = document.createElement('div'); holder.innerHTML = dmHTML(c, d); old.replaceWith(holder.firstElementChild); Object.assign(DM, keep); dmInit(c, d);
}
function dmTick(now) {
  DM.raf = requestAnimationFrame(dmTick); if (!$('#dmSec') || !document.body.contains($('#dmSec'))) { cancelAnimationFrame(DM.raf); return; }
  const dt = Math.min(.1, (now - DM.last) / 1000); DM.last = now;
  if (DM.playing) { DM.t += dt * DM.spd; if (DM.t >= DM.tl.T) { if (DM.loop) DM.t = 0; else { DM.t = DM.tl.T - 1e-3; DM.playing = false; } } dmPaint(false); }
}
function dmPaint(force) {
  const st = dmState(DM.c, DM.tl, DM.t), now = performance.now();
  if (DM.d3) DM.d3.update(st);
  { const sm = $('#dmSimple'); if (sm && (force || now - DM.ui > 90)) sm.innerHTML = dmSimpleHTML(st); }
  const cur = $('#dmCur'); if (cur && DM.xf) { const x = DM.xf(DM.t); cur.setAttribute('x1', x); cur.setAttribute('x2', x); }
  const clk = $('#dmClock'); if (clk) clk.textContent = DM.t.toFixed(1) + ' s'; const sc = $('#dmScrub'); if (sc && (force || DM.playing)) sc.value = Math.round(DM.t * 100);
  if (force || now - DM.ui > 90) { DM.ui = now; const lv = $('#dmLive'); if (lv) lv.innerHTML = dmLiveHTML(st); document.querySelectorAll('#dmStages .dmchip').forEach((b, i) => b.classList.toggle('on', i === st.i)); }
  const pb = $('#dmPlay'); if (pb) pb.innerHTML = DM.playing ? '&#10074;&#10074; Pause' : (DM.t >= DM.tl.T - .05 ? '&#9654; Replay' : '&#9654; Play');
}
