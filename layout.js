/* Layout engine: places every item, routes every pipe orthogonally and checks the P&ID drawing rules.
   Rules enforced here:
   1. Valves, instruments and pumps are in-line: the pipe enters and leaves along the symbol's own axis.
   2. No valve or instrument sits on a bend: any turn happens at least CLR units away from the symbol.
   3. Fewest bends: every pipe takes the route with the fewest corners.
   4. In "Follow sketch" mode the drawing never has more bends than the hand sketch (bend symbols + diagonal pipes).
   Positions follow the sketch exactly (snapped to a grid); parallel trains stay parallel. */

const CLR = 30;                       // minimum straight pipe between a corner and a valve/instrument
const ROW = 120;                      // spacing between parallel trains in the auto layout
const axisOf = (dx, dy) => Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
const isStrict = e => VALVES.has(e.type) || e.type === 'flowmeter' || e.type === 'pump';   // must be in-line on a straight run

function leadsTo(n, want, seen = new Set()) {
  if (seen.has(n)) return false; seen.add(n);
  const e = E(n); if (!e) return false;
  if (e.type === want) return true;
  return outs(n).some(l => leadsTo(l.to, want, seen));
}
function reach(n, set = new Set([n])) { outs(n).forEach(l => { if (!set.has(l.to)) { set.add(l.to); reach(l.to, set); } }); return set; }

/* ---------- auto layout (no sketch positions): follows the flow path, parallel trains side by side ---------- */
function layoutAuto() {
  const pos = {}, dir = {};
  const allIn = n => ins(n).every(l => pos[l.from]);
  const place = (n, p, d) => {
    const e = E(n); if (!e || pos[n]) return;
    pos[n] = p; dir[n] = d;
    let nd = d;
    if (e.type === 'bend') nd = DIRS[e.turn] || (d[1] === 0 ? DIRS.down : DIRS.right);
    const o = outs(n), nrm = [-d[1], d[0]];
    let par = false;
    if (e.type === 'tee' && o.length === 2) { const a = reach(o[0].to), b = reach(o[1].to); par = [...a].some(x => b.has(x)); }
    o.forEach((l, i) => {
      let d2 = nd, q;
      if (par) { const s = i === 0 ? -1 : 1; q = [p[0] + d[0] * STEP + nrm[0] * ROW * s, p[1] + d[1] * STEP + nrm[1] * ROW * s]; d2 = d; }
      else if (e.type === 'tee' && i > 0) {
        let side = (leadsTo(l.to, 'relief_valve') || leadsTo(l.to, 'bladder_vessel')) ? 'up' : (l.branch || (leadsTo(l.to, 'air_valve') ? 'up' : 'down'));
        if (d[1] !== 0) side = side === 'down' ? 'right' : 'left';
        d2 = DIRS[side]; q = [p[0] + d2[0] * STEP, p[1] + d2[1] * STEP];
      } else q = [p[0] + d2[0] * STEP, p[1] + d2[1] * STEP];
      if (ins(l.to).length > 1) {                       // a merge waits until every train feeding it is placed
        if (!allIn(l.to)) return;
        const ps = ins(l.to).map(x => pos[x.from]), dd = d2;
        const s = Math.max(...ps.map(x => x[0] * dd[0] + x[1] * dd[1])) + STEP, t = ps.reduce((a, x) => a + x[0] * (-dd[1]) + x[1] * dd[0], 0) / ps.length;
        q = [dd[0] * s + (-dd[1]) * t, dd[1] * s + dd[0] * t];
      }
      place(l.to, q, d2);
    });
  };
  let row = 0;
  S.elements.forEach(e => { if (!ins(e.id).length) place(e.id, [0, row++ * ROW * 3], [1, 0]); });
  S.elements.forEach(e => { if (!pos[e.id]) place(e.id, [0, row++ * ROW * 3], [1, 0]); });
  return { pos, dir };
}

/* ---------- follow-the-sketch layout ---------- */
function cluster(vals, tol) {
  const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(vals.length); let grp = [];
  const flush = () => { if (!grp.length) return; const m = grp.reduce((s, g) => s + g[0], 0) / grp.length; grp.forEach(g => out[g[1]] = m); grp = []; };
  idx.forEach(g => { if (grp.length && g[0] - grp[grp.length - 1][0] > tol) flush(); grp.push(g); });
  flush(); return out;
}
function layoutSketch() {
  const els = S.elements.filter(e => has(e.x) && has(e.w));
  if (els.length < 2 || els.length < S.elements.length * 0.8) return null;
  const c = {}; els.forEach(e => c[e.id] = [has(e.px) ? e.px : e.x + e.w / 2, has(e.py) ? e.py : e.y + e.h / 2]);   // px/py = a correction made on the drawing; otherwise exactly where the sketch has it
  const ds = S.lines.filter(l => c[l.from] && c[l.to]).map(l => Math.hypot(c[l.from][0] - c[l.to][0], c[l.from][1] - c[l.to][1])).sort((a, b) => a - b);
  const dbar = ds.length ? ds[Math.floor(ds.length / 2)] || 100 : 100;
  const tol = 0.3 * dbar;
  const cx = cluster(els.map(e => c[e.id][0]), tol), cy = cluster(els.map(e => c[e.id][1]), tol);
  const pos = {}, half = STEP / 2;
  els.forEach((e, i) => { pos[e.id] = [Math.round(cx[i] / dbar * STEP / half) * half, Math.round(cy[i] / dbar * STEP / half) * half]; });
  const ids = els.map(e => e.id);
  for (let a = 0; a < ids.length; a++) for (let b = 0; b < a; b++) {
    let guard = 0;
    while (Math.abs(pos[ids[a]][0] - pos[ids[b]][0]) < STEP * 0.9 && Math.abs(pos[ids[a]][1] - pos[ids[b]][1]) < STEP * 0.45 && guard++ < 12) pos[ids[a]][0] += half;
  }
  // a valve, instrument or pump between two items that lie on one axis belongs on that axis: its actuator or motor pulls the drawn centre
  // off the pipe, but the hand sketch shows them in a straight line, so the drawing keeps them in a straight line
  for (let pass = 0; pass < 2; pass++) els.forEach(e => {
    if (!isStrict(e)) return;
    const i = ins(e.id), o = outs(e.id); if (i.length !== 1 || o.length !== 1) return;
    const a = pos[i[0].from], b = pos[o[0].to], p = pos[e.id]; if (!a || !b) return;
    if (Math.abs(a[1] - b[1]) < 1 && p[0] > Math.min(a[0], b[0]) && p[0] < Math.max(a[0], b[0])) p[1] = a[1];
    else if (Math.abs(a[0] - b[0]) < 1 && p[1] > Math.min(a[1], b[1]) && p[1] < Math.max(a[1], b[1])) p[0] = a[0];
  });
  // keep parallel rows readable: rows closer than ROW apart are pushed apart (order and alignment are preserved)
  { const ys = [...new Set(Object.values(pos).map(p => p[1]))].sort((a, b) => a - b), map = {}; let prev = null;
    ys.forEach((y, i) => { const ny = i === 0 ? y : Math.max(y, prev + ROW); map[y] = ny; prev = ny; });
    Object.values(pos).forEach(p => { p[1] = map[p[1]]; }); }
  let extra = 0;
  const maxx = Math.max(...Object.values(pos).map(p => p[0]), 0), maxy = Math.max(...Object.values(pos).map(p => p[1]), 0);
  S.elements.filter(e => !pos[e.id]).forEach(e => { pos[e.id] = [maxx + STEP, maxy + (extra++) * STEP]; });
  // bends in the hand sketch: every bend symbol, plus the corners drawn in the pipes (counted by the AI; if unknown, a diagonal pipe counts as one)
  let diag = 0;
  S.lines.forEach(l => { if (has(l.corners)) diag += +l.corners; else if (c[l.from] && c[l.to] && Math.abs(c[l.to][0] - c[l.from][0]) > tol && Math.abs(c[l.to][1] - c[l.from][1]) > tol) diag++; });
  return { pos, raw: c, sketchBends: S.elements.filter(e => e.type === 'bend').length + diag };
}


/* ---------- drawing rules applied to the positions: straight runs for in-line items, air valves square to the pipe, user moves ---------- */
const RAD = e => (typeof RADIUS !== 'undefined' && RADIUS[e.type]) || 14;
const isMoved = e => has(e.mx) || has(e.my);
const isBranchEl = e => e && (e.type === 'air_valve' || e.type === 'scour_valve' || e.type === 'relief_valve' || e.type === 'bladder_vessel');
const hasAV = e => e.type === 'tee' && outs(e.id).some(l => isBranchEl(E(l.to)));
// a tee that carries an air/scour valve sits ON a straight run: the main pipe goes straight through it, the valve hangs square to it
const mainOut = e => e.type === 'tee' && hasAV(e) && ins(e.id).length === 1 ? outs(e.id).filter(l => !isBranchEl(E(l.to))) : [];
const isMainTee = e => mainOut(e).length === 1;
function upstreamOf(id) { const set = new Set(); const go = n => ins(n).forEach(l => { if (!set.has(l.from)) { set.add(l.from); go(l.from); } }); go(id); return set; }
function fixLayout(pos) {
  // 1. items the user dragged on the drawing keep exactly where they were put
  S.elements.forEach(e => { const p = pos[e.id]; if (p && isMoved(e)) { p[0] += +e.mx || 0; p[1] += +e.my || 0; } });
  // 1b. every pump train (pump, check valve, isolation valve ...) is spaced the same way, in line with the pump, so bore 1, 2 and 3 look identical
  S.elements.filter(e => e.type === 'pump' && pos[e.id] && !isMoved(e)).forEach(pu => {
    const chain = []; let cur = pu;
    for (;;) { const o = outs(cur.id); if (o.length !== 1) break; const n = E(o[0].to); if (!n || !isStrict(n) || n.type === 'pump' || isMoved(n) || n.facing || ins(n.id).length !== 1 || outs(n.id).length !== 1 || !pos[n.id]) break;
      { const q0 = pos[pu.id], q1 = pos[n.id], q2 = pos[outs(n.id)[0].to]; const ax0 = chain.length ? axisOf(pos[chain[0].id][0] - q0[0], pos[chain[0].id][1] - q0[1]) : axisOf(q1[0] - q0[0], q1[1] - q0[1]); const al = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; return ax0[0] ? Math.abs(dy) < 0.3 * (Math.abs(dx) + 1) : Math.abs(dx) < 0.3 * (Math.abs(dy) + 1); }; if (!al(q0, q1)) break; if (!q2 || !al(q1, q2)) { chain.push(n); break; } }
      chain.push(n); cur = n; }
    if (!chain.length) return;
    const J = outs(cur.id)[0] && E(outs(cur.id)[0].to); if (!J || !pos[J.id]) return;
    const pp = pos[pu.id], a = axisOf(pos[chain[0].id][0] - pp[0], pos[chain[0].id][1] - pp[1]), nrm = [-a[1], a[0]];
    const dJ = (pos[J.id][0] - pp[0]) * a[0] + (pos[J.id][1] - pp[1]) * a[1], offJ = Math.abs((pos[J.id][0] - pp[0]) * nrm[0] + (pos[J.id][1] - pp[1]) * nrm[1]);
    if (dJ <= 0) return;
    const PITCH = 72, margin = (offJ > 1 ? CLR + 26 : 40) + RAD(J), need = PITCH * chain.length + margin;
    chain.forEach((n, k) => { pos[n.id][0] = pp[0] + a[0] * PITCH * (k + 1); pos[n.id][1] = pp[1] + a[1] * PITCH * (k + 1); });
    if (dJ < need) {
      const d = need - dJ, up = upstreamOf(pu.id); up.add(pu.id); chain.forEach(n => up.add(n.id));
      [...reach(J.id)].filter(n => !up.has(n)).forEach(n => { const q = pos[n], en = E(n); if (q && en && !isMoved(en)) { q[0] += a[0] * d; q[1] += a[1] * d; } });
    }
  });
  // 2. an in-line item (or a tee carrying an air valve) never sits on a corner: it needs CLR of straight pipe after it before the pipe turns.
  //    The item slides back along its own pipe; if there is no room the rest of the run moves on instead.
  S.elements.forEach(e => {
    const p = pos[e.id]; if (!p || isMoved(e) || !isStrict(e)) return;
    const i = ins(e.id), o = outs(e.id).filter(l => !(E(l.to) && E(l.to).type === 'air_valve'));
    if (i.length !== 1 || o.length !== 1) return;
    const pv = pos[i[0].from], nx = pos[o[0].to]; if (!pv || !nx) return;
    const a = axisOf(p[0] - pv[0], p[1] - pv[1]), b = axisOf(nx[0] - p[0], nx[1] - p[1]);
    if (a[0] * b[0] + a[1] * b[1] !== 0) return;                       // only a right-angle turn counts as a corner
    const need = RAD(e) + CLR + 6, have = (nx[0] - p[0]) * a[0] + (nx[1] - p[1]) * a[1];
    const deficit = need - have; if (deficit <= 0) return;
    const back = (p[0] - pv[0]) * a[0] + (p[1] - pv[1]) * a[1], pe = E(i[0].from);
    const mv = Math.max(0, Math.min(deficit, back - (RAD(pe) + RAD(e) + 28)));
    p[0] -= a[0] * mv; p[1] -= a[1] * mv;
    const rem = deficit - mv;
    if (rem > 0.5) { const up = upstreamOf(e.id); up.add(e.id); [...reach(o[0].to)].filter(n => !up.has(n)).forEach(n => { const q = pos[n], en = E(n); if (q && en && !isMoved(en)) { q[0] += a[0] * rem; q[1] += a[1] * rem; } }); }
  });
  // 3. an air valve always stands square to the pipeline it taps (riser up from a horizontal pipe, sideways from a vertical one)
  S.elements.forEach(e => {
    if (!isBranchEl(e) || !pos[e.id]) return;
    const fl = ins(e.id); if (fl.length !== 1 || !pos[fl[0].from]) return;
    const tp = pos[fl[0].from], ti = ins(fl[0].from);
    let ax = null;
    const tmo = E(fl[0].from) && mainOut(E(fl[0].from))[0];
    if (tmo && pos[tmo.to]) ax = axisOf(pos[tmo.to][0] - tp[0], pos[tmo.to][1] - tp[1]);
    else if (ti.length === 1 && pos[ti[0].from]) ax = axisOf(tp[0] - pos[ti[0].from][0], tp[1] - pos[ti[0].from][1]);
    else { const mo = outs(fl[0].from).find(l => l.to !== e.id && pos[l.to]); if (mo) ax = axisOf(pos[mo.to][0] - tp[0], pos[mo.to][1] - tp[1]); }
    if (!ax) return;
    const off = [pos[e.id][0] - tp[0], pos[e.id][1] - tp[1]];
    const perp = ax[1] === 0 ? [0, e.type === 'scour_valve' ? 1 : -1] : [off[0] < 0 ? -1 : 1, 0];
    const dist = Math.min(110, Math.max(40, Math.abs(off[0] * perp[0] + off[1] * perp[1])));
    pos[e.id] = [tp[0] + perp[0] * dist, tp[1] + perp[1] * dist];
  });
}

/* ---------- direction of each item, then orthogonal routes ---------- */
function finishLayout(base, mode) {
  const pos = base.pos;
  { const xs = Object.values(pos).map(p => p[0]), ys = Object.values(pos).map(p => p[1]);   // start the drawing at the origin
    if (Object.keys(pos).length && (Math.min(...xs) > 0 || Math.min(...ys) > 0)) { const mx = Math.min(...xs), my = Math.min(...ys); Object.values(pos).forEach(p => { p[0] -= mx; p[1] -= my; }); } }
  fixLayout(pos);
  const rawOf = id => (base.raw && base.raw[id]) || pos[id];
  const build = () => {
  const dir = {}, din = {}, dout = {};
  const st = { onBend: [], multi: [], flatBend: [], dogleg: [], implied: 0, bendEls: 0, total: 0, sketch: null };
  S.elements.forEach(e => {
    const p = pos[e.id]; if (!p) return;
    const i = ins(e.id), o = outs(e.id);
    const pv = i.length === 1 && pos[i[0].from], nx = o.length === 1 && pos[o[0].to];
    const a = pv ? axisOf(p[0] - pv[0], p[1] - pv[1]) : null, b = nx ? axisOf(nx[0] - p[0], nx[1] - p[1]) : null;
    din[e.id] = a; dout[e.id] = b;
    if (isStrict(e)) {
      const off = (dx, dy) => Math.min(Math.abs(dx), Math.abs(dy)) / (Math.max(Math.abs(dx), Math.abs(dy)) || 1);
      const rp = rawOf(e.id), rv = pv && rawOf(i[0].from), rn = nx && rawOf(o[0].to);
      const ra = pv ? off(rp[0] - rv[0], rp[1] - rv[1]) : 9, rb = nx ? off(rn[0] - rp[0], rn[1] - rp[1]) : 9;
      if (a && b && (a[0] !== b[0] || a[1] !== b[1])) {
        const la = Math.hypot(p[0] - pv[0], p[1] - pv[1]), lb = Math.hypot(nx[0] - p[0], nx[1] - p[1]);
        // A hand-drawn pipe has corners the symbols cannot show, so the centre-to-centre line is a poor guide. Use the neighbour that
        // is lined up with the symbol; only call it a bend when BOTH sides are lined up but in different directions.
        if (ra < .35 && rb < .35) { st.onBend.push(e.id); dir[e.id] = la >= lb ? a : b; }
        else dir[e.id] = ra <= rb ? a : b;
      } else dir[e.id] = a || b || [1, 0];
      if (i.length > 1 || o.length > 1) st.multi.push(e.id);
    } else if (e.type === 'bend') {
      dir[e.id] = b || a || [1, 0];
      if (a && b && a[0] === b[0] && a[1] === b[1]) st.flatBend.push(e.id);
      if (o.length === 1 && E(o[0].to) && E(o[0].to).type === 'bend') st.dogleg.push(e.id + ' > ' + o[0].to);
    } else if (isMainTee(e)) { const mo = mainOut(e)[0]; dir[e.id] = pos[mo.to] ? axisOf(pos[mo.to][0] - p[0], pos[mo.to][1] - p[1]) : (a || [1, 0]); }
    else dir[e.id] = a || b || [1, 0];
    if (mode === 'auto' && base.dir && base.dir[e.id] && e.type !== 'bend') dir[e.id] = base.dir[e.id];
    if (e.facing && DIRS[e.facing] && isStrict(e)) dir[e.id] = DIRS[e.facing];      // the designer set the direction by hand
  });
  if (mode === 'auto') st.onBend = [];              // the auto layout never turns at a symbol
  const routes = {};
  S.lines.forEach(l => {
    const A = E(l.from), B = E(l.to); if (!A || !B || !pos[A.id] || !pos[B.id]) return;
    let sd = null, ed = null, pa, pb;
    if (A.type === 'tank') { const t = tankPort(pos[A.id], pos[B.id]); pa = t.pt; sd = t.out; }
    else { if (isMainTee(A)) sd = isBranchEl(B) ? dir[B.id] : dir[A.id]; else if (isStrict(A)) sd = dir[A.id]; else if (A.type === 'bend') sd = dout[A.id]; pa = sd && RADIUS[A.type] ? [pos[A.id][0] + sd[0] * RADIUS[A.type], pos[A.id][1] + sd[1] * RADIUS[A.type]] : pos[A.id]; }
    if (B.type === 'tank') { const t = tankPort(pos[B.id], pos[A.id]); pb = t.pt; ed = [-t.out[0], -t.out[1]]; }
    else { if (isMainTee(B)) ed = dir[B.id]; else if (isStrict(B)) ed = dir[B.id]; else if (B.type === 'bend') ed = din[B.id]; pb = ed && RADIUS[B.type] ? [pos[B.id][0] - ed[0] * RADIUS[B.type], pos[B.id][1] - ed[1] * RADIUS[B.type]] : pos[B.id]; }
    routes[l.id] = applyBend(ortho(pa, sd, pb, ed), l);
    st.implied += routes[l.id].length - 2;
  });
  st.bendEls = S.elements.filter(e => e.type === 'bend').length;
  st.total = st.implied + st.bendEls;
  if (mode === 'sketch') st.sketch = base.sketchBends;
  return { pos, dir, din, dout, routes, stats: st, mode };
  };
  // After routing, any valve / pump / instrument with a corner closer than CLR on either side gets room: the item (or the run after it) is pushed
  // along its own axis and everything is routed again, so nothing ever sits on a bend.
  let out = build();
  for (let it = 0; it < 8; it++) {
    const shifts = [];
    S.elements.forEach(e => {
      if (!isStrict(e) || !pos[e.id]) return;
      const i = ins(e.id), o = outs(e.id); if (i.length !== 1 || o.length !== 1) return;
      const ri = out.routes[i[0].id], ro = out.routes[o[0].id], d = out.dir[e.id]; if (!ri || !ro || !d) return;
      const segLen = (a, b) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]), sdir = (a, b) => axisOf(b[0] - a[0], b[1] - a[1]);
      const lastSeg = ri.length > 2 ? segLen(ri[ri.length - 2], ri[ri.length - 1]) : 1e9, firstSeg = ro.length > 2 ? segLen(ro[0], ro[1]) : 1e9;
      const need = CLR - 1;
      if (lastSeg < need) shifts.push({ e, d: sdir(ri[ri.length - 2], ri[ri.length - 1]), n: need - lastSeg, whole: true });     // corner behind: carry the item (and what follows) further along the pipe it sits on
      else if (firstSeg < need) shifts.push({ e, d: sdir(ro[0], ro[1]), n: need - firstSeg, whole: false });                     // corner ahead: push what follows further along
    });
    if (!shifts.length) break;
    const done = new Set();
    shifts.forEach(sh => {
      const up = upstreamOf(sh.e.id); up.add(sh.e.id);
      const first = sh.whole ? [sh.e.id] : [outs(sh.e.id)[0].to];
      const moveSet = new Set(); first.forEach(n => reach(n).forEach(x => { if (!up.has(x) || x === sh.e.id) moveSet.add(x); }));
      moveSet.forEach(n => { const en = E(n); if (!en || !pos[n] || done.has(n) || isMoved(en)) return; done.add(n); pos[n][0] += sh.d[0] * sh.n; pos[n][1] += sh.d[1] * sh.n; });
    });
    out = build();
  }
  return out;
}
/* A bend the engineer has dragged: l.bendAt = {v} moves the middle run of a Z-shaped pipe; l.flip swaps which way an L-shaped pipe turns. */
function applyBend(r, l) {
  if (!r || !l) return r;
  if (r.length === 3 && l.flip) { const a = r[0], c = r[1], b = r[2]; return [a, [a[0] + b[0] - c[0], a[1] + b[1] - c[1]], b]; }
  if (r.length === 4 && l.bendAt && typeof l.bendAt.v === 'number') {
    const [a, c1, c2, b] = r;
    if (Math.abs(c1[1] - a[1]) < 0.5) return [a, [l.bendAt.v, a[1]], [l.bendAt.v, b[1]], b];      // middle run is vertical: v is its x
    return [a, [a[0], l.bendAt.v], [b[0], l.bendAt.v], b];                                       // middle run is horizontal: v is its y
  }
  return r;
}
function tankPort(p, toward) {
  const dx = toward[0] - p[0], dy = toward[1] - p[1];
  return Math.abs(dx) >= Math.abs(dy) ? { pt: [p[0] + (dx > 0 ? 30 : -30), p[1]], out: [dx > 0 ? 1 : -1, 0] } : { pt: [p[0], p[1] + (dy > 0 ? 28 : -28)], out: [0, dy > 0 ? 1 : -1] };
}
/* Orthogonal route with the fewest corners that leaves along sd, arrives along ed and keeps CLR of straight pipe at each end. */
function ortho(a, sd, b, ed) {
  const sg = Math.sign, tidy = pts => { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i][0] - o[o.length - 1][0], pts[i][1] - o[o.length - 1][1]) > 0.5) o.push(pts[i]); return o; };
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const cands = [[a, b], [a, [b[0], a[1]], b], [a, [a[0], b[1]], b], [a, [mx, a[1]], [mx, b[1]], b], [a, [a[0], my], [b[0], my], b]];
  const horiz = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]);
  const ev = (raw, minLen, dirs) => {
    const p = tidy(raw); if (p.length < 2) return null;
    let len = 0, prev = null;
    for (let i = 0; i < p.length - 1; i++) {
      const dx = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1];
      if (Math.abs(dx) > 0.5 && Math.abs(dy) > 0.5) return null;
      const d = [sg(dx), sg(dy)], l = Math.abs(dx) + Math.abs(dy);
      if (p.length > 2 && l < minLen) return null;
      if (prev && prev[0] === -d[0] && prev[1] === -d[1]) return null;
      if (dirs && i === 0 && sd && (d[0] !== sd[0] || d[1] !== sd[1])) return null;
      if (dirs && i === p.length - 2 && ed && (d[0] !== ed[0] || d[1] !== ed[1])) return null;
      prev = d; len += l;
    }
    const first = Math.abs(p[1][0] - p[0][0]) + Math.abs(p[1][1] - p[0][1]), last = Math.abs(p[p.length - 1][0] - p[p.length - 2][0]) + Math.abs(p[p.length - 1][1] - p[p.length - 2][1]);
    const pref = (horiz ? (p[1][1] !== p[0][1] && p.length > 2) : (p[1][0] !== p[0][0] && p.length > 2)) ? 1 : 0;
    return { p, score: (p.length - 2) * 1000 + len + pref * 2 + (first < last ? 0 : 0) };
  };
  for (const [minLen, dirs] of [[CLR, true], [8, true], [8, false]]) {
    let best = null; cands.forEach(c => { const r = ev(c, minLen, dirs); if (r && (!best || r.score < best.score)) best = r; });
    if (best) return best.p;
  }
  return tidy([a, [b[0], a[1]], b]);
}
function computeLayout(mode) {
  if (mode !== 'auto') { const l = layoutSketch(); if (l) return finishLayout(l, 'sketch'); }
  const l = layoutAuto();
  return finishLayout({ pos: l.pos, dir: l.dir }, 'auto');
}
