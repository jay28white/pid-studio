/* 3D pump station (three.js): end-suction centrifugal pumps in parallel on common suction and discharge headers.
   Impellers spin only for the pumps that are running; water particles follow the suction pipe, the impeller spiral and the riser. */
function pPartList() {
  return [[1, 'Electric motor', 'Turns the impeller; ribbed casing and fan cool it'], [2, 'Terminal box', 'Power connection and running lamp'], [3, 'Coupling and guard', 'Joins the motor and pump shafts; the guard keeps hands out'], [4, 'Bearing housing', 'Carries the shaft and holds the shaft seal'], [5, 'Shaft', 'Passes the turning force to the impeller'], [6, 'Impeller (vanes)', 'Spins and flings the water outward, adding head'], [7, 'Volute casing', 'Collects the water and turns its speed into pressure'], [8, 'Back cover', 'Closes the casing; the impeller is removed through here'], [9, 'Suction nozzle and eye', 'Water enters at the centre of the impeller'], [10, 'Suction isolating valve', 'Isolates the pump for maintenance'], [11, 'Non-return valve', 'Stops reverse flow when the pump stops'], [12, 'Discharge isolating valve', 'Isolates or throttles the delivery'], [13, 'Suction header', 'Common inlet pipe feeding every pump'], [14, 'Discharge header', 'Common delivery pipe: the pumps run in parallel'], [15, 'Base plate', 'Holds the motor and pump in line']];
}
function p3Make(host, N, id) {
  const T = THREE; v3Dispose(id); host.innerHTML = ''; host.style.position = 'relative'; host.style.overflow = 'hidden'; N = Math.max(1, Math.min(6, N || 1));
  const W = Math.max(380, host.clientWidth || 640), H = 520, canvas = document.createElement('canvas'); host.appendChild(canvas);
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true }); R.setSize(W, H, false); canvas.style.cssText = 'width:100%;height:' + H + 'px;border-radius:6px;display:block;touch-action:none;cursor:grab';
  const sc = new T.Scene(); sc.background = new T.Color(0x0f1b33); const cam = new T.PerspectiveCamera(38, W / H, .1, 200);
  sc.add(new T.HemisphereLight(0xffffff, 0x223355, .95)); const dl = new T.DirectionalLight(0xffffff, 1.05); dl.position.set(5, 9, 6); sc.add(dl); const dl2 = new T.DirectionalLight(0x9fc3ff, .5); dl2.position.set(-6, 3, -5); sc.add(dl2);
  const SP = 3.3, world = new T.Group(); sc.add(world); const G = new T.Group(); G.position.z = -(N - 1) / 2 * SP; world.add(G);
  const D0 = 12 + N * 3.3, st = { ry: -1.15, rx: .3, dist: D0 };
  const ui = document.createElement('div'); ui.style.cssText = 'position:absolute;left:8px;top:8px;display:flex;gap:6px;flex-wrap:wrap;max-width:96%'; const info = document.createElement('div'); info.style.cssText = 'position:absolute;left:8px;bottom:8px;right:8px;font:12px IBM Plex Sans,Arial;color:#dbe6ff;pointer-events:none;text-shadow:0 1px 2px #000'; host.appendChild(ui); host.appendChild(info);
  const opt = { glass: true, flow: true, spin: false, ex: false }; let exK = 0; const btns = {};
  const btn = (t, k) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.onclick = ev => { ev.stopPropagation(); if (k === 'top') st.rx = 1.5; else if (k === 'reset') { st.ry = -1.15; st.rx = .3; st.dist = D0; opt.spin = false; } else { opt[k] = !opt[k]; apply(); } paint(); }; ui.appendChild(b); btns[k] = b; };
  btn('See-through casing', 'glass'); btn('Exploded parts', 'ex'); btn('Water flow', 'flow'); btn('Spin 360', 'spin'); btn('Top view', 'top'); btn('Reset view', 'reset');
  const paint = () => ['glass', 'ex', 'flow', 'spin'].forEach(k => { btns[k].style.opacity = opt[k] ? 1 : .55; btns[k].style.outline = opt[k] ? '2px solid #4f8df5' : 'none'; });
  const mat = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: c, metalness: .4, roughness: .45 }, o || {})), glassMats = [], waters = [];
  const glass = (c) => { const m = mat(c, { transparent: true, opacity: .3, side: T.DoubleSide, depthWrite: false, metalness: .3 }); glassMats.push(m); return m; };
  const paintM = c => mat(c, { metalness: .3, roughness: .4 });
  const cyl = (r1, r2, h, mt, seg) => new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg || 40), mt), xa = m => { m.rotation.z = Math.PI / 2; return m; }, box = (w, h, d, mt) => new T.Mesh(new T.BoxGeometry(w, h, d), mt);
  const BLUE = 0x2457b5, DK = 0x163a7a, steel = 0xc8cfda, brass = 0xe0a63a, grey = 0x6b7587, yellow = 0xf2c14e;
  const pumps = [], PLs = [];
  const mkPart = (pump, n, anchor, ex) => { const g = new T.Group(); pump.g.add(g); const p = { n, g, a: new T.Vector3(...anchor), ex: new T.Vector3(...ex), pump }; pump.parts.push(p); return p; };
  const pipeShell = (r, len, axis, col) => { const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 36, 1, true), glass(col || 0x8793a8)); if (axis === 'x') m.rotation.z = Math.PI / 2; if (axis === 'z') m.rotation.x = Math.PI / 2; return m; };
  const water = (r, len, axis, side) => { const m = new T.MeshStandardMaterial({ color: 0x2f80ed, transparent: true, opacity: .5, emissive: 0x0b2a5c }), w = new T.Mesh(new T.CylinderGeometry(r * .88, r * .88, len, 28), m); if (axis === 'x') w.rotation.z = Math.PI / 2; if (axis === 'z') w.rotation.x = Math.PI / 2; waters.push({ m, side, on: 'pump' }); return w; };
  const flange = (r, axis, x, y, z, parent) => { const f = cyl(r, r, .1, paintM(0x7d8aa4), 36); if (axis === 'x') f.rotation.z = Math.PI / 2; if (axis === 'z') f.rotation.x = Math.PI / 2; f.position.set(x, y, z); parent.add(f); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = cyl(.04, .04, .22, mat(0x9aa1ad), 8); const rr = r * .82; if (axis === 'x') { b.rotation.z = Math.PI / 2; b.position.set(x, y + Math.cos(a) * rr, z + Math.sin(a) * rr); } else { b.position.set(x + Math.cos(a) * rr, y, z + Math.sin(a) * rr); } parent.add(b); } };
  const butterfly = (parent, axis, x, y, z, ang) => { const g = new T.Group(); const bd = cyl(.62, .62, .34, paintM(0x4a5a78), 28); if (axis === 'x') bd.rotation.z = Math.PI / 2; g.add(bd); const st1 = cyl(.07, .07, .8, mat(steel), 10); st1.position.y = .62; g.add(st1); const lv = box(.8, .08, .12, mat(0xd24b3e)); lv.position.set(.3, .98, 0); g.add(lv); const gl = cyl(.2, .2, .2, paintM(0x1c3f94), 16); gl.position.y = .72; g.add(gl); if (axis === 'y') g.rotation.z = Math.PI / 2; g.position.set(x, y, z); parent.add(g); return g; };
  const nrv = (parent, x, y, z) => { const g = new T.Group(); const bd = cyl(.5, .5, .5, paintM(0x5b6d8f), 28); g.add(bd); const bump = new T.Mesh(new T.SphereGeometry(.42, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), paintM(0x5b6d8f)); bump.position.set(.3, 0, 0); bump.rotation.z = -Math.PI / 2; bump.scale.set(1, 1, 1); g.add(bump); const ar = new T.Mesh(new T.ConeGeometry(.12, .3, 12), mat(0x37d67a)); ar.position.set(.55, .1, .5); g.add(ar); g.position.set(x, y, z); parent.add(g); return g; };
  // ---------- one pump (axis x, suction to +x, discharge up) ----------
  for (let k = 0; k < N; k++) {
    const pump = { k, g: new T.Group(), parts: [], on: false, w: 0, ang: 0 }; pump.g.position.z = k * SP; G.add(pump.g);
    const base = mkPart(pump, 15, [-1.2, -1.3, .85], [0, -.6, 0]); base.g.add(box(7.1, .2, 2.0, mat(grey, { metalness: .6 }))); base.g.children[0].position.set(-.7, -1.32, 0);
    [[-3.2, .6], [-3.2, -.6], [-1.9, .6], [-1.9, -.6], [.2, .8], [.2, -.8]].forEach(p => { const ft = box(.5, .3, .22, mat(grey)); ft.position.set(p[0], -1.12, p[1]); base.g.add(ft); });
    // motor
    const mot = mkPart(pump, 1, [-3.1, .75, .45], [-3.2, 0, 0]); mot.g.add(xa(cyl(.82, .82, 1.9, paintM(BLUE), 48))); mot.g.children[0].position.x = -2.5;
    for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2, f = box(1.7, .13, .06, paintM(DK)); f.position.set(-2.5, Math.cos(a) * .86, Math.sin(a) * .86); f.rotation.x = -a; mot.g.add(f); }
    const eb = xa(cyl(.86, .86, .14, paintM(DK), 48)); eb.position.x = -1.5; mot.g.add(eb); const eb2 = eb.clone(); eb2.position.x = -3.5; mot.g.add(eb2); const cow = xa(cyl(.72, .72, .4, mat(0x20242c, { metalness: .2 }), 36)); cow.position.x = -3.75; mot.g.add(cow); for (let i = 0; i < 5; i++) { const gr = xa(cyl(.5 - i * .1, .5 - i * .1, .03, mat(0x3a404c), 28)); gr.position.x = -3.97; mot.g.add(gr); }
    const feet = box(1.4, .12, 1.4, paintM(DK)); feet.position.set(-2.5, -.9, 0); mot.g.add(feet);
    const eye = new T.Mesh(new T.TorusGeometry(.12, .03, 8, 16), mat(0xcfd5df)); eye.position.set(-2.5, .93, .0); mot.g.add(eye);
    const tbp = mkPart(pump, 2, [-2.3, 1.45, .0], [-3.2, 1.4, 0]); const tb = box(.62, .38, .62, paintM(0x36425a)); tb.position.set(-2.2, 1.12, 0); tbp.g.add(tb); const lamp = new T.Mesh(new T.SphereGeometry(.09, 12, 10), new T.MeshBasicMaterial({ color: 0x555555 })); lamp.position.set(-2.2, 1.36, .0); tbp.g.add(lamp); pump.lamp = lamp; const gland = cyl(.06, .06, .2, mat(0x222), 10); gland.position.set(-2.2, 1.32, .3); tbp.g.add(gland);
    // coupling and guard
    const cp = mkPart(pump, 3, [-1.15, .6, .45], [-2.4, 1.2, 0]); const gd = xa(cyl(.46, .46, .8, mat(yellow, { transparent: true, opacity: .55, metalness: .1, side: T.DoubleSide }), 36)); gd.position.x = -1.15; cp.g.add(gd); const hub1 = xa(cyl(.24, .24, .28, mat(steel), 20)); hub1.position.x = -1.3; cp.g.add(hub1); const hub2 = hub1.clone(); hub2.position.x = -1.0; cp.g.add(hub2); const sp = xa(cyl(.2, .2, .06, mat(0x20242c), 20)); sp.position.x = -1.15; cp.g.add(sp);
    // shaft
    const shp = mkPart(pump, 5, [-.55, .18, .0], [-1.6, 1.6, 0]); const sh = xa(cyl(.11, .11, 2.2, mat(steel, { metalness: .8, roughness: .25 }), 16)); sh.position.x = -.55; shp.g.add(sh);
    // bearing housing
    const bh = mkPart(pump, 4, [-.62, .5, .45], [-1.4, .9, 0]); const bhm = xa(cyl(.44, .44, .7, paintM(0x8793a8), 32)); bhm.position.x = -.62; bh.g.add(bhm); const bf = box(.5, .3, .8, paintM(0x8793a8)); bf.position.set(-.62, -.7, 0); bh.g.add(bf); const bc = xa(cyl(.3, .3, .12, mat(steel), 20)); bc.position.x = -.97; bh.g.add(bc); const oil = new T.Mesh(new T.SphereGeometry(.1, 12, 10), mat(0xe0a63a)); oil.position.set(-.62, .45, 0); bh.g.add(oil);
    // back cover and casing
    const bk = mkPart(pump, 8, [-.12, .85, .45], [-.9, .5, 0]); const bkm = xa(cyl(1.0, 1.0, .12, paintM(BLUE), 48)); bkm.position.x = -.14; bk.g.add(bkm); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = xa(cyl(.045, .045, .22, mat(0x9aa1ad), 8)); b.position.set(-.1, Math.cos(a) * .93, Math.sin(a) * .93); bk.g.add(b); }
    const cs = mkPart(pump, 7, [.3, -.35, 1.0], [0, 0, 0]); const csm = xa(cyl(1.06, 1.06, .62, glass(BLUE), 56)); csm.position.x = .24; cs.g.add(csm); const rim = xa(new T.Mesh(new T.TorusGeometry(1.06, .03, 8, 56), mat(DK))); rim.rotation.set(0, Math.PI / 2, 0); rim.position.x = .56; cs.g.add(rim);
    const dn = cyl(.4, .4, 1.1, glass(BLUE), 28); dn.position.set(.24, 1.45, 0); cs.g.add(dn); flange(.62, 'y', .24, 2.0, 0, cs.g);
    cs.g.add(box(1.3, .3, 1.2, paintM(BLUE))); cs.g.children[cs.g.children.length - 1].position.set(.3, -1.08, 0);
    // impeller
    const imp = mkPart(pump, 6, [.15, .55, .45], [-1.2, 0, 0]); const iw = new T.Group(); iw.rotation.y = Math.PI / 2; iw.position.x = .24; imp.g.add(iw); const spin = new T.Group(); iw.add(spin); pump.spin = spin;
    const bp = cyl(.8, .8, .05, mat(brass, { metalness: .8, roughness: .25 }), 48); bp.rotation.x = Math.PI / 2; bp.position.z = -.15; spin.add(bp);
    for (let v = 0; v < 7; v++) { const pa = [], pb = []; for (let i = 0; i <= 14; i++) { const t = i / 14, r = .24 + t * .54, th = -t * 1.25, dd = .018 / r; pa.push(new T.Vector2(r * Math.cos(th + dd), r * Math.sin(th + dd))); pb.push(new T.Vector2(r * Math.cos(th - dd), r * Math.sin(th - dd))); } const shp2 = new T.Shape(pa.concat(pb.reverse())); const gm = new T.ExtrudeGeometry(shp2, { depth: .3, bevelEnabled: false }); gm.translate(0, 0, -.15); const vm = new T.Mesh(gm, mat(brass, { metalness: .85, roughness: .22 })); vm.rotation.z = v / 7 * Math.PI * 2; spin.add(vm); }
    const sh2 = new T.Mesh(new T.RingGeometry(.3, .8, 48), mat(0xf2d27b, { transparent: true, opacity: .45, side: T.DoubleSide, metalness: .6 })); sh2.position.z = .15; spin.add(sh2);
    const hub = cyl(.16, .16, .55, mat(0xb88a2a, { metalness: .85 }), 20); hub.rotation.x = Math.PI / 2; hub.position.z = -.02; spin.add(hub); const nut = cyl(.09, .09, .08, mat(0x9aa1ad), 6); nut.rotation.x = Math.PI / 2; nut.position.z = .3; spin.add(nut);
    // suction nozzle, valve, pipe
    const sn = mkPart(pump, 9, [1.05, .55, .45], [1.2, 0, 0]); const snm = xa(cyl(.62, .5, 1.0, glass(BLUE), 36)); snm.position.x = 1.1; sn.g.add(snm); flange(.8, 'x', 1.65, 0, 0, sn.g); sn.g.children[sn.g.children.length - 9].position.x = 1.65;
    const sv = mkPart(pump, 10, [2.5, .95, .0], [2.0, .8, 0]); butterfly(sv.g, 'x', 2.5, 0, 0); const spipe = pipeShell(.5, 1.6, 'x'); spipe.position.set(2.5, 0, 0); sv.g.add(spipe); const swater = water(.5, 1.6, 'x', 's'); swater.position.set(2.5, 0, 0); sv.g.add(swater);
    const rv = { n: 14 }; const sp2 = pipeShell(.5, 1.0, 'x'); sp2.position.set(3.55, 0, 0); pump.g.add(sp2); const sw2 = water(.5, 1.0, 'x', 's'); sw2.position.set(3.55, 0, 0); pump.g.add(sw2);
    // discharge riser: nozzle flange at y=2.0, NRV, valve, tee into header
    const nv = mkPart(pump, 11, [.9, 2.65, .0], [1.4, .9, 0]); const rp1 = pipeShell(.4, .6, 'y'); rp1.geometry = new T.CylinderGeometry(.4, .4, .6, 28, 1, true); rp1.position.set(.24, 2.35, 0); nv.g.add(rp1); nrv(nv.g, .24, 2.8, 0);
    const dv = mkPart(pump, 12, [.9, 3.85, .0], [1.6, .9, 0]); const rp2 = new T.Mesh(new T.CylinderGeometry(.4, .4, 1.0, 28, 1, true), glass(0x8793a8)); rp2.position.set(.24, 3.55, 0); dv.g.add(rp2); butterfly(dv.g, 'y', .24, 3.6, 0);
    const rw = water(.4, 2.6, 'y', 'd'); rw.rotation.set(0, 0, 0); rw.position.set(.24, 2.9, 0); pump.g.add(rw);
    // particles
    const NP = 90, geo = new T.BufferGeometry(), pos = new Float32Array(NP * 3); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); const pm = new T.PointsMaterial({ color: 0x9fd0ff, size: .1, transparent: true, opacity: .95 }), pts = new T.Points(geo, pm); pump.g.add(pts); pump.pts = pts; pump.pm = pm; pump.pos = pos; pump.seed = Array.from({ length: NP }, () => [Math.random(), (Math.random() - .5) * 2, (Math.random() - .5) * 2]);
    // label
    const lab = document.createElement('div'); lab.style.cssText = 'position:absolute;padding:2px 8px;border-radius:10px;background:#0b1530dd;color:#fff;font:700 11px IBM Plex Sans,Arial;border:1.5px solid #4a5a78;pointer-events:none;transform:translate(-50%,-50%);white-space:nowrap'; host.appendChild(lab); pump.lab = lab; pump.labA = new T.Vector3(-2.5, 1.95, 0);
    pumps.push(pump);
  }
  // common headers
  const hdr = new T.Group(); G.add(hdr); const zl = (N - 1) * SP + 2.2, zm = (N - 1) * SP / 2;
  const sHead = pipeShell(.62, zl, 'z'); sHead.position.set(4.1, 0, zm); const sHeadW = water(.62, zl, 'z', 's'); sHeadW.position.set(4.1, 0, zm); const hs = mkPartH(13, [4.1, .8, -1.1], [2.0, 0, -1.4], sHead, sHeadW);
  const dHead = pipeShell(.55, zl, 'z'); dHead.position.set(.24, 4.1, zm); const dHeadW = water(.55, zl, 'z', 'd'); dHeadW.position.set(.24, 4.1, zm); const hd = mkPartH(14, [.24, 4.7, -1.1], [0, 1.4, -1.4], dHead, dHeadW);
  [-1, 1].forEach(sd => { const z = zm + sd * zl / 2; const f1 = cyl(.8, .8, .1, paintM(0x7d8aa4), 32); f1.rotation.x = Math.PI / 2; f1.position.set(4.1, 0, z); hs.g.add(f1); const f2 = cyl(.72, .72, .1, paintM(0x7d8aa4), 32); f2.rotation.x = Math.PI / 2; f2.position.set(.24, 4.1, z); hd.g.add(f2); });
  function mkPartH(n, a, ex, ...kids) { const g = new T.Group(); G.add(g); kids.forEach(k => g.add(k)); const p = { n, g, a: new T.Vector3(...a), ex: new T.Vector3(...ex), pump: null, hdr: true }; PLs.push(p); return p; }
  // tie header riser stubs (between pump discharge riser top y=4.1 and header)
  pumps.forEach(pu => { const st1 = new T.Mesh(new T.CylinderGeometry(.4, .4, .5, 28, 1, true), glass(0x8793a8)); st1.position.set(.24, 3.85, pu.k * SP); G.add(st1); });
  const grid = new T.GridHelper(40, 40, 0x294069, 0x1b2c4d); grid.position.y = -1.6; sc.add(grid);
  const PLall = () => pumps.flatMap(p => p.parts).concat(PLs);
  const tags = [], legend = pPartList();
  const mkTag = (n, p) => { const d = document.createElement('div'); d.textContent = n; d.title = (legend.find(q => q[0] === n) || [])[1] || ''; d.style.cssText = 'position:absolute;width:21px;height:21px;border-radius:50%;background:#fff;color:#14213d;font:700 11px IBM Plex Sans,Arial;text-align:center;line-height:17px;border:2px solid #e67e22;pointer-events:none;transform:translate(-50%,-50%);box-shadow:0 1px 3px #0008'; host.appendChild(d); tags.push({ d, p }); };
  pumps[0].parts.sort((a, b) => a.n - b.n).forEach(p => mkTag(p.n, p)); PLs.forEach(p => mkTag(p.n, p));
  function apply() { glassMats.forEach(m => { m.opacity = opt.glass ? .26 : .94; m.depthWrite = !opt.glass; }); }
  apply(); paint();
  let down = null; canvas.onpointerdown = e => { down = [e.clientX, e.clientY, st.ry, st.rx]; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; }; canvas.onpointerup = () => { down = null; canvas.style.cursor = 'grab'; };
  canvas.onpointermove = e => { if (!down) return; st.ry = down[2] + (e.clientX - down[0]) * .008; st.rx = Math.max(-1.5, Math.min(1.5, down[3] + (e.clientY - down[1]) * .006)); };
  canvas.onwheel = e => { e.preventDefault(); st.dist = Math.max(6, Math.min(70, st.dist + e.deltaY * .01 * (1 + N * .3))); };
  const S0 = { n: 1, qp: 40, qb: 50, head: 40, eta: 70, kw: 30, speed: 100, Qt: 40, none: false }; let cur = S0, raf = 0, clock = 0, last = performance.now(), dead = false; const wv = new T.Vector3(), pw = new T.Vector3();
  const along = (pu, u, jitter, dir) => { // param u 0..1 along suction pipe -> impeller spiral -> riser
    let x, y, z, r0 = .32; if (u < .36) { const q = u / .36; x = 4.1 - q * 3.6; y = 0; z = 0; } else if (u < .69) { const q = (u - .36) / .33, rr = .14 + q * .86, ph = q * Math.PI * 2 * dir; x = .24 + (q - .5) * .2; y = rr * Math.cos(ph); z = rr * Math.sin(ph); r0 = .08; } else { const q = (u - .69) / .31; x = .24; y = 1.0 + q * 3.1; z = 0; }
    return [x + jitter[1] * .0, y + jitter[1] * r0, z + jitter[2] * r0];
  };
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame); if (!document.body.contains(host)) { api.dispose(); return; } if (!host.offsetParent) return; const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt; if (opt.spin && !down) st.ry += dt * .6;
    exK += ((opt.ex ? 1 : 0) - exK) * Math.min(1, dt * 4); PLall().forEach(p => p.g.position.copy(p.ex).multiplyScalar(exK)); if (opt.ex && st.dist < D0 + 4) st.dist += (D0 + 4 - st.dist) * Math.min(1, dt * 2.5);
    const d = cur, spd = Math.max(.2, (d.speed || 100) / 100), fl = Math.max(.15, Math.min(1.6, d.qb > 0 ? d.qp / d.qb : 1)), pr = Math.max(0, d.head) * 9.81, rat = Math.max(300, pr * 1.6);
    pumps.forEach(pu => {
      pu.on = pu.k < d.n && !d.none; const tw = pu.on ? 13 * spd : 0; pu.w += (tw - pu.w) * Math.min(1, dt * 2.2); pu.ang += pu.w * dt; pu.spin.rotation.z = pu.ang;
      pu.lamp.material.color.setHex(pu.on ? 0x37d67a : 0xd9534f);
      const NP = pu.seed.length, run = pu.w > .5 && opt.flow && exK < .1, speed = .18 * fl * (pu.w / 13);
      for (let i = 0; i < NP; i++) { const u = (pu.seed[i][0] + clock * speed) % 1, p = along(pu, u, pu.seed[i], 1); pu.pos[i * 3] = p[0]; pu.pos[i * 3 + 1] = p[1]; pu.pos[i * 3 + 2] = p[2]; } pu.pts.geometry.attributes.position.needsUpdate = true; pu.pts.visible = run;
      pu.lab.textContent = 'P' + (pu.k + 1) + (pu.on ? ' running' : ' standby'); pu.lab.style.background = pu.on ? '#0f5a36e6' : '#2b3347e6'; pu.lab.style.borderColor = pu.on ? '#37d67a' : '#5b6579';
    });
    waters.forEach(w => { const run = d.n > 0 && !d.none; w.m.color.copy(v3Color(w.side === 's' ? 15 : pr, rat)); w.m.opacity = opt.flow ? (run ? .5 : .15) : .1; });
    world.rotation.y = st.ry; world.updateMatrixWorld(); cam.position.set(0, Math.sin(st.rx) * st.dist + 1.4, Math.cos(st.rx) * st.dist); cam.up.set(0, 1, 0); cam.lookAt(0, 1.3, 0);
    R.render(sc, cam);
    const cw = canvas.clientWidth, ch = canvas.clientHeight; tags.forEach(t => { wv.copy(t.p.a).addScaledVector(t.p.ex, exK); if (t.p.pump) wv.add(t.p.pump.g.position); wv.applyMatrix4(G.matrixWorld).project(cam); t.d.style.left = ((wv.x * .5 + .5) * cw) + 'px'; t.d.style.top = ((-wv.y * .5 + .5) * ch) + 'px'; t.d.style.display = wv.z < 1 ? '' : 'none'; });
    pumps.forEach(pu => { pw.copy(pu.labA).add(pu.g.position).addScaledVector(pumps[0].parts[0].ex, exK * 0).applyMatrix4(G.matrixWorld).project(cam); pu.lab.style.left = ((pw.x * .5 + .5) * cw) + 'px'; pu.lab.style.top = ((-pw.y * .5 + .5) * ch) + 'px'; pu.lab.style.display = (pw.z < 1 && exK < .3) ? '' : 'none'; });
    info.innerHTML = d.none ? '<b style="color:#ff8a7a">No flow: shut-off head is below the static head</b>' : `<b>${d.n} of ${N} pump${N > 1 ? 's' : ''} running</b> | ${d.txt || ''}`;
  }
  raf = requestAnimationFrame(frame);
  const api = { id, host, legend, update(x) { cur = Object.assign({}, S0, x); }, dispose() { dead = true; cancelAnimationFrame(raf); try { R.dispose(); } catch (e) { } }, snapshot() { return canvas.toDataURL('image/png'); }, setView(k, v) { opt[k] = v; apply(); paint(); } };
  V3.live.push(api); return api;
}
