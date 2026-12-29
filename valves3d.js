/* 3D valve model (three.js). Cut-away body, visible disc / ball / plug, actuator, pilot circuit, exploded-parts view,
   numbered call-outs with a shared parts list (vPartList) used by the 2D drawing too. Drag = orbit, wheel = zoom. */
function v3Supported() { try { const c = document.createElement('canvas'); return !!(window.THREE && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (x) { return false; } }
const V3 = { live: [] };
function v3Dispose(id) { V3.live = V3.live.filter(o => { if (!id || o.id === id || !document.body.contains(o.host)) { o.dispose(); return false; } return true; }); }

/* Shift the view sideways / up / down in a 3D viewer: 'Move view' toggle (then drag), Shift-drag, right-drag, sideways wheel / trackpad swipe, and four arrow buttons.
   panBy(dx, dy) moves the picture by that many screen pixels. */
function v3PanBind(canvas, ui, panBy, white) {
  let mode = false, pd = null; const od = canvas.onpointerdown, om = canvas.onpointermove, ou = canvas.onpointerup, ow = canvas.onwheel;
  const mk = (t, title, fn) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.title = title; b.onclick = ev => { ev.stopPropagation(); fn(b); }; ui.appendChild(b); return b; };
  const tg = mk('Move view', 'Turn on, then drag to slide the model left, right, up or down (Shift-drag or right-drag does the same)', b => { mode = !mode; b.style.outline = mode ? '2px solid #4f8df5' : 'none'; b.style.opacity = mode ? 1 : .8; });
  [['\u25C0', 'left', -70, 0], ['\u25B6', 'right', 70, 0], ['\u25B2', 'up', 0, -70], ['\u25BC', 'down', 0, 70]].forEach(q => { const b = mk(q[0], 'Shift the view ' + q[1], () => { }); let tm = null, iv = null; const go = () => panBy(q[2], q[3]); b.onpointerdown = ev => { ev.stopPropagation(); go(); tm = setTimeout(() => { iv = setInterval(go, 70); }, 350); }; b.onpointerup = b.onpointerleave = () => { clearTimeout(tm); clearInterval(iv); }; b.onclick = ev => ev.stopPropagation(); });
  canvas.oncontextmenu = e => e.preventDefault();
  canvas.onpointerdown = e => { if (mode || e.shiftKey || e.button === 2 || e.button === 1) { pd = { x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (er) { } canvas.style.cursor = 'move'; return; } od && od(e); };
  canvas.onpointermove = e => { if (pd) { panBy(e.clientX - pd.x, e.clientY - pd.y); pd.x = e.clientX; pd.y = e.clientY; return; } om && om(e); };
  canvas.onpointerup = e => { if (pd) { pd = null; canvas.style.cursor = 'grab'; return; } ou && ou(e); };
  canvas.onwheel = e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * .6 && Math.abs(e.deltaX) > 2) { e.preventDefault(); panBy(-e.deltaX * .6, 0); return; } ow && ow(e); };
}
function v3Color(p, rating) { const T = THREE, c = new T.Color(); if (p < -20) c.setHSL(.78, .7, .5); else { const f = Math.max(0, Math.min(1.2, p / Math.max(100, rating))); c.setHSL(.6 - .6 * Math.min(1, f), .8, .5); } return c; }
/* the parts list: [number, name, what it does] shared by the 3D call-outs, the 2D drawing and the legend */
function vPartList(s) {
  if (s.body === 'globe' && s.top === 'diaphragm') return [[1, 'Valve body', 'Cast ductile iron, flanged, epoxy coated'], [2, 'Seat ring', 'Stainless seat the plug closes on'], [3, 'Plug (disc) and rolling diaphragm', 'Moves up and down; the diaphragm seals the control chamber'], [4, 'Cover (bonnet)', 'Bolted cover that forms the control chamber'], [5, 'Main spring', 'Pushes the plug onto the seat when the chamber is pressurised'], [6, 'Position indicator', 'Rod that shows how far the plug has lifted'], [7, 'Pilot valve', 'Senses downstream pressure and sets the set point'], [8, 'Needle valves', 'Set how fast the valve opens and closes'], [9, 'Control tubing', 'Inlet supply, sense and drain lines'], [10, 'Strainer', 'Protects the pilot from debris'], [11, 'Inlet flange and bolts', 'Upstream connection'], [12, 'Outlet flange and bolts', 'Downstream connection']];
  if (s.body === 'globe') return [[1, 'Valve body', 'Cast globe body, flanged'], [2, 'Seat ring', 'Replaceable seat'], [3, 'Contoured plug', 'Characterised plug that throttles the flow'], [4, 'Stem', 'Moves the plug'], [5, 'Bonnet and packing gland', 'Seals the stem'], [6, 'Yoke', 'Carries the actuator'], [7, 'Linear actuator (Rotork-type)', 'Drives the stem'], [8, 'Electric motor', 'Powers the actuator'], [9, 'Handwheel', 'Manual override'], [10, 'Position indicator', 'Shows opening'], [11, 'Inlet flange and bolts', 'Upstream connection'], [12, 'Outlet flange and bolts', 'Downstream connection']];
  const ball = s.body === 'ball';
  return [[1, 'Valve body', ball ? 'Split body, flanged' : 'Wafer or lug body, flanged'], [2, ball ? 'Seat rings (PTFE)' : 'Resilient seat liner', 'Seals the ' + (ball ? 'ball' : 'disc') + ' when closed'], [3, ball ? 'V-notch ball' : 'Butterfly disc (blade)', 'Turns a quarter turn to throttle the flow'], [4, 'Stem', 'Turns the ' + (ball ? 'ball' : 'disc')], [5, 'Stem bearing and gland', 'Seals and guides the stem'], [6, 'Mounting flange (ISO 5211)', 'Joins the actuator to the body'], [7, 'Gearbox and position indicator', 'Turns the motor into a quarter turn'], [8, 'Electric motor', 'Powers the actuator'], [9, 'Handwheel', 'Manual override'], [10, 'Terminal box', 'Power and signal connections'], [11, 'PID controller', 'Holds the pressure or flow set point'], [12, 'Pressure transmitter', 'Measures the controlled pressure'], [13, '4-20 mA signal cable', 'Carries the signal to the controller'], [14, 'Inlet flange and bolts', 'Upstream connection'], [15, 'Outlet flange and bolts', 'Downstream connection']];
}
function v3Make(host, s, id) {
  const T = THREE; v3Dispose(id); host.innerHTML = ''; host.style.position = 'relative'; host.style.overflow = 'hidden';
  const W = Math.max(360, host.clientWidth || 640), H = 480, canvas = document.createElement('canvas'); host.appendChild(canvas);
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true }); R.setSize(W, H, false); R.localClippingEnabled = true; canvas.style.cssText = 'width:100%;height:' + H + 'px;border-radius:6px;display:block;touch-action:none;cursor:grab';
  const sc = new T.Scene(); sc.background = new T.Color(0x0f1b33); const cam = new T.PerspectiveCamera(40, W / H, .1, 100);
  sc.add(new T.HemisphereLight(0xffffff, 0x223355, .95)); const dl = new T.DirectionalLight(0xffffff, 1.0); dl.position.set(4, 6, 5); sc.add(dl); const dl2 = new T.DirectionalLight(0x9fc3ff, .45); dl2.position.set(-5, 2, -4); sc.add(dl2);
  const G = new T.Group(); sc.add(G); const tall = !(s.body === 'globe' && s.top === 'diaphragm'), D0 = (tall ? 12 : 9.5) * Math.max(1, 1.25 / (W / H)), st = { ry: -.6, rx: .32, dist: D0 };
  const ui = document.createElement('div'); ui.style.cssText = 'position:absolute;left:8px;top:8px;display:flex;gap:6px;flex-wrap:wrap;max-width:96%'; const info = document.createElement('div'); info.style.cssText = 'position:absolute;left:8px;bottom:8px;right:8px;font:12px IBM Plex Sans,Arial;color:#dbe6ff;pointer-events:none;text-shadow:0 1px 2px #000'; host.appendChild(ui); host.appendChild(info);
  const opt = { cut: true, flow: true, spin: false, ex: false }; let exK = 0; const btns = {};
  const btn = (t, k) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.onclick = ev => { ev.stopPropagation(); if (k === 'top') { st.rx = 1.5; } else if (k === 'reset') { st.ry = -.6; st.rx = .32; st.dist = D0; opt.spin = false; } else { opt[k] = !opt[k]; apply(); } paint(); }; ui.appendChild(b); btns[k] = b; return b; };
  btn('Cut-away', 'cut'); btn('Exploded parts', 'ex'); btn('Water flow', 'flow'); btn('Spin 360', 'spin'); btn('Top view', 'top'); btn('Reset view', 'reset');
  const paint = () => ['cut', 'ex', 'flow', 'spin'].forEach(k => { btns[k].style.opacity = opt[k] ? 1 : .55; btns[k].style.outline = opt[k] ? '2px solid #4f8df5' : 'none'; });
  const plane = new T.Plane(new T.Vector3(0, 0, -1), 0), clipMats = [];
  const mat = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: c, metalness: .45, roughness: .42 }, o || {}));
  const cm = (c, o) => { const m = mat(c, Object.assign({ side: T.DoubleSide, metalness: .3, roughness: .5 }, o || {})); clipMats.push(m); return m; };
  const steel = 0xcfd5df, brass = 0xe0a63a, dark = 0x22262e, rubber = 0x15171b, ptfe = 0xf2f2ee;
  const bodyCol = s.body === 'globe' && s.top === 'diaphragm' ? 0x1f5fbf : 0x5c6b86, actCol = 0x2f6fd6;
  const PL = [], part = (n, anchor, ex) => { const g = new T.Group(); G.add(g); PL.push({ n, g, a: new T.Vector3(...anchor), ex: new T.Vector3(...ex) }); return g; };
  const cyl = (r1, r2, h, mt, seg) => new T.Mesh(new T.CylinderGeometry(r1, r2, h, seg || 40), mt), xaxis = m => { m.rotation.z = Math.PI / 2; return m; };
  const lathe = (pts, mt) => new T.Mesh(new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), 48), mt);
  const L = 3.4, PR = .5, FR = .84; const waters = [], pipes = [];
  const xv = s.body === 'globe' ? 1.35 : s.body === 'ball' ? .95 : .62;
  // flanges, bolts, gaskets, and the pipe on each side
  const pi = (sd) => {
    const g = new T.Group(); const x0 = sd * xv;
    const sh = xaxis(cyl(PR + .05, PR + .05, L, cm(0x8793a8), 40)); sh.geometry.dispose(); sh.geometry = new T.CylinderGeometry(PR + .05, PR + .05, L, 40, 1, true); sh.position.x = x0 + sd * L / 2; g.add(sh);
    const ring = (r0, r1, h, mt) => xaxis(new T.Mesh(new T.LatheGeometry([[r0, -h / 2], [r0, h / 2], [r1, h / 2], [r1, -h / 2], [r0, -h / 2]].map(p => new T.Vector2(p[0], p[1])), 48), mt)); const fl = ring(PR * .98, FR, .16, cm(0x7d8aa4)); fl.position.x = x0 + sd * .08; g.add(fl);
    const gk = ring(PR * .98, FR * .9, .035, mat(rubber, { side: T.DoubleSide })); gk.position.x = x0 - sd * .01; g.add(gk);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, b = xaxis(cyl(.045, .045, .46, mat(0x9aa1ad), 8)); b.position.set(x0 + sd * .05, Math.cos(a) * FR * .8, Math.sin(a) * FR * .8); g.add(b); const nt = xaxis(cyl(.085, .085, .07, mat(0x7b828e), 6)); nt.position.set(x0 + sd * .29, Math.cos(a) * FR * .8, Math.sin(a) * FR * .8); g.add(nt); }
    const NS = 10; for (let i = 0; i < NS; i++) { const wm = new T.MeshStandardMaterial({ color: 0x2f80ed, transparent: true, opacity: .5, emissive: 0x0b2a5c }), w = xaxis(cyl(PR * .92, PR * .92, L / NS * .98, wm, 28)); w.position.x = x0 + sd * (i + .5) * L / NS; g.add(w); waters.push({ m: wm, mesh: w, sd, d: (i + .5) * L / NS }); }
    return g;
  };
  { const g = part(s.body === 'globe' ? 11 : s.body === 'ball' ? 14 : 14, [-xv - 1.4, .75, 0], [-1.3, 0, 0]); g.add(pi(-1)); const g2 = part(s.body === 'globe' ? 12 : 15, [xv + 1.4, .75, 0], [1.3, 0, 0]); g2.add(pi(1)); }
  const mov = {}, pipePath = [];
  const tube = (pts, col, rad) => { const cv = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))); const m = new T.Mesh(new T.TubeGeometry(cv, 24, rad || .035, 8, false), new T.MeshStandardMaterial({ color: col, metalness: .2, roughness: .4 })); return m; };
  const handwheel = (g, x, y, z, ax) => { const w = new T.Mesh(new T.TorusGeometry(.34, .045, 10, 28), mat(0x1c3f94)); w.position.set(x, y, z); w.rotation.y = Math.PI / 2; g.add(w); for (let i = 0; i < 4; i++) { const sp = cyl(.025, .025, .68, mat(0x1c3f94), 6); sp.position.set(x, y, z); sp.rotation.set(i * Math.PI / 4, 0, 0); sp.rotation.x = 0; sp.rotation.z = 0; sp.rotation.x = i * Math.PI / 4; sp.geometry.rotateZ(Math.PI / 2); g.add(sp); sp.rotation.set(0, 0, 0); } const hub = xaxis(cyl(.08, .08, .18, mat(0x14213d), 12)); hub.position.set(x + .1, y, z); g.add(hub); };
  if (s.body === 'globe') {
    const body = part(1, [0, -.55, 1.0], [0, -1.2, 0]);
    body.add(lathe([[.0, -.7], [.98, -.7], [1.02, 0], [.98, .7], [.8, .78], [.0, .78]].map(p => [p[0], p[1]]), cm(bodyCol)));
    const lobe = xaxis(new T.Mesh(new T.CylinderGeometry(.66, .66, 1.0, 36, 1, true), cm(bodyCol))); lobe.position.x = -1.0; body.add(lobe); const lobe2 = lobe.clone(); lobe2.position.x = 1.0; body.add(lobe2);
    body.add((() => { const w = cyl(.78, .78, 1.0, cm(0x6a748a), 36); w.geometry.dispose(); w.geometry = new T.CylinderGeometry(.78, .78, .9, 36, 1, true); w.position.y = -.2; return w; })());
    const seat = part(2, [.45, -.08, .5], [0, -.7, 0]); const sr = new T.Mesh(new T.TorusGeometry(.5, .08, 12, 40), mat(steel)); sr.rotation.x = Math.PI / 2; sr.position.y = -.05; seat.add(sr);
    mov.plugG = part(3, [0, .25, .62], [0, .9, 0]); mov.plug = cyl(.62, .66, .16, mat(brass)); mov.plugG.add(mov.plug); mov.plugSkirt = cyl(.45, .6, .22, mat(brass)); mov.plugSkirt.position.y = -.17; mov.plugG.add(mov.plugSkirt);
    if (s.top === 'diaphragm') {
      mov.dia = cyl(.86, .86, .035, mat(0x1c1c22)); mov.plugG.add(mov.dia);
      const cov = part(4, [-.7, 1.1, .6], [0, 2.2, 0]); cov.add(lathe([[.0, .75], [.98, .75], [.9, .85], [.6, 1.25], [.0, 1.4]], cm(bodyCol))); const bolts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = cyl(.045, .045, .2, mat(0x9aa1ad), 8); b.position.set(Math.cos(a) * .92, .83, Math.sin(a) * .92); cov.add(b); }
      const spr = part(5, [.3, 1.05, .1], [0, 1.3, 0]); const hel = []; for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 12; hel.push(new T.Vector3(Math.cos(a) * .4, i / 90, Math.sin(a) * .4)); } mov.spring = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(hel), 180, .035, 6), mat(0xe8e8e8)); spr.add(mov.spring);
      mov.rod = part(6, [0, 2.25, 0], [0, 2.8, 0]); const rd = cyl(.05, .05, 1, mat(0xc0c4cc), 10); rd.position.y = .5; mov.rod.add(rd); mov.rodCap = cyl(.09, .09, .1, mat(0xe74c3c), 12); mov.rod.add(mov.rodCap); mov.rodBar = rd;
      const pg = part(7, [1.0, 1.7, .55], [1.5, .9, .8]); const pb = new T.Mesh(new T.BoxGeometry(.75, .55, .5), mat(0xe67e22)); pb.position.set(.95, 1.55, .55); pg.add(pb); const pc = cyl(.16, .16, .3, mat(0xbf5f10), 16); pc.position.set(.95, 1.95, .55); pg.add(pc);
      const ng = part(8, [-.35, 1.65, .5], [-1.2, .9, .8]); [[-.75, 1.45, .55], [.35, 1.43, .42]].forEach(p => { const n = new T.Mesh(new T.ConeGeometry(.1, .22, 12), mat(0x222222)); n.position.set(...p); n.rotation.z = Math.PI; ng.add(n); const k = cyl(.04, .04, .14, mat(0xdddddd), 8); k.position.set(p[0], p[1] + .15, p[2]); ng.add(k); });
      const tg = part(9, [-.95, .95, .6], [-.9, .3, 1.0]); const t1 = tube([[-.95, -.1, .6], [-.95, 1.2, .6], [-.6, 1.55, .5], [-.3, 1.5, .25], [-.1, 1.15, .1]], 0x2f80ed), t2 = tube([[.6, 1.55, .5], [.3, 1.4, .3], [.1, 1.1, .1]], 0x7fb2f5), t3 = tube([[1.25, 1.55, .55], [1.25, .2, .6], [1.25, 0, .6]], 0x7fb2f5), t4 = tube([[.95, 1.35, .55], [.6, 1.1, .4], [.3, .9, .2]], 0x7fb2f5); [t1, t2, t3, t4].forEach(t => tg.add(t)); mov.tubes = [t1, t2, t3, t4];
      const sg = part(10, [-.95, .55, .62], [-1.1, -.2, 1.0]); const strn = cyl(.1, .1, .32, mat(0xdddddd), 14); strn.position.set(-.95, .55, .6); sg.add(strn);
    } else {
      mov.stemG = part(4, [.2, 1.6, 0], [0, 1.3, 0]); mov.stem = cyl(.07, .07, 1, mat(0xc0c4cc), 12); mov.stemG.add(mov.stem);
      const bn = part(5, [.5, 1.0, .45], [0, .9, 0]); bn.add(lathe([[.0, .78], [.5, .78], [.5, 1.15], [.2, 1.25], [.0, 1.25]], cm(bodyCol))); const gl = cyl(.2, .2, .2, mat(steel), 16); gl.position.y = 1.35; bn.add(gl);
      const yk = part(6, [.62, 1.9, 0], [0, 1.8, 0]); [-.4, .4].forEach(x => { const r = cyl(.05, .05, 1.0, mat(0x6e7b95), 8); r.position.set(x, 1.8, 0); yk.add(r); });
      const act = part(7, [0, 3.15, .45], [0, 2.7, 0]); const ab = new T.Mesh(new T.BoxGeometry(1.1, .75, .8), mat(actCol)); ab.position.set(0, 2.75, 0); act.add(ab); const cp = cyl(.3, .3, .35, mat(0x1c3f94), 20); cp.position.set(0, 3.3, 0); act.add(cp);
      const mt = part(8, [1.25, 2.85, 0], [1.9, 1.4, 0]); const mc = xaxis(cyl(.26, .26, .9, mat(0x2f5cc0), 20)); mc.position.set(1.0, 2.75, 0); mt.add(mc); for (let i = 0; i < 6; i++) { const fin = new T.Mesh(new T.BoxGeometry(.06, .6, .02), mat(0x1c3f94)); fin.position.set(.75 + i * .08, 2.75, .27); mt.add(fin); }
      const hw = part(9, [-1.0, 2.85, 0], [-1.9, 1.4, 0]); handwheel(hw, -.7, 2.75, 0);
      const pi2 = part(10, [0, 3.55, .1], [0, 3.5, 0]); mov.dial = cyl(.26, .26, .06, mat(0xffffff), 24); mov.dial.rotation.x = Math.PI / 2; mov.dial.position.set(0, 2.75, .42); pi2.add(mov.dial); mov.needle = new T.Mesh(new T.BoxGeometry(.02, .2, .02), mat(0xc0392b)); pi2.add(mov.needle);
    }
    pipePath.push([-xv - 2, 0, 0], [-xv, 0, 0], [-.7, 0, 0], [-.35, .1, 0], [-.3, .45, 0], [0, .62, 0], [.3, .45, 0], [.35, .1, 0], [.7, 0, 0], [xv, 0, 0], [xv + 2, 0, 0]);
  } else {
    const ball = s.body === 'ball', hb = ball ? .95 : .55, rb = ball ? .98 : .78;
    const body = part(1, [0, -.95, 0], [0, -1.6, 0]);
    body.add(xaxis(new T.Mesh(new T.LatheGeometry([[.6, -hb], [rb, -hb], [rb, hb], [.6, hb]].map(p => new T.Vector2(p[0], p[1])), 48), cm(bodyCol)))); [-1, 1].forEach(sd => { const rg = xaxis(cyl(rb + .06, rb + .06, .1, cm(bodyCol))); rg.position.x = sd * (hb - .05); body.add(rg); });
    const neck = cyl(.3, .36, .6, cm(bodyCol), 24); neck.position.y = rb + .15; body.add(neck); const nf = cyl(.45, .45, .1, cm(bodyCol), 24); nf.position.y = rb + .5; body.add(nf);
    const seat = part(2, [0, -.4, .55], [0, -.9, 1.2]);
    if (ball) { [-1, 1].forEach(sd => { const sr = xaxis(cyl(.66, .66, .12, mat(ptfe))); sr.position.x = sd * .55; sr.geometry.dispose(); sr.geometry = new T.CylinderGeometry(.66, .66, .12, 40, 1, true); seat.add(sr); }); }
    else { const li = xaxis(new T.Mesh(new T.LatheGeometry([[.6, -.28], [.72, -.28], [.72, .28], [.6, .28]].map(p => new T.Vector2(p[0], p[1])), 48), mat(rubber, { side: T.DoubleSide, metalness: .1, roughness: .8 }))); seat.add(li); }
    const bl = part(3, [0, .25, .5], [0, 0, 2.0]); mov.rotG = new T.Group(); bl.add(mov.rotG);
    if (ball) { const sph = new T.Mesh(new T.SphereGeometry(.72, 40, 28), mat(0xdfe5ee, { metalness: .6, roughness: .25, side: T.DoubleSide })); mov.rotG.add(sph); const ho = xaxis(cyl(.44, .44, 1.6, mat(0x2a3142, { side: T.DoubleSide }), 32)); ho.geometry.dispose(); ho.geometry = new T.CylinderGeometry(.44, .44, 1.6, 32, 1, true); mov.rotG.add(ho); const vn = new T.Mesh(new T.ConeGeometry(.3, .5, 4, 1, true), mat(0xffb347, { side: T.DoubleSide })); vn.rotation.z = -Math.PI / 2; vn.position.x = -.7; mov.rotG.add(vn); }
    else { const lens = new T.Mesh(new T.SphereGeometry(1, 40, 24), mat(brass, { metalness: .75, roughness: .22 })); lens.scale.set(.11, .6, .6); mov.rotG.add(lens); const edge = new T.Mesh(new T.TorusGeometry(.6, .03, 8, 48), mat(0xf2d27b, { metalness: .8, roughness: .2 })); edge.rotation.y = Math.PI / 2; edge.scale.set(1, 1, 1); mov.rotG.add(edge); }
    const sh = part(4, [.12, 1.55, 0], [0, 1.9, 0]); const sh0 = cyl(.075, .075, 2.9, mat(0xc0c4cc), 14); sh0.position.y = .55; mov.rotG.add(cyl(.075, .075, 1.3, mat(0xc0c4cc), 14)); mov.rotG.children[mov.rotG.children.length - 1].position.y = 0; sh.add(sh0);
    const gl = part(5, [.45, 1.25, .45], [0, 1.1, 0]); const gg = cyl(.18, .18, .26, mat(steel), 20); gg.position.y = rb + .1 + .72; gl.add(gg); const gr = cyl(.24, .24, .06, mat(0x8a919c), 20); gr.position.y = rb + .86; gl.add(gr);
    const mf = part(6, [.55, 1.95, .35], [0, 1.9, 0]); const mp = cyl(.5, .5, .08, mat(0x8a919c), 28); mp.position.y = 1.5; mf.add(mp); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, b = cyl(.035, .035, .14, mat(0x9aa1ad), 8); b.position.set(Math.cos(a) * .38, 1.56, Math.sin(a) * .38); mf.add(b); }
    const gb = part(7, [0, 2.95, .5], [0, 2.9, 0]); const gx = new T.Mesh(new T.BoxGeometry(1.0, .7, .8), mat(actCol)); gx.position.y = 1.95; gb.add(gx); const gdome = cyl(.3, .3, .3, mat(0x1c3f94), 20); gdome.position.y = 2.45; gb.add(gdome);
    mov.dial = cyl(.27, .27, .06, mat(0xffffff), 24); mov.dial.rotation.x = Math.PI / 2; mov.dial.position.set(0, 1.95, .43); gb.add(mov.dial); mov.needle = new T.Mesh(new T.BoxGeometry(.02, .2, .02), mat(0xc0392b)); gb.add(mov.needle);
    const mt = part(8, [1.3, 2.2, 0], [1.9, 1.6, 0]); const mc = xaxis(cyl(.25, .25, .9, mat(0x2f5cc0), 20)); mc.position.set(1.0, 1.95, 0); mt.add(mc); for (let i = 0; i < 6; i++) { const fin = new T.Mesh(new T.BoxGeometry(.06, .6, .02), mat(0x1c3f94)); fin.position.set(.75 + i * .08, 1.95, .26); mt.add(fin); }
    const hw = part(9, [-1.0, 2.15, 0], [-1.9, 1.6, 0]); handwheel(hw, -.75, 1.95, 0);
    const tb = part(10, [.35, 2.5, -.3], [.4, 2.9, -.9]); const tbx = new T.Mesh(new T.BoxGeometry(.45, .32, .4), mat(0x6e7b95)); tbx.position.set(.35, 2.2, -.45); tb.add(tbx);
    const ct = part(11, [2.9, 2.95, -.2], [1.9, 2.4, -.6]); const ctl = new T.Mesh(new T.BoxGeometry(1.1, .8, .5), mat(0x7b3fb8)); ctl.position.set(2.9, 2.5, -.2); ct.add(ctl); const scr = new T.Mesh(new T.BoxGeometry(.7, .35, .02), mat(0x0d3b2e, { emissive: 0x0d5b3e })); scr.position.set(2.9, 2.55, .06); ct.add(scr);
    const pt = part(12, [2.6, .98, 0], [1.4, 1.0, 1.0]); const ptb = cyl(.12, .12, .42, mat(0x7b3fb8), 16); ptb.position.set(2.6, .75, 0); pt.add(ptb); const pth = new T.Mesh(new T.SphereGeometry(.2, 16, 12), mat(0x7b3fb8)); pth.position.set(2.6, 1.0, 0); pt.add(pth);
    const cg = part(13, [2.55, 1.7, -.15], [1.2, 1.4, -.9]); const tdw = tube([[2.6, 1.05, 0], [2.6, 1.7, -.1], [2.85, 2.2, -.2]], 0xb78be6, .035), tup = tube([[2.4, 2.5, -.2], [1.5, 2.55, -.15], [.7, 2.35, -.4]], 0xb78be6, .035); cg.add(tdw); cg.add(tup); mov.tubes = [tdw, tup];
    mov.pulse = new T.Mesh(new T.SphereGeometry(.08, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff })); G.add(mov.pulse); mov.pulsePath = new T.CatmullRomCurve3([[2.6, 1.05, 0], [2.6, 1.7, -.1], [2.85, 2.2, -.2], [2.4, 2.5, -.2], [1.5, 2.55, -.15], [.7, 2.35, -.4]].map(p => new T.Vector3(...p)));
    pipePath.push([-xv - 2, 0, 0], [xv + 2, 0, 0]);
  }
  const A = PL.slice().sort((a, b) => a.n - b.n);
  const tags = A.map(a => { const d = document.createElement('div'); d.textContent = a.n; d.title = (vPartList(s).find(p => p[0] === a.n) || [])[1] || ''; d.style.cssText = 'position:absolute;width:21px;height:21px;border-radius:50%;background:#fff;color:#14213d;font:700 11px IBM Plex Sans,Arial;text-align:center;line-height:17px;border:2px solid #e67e22;pointer-events:none;transform:translate(-50%,-50%);box-shadow:0 1px 3px #0008'; host.appendChild(d); return { d, p: a }; });
  const NP = 220, pc = pipePath.length < 3 ? new T.LineCurve3(new T.Vector3(...pipePath[0]), new T.Vector3(...pipePath[1])) : new T.CatmullRomCurve3(pipePath.map(p => new T.Vector3(...p))), geo = new T.BufferGeometry(), pos = new Float32Array(NP * 3), seed = []; for (let i = 0; i < NP; i++) seed.push([Math.random(), (Math.random() - .5) * 2, (Math.random() - .5) * 2]);
  geo.setAttribute('position', new T.BufferAttribute(pos, 3)); const pm = new T.PointsMaterial({ color: 0x9fd0ff, size: .09, transparent: true, opacity: .95 }), pts = new T.Points(geo, pm); G.add(pts);
  const grid = new T.GridHelper(16, 16, 0x294069, 0x1b2c4d); grid.position.y = -2.2; sc.add(grid);
  function apply() { clipMats.forEach(m => { m.clippingPlanes = opt.cut ? [plane] : []; m.needsUpdate = true; }); pts.visible = opt.flow; waters.forEach(w => w.m.opacity = opt.flow ? .5 : .12); }
  apply(); paint();
  let down = null; canvas.onpointerdown = e => { down = [e.clientX, e.clientY, st.ry, st.rx]; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; }; canvas.onpointerup = () => { down = null; canvas.style.cursor = 'grab'; };
  canvas.onpointermove = e => { if (!down) return; st.ry = down[2] + (e.clientX - down[0]) * .008; st.rx = Math.max(-1.5, Math.min(1.5, down[3] + (e.clientY - down[1]) * .006)); };
  canvas.onwheel = e => { e.preventDefault(); st.dist = Math.max(4, Math.min(20, st.dist + e.deltaY * .006)); };
  const vpan = { x: 0, y: 0, z: 0 }; { v3PanBind(canvas, ui, (dx, dy) => { const k = st.dist * .0016; vpan.x -= dx * k; vpan.y += Math.cos(st.rx) * dy * k; vpan.z -= Math.sin(st.rx) * dy * k; }); }
  const S0 = { th: .6, pu: 300, pd: 200, q: 20, qmax: 40, rating: 1600, rev: false, alarm: '', wave: null, text: '' };
  let raf = 0, clock = 0, last = performance.now(), dead = false, cur = S0; const wv = new T.Vector3();
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame); if (!document.body.contains(host)) { api.dispose(); return; } if (!host.offsetParent) return; const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt; if (opt.spin && !down) st.ry += dt * .6;
    exK += ((opt.ex ? 1 : 0) - exK) * Math.min(1, dt * 4); PL.forEach(p => p.g.position.copy(p.ex).multiplyScalar(exK)); if (opt.ex && st.dist < D0 + 3) st.dist += (D0 + 3 - st.dist) * Math.min(1, dt * 3);
    const d = cur, th = d.th, lift = th * .5;
    if (mov.plugG) { mov.plugG.position.y = lift * (1 - exK) + .04; if (mov.spring) { mov.spring.position.y = .78 + lift * .7; mov.spring.scale.y = Math.max(.35, 1 - lift * .9); } if (mov.rodBar) { mov.rodBar.scale.y = 1 + lift * 2; mov.rodBar.position.y = .5 + lift; mov.rodCap.position.y = 1 + lift * 2; mov.rodCap.position.y += .05; } if (mov.stem) { mov.stem.scale.y = 1.9; mov.stem.position.y = 1.3; } }
    if (mov.rotG) mov.rotG.rotation.y = th * Math.PI / 2;
    if (mov.needle) { const a = Math.PI - th * Math.PI, cy = s.body === 'globe' ? 2.75 : 1.95; mov.needle.position.set(Math.cos(a) * .12, cy + Math.sin(a) * .12, .47); mov.needle.rotation.z = a - Math.PI / 2; }
    if (mov.pulse) mov.pulse.position.copy(mov.pulsePath.getPointAt(Math.min(.9999, Math.max(.0001, (clock * .4) % 1))));
    const alarm = !!d.alarm; clipMats.forEach((m, i) => { if (alarm) m.emissive.setHex(0x550000); else m.emissive.setHex(0); });
    waters.forEach(w => { const p = d.wave ? d.wave(w.sd, w.d) : (w.sd < 0 ? d.pu : d.pd); w.m.color.copy(v3Color(p, d.rating)); const k = 1 + Math.max(0, Math.min(.12, p / Math.max(100, d.rating) * .1)); w.mesh.scale.set(1, k, k); });
    if (mov.tubes) mov.tubes.forEach((t, i) => t.material.color.copy(v3Color(i === 0 ? d.pu : d.pd, d.rating)));
    const speed = Math.min(1.5, Math.abs(d.q) / Math.max(1, d.qmax)) * .35 * (d.rev ? -1 : 1), open = th > .04;
    for (let i = 0; i < NP; i++) { let u = (seed[i][0] + clock * speed) % 1; if (!isFinite(u)) u = 0; if (u < 0) u += 1; const p = pc.getPointAt(Math.min(.9999, Math.max(.0001, u))), rad = s.body === 'globe' ? .3 : .42; const f = Math.abs(p.x) < .7 ? (s.body === 'globe' ? 1 : Math.max(.25, th)) : 1; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y + seed[i][1] * rad * f * .9; pos[i * 3 + 2] = p.z + seed[i][2] * rad * f * .9; }
    geo.attributes.position.needsUpdate = true; pm.visible = open && opt.flow && exK < .1; pm.color.setHex(d.rev ? 0xff7b6b : 0x9fd0ff);
    G.rotation.y = st.ry; G.updateMatrixWorld(); plane.normal.set(0, 0, -1).applyQuaternion(G.quaternion); plane.constant = 0;
    cam.position.set(vpan.x, Math.sin(st.rx) * st.dist + vpan.y, Math.cos(st.rx) * st.dist + vpan.z); cam.up.set(0, 1, 0); cam.lookAt((tall ? 1.4 : 0) + vpan.x, (tall ? 1.3 : .9) + vpan.y, vpan.z);
    R.render(sc, cam); tags.forEach(t => { wv.copy(t.p.a).addScaledVector(t.p.ex, exK).applyMatrix4(G.matrixWorld).project(cam); t.d.style.left = ((wv.x * .5 + .5) * canvas.clientWidth) + 'px'; t.d.style.top = ((-wv.y * .5 + .5) * canvas.clientHeight) + 'px'; t.d.style.display = wv.z < 1 ? '' : 'none'; });
    info.innerHTML = (alarm ? '<b style="color:#ff8a7a">' + d.alarm + '</b><br>' : '') + (d.rev ? '<b style="color:#ff8a7a">FLOW REVERSED</b><br>' : '') + d.text;
  }
  raf = requestAnimationFrame(frame);
  const api = { id, host, legend: vPartList(s).map(a => [a[0], a[1]]), update(x) { cur = Object.assign({}, S0, x); }, dispose() { dead = true; cancelAnimationFrame(raf); try { R.dispose(); } catch (e) { } }, snapshot() { return canvas.toDataURL('image/png'); }, setView(k, v) { opt[k] = v; apply(); paint(); } };
  V3.live.push(api); return api;
}
