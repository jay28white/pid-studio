/* Spool drawings from the P&ID. Pipe lengths come from the line data; component lengths, flanges and masses come from a catalogue.
   THE BUILT-IN CATALOGUE IS A STARTER (typical EN 1092-1 / EN 558 / ISO 13359 values). This tool cannot read a supplier's website or PDF:
   import the supplier's data as CSV (Spools tab > Import catalogue) and the spool sheets use it instead; every item still on starter data is flagged. */

const FLG = {   // EN 1092-1, bolt circle dims in mm: [OD, PCD, bolts, M-size, hole, thickness]
  10: { 50: [165, 125, 4, 16, 18, 18], 80: [200, 160, 8, 16, 18, 20], 100: [220, 180, 8, 16, 18, 20], 150: [285, 240, 8, 20, 22, 22], 200: [340, 295, 8, 20, 22, 24], 250: [395, 350, 12, 20, 22, 26], 300: [445, 400, 12, 20, 22, 26], 350: [505, 460, 16, 20, 22, 26], 400: [565, 515, 16, 24, 26, 26] },
  16: { 50: [165, 125, 4, 16, 18, 18], 80: [200, 160, 8, 16, 18, 20], 100: [220, 180, 8, 16, 18, 20], 150: [285, 240, 8, 20, 22, 22], 200: [340, 295, 12, 20, 22, 24], 250: [405, 355, 12, 24, 26, 26], 300: [460, 410, 12, 24, 26, 28], 350: [520, 470, 16, 24, 26, 30], 400: [580, 525, 16, 27, 30, 32] },
};
const FTF = {   // face-to-face lengths (mm) by DN
  gate:      { 50: 178, 80: 203, 100: 229, 150: 267, 200: 292, 250: 330, 300: 356, 350: 381, 400: 406 },     // EN 558 series 14
  butterfly: { 50: 43, 80: 46, 100: 52, 150: 56, 200: 60, 250: 68, 300: 78, 350: 78, 400: 102 },             // wafer/lug series 20
  check:     { 50: 60, 80: 64, 100: 64, 150: 76, 200: 89, 250: 114, 300: 114, 350: 127, 400: 140 },          // dual-plate wafer (API 594 short)
  control:   { 50: 230, 80: 310, 100: 350, 150: 480, 200: 600, 250: 730, 300: 850, 350: 980, 400: 1100 },    // EN 558 series 1
  meter:     { 50: 200, 80: 200, 100: 250, 150: 300, 200: 350, 250: 450, 300: 500, 350: 550, 400: 600 },     // ISO 13359 electromagnetic
};
const RHO_M = { pe: 950, pvc: 1400, grp: 1850, steel: 7850, di: 7100, ss: 8000 };
const SP = { maxLen: 6, tail: 500, fold: 2000, weld: 10, view: null, sel: null };

function nearestDN(tab, dn) { const ks = Object.keys(tab).map(Number).sort((a, b) => a - b); return ks.find(k => k >= dn) ?? ks[ks.length - 1]; }
function catRows() { return Array.isArray(S.catalogue) ? S.catalogue : []; }
function catMatch(item, dn, pn, style) {
  return catRows().find(r => r.item === item && +r.dn === +dn && (!r.pn || +r.pn === +pn) && (!r.style || !style || r.style === style));
}
/* returns {ftf, src, ref} for an element */
function ftfOf(e, dn, pn) {
  const t = e.type, style = e.style;
  if (!['isolation_valve', 'control_valve', 'check_valve', 'flowmeter', 'scour_valve'].includes(t)) return { ftf: 0, src: 'n/a' };
  if (t === 'control_valve' && typeof vcvFtf === 'function') { const v = vcvFtf(e, dn); if (v && !(catMatch(t, dn, pn, style) || {}).ftf_mm) return v; }
  const r = catMatch(t, dn, pn, style); if (r && num(r.ftf_mm)) return { ftf: +r.ftf_mm, src: 'catalogue', ref: [r.supplier, r.part_no].filter(Boolean).join(' '), mass: num(r.mass_kg) };
  let tab = t === 'check_valve' ? FTF.check : t === 'control_valve' ? FTF.control : t === 'flowmeter' ? FTF.meter : (style === 'butterfly' || style === 'knife_gate') ? FTF.butterfly : FTF.gate;
  return { ftf: tab[nearestDN(tab, dn)], src: 'starter' };
}
function flangeOf(dn, pn) {
  const r = catMatch('flange', dn, pn); if (r && num(r.flange_od_mm)) return { od: +r.flange_od_mm, pcd: +r.pcd_mm, n: +r.bolt_count, m: +r.bolt_size, thk: +r.flange_thk_mm, stub: num(r.stub_len_mm), src: 'catalogue', ref: [r.supplier, r.part_no].filter(Boolean).join(' ') };
  const t = pn <= 10 ? FLG[10] : pn <= 16 ? FLG[16] : null; if (!t) return { src: 'missing', od: 0, pcd: 0, n: 0, m: 0, thk: 20 };
  const k = nearestDN(t, dn), v = t[k];
  return { od: v[0], pcd: v[1], n: v[2], m: v[3], hole: v[4], thk: v[5], src: 'starter', dnUsed: k };
}
function pipeCat(l) {
  const g = pipeGeom(l), r = catMatch('pipe', g.dn, g.pn, null);
  const ODmm = r && num(r.od_mm) ? +r.od_mm : g.OD * 1000, e = r && num(r.wall_mm) ? +r.wall_mm : g.e * 1000;
  const mass = r && num(r.mass_kg_m) ? +r.mass_kg_m : Math.PI * (ODmm - e) / 1000 * e / 1000 * (RHO_M[g.fam] || 1000);
  return { ...g, ODmm, emm: e, massPerM: mass, src: r ? 'catalogue' : 'starter', ref: r ? [r.supplier, r.part_no].filter(Boolean).join(' ') : '' };
}
const jointName = fam => fam === 'pe' || fam === 'pvc' ? 'stub flange + backing ring' : fam === 'grp' ? 'GRP flange' : fam === 'di' ? 'flanged (DI)' : fam === 'ss' ? 'weld-neck flange (stainless)' : 'weld-neck flange';
function collarOf(pc, fl) {                    // length of the flange assembly that eats into the pipe (mm)
  if (pc.fam === 'pe' || pc.fam === 'pvc') return fl.stub ?? Math.round(pc.ODmm * .75 / 10) * 10;
  return Math.round((fl.thk || 20) + 25);
}

function spoolBuild(o = {}) {
  const maxLen = (o.maxLen ?? SP.maxLen) * 1000, TAIL = SP.tail, FOLD = SP.fold, W = SP.weld;
  const lay = layout3D(l => (num(lget(l, 'length_m')) || 1) * 1000), pos = lay.pos;
  const isComp = e => !['tee', 'bend', 'custom', 'unknown'].includes(e.type);
  const spools = [], gaps = [], notes = [];
  const gap = (what, why) => { if (!gaps.some(g => g.what === what)) gaps.push({ what, why }); };
  const dnOf = l => num(lget(l, 'dn')) || 100, pnOf = l => num(lget(l, 'pressure_class')) || 16;
  const endInfo = (e, l, atEnd) => {
    if (!isComp(e)) return { kind: 'fit', ded: TAIL, label: e.id, e };
    const f = ftfOf(e, dnOf(l), pnOf(l)), inline = ins(e.id).length + outs(e.id).length >= 2 || e.type === 'scour_valve' && false;
    if (f.src === 'starter') gap(`${e.id} (${tdef(e).name}${e.style ? ', ' + nice(e.style) : ''}) face-to-face ${f.ftf} mm`, 'starter value, use the supplier data sheet');
    if (['tank', 'terminal', 'pump', 'air_valve'].includes(e.type)) { if (e.type === 'pump') gap(`${e.id} pump nozzle positions`, 'take from the pump general arrangement'); return { kind: 'comp', ded: 0, label: e.id, e, ftf: 0, flanged: e.type !== 'terminal' }; }
    return { kind: 'comp', ded: f.ftf / 2, label: e.id, e, ftf: f.ftf, src: f.src, ref: f.ref, flanged: true };
  };
  const used = new Set(), mk = (s) => { s.id = 'SP-' + String(spools.length + 1).padStart(3, '0'); spools.push(s); return s; };
  const vec = (a, b) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = Math.hypot(...d) || 1; return [d[0] / n, d[1] / n, d[2] / n]; };
  const flangeInfo = (pc, dn, pn) => { const fl = flangeOf(dn, pn); if (fl.src === 'starter') gap(`Flange DN${dn} PN${pn} (EN 1092-1 starter dimensions)`, 'confirm drilling with the supplier (AS 4087 / AS 2129 / ISO)'); if (fl.src === 'missing') gap(`Flange DN${dn} PN${pn}`, 'PN above the starter table: import supplier data'); return fl; };
  // --- fitting spools (tees, bends) with tails, folding short component stubs (e.g. tee to air valve) ---
  S.elements.filter(e => !isComp(e)).forEach(F => {
    const att = S.lines.filter(l => l.from === F.id || l.to === F.id); if (!att.length) return;
    const l0 = att[0], pc = pipeCat(l0), dn = dnOf(l0), pn = pnOf(l0), fl = flangeInfo(pc, dn, pn), legs = [], ends = [];
    att.forEach(l => {
      const other = E(l.from === F.id ? l.to : l.from); if (!other) return;
      const L = (num(lget(l, 'length_m')) || 1) * 1000, oi = endInfo(other, l);
      if (oi.kind === 'comp' && L <= FOLD) { used.add(l.id); const len = Math.max(50, L - oi.ded); legs.push({ line: l.id, to: other.id, len, d: vec(pos[F.id], pos[other.id]), end: 'flange', comp: oi }); ends.push({ at: other.id, kind: 'flange', desc: `${jointName(pc.fam)} to ${other.id}`, comp: oi }); }
      else { legs.push({ line: l.id, to: other.id, len: TAIL, d: vec(pos[F.id], pos[other.id]), end: 'weld' }); ends.push({ at: other.id, kind: 'weld', desc: `butt weld to ${l.id}` }); }
    });
    const flN = ends.filter(x => x.kind === 'flange').length, mass = legs.reduce((s, x) => s + x.len / 1000 * pc.massPerM, 0);
    mk({ kind: 'fitting', ftype: F.type, fid: F.id, label: `${tdef(F).name} ${F.id}`, lines: legs.map(x => x.line), elems: [F.id, ...legs.map(x => x.to)], dn, mat: pc.mat, pn, fam: pc.fam, inst: lget(l0, 'installation'), legs, ends, flanges: flN, fl, pc, mass, cut: null, f2f: Math.max(...legs.map(x => x.len)), pieces: 1, welds: legs.filter(x => x.end === 'weld').length });
  });
  // --- pipe spools: every line not folded into a fitting spool ---
  S.lines.forEach(l => {
    if (used.has(l.id)) return; const A = E(l.from), B = E(l.to); if (!A || !B) return;
    const pc = pipeCat(l), dn = dnOf(l), pn = pnOf(l), L = (num(lget(l, 'length_m')) || 1) * 1000, ea = endInfo(A, l), eb = endInfo(B, l), fl = flangeInfo(pc, dn, pn);
    const f2f = L - ea.ded - eb.ded;
    if (f2f <= 0) notes.push(`${l.id}: length ${(L / 1000).toFixed(2)} m is shorter than the components it joins (${A.id}, ${B.id}). Check lengths.`);
    const n = Math.max(1, Math.ceil(Math.max(f2f, 1) / maxLen)), piece = Math.max(f2f, 1) / n, col = collarOf(pc, fl);
    const a3 = pos[A.id], b3 = pos[B.id], u = vec(a3, b3);
    for (let k = 0; k < n; k++) {
      const first = k === 0, last = k === n - 1, aF = first ? ea.flanged : false, bF = last ? eb.flanged : false;
      const cut = piece - (aF ? col : W) - (bF ? col : W) + (first && ea.kind === 'fit' ? 0 : 0);
      const flN = (aF ? 1 : 0) + (bF ? 1 : 0), ends = [
        { at: first ? A.id : `joint ${k}`, kind: aF ? 'flange' : 'weld', desc: first ? (aF ? `${jointName(pc.fam)} to ${A.id}` : ea.kind === 'fit' ? `butt weld to ${A.id} tail` : `to ${A.id}`) : 'field butt weld', comp: first ? ea : null },
        { at: last ? B.id : `joint ${k + 1}`, kind: bF ? 'flange' : 'weld', desc: last ? (bF ? `${jointName(pc.fam)} to ${B.id}` : eb.kind === 'fit' ? `butt weld to ${B.id} tail` : `to ${B.id}`) : 'field butt weld', comp: last ? eb : null }];
      mk({ kind: 'pipe', label: `${l.id}  ${A.id} → ${B.id}${n > 1 ? `  (${k + 1}/${n})` : ''}`, lines: [l.id], elems: [A.id, B.id], dn, mat: pc.mat, pn, fam: pc.fam, inst: lget(l, 'installation'), f2f: piece, cut: Math.max(0, cut), ends, flanges: flN, fl, pc, mass: Math.max(0, cut) / 1000 * pc.massPerM, pieces: n, welds: ends.filter(x => x.kind === 'weld').length, a3, b3, u, startOff: ea.ded + k * piece, ea, eb, first, last });
    }
  });
  // order by flow order (first line index) so numbering reads along the line
  const lineIdx = id => S.lines.findIndex(l => l.id === id);
  spools.sort((a, b) => Math.min(...a.lines.map(lineIdx)) - Math.min(...b.lines.map(lineIdx)) || (a.kind === 'fitting' ? 1 : 0) - (b.kind === 'fitting' ? 1 : 0));
  spools.forEach((s, i) => s.id = 'SP-' + String(i + 1).padStart(3, '0'));
  // bill of materials
  const bom = { pipe: {}, flange: {}, valves: [], fittings: {} };
  spools.forEach(s => {
    const kp = `${s.mat}|DN${s.dn}|PN${s.pn}`; const p = bom.pipe[kp] || (bom.pipe[kp] = { mat: s.mat, dn: s.dn, pn: s.pn, len: 0, mass: 0, od: s.pc.ODmm, emm: s.pc.emm, src: s.pc.src });
    p.len += s.kind === 'pipe' ? s.cut : s.legs.reduce((t, x) => t + x.len, 0); p.mass += s.mass;
    if (s.fam !== undefined && s.flanges) { const kf = `DN${s.dn}|PN${s.pn}|${jointName(s.fam)}`; const f = bom.flange[kf] || (bom.flange[kf] = { dn: s.dn, pn: s.pn, type: jointName(s.fam), n: 0, fl: s.fl }); f.n += s.flanges; }
    if (s.kind === 'fitting') { const kf = `${tdef({ type: s.ftype }).name} DN${s.dn} ${s.mat}`; bom.fittings[kf] = (bom.fittings[kf] || 0) + 1; }
  });
  S.elements.filter(e => isComp(e) && !['tank', 'terminal', 'pump'].includes(e.type)).forEach(e => {
    const l = S.lines.find(x => x.from === e.id || x.to === e.id), dn = num(e.dn) || (l ? dnOf(l) : 100), pn = num(e.pressure_class) || (l ? pnOf(l) : 16), f = ftfOf(e, dn, pn);
    bom.valves.push({ id: e.id, type: tdef(e).name, style: e.style ?? e.meter_type ?? '', dn, pn, ftf: f.ftf, src: f.src, ref: f.ref ?? '', vendor: e.vendor ?? '', model: e.model ?? '', body: e.body_material ?? '' });
  });
  const secs = secList().map(sectionBuild);
  secs.forEach(b => { if (b.err) notes.push(`Spool section ${b.sec.id}: ${b.err}`); else if (b.missing.length) gap(`Section ${b.sec.id}: no vendor data for ${b.missing.join(', ')}`, 'shown as placeholders - TBC on the section sheet'); });
  return { spools, bom, gaps, notes, pos, secs };
}

/* ---------- sheet drawing ---------- */
const SPW = 1000, SPH = 700;
const isoFixed = p => { const y = Math.PI / 4, t = 35.264 * Math.PI / 180, xr = p[0] * Math.cos(y) - p[1] * Math.sin(y), yr = p[0] * Math.sin(y) + p[1] * Math.cos(y); return [1.2247 * xr, 1.2247 * (yr * Math.sin(t) - p[2] * Math.cos(t))]; };
function spoolSheet(s, res) {
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SPW} ${SPH}" width="${SPW}" height="${SPH}" font-family="Arial, Helvetica, sans-serif">`, `<rect width="${SPW}" height="${SPH}" fill="#fff"/><rect x="8" y="8" width="${SPW - 16}" height="${SPH - 16}" fill="none" stroke="#14213d" stroke-width="1.4"/>`];
  // draft watermark
  out.push(`<g opacity=".08" transform="translate(${SPW * .36},${SPH * .52}) rotate(-24)"><text text-anchor="middle" font-size="110" font-weight="bold" fill="#c00">${esc(typeof stampMain === 'function' ? stampMain() : 'DRAFT MODEL')}</text></g>`);
  // geometry in mm (local), then projected and fitted
  const items = [];   // {a:[x,y,z], b:[x,y,z], kind}
  const legsGeo = [];
  if (s.kind === 'pipe') { const o = [0, 0, 0], dir = s.u; const A = o, B = [dir[0] * s.f2f, dir[1] * s.f2f, dir[2] * s.f2f]; const ext = x => [dir[0] * x, dir[1] * x, dir[2] * x]; legsGeo.push({ a: A, b: B, len: s.f2f, cut: s.cut, label: 'pipe', main: true }); s._A = A; s._B = B; s._ext = ext; }
  else s.legs.forEach(g => { const b = [g.d[0] * g.len, g.d[1] * g.len, g.d[2] * g.len]; legsGeo.push({ a: [0, 0, 0], b, len: g.len, cut: g.len, label: g.to, leg: g }); });
  const compLen = 160, P = [];
  legsGeo.forEach(g => { P.push(g.a, g.b); });
  if (s.kind === 'pipe') { [[s.ends[0], s._A, s._ext(-compLen)], [s.ends[1], s._B, s._ext(s.f2f + compLen)]].forEach(([en, p0, p1]) => P.push(p1)); }
  else legsGeo.forEach(g => { if (g.leg.end === 'flange') { const d = g.leg.d; P.push([g.b[0] + d[0] * compLen, g.b[1] + d[1] * compLen, g.b[2] + d[2] * compLen]); } });
  const proj2 = P.map(isoFixed), xs = proj2.map(p => p[0]), ys = proj2.map(p => p[1]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys), AW = 600, AH = 380, ax = 28, ay = 70;
  let sc = Math.min(AW / Math.max(bx1 - bx0, 1), AH / Math.max(by1 - by0, 1)); sc = Math.min(sc, 1.2);
  const ox = ax + (AW - (bx1 - bx0) * sc) / 2 - bx0 * sc, oy = ay + (AH - (by1 - by0) * sc) / 2 - by0 * sc, T = p => { const q = isoFixed(p); return [q[0] * sc + ox, q[1] * sc + oy]; };
  const pw = Math.max(5, Math.min(11, s.pc.OD * 1000 * sc * .5 + 3));
  out.push(`<rect x="${ax - 10}" y="${ay - 18}" width="${AW + 20}" height="${AH + 36}" fill="none" stroke="#c9d3e6"/><text x="${ax - 4}" y="${ay - 4}" font-size="10" fill="#5a6479">ISOMETRIC (not to scale)  ·  dimensions in mm</text>`);
  const flangeAt = (p, d, label) => { const a = T(p), b = T([p[0] + d[0] * 40, p[1] + d[1] * 40, p[2] + d[2] * 40]), dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n * 13, ny = dx / n * 13; return `<line x1="${a[0] - nx}" y1="${a[1] - ny}" x2="${a[0] + nx}" y2="${a[1] + ny}" stroke="#14213d" stroke-width="5"/>`; };
  const dim = (a, b, text, off = 26) => { const A = T(a), B = T(b), dx = B[0] - A[0], dy = B[1] - A[1], n = Math.hypot(dx, dy) || 1, nx = -dy / n * off, ny = dx / n * off, ux = dx / n, uy = dy / n; const a2 = [A[0] + nx, A[1] + ny], b2 = [B[0] + nx, B[1] + ny], mx = (a2[0] + b2[0]) / 2, my = (a2[1] + b2[1]) / 2;
    return `<line x1="${A[0]}" y1="${A[1]}" x2="${a2[0]}" y2="${a2[1]}" stroke="#5a6479" stroke-width=".7"/><line x1="${B[0]}" y1="${B[1]}" x2="${b2[0]}" y2="${b2[1]}" stroke="#5a6479" stroke-width=".7"/><line x1="${a2[0]}" y1="${a2[1]}" x2="${b2[0]}" y2="${b2[1]}" stroke="#14213d" stroke-width="1"/><polygon points="${a2[0]},${a2[1]} ${a2[0] + ux * 8 - uy * 3},${a2[1] + uy * 8 + ux * 3} ${a2[0] + ux * 8 + uy * 3},${a2[1] + uy * 8 - ux * 3}" fill="#14213d"/><polygon points="${b2[0]},${b2[1]} ${b2[0] - ux * 8 - uy * 3},${b2[1] - uy * 8 + ux * 3} ${b2[0] - ux * 8 + uy * 3},${b2[1] - uy * 8 - ux * 3}" fill="#14213d"/><text x="${mx}" y="${my - 4}" font-size="11" font-weight="bold" text-anchor="middle" fill="#14213d" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(text)}</text>`; };
  legsGeo.forEach((g, i) => {
    const a = T(g.a), b = T(g.b);
    out.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#14213d" stroke-width="${pw + 2}" stroke-linecap="butt"/><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#c9d3e6" stroke-width="${pw - 1}" stroke-linecap="butt"/>`);
  });
  if (s.kind === 'pipe') {
    const d = s.u, g = legsGeo[0];
    [[s.ends[0], g.a, [-d[0], -d[1], -d[2]]], [s.ends[1], g.b, d]].forEach(([en, p, dd], k) => {
      if (en.kind === 'flange') { out.push(flangeAt(p, dd)); const q = [p[0] + dd[0] * compLen, p[1] + dd[1] * compLen, p[2] + dd[2] * compLen], A = T(p), B = T(q);
        out.push(`<line x1="${A[0]}" y1="${A[1]}" x2="${B[0]}" y2="${B[1]}" stroke="#8a93a8" stroke-width="${pw}" stroke-dasharray="5 4"/><rect x="${B[0] - 38}" y="${B[1] - 14}" width="76" height="28" rx="4" fill="#fff" stroke="#8a93a8"/><text x="${B[0]}" y="${B[1] - 2}" font-size="10" font-weight="bold" text-anchor="middle">${esc(en.at)}</text><text x="${B[0]}" y="${B[1] + 10}" font-size="8.5" text-anchor="middle" fill="#5a6479">${en.comp && en.comp.ftf ? 'ftf ' + en.comp.ftf : ''}</text>`); }
      else { const A = T(p), c = en.at.startsWith('joint') ? 'field joint' : en.desc; out.push(`<circle cx="${A[0]}" cy="${A[1]}" r="4" fill="#fff" stroke="#14213d" stroke-width="2"/>`); }
    });
    out.push(dim(g.a, g.b, `${Math.round(s.f2f).toLocaleString()} face to face`, -30));
    out.push(dim(g.a, g.b, `${Math.round(s.cut).toLocaleString()} cut length`, 30));
  } else {
    out.push(`<circle cx="${T([0, 0, 0])[0]}" cy="${T([0, 0, 0])[1]}" r="${pw * .8}" fill="#14213d"/>`);
    legsGeo.forEach(g => {
      const lg = g.leg, d = lg.d, B = T(g.b);
      if (lg.end === 'flange') { out.push(flangeAt(g.b, d)); const q = [g.b[0] + d[0] * compLen, g.b[1] + d[1] * compLen, g.b[2] + d[2] * compLen], Q = T(q), A = T(g.b); out.push(`<line x1="${A[0]}" y1="${A[1]}" x2="${Q[0]}" y2="${Q[1]}" stroke="#8a93a8" stroke-width="${pw}" stroke-dasharray="5 4"/><rect x="${Q[0] - 36}" y="${Q[1] - 14}" width="72" height="28" rx="4" fill="#fff" stroke="#8a93a8"/><text x="${Q[0]}" y="${Q[1] - 2}" font-size="10" font-weight="bold" text-anchor="middle">${esc(lg.to)}</text><text x="${Q[0]}" y="${Q[1] + 10}" font-size="8.5" text-anchor="middle" fill="#5a6479">${esc(tdef(E(lg.to) || {}).name || '')}</text>`); }
      else out.push(`<circle cx="${B[0]}" cy="${B[1]}" r="4" fill="#fff" stroke="#14213d" stroke-width="2"/>`);
      out.push(dim(g.a, g.b, `${Math.round(g.len).toLocaleString()}`, 22));
    });
  }
  // right-hand table
  let ty = 70; const tx = 660, row = (a, b, c, bold) => { out.push(`<text x="${tx}" y="${ty}" font-size="10.5" ${bold ? 'font-weight="bold"' : ''}>${esc(a)}</text><text x="${tx + 150}" y="${ty}" font-size="10.5" ${bold ? 'font-weight="bold"' : ''}>${esc(b)}</text><text x="${tx + 262}" y="${ty}" font-size="10" fill="#5a6479">${esc(c || '')}</text>`); ty += 16; };
  out.push(`<rect x="${tx - 8}" y="${ty - 24}" width="332" height="${420}" fill="none" stroke="#c9d3e6"/>`); row('CUT / PART LIST', 'qty / size', 'source', true); out.push(`<line x1="${tx - 8}" y1="${ty - 10}" x2="${tx + 324}" y2="${ty - 10}" stroke="#14213d"/>`);
  const fl = s.fl, pc = s.pc;
  if (s.kind === 'pipe') row(`Pipe ${pc.mat} DN${s.dn}`, `1 × ${Math.round(s.cut).toLocaleString()} mm`, pc.src === 'catalogue' ? pc.ref || 'catalogue' : 'starter');
  else s.legs.forEach((g, i) => row(`Leg ${i + 1} to ${g.to}`, `${Math.round(g.len).toLocaleString()} mm`, g.end === 'flange' ? 'flanged' : 'weld tail'));
  row(`OD × wall`, `${pc.ODmm.toFixed(1)} × ${pc.emm.toFixed(1)}`, `PN${s.pn}`);
  if (s.kind === 'fitting') row(`${tdef({ type: s.ftype }).name}`, '1', 'fabricated');
  if (s.flanges) { row(`Flange DN${s.dn} ${jointName(s.fam).startsWith('stub') ? 'stub+ring' : 'flanged'}`, `${s.flanges} off`, fl.src); if (fl.od) { row(`  OD / PCD`, `${fl.od} / ${fl.pcd}`, `PN${s.pn <= 10 ? 10 : 16}`); row(`  bolts`, `${fl.n} × M${fl.m}`, `hole ${fl.hole ?? ''}`); row(`  gasket + bolt set`, `${s.flanges} sets`, 'full face') } }
  if (s.welds) row('Butt welds', `${s.welds}`, '');
  row('Approx. pipe mass', `${s.mass.toFixed(1)} kg`, 'excl. flanges');
  ty += 6; row('ENDS', '', '', true); s.ends.forEach(e => row(e.at, e.kind, e.desc.slice(0, 22)));
  ty += 6; const nt = (s.kind === 'pipe' && s.cut <= 0) ? ['Length too short: check P&ID lengths.'] : [];
  [...nt, 'Cut length = face-to-face less flange', 'collar / weld allowance (starter values).', 'Component lengths from catalogue: verify.'].forEach(t => { out.push(`<text x="${tx}" y="${ty}" font-size="9.5" fill="#a45f00">${esc(t)}</text>`); ty += 13; });
  // title block
  const by = SPH - 118;
  out.push(`<rect x="28" y="${by}" width="${SPW - 56}" height="90" fill="none" stroke="#14213d"/><line x1="28" y1="${by + 30}" x2="${SPW - 28}" y2="${by + 30}" stroke="#14213d"/><line x1="640" y1="${by}" x2="640" y2="${by + 90}" stroke="#14213d"/><line x1="820" y1="${by}" x2="820" y2="${by + 90}" stroke="#14213d"/>`);
  out.push(`<text x="40" y="${by + 20}" font-size="15" font-weight="bold">SPOOL ${esc(s.id)}</text><text x="40" y="${by + 36}" font-size="11" fill="#14213d">${esc(s.label)}</text>`);
  out.push(`<text x="40" y="${by + 52}" font-size="10.5">Project: ${esc(S.project.name || '')}</text><text x="40" y="${by + 67}" font-size="10.5">P&amp;ID: ${esc(S.project.drawing_no)} Rev ${esc(S.project.revision)}  ·  Line(s): ${esc(s.lines.join(', '))}</text><text x="40" y="${by + 82}" font-size="10.5">${esc(s.mat)} DN${s.dn} PN${s.pn}  ·  ${esc(nice(s.inst || ''))}</text>`);
  out.push(`<text x="652" y="${by + 22}" font-size="10" fill="#5a6479">Spool</text><text x="652" y="${by + 44}" font-size="18" font-weight="bold">${esc(s.id)}</text><text x="652" y="${by + 66}" font-size="10" fill="#5a6479">of ${res.spools.length}</text>`);
  out.push(`<text x="832" y="${by + 22}" font-size="10" fill="#c00" font-weight="bold">DRAFT - NOT FOR FABRICATION</text><text x="832" y="${by + 44}" font-size="9.5">Starter catalogue values</text><text x="832" y="${by + 58}" font-size="9.5">must be checked against</text><text x="832" y="${by + 72}" font-size="9.5">the supplier before release.</text>`);
  out.push('</svg>'); return out.join('');
}

/* ---------- catalogue CSV ---------- */
const CAT_COLS = ['item', 'style', 'material', 'dn', 'pn', 'ftf_mm', 'flange_od_mm', 'pcd_mm', 'bolt_count', 'bolt_size', 'flange_thk_mm', 'stub_len_mm', 'height_mm', 'od_mm', 'wall_mm', 'mass_kg_m', 'mass_kg', 'supplier', 'part_no'];
function csvParse(text) {
  const rows = []; let cur = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) { const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',' || c === ';') { cur.push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(f); rows.push(cur); cur = []; f = ''; } else f += c; }
  if (f || cur.length) { cur.push(f); rows.push(cur); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function catImport(text) {
  const rows = csvParse(text); if (rows.length < 2) throw new Error('The file has no data rows.');
  const head = rows[0].map(h => h.trim().toLowerCase()), need = ['item', 'dn']; need.forEach(n => { if (!head.includes(n)) throw new Error(`Missing column "${n}". Use the template (Download catalogue template).`); });
  const out = rows.slice(1).map(r => { const o = {}; head.forEach((h, i) => { const v = String(r[i] ?? '').trim(); if (v !== '') o[h] = v; }); return o; }).filter(o => o.item && o.dn);
  S.catalogue = out; touch(); return out.length;
}
function catTemplate() {
  const rows = [CAT_COLS], row = o => rows.push(CAT_COLS.map(c => o[c] ?? ''));
  [10, 16].forEach(pn => Object.keys(FLG[pn]).forEach(dn => { const v = FLG[pn][dn]; row({ item: 'flange', dn, pn, flange_od_mm: v[0], pcd_mm: v[1], bolt_count: v[2], bolt_size: v[3], flange_thk_mm: v[5] }); }));
  [['isolation_valve', 'gate_resilient_seat', FTF.gate], ['isolation_valve', 'butterfly', FTF.butterfly], ['check_valve', 'dual_plate', FTF.check], ['control_valve', '', FTF.control], ['flowmeter', '', FTF.meter], ['scour_valve', 'gate', FTF.gate]].forEach(([item, style, tab]) => Object.keys(tab).forEach(dn => row({ item, style, dn, pn: 16, ftf_mm: tab[dn], height_mm: '', supplier: 'EXAMPLE VALUE: REPLACE WITH SUPPLIER DATA' })));
  [50, 80, 100, 150, 200, 250, 300].forEach(dn => { const g = pipeGeom({ dn, material: 'PE100', pressure_class: 16 }); row({ item: 'pipe', material: 'PE100', dn, pn: 16, od_mm: (g.OD * 1000).toFixed(1), wall_mm: (g.e * 1000).toFixed(1), supplier: 'EXAMPLE VALUE: REPLACE WITH SUPPLIER DATA' }); });
  return rows.map(r => r.map(c => /[",;\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(',')).join('\r\n');
}

/* ---------- spool SECTIONS: a run of the P&ID (e.g. TK-101 to FT-101) that gets its own station drawing ---------- */
const secList = () => Array.isArray(S.spoolSections) ? S.spoolSections : (S.spoolSections = []);
function secPath(sec) {
  const adj = {}, radj = {}; S.lines.forEach(l => { (adj[l.from] = adj[l.from] || []).push([l.to, l.id]); (radj[l.to] = radj[l.to] || []).push([l.from, l.id]); });
  const go = both => { const prev = { [sec.from]: null }, q = [sec.from];
    while (q.length) { const n = q.shift(); if (n === sec.to) break; [...(adj[n] || []), ...(both ? radj[n] || [] : [])].forEach(([m, lid]) => { if (!(m in prev)) { prev[m] = [n, lid]; q.push(m); } }); }
    if (!(sec.to in prev)) return null; const els = [], lines = []; let c = sec.to; while (c) { els.unshift(c); if (prev[c]) lines.unshift(prev[c][1]); c = prev[c] && prev[c][0]; } return { els, lines }; };
  const r = (E(sec.from) && E(sec.to)) ? (go(false) || go(true)) : null; if (!r) return null;
  const branches = []; r.els.forEach(id => { if (E(id) && E(id).type === 'tee') S.lines.filter(l => (l.from === id && !r.els.includes(l.to)) || (l.to === id && !r.els.includes(l.from))).forEach(l => { const o = l.from === id ? l.to : l.from; if (E(o)) branches.push({ tee: id, line: l.id, el: o }); }); });
  return { ...r, branches };
}
const secLines = sec => { const p = secPath(sec); return p ? [...p.lines, ...p.branches.map(b => b.line)] : []; };
function vendorRow(e, dn, pn) { const r = catMatch(e.type, dn, pn, e.style); return r && num(r.ftf_mm) && !/EXAMPLE/i.test(r.supplier || '') ? r : null; }
function sectionBuild(sec) {
  const P = secPath(sec); if (!P) return { sec, err: `No pipe route from ${sec.from} to ${sec.to}. Check the two tags.` };
  const dnOf = l => num(lget(l, 'dn')) || 100, pnOf = l => num(lget(l, 'pressure_class')) || 16;
  const lineBetween = (a, b) => S.lines.find(l => (l.from === a && l.to === b) || (l.from === b && l.to === a));
  const inl = ['isolation_valve', 'control_valve', 'check_valve', 'flowmeter', 'scour_valve', 'air_valve'];
  const items = P.els.map((id, i) => { const e = E(id), l = lineBetween(id, P.els[i + 1]) || lineBetween(id, P.els[i - 1]) || S.lines.find(x => x.from === id || x.to === id), dn = num(e.dn) || (l ? dnOf(l) : 100), pn = num(e.pressure_class) || (l ? pnOf(l) : 16);
    const vr = inl.includes(e.type) ? vendorRow(e, dn, pn) : null, ind = !vr && SP.indic !== false && inl.includes(e.type) && e.type !== 'air_valve' ? ftfOf(e, dn, pn) : null; return { e, dn, pn, vr, vend: !!vr, ind: !!ind, ftf: vr ? +vr.ftf_mm : ind ? ind.ftf : null, h: vr && num(vr.height_mm) ? +vr.height_mm : null, kind: e.type === 'tee' ? 'tee' : inl.includes(e.type) ? 'valve' : e.type === 'tank' ? 'tank' : e.type === 'pump' ? 'pump' : 'other' }; });
  const pipes = P.lines.map((lid, i) => { const l = S.lines.find(x => x.id === lid), A = items[i], B = items[i + 1], pc = pipeCat(l), fl = flangeOf(dnOf(l), pnOf(l)), L = (num(lget(l, 'length_m')) || 1) * 1000;
    const ded = it => it.kind === 'valve' ? (it.ftf !== null ? it.ftf / 2 : null) : 0, col = it => it.kind === 'valve' ? collarOf(pc, fl) : 0, da = ded(A), db = ded(B);
    const cut = da === null || db === null ? null : Math.max(0, L - da - db - col(A) - col(B)); return { l, L, cut, ind: !!(A.ind || B.ind) && !(A.vend && B.vend), pc, dn: dnOf(l), pn: pnOf(l) }; });
  const branches = P.branches.map(b => { const e = E(b.el), l = S.lines.find(x => x.id === b.line), dn = num(e.dn) || (l ? dnOf(l) : 100), pn = num(e.pressure_class) || (l ? pnOf(l) : 16), vr = vendorRow(e, dn, pn), ind = !vr && SP.indic !== false && e.type === 'scour_valve' ? ftfOf(e, dn, pn) : null; return { ...b, e, dn, pn, vr, vend: !!vr, ind: !!ind, ftf: vr ? +vr.ftf_mm : ind ? ind.ftf : null }; });
  const missing = [...items, ...branches].filter(x => (x.kind === 'valve' || x.e && inl.includes(x.e.type)) && !x.vend && !x.ind).map(x => x.e.id);
  return { sec, P, items, pipes, branches, missing };
}
function sectionSheet(B, res) {
  const SW = 1000, rows = [[]]; let x = 0; const gapW = 92, cellW = it => it.kind === 'tee' ? 26 : it.kind === 'valve' && it.ftf !== null ? Math.max(46, it.ftf * B.k) : it.kind === 'valve' ? 118 : 96;
  B.items.forEach((it, i) => { const w = cellW(it); if (x + w > 930 && rows[rows.length - 1].length) { rows.push([]); x = 0; } rows[rows.length - 1].push({ it, i, w, x }); x += w + gapW; });
  const topV = Math.max(0, ...B.items.filter(i => i.kind === 'valve' && i.vend).map(i => { const OD = (flangeOf(i.dn, i.pn).od || 2.2 * i.dn) * B.k; return OD * .31 + (i.h ? i.h * B.k : OD * 1.05) + 8; }));
  const TOP = Math.max(70, topV + 34, B.branches.some(b => b.e.type !== 'scour_valve') ? 150 : 0), BOT = Math.max(95, B.branches.some(b => b.e.type === 'scour_valve') ? 160 : 0), ROWH = TOP + BOT + 20;
  const nR = rows.length, tbl = B.items.length + B.branches.length, H = 70 + TOP + nR * ROWH + 40 + tbl * 14 + 150 + 170;
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SW} ${H}" width="${SW}" height="${H}" font-family="Arial, Helvetica, sans-serif"><rect width="${SW}" height="${H}" fill="#fff"/><rect x="8" y="8" width="${SW - 16}" height="${H - 16}" fill="none" stroke="#14213d" stroke-width="1.4"/>`];
  o.push(`<g opacity=".07" transform="translate(${SW * .4},${H * .4}) rotate(-20)"><text text-anchor="middle" font-size="100" font-weight="bold" fill="#c00">DRAFT MODEL</text></g>`);
  o.push(`<text x="28" y="40" font-size="17" font-weight="bold">SPOOL SECTION ${esc(B.sec.id)}: ${esc(B.sec.from)} to ${esc(B.sec.to)}${B.sec.name ? '  ·  ' + esc(B.sec.name) : ''}</text><text x="28" y="58" font-size="10.5" fill="#5a6479">Developed station view: items drawn to scale along the pipe axis (${B.k.toFixed(2)} px/mm); pipe runs are broken and dimensioned. Dimensions in mm.</text>`);
  const cx = x0 => 40 + x0, pos = {};
  rows.forEach((r, ri) => {
    const ay = 70 + TOP + ri * ROWH;
    r.forEach(({ it, i, w, x: xx }) => {
      const X = cx(xx), e = it.e, k = B.k, fl = flangeOf(it.dn, it.pn), OD = (fl.od || 2.2 * it.dn) * k, thk = Math.max(3, (fl.thk || 20) * k); pos[i] = { X, w, ay };
      if (it.kind === 'tee') { o.push(`<line x1="${X}" y1="${ay}" x2="${X + w}" y2="${ay}" stroke="#14213d" stroke-width="8"/><rect x="${X - 2}" y="${ay - 12}" width="4" height="24" fill="#14213d"/><rect x="${X + w - 2}" y="${ay - 12}" width="4" height="24" fill="#14213d"/><text x="${X + w / 2}" y="${ay + 28}" font-size="10" font-weight="bold" text-anchor="middle">${esc(e.id)}</text><text x="${X + w / 2}" y="${ay + 40}" font-size="8.5" text-anchor="middle" fill="#5a6479">T-piece</text>`); return; }
      if (it.kind === 'valve' && it.ftf !== null) {
        const hb = OD * .62, hh = it.h ? it.h * k : OD * 1.05; o.push(`<rect x="${X}" y="${ay - OD / 2}" width="${thk}" height="${OD}" fill="#dfe6f5" stroke="${it.ind ? '#2563eb' : '#14213d'}"/><rect x="${X + w - thk}" y="${ay - OD / 2}" width="${thk}" height="${OD}" fill="#dfe6f5" stroke="${it.ind ? '#2563eb' : '#14213d'}"/><rect x="${X + thk}" y="${ay - hb / 2}" width="${w - 2 * thk}" height="${hb}" fill="#fff" stroke="#14213d" stroke-width="1.6"/>`);
        const m = X + w / 2;
        if (e.type === 'check_valve') o.push(`<path d="M${m - 10} ${ay - hb * .32} L${m + 10} ${ay} L${m - 10} ${ay + hb * .32} Z" fill="none" stroke="#14213d" stroke-width="1.5"/>`);
        else if (e.type === 'flowmeter') o.push(`<path d="M${X + thk + 6} ${ay} q${(w - 2 * thk - 12) / 4} -10 ${(w - 2 * thk - 12) / 2} 0 t${(w - 2 * thk - 12) / 2} 0" fill="none" stroke="#14213d" stroke-width="1.5"/>`);
        else { o.push(`<path d="M${m - 12} ${ay - hb * .3} L${m + 12} ${ay + hb * .3} M${m - 12} ${ay + hb * .3} L${m + 12} ${ay - hb * .3} M${m - 12} ${ay - hb * .3} L${m - 12} ${ay + hb * .3} M${m + 12} ${ay - hb * .3} L${m + 12} ${ay + hb * .3}" fill="none" stroke="#14213d" stroke-width="1.5"/><line x1="${m}" y1="${ay - hb / 2}" x2="${m}" y2="${ay - hb / 2 - hh}" stroke="#14213d" stroke-width="3"/>`);
          if (e.type === 'control_valve') o.push(`<path d="M${m - 20} ${ay - hb / 2 - hh} a20 16 0 0 1 40 0 z" fill="#fff" stroke="#14213d" stroke-width="1.6"/>`); else o.push(`<line x1="${m - 14}" y1="${ay - hb / 2 - hh}" x2="${m + 14}" y2="${ay - hb / 2 - hh}" stroke="#14213d" stroke-width="3"/>`); }
        const dy = ay + OD / 2 + 14; o.push(`<line x1="${X}" y1="${dy}" x2="${X + w}" y2="${dy}" stroke="#14213d"/><line x1="${X}" y1="${dy - 4}" x2="${X}" y2="${dy + 4}" stroke="#14213d"/><line x1="${X + w}" y1="${dy - 4}" x2="${X + w}" y2="${dy + 4}" stroke="#14213d"/><text x="${X + w / 2}" y="${dy + 12}" font-size="9.5" text-anchor="middle">${Math.round(it.ftf)} face to face${it.ind ? ' (indicative)' : ''}</text>`);
        o.push(`<text x="${X + w / 2}" y="${ay - hb / 2 - hh - 12}" font-size="11" font-weight="bold" text-anchor="middle">${esc(e.id)}</text><text x="${X + w / 2}" y="${ay + OD / 2 + 40}" font-size="8.5" text-anchor="middle" fill="#5a6479">${it.ind ? '<tspan fill="#2563eb" font-weight="700">INDICATIVE - confirm with vendor</tspan>' : esc([it.vr.supplier, it.vr.part_no].filter(Boolean).join(' ') || 'catalogue data')}</text>`);
      } else if (it.kind === 'valve') {
        o.push(`<rect x="${X}" y="${ay - 34}" width="${w}" height="68" fill="#fff7e6" stroke="#d97706" stroke-width="1.6" stroke-dasharray="6 4"/><text x="${X + w / 2}" y="${ay - 12}" font-size="10" font-weight="bold" text-anchor="middle" fill="#92400e">NO VENDOR DATA</text><text x="${X + w / 2}" y="${ay + 2}" font-size="10" font-weight="bold" text-anchor="middle" fill="#92400e">FOUND - TBC</text><text x="${X + w / 2}" y="${ay + 18}" font-size="8.5" text-anchor="middle" fill="#92400e">${esc(tdef(e).name)} DN${it.dn} PN${it.pn}</text><text x="${X + w / 2}" y="${ay - 44}" font-size="11" font-weight="bold" text-anchor="middle">${esc(e.id)}</text>`);
      } else {
        const lab = it.kind === 'tank' ? 'tank nozzle: take from tank datasheet - TBC' : it.kind === 'pump' ? 'pump nozzles: take from pump GA / vendor - TBC' : 'TBC';
        o.push(`<rect x="${X}" y="${ay - 28}" width="${w}" height="56" fill="#f3f4f6" stroke="#6b7280" stroke-width="1.4" stroke-dasharray="6 4"/><text x="${X + w / 2}" y="${ay - 2}" font-size="9" text-anchor="middle" fill="#374151">${esc(tdef(e).name)}</text><text x="${X + w / 2}" y="${ay + 11}" font-size="8" text-anchor="middle" fill="#6b7280">${esc(lab.slice(0, 22))}</text><text x="${X + w / 2}" y="${ay - 38}" font-size="11" font-weight="bold" text-anchor="middle">${esc(e.id)}</text>`);
      }
    });
    // pipe pieces inside a row
    r.forEach(({ it, i, w }, j) => { const nx = r[j + 1]; if (!nx) return; const pp = B.pipes[i], x1 = pos[i].X + w, x2 = pos[nx.i].X, ay2 = ay, m = (x1 + x2) / 2;
      o.push(`<line x1="${x1}" y1="${ay2}" x2="${m - 6}" y2="${ay2}" stroke="#14213d" stroke-width="8"/><line x1="${x1}" y1="${ay2}" x2="${m - 6}" y2="${ay2}" stroke="#c9d3e6" stroke-width="5"/><line x1="${m + 6}" y1="${ay2}" x2="${x2}" y2="${ay2}" stroke="#14213d" stroke-width="8"/><line x1="${m + 6}" y1="${ay2}" x2="${x2}" y2="${ay2}" stroke="#c9d3e6" stroke-width="5"/><path d="M${m - 8} ${ay2 - 9} l4 18 M${m + 4} ${ay2 - 9} l4 18" stroke="#14213d" stroke-width="1.4" fill="none"/>`);
      o.push(`<text x="${m}" y="${ay2 - 18}" font-size="8.5" text-anchor="middle" fill="#14213d">${esc(pp.l.id)} DN${pp.dn}</text><text x="${m}" y="${ay2 + 22}" font-size="9.5" font-weight="bold" text-anchor="middle" ${pp.cut === null ? 'fill="#c2410c"' : pp.ind ? 'fill="#2563eb"' : ''}>${pp.cut === null ? 'cut length TBC' : 'cut ' + Math.round(pp.cut).toLocaleString() + (pp.ind ? ' (ind.)' : '')}</text><text x="${m}" y="${ay2 + 34}" font-size="8.5" text-anchor="middle" fill="#5a6479">C/L ${Math.round(pp.L).toLocaleString()}</text>`); });
    if (ri < nR - 1) { const last = r[r.length - 1]; o.push(`<text x="${pos[last.i].X + last.w + 10}" y="${ay + 4}" font-size="10" fill="#5a6479">continues on next row &#8594;</text>`); }
  });
  // branches (air / scour valves) hang off their tee
  B.branches.forEach(b => { const ti = B.items.findIndex(t => t.e.id === b.tee); if (ti < 0 || !pos[ti]) return; const { X, w, ay } = pos[ti], up = b.e.type !== 'scour_valve', bx = X + w / 2, by = up ? ay - 90 : ay + 90;
    o.push(`<line x1="${bx}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#14213d" stroke-width="8"/><line x1="${bx}" y1="${ay}" x2="${bx}" y2="${by}" stroke="#c9d3e6" stroke-width="5"/>`);
    const bw = b.ftf !== null ? Math.max(60, b.ftf * B.k) : 112;
    o.push(b.ftf !== null ? `<rect x="${bx - 24}" y="${up ? by - bw : by}" width="48" height="${bw}" fill="#fff" stroke="#14213d" stroke-width="1.6"/><text x="${bx + 30}" y="${up ? by - bw / 2 : by + bw / 2}" font-size="9">${Math.round(b.ftf)} long${b.ind ? ' (indicative)' : ''}</text>` : `<rect x="${bx - 52}" y="${up ? by - 46 : by}" width="104" height="46" fill="#fff7e6" stroke="#d97706" stroke-width="1.6" stroke-dasharray="6 4"/><text x="${bx}" y="${(up ? by - 46 : by) + 18}" font-size="9.5" font-weight="bold" text-anchor="middle" fill="#92400e">NO VENDOR DATA</text><text x="${bx}" y="${(up ? by - 46 : by) + 32}" font-size="9.5" font-weight="bold" text-anchor="middle" fill="#92400e">FOUND - TBC</text>`);
    o.push(`<text x="${bx + 60}" y="${up ? by - 24 : by + 24}" font-size="10.5" font-weight="bold">${esc(b.e.id)}</text><text x="${bx + 60}" y="${(up ? by - 24 : by + 24) + 12}" font-size="8.5" fill="#5a6479">${esc(tdef(b.e).name)} with isolating valve</text>`); });
  // station list
  let ty = 70 + TOP + nR * ROWH + 10; o.push(`<text x="28" y="${ty}" font-size="11.5" font-weight="bold">STATION ITEMS</text>`); ty += 14;
  const col = [28, 100, 250, 330, 470, 600, 700]; [['Tag', 'Item', 'DN / PN', 'Supplier / part', 'Face to face', 'Flange OD', 'Dimension source']].forEach(r => r.forEach((t, i) => o.push(`<text x="${col[i]}" y="${ty}" font-size="9.5" font-weight="bold" fill="#5a6479">${t}</text>`))); ty += 6; o.push(`<line x1="28" y1="${ty}" x2="${SW - 28}" y2="${ty}" stroke="#14213d"/>`); ty += 13;
  [...B.items.filter(i => i.kind !== 'tee'), ...B.branches].forEach(it => { const fl = flangeOf(it.dn, it.pn), v = it.vend, isV = it.kind === 'valve' || (it.e && ['air_valve', 'scour_valve', 'check_valve', 'flowmeter', 'control_valve', 'isolation_valve'].includes(it.e.type));
    const cells = [it.e.id, tdef(it.e).name, `DN${it.dn} PN${it.pn}`, v ? [it.vr.supplier, it.vr.part_no].filter(Boolean).join(' ') || 'catalogue' : '', it.ftf !== null ? Math.round(it.ftf) + ' mm' : isV ? 'TBC' : 'n/a', isV && fl.od ? fl.od + ' mm (' + fl.src + ')' : '', v ? 'VENDOR catalogue' : it.ind ? 'Indicative (standard) - confirm' : isV ? 'No vendor data found - TBC' : 'take from GA / datasheet'];
    cells.forEach((t, i) => o.push(`<text x="${col[i]}" y="${ty}" font-size="9.5" ${i === 6 && !v && isV ? (it.ind ? 'fill="#2563eb" font-weight="bold"' : 'fill="#c2410c" font-weight="bold"') : ''}>${esc(String(t).slice(0, 34))}</text>`)); ty += 14; });
  { const ky = ty + 10; o.push(`<text x="28" y="${ky + 8}" font-size="11.5" font-weight="bold">KEY PLAN: this section in the P&amp;ID</text><g transform="translate(28,${ky + 16})">${keyPlanSVG(560, 140, B.sec.id)}</g><text x="600" y="${ky + 34}" font-size="9.5" fill="#5a6479">Coloured band = spool section (all sections shown,</text><text x="600" y="${ky + 47}" font-size="9.5" fill="#5a6479">this sheet bold). Layout follows the P&amp;ID tab.</text>`); }
  const by = H - 118;
  o.push(`<rect x="28" y="${by}" width="${SW - 56}" height="90" fill="none" stroke="#14213d"/><line x1="28" y1="${by + 30}" x2="${SW - 28}" y2="${by + 30}" stroke="#14213d"/><line x1="640" y1="${by}" x2="640" y2="${by + 90}" stroke="#14213d"/><line x1="820" y1="${by}" x2="820" y2="${by + 90}" stroke="#14213d"/>`);
  o.push(`<text x="40" y="${by + 20}" font-size="15" font-weight="bold">SPOOL SECTION ${esc(B.sec.id)}</text><text x="40" y="${by + 36}" font-size="11">${esc(B.sec.from)} to ${esc(B.sec.to)}</text><text x="40" y="${by + 52}" font-size="10.5">Project: ${esc(S.project.name || '')}</text><text x="40" y="${by + 67}" font-size="10.5">P&amp;ID: ${esc(S.project.drawing_no)} Rev ${esc(S.project.revision)}</text><text x="40" y="${by + 82}" font-size="10.5">Items without vendor data: ${B.missing.length ? esc(B.missing.join(', ')) : 'none'}</text>`);
  o.push(`<text x="652" y="${by + 22}" font-size="10" fill="#5a6479">Sheet</text><text x="652" y="${by + 48}" font-size="18" font-weight="bold">${esc(B.sec.id)}</text><text x="832" y="${by + 22}" font-size="10" fill="#c00" font-weight="bold">DRAFT - NOT FOR FABRICATION</text><text x="832" y="${by + 44}" font-size="9.5">Orange boxes: no vendor</text><text x="832" y="${by + 58}" font-size="9.5">data found. Import the supplier</text><text x="832" y="${by + 72}" font-size="9.5">catalogue (CSV) or add the item.</text>`);
  o.push('</svg>'); return o.join('');
}
function sectionSheetFor(sec, res) { const B = (res.secs || []).find(b => b.sec.id === sec.id); if (!B || B.err) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 120" width="1000" height="120"><text x="20" y="60" font-size="14" fill="#c00">${esc(B ? B.err : 'Section not built')}</text></svg>`;
  const vf = B.items.filter(i => i.vend).map(i => i.ftf); const vh = B.items.filter(i => i.vend && i.h).map(i => i.h); B.k = Math.max(.1, Math.min(.45, vf.length ? 95 / Math.max(...vf) : .25, vh.length ? 130 / Math.max(...vh) : 9)); return sectionSheet(B, res); }


/* ---------- key plan: where the spool sections sit in the P&ID ---------- */
function keyPlanSVG(w, h, hl, tags = true) {
  let lay; try { lay = computeLayout(view.layoutMode); } catch (e) { return ''; } const pos = lay.pos, rt = lay.routes || {};
  const pts = [...Object.values(pos), ...Object.values(rt).flat()]; if (!pts.length) return '';
  const x0 = Math.min(...pts.map(q => q[0])) - 30, x1 = Math.max(...pts.map(q => q[0])) + 30, y0 = Math.min(...pts.map(q => q[1])) - 30, y1 = Math.max(...pts.map(q => q[1])) + 30;
  const sc = Math.min((w - 12) / (x1 - x0), (h - 12) / (y1 - y0)), T = q => [6 + (q[0] - x0) * sc + (w - 12 - (x1 - x0) * sc) / 2, 6 + (q[1] - y0) * sc + (h - 12 - (y1 - y0) * sc) / 2], pl = a => a.map(q => T(q).map(v => v.toFixed(1)).join(',')).join(' ');
  const o = [`<rect x="0" y="0" width="${w}" height="${h}" fill="#fff" stroke="#c9d3e6"/>`];
  S.lines.forEach(l => { if (rt[l.id]) o.push(`<polyline points="${pl(rt[l.id])}" fill="none" stroke="#9aa3b5" stroke-width="2" stroke-linejoin="round"/>`); });
  const cols = ['#ea580c', '#0891b2', '#7c3aed', '#16a34a'];
  secList().forEach((sec, i) => { const ls = secLines(sec), c = cols[i % cols.length], on = !hl || hl === sec.id;
    ls.forEach(id => { if (rt[id]) o.push(`<polyline points="${pl(rt[id])}" fill="none" stroke="${c}" stroke-width="${on ? 9 : 5}" opacity="${on ? .45 : .22}" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${pl(rt[id])}" fill="none" stroke="#14213d" stroke-width="2"/>`); });
    const P = secPath(sec); if (P && tags) { const a = pos[sec.from], b = pos[sec.to]; if (a && b) { const A = T(a), Bq = T(b), mx = (A[0] + Bq[0]) / 2, my = Math.max(14, Math.min(A[1], Bq[1]) - 14); o.push(`<text x="${mx}" y="${my}" font-size="10" font-weight="bold" text-anchor="middle" fill="${c}">${esc(sec.id)}${on && hl === sec.id ? ' (this sheet)' : ''}</text>`); } } });
  S.elements.forEach(e => { const q = pos[e.id]; if (!q) return; const t = T(q), end = secList().some(sec => sec.from === e.id || sec.to === e.id); o.push(`<circle cx="${t[0]}" cy="${t[1]}" r="${end ? 3.6 : 2}" fill="${end ? '#14213d' : '#6b7280'}"/>`); if (tags && (end || ['pump', 'tank'].includes(e.type))) o.push(`<text x="${t[0]}" y="${t[1] + 12}" font-size="7.5" text-anchor="middle" fill="#14213d">${esc(e.id)}</text>`); });
  return o.join('');
}

function vendorLookupHTML() {
  const seen = new Map(); (SP.res && SP.res.secs || []).forEach(b => { if (b.err) return; [...b.items, ...b.branches].forEach(i => { if (!i.e || !['isolation_valve', 'control_valve', 'check_valve', 'flowmeter', 'scour_valve', 'air_valve'].includes(i.e.type)) return; const k = `${i.e.type}|${i.dn}|${i.pn}`; if (!seen.has(k)) seen.set(k, { type: i.e.type, dn: i.dn, pn: i.pn, ids: [], vend: i.vend, ind: i.ind }); seen.get(k).ids.push(i.e.id); }); });
  if (!seen.size) return '';
  const q = (t, dn, pn, extra) => `https://www.google.com/search?q=${encodeURIComponent(`${tdef({ type: t }).name} DN${dn} PN${pn} face to face dimensions datasheet ${extra || ''}`.trim())}`;
  const sup = SP.supplier || '';
  return `<details style="margin-top:8px" open><summary class="small"><b>Find vendor data</b> for the valves in the sections</summary><p class="muted small">A browser tool cannot read supplier catalogues directly (they have no open data feed), so each row opens a catalogue search. Read the face-to-face and height from the data sheet, then press "Add vendor valve data" (or paste a table below).</p>
    <div class="hform"><label>Supplier (optional) <input class="in" data-sk2="supplier" value="${esc(sup)}" placeholder="e.g. the supplier on your approved list"></label></div>
    <div class="tw"><table class="t"><thead><tr><th>Item</th><th>Tags</th><th>DN / PN</th><th>Status</th><th>Look up</th></tr></thead><tbody>${[...seen.values()].map(v => `<tr><td>${esc(tdef({ type: v.type }).name)}</td><td>${esc(v.ids.join(', '))}</td><td>DN${v.dn} PN${v.pn}</td><td>${v.vend ? 'vendor data' : v.ind ? 'indicative' : 'TBC'}</td><td><a href="${q(v.type, v.dn, v.pn, sup)}" target="_blank" rel="noopener">Search data sheets</a> &middot; <a href="${q(v.type, v.dn, v.pn, (sup + ' catalogue pdf').trim())}" target="_blank" rel="noopener">Catalogue PDF</a></td></tr>`).join('')}</tbody></table></div>
    <details style="margin-top:6px"><summary class="small">Paste a vendor dimension table (CSV, same columns as the template)</summary><textarea id="pasteCat" class="in" rows="5" style="width:100%" placeholder="item,dn,pn,ftf_mm,height_mm,supplier,part_no&#10;isolation_valve,250,16,330,820,Supplier,Model"></textarea><button class="btn sm" style="width:auto" data-sact="paste">Import pasted rows</button></details></details>`;
}
/* ---------- pane ---------- */
function spoolRender() {
  const el = $('#spoolPane'); let res; try { res = spoolBuild(); } catch (e) { console.error(e); el.innerHTML = `<div class="banner err">Could not build spools: ${esc(e.message)}</div>`; return; }
  SP.res = res; if (!SP.sel || !(res.spools.some(s => s.id === SP.sel) || secList().some(x => x.id === SP.sel))) SP.sel = (secList()[0] && secList()[0].id) || (res.spools[0] && res.spools[0].id);
  const curSec = secList().find(x => x.id === SP.sel), cur = curSec ? null : res.spools.find(s => s.id === SP.sel), nCat = catRows().length;
  let h = `<div class="spool"><div class="hbar"><div class="muted small">Spools are built from the P&amp;ID: each pipe run between flanged items becomes a cut-to-length spool, tees and bends become fabricated fittings with tails. Lengths come from the line data; flange, face-to-face and mass data come from the catalogue below.</div>
    <div class="hform"><label>Max spool length (m) <input type="number" min="1" step="0.5" data-sk="maxLen" value="${SP.maxLen}"></label><label>Tail on fittings (mm) <input type="number" min="100" step="50" data-sk="tail" value="${SP.tail}"></label><label>Fold stubs up to (mm) <input type="number" min="0" step="100" data-sk="fold" value="${SP.fold}"></label>
    <button class="btn pri" data-sact="xlsx">Spool list + BOM (Excel)</button><button class="btn" data-sact="all">All sheets (print to PDF)</button><button class="btn" data-sact="svg">This sheet (SVG)</button></div>
    <div class="hform"><span class="small muted">Supplier catalogue: ${nCat ? `<b>${nCat} rows imported</b>` : '<b>not imported (starter values in use)</b>'}</span><label class="btn sm" for="catFile">Import catalogue (CSV)</label><input type="file" id="catFile" accept=".csv,text/csv" hidden><button class="btn sm" data-sact="tpl">Download catalogue template</button>${nCat ? '<button class="btn sm" data-sact="catclear">Remove imported catalogue</button>' : ''}</div></div>`;
  { const opts = (v) => S.elements.map(e => `<option value="${esc(e.id)}" ${e.id === v ? 'selected' : ''}>${esc(e.id)} ${esc(tdef(e).name)}</option>`).join('');
    h += `<div class="sec"><h3>Spool sections (station drawings)</h3><p class="muted small">Pick the runs that need a spool drawing, e.g. TK-101 to FT-101 (pump / valve station). They are outlined in orange on the P&amp;ID and each gets its own sheet. Valves are drawn to the supplier's face-to-face length when the catalogue has them; otherwise a placeholder marked "no vendor data found - TBC" is placed.</p>
      ${secList().map(x => `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:5px 0"><b class="mono">${esc(x.id)}</b><select class="in" style="width:auto;min-width:190px" data-ss="from" data-sid="${esc(x.id)}">${opts(x.from)}</select><span>to</span><select class="in" style="width:auto;min-width:190px" data-ss="to" data-sid="${esc(x.id)}">${opts(x.to)}</select><input class="in" style="width:190px" placeholder="name (optional)" data-ss="name" data-sid="${esc(x.id)}" value="${esc(x.name || '')}"><button class="btn sm" style="width:auto" data-sact="secsel" data-sid="${esc(x.id)}">Show sheet</button><button class="btn sm" style="width:auto" data-sact="secdel" data-sid="${esc(x.id)}">Remove</button></div>`).join('') || '<div class="muted small">No sections yet.</div>'}
      <button class="btn sm" style="width:auto;display:inline-block" data-sact="secadd">Add spool section</button>
      <label class="chk" style="margin-left:10px"><input type="checkbox" data-sk2="indic" ${SP.indic !== false ? 'checked' : ''}> Use indicative standard dimensions (EN 558 / API 594) where there is no vendor data</label>
      ${secList().length ? `<div class="sheetbox" style="margin-top:8px"><div class="muted small" style="padding:4px 6px"><b>Key plan</b>: where the spool sections sit in the P&amp;ID (follows the P&amp;ID layout)</div><svg viewBox="0 0 900 300" width="100%" font-family="Arial, Helvetica, sans-serif">${keyPlanSVG(900, 300, SP.sel)}</svg></div>` : ''}
      ${vendorLookupHTML()}
      <details style="margin-top:8px"><summary class="small"><b>Add vendor valve data</b> (face-to-face, from the supplier's catalogue)</summary><div class="hform" style="flex-wrap:wrap;gap:6px;margin-top:6px"><select class="in" id="vdItem"><option value="isolation_valve">Isolation valve</option><option value="control_valve">Control valve</option><option value="check_valve">Check valve</option><option value="flowmeter">Flowmeter</option><option value="scour_valve">Scour valve</option><option value="air_valve">Air valve</option></select><input class="in" id="vdDn" type="number" placeholder="DN" style="width:70px"><input class="in" id="vdPn" type="number" placeholder="PN" style="width:70px"><input class="in" id="vdFtf" type="number" placeholder="Face to face mm" style="width:130px"><input class="in" id="vdH" type="number" placeholder="Height mm (opt.)" style="width:130px"><input class="in" id="vdSup" placeholder="Supplier" style="width:120px"><input class="in" id="vdPart" placeholder="Model / part no" style="width:130px"><button class="btn sm pri" style="width:auto" data-sact="vdadd">Add</button></div></details></div>`; }
  if (!res.spools.length) h += '<div class="hmsg">No lines in the model yet.</div>';
  else {
    h += `<div class="tw" style="max-height:230px"><table class="t"><thead><tr><th>Spool</th><th>Type</th><th>Description</th><th>Material</th><th>DN</th><th>PN</th><th>Face to face mm</th><th>Cut mm</th><th>Flanges</th><th>Welds</th><th>Mass kg</th></tr></thead><tbody>${res.spools.map(s => `<tr data-ssel="${s.id}" class="${s.id === SP.sel ? 'rowsel' : ''} ${s.kind === 'pipe' && s.cut <= 0 ? 'rowbad' : ''}"><td><b>${s.id}</b></td><td>${s.kind === 'pipe' ? 'Pipe' : 'Fitting'}</td><td>${esc(s.label)}</td><td>${esc(s.mat)}</td><td class="n">${s.dn}</td><td class="n">${s.pn}</td><td class="n">${Math.round(s.f2f).toLocaleString()}</td><td class="n">${s.cut === null ? '' : Math.round(s.cut).toLocaleString()}</td><td class="n">${s.flanges}</td><td class="n">${s.welds}</td><td class="n">${s.mass.toFixed(1)}</td></tr>`).join('')}</tbody></table></div>`;
    if (curSec) h += `<div class="sheetbox">${sectionSheetFor(curSec, res)}</div>`; else if (cur) h += `<div class="sheetbox">${spoolSheet(cur, res)}</div>`;
    h += `<div class="sec"><h3>Bill of materials</h3><div class="tw"><table class="t"><thead><tr><th>Item</th><th>Size</th><th>Qty</th><th>Source</th></tr></thead><tbody>
      ${Object.values(res.bom.pipe).map(p => `<tr><td>Pipe ${esc(p.mat)} OD ${p.od.toFixed(1)} × ${p.emm.toFixed(1)}</td><td>DN${p.dn} PN${p.pn}</td><td class="n">${(p.len / 1000).toFixed(2)} m · ${p.mass.toFixed(0)} kg</td><td>${p.src}</td></tr>`).join('')}
      ${Object.values(res.bom.flange).map(f => `<tr><td>Flange: ${esc(f.type)}</td><td>DN${f.dn} PN${f.pn}</td><td class="n">${f.n} + gaskets + ${f.n * (f.fl.n || 0)} bolt sets</td><td>${f.fl.src}</td></tr>`).join('')}
      ${Object.entries(res.bom.fittings).map(([k, n]) => `<tr><td>${esc(k)} (fabricated with tails)</td><td></td><td class="n">${n}</td><td>fabrication</td></tr>`).join('')}
      ${res.bom.valves.map(v => `<tr><td>${esc(v.id)} ${esc(v.type)} ${esc(nice(v.style))}</td><td>DN${v.dn} PN${v.pn}</td><td class="n">1 · ftf ${v.ftf} mm</td><td>${v.src}${v.ref ? ' · ' + esc(v.ref) : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
    if (res.gaps.length || res.notes.length) h += `<details class="sec" open><summary><strong>Data to confirm with the supplier (${res.gaps.length + res.notes.length})</strong></summary><ul class="alist">${[...res.notes, ...res.gaps.map(g => `${g.what}: ${g.why}`)].map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>`;
  }
  el.innerHTML = h + '</div>';
  el.onclick = ev => { const r = ev.target.closest('[data-ssel]'), b = ev.target.closest('[data-sact]'); if (r) { SP.sel = r.dataset.ssel; spoolRender(); return; } if (!b) return; const a = b.dataset.sact;
    if (a === 'xlsx') spoolExcel(res); if (a === 'all') spoolAll(res); if (a === 'svg' && cur) saveFile(`${S.project.drawing_no}_${cur.id}_rev${S.project.revision}.svg`, '<?xml version="1.0" encoding="UTF-8"?>\n' + spoolSheet(cur, res));
    if (a === 'secadd') { const ids = S.elements.map(x => x.id), n = secList().length + 1; secList().push({ id: 'SS-' + n, from: ids[0], to: ids[ids.length - 1] }); SP.sel = 'SS-' + n; touch(); renderDrawing(); spoolRender(); return; }
    if (a === 'secdel') { S.spoolSections = secList().filter(x => x.id !== b.dataset.sid); touch(); renderDrawing(); spoolRender(); return; }
    if (a === 'paste') { try { const prev = catRows().slice(), n = catImport($('#pasteCat').value.replace(/\t/g, ',')); S.catalogue = prev.concat(S.catalogue); toast(`Imported ${n} vendor rows.`); } catch (e) { toast(e.message); } spoolRender(); return; }
    if (a === 'secsel') { SP.sel = b.dataset.sid; spoolRender(); return; }
    if (a === 'vdadd') { const v = id => $('#' + id).value.trim(); if (!v('vdDn') || !v('vdFtf')) { toast('Enter at least DN and face-to-face.'); return; } S.catalogue = catRows().concat([{ item: v('vdItem'), dn: v('vdDn'), pn: v('vdPn'), ftf_mm: v('vdFtf'), height_mm: v('vdH'), supplier: v('vdSup') || 'vendor', part_no: v('vdPart') }]); touch(); toast('Vendor data added. Sheets use it now.'); spoolRender(); return; }
    if (a === 'tpl') saveFile('catalogue_template.csv', new Blob([catTemplate()], { type: 'text/csv' })); if (a === 'catclear') { S.catalogue = []; touch(); spoolRender(); } };
  el.onchange = ev => { if (ev.target.dataset.sk2 === 'indic') { SP.indic = ev.target.checked; spoolRender(); return; } if (ev.target.dataset.sk2 === 'supplier') { SP.supplier = ev.target.value; spoolRender(); return; } const ss = ev.target.dataset.ss; if (ss) { const x = secList().find(q => q.id === ev.target.dataset.sid); if (x) { x[ss] = ev.target.value; touch(); renderDrawing(); spoolRender(); } return; } const k = ev.target.dataset.sk; if (k) { SP[k] = Math.max(0, +ev.target.value); spoolRender(); } if (ev.target.id === 'catFile' && ev.target.files[0]) { ev.target.files[0].text().then(t => { try { const n = catImport(t); toast(`Imported ${n} catalogue rows.`); } catch (e) { toast(e.message); } spoolRender(); }); } };
}
function spoolAll(res) {
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(S.project.drawing_no)} spool sheets</title><style>body{margin:0}.pg{page-break-after:always;padding:6mm}svg{width:100%;height:auto}@page{size:A3 landscape;margin:5mm}</style></head><body>${secList().map(x => `<div class="pg">${sectionSheetFor(x, res)}</div>`).join('')}${res.spools.map(s => `<div class="pg">${spoolSheet(s, res)}</div>`).join('')}</body></html>`;
  saveFile(`${S.project.drawing_no}_spool_sheets_rev${S.project.revision}.html`, new Blob([html], { type: 'text/html' })); toast('Open the downloaded file and print to PDF (A3 landscape).');
}
function spoolExcel(res) {
  const wb = XLSX.utils.book_new(), add = (n, rows) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(52, Math.max(10, ...rows.map(x => String(x[i] ?? '').length + 2))) })); XLSX.utils.book_append_sheet(wb, ws, n); };
  add('Spool list', [['Spool', 'Type', 'Description', 'Lines', 'Material', 'DN', 'PN', 'Installation', 'Face to face (mm)', 'Cut length (mm)', 'Flanges', 'Butt welds', 'Mass (kg, pipe only)', 'End 1', 'End 2'],
    ...res.spools.map(s => [s.id, s.kind, s.label, s.lines.join(', '), s.mat, s.dn, s.pn, s.inst ?? '', Math.round(s.f2f), s.cut === null ? '' : Math.round(s.cut), s.flanges, s.welds, +s.mass.toFixed(1), s.ends[0] ? s.ends[0].desc : '', s.ends[1] ? s.ends[1].desc : ''])]);
  add('Cut list', [['Spool', 'Material', 'DN', 'OD (mm)', 'Wall (mm)', 'Cut length (mm)', 'Qty'], ...res.spools.filter(s => s.kind === 'pipe').map(s => [s.id, s.mat, s.dn, +s.pc.ODmm.toFixed(1), +s.pc.emm.toFixed(1), Math.round(s.cut), 1])]);
  add('BOM', [['Item', 'Size', 'Quantity', 'Unit', 'Source'], ...Object.values(res.bom.pipe).map(p => [`Pipe ${p.mat} OD ${p.od.toFixed(1)} x ${p.emm.toFixed(1)}`, `DN${p.dn} PN${p.pn}`, +(p.len / 1000).toFixed(2), 'm', p.src]),
    ...Object.values(res.bom.flange).map(f => [`Flange: ${f.type}`, `DN${f.dn} PN${f.pn}`, f.n, 'off', f.fl.src]), ...Object.values(res.bom.flange).map(f => [`Bolt set M${f.fl.m} x ${f.fl.n} (bolts, nuts, washers)`, `DN${f.dn} PN${f.pn}`, f.n, 'sets', f.fl.src]), ...Object.values(res.bom.flange).map(f => [`Gasket full face`, `DN${f.dn} PN${f.pn}`, f.n / 2, 'off', 'assumed 1 per joint']),
    ...Object.entries(res.bom.fittings).map(([k, n]) => [k + ' (fabricated)', '', n, 'off', 'fabrication']), ...res.bom.valves.map(v => [`${v.id} ${v.type} ${nice(v.style)}`, `DN${v.dn} PN${v.pn}`, 1, 'off', `ftf ${v.ftf} mm (${v.src})${v.ref ? ' ' + v.ref : ''}`])]);
  add('Spool sections', [['Section', 'From', 'To', 'Item', 'Type', 'DN', 'PN', 'Face to face (mm)', 'Supplier / part', 'Status'], ...(res.secs || []).flatMap(b => b.err ? [[b.sec.id, b.sec.from, b.sec.to, b.err]] : [...b.items.filter(i => i.kind !== 'tee'), ...b.branches].map(i => [b.sec.id, b.sec.from, b.sec.to, i.e.id, tdef(i.e).name, i.dn, i.pn, i.vend ? Math.round(i.ftf) : 'TBC', i.vend ? [i.vr.supplier, i.vr.part_no].filter(Boolean).join(' ') : '', i.vend ? 'vendor data' : ['tank', 'pump'].includes(i.e.type) ? 'take from datasheet / GA' : 'No vendor data found - TBC']))]);
  add('Confirm with supplier', [['Item', 'Why'], ...res.notes.map(n => [n, '']), ...res.gaps.map(g => [g.what, g.why])]);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  saveFile(`${S.project.drawing_no}_spools_rev${S.project.revision}.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
