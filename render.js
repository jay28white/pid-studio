/* Drawing: layouts, P&ID SVG, isometric SVG, sketch overlay. Drawings are always ink-on-white (engineering paper). */

const INK = '#111', PAPER = '#fff', GREY = '#555';
const STEP = 150;
const DIRS = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] };
const RADIUS = { pump: 18, check_valve: 14, control_valve: 16, isolation_valve: 16, flowmeter: 16, air_valve: 14, scour_valve: 18, terminal: 8 };
const SEV_COL = { ERROR: '#d62728', WARN: '#e69500' };

/* ---------- layouts ---------- */
function leadsTo(n, want, seen = new Set()) {
  if (seen.has(n)) return false; seen.add(n);
  const e = E(n); if (!e) return false;
  if (e.type === want) return true;
  return outs(n).some(l => leadsTo(l.to, want, seen));
}
function layoutAuto() {
  const pos = {}, dir = {};
  const place = (n, p, d) => {
    const e = E(n); if (!e || pos[n]) return;
    pos[n] = p; dir[n] = d;
    let nd = d;
    if (e.type === 'bend') nd = DIRS[e.turn] || (d[1] === 0 ? DIRS.down : DIRS.right);
    outs(n).forEach((l, i) => {
      let d2 = nd;
      if (e.type === 'tee' && i > 0) {
        let side = l.branch || (leadsTo(l.to, 'air_valve') ? 'up' : 'down');
        if (d[1] !== 0) side = side === 'down' ? 'right' : 'left';
        d2 = DIRS[side];
      }
      place(l.to, [p[0] + d2[0] * STEP, p[1] + d2[1] * STEP], d2);
    });
  };
  let row = 0;
  S.elements.forEach(e => { if (!ins(e.id).length) place(e.id, [0, row++ * STEP * 2], [1, 0]); });
  S.elements.forEach(e => { if (!pos[e.id]) place(e.id, [0, row++ * STEP * 2], [1, 0]); });
  return { pos, dir };
}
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
  const c = {}; els.forEach(e => c[e.id] = [e.x + e.w / 2, e.y + e.h / 2]);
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
  let extra = 0;
  const maxx = Math.max(...Object.values(pos).map(p => p[0]), 0), maxy = Math.max(...Object.values(pos).map(p => p[1]), 0);
  S.elements.filter(e => !pos[e.id]).forEach(e => { pos[e.id] = [maxx + STEP, maxy + (extra++) * STEP]; });
  const dir = {};
  const axis = (dx, dy) => Math.abs(dx) >= Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1];
  S.elements.forEach(e => {
    const o = outs(e.id)[0], i = ins(e.id)[0];
    if (o && pos[o.to]) dir[e.id] = axis(pos[o.to][0] - pos[e.id][0], pos[o.to][1] - pos[e.id][1]);
    else if (i && pos[i.from]) dir[e.id] = axis(pos[e.id][0] - pos[i.from][0], pos[e.id][1] - pos[i.from][1]);
    else dir[e.id] = [1, 0];
  });
  return { pos, dir };
}
function computeLayout(mode) {
  if (mode !== 'auto') { const l = layoutSketch(); if (l) return { ...l, mode: 'sketch' }; }
  return { ...layoutAuto(), mode: 'auto' };
}

/* ---------- watermark: this tool never produces a final model ---------- */
function stampMain() { return (S.project.stamp || '').trim() || 'DRAFT MODEL'; }
function stampSub() { const v = S.project.stamp_sub; return v === undefined ? 'NOT FINAL - NOT FOR CONSTRUCTION OR PROCUREMENT' : String(v).trim(); }
function watermark(cx, cy, W, H) {
  const fs = Math.max(60, Math.min(W, H) / Math.max(5.2, stampMain().length * 0.62)), sub = fs * 0.2;
  return `<g transform="translate(${cx},${cy}) rotate(-28)" pointer-events="none" font-family="Arial, Helvetica, sans-serif" text-anchor="middle" fill="#c62828" fill-opacity=".11">
    <text y="${fs * 0.3}" font-size="${fs}" font-weight="bold">${esc(stampMain())}</text>${stampSub() ? `<text y="${fs * 0.3 + sub * 1.6}" font-size="${sub}" font-weight="bold">${esc(stampSub())}</text>` : ''}</g>`;
}

/* ---------- symbols (flow along +x, centred at 0,0) ---------- */
function symbolSVG(t, sw = 2) {
  const k = `stroke="${INK}" stroke-width="${sw}" fill="${PAPER}"`, ln = (a, b, c, d) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}" ${k}/>`;
  switch (t) {
    case 'pump': return `<circle r="16" ${k}/><polygon points="-7,-9 -7,9 10,0" fill="${INK}"/>`;
    case 'check_valve': return ln(-12, -10, -12, 10) + `<polygon points="-8,-9 10,0 -8,9" ${k}/>`;
    case 'isolation_valve': return ln(-14, -10, -14, 10) + ln(14, -10, 14, 10) + `<polygon points="-14,-9 0,0 -14,9" ${k}/><polygon points="14,-9 0,0 14,9" ${k}/>`;
    case 'control_valve': return `<polygon points="-14,-9 0,0 -14,9" ${k}/><polygon points="14,-9 0,0 14,9" ${k}/>` + ln(0, 0, 0, -12) + `<path d="M-9 -12 A9 9 0 0 1 9 -12 Z" ${k}/>`;
    case 'flowmeter': return `<rect x="-16" y="-11" width="32" height="22" ${k}/><path d="M-9 0 q4 -8 9 0 t9 0" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
    case 'air_valve': return ln(-14, 0, 2, 0) + `<path d="M2 -11 A11 11 0 0 1 2 11 Z" ${k}/>`;
    case 'scour_valve': return `<polygon points="-16,-8 -4,0 -16,8" ${k}/><polygon points="8,-8 -4,0 8,8" ${k}/>` + ln(8, 0, 18, 0) + `<polygon points="12,-4 18,0 12,4" fill="${INK}"/>`;
    case 'terminal': return `<circle r="7" ${k}/><polygon points="-3,-4 4,0 -3,4" fill="${INK}"/>`;
    case 'tee': case 'bend': return `<circle r="3" fill="${INK}"/>`;
    case 'tank': return `<rect x="-30" y="-28" width="60" height="56" fill="#eef2fb" stroke="${INK}" stroke-width="${sw}"/>`;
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
  const b = [];
  if (has(e.body_material)) b.push(nice(e.body_material));
  if (has(e.pressure_class)) b.push('PN' + e.pressure_class);
  return [a.join(' '), b.join(' · ')];
}
function orthoRoute(a, b, da, db) {
  if (a[0] === b[0] || a[1] === b[1]) return [a, b];
  if (Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1])) { const mx = (a[0] + b[0]) / 2; return [a, [mx, a[1]], [mx, b[1]], b]; }
  const my = (a[1] + b[1]) / 2; return [a, [a[0], my], [b[0], my], b];
}

/* ---------- P&ID ---------- */
function renderPID(opts = {}) {
  const { mode = 'sketch', findings = [], selected = null, dots = true, forExport = false } = opts;
  const lay = computeLayout(mode), pos = lay.pos, dir = lay.dir;
  const ids = Object.keys(pos);
  const xs = ids.map(i => pos[i][0]), ys = ids.map(i => pos[i][1]);
  const minx = Math.min(...xs, 0) - 130, maxx = Math.max(...xs, 0) + 130, miny = Math.min(...ys, 0) - 150, maxy = Math.max(...ys, 0) + 190;
  const used = [...new Set(S.elements.map(e => e.type))];
  const footer = 190 + Math.ceil(used.length / 3) * 26;
  const W = Math.max(maxx - minx, 820), H = maxy - miny + footer;
  const s = [];
  s.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minx} ${miny} ${W} ${H}" width="${W}" height="${H}" font-family="Arial, Helvetica, sans-serif">`);
  s.push(`<rect x="${minx}" y="${miny}" width="${W}" height="${H}" fill="${PAPER}"/>`);
  s.push(`<rect x="${minx + 6}" y="${miny + 6}" width="${W - 12}" height="${H - 12}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
  s.push(watermark(minx + W / 2, miny + H / 2, W, H));
  // severity map
  const sev = {};
  findings.forEach(f => { if (f.sev in SEV_COL) f.ids.forEach(t => { if (sev[t] !== 'ERROR') sev[t] = f.sev; }); });
  // lines
  S.lines.forEach(l => {
    const a = E(l.from), b = E(l.to); if (!a || !b || !pos[a.id] || !pos[b.id]) return;
    const pa = portOf(a, pos[a.id], dir[a.id], pos[b.id]), pb = portOf(b, pos[b.id], dir[b.id], pos[a.id]);
    const pts = orthoRoute(pa, pb);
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
    const vert = Math.abs(p1[1] - p0[1]) > Math.abs(p1[0] - p0[0]);
    const spec = `${l.id}  ${has(dn) ? 'DN' + dn : 'DN?'} ${has(mat) ? mat : 'material?'} ${has(pn) ? 'PN' + pn : ''}`.trim();
    const t2 = [lget(l, 'installation') ? nice(lget(l, 'installation')) : '', has(lget(l, 'flow_ls')) ? lget(l, 'flow_ls') + ' L/s' : ''].filter(Boolean).join(' · ');
    const tx = vert ? mid[0] + 10 : mid[0], ty = vert ? mid[1] - 2 : mid[1] - 20, an = vert ? 'start' : 'middle';
    s.push(`<text x="${tx}" y="${ty}" font-size="10" text-anchor="${an}" fill="${sx ? SEV_COL.WARN : INK}" font-weight="bold">${esc(spec)}</text>`);
    if (t2) s.push(`<text x="${tx}" y="${ty + 11}" font-size="9" text-anchor="${an}" fill="${GREY}">${esc(t2)}</text>`);
    if (selected === l.id) s.push(`<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="#f59e0b" stroke-width="10" opacity=".5" class="sel-pulse"/>`);
    s.push('</g>');
  });
  // elements
  let callout = null;
  S.elements.forEach(e => {
    const p = pos[e.id], d = dir[e.id]; if (!p) return;
    const t = tdef(e), ang = Math.atan2(d[1], d[0]) * 180 / Math.PI;
    s.push(`<g data-id="${esc(e.id)}" class="hit"><title>${esc(e.id)}: ${esc(descOf(e))}</title>`);
    if (selected === e.id) { s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="58" fill="#facc15" fill-opacity=".28" stroke="#f59e0b" stroke-width="3" class="sel-pulse"/><rect x="${p[0] - 44}" y="${p[1] - 40}" width="88" height="80" rx="6" fill="#2563eb" opacity=".12" stroke="#2563eb" stroke-dasharray="4 3"/>`); callout = { x: p[0], y: p[1] - 70, text: `${e.id}: ${descOf(e)}` }; }
    const rot = t.rot !== false && e.type !== 'tank';
    s.push(`<g transform="translate(${p[0]},${p[1]})${rot ? ` rotate(${ang})` : ''}">${symbolSVG(TYPES[e.type] ? e.type : 'custom')}</g>`);
    const [i1, i2] = elInfo(e);
    let tx, ty, an;
    if (e.type === 'tee' || e.type === 'bend') { tx = p[0] + 8; ty = p[1] + 22; an = 'start'; }
    else if (d[1] !== 0 && e.type !== 'tank') { tx = p[0] + 28; ty = p[1] - 4; an = 'start'; }
    else { tx = p[0]; ty = p[1] + (e.type === 'tank' ? 46 : 38); an = 'middle'; }
    s.push(`<text x="${tx}" y="${ty}" font-size="11" font-weight="bold" text-anchor="${an}" fill="${INK}">${esc(e.id)}</text>`);
    if (i1) s.push(`<text x="${tx}" y="${ty + 11}" font-size="9" text-anchor="${an}" fill="#333">${esc(i1)}</text>`);
    if (i2) s.push(`<text x="${tx}" y="${ty + 21}" font-size="9" text-anchor="${an}" fill="${GREY}">${esc(i2)}</text>`);
    if (e.type === 'flowmeter') {
      const off = d[1] !== 0 ? [56, 0] : [0, -58], bp = [p[0] + off[0], p[1] + off[1]];
      s.push(`<line x1="${p[0]}" y1="${p[1] + (d[1] !== 0 ? 0 : -11)}" x2="${bp[0] + (d[1] !== 0 ? -14 : 0)}" y2="${bp[1] + (d[1] !== 0 ? 0 : 14)}" stroke="${INK}" stroke-dasharray="3 3"/>`);
      s.push(`<circle cx="${bp[0]}" cy="${bp[1]}" r="14" fill="${PAPER}" stroke="${INK}" stroke-width="1.5"/><line x1="${bp[0] - 14}" y1="${bp[1]}" x2="${bp[0] + 14}" y2="${bp[1]}" stroke="${INK}"/>`);
      s.push(`<text x="${bp[0]}" y="${bp[1] - 3}" font-size="8" text-anchor="middle" fill="${INK}">FT</text><text x="${bp[0]}" y="${bp[1] + 9}" font-size="8" text-anchor="middle" fill="${INK}">${esc(e.id.split('-')[1] || '')}</text>`);
    }
    if (e.type === 'pump' || e.type === 'tank') {
      const rows = e.type === 'pump'
        ? [has(e.duty_flow_ls) ? `Q ${e.duty_flow_ls} L/s` : 'Q ?', has(e.duty_head_m) ? `H ${e.duty_head_m} m` : 'H ?', has(e.drive) ? nice(e.drive) : '', has(e.casing_material) ? nice(e.casing_material) : '', has(e.vendor) ? e.vendor : '']
        : [has(e.volume_kl) ? `${e.volume_kl} kL` : 'volume ?', has(e.tank_material) ? nice(e.tank_material) : ''];
      const rr = rows.filter(Boolean), bx = p[0] - 46, by = p[1] + (e.type === 'tank' ? 58 : 50);
      s.push(`<rect x="${bx}" y="${by}" width="92" height="${rr.length * 11 + 6}" fill="${PAPER}" stroke="${GREY}" stroke-width=".8"/>`);
      rr.forEach((r, i) => s.push(`<text x="${bx + 4}" y="${by + 12 + i * 11}" font-size="8.5" fill="#222">${esc(r)}</text>`));
    }
    if (dots && sev[e.id]) s.push(`<circle cx="${p[0] - 24}" cy="${p[1] - 26}" r="6" fill="${SEV_COL[sev[e.id]]}"/>`);
    s.push(`<rect x="${p[0] - 28}" y="${p[1] - 30}" width="56" height="60" fill="transparent"/>`);
    s.push('</g>');
  });
  if (callout) { const tx = callout.text.length > 58 ? callout.text.slice(0, 57) + '…' : callout.text, w = tx.length * 5.6 + 16;
    s.push(`<g pointer-events="none"><rect x="${callout.x - w / 2}" y="${callout.y - 14}" width="${w}" height="20" rx="4" fill="#fef3c7" stroke="#f59e0b" stroke-width="1.5"/><text x="${callout.x}" y="${callout.y}" font-size="10.5" font-weight="bold" text-anchor="middle" fill="#7c2d12">${esc(tx)}</text></g>`); }
  // legend, notes, title block
  const ly = maxy + 8;
  s.push(`<text x="${minx + 20}" y="${ly + 4}" font-size="10" font-weight="bold">LEGEND</text>`);
  used.forEach((t, i) => {
    const col = i % 3, row = Math.floor(i / 3), x = minx + 40 + col * 190, y = ly + 26 + row * 26;
    s.push(`<g transform="translate(${x},${y}) scale(${t === 'tank' ? .35 : .8})">${symbolSVG(TYPES[t] ? t : 'custom')}</g><text x="${x + 24}" y="${y + 4}" font-size="9">${esc(tdef(t).name)}</text>`);
  });
  const P = S.project, fluids = Object.values(S.fluids).map(f => { const r = { ...(REF.fluidPresets[f.preset] || {}), ...f }; return `${r.name || f.preset}${r.salinity ? ' (' + r.salinity + ')' : ''}${has(f.temp_c) ? ', ' + f.temp_c + ' °C' : ''}`; });
  const notes = ['NOTES', ...(fluids.length ? fluids.map((f, i) => `${i + 1}. Fluid: ${f}`) : ['1. Fluid not defined']), `${fluids.length + 1}. Design ambient ${REF.climate.ambientMin}–${REF.climate.ambientMax} °C (WA). Sizes in DN (mm).`, `${fluids.length + 2}. Dashed pipe = buried. Dots = open review findings.`];
  const nx = minx + W - 360, ny = maxy - 110;
  s.push(`<rect x="${nx}" y="${ny}" width="340" height="${notes.length * 12 + 10}" fill="none" stroke="${GREY}" stroke-width=".8"/>`);
  notes.forEach((n, i) => s.push(`<text x="${nx + 6}" y="${ny + 14 + i * 12}" font-size="9" ${i === 0 ? 'font-weight="bold"' : ''}>${esc(n)}</text>`));
  const tx = minx + W - 360, ty = maxy + 28;
  s.push(`<rect x="${tx}" y="${ty}" width="340" height="86" fill="${PAPER}" stroke="${INK}" stroke-width="1.2"/>`);
  s.push(`<text x="${tx + 8}" y="${ty + 18}" font-size="13" font-weight="bold">${esc(P.name)}</text>`);
  s.push(`<text x="${tx + 8}" y="${ty + 35}" font-size="10">${esc(P.drawing_no)}   Rev ${esc(P.revision)}   ${esc(P.site)}</text>`);
  s.push(`<text x="${tx + 8}" y="${ty + 52}" font-size="10">PIPING AND INSTRUMENTATION DIAGRAM</text>`);
  s.push(`<text x="${tx + 8}" y="${ty + 72}" font-size="10" font-weight="bold" fill="${S.issued ? '#0a7a3b' : '#c00'}">${esc(stampMain())}${S.issued ? ' - ISSUED FOR REVIEW' : ''} - NOT FOR CONSTRUCTION${S.example ? ' - EXAMPLE' : ''}</text>`);
  s.push('</svg>');
  return { svg: s.join('\n'), w: W, h: H, mode: lay.mode };
}

/* ---------- Isometric ---------- */
const D3 = { E: [1, 0, 0], W: [-1, 0, 0], N: [0, -1, 0], S: [0, 1, 0], U: [0, 0, 1], D: [0, 0, -1] };
// View angles: yaw 0-360 about the vertical axis, pitch 0 (elevation) to 90 (plan). Default = true isometric.
const ISO = { yaw: 45, pitch: 35.264 }, ISO_K = 1.2247;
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
      else if (e.type === 'tee' && i > 0) d2 = D3[l.branch3] || (leadsTo(l.to, 'air_valve') ? D3.U : D3.D);
      const L = lenFn(l);
      place(l.to, [p[0] + d2[0] * L, p[1] + d2[1] * L, p[2] + d2[2] * L], d2);
    });
  };
  let k = 0;
  S.elements.forEach(e => { if (!ins(e.id).length) place(e.id, [0, k++ * 260, 0], D3.E); });
  S.elements.forEach(e => { if (!pos[e.id]) place(e.id, [0, k++ * 260, 0], D3.E); });
  return { pos, dir };
}

function renderIso(opts = {}) {
  const { scaleMode = 'schematic', findings = [], selected = null } = opts;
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
  const { pos, dir } = layout3D(lenFn);
  const ids = Object.keys(pos);
  if (!ids.length) return { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80"></svg>', w: 300, h: 80 };
  const cx = ids.reduce((a, i) => a + pos[i][0], 0) / ids.length, cy = ids.reduce((a, i) => a + pos[i][1], 0) / ids.length, cz = ids.reduce((a, i) => a + pos[i][2], 0) / ids.length;
  ids.forEach(i => { pos[i] = [pos[i][0] - cx, pos[i][1] - cy, pos[i][2] - cz]; });
  const gz = -cz;                                   // ground plane height after centring
  const pr = {}; ids.forEach(i => pr[i] = proj(pos[i]));
  const Rxy = Math.max(...ids.map(i => Math.hypot(pos[i][0], pos[i][1]))), Zr = Math.max(...ids.map(i => Math.abs(pos[i][2]))) + 100;
  const tr = ISO.pitch * Math.PI / 180;
  const halfW = Math.max(340, ISO_K * Rxy + 130), halfH = Math.max(200, ISO_K * (Rxy * Math.sin(tr) + Zr * Math.cos(tr)) + 150);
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
  // pipes sorted back to front
  const segs = S.lines.filter(l => pos[l.from] && pos[l.to]).map(l => ({ l, depth: (depthOf(pos[l.from]) + depthOf(pos[l.to])) / 2 })).sort((a, b) => a.depth - b.depth);
  segs.forEach(({ l }) => {
    const a = pr[l.from], b = pr[l.to], dn = num(lget(l, 'dn')) || 100, w = 2.5 + dn / 55, inst = lget(l, 'installation');
    const col = inst === 'buried' ? '#8a5a2b' : inst === 'submerged' ? '#2c6fb5' : inst === 'in_structure' ? '#7a7a7a' : INK;
    const dash = inst === 'buried' ? 'stroke-dasharray="9 5"' : '';
    s.push(`<g data-id="${esc(l.id)}" class="hit"><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col}" stroke-width="${w + 2}" stroke-linecap="round" ${dash}/>`);
    s.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${inst === 'buried' ? '#d9b88f' : '#c9d3e6'}" stroke-width="${Math.max(1, w - 1.5)}" stroke-linecap="round" ${dash}/>`);
    if (selected === l.id) s.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#2563eb" stroke-width="${w + 8}" opacity=".3"/>`);
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ang = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 40) s.push(`<polygon points="-6,-4 6,0 -6,4" fill="${INK}" transform="translate(${m[0]},${m[1]}) rotate(${ang})"/>`);
    const lab = `${l.id} · ${has(lget(l, 'dn')) ? 'DN' + lget(l, 'dn') : 'DN?'}${has(lget(l, 'length_m')) ? ' · ' + lget(l, 'length_m') + ' m' : ''}`;
    s.push(`<text x="${m[0] + 8}" y="${m[1] - 9}" font-size="9" fill="#222" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(lab)}</text>`);
    s.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="transparent" stroke-width="16"/></g>`);
  });
  // components sorted back to front
  const order = [...ids].sort((p, q) => depthOf(pos[p]) - depthOf(pos[q]) || pos[p][2] - pos[q][2]);
  order.forEach(id => {
    const e = E(id), p = pr[id], d = dir[id], dp = proj(d), vertical = Math.abs(d[2]) > 0;
    const ang = Math.atan2(dp[1], dp[0]) * 180 / Math.PI;
    s.push(`<g data-id="${esc(id)}" class="hit"><title>${esc(id)}: ${esc(descOf(e))}</title>`);
    if (selected === id) s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="46" fill="#facc15" fill-opacity=".3" stroke="#f59e0b" stroke-width="3" class="sel-pulse"/>`);
    const t = e.type;
    if (t === 'tank') {
      s.push(`<ellipse cx="${p[0]}" cy="${p[1] + 34}" rx="44" ry="17" fill="#c9d6ef" stroke="${INK}" stroke-width="1.5"/><rect x="${p[0] - 44}" y="${p[1] - 34}" width="88" height="68" fill="#dbe5f7" stroke="none"/><line x1="${p[0] - 44}" y1="${p[1] - 34}" x2="${p[0] - 44}" y2="${p[1] + 34}" stroke="${INK}" stroke-width="1.5"/><line x1="${p[0] + 44}" y1="${p[1] - 34}" x2="${p[0] + 44}" y2="${p[1] + 34}" stroke="${INK}" stroke-width="1.5"/><path d="M${p[0] - 44} ${p[1] + 34} A44 17 0 0 0 ${p[0] + 44} ${p[1] + 34}" fill="#dbe5f7" stroke="${INK}" stroke-width="1.5"/><ellipse cx="${p[0]}" cy="${p[1] - 34}" rx="44" ry="17" fill="#eef3fc" stroke="${INK}" stroke-width="1.5"/>`);
    } else if (t === 'pump') {
      if (e.subtype === 'bore') s.push(`<rect x="${p[0] - 12}" y="${p[1]}" width="24" height="90" fill="#f3efe6" stroke="#8a5a2b" stroke-dasharray="4 3"/><ellipse cx="${p[0]}" cy="${p[1] + 90}" rx="12" ry="5" fill="#f3efe6" stroke="#8a5a2b" stroke-dasharray="4 3"/>`);
      s.push(`<polygon points="${p[0] - 26},${p[1] - 6} ${p[0]},${p[1] + 8} ${p[0]},${p[1] + 26} ${p[0] - 26},${p[1] + 12}" fill="#9fb0cf" stroke="${INK}"/><polygon points="${p[0] + 26},${p[1] - 6} ${p[0]},${p[1] + 8} ${p[0]},${p[1] + 26} ${p[0] + 26},${p[1] + 12}" fill="#7f92b6" stroke="${INK}"/><polygon points="${p[0]},${p[1] - 20} ${p[0] + 26},${p[1] - 6} ${p[0]},${p[1] + 8} ${p[0] - 26},${p[1] - 6}" fill="#cdd8ee" stroke="${INK}"/><ellipse cx="${p[0]}" cy="${p[1] - 28}" rx="11" ry="5" fill="#e6ecf8" stroke="${INK}"/><rect x="${p[0] - 11}" y="${p[1] - 28}" width="22" height="14" fill="#e6ecf8" stroke="none"/><line x1="${p[0] - 11}" y1="${p[1] - 28}" x2="${p[0] - 11}" y2="${p[1] - 14}" stroke="${INK}"/><line x1="${p[0] + 11}" y1="${p[1] - 28}" x2="${p[0] + 11}" y2="${p[1] - 14}" stroke="${INK}"/>`);
    } else if (t === 'tee' || t === 'bend') {
      s.push(`<circle cx="${p[0]}" cy="${p[1]}" r="${t === 'tee' ? 5 : 4}" fill="${INK}"/>`);
    } else {
      const stem = vertical ? [14, 0] : [0, -22];
      if (['isolation_valve', 'control_valve', 'check_valve', 'scour_valve'].includes(t)) {
        s.push(`<line x1="${p[0]}" y1="${p[1]}" x2="${p[0] + stem[0]}" y2="${p[1] + stem[1]}" stroke="${INK}" stroke-width="2"/>`);
        if (t === 'control_valve') s.push(`<path d="M${p[0] + stem[0] - 10} ${p[1] + stem[1]} A10 10 0 0 1 ${p[0] + stem[0] + 10} ${p[1] + stem[1]} Z" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`);
        else if (t !== 'check_valve') s.push(`<ellipse cx="${p[0] + stem[0]}" cy="${p[1] + stem[1] - (vertical ? 0 : 2)}" rx="${vertical ? 3 : 10}" ry="${vertical ? 10 : 3.5}" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`);
      }
      s.push(`<g transform="translate(${p[0]},${p[1]}) rotate(${ang}) scale(1.15)">${symbolSVG(TYPES[t] ? t : 'custom', 1.8)}</g>`);
      if (t === 'flowmeter') s.push(`<text x="${p[0]}" y="${p[1] - 26}" font-size="8" text-anchor="middle" stroke="#fff" stroke-width="3" paint-order="stroke">FT</text>`);
    }
    const info = elInfo(e)[0];
    s.push(`<text x="${p[0] + 14}" y="${p[1] + (t === 'tank' || t === 'pump' ? 62 : 26)}" font-size="10.5" font-weight="bold" fill="${INK}" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(id)}</text>`);
    if (info) s.push(`<text x="${p[0] + 14}" y="${p[1] + (t === 'tank' || t === 'pump' ? 74 : 38)}" font-size="8.5" fill="#333" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(info)}</text>`);
    if (sev[id]) s.push(`<circle cx="${p[0] - 18}" cy="${p[1] - 22}" r="6" fill="${SEV_COL[sev[id]]}"/>`);
    s.push('</g>');
  });
  // axes + notes
  const ox = minx + 70, oy = maxy - 60;
  [['E', proj([1, 0, 0])], ['N', proj([0, -1, 0])], ['Up', proj([0, 0, 1])]].forEach(([n, v]) => {
    s.push(`<line x1="${ox}" y1="${oy}" x2="${ox + v[0] * 46}" y2="${oy + v[1] * 46}" stroke="${INK}" stroke-width="1.5"/><text x="${ox + v[0] * 56 - 6}" y="${oy + v[1] * 56 + 4}" font-size="10" font-weight="bold">${n}</text>`);
  });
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
