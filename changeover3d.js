/* 3D model for the pump changeover demo: suction tank, suction valves, pumps (impeller spins), swing check valves (flap opens
   only when the pump pushes harder than the pipe), discharge valves, header and flow meter. Pipe colour = pressure. */
function dmMake(host, o) {
  const T = THREE; v3Dispose('dm3d'); host.innerHTML = ''; host.style.position = 'relative'; host.style.overflow = 'hidden';
  const W = Math.max(380, host.clientWidth || 640), H = 540, canvas = document.createElement('canvas'); host.appendChild(canvas);
  const R = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); R.setSize(W, H, false); canvas.style.cssText = 'width:100%;height:' + H + 'px;border-radius:6px;display:block;touch-action:none;cursor:grab';
  const sc = new T.Scene(); sc.background = new T.Color(0x0f1b33); const cam = new T.PerspectiveCamera(38, W / H, .1, 600);
  sc.add(new T.HemisphereLight(0xffffff, 0x223355, .95)); const dl = new T.DirectionalLight(0xffffff, 1.05); dl.position.set(20, 40, 25); sc.add(dl); const dl2 = new T.DirectionalLight(0x9fc3ff, .5); dl2.position.set(-25, 20, -20); sc.add(dl2);
  const G = new T.Group(); sc.add(G);
  const Ntr = o.Ntr, nm = o.nm, V = (x, y, z) => new T.Vector3(x, y, z), Yv = V(0, 1, 0);
  const mat = (c, p) => new T.MeshStandardMaterial(Object.assign({ color: c, metalness: .4, roughness: .45 }, p || {})), paintM = c => mat(c, { metalness: .3, roughness: .4 });
  const glassMats = [], waters = [], glass = c => { const m = mat(c, { transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false, metalness: .3 }); glassMats.push(m); return m; };
  const cyl = (r1, r2, h, mt, seg) => new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg || 32), mt), box = (w, h, d, mt) => new T.Mesh(new T.BoxGeometry(w, h, d), mt), xa = m => { m.rotation.z = Math.PI / 2; return m; };
  const BLUE = 0x2457b5, steel = 0xc8cfda, brass = 0xe0a63a, grey = 0x6b7587, yellow = 0xf2c14e, bb = new T.Box3();
  // ---------- layout (x along the flow, z across the pump trains) ----------
  const ZS = 6.4, xP = -2.2, yP = 1.5, yH = 4.4, xH = 7.4, xS = -9.6, xN = 1.7, xI = 4.9, xV = -6.7, zT = i => i * ZS, zEnd = zT(Ntr - 1);
  const pr = .46, hr = .56;
  // ---------- pipes ----------
  const pipe = (a, b, r, kind, idx) => { const dv = b.clone().sub(a), len = dv.length(); if (len < .02) return; const q = new T.Quaternion().setFromUnitVectors(Yv, dv.clone().normalize()), mid = a.clone().add(b).multiplyScalar(.5);
    const sh = new T.Mesh(new T.CylinderGeometry(r, r, len, 24, 1, true), glass(0x8793a8)); sh.position.copy(mid); sh.quaternion.copy(q); G.add(sh);
    const wm = new T.MeshStandardMaterial({ color: 0x2f80ed, transparent: true, opacity: .6, emissive: 0x0b2a5c }), w = new T.Mesh(new T.CylinderGeometry(r * .86, r * .86, len, 20), wm); w.position.copy(mid); w.quaternion.copy(q); G.add(w); waters.push({ m: wm, kind, idx }); bb.expandByPoint(a); bb.expandByPoint(b); };
  const joint = (p, r, kind, idx) => { const s = new T.Mesh(new T.SphereGeometry(r * 1.04, 18, 12), glass(0x8793a8)); s.position.copy(p); G.add(s); const wm = new T.MeshStandardMaterial({ color: 0x2f80ed, transparent: true, opacity: .6, emissive: 0x0b2a5c }), w = new T.Mesh(new T.SphereGeometry(r * .88, 14, 10), wm); w.position.copy(p); G.add(w); waters.push({ m: wm, kind, idx }); };
  const flangeAt = (par, ax, pos, r) => { const f = cyl(r, r, .11, paintM(0x7d8aa4), 32); if (ax === 'x') f.rotation.z = Math.PI / 2; else if (ax === 'z') f.rotation.x = Math.PI / 2; f.position.copy(pos); par.add(f); };
  // ---------- equipment (built along x, centred on the origin) ----------
  const hwheel = (par, y, r) => { const w = new T.Mesh(new T.TorusGeometry(r, .05, 8, 24), mat(0x1c3f94)); w.rotation.x = Math.PI / 2; w.position.y = y; par.add(w); const sp = box(r * 2, .05, .05, mat(0x1c3f94)); sp.position.y = y; par.add(sp); const sp2 = sp.clone(); sp2.rotation.y = Math.PI / 2; par.add(sp2); };
  const isoValve = () => { const g = new T.Group(); const b = xa(cyl(.64, .64, .55, paintM(0x4a5a78), 32)); g.add(b); [-.32, .32].forEach(x => flangeAt(g, 'x', V(x, 0, 0), .86)); const st = cyl(.08, .08, 1.0, mat(steel), 10); st.position.y = .95; g.add(st); const gb = box(.55, .45, .55, paintM(0x2f5cc0)); gb.position.y = 1.5; g.add(gb); hwheel(g, 1.85, .42); return g; };
  const fmeter = () => { const g = new T.Group(); const b = xa(cyl(.8, .8, 1.5, paintM(0x4a5a78), 36)); g.add(b); [-.78, .78].forEach(x => flangeAt(g, 'x', V(x, 0, 0), .95)); [-1, 1].forEach(s => { const c2 = cyl(.3, .3, .5, paintM(brass), 20); c2.position.set(0, .2 * s, s * .75); c2.rotation.x = Math.PI / 2; g.add(c2); }); const nk = cyl(.22, .26, .8, paintM(0x4a5a78), 16); nk.position.y = 1.05; g.add(nk); const hd = box(.9, .7, .6, paintM(0x1f5fbf)); hd.position.y = 1.65; g.add(hd); const sc2 = box(.55, .3, .02, mat(0x143d2a, { emissive: 0x37d67a, emissiveIntensity: .8 })); sc2.position.set(0, 1.68, .31); g.add(sc2); return g; };
  const nrvs = [], pumps = [], tags = [], chips = {};
  const chip = (cls, p) => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;padding:2px 8px;border-radius:10px;font:700 10.5px IBM Plex Sans,Arial;color:#fff;border:1.5px solid #4a5a78;white-space:nowrap;pointer-events:none;transform:translate(-50%,-100%);background:#0b1530dd;line-height:1.35;text-align:center'; host.appendChild(d); const t = { d, p }; tags.push(t); return t; };
  const buildNRV = (i) => { const g = new T.Group(); const bd = xa(cyl(.72, .72, 1.6, glass(0x2f5cc0), 32)); g.add(bd); [-.85, .85].forEach(x => flangeAt(g, 'x', V(x, 0, 0), .9)); const bump = new T.Mesh(new T.SphereGeometry(.52, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), paintM(0x2f5cc0)); bump.position.set(-.05, .6, 0); g.add(bump);
    const seat = xa(cyl(.6, .6, .08, mat(steel), 28)); seat.position.x = -.16; g.add(seat);
    const hinge = new T.Group(); hinge.position.set(-.2, .5, 0); g.add(hinge); const pin = cyl(.05, .05, .6, mat(steel), 10); pin.rotation.x = Math.PI / 2; hinge.add(pin);
    const flap = new T.Group(); hinge.add(flap); const fd = xa(cyl(.58, .58, .07, mat(brass, { metalness: .8, roughness: .25 }), 32)); fd.position.set(0, -.5, 0); flap.add(fd); const arm = box(.06, .5, .12, mat(brass)); arm.position.set(0, -.2, 0); flap.add(arm);
    const ar = new T.Mesh(new T.ConeGeometry(.13, .36, 12), mat(0x37d67a)); ar.rotation.z = -Math.PI / 2; ar.position.set(.3, 1.05, 0); g.add(ar); return { g, flap, i, ang: 0, ar }; };
  const buildPump = (i) => {
    const g = new T.Group(); const P = { i, g, w: 0, ang: 0 };
    const base = box(8.6, .3, 2.5, mat(grey, { metalness: .6 })); base.position.set(1.8, .15, 0); g.add(base);
    const foot = box(1.4, .5, 1.5, paintM(0x4a5a78)); foot.position.set(0, .55, 0); g.add(foot);
    const vol = xa(cyl(1.25, 1.25, .95, glass(BLUE), 52)); vol.position.set(0, yP, 0); g.add(vol); const cov = xa(cyl(1.25, 1.25, .12, paintM(BLUE), 44)); cov.position.set(-.5, yP, 0); g.add(cov);
    const cone = xa(cyl(.7, pr, .95, glass(0x8793a8), 28)); cone.position.set(-1.0, yP, 0); g.add(cone); flangeAt(g, 'x', V(-1.45, yP, 0), .72);
    const neck = cyl(.52, .52, 1.3, glass(BLUE), 28); neck.position.set(0, yP + 1.8, 0); g.add(neck); flangeAt(g, 'y', V(0, yP + 2.2, 0), .7);
    // impeller (spins about the pump axis)
    const imp = new T.Group(); imp.position.set(0, yP, 0); g.add(imp); P.imp = imp; const bp = xa(cyl(.95, .95, .06, mat(brass, { metalness: .8, roughness: .25 }), 40)); bp.position.x = .22; imp.add(bp);
    for (let v = 0; v < 7; v++) { const a = v / 7 * Math.PI * 2, vn = box(.5, .7, .06, mat(brass, { metalness: .8, roughness: .25 })); vn.position.set(0, Math.cos(a) * .55, Math.sin(a) * .55); vn.rotation.x = -a; vn.rotation.z = .35; vn.position.x = 0; imp.add(vn); }
    const shr = xa(new T.Mesh(new T.RingGeometry(.28, .92, 40), mat(0xf2d27b, { transparent: true, opacity: .4, side: T.DoubleSide, metalness: .6 }))); shr.rotation.set(0, Math.PI / 2, 0); shr.position.x = -.2; imp.add(shr); const hub = xa(cyl(.2, .2, .7, mat(steel, { metalness: .8 }), 16)); hub.position.x = .2; imp.add(hub);
    const brg = xa(cyl(.5, .5, .9, paintM(0x8793a8), 28)); brg.position.set(.95, yP, 0); g.add(brg); const cg = xa(cyl(.62, .62, .9, mat(yellow, { transparent: true, opacity: .55, metalness: .1, side: T.DoubleSide }), 32)); cg.position.set(1.85, yP, 0); g.add(cg);
    const mot = xa(cyl(1.0, 1.0, 2.7, paintM(BLUE), 40)); mot.position.set(3.6, yP, 0); g.add(mot); for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2, f = box(2.4, .12, .05, paintM(0x1c3f94)); f.position.set(3.6, yP + Math.cos(a) * 1.02, Math.sin(a) * 1.02); f.rotation.x = -a; g.add(f); }
    const cw = xa(cyl(1.0, .9, .5, paintM(0x1c3f94), 40)); cw.position.set(5.2, yP, 0); g.add(cw); const tb = box(.9, .5, .9, paintM(0x1c3f94)); tb.position.set(3.6, yP + 1.2, 0); g.add(tb);
    P.lamp = new T.Mesh(new T.SphereGeometry(.2, 14, 10), new T.MeshStandardMaterial({ color: 0x6b7587, emissive: 0x000000 })); P.lamp.position.set(3.6, yP + 1.65, 0); g.add(P.lamp);
    g.position.set(xP, 0, zT(i)); G.add(g); pumps.push(P); return P; };
  // ---------- tank ----------
  const tk = new T.Group(), tR = 3.5, tHt = 5.6; { const sh = new T.Mesh(new T.CylinderGeometry(tR, tR, tHt, 56, 1, true), glass(0x7f93b8)); sh.position.y = tHt / 2; tk.add(sh); const bt = cyl(tR, tR, .14, paintM(0x4d5d7a), 56); bt.position.y = .07; tk.add(bt);
    const wm = new T.MeshStandardMaterial({ color: 0x2f80ed, transparent: true, opacity: .45, emissive: 0x0b2a5c }), wt = new T.Mesh(new T.CylinderGeometry(tR * .98, tR * .98, tHt * .8, 48), wm); wt.position.y = tHt * .4 + .07; tk.add(wt); const rim = new T.Mesh(new T.TorusGeometry(tR, .08, 8, 56), paintM(0x7d8aa4)); rim.rotation.x = Math.PI / 2; rim.position.y = tHt; tk.add(rim); }
  tk.position.set(-17.2, 0, 0); G.add(tk); bb.expandByObject(tk);
  // trunk from the tank to the suction header
  const tOut = V(-17.2 + tR, yP, 0); pipe(tOut, V(-12.9, yP, 0), pr + .1, 'suc', 0); { const v = isoValve(); v.scale.set(1.1, 1.1, 1.1); v.position.set(-12.2, yP, 0); G.add(v); } pipe(V(-11.5, yP, 0), V(xS, yP, 0), pr + .1, 'suc', 0);
  // suction header + discharge header
  for (let i = 1; i < Ntr; i++) { pipe(V(xS, yP, zT(i - 1)), V(xS, yP, zT(i)), hr, 'suc', 0); pipe(V(xH, yH, zT(i)), V(xH, yH, zT(i - 1)), hr, 'hdr', 0); }
  joint(V(xS, yP, 0), hr, 'suc', 0); joint(V(xH, yH, 0), hr, 'hdr', 0);
  for (let i = 0; i < Ntr; i++) { const z = zT(i);
    if (i) { joint(V(xS, yP, z), hr, 'suc', 0); joint(V(xH, yH, z), hr, 'hdr', 0); }
    // suction branch with its isolating valve
    pipe(V(xS, yP, z), V(xV - .5, yP, z), pr, 'suc', 0); { const v = isoValve(); v.position.set(xV, yP, z); G.add(v); } pipe(V(xV + .5, yP, z), V(xP - 1.45, yP, z), pr, 'suc', 0);
    buildPump(i);
    // discharge: pump casing -> riser -> over the motor -> check valve -> isolating valve -> header
    pipe(V(xP, yP + 2.3, z), V(xP, yH, z), pr, 'pre', i); joint(V(xP, yH, z), pr, 'pre', i); pipe(V(xP, yH, z), V(xN - .85, yH, z), pr, 'pre', i);
    const nv = buildNRV(i); nv.g.position.set(xN, yH, z); G.add(nv.g); nrvs.push(nv);
    pipe(V(xN + .85, yH, z), V(xI - .5, yH, z), pr, 'post', i); { const v = isoValve(); v.position.set(xI, yH, z); G.add(v); } pipe(V(xI + .5, yH, z), V(xH, yH, z), pr, 'post', i);
    // chips
    const pt = chips['p' + i] = chip('p', V(xP + 3.9, .55, z)), gt = chips['g' + i] = chip('g', V(xP, yP + 3.2, z)), nt = chips['n' + i] = chip('n', V(xN, yH + 2.2, z)); void pt; void gt; void nt; }
  // outlet and flow meter
  pipe(V(xH, yH, 0), V(xH, yH, -3.6), hr, 'out', 0); const fmG = fmeter(); fmG.rotation.y = Math.PI / 2; fmG.position.set(xH, yH, -5.0); G.add(fmG); bb.expandByPoint(V(xH, yH + 2, -5)); pipe(V(xH, yH, -6.4), V(xH, yH, -11.5), hr, 'out', 0);
  { const ar = new T.Mesh(new T.ConeGeometry(.6, 1.4, 20), mat(0x37d67a, { emissive: 0x0d4a2a })); ar.rotation.x = -Math.PI / 2; ar.position.set(xH, yH, -12.4); G.add(ar); bb.expandByPoint(V(xH, yH, -13)); }
  chips.pipe = chip('pipe', V(xH, yH + 1.4, 1.5)); chips.fm = chip('fm', V(xH, yH + 3.1, -5)); chips.tank = chip('tank', V(-17.2, tHt + .9, 0)); chips.out = chip('out', V(xH, yH + 1.6, -11.5));
  // floor
  const ctr = bb.getCenter(V(0, 0, 0)), sz = bb.getSize(V(0, 0, 0)); const grid = new T.GridHelper(Math.max(60, Math.hypot(sz.x, sz.z) * 1.6), 60, 0x294069, 0x1b2c4d); grid.position.set(ctr.x, -.02, ctr.z); sc.add(grid);
  // water particles
  const flows = [], addFlow = (pts, getQ) => { const cum = [0]; for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + pts[k].distanceTo(pts[k - 1])); const L = cum[cum.length - 1], n = Math.max(3, Math.round(L / 1.5)), geo = new T.BufferGeometry(), pos = new Float32Array(n * 3); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const pm = new T.PointsMaterial({ color: 0xcfe9ff, size: .26, transparent: true, opacity: .95, depthWrite: false }), obj = new T.Points(geo, pm); obj.frustumCulled = false; G.add(obj); flows.push({ pts, cum, L, n, pos, geo, obj, getQ, phase: Math.random(), seed: Array.from({ length: n }, () => Math.random()) }); };
  addFlow([V(tOut.x, yP, 0), V(xS, yP, 0)], s => s.Q);
  for (let i = 1; i < Ntr; i++) { addFlow([V(xS, yP, zT(i - 1)), V(xS, yP, zT(i))], s => s.q.slice(i).reduce((a, b) => a + b, 0)); addFlow([V(xH, yH, zT(i)), V(xH, yH, zT(i - 1))], s => s.q.slice(i).reduce((a, b) => a + b, 0)); }
  for (let i = 0; i < Ntr; i++) addFlow([V(xS, yP, zT(i)), V(xP, yP, zT(i)), V(xP, yH, zT(i)), V(xH, yH, zT(i))], s => s.q[i]);
  addFlow([V(xH, yH, 0), V(xH, yH, -11.5)], s => s.Q);
  // camera
  const st = { ry: .35, rx: .8, dist: 0 }, goal = { t: ctr.clone(), d: 0 }, tc = ctr.clone(), D0 = Math.max(38, Math.hypot(sz.x, sz.z) * (1 + .08 * (Ntr - 1)) + sz.y * .6); st.dist = goal.d = D0;
  canvas.onpointerdown = e => { st.drag = [e.clientX, e.clientY, st.ry, st.rx]; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; st.spin = false; }; canvas.onpointerup = () => { st.drag = null; canvas.style.cursor = 'grab'; };
  canvas.onpointermove = e => { if (!st.drag) return; st.ry = st.drag[2] - (e.clientX - st.drag[0]) * .008; st.rx = Math.max(-.2, Math.min(1.5, st.drag[3] + (e.clientY - st.drag[1]) * .006)); };
  canvas.onwheel = e => { e.preventDefault(); goal.d = Math.max(6, Math.min(D0 * 2.2, goal.d + e.deltaY * .03 * Math.max(8, goal.d) / 14)); };
  // buttons
  const ui = document.createElement('div'); ui.style.cssText = 'position:absolute;left:8px;top:8px;display:flex;gap:6px;flex-wrap:wrap;max-width:96%'; host.appendChild(ui); const opt = { glass: true, spin: false }, btns = {};
  setTimeout(() => v3PanBind(canvas, ui, (dx, dy) => { const k = st.dist * .0016, cy = Math.cos(st.ry), sy = Math.sin(st.ry), sx = Math.sin(st.rx), cx = Math.cos(st.rx); goal.t.x += -cy * dx * k + (-sx * sy) * dy * k; goal.t.z += sy * dx * k + (-sx * cy) * dy * k; goal.t.y += cx * dy * k; tc.copy(goal.t); }), 0);
  const btn = (t, k) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.style.width = 'auto'; b.onclick = ev => { ev.stopPropagation(); if (k === 'top') { st.rx = 1.5; st.ry = 0; } else if (k === 'reset') { st.ry = .35; st.rx = .8; goal.d = D0; goal.t.copy(ctr); sel.value = ''; opt.spin = false; } else if (k === 'spin') { opt.spin = !opt.spin; } else opt[k] = !opt[k]; paint(); }; ui.appendChild(b); btns[k] = b; return b; };
  const paint = () => { ['glass', 'spin'].forEach(k => { btns[k].style.opacity = opt[k] ? 1 : .6; btns[k].style.outline = opt[k] ? '2px solid #4f8df5' : 'none'; }); glassMats.forEach(m => { m.opacity = opt.glass ? .28 : .92; m.depthWrite = !opt.glass; }); };
  btn('See-through', 'glass'); btn('Spin 360', 'spin'); btn('Top view', 'top'); btn('Reset view', 'reset');
  const sel = document.createElement('select'); sel.className = 'in'; sel.style.cssText = 'width:auto;padding:2px 6px;font-size:12px'; sel.onclick = ev => ev.stopPropagation(); ui.appendChild(sel);
  const zoomTo = [['Zoom to: whole station', ctr, D0], ['Tank', V(-17.2, 2.4, 0), 18], ['Flow meter', V(xH, yH, -5), 12]]; for (let i = 0; i < Ntr; i++) { zoomTo.push([`Pump ${i + 1} (${nm.pumps[i]})`, V(xP + 1.4, yP + 1, zT(i)), 15]); zoomTo.push([`Check valve ${nm.nrv[i]}`, V(xN, yH, zT(i)), 8]); }
  sel.innerHTML = zoomTo.map((z, i) => `<option value="${i}">${z[0]}</option>`).join(''); sel.onchange = () => { const z = zoomTo[+sel.value]; goal.t.copy(z[1]); goal.d = z[2]; opt.spin = false; paint(); };
  paint();
  // ---------- live state ----------
  let cur = null, raf = 0, dead = false, last = performance.now(), clock = 0; const tmp = new T.Color(), wv = V(0, 0, 0);
  const pcol = h => tmp.setHSL(.62 * (1 - Math.max(0, Math.min(1, h / o.hmax))), .8, .5);
  const qref = Math.max(1, o.qmax);
  function chipSet(t, html, bg, bd) { if (t.html !== html) { t.d.innerHTML = html; t.html = html; } t.d.style.background = bg; t.d.style.borderColor = bd; }
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame); if (!document.body.contains(host)) { api.dispose(); return; } if (!host.offsetParent) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt; const s = cur; if (opt.spin) st.ry += dt * .6;
    if (s) {
      pumps.forEach((p, i) => { const sf = s.sf[i] || 0; p.w += (sf * 24 - p.w) * Math.min(1, dt * 4); p.ang += p.w * dt; p.imp.rotation.x = p.ang; const on = sf > .02; p.lamp.material.color.setHex(on ? 0x37d67a : 0x6b7587); p.lamp.material.emissive.setHex(on ? 0x1aa35a : 0x000000); });
      nrvs.forEach(nv => { const i = nv.i, open = s.open[i], tgt = open ? .22 + .95 * Math.min(1, (s.q[i] || 0) / Math.max(.5, qref * .45)) : 0; nv.ang += (tgt - nv.ang) * Math.min(1, dt * (open ? 6 : 16)); nv.flap.rotation.z = nv.ang; nv.ar.visible = open; });
      waters.forEach(w => { let h = 4; if (w.kind === 'pre') h = s.open[w.idx] ? s.H : Math.min(s.push[w.idx], s.H); else if (w.kind === 'post' || w.kind === 'hdr' || w.kind === 'out') h = s.H; w.m.color.copy(pcol(h)); w.m.emissive.copy(pcol(h)).multiplyScalar(.28); });
      flows.forEach(f => { const q = f.getQ(s); f.obj.visible = q > .02; if (!f.obj.visible) return; f.phase = (f.phase + dt * Math.min(7, 1.2 + 6 * q / qref) / f.L) % 1; for (let k = 0; k < f.n; k++) { const u = ((f.seed[k] + f.phase * 1) % 1) * f.L; let a = 1; while (a < f.cum.length - 1 && f.cum[a] < u) a++; const t0 = f.cum[a - 1], t1 = f.cum[a], tt = t1 > t0 ? (u - t0) / (t1 - t0) : 0, p0 = f.pts[a - 1], p1 = f.pts[a]; f.pos[k * 3] = p0.x + (p1.x - p0.x) * tt; f.pos[k * 3 + 1] = p0.y + (p1.y - p0.y) * tt; f.pos[k * 3 + 2] = p0.z + (p1.z - p0.z) * tt; } f.geo.attributes.position.needsUpdate = true; });
    }
    const kk = Math.min(1, dt * 4); tc.lerp(goal.t, kk); st.dist += (goal.d - st.dist) * kk;
    cam.position.set(tc.x + st.dist * Math.cos(st.rx) * Math.sin(st.ry), tc.y + st.dist * Math.sin(st.rx), tc.z + st.dist * Math.cos(st.rx) * Math.cos(st.ry)); cam.lookAt(tc); cam.updateMatrixWorld();
    const cw = canvas.clientWidth, ch = canvas.clientHeight; tags.forEach(t => { wv.copy(t.p).project(cam); t.d.style.left = ((wv.x * .5 + .5) * cw) + 'px'; t.d.style.top = ((-wv.y * .5 + .5) * ch) + 'px'; t.d.style.display = (wv.z > 1 || wv.z < -1) ? 'none' : 'block'; });
    R.render(sc, cam);
  }
  raf = requestAnimationFrame(frame);
  const api = { id: 'dm3d', host, update(s) { cur = s; const f1 = v => v.toFixed(1);
      for (let i = 0; i < Ntr; i++) { const sf = s.sf[i] || 0, op = s.open[i], gh = op ? s.H : Math.min(s.push[i], s.H), changing = i === s.sub;
        chipSet(chips['p' + i], `${esc(nm.pumps[i])}${nm.demo[i] ? ' <span style="opacity:.75">(demo)</span>' : ''}<br>${sf > .02 ? 'running ' + Math.round(sf * 100) + '%' : 'stopped'}`, sf > .02 ? '#0f5a36e6' : '#2b3347e6', sf > .02 ? '#37d67a' : '#5b6579');
        chipSet(chips['g' + i], `gauge ${f1(gh)} m`, changing ? '#7a4a06e6' : '#1b2a4ee6', changing ? '#f2a93b' : '#4a5a78');
        chipSet(chips['n' + i], `${esc(nm.nrv[i])}<br>${op ? 'OPEN' : 'SHUT'}`, op ? '#0f5a36e6' : '#7a1d1de6', op ? '#37d67a' : '#ff6b5e'); }
      chipSet(chips.pipe, `pipe pressure ${f1(s.H)} m`, '#14213de6', '#8aa4d6'); chipSet(chips.fm, `${esc(nm.fm)}<br>${fr(s.Q, 1)} ${fL()}`, '#14213de6', '#8aa4d6'); chipSet(chips.tank, esc(nm.tank), '#14213de6', '#8aa4d6'); chipSet(chips.out, 'to pipeline', '#14213de6', '#8aa4d6'); },
    dispose() { dead = true; cancelAnimationFrame(raf); try { R.dispose(); } catch (e) { } }, snapshot() { return canvas.toDataURL('image/png'); }, setView(ry, rx, d) { st.ry = ry; st.rx = rx; if (d) { st.dist = goal.d = d; } } };
  V3.live.push(api); return api;
}
