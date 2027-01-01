/* Drawing: layouts, P&ID SVG, isometric SVG, sketch overlay. Drawings are always ink-on-white (engineering paper). */

const INK = '#111', PAPER = '#fff', GREY = '#555';
const STEP = 150;
const DIRS = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
/* orientation of a symbol: the air valve always points up; the scour valve keeps its discharge arrow pointing down */
function symRot(type, ang) {
  if (type === 'air_valve' || type === 'relief_valve' || type === 'bladder_vessel') return ' rotate(-90)';
  if (type === 'scour_valve') { const cs = Math.cos(ang * Math.PI / 180); return cs < -.5 ? ' scale(-1,1)' : ` rotate(${ang})`; }
  if (type === 'control_valve') { let a = ang; while (a > 90.5) a -= 180; while (a <= -89.5) a += 180; return ` rotate(${a})`; }   // the actuator always stays on top (or to the right on a vertical pipe), never upside down
  return ` rotate(${ang})`;
}
const RADIUS = { pump: 18, check_valve: 14, control_valve: 16, isolation_valve: 16, flowmeter: 16, air_valve: 9, scour_valve: 7, relief_valve: 9, bladder_vessel: 9, terminal: 8 };
const SEV_COL = { ERROR: '#d62728', WARN: '#e69500' };

/* ---------- watermark: this tool never produces a final model ---------- */
function stampMain() { return (S.project.stamp || '').trim() || 'DRAFT MODEL'; }
function stampSub() { const v = S.project.stamp_sub; return v === undefined ? 'NOT FINAL - NOT FOR CONSTRUCTION OR PROCUREMENT' : String(v).trim(); }
function watermark(cx, cy, W, H) {
  const fs = Math.max(60, Math.min(W, H) / Math.max(5.2, stampMain().length * 0.62)), sub = fs * 0.2;
  return `<g class="wmk" transform="translate(${cx},${cy}) rotate(-28)" pointer-events="none" font-family="Arial, Helvetica, sans-serif" text-anchor="middle" fill="#c62828" fill-opacity=".11">
    <text y="${fs * 0.3}" font-size="${fs}" font-weight="bold">${esc(stampMain())}</text>${stampSub() ? `<text y="${fs * 0.3 + sub * 1.6}" font-size="${sub}" font-weight="bold">${esc(stampSub())}</text>` : ''}</g>`;
}

/* ---------- symbols (flow along +x, centred at 0,0) ---------- */
function symKey(e) { const t = e.type; if (t === 'tank') return tkKind(e); if (t === 'air_valve' && e.style === 'anti_surge') return 'antisurge_av'; if (t === 'control_valve' && ['pressure_reducing', 'pressure_sustaining', 'flow_control'].includes(e.cv_function)) return 'cv_' + e.cv_function; return TYPES[t] ? t : 'custom'; }
function symbolSVG(t, sw = 2) {
  const k = `stroke="${INK}" stroke-width="${sw}" fill="${PAPER}"`, ln = (a, b, c, d) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" ${k}/>`;
  switch (t) {
    case 'pump': return `<path d="M-13 21 L13 21 M-8 14 L-11 21 M8 14 L11 21" fill="none" stroke="${INK}" stroke-width="${sw}"/><line x1="0" y1="-16" x2="0" y2="-23" ${k}/><rect x="-9" y="-34" width="18" height="11" ${k}/><text y="-25.5" font-size="8" font-weight="bold" text-anchor="middle" fill="${INK}">M</text><circle r="16" ${k}/><polygon points="-7,-9 -7,9 10,0" fill="${INK}"/>`;
    case 'check_valve': return ln(-12, -10, -12, 10) + `<polygon points="-8,-9 10,0 -8,9" ${k}/>`;
    case 'isolation_valve': return ln(-14, -10, -14, 10) + ln(14, -10, 14, 10) + `<polygon points="-14,-9 0,0 -14,9" ${k}/><polygon points="14,-9 0,0 14,9" ${k}/>`;
    case 'control_valve': return `<polygon points="-14,-9 0,0 -14,9" ${k}/><polygon points="14,-9 0,0 14,9" ${k}/>` + ln(0, 0, 0, -12) + `<path d="M-9 -12 A9 9 0 0 1 9 -12 Z" ${k}/>`;
    case 'cv_pressure_reducing': case 'cv_pressure_sustaining': case 'cv_flow_control': { const L = { cv_pressure_reducing: 'R', cv_pressure_sustaining: 'S', cv_flow_control: 'F' }[t]; return symbolSVG('control_valve', sw) + `<text x="0" y="-13.6" text-anchor="middle" font-size="8.5" font-weight="700" fill="${INK}" stroke="none" font-family="IBM Plex Sans, Arial">${L}</text>`; }
    case 'flowmeter': return `<rect x="-16" y="-11" width="32" height="22" ${k}/><path d="M-9 0 q4 -8 9 0 t9 0" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
    // air valve (engineer's sketch): isolating valve (bow-tie between flange bars) under a hatched triangle vent, apex away from the pipe.
    // Drawn along +x from the pipe port (x = -9); the T-piece it hangs on is drawn at the pipe junction.
    case 'air_valve': {
      const hatch = [.25, .5, .75].map(r => `M14 ${(10 - 20 * r).toFixed(2)} L${(14 + 16 * r).toFixed(2)} ${(10 - 10 * r).toFixed(2)}`).join(' ');
      return `<path d="M-9 -9 L-9 9 M9 -9 L9 9 M9 0 L14 0" fill="none" stroke="${INK}" stroke-width="${sw}"/><polygon points="-9,-8 0,0 -9,8" ${k}/><polygon points="9,-8 0,0 9,8" ${k}/>`
        + `<polygon points="14,-10 14,10 30,0" ${k}/><path d="${hatch}" fill="none" stroke="${INK}" stroke-width="${sw * .6}"/>`;
    }
    // scour valve (engineer's drawing): two flanges "I--I" in line with the pipe, one diagonal line off the body to a small discharge arrow.
    case 'scour_valve': return `<path d="M-7 0 L7 0 M-7 -8 L-7 8 M7 -8 L7 8" fill="none" stroke="${INK}" stroke-width="${sw}"/>` + ln(0, 0, 5, 6.4) + `<polygon points="9.4,11.8 2.7,8.3 7.3,4.5" fill="${INK}"/>`;
    // spring-loaded pressure relief valve: flange bar on the branch, spring (zig-zag) stem, closing disc and a discharge arrow.
    case 'relief_valve': return `<path d="M-9 -9 L-9 9 M9 -9 L9 9 M9 0 L12 0" fill="none" stroke="${INK}" stroke-width="${sw}"/><polygon points="-9,-8 0,0 -9,8" ${k}/><polygon points="9,-8 0,0 9,8" ${k}/><path d="M12 0 L14 0 L16 -5 L20 5 L24 -5 L28 5 L32 -5 L34 0 L36 0" fill="none" stroke="${INK}" stroke-width="${sw}"/><polygon points="36,-9 36,9 50,0" ${k}/><path d="M50 0 L56 0 M56 -5 L62 5 M62 -5 L56 5" fill="none" stroke="${INK}" stroke-width="${sw}"/>`;
    case 'relief_valve_old': return `<path d="M-8 0 L8 0 M-8 -4 L-8 4 M8 -4 L8 4" fill="none" stroke="${INK}" stroke-width="${sw}"/><path d="M0 0 L0 3 L-4 5.5 L4 9 L-4 12.5 L4 16 L0 18.5 L0 20 M-6 20 L6 20" fill="none" stroke="${INK}" stroke-width="${sw}"/><path d="M0 20 L0 26" stroke="${INK}" stroke-width="${sw}"/><polygon points="-3.5,24 3.5,24 0,30" fill="${INK}"/>`;
    case 'antisurge_av': return `<path d="M-9 -9 L-9 9 M9 -9 L9 9 M9 0 L14 0" fill="none" stroke="${INK}" stroke-width="${sw}"/><polygon points="-9,-8 0,0 -9,8" ${k}/><polygon points="9,-8 0,0 9,8" ${k}/><rect x="14" y="-10" width="26" height="20" ${k}/><path d="M20 -10 L20 10" fill="none" stroke="${INK}" stroke-width="${sw * .5}"/>`;
    case 'bladder_vessel': return `<path d="M-9 -8 L-9 8 M-9 0 L4 0" fill="none" stroke="${INK}" stroke-width="${sw}"/><path d="M4 -3 L12 -11 L26 -12 Q31 -4 28 0 Q25 4 28 12 L12 11 L4 3 Z" fill="#cfe0fb" stroke="none"/><path d="M4 -3 L12 -11 L36 -12 Q46 -12 46 0 Q46 12 36 12 L12 11 L4 3 Z" fill="none" stroke="${INK}" stroke-width="${sw}"/><path d="M26 -12 Q31 -4 28 0 Q25 4 28 12" fill="none" stroke="${INK}" stroke-width="${sw * .7}"/><circle cx="38" cy="0" r="2.2" fill="${INK}"/>`;
    case 'terminal': return `<circle r="7" ${k}/><polygon points="-3,-4 4,0 -3,4" fill="${INK}"/>`;
    // T-piece: run with a flange bar at each end and the branch stub with its own bar
    case 'tee': return `<path d="M-11 0 L11 0 M0 0 L0 -11" fill="none" stroke="${INK}" stroke-width="${sw}"/><path d="M-11 -5 L-11 5 M11 -5 L11 5 M-5 -11 L5 -11" fill="none" stroke="${INK}" stroke-width="${sw}"/>`;
    // 90 degree bend: the pipe turning through a right angle
    case 'bend': return `<path d="M12 0 L0 0 L0 12" fill="none" stroke="${INK}" stroke-width="${sw + .6}" stroke-linejoin="round"/>`;
    case 'tank': case 'storage_tank': return `<path d="M-28 -20 L-28 20 A28 7 0 0 0 28 20 L28 -20" ${k}/><ellipse cx="0" cy="-20" rx="28" ry="7" ${k}/><path d="M-17 -3 q4.5 -5 8.5 0 t8.5 0 t8.5 0 t8.5 0" fill="none" stroke="#2f7fd8" stroke-width="${sw}" stroke-linecap="round"/>`;
    case 'turkeys_nest': return `<polygon points="-30,-20 -20,20 20,20 30,-20" fill="#eef2fb" stroke="none"/><path d="M-26 -4 q4 -5 8 0 t8 0 t8 0 t8 0 t8 0" fill="none" stroke="#2f7fd8" stroke-width="${sw}" stroke-linecap="round"/><path d="M-36 -20 L-30 -20 L-20 20 L20 20 L30 -20 L36 -20" fill="none" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    default: return `<rect x="-14" y="-10" width="28" height="20" ${k}/><text y="4" font-size="11" text-anchor="middle" fill="${INK}">?</text>`;
  }
}
function portOf(e, p, d, toward) {
  if (e.type === 'tank') { const dx = toward[0] - p[0], dy = toward[1] - p[1]; return Math.abs(dx) >= Math.abs(dy) ? [p[0] + (dx > 0 ? 30 : -30), p[1]] : [p[0], p[1] + (dy > 0 ? 28 : -28)]; }
  const r = RADIUS[e.type] || (isInline(e) ? 14 : 0);
  if (!r) return p;
  const a = [p[0] - r * d[0], p[1] - r * d[1]], b = [p[0] + r * d[0], p[1] + r * d[1]];
  const dist = q => (q[0] - toward[0]) ** 2 + (q[1] - toward[1]) ** 2;
  return dist(a) < dist(b) ? a : b;
}
function elInfo(e) {
  const a = [];
  if (has(e.dn)) a.push('DN' + e.dn);
  for (const k of ['subtype', 'style', 'cv_function', 'meter_type', 'kind']) if (has(e[k])) { a.push(nice(e[k])); break; }
  if (has(e.volume_kl)) a.push(e.volume_kl + ' kL');
  if (e.type === 'control_valve' && typeof vcvLabel === 'function') { const t = vcvLabel(e); if (t) a.push(t); }
  const b = [];
  if (has(e.body_material)) b.push(nice(e.body_material));
  if (has(e.pressure_class)) b.push('PN' + e.pressure_class);
  return [a.join(' '), b.join(' · ')];
}

/* ---------- label placement: oriented boxes that never overlap ---------- */
const MAT_ABBR = { carbon_steel_unlined: 'CS', steel_epoxy_lined: 'SEL', super_duplex: 'SDX', duplex: 'DX' };
const matAbbr = m => !has(m) ? 'mat?' : (MAT_ABBR[m] || String(m));
const textW = (str, fs, bold) => String(str).length * fs * (bold ? .6 : .55);
function mkPlacer() {
  const boxes = [];
  const cn = b => { const c = Math.cos(b.a), s = Math.sin(b.a); return [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].map(([x, y]) => [b.c[0] + x * c - y * s, b.c[1] + x * s + y * c]); };
  const hit = (A, B, pad) => {
    if (Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1]) > Math.hypot(A.hw, A.hh) + Math.hypot(B.hw, B.hh) + pad) return false;
    const ca = cn(A), cb = cn(B);
    for (const t of [A.a, A.a + Math.PI / 2, B.a, B.a + Math.PI / 2]) {
      const ax = Math.cos(t), ay = Math.sin(t); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      ca.forEach(q => { const d = q[0] * ax + q[1] * ay; a0 = Math.min(a0, d); a1 = Math.max(a1, d); });
      cb.forEach(q => { const d = q[0] * ax + q[1] * ay; b0 = Math.min(b0, d); b1 = Math.max(b1, d); });
      if (a1 + pad <= b0 || b1 + pad <= a0) return false;
    }
    return true;
  };
  const P = {
    add(b) { boxes.push(b); return b; },
    rect(x0, y0, x1, y1, tag) { return P.add({ c: [(x0 + x1) / 2, (y0 + y1) / 2], hw: Math.abs(x1 - x0) / 2, hh: Math.abs(y1 - y0) / 2, a: 0, tag }); },
    seg(p, q, tag) { return P.add({ c: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], hw: Math.hypot(q[0] - p[0], q[1] - p[1]) / 2 + 1, hh: 2.5, a: Math.atan2(q[1] - p[1], q[0] - p[0]), tag }); },
    count(list, skip) { let n = 0; for (const b of list) for (const o of boxes) if (!(skip && skip(o)) && hit(b, o, 1.5)) n++; return n; },
  };
  return P;
}
/* a label box centred at c, rotated by a (rad), text w x h */
const lbox = (c, a, w, h) => ({ c, hw: w / 2 + 1, hh: h / 2 + 1, a });
/* local symbol boxes [x0,y0,x1,y1] in symbol space, rotated by the symbol's own orientation */
const SYMBOX = { pump: [-20, -36, 20, 24], check_valve: [-14, -11, 12, 11], isolation_valve: [-15, -11, 15, 11], control_valve: [-15, -23, 15, 11], flowmeter: [-17, -12, 17, 12], air_valve: [-10, -11, 40, 11], antisurge_av: [-10, -11, 40, 11], bladder_vessel: [-10, -13, 48, 13], scour_valve: [-9, -9, 11, 14], relief_valve: [-10, -10, 63, 10], terminal: [-9, -9, 9, 9], tee: [-5, -5, 5, 5], bend: [-5, -5, 5, 5], tank: [-32, -30, 32, 30], storage_tank: [-32, -30, 32, 30], turkeys_nest: [-36, -24, 36, 24] };
function symAABB(type, p, angDeg) {
  const b = SYMBOX[type] || [-15, -11, 15, 11], a = angDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const q = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [p[0] + x * c - y * s, p[1] + x * s + y * c]);
  return [Math.min(...q.map(v => v[0])) - 1, Math.min(...q.map(v => v[1])) - 1, Math.max(...q.map(v => v[0])) + 1, Math.max(...q.map(v => v[1])) + 1];
}
/* text angle that always reads left-to-right or bottom-to-top */
function readAng(dx, dy) { let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a > 90.5 || a <= -89.5) a += a > 0 ? -180 : 180; if (Math.abs(a - 90) < 1) a = -90; return a; }
/* Place a pipe label parallel to the line. rows: [{t,fs,b,col}] top row sits above the pipe, the rest below it.
   Tries each tier of shorter wording until the whole label fits inside one straight run without touching anything. */
function placeLineLabel(P, pts, tiers, own, pipeW) {
  const segs = pts.slice(0, -1).map((a, i) => ({ i, a, b: pts[i + 1], len: Math.hypot(pts[i + 1][0] - a[0], pts[i + 1][1] - a[1]) })).sort((x, y) => y.len - x.len);
  const skip = o => o.tag === own.concat(':', 'x');
  let best = null;
  const tryTier = (rows, strict) => {
    const wmax = Math.max(...rows.map(r => textW(r.t, r.fs, r.b))), off = (pipeW || 3) / 2 + 3;
    for (const sg of segs.slice(0, 3)) {
      if (strict && sg.len < wmax + 8) continue;
      const adeg = readAng(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]), a = adeg * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], nrm = [Math.sin(a), -Math.cos(a)];   // nrm = "above" the text
      const dirSign = ((sg.b[0] - sg.a[0]) * u[0] + (sg.b[1] - sg.a[1]) * u[1]) >= 0 ? 1 : -1, m0 = [sg.a[0] + (sg.b[0] - sg.a[0]) / 2, sg.a[1] + (sg.b[1] - sg.a[1]) / 2];
      const span = Math.max(0, sg.len - wmax - 8);
      for (const f of [0, -.25, .25, -.5, .5, -.75, .75, -1, 1]) for (const flip of [1, -1]) {
        const shift = strict ? f * span / 2 : f * Math.max(8, sg.len / 3), cx = m0[0] + u[0] * shift, cy = m0[1] + u[1] * shift;
        const placed = rows.map((r, ri) => { const h = r.fs + 2, d = ri === 0 ? off + h / 2 : -(off + h / 2 + (ri - 1) * (h + 1)); const c = [cx + nrm[0] * d * flip, cy + nrm[1] * d * flip]; return { r, h, c, w: textW(r.t, r.fs, r.b) }; });
        const n = P.count(placed.map(q => lbox(q.c, a, q.w, q.h)), o => o.tag === own + ':' + sg.i);
        if (n === 0) return { a: adeg, placed, n };
        if (!best || n < best.n) best = { a: adeg, placed, n };
      }
    }
    return null;
  };
  for (const rows of tiers) { const r = tryTier(rows, true); if (r) { r.placed.forEach(q => P.add(lbox(q.c, r.a * Math.PI / 180, q.w, q.h))); return r; } }
  const last = tiers[tiers.length - 1]; best = null; tryTier(last, false);
  if (best) best.placed.forEach(q => P.add(lbox(q.c, best.a * Math.PI / 180, q.w, q.h)));
  return best;
}
const rotText = (q, a, extra = '') => `<text transform="translate(${q.c[0].toFixed(1)},${q.c[1].toFixed(1)}) rotate(${a.toFixed(1)})" y="${(q.r.fs * .34).toFixed(1)}" text-anchor="middle" font-size="${q.r.fs}" fill="${q.r.col}" ${q.r.b ? 'font-weight="bold"' : ''} ${extra}>${esc(q.r.t)}</text>`;
/* Place a block of text lines near an anchor, nearest free spot first. rows: [{t,fs,b,col}] */
function placeBlock(P, rows, anchor, align = 'middle', radius = 120) {
  const lh = rows.map(r => r.fs + 2), h = lh.reduce((x, y) => x + y, 0), w = Math.max(...rows.map(r => textW(r.t, r.fs, r.b)));
  const cands = [];
  for (let dy = -radius; dy <= radius; dy += 6) for (let dx = -radius; dx <= radius; dx += 8) cands.push([dx, dy, Math.hypot(dx * .8, dy)]);
  cands.sort((x, y) => x[2] - y[2]);
  let best = null;
  for (const [dx, dy] of cands) {
    const cx = anchor[0] + dx, cy = anchor[1] + dy, bx = lbox([cx, cy], 0, w, h), n = P.count([bx]);
    if (n === 0) { best = { cx, cy, n }; break; }
    if (!best || n < best.n) best = { cx, cy, n };
  }
  P.add(lbox([best.cx, best.cy], 0, w, h));
  let y = best.cy - h / 2;
  return rows.map((r, i) => { const yy = y + lh[i] / 2; y += lh[i]; return `<text x="${best.cx.toFixed(1)}" y="${(yy + r.fs * .34).toFixed(1)}" text-anchor="middle" font-size="${r.fs}" fill="${r.col}" ${r.b ? 'font-weight="bold"' : ''}>${esc(r.t)}</text>`; }).join('');
}


/* hydraulic nodes: pressure points the engineer picks on a pipe (chainage in m from the start of the line) */
const lineNodes = l => (l.nodes || []).filter(n => n && n.id);
function nodeFrac(l, n) { const L = num(lget(l, 'length_m')) || 0; return L > 0 ? Math.min(1, Math.max(0, (+n.at_m || 0) / L)) : .5; }
function pointAlong(pts, f) {
  let tot = 0; const lens = pts.slice(0, -1).map((a, i) => { const q = Math.hypot(pts[i + 1][0] - a[0], pts[i + 1][1] - a[1]); tot += q; return q; });
  let d = Math.min(1, Math.max(0, f)) * tot;
  for (let i = 0; i < lens.length; i++) { if (d <= lens[i] || i === lens.length - 1) { const t = lens[i] ? d / lens[i] : 0; return { p: [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t], i }; } d -= lens[i]; }
  return { p: pts[0], i: 0 };
}
const nodeSVG = (x, y, col = INK) => `<circle cx="${x}" cy="${y}" r="6.5" fill="${PAPER}" stroke="${col}" stroke-width="1.8"/><circle cx="${x}" cy="${y}" r="2.4" fill="${col}"/>`;

/* ---------- P&ID ---------- */
function renderPID(opts = {}) {
  const { mode = 'sketch', findings = [], selected = null, dots = true, forExport = false } = opts, paint = opts.paint || null;
  const lay = computeLayout(mode), pos = lay.pos, dir = lay.dir;
  const ids = Object.keys(pos);
  const xs = ids.map(i => pos[i][0]), ys = ids.map(i => pos[i][1]);
  const minx = Math.min(...xs, 0) - 130, maxx = Math.max(...xs, 0) + 130, miny = Math.min(...ys, 0) - 150, maxy = Math.max(...ys, 0) + 190;
  const used = [...new Set(S.elements.map(e => e.type))];
  const legendItems = [...used, ...(used.includes('bend') ? [] : ['bend']), ...(S.lines.some(l => lineNodes(l).length) ? ['__node'] : []), ...(view.showSpool && (S.spoolSections || []).length ? ['__spool'] : [])];
  const footer = 200 + Math.ceil(legendItems.length / 3) * 36;
  const W = Math.max(maxx - minx, 820), H = maxy - miny + footer;
  const s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minx} ${miny} ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">`);
  s.push(`<rect x="${minx}" y="${miny}" width="${W}" height="${H}" fill="${PAPER}"/>`);
  s.push(`<rect x="${minx + 6}" y="${miny + 6}" width="${W - 12}" height="${H - 12}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
  s.push(watermark(minx + W / 2, miny + H / 2, W, H));
  // severity map
  const sev = {};
  findings.forEach(f => { if (f.sev in SEV_COL) f.ids.forEach(t => { if (sev[t] !== 'ERROR') sev[t] = f.sev; }); });
  // label placement: every symbol, pipe run and spec box is an obstacle, so no text lands on top of anything
  const PL = mkPlacer(), labS = [], elObs = {};
  S.lines.forEach(l => { const pts = lay.routes[l.id]; if (pts) for (let i = 0; i < pts.length - 1; i++) PL.seg(pts[i], pts[i + 1], l.id + ':' + i); });
  S.elements.forEach(e => {
    const p = pos[e.id], d = dir[e.id]; if (!p) return;
    const t = tdef(e), ang = e.type === 'tank' || t.rot === false ? 0 : Math.atan2(d[1], d[0]) * 180 / Math.PI;
    const bb = symAABB(e.type, p, ang); PL.rect(bb[0], bb[1], bb[2], bb[3], 'sym:' + e.id); elObs[e.id] = bb;
    if (e.type === 'pump' || e.type === 'tank') { const n = e.type === 'pump' ? 5 : 2; PL.rect(p[0] - 47, p[1] + (e.type === 'tank' ? 57 : 49), p[0] + 47, p[1] + (e.type === 'tank' ? 57 : 49) + n * 11 + 8, 'box:' + e.id); }
    if (e.type === 'flowmeter') { const off = d[1] !== 0 ? [56, 0] : [0, -58]; PL.rect(p[0] + off[0] - 15, p[1] + off[1] - 15, p[0] + off[0] + 15, p[1] + off[1] + 15, 'ft:' + e.id); }
  });
  const nodeAt = {};
  S.lines.forEach(l => { const pts = lay.routes[l.id]; if (!pts) return; lineNodes(l).forEach(n => { const q = pointAlong(pts, nodeFrac(l, n)).p; nodeAt[n.id] = { q, l }; PL.rect(q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9, 'node:' + n.id); }); });
  const abbrUsed = [...new Set(S.lines.map(l => lget(l, 'material')).filter(m => has(m) && MAT_ABBR[m]))];
  const abbrNote = abbrUsed.length ? 'Abbreviations: ' + abbrUsed.map(m => `${MAT_ABBR[m]} = ${nice(m)}`).join(', ') : '';
  // spool sections: orange band under the pipes + a tag, so it is clear which runs get a spool (station) drawing
  const spoolTags = [];
  (view.showSpool ? (S.spoolSections || []) : []).forEach(sec => { const ids = typeof secLines === 'function' ? secLines(sec) : []; let first = null;
    ids.forEach(id => { const pts = lay.routes[id]; if (!pts) return; s.push(`<polyline points="${pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="#ea580c" stroke-width="22" opacity=".22" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${pts.map(q => q.join(',')).join(' ')}" fill="none" stroke="#ea580c" stroke-width="22" opacity=".5" stroke-dasharray="2 9" stroke-linejoin="round" stroke-linecap="round"/>`); if (!first) first = pts; });
    if (first) spoolTags.push({ sec, a: first[0], b: first[first.length - 1] }); });
  // lines
  S.lines.forEach(l => {
    const a = E(l.from), b = E(l.to); if (!a || !b || !pos[a.id] || !pos[b.id]) return;
    const pts = lay.routes[l.id]; if (!pts) return;
    let bi = 0, bl = -1;
    for (let i = 0; i < pts.length - 1; i++) { const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); if (len > bl) { bl = len; bi = i; } }
    const p0 = pts[bi], p1 = pts[bi + 1], mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180 / Math.PI;
    const dn = lget(l, 'dn'), mat = lget(l, 'material'), pn = lget(l, 'pressure_class');
    const sx = !has(dn) || !has(mat);
    const col = sev[l.id] ? SEV_COL[sev[l.id]] : INK;
    s.push(`<g data-id="${esc(l.id)}" class="hit">`);
    s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${INK}" stroke-width="${2 + Math.min(2, (num(dn) || 100) / 150)}" stroke-linejoin="round" ${lget(l, 'installation') === 'buried' ? 'stroke-dasharray="10 4"' : ''}/>`);
    s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="transparent" stroke-width="14"/>`);
    s.push(`<polygon points="-7,-5 7,0 -7,5" fill="${INK}" transform="translate(${mid[0]},${mid[1]}) rotate(${ang})"/>`);
    const ov = typeof lineOvr === 'function' ? lineOvr(l) : [], dnS = (has(dn) ? 'DN' + dn : 'DN?') + (ov.includes('dn') ? '*' : ''), pnS = (has(pn) ? ' PN' + pn : '') + (ov.includes('pressure_class') ? '*' : ''), lc = sx ? SEV_COL.WARN : ov.length ? '#1d4ed8' : INK, mk = ov.includes('material') ? '*' : '';
    const t2 = [lget(l, 'installation') ? nice(lget(l, 'installation')) : '', has(lget(l, 'flow_ls')) ? +fr(lget(l, 'flow_ls'), 2) + ' ' + fL() : ''].filter(Boolean).join(' · ');
    const R1 = (t, fs = 9.5) => ({ t, fs, b: true, col: lc }), R2 = { t: t2, fs: 8.5, b: false, col: GREY };
    const tiers = [[R1(`${l.id}  ${dnS} ${has(mat) ? nice(mat) : 'material?'}${mk}${pnS}`), ...(t2 ? [R2] : [])],
      [R1(`${l.id}  ${dnS} ${matAbbr(mat)}${mk}${pnS}`), ...(t2 ? [R2] : [])],
      [R1(`${l.id}  ${dnS} ${matAbbr(mat)}${mk}${pnS}`)], [R1(`${l.id}  ${dnS}`)], [R1(l.id)]];
    const lab = placeLineLabel(PL, pts, tiers, l.id, 2 + Math.min(2, (num(dn) || 100) / 150));
    if (lab && !opts.hideLineLabels) labS.push(lab.placed.map(q => rotText(q, lab.a)).join(''));
    if (selected === l.id) s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="10" opacity=".5" class="sel-pulse"/>`);
    if (paint && paint.lines[l.id]) { const pc = paint.lines[l.id], br = pc === '#8b5a2b'; s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="${pc}" stroke-width="${br ? 12 : 14}" opacity="${br ? .75 : .5}" ${br ? 'stroke-dasharray="14 8"' : ''} stroke-linecap="round" stroke-linejoin="round"/>`); if (br) { const mp = pts[Math.floor(pts.length / 2)], mp2 = pts[Math.max(0, Math.floor(pts.length / 2) - 1)]; s.push(`<text x="${(mp[0] + mp2[0]) / 2}" y="${(mp[1] + mp2[1]) / 2 - 12}" font-size="13" font-weight="800" fill="#8b5a2b" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">ADD</text>`); } }
    if (!paint && S.hydSec && S.hydSec.includes(l.id) && !(view.sec || []).includes(l.id)) s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#2563eb" stroke-width="14" opacity=".42" stroke-linecap="round" stroke-linejoin="round"/>`);
    if (typeof view !== 'undefined' && view.sec.includes(l.id)) s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#16a34a" stroke-width="12" opacity=".4" stroke-linecap="round" stroke-linejoin="round"/>`);
    s.push('</g>');
  });
  // elements
  let callout = null;
  S.elements.forEach(e => {
    const p = pos[e.id], d = dir[e.id]; if (!p) return;
    const t = tdef(e), ang = Math.atan2(d[1], d[0]) * 180 / Math.PI;
    s.push(`<g data-id="${esc(e.id)}" class="hit el"><title>${esc(e.id)}: ${esc(descOf(e))} (drag to move)</title><rect x="${p[0] - 26}" y="${p[1] - 26}" width="52" height="52" fill="#000" fill-opacity="0" style="cursor:grab"/>`);
    if (paint && paint.els[e.id]) { const pc = paint.els[e.id], bd = paint.badge[e.id]; s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="30" fill="${pc}" fill-opacity=".4" stroke="${pc}" stroke-width="2.5"/>`); if (bd) s.push(`<text x="${p[0]}" y="${p[1] - 36}" text-anchor="middle" font-size="12" font-weight="800" fill="${pc === '#f28b82' ? '#c62828' : pc === '#16a34a' ? '#0d6b3a' : pc === '#8b5a2b' ? '#8b5a2b' : '#475569'}" stroke="#fff" stroke-width="3" paint-order="stroke">${bd}</text>`); }
    { const isP = e.type === 'pump', cl = e.state === 'closed', off = isP && typeof HYD !== 'undefined' && HYD.p && HYD.p.off && HYD.p.off[e.id], sm = typeof view !== 'undefined' && view.stMode && !forExport;
      if ((isP || (typeof VALVES !== 'undefined' && VALVES.has(e.type))) && (cl || off || sm)) { const bad = cl || off, pc = bad ? '#dc2626' : '#16a34a';
        if (sm || bad) s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="30" fill="${pc}" fill-opacity="${bad ? .3 : .22}" stroke="${pc}" stroke-width="2.5"/><text x="${p[0]}" y="${p[1] - 36}" text-anchor="middle" font-size="12" font-weight="800" fill="${pc}" stroke="#fff" stroke-width="3" paint-order="stroke">${isP ? (off ? 'OFF' : 'ON') : (cl ? 'CLOSED' : 'OPEN')}</text>`);
        if (cl) s.push(`<line x1="${p[0] - 14}" y1="${p[1] - 14}" x2="${p[0] + 14}" y2="${p[1] + 14}" stroke="#dc2626" stroke-width="3"/><line x1="${p[0] + 14}" y1="${p[1] - 14}" x2="${p[0] - 14}" y2="${p[1] + 14}" stroke="#dc2626" stroke-width="3"/>`); } }
    if (selected === e.id) { s.push(`<circle cx="${p[0]}" cy="${p[1]}" cy="${p[1]}" r="58" fill="#facc15" fill-opacity=".28" stroke="#f59e0b" stroke-width="3" class="sel-pulse"/><rect x="${p[0] - 44}" y="${p[1] - 40}" width="88" height="80" rx="6" fill="#2563eb" opacity=".12" stroke="#2563eb" stroke-dasharray="4 3"/>`); callout = { p: p, x: p[0], y: p[1] - 70, text: `${e.id}: ${descOf(e)}` }; }
    const rot = t.rot !== false && e.type !== 'tank';
    if ((e.type === 'bend' || e.type === 'tee') && !forExport) s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${e.type === 'bend' ? 9 : 12}" fill="#fff" fill-opacity=".9" stroke="#2563eb" stroke-width="1.4" stroke-dasharray="3 2" style="cursor:grab"><title>${e.type === 'bend' ? 'Bend' : 'T-piece'} ${esc(e.id)}: drag to move</title></circle>`);
    if (e.type === 'bend') s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="3.2" fill="${INK}"/>`);
    if (e.type === 'tee') {            // flanged T-piece: a bar across each pipe that meets here
      const pd = []; S.lines.forEach(l => { const r = lay.routes[l.id]; if (!r) return; if (l.from === e.id && r.length > 1) pd.push(axisOf(r[1][0] - r[0][0], r[1][1] - r[0][1])); if (l.to === e.id && r.length > 1) { const n = r.length; pd.push(axisOf(r[n - 2][0] - r[n - 1][0], r[n - 2][1] - r[n - 1][1])); } });
      const seen = new Set(); pd.forEach(q => { const k = q.join(','); if (seen.has(k)) return; seen.add(k); const c = [p[0] + q[0] * 10, p[1] + q[1] * 10], nn = [-q[1], q[0]]; s.push(`<line x1="${c[0] + nn[0] * 5.5}" y1="${c[1] + nn[1] * 5.5}" x2="${c[0] - nn[0] * 5.5}" y2="${c[1] - nn[1] * 5.5}" stroke="${INK}" stroke-width="2"/>`); });
    } else if (e.type !== 'bend') s.push(`<g transform="translate(${p[0]},${p[1]})${rot ? (['air_valve', 'relief_valve', 'bladder_vessel'].includes(e.type) ? ` rotate(${ang})` : symRot(e.type, ang)) : ''}">${symbolSVG(symKey(e))}</g>`);
    const [i1, i2] = elInfo(e);
    {
      const rows = [{ t: e.id, fs: 11, b: true, col: INK }]; if (i1) rows.push({ t: i1, fs: 9, b: false, col: '#333' }); if (i2) rows.push({ t: i2, fs: 9, b: false, col: GREY });
      const bb = elObs[e.id], w = Math.max(...rows.map(r => textW(r.t, r.fs, r.b))), h = rows.length * 11 + 2;
      const anc = (e.type === 'pump' || e.type === 'tank') ? [p[0], (bb[3] + 8 + h / 2) + (e.type === 'tank' ? 0 : 0)] : d[1] !== 0 && e.type !== 'tank' ? [bb[2] + 6 + w / 2, p[1]] : [p[0], bb[3] + 5 + h / 2];
      labS.push(placeBlock(PL, rows, anc, 'middle', 110));
    }
    if (e.type === 'flowmeter') {
      const off = d[1] !== 0 ? [56, 0] : [0, -58], bp = [p[0] + off[0], p[1] + off[1]];
      s.push(`<line x1="${p[0]}" y1="${p[1] + (d[1] !== 0 ? 0 : -11)}" x2="${bp[0] + (d[1] !== 0 ? -14 : 0)}" y2="${bp[1] + (d[1] !== 0 ? 0 : 14)}" stroke="${INK}" stroke-dasharray="3 3"/>`);
      s.push(`<circle cx="${bp[0]}" cy="${bp[1]}" r="14" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/><line x1="${bp[0] - 14}" y1="${bp[1]}" x2="${bp[0] + 14}" y2="${bp[1]}" stroke="${INK}"/>`);
      s.push(`<text x="${bp[0]}" y="${bp[1] - 3}" font-size="8" text-anchor="middle" fill="${INK}">FT</text><text x="${bp[0]}" y="${bp[1] + 9}" font-size="8" text-anchor="middle" fill="${INK}">${esc(e.id.split('-')[1] || '')}</text>`);
    }
    if (e.type === 'pump' || e.type === 'tank') {
      const rows = e.type === 'pump'
        ? [has(e.duty_flow_ls) ? `Q ${+fr(e.duty_flow_ls, 2)} ${fL()}` : 'Q ?', has(e.duty_head_m) ? `H ${e.duty_head_m} m` : 'H ?', has(e.drive) ? nice(e.drive) : '', has(e.casing_material) ? nice(e.casing_material) : '', has(e.vendor) ? e.vendor : '']
        : [has(e.volume_kl) ? `${e.volume_kl} kL` : 'volume ?', has(e.tank_material) ? nice(e.tank_material) : ''];
      const rr = rows.filter(Boolean), bx = p[0] - 46, by = p[1] + (e.type === 'tank' ? 58 : 50);
      s.push(`<rect x="${bx}" y="${by}" width="92" height="${rr.length * 11 + 6}" fill="${PAPER}" stroke="${GREY}" stroke-width=".8"/>`);
      rr.forEach((r, i) => s.push(`<text x="${bx + 4}" y="${by + 12 + i * 11}" font-size="8.5" fill="#222">${esc(r)}</text>`));
    }
    if (dots && sev[e.id]) s.push(`<circle cx="${p[0] - 24}" cy="${p[1] - 26}" r="6" fill="${SEV_COL[sev[e.id]]}"/>`);
    s.push(`<rect x="${p[0] - 28}" y="${p[1] - 30}" width="56" height="60" fill="transparent"/>`);
    s.push('</g>');
  });
  Object.entries(nodeAt).forEach(([id, { q, l }]) => {
    s.push(`<g data-id="${esc(l.id)}" data-nid="${esc(id)}" class="hit node"><title>Hydraulic node ${esc(id)} on ${esc(l.id)} (drag along the pipe)</title>${nodeSVG(q[0], q[1])}<circle cx="${q[0]}" cy="${q[1]}" r="${Math.max(16, 18 / Math.max(.3, (typeof view !== 'undefined' && view.drZoom) || 1))}" fill="rgba(255,255,255,.01)"/></g>`);
    labS.push(placeBlock(PL, [{ t: id, fs: 9, b: true, col: INK }], [q[0], q[1] - 18], 'middle', 60));
  });
  if (typeof view !== 'undefined' && !view.noBendHandles) S.lines.forEach(l => {          // draggable bends: a handle on each corner of the pipe
    const r = lay.routes[l.id]; if (!r || r.length < 3) return;
    for (let i = 1; i < r.length - 1; i++) s.push(`<g data-id="${esc(l.id)}" data-bi="${i}" class="hit bendh"><title>Bend on ${esc(l.id)}: drag to move it${r.length === 3 ? ' (flips the turn)' : ''}</title><rect x="${r[i][0] - 5}" y="${r[i][1] - 5}" width="10" height="10" rx="2" fill="#fff" stroke="#2563eb" stroke-width="1.6"/><circle cx="${r[i][0]}" cy="${r[i][1]}" r="14" fill="#000" fill-opacity="0"/></g>`);
  });
  spoolTags.forEach(({ sec, a }) => labS.push(placeBlock(PL, [{ t: `SPOOL ${sec.id}: ${sec.from} to ${sec.to}`, fs: 9.5, b: true, col: '#c2410c' }], [a[0] + 4, a[1] - 38], 'start', 190)));
  s.push(`<g pointer-events="none">${labS.join('')}</g>`);
  if (callout) { const tx = callout.text.length > 58 ? callout.text.slice(0, 57) + '…' : callout.text, w = tx.length * 5.6 + 16;
    s.push(`<g pointer-events="none"><rect x="${callout.x - w / 2}" y="${callout.y - 14}" width="${w}" height="20" rx="4" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.5"/><text x="${callout.x}" y="${callout.y}" font-size="10.5" font-weight="bold" text-anchor="middle" fill="#7c2d12">${esc(tx)}</text></g>`); }
  // legend, notes, title block
  const ly = maxy + 8;
  s.push(`<text x="${minx + 20}" y="${ly + 4}" font-size="10" font-weight="bold">LEGEND</text>`);
  legendItems.forEach((t, i) => {
    const col = i % 3, row = Math.floor(i / 3), x = minx + 40 + col * 190, y = ly + 36 + row * 36;
    let g;
    if (t === '__node') g = `<g transform="translate(${x},${y})">${nodeSVG(0, 0)}</g>`;
    else if (t === '__spool') g = `<g transform="translate(${x},${y})"><line x1="-12" y1="0" x2="12" y2="0" stroke="#ea580c" stroke-width="12" opacity=".3"/><line x1="-12" y1="0" x2="12" y2="0" stroke="${INK}" stroke-width="2.4"/></g>`;
    else if (t === 'air_valve') g = `<g transform="translate(${x},${y + 9}) scale(.5)"><path d="M-11 0 L11 0 M-11 -5 L-11 5 M11 -5 L11 5 M0 0 L0 -3" fill="none" stroke="${INK}" stroke-width="2"/><g transform="translate(0,-3) rotate(-90)">${symbolSVG('air_valve')}</g></g>`;
    else g = `<g transform="translate(${x},${y}) scale(${t === 'tank' ? .35 : .8})">${symbolSVG(TYPES[t] ? t : 'custom')}</g>`;
    s.push(`${g}<text x="${x + 24}" y="${y + 4}" font-size="9">${esc(t === '__node' ? 'Hydraulic node' : t === '__spool' ? 'Spool drawing section' : t === 'air_valve' ? 'Air valve (with isolating valve)' : t === 'relief_valve' ? 'Pressure relief valve (spring loaded)' : t === 'tee' ? 'T-piece' : tdef(t).name)}</text>`);
  });
  const P = S.project, fluids = Object.values(S.fluids).map(f => { const r = { ...(REF.fluidPresets[f.preset] || {}), ...f }; return `${r.name || f.preset}${r.salinity ? ' (' + r.salinity + ')' : ''}${has(f.temp_c) ? ', ' + f.temp_c + ' °C' : ''}`; });
  const notes = ['NOTES', ...(fluids.length ? fluids.map((f, i) => `${i + 1}. Fluid: ${f}`) : ['1. Fluid not defined']), `${fluids.length + 1}. Design ambient ${REF.climate.ambientMin}–${REF.climate.ambientMax} °C (WA). Sizes in DN (mm).`, `${fluids.length + 2}. Dashed pipe = buried. Corners = 90° bends. Rings = hydraulic nodes.`, `${fluids.length + 3}. Dots on symbols = open review findings.`, `${fluids.length + 4}. Bends: ${lay.stats.total}${lay.stats.sketch !== null ? ' (hand sketch: ' + lay.stats.sketch + ')' : ''}. Items sit on straight pipe;`, `    the pipe turns after the item, never at it.`, ...(S.lines.some(l => lineOvr(l).length) ? ['* Line value differs from the System information default.'] : [])];
  if (abbrNote) notes.push(abbrNote.length > 62 ? abbrNote.slice(0, 62).replace(/,[^,]*$/, ',') : abbrNote, ...(abbrNote.length > 62 ? [abbrNote.slice(abbrNote.slice(0, 62).replace(/,[^,]*$/, ',').length).trim()] : []));
  const nx = minx + W - 420, ny = maxy - 110;
  s.push(`<rect x="${nx}" y="${ny}" width="400" height="${notes.length * 12 + 10}" fill="none" stroke="${GREY}" stroke-width=".8"/>`);
  notes.forEach((n, i) => s.push(`<text x="${nx + 6}" y="${ny + 14 + i * 12}" font-size="9" ${i === 0 ? 'font-weight="bold"' : ''}>${esc(n)}</text>`));
  const tx = minx + W - 360, ty = maxy + 28;
  s.push(`<rect x="${tx}" y="${ty}" width="340" height="86" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>`);
  s.push(`<text x="${tx + 8}" y="${ty + 18}" font-size="13" font-weight="bold">${esc(P.name)}</text>`);
  s.push(`<text x="${tx + 8}" y="${ty + 35}" font-size="10">${esc(P.drawing_no)}   Rev ${esc(P.revision)}   ${esc(P.site)}</text>`);
  s.push(`<text x="${tx + 8}" y="${ty + 52}" font-size="10">PIPING AND INSTRUMENTATION DIAGRAM</text>`);
  s.push(`<text x="${tx + 8}" y="${ty + 72}" font-size="10" font-weight="bold" fill="${S.issued ? '#0a7a3b' : '#c00'}">${esc(stampMain())}${S.issued ? ' - ISSUED FOR REVIEW' : ''} - NOT FOR CONSTRUCTION${S.example ? ' - EXAMPLE' : ''}</text>`);
  s.push('</svg>');
  return { svg: s.join('\n'), w: W, h: H, mode: lay.mode, stats: lay.stats, lay: { dir: lay.dir } };
}

/* ---------- Isometric ---------- */
const D3 = { E: [1, 0, 0], W: [-1, 0, 0], N: [0, -1, 0], S: [0, 1, 0], U: [0, 0, 1], D: [0, 0, -1] };
// View angles: yaw 0-360 about the vertical axis, pitch 0 (elevation) to 90 (plan). Default = true isometric.
const ISO = { yaw: 45, pitch: 28 }, ISO_K = 1.2247;
function proj(p) {
  const y = ISO.yaw * Math.PI / 180, t = ISO.pitch * Math.PI / 180;
  const xr = p[0] * Math.cos(y) - p[1] * Math.sin(y), yr = p[0] * Math.sin(y) + p[1] * Math.cos(y);
  return [ISO_K * xr, ISO_K * (yr * Math.sin(t) - p[2] * Math.cos(t))];
}
function depthOf(p) { const y = ISO.yaw * Math.PI / 180; return p[0] * Math.sin(y) + p[1] * Math.cos(y); }
const TURN_MAP = { down: 'S', up: 'N', left: 'W', right: 'E' };

function layout3D(lenFn) {
  const pos = {}, dir = {};
  const place = (n, p, d) => {
    const e = E(n); if (!e || pos[n]) return;
    pos[n] = p; dir[n] = d;
    let nd = d;
    if (e.type === 'bend') nd = D3[e.turn3] || D3[TURN_MAP[e.turn]] || D3.S;
    outs(n).forEach((l, i) => {
      let d2 = nd;
      if (D3[l.dir3]) d2 = D3[l.dir3];
      else if (e.type === 'tee' && i > 0) d2 = (leadsTo(l.to, 'air_valve') || leadsTo(l.to, 'relief_valve') || leadsTo(l.to, 'bladder_vessel') ? D3.U : (D3[l.branch3] || D3.D));
      const L = lenFn(l);
      place(l.to, [p[0] + d2[0] * L, p[1] + d2[1] * L, p[2] + d2[2] * L], d2);
    });
  };
  let k = 0;
  S.elements.forEach(e => { if (!ins(e.id).length) place(e.id, [0, k++ * 260, 0], D3.E); });
  S.elements.forEach(e => { if (!pos[e.id]) place(e.id, [0, k++ * 260, 0], D3.E); });
  return { pos, dir };
}

/* Lift the P&ID layout into 3D: plan position = P&ID position (so the isometric always matches the drawing);
   a line marked U/D in the Item tab rises or drops. */
function layout3Dplan(lay) {
  const pos = {}, dir = {}, routes = {}, H = 110, z = {};
  Object.keys(lay.pos).forEach(id => { const p = lay.pos[id], d = lay.dir[id] || [1, 0]; pos[id] = [p[0], -p[1], 0]; dir[id] = [d[0], -d[1], 0]; });
  const rise = l => (E(l.to) && ['relief_valve', 'bladder_vessel'].includes(E(l.to).type)) ? 1 : (l.dir3 === 'U' || (!l.dir3 && l.branch3 === 'U')) ? 1 : (l.dir3 === 'D' || (!l.dir3 && l.branch3 === 'D')) ? -1 : 0;
  Object.keys(pos).forEach(id => z[id] = 0);
  for (let k = 0; k < S.elements.length + 2; k++) S.lines.forEach(l => { if (z[l.from] !== undefined && pos[l.to]) z[l.to] = z[l.from] + rise(l) * H; });
  Object.keys(pos).forEach(id => pos[id][2] = z[id] || 0);
  S.lines.forEach(l => { if (rise(l) && pos[l.from] && pos[l.to]) { dir[l.to] = [0, 0, rise(l)]; if (!ins(l.from).some(x => rise(x))) dir[l.from] = [0, 0, rise(l)]; } });
  // an air valve stands on a vertical riser straight above its tee, in line with the riser pipe
  const risers = S.lines.filter(l => E(l.to) && ['air_valve', 'relief_valve', 'bladder_vessel'].includes(E(l.to).type) && (!l.dir3 || E(l.to).type !== 'air_valve') && pos[l.from] && pos[l.to]);
  risers.forEach(l => { const f = pos[l.from]; pos[l.to] = [f[0], f[1], f[2] + H * .55]; dir[l.to] = [0, 0, 1]; routes[l.id] = [f.slice(), pos[l.to].slice()]; });
  S.lines.forEach(l => {
    const rt = lay.routes[l.id]; if (!rt || !pos[l.from] || !pos[l.to] || routes[l.id]) return;
    const zf = pos[l.from][2], zt = pos[l.to][2];
    const pts = rt.map((q, i) => [q[0], -q[1], i === rt.length - 1 ? zt : zf]);
    if (zf !== zt) pts.splice(pts.length - 1, 0, [rt[rt.length - 1][0], -rt[rt.length - 1][1], zf]);
    routes[l.id] = pts;
  });
  return { pos, dir, routes, stats: lay.stats };
}


/* ---------- small 3D helpers for the isometric equipment drawings ---------- */
const v3 = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
function hull2(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  P.forEach(p => { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); });
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
const polyS = (pts, fill, stroke = INK, sw = 1.2, extra = '') => `<polygon points="${pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" ${extra}/>`;
function viewVec() { const y = ISO.yaw * Math.PI / 180, t = ISO.pitch * Math.PI / 180; return [Math.sin(y) * Math.cos(t), Math.cos(y) * Math.cos(t), Math.sin(t)]; }
/* cylinder: start centre c, axis ax, length len, radius r */
function cyl3(c, ax, len, r, fill, o = {}) {
  const a = v3.norm(ax), h = Math.abs(a[2]) > .9 ? [1, 0, 0] : [0, 0, 1], u = v3.norm(v3.cross(a, h)), v = v3.cross(a, u);
  const ring = ctr => Array.from({ length: 24 }, (_, i) => { const t = i / 24 * 2 * Math.PI; return proj(v3.add(ctr, v3.add(v3.mul(u, r * Math.cos(t)), v3.mul(v, r * Math.sin(t))))); });
  const c2 = v3.add(c, v3.mul(a, len)), r1 = ring(c), r2 = ring(c2), V = viewVec();
  const endVisible = a[0] * V[0] + a[1] * V[1] + a[2] * V[2] > 0;
  const stroke = o.stroke || INK, sw = o.sw || 1.2, dash = o.dash ? 'stroke-dasharray="4 3"' : '';
  let out = polyS(hull2([...r1, ...r2]), fill, stroke, sw, dash);
  if (o.cap !== false) out += polyS(endVisible ? r2 : r1, o.capFill || '#eef2fb', stroke, sw * .9, dash);
  return out;
}
/* rectangular block: centre c, along f (length L), along n (width W), up (height Hh) */
function box3(c, f, n, L, W, Hh, fill) {
  const pts = [], top = [];
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => { const base = v3.add(c, v3.add(v3.mul(f, i * L / 2), v3.mul(n, j * W / 2))); pts.push(proj(v3.add(base, [0, 0, -Hh / 2])), proj(v3.add(base, [0, 0, Hh / 2]))); top.push(proj(v3.add(base, [0, 0, Hh / 2]))); });
  return polyS(hull2(pts), fill) + polyS(top, '#e3e9f5', INK, 1);
}

/* ---------- spinning parts (motor stripes, impeller): geometry kept so the Play animation can redraw them every frame ---------- */
let ISO_SPIN = [];
function basisOf(a) { const h = Math.abs(a[2]) > .9 ? [1, 0, 0] : [0, 0, 1], u = v3.norm(v3.cross(a, h)); return [u, v3.cross(a, u)]; }
function spinPath(s, th) {
  const [u, v] = basisOf(s.axis), V = viewVec(), P2 = q => proj(q).map(n => n.toFixed(1)).join(' ');
  let d = '';
  for (let j = 0; j < s.n; j++) {
    const a = th + j * 2 * Math.PI / s.n, rad = v3.add(v3.mul(u, Math.cos(a)), v3.mul(v, Math.sin(a)));
    if (s.kind === 'stripes') {
      if (rad[0] * V[0] + rad[1] * V[1] + rad[2] * V[2] <= .08) continue;            // only the half facing the viewer
      const p0 = v3.add(s.c, v3.mul(rad, s.r)), p1 = v3.add(p0, v3.mul(s.axis, s.len));
      d += `M${P2(p0)} L${P2(p1)} `;
    } else d += `M${P2(v3.add(s.c, v3.mul(rad, s.r * .22)))} L${P2(v3.add(s.c, v3.mul(rad, s.r)))} `;
  }
  return d || 'M0 0';
}
function spinEl(spec, stroke, sw) { ISO_SPIN.push(spec); return `<path class="rotpart" data-sp="${ISO_SPIN.length - 1}" d="${spinPath(spec, 0)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`; }
function tankWaterD(cx, cy, f) { const bot = cy + 34, top = bot - 68 * f; return { body: `M${cx - 43} ${top} L${cx - 43} ${bot} A43 16.5 0 0 0 ${cx + 43} ${bot} L${cx + 43} ${top} Z`, top, rx: 43, ry: 16.5 }; }
function tankWaterN(cx, cy, f) { const bot = cy + 34, top = bot - 68 * f, w = 30 + 13 * f; return { body: `M${cx - w} ${top} L${cx - 30} ${bot} A30 11 0 0 0 ${cx + 30} ${bot} L${cx + w} ${top} Z`, top, rx: w, ry: w * 16.5 / 43 }; }
/* centrifugal pump on a baseplate (flow along d) or a submersible bore pump in its casing */
function pump3(P, d, sub) {
  const o = [];
  if (sub === 'bore') {
    const dn = [0, 0, -1];
    o.push(cyl3(v3.add(P, [0, 0, -4]), dn, 104, 15, 'none', { stroke: '#8a5a2b', dash: true, cap: false }));
    o.push(cyl3(v3.add(P, [0, 0, -4]), [0, 0, 1], 5, 21, '#d8d2c4'));
    o.push(cyl3(v3.add(P, [0, 0, -98]), [0, 0, 1], 42, 8, '#8fa3c7'));
    o.push(spinEl({ kind: 'stripes', c: v3.add(P, [0, 0, -98]), axis: [0, 0, 1], len: 42, r: 8, n: 6 }, '#2f3f63', 1.6));
    o.push(cyl3(v3.add(P, [0, 0, -56]), [0, 0, 1], 42, 9.5, '#b9c6e0'));
    o.push(spinEl({ kind: 'stripes', c: v3.add(P, [0, 0, -56]), axis: [0, 0, 1], len: 42, r: 9.5, n: 6 }, '#3b5a9a', 1.6));
    o.push(cyl3(v3.add(P, [0, 0, -14]), [0, 0, 1], 14, 4.5, '#cfd8e8'));
    return o.join('');
  }
  const f = Math.abs(d[2]) > .5 ? [1, 0, 0] : v3.norm([d[0], d[1], 0]), n0 = [-f[1], f[0], 0];
  const away = depthOf(n0) < 0 ? n0 : v3.mul(n0, -1);                  // motor goes to the far side so it never hides the pipe ports
  o.push(box3(v3.add(P, [0, 0, -27]), f, away, 84, 64, 6, '#c9d3e6'));
  o.push(box3(v3.add(P, [0, 0, -20]), f, away, 26, 20, 8, '#b5c2dc'));
  o.push(cyl3(v3.add(P, v3.mul(away, 6)), away, 44, 12, '#a3b4d4'));        // motor
  o.push(spinEl({ kind: 'stripes', c: v3.add(P, v3.mul(away, 6)), axis: away, len: 44, r: 12, n: 8 }, '#2f3f63', 1.7));
  o.push(cyl3(v3.add(P, v3.mul(f, -34)), f, 34, 7, '#d3dbea'));              // suction nozzle
  o.push(cyl3(v3.add(P, v3.mul(f, 0)), f, 34, 6, '#d3dbea'));                // discharge nozzle
  o.push(cyl3(v3.add(P, v3.mul(away, -9)), away, 16, 17, '#b9c6e0', { capFill: '#e6ecf8' })); // volute casing
  { const ic = v3.add(P, v3.mul(away, -9.5)); o.push(spinEl({ kind: 'impeller', c: ic, axis: away, r: 13, n: 5 }, '#1f3b73', 2)); const hp = proj(ic); o.push(`<circle cx="${hp[0].toFixed(1)}" cy="${hp[1].toFixed(1)}" r="2.6" fill="#1f3b73"/>`); }
  o.push(cyl3(v3.add(P, v3.mul(f, -36)), f, 4, 10, '#9aa8c4'));              // flanges
  o.push(cyl3(v3.add(P, v3.mul(f, 32)), f, 4, 9, '#9aa8c4'));
  return o.join('');
}

function renderIso(opts = {}) {
  const { scaleMode = 'schematic', findings = [], selected = null, mode = 'sketch', flow = false } = opts, paint = opts.paint || null, plabels = opts.plabels || null, plabs = [], elabels = opts.elabels || null;
  ISO_SPIN = [];
  const mlen = l => num(lget(l, 'length_m')) ?? 5;
  let lenFn, gridNote;
  if (scaleMode === 'true') {
    const l1 = layout3D(l => mlen(l)), pr = Object.values(l1.pos).map(proj);
    const ext = Math.max(1, Math.max(...pr.map(p => p[0])) - Math.min(...pr.map(p => p[0])));
    const k = 900 / ext;
    lenFn = l => Math.max(46, mlen(l) * k);
    gridNote = `To scale (min. segment length enforced for legibility). Grid = 10 m`;
    lenFn.k = k;
  } else { lenFn = l => 62 + 46 * Math.log10(1 + mlen(l)); gridNote = 'Schematic: segment length compressed, not to scale. Grid is a visual reference only.'; }
  let pos, dir, routes3 = null, stats = null;
  if (scaleMode === 'true') ({ pos, dir } = layout3D(lenFn));
  else { const L3 = layout3Dplan(computeLayout(mode)); pos = L3.pos; dir = L3.dir; routes3 = L3.routes; stats = L3.stats;
    Object.keys(pos).forEach(k => { pos[k] = [pos[k][0], -pos[k][1], pos[k][2]]; }); Object.keys(dir).forEach(k => { dir[k] = [dir[k][0], -dir[k][1], dir[k][2] || 0]; }); Object.keys(routes3).forEach(k => { routes3[k] = routes3[k].map(q => [q[0], -q[1], q[2]]); });
    gridNote = 'Follows the P&ID layout exactly (segment lengths are not to scale). Grid is a visual reference only.'; }
  const ids = Object.keys(pos);
  if (!ids.length) return { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80"></svg>', w: 300, h: 80 };
  const cx = ids.reduce((a, i) => a + pos[i][0], 0) / ids.length, cy = ids.reduce((a, i) => a + pos[i][1], 0) / ids.length, cz = ids.reduce((a, i) => a + pos[i][2], 0) / ids.length;
  ids.forEach(i => { pos[i] = [pos[i][0] - cx, pos[i][1] - cy, pos[i][2] - cz]; });
  if (routes3) Object.keys(routes3).forEach(k => { routes3[k] = routes3[k].map(q => [q[0] - cx, q[1] - cy, q[2] - cz]); });
  const gz = -cz;                                   // ground plane height after centring
  const pr = {}; ids.forEach(i => pr[i] = proj(pos[i]));
  const Rxy = Math.max(...ids.map(i => Math.hypot(pos[i][0], pos[i][1]))), Zr = Math.max(...ids.map(i => Math.abs(pos[i][2]))) + 100;
  const tr = ISO.pitch * Math.PI / 180;
  const halfW = Math.max(340, ISO_K * Rxy + 130), halfH = Math.max(200, ISO_K * (Rxy * Math.abs(Math.sin(tr)) + Zr * Math.abs(Math.cos(tr))) + 150);
  const minx = -halfW, maxx = halfW, miny = -halfH, maxy = halfH;
  const W = maxx - minx, H = maxy - miny;
  const s = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minx} ${miny} ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">`,
    `<rect x="${minx}" y="${miny}" width="${W}" height="${H}" fill="${PAPER}"/>`, watermark(0, 0, W, H)];
  const sev = {}; findings.forEach(f => { if (f.sev in SEV_COL) f.ids.forEach(t => { if (sev[t] !== 'ERROR') sev[t] = f.sev; }); });
  // ground grid (z = 0), spacing 10 m (true scale) or 100 units
  const px = ids.map(i => pos[i][0]), py = ids.map(i => pos[i][1]);
  const gs = scaleMode === 'true' && lenFn.k ? 10 * lenFn.k : 100;
  const gx0 = Math.floor((Math.min(...px) - 150) / gs) * gs, gx1 = Math.ceil((Math.max(...px) + 150) / gs) * gs;
  const gy0 = Math.floor((Math.min(...py) - 150) / gs) * gs, gy1 = Math.ceil((Math.max(...py) + 150) / gs) * gs;
  if ((gx1 - gx0) / gs < 120 && (gy1 - gy0) / gs < 120) {
    s.push('<g stroke="#d9dee8" stroke-width=".8">');
    for (let x = gx0; x <= gx1; x += gs) { const a = proj([x, gy0, gz]), b = proj([x, gy1, gz]); s.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`); }
    for (let y = gy0; y <= gy1; y += gs) { const a = proj([gx0, y, gz]), b = proj([gx1, y, gz]); s.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`); }
    s.push('</g>');
  }
  // drop lines for elevated nodes
  ids.forEach(i => { if (Math.abs(pos[i][2] - gz) > 1) { const a = pr[i], b = proj([pos[i][0], pos[i][1], gz]); s.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#9aa3b5" stroke-dasharray="2 4"/><circle cx="${b[0]}" cy="${b[1]}" r="2.5" fill="#9aa3b5"/>`); } });
  // pipes sorted back to front (each pipe is a polyline through its bends)
  const pts3 = l => (routes3 && routes3[l.id]) || [pos[l.from], pos[l.to]];
  const segs = S.lines.filter(l => pos[l.from] && pos[l.to]).map(l => { const P3 = pts3(l); return { l, P3, depth: P3.reduce((t, q) => t + depthOf(q), 0) / P3.length }; }).sort((x, y) => x.depth - y.depth);
  segs.forEach(({ l, P3 }) => {
    const Q = P3.map(proj), pl = Q.map(q => q.join(',')).join(' '), dn = num(lget(l, 'dn')) || 100, w = 2.5 + dn / 55, inst = lget(l, 'installation');
    const col = inst === 'buried' ? '#8a5a2b' : inst === 'submerged' ? '#2c6fb5' : inst === 'in_structure' ? '#7a7a7a' : INK;
    const dash = inst === 'buried' ? 'stroke-dasharray="9 5"' : '';
    s.push(`<g data-id="${esc(l.id)}" class="hit"><polyline points="${pl}" fill="none" stroke="${col}" stroke-width="${w + 2}" stroke-linecap="round" stroke-linejoin="round" ${dash}/>`);
    s.push(`<polyline points="${pl}" fill="none" stroke="${inst === 'buried' ? '#d9b88f' : '#c9d3e6'}" stroke-width="${Math.max(1, w - 1.5)}" stroke-linecap="round" stroke-linejoin="round" ${dash}/>`);
    if (paint && paint.lines[l.id]) { const pc = paint.lines[l.id], br = pc === '#8b5a2b'; s.push(`<polyline class="${pc === '#16a34a' ? 'lgflow' : ''}" points="${pl}" fill="none" stroke="${pc}" stroke-width="${w + 5}" opacity="${br ? .8 : .62}" stroke-linecap="round" stroke-linejoin="round" ${br ? 'stroke-dasharray="12 7"' : ''}/>`); }
    if (flow) { const ww = Math.max(1.4, w - 1.5); s.push(`<polyline class="water" data-wl="${esc(l.id)}" points="${pl}" fill="none" stroke="#2f8fff" stroke-width="${ww}" stroke-linejoin="round" stroke-dasharray="0 99999"/><polyline class="sheen" data-wl="${esc(l.id)}" points="${pl}" fill="none" stroke="#ffffff" stroke-opacity=".9" stroke-width="${Math.max(1, ww * .42)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="7 19" opacity="0"/>`); }
    if (selected === l.id) s.push(`<polyline points="${pl}" fill="none" stroke="#f59e0b" stroke-width="${w + 8}" opacity=".5" class="sel-pulse"/>`);
    if (typeof view !== 'undefined' && view.sec.includes(l.id)) s.push(`<polyline points="${pl}" fill="none" stroke="#16a34a" stroke-width="${w + 9}" opacity=".4" stroke-linecap="round" stroke-linejoin="round"/>`);
    Q.slice(1, -1).forEach(q => s.push(`<circle cx="${q[0]}" cy="${q[1]}" r="${w * .7 + 1.5}" fill="${col}"/>`));
    let bi = 0, bl = -1; for (let i = 0; i < Q.length - 1; i++) { const len = Math.hypot(Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]); if (len > bl) { bl = len; bi = i; } }
    const a = Q[bi], b = Q[bi + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    if (bl > 40) s.push(`<polygon points="-6,-4 6,0 -6,4" fill="${INK}" transform="translate(${m[0]},${m[1]}) rotate(${ang})"/>`);
    const lab = `${l.id} · ${has(lget(l, 'dn')) ? 'DN' + lget(l, 'dn') : 'DN?'}${has(lget(l, 'length_m')) ? ' · ' + lget(l, 'length_m') + ' m' : ''}`;
    if (plabels && plabels[l.id]) plabs.push({ id: l.id, m, a, b, w });
    else { const ra = readAng(b[0] - a[0], b[1] - a[1]), rr = ra * Math.PI / 180, off = w / 2 + 8, fit = bl > textW(lab, 9) + 10;
      s.push(`<text transform="translate(${(m[0] + Math.sin(rr) * off).toFixed(1)},${(m[1] - Math.cos(rr) * off).toFixed(1)}) rotate(${ra.toFixed(1)})" text-anchor="middle" font-size="9" fill="#222" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(fit ? lab : l.id)}</text>`); }
    s.push(`<polyline points="${pl}" fill="none" stroke="transparent" stroke-width="16"/></g>`);
  });
  // components sorted back to front
  const order = [...ids].sort((p, q) => depthOf(pos[p]) - depthOf(pos[q]) || pos[p][2] - pos[q][2]);
  order.forEach(id => {
    const e = E(id), p = pr[id], d = dir[id], dp = proj(d), vertical = Math.abs(d[2]) > 0;
    const ang = Math.atan2(dp[1], dp[0]) * 180 / Math.PI;
    s.push(`<g data-id="${esc(id)}" class="hit"><title>${esc(id)}: ${esc(descOf(e))}</title>`);
    if (paint && paint.els[id]) { const pc = paint.els[id], bd = paint.badge[id], good = pc === '#16a34a', bad = pc === '#f28b82' || pc === '#dc2626'; s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="26" fill="${pc}" fill-opacity=".38" stroke="${pc}" stroke-width="2.5"/>`); if (bd && !(e.type === 'tank')) s.push(`<text x="${p[0]}" y="${p[1] - 32}" text-anchor="middle" font-size="11" font-weight="800" fill="${good ? '#166534' : bad ? '#b91c1c' : '#475569'}" stroke="#fff" stroke-width="3" paint-order="stroke">${good ? '✓ ' : bad ? '✕ ' : ''}${esc(bd)}</text>`); }
    if (selected === id) s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="46" fill="#facc15" fill-opacity=".3" stroke="#f59e0b" stroke-width="3" class="sel-pulse"/>`);
    const t = e.type;
    if (t === 'tank') {
      s.push(`<ellipse cx="${p[0]}" cy="${p[1] + 34}" rx="44" ry="17" fill="#c9d6ef" stroke="${INK}" stroke-width="1.5"/><rect x="${p[0] - 44}" y="${p[1] - 34}" width="88" height="68" fill="#dbe5f7" stroke="none"/><line x1="${p[0] - 44}" y1="${p[1] - 34}" x2="${p[0] - 44}" y2="${p[1] + 34}" stroke="${INK}" stroke-width="1.5"/><line x1="${p[0] + 44}" y1="${p[1] - 34}" x2="${p[0] + 44}" y2="${p[1] + 34}" stroke="${INK}" stroke-width="1.5"/><path d="M${p[0] - 44} ${p[1] + 34} A44 17 0 0 0 ${p[0] + 44} ${p[1] + 34}" fill="#dbe5f7" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${p[0]}" cy="${p[1] - 34}" rx="44" ry="17" fill="#eef3fc" stroke="${INK}" stroke-width="1.5"/>`);
      const nest = tkKind(e) === 'turkeys_nest';
      if (nest) s.push(`<path d="M${p[0] - 50} ${p[1] - 34} L${p[0] - 30} ${p[1] + 34} A30 11 0 0 0 ${p[0] + 30} ${p[1] + 34} L${p[0] + 50} ${p[1] - 34} Z" fill="#dbe5f7" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${p[0]}" cy="${p[1] - 34}" rx="50" ry="19" fill="#c9d6ef" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${p[0]}" cy="${p[1] - 34}" rx="44" ry="16.5" fill="#eef3fc" stroke="${INK}" stroke-width="1" stroke-dasharray="5 3"/>`);
      else {
      if (flow) {
      }
        const role = !ins(id).length ? 'src' : !outs(id).length ? 'dst' : 'mid', g = tankGeom(e, role), tw = (nest ? tankWaterN : tankWaterD)(p[0], p[1], g.init / g.H);
        const yb = p[1] + 34, yl = f => yb - 68 * f, gx = p[0] + 60;
        s.push(`<path class="tw-body" data-tk="${esc(id)}" data-nest="${nest ? 1 : 0}" data-role="${role}" data-cx="${p[0]}" data-cy="${p[1]}" d="${tw.body}" fill="#3d9bff" fill-opacity=".85"/><ellipse class="tw-top" data-tk="${esc(id)}" cx="${p[0]}" cy="${tw.top}" rx="${tw.rx}" ry="${tw.ry}" fill="#8fc8ff" stroke="#2f7fd8" stroke-width="1"/>`);
        // level gauge: low level (pump cut-off) in red, high level in green, a marker that follows the water surface
        s.push(`<line x1="${gx}" y1="${yl(0)}" x2="${gx}" y2="${yl(1)}" stroke="#555" stroke-width="1.5"/><line x1="${p[0] - 43}" y1="${yl(g.minL / g.H)}" x2="${gx + 6}" y2="${yl(g.minL / g.H)}" stroke="#d62728" stroke-width="1.2" stroke-dasharray="4 3"/><text x="${gx + 9}" y="${yl(g.minL / g.H) + 3}" font-size="8" fill="#d62728" stroke="#fff" stroke-width="2.5" paint-order="stroke">LWL ${g.minL.toFixed(1)} m</text>`);
        s.push(`<line x1="${p[0] + 43}" y1="${yl(g.maxL / g.H)}" x2="${gx + 6}" y2="${yl(g.maxL / g.H)}" stroke="#1a9a52" stroke-width="1.2" stroke-dasharray="4 3"/><text x="${gx + 9}" y="${yl(g.maxL / g.H) + 3}" font-size="8" fill="#1a9a52" stroke="#fff" stroke-width="2.5" paint-order="stroke">HWL ${g.maxL.toFixed(1)} m</text>`);
        s.push(`<polygon class="tw-mark" data-tk="${esc(id)}" data-yb="${yb}" points="${gx},0 ${gx - 8},-4 ${gx - 8},4" fill="#0b5fd6" transform="translate(0,${yl(g.init / g.H)})"/><text class="tw-lbl" data-tk="${esc(id)}" data-yb="${yb}" x="${gx + 9}" y="${yl(g.init / g.H) - 6}" font-size="12" font-weight="bold" fill="#0b5fd6" stroke="#fff" stroke-width="3" paint-order="stroke">${g.init.toFixed(2)} m</text>`);
        s.push(`<text x="${p[0]}" y="${p[1] - 56}" font-size="9" text-anchor="middle" fill="#333" stroke="#fff" stroke-width="3" paint-order="stroke">${role === 'src' ? 'draw-down' : role === 'dst' ? 'filling' : ''}</text>`);
      }
    } else if (t === 'pump') {
      s.push(pump3(pos[id], dir[id], e.subtype));
    } else if (t === 'tee') {            // flanged T-piece: a bar across every pipe that meets here
      const ports = [];
      segs.forEach(({ l, P3 }) => { const n = P3.length; let q = null; if (l.from === id && n > 1) q = proj(P3[1]); else if (l.to === id && n > 1) q = proj(P3[n - 2]); if (q) { const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy) || 1; ports.push([dx / L, dy / L]); } });
      ports.forEach(u => { const c = [p[0] + u[0] * 9, p[1] + u[1] * 9], nn = [-u[1], u[0]]; s.push(`<line x1="${c[0] + nn[0] * 7}" y1="${c[1] + nn[1] * 7}" x2="${c[0] - nn[0] * 7}" y2="${c[1] - nn[1] * 7}" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`); });
      s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="${INK}"/>`);
    } else if (t === 'bend') {
      s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="${INK}"/>`);
    } else {
      const stem = vertical ? [14, 0] : [0, -22];
      if (['isolation_valve', 'control_valve', 'check_valve'].includes(t)) {
        s.push(`<line x1="${p[0]}" y1="${p[1]}" x2="${p[0] + stem[0]}" y2="${p[1] + stem[1]}" stroke="${INK}" stroke-width="2"/>`);
        if (t === 'control_valve') s.push(`<path d="M${p[0] + stem[0] - 10} ${p[1] + stem[1]} A10 10 0 0 1 ${p[0] + stem[0] + 10} ${p[1] + stem[1]} Z" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`);
        else if (t !== 'check_valve') s.push(`<ellipse cx="${p[0] + stem[0]}" cy="${p[1] + stem[1] - (vertical ? 0 : 2)}" rx="${vertical ? 3 : 10}" ry="${vertical ? 10 : 3.5}" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`);
      }
      s.push(`<g transform="translate(${p[0]},${p[1]}) ${symRot(t, ang)} scale(1.15)">${symbolSVG(symKey(e), 1.8)}</g>`);
      if (t === 'flowmeter') {
        s.push(`<text x="${p[0]}" y="${p[1] - 26}" font-size="8" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">FT</text>`);
        if (flow) s.push(`<rect x="${p[0] - 42}" y="${p[1] - 60}" width="84" height="24" rx="4" fill="#0b2a55" stroke="#fff" stroke-width="1.2"/><text class="ft-read" data-ft="${esc(id)}" x="${p[0]}" y="${p[1] - 42}" font-size="15" font-weight="bold" text-anchor="middle" fill="#7dd3fc">0.0 ${fL()}</text>`);
      }
    }
    const info = elInfo(e)[0];
    s.push(`<text x="${p[0] + 14}" y="${p[1] + (t === 'tank' || t === 'pump' ? 62 : 26)}" font-size="10.5" font-weight="bold" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(id)}</text>`);
    if (info) s.push(`<text x="${p[0] + 14}" y="${p[1] + (t === 'tank' || t === 'pump' ? 74 : 38)}" font-size="8.5" fill="#333" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(info)}</text>`);
    if (sev[id]) s.push(`<circle cx="${p[0] - 18}" cy="${p[1] - 22}" r="6" fill="${SEV_COL[sev[id]]}"/>`);
    s.push('</g>');
  });
  const placed = [];
  if (plabs.length) {
    plabs.forEach(({ id, m, a, b, w }) => {
      const rows = plabels[id], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1; let nx = -dy / len, ny = dx / len; if (ny > 0 || (Math.abs(ny) < .01 && nx < 0)) { nx = -nx; ny = -ny; }
      const bw = Math.max(...rows.map(t => t[0].length)) * 5 + 8, bh = rows.length * 11 + 6, base = Math.abs(nx) * bw / 2 + Math.abs(ny) * bh / 2 + w / 2 + 8;
      let cx = 0, cy = 0; const hit = (x, y) => placed.some(q => Math.abs(q[0] - x) < (q[2] + bw) / 2 + 3 && Math.abs(q[1] - y) < (q[3] + bh) / 2 + 3);
      for (let t = 0; t < 14; t++) { const side = t % 2 ? -1 : 1, k = 1 + Math.floor(t / 2) * .9, al = Math.floor(t / 4) * bw * .55 * (t % 4 < 2 ? 1 : -1); cx = m[0] + side * nx * base * k + dx / len * al; cy = m[1] + side * ny * base * k + dy / len * al; if (!hit(cx, cy)) break; }
      placed.push([cx, cy, bw, bh]);
      const wc = rows.worst || '#6b7280';
      s.push(`<g data-id="${esc(id)}" class="hit"><rect x="${(cx - bw / 2).toFixed(1)}" y="${(cy - bh / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="3" fill="#fff" fill-opacity=".95" stroke="${wc}" stroke-width="${wc === '#dc2626' ? 2.4 : 1.2}"/>${rows.map((t, i) => `<text x="${cx.toFixed(1)}" y="${(cy - bh / 2 + 10 + i * 11).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${i === 0 || t[1] === '#dc2626' ? 700 : 500}" fill="${t[1]}">${esc(t[0])}</text>`).join('')}</g>`);
    });
  }
  if (elabels) Object.keys(elabels).forEach(id => {
    const p = pos[id], rows = elabels[id]; if (!p || !rows) return; const bw = Math.max(...rows.map(t => t[0].length)) * 5 + 8, bh = rows.length * 11 + 6;
    const cand = [[0, 36 + bh / 2], [0, -36 - bh / 2], [bw / 2 + 26, 0], [-bw / 2 - 26, 0], [0, 40 + bh * 1.5], [0, -40 - bh * 1.5], [bw / 2 + 26, 50], [-bw / 2 - 26, -50]]; let c = cand[0];
    for (const k of cand) { const x = p[0] + k[0], y = p[1] + k[1]; if (!placed.some(q => Math.abs(q[0] - x) < (q[2] + bw) / 2 + 3 && Math.abs(q[1] - y) < (q[3] + bh) / 2 + 3)) { c = k; break; } }
    const cx = p[0] + c[0], cy = p[1] + c[1]; placed.push([cx, cy, bw, bh]); const wc = rows.worst || '#475569';
    s.push(`<g data-id="${esc(id)}" class="hit"><line x1="${p[0]}" y1="${p[1]}" x2="${cx}" y2="${cy}" stroke="${wc}" stroke-width=".8" stroke-dasharray="2 2"/><rect x="${(cx - bw / 2).toFixed(1)}" y="${(cy - bh / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="3" fill="#f8fafc" fill-opacity=".96" stroke="${wc}" stroke-width="1.2" stroke-dasharray="4 2"/>${rows.map((t, i) => `<text x="${cx.toFixed(1)}" y="${(cy - bh / 2 + 10 + i * 11).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="${i === 0 ? 700 : 500}" fill="${t[1]}">${esc(t[0])}</text>`).join('')}</g>`);
  });
  // axes + notes
  const ox = minx + 70, oy = maxy - 60;
  [['E', proj([1, 0, 0])], ['N', proj([0, -1, 0])], ['Up', proj([0, 0, 1])]].forEach(([n, v]) => {
    s.push(`<line x1="${ox}" y1="${oy}" x2="${ox + v[0] * 46}" y2="${oy + v[1] * 46}" stroke="${INK}" stroke-width="1.5"/><text x="${ox + v[0] * 56 - 6}" y="${oy + v[1] * 56 + 4}" font-size="10" font-weight="bold">${n}</text>`);
  });
  if (flow) s.push(`<text id="flowClock" x="${minx + 140}" y="${miny + 30}" font-size="18" font-weight="bold" fill="#0b5fd6">Pumping 0 h 00 min</text>`);
  s.push(`<text x="${minx + 140}" y="${maxy - 52}" font-size="10" fill="#333">${esc(gridNote)}</text>`);
  s.push(`<text x="${minx + 140}" y="${maxy - 38}" font-size="10" fill="#333">Dashed brown = buried · solid = above ground. Drag to rotate, or use the Rotate/Tilt sliders. Turn directions are editable in the Item tab.</text>`);
  s.push(`<text x="${minx + 140}" y="${maxy - 24}" font-size="10" font-weight="bold" fill="${S.issued ? '#0a7a3b' : '#c00'}">${esc(stampMain())} - ISOMETRIC CHECK VIEW - ${esc(S.project.drawing_no)} Rev ${esc(S.project.revision)}${S.issued ? ' - ISSUED FOR REVIEW' : ''}</text>`);
  s.push('</svg>');
  return { svg: s.join('\n'), w: W, h: H };
}

/* ---------- sketch overlay (image pixel coordinates) ---------- */
function sketchOverlay(opts = {}) {
  const { selected = null, connectFrom = null, findings = [] } = opts;
  const s = [], c = id => { const e = E(id); return e && has(e.x) ? [e.x + e.w / 2, e.y + e.h / 2] : null; };
  const sev = {}; findings.forEach(f => { if (f.sev in SEV_COL) f.ids.forEach(t => { if (sev[t] !== 'ERROR') sev[t] = f.sev; }); });
  S.lines.forEach(l => {
    const a = c(l.from), b = c(l.to); if (!a || !b) return;
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    s.push(`<g data-id="${esc(l.id)}" class="hit"><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#2563eb" stroke-width="3" stroke-dasharray="8 5" opacity="${selected === l.id ? 1 : .75}"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="18"/><polygon points="-9,-6 9,0 -9,6" fill="#2563eb" transform="translate(${m[0]},${m[1]}) rotate(${ang})"/><text x="${m[0] + 6}" y="${m[1] - 8}" font-size="13" fill="#2563eb" font-weight="bold" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(l.id)}</text></g>`);
  });
  S.elements.forEach(e => {
    if (!has(e.x)) return;
    const conf = num(e.conf), unk = e.type === 'unknown', low = !unk && conf !== null && conf < 0.7 && !e.confirmed;
    const col = selected === e.id ? '#2563eb' : unk ? '#d62728' : low ? '#e69500' : '#1a9a52';
    s.push(`<g data-id="${esc(e.id)}" class="hit"><rect x="${e.x}" y="${e.y}" width="${e.w}" height="${e.h}" rx="4" fill="${col}" fill-opacity=".10" stroke="${col}" stroke-width="${selected === e.id || connectFrom === e.id ? 4 : 2.5}" ${unk ? 'stroke-dasharray="6 4"' : ''}/><text x="${e.x}" y="${e.y - 6}" font-size="14" font-weight="bold" fill="${col}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(e.id)}${low || unk ? ' ?' : ''}</text>${sev[e.id] ? `<circle cx="${e.x + e.w}" cy="${e.y}" r="7" fill="${SEV_COL[sev[e.id]]}"/>` : ''}</g>`);
  });
  return s.join('');
}
