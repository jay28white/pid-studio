/* 3D valve model (three.js, vendored as three.min.js). Shows the selected valve in a short pipeline:
   cut-away body, moving plug / ball / disc, pilot circuit or actuator and control loop, animated water,
   pressure-coloured pipes and a pressure wave. Drag to rotate, wheel to zoom. */
function v3Supported() { try { const c = document.createElement('canvas'); return !!(window.THREE && (c.getContext('webgl') || c.getContext('experimental-webgl'))); } catch (x) { return false; } }
const V3 = { live: [] };
function v3Dispose(id) { V3.live = V3.live.filter(o => { if (!id || o.id === id || !document.body.contains(o.host)) { o.dispose(); return false; } return true; }); }
function v3Color(p, rating) { const T = THREE, c = new T.Color(); if (p < -20) c.setHSL(.78, .7, .5); else { const f = Math.max(0, Math.min(1.2, p / Math.max(100, rating))); c.setHSL(.6 - .6 * Math.min(1, f), .8, .5); } return c; }
function v3Make(host, s, id) {
  const T = THREE; v3Dispose(id); host.innerHTML = '';
  const W = Math.max(360, host.clientWidth || 640), H = 380, canvas = document.createElement('canvas'); host.appendChild(canvas);
  const R = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true }); R.setSize(W, H, false); canvas.style.cssText = 'width:100%;height:' + H + 'px;border-radius:6px;display:block;touch-action:none;cursor:grab'; R.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const sc = new T.Scene(); sc.background = new T.Color(0x0f1b33); const cam = new T.PerspectiveCamera(42, W / H, .1, 100);
  sc.add(new T.HemisphereLight(0xffffff, 0x223355, .85)); const dl = new T.DirectionalLight(0xffffff, .9); dl.position.set(4, 6, 5); sc.add(dl);
  const G = new T.Group(); sc.add(G); const st = { ry: -.55, rx: .35, dist: 9.2, tx: 0 };
  const ui = document.createElement('div'); ui.style.cssText = 'position:absolute;left:8px;top:8px;display:flex;gap:6px;flex-wrap:wrap'; const info = document.createElement('div'); info.style.cssText = 'position:absolute;left:8px;bottom:8px;right:8px;color:#dfe8ff;font:12px IBM Plex Sans,Arial;text-shadow:0 1px 2px #000;pointer-events:none'; host.style.position = 'relative'; host.appendChild(ui); host.appendChild(info);
  const opt = { glass: true, flow: true, spin: false }; const btn = (t, k) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = t; b.onclick = ev => { ev.stopPropagation(); if (k === 'reset') { st.ry = -.55; st.rx = .35; st.dist = 9.2; } else if (k === 'top') { st.rx = 1.5; } else { opt[k] = !opt[k]; b.style.opacity = opt[k] ? 1 : .55; apply(); } }; ui.appendChild(b); return b; };
  btn('See-through body', 'glass'); btn('Water flow', 'flow'); btn('Spin 360', 'spin').style.opacity = .55; btn('Top view', 'top'); btn('Reset view', 'reset');
  const mat = (c, o) => new T.MeshStandardMaterial(Object.assign({ color: c, metalness: .35, roughness: .5 }, o || {})), bodyMats = [];
  const bodyM = (c) => { const m = mat(c, { transparent: true, opacity: .3, side: T.DoubleSide, depthWrite: false }); bodyMats.push(m); return m; };
  const L = 3.6, PR = .5; // pipe half length and radius
  const pipes = [], rings = [], waters = [];
  const mkPipe = (x0) => { const g = new T.Group(); const m = bodyM(0x9aa6bd); const c = new T.Mesh(new T.CylinderGeometry(PR, PR, L, 40, 1, true), m); c.rotation.z = Math.PI / 2; c.position.x = x0 + (x0 < 0 ? -L / 2 : L / 2); g.add(c);
    const fl = new T.Mesh(new T.CylinderGeometry(PR * 1.45, PR * 1.45, .16, 40), mat(0x7e8aa3)); fl.rotation.z = Math.PI / 2; fl.position.x = x0 + (x0 < 0 ? -.1 : .1); g.add(fl);
    const wm = new T.MeshStandardMaterial({ color: 0x2f80ed, transparent: true, opacity: .45, emissive: 0x0b2a5c }), w = new T.Mesh(new T.CylinderGeometry(PR * .92, PR * .92, L, 32), wm); w.rotation.z = Math.PI / 2; w.position.copy(c.position); g.add(w); waters.push({ m: wm, side: x0 < 0 ? 'u' : 'd' }); G.add(g); return c; };
  const xv = s.body === 'globe' ? 1.25 : .9; pipes.push(mkPipe(-xv), mkPipe(xv));
  for (let i = 0; i < 9; i++) [-1, 1].forEach(sd => { const x = sd * (xv + .5 + i * .38), r = new T.Mesh(new T.TorusGeometry(PR * 1.12, .03, 8, 36), new T.MeshBasicMaterial({ color: 0x2f80ed, transparent: true, opacity: .8 })); r.rotation.y = Math.PI / 2; r.position.x = x; r.userData = { sd, d: Math.abs(x) - xv }; G.add(r); rings.push(r); });
  // valve parts
  const mov = {}; const blue = 0x1f5fbf, grey = 0xaab4c8;
  const tube = (pts, col, rad) => { const cv = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))); const m = new T.Mesh(new T.TubeGeometry(cv, 24, rad || .035, 8, false), new T.MeshStandardMaterial({ color: col, metalness: .2, roughness: .4 })); G.add(m); return m; };
  const pipePath = [];
  if (s.body === 'globe') {
    const body = new T.Mesh(new T.CylinderGeometry(1.05, 1.05, 1.5, 44, 1, false), bodyM(blue)); body.position.y = 0; G.add(body);
    const lobe = new T.Mesh(new T.CylinderGeometry(.58, .62, .6, 36, 1, true), bodyM(blue)); lobe.rotation.z = Math.PI / 2; lobe.position.set(-1.0, 0, 0); G.add(lobe);
    const lobe2 = lobe.clone(); lobe2.position.x = 1.0; G.add(lobe2);
    const cover = new T.Mesh(new T.SphereGeometry(.95, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), bodyM(blue)); cover.position.y = .75; G.add(cover);
    const seat = new T.Mesh(new T.TorusGeometry(.48, .07, 12, 40), mat(0xc9ced6)); seat.rotation.x = Math.PI / 2; seat.position.y = -.05; G.add(seat);
    const wall = new T.Mesh(new T.CylinderGeometry(.75, .75, .7, 36, 1, true), mat(0x6a748a, { side: T.DoubleSide })); wall.position.y = -.4; G.add(wall);
    mov.plug = new T.Mesh(new T.CylinderGeometry(.62, .62, .14, 36), mat(0x14213d)); G.add(mov.plug);
    mov.stem = new T.Mesh(new T.CylinderGeometry(.06, .06, 1, 12), mat(0x3a4258)); G.add(mov.stem);
    mov.dia = new T.Mesh(new T.CylinderGeometry(.8, .8, .05, 36), mat(0x8b4a2b)); G.add(mov.dia);
    const hel = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 14; hel.push(new T.Vector3(Math.cos(a) * .35, i / 60, Math.sin(a) * .35)); }
    mov.spring = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(hel), 120, .03, 6), mat(0xe0e0e0)); G.add(mov.spring);
    if (s.top === 'diaphragm') {
      const pilot = new T.Mesh(new T.BoxGeometry(.7, .55, .5), mat(0xe67e22)); pilot.position.set(.95, 1.55, .55); G.add(pilot);
      const nv = (x, y, z) => { const n = new T.Mesh(new T.ConeGeometry(.1, .22, 12), mat(0x222222)); n.position.set(x, y, z); n.rotation.z = Math.PI; G.add(n); };
      const t1 = tube([[-.95, -.1, .6], [-.95, 1.2, .6], [-.6, 1.55, .5], [-.3, 1.5, .25], [-.1, 1.15, .1]], 0x2f80ed), t2 = tube([[.6, 1.55, .5], [.3, 1.4, .3], [.1, 1.1, .1]], 0x7fb2f5), t3 = tube([[1.25, 1.55, .55], [1.5, 1.2, .6], [1.5, .2, .6], [1.5, -.1, .5]], 0x7fb2f5), t4 = tube([[1.0, 1.3, .55], [1.0, .8, .9], [1.0, .2, .65], [1.1, .0, .45]], 0x7fb2f5);
      nv(-.75, 1.45, .55); nv(.35, 1.43, .42); mov.tubes = [t1, t2, t3, t4];
      const strn = new T.Mesh(new T.CylinderGeometry(.09, .09, .3, 14), mat(0xdddddd)); strn.position.set(-.95, .55, .6); G.add(strn);
    } else {
      const act = new T.Mesh(new T.BoxGeometry(.9, .6, .7), mat(0x4a74d8)); act.position.set(0, 2.35, 0); G.add(act); const mot = new T.Mesh(new T.CylinderGeometry(.22, .22, .8, 20), mat(0x2f5cc0)); mot.rotation.z = Math.PI / 2; mot.position.set(.85, 2.35, 0); G.add(mot);
    }
    pipePath.push([-xv - 2, 0, 0], [-xv, 0, 0], [-.7, 0, 0], [-.35, .1, 0], [-.3, .45, 0], [0, .62, 0], [.3, .45, 0], [.35, .1, 0], [.7, 0, 0], [xv, 0, 0], [xv + 2, 0, 0]);
  } else {
    const body = new T.Mesh(new T.CylinderGeometry(.95, .95, 1.6, 40), bodyM(0x8a95ab)); body.rotation.z = Math.PI / 2; G.add(body); const bore = new T.Mesh(new T.CylinderGeometry(.62, .62, 1.62, 40, 1, true), mat(0x41506b, { side: T.DoubleSide })); bore.rotation.z = Math.PI / 2; G.add(bore);
    if (s.body === 'ball') { mov.ball = new T.Group(); const sph = new T.Mesh(new T.SphereGeometry(.7, 36, 24), mat(0xb9c2d3, { transparent: true, opacity: .55 })); mov.ball.add(sph); const hole = new T.Mesh(new T.CylinderGeometry(.32, .32, 1.5, 24), mat(0xffc857, { emissive: 0x5a3b00 })); hole.rotation.z = Math.PI / 2; mov.ball.add(hole); const notch = new T.Mesh(new T.BoxGeometry(1.5, .7, .6), mat(0xffc857, { emissive: 0x5a3b00 })); notch.scale.set(1, .6, 1); mov.ball.add(notch); G.add(mov.ball); }
    else { mov.disc = new T.Mesh(new T.CylinderGeometry(.6, .6, .07, 40), mat(0x14213d)); mov.disc.rotation.x = Math.PI / 2; mov.disc = (() => { const g = new T.Group(); const m = new T.Mesh(new T.CylinderGeometry(.6, .6, .07, 40), mat(0x14213d)); m.rotation.x = Math.PI / 2; g.add(m); G.add(g); return g; })(); }
    const stem = new T.Mesh(new T.CylinderGeometry(.07, .07, 1.6, 12), mat(0x3a4258)); stem.position.y = 1.4; G.add(stem);
    const gb = new T.Mesh(new T.BoxGeometry(1.0, .6, .8), mat(0x4a74d8)); gb.position.y = 2.2; G.add(gb); const mot = new T.Mesh(new T.CylinderGeometry(.24, .24, .9, 20), mat(0x2f5cc0)); mot.rotation.z = Math.PI / 2; mot.position.set(.95, 2.2, 0); G.add(mot);
    const wheel = new T.Mesh(new T.TorusGeometry(.32, .04, 8, 24), mat(0x1c3f94)); wheel.position.set(-.8, 2.2, 0); wheel.rotation.y = Math.PI / 2; G.add(wheel); const tb = new T.Mesh(new T.BoxGeometry(.5, .35, .4), mat(0xe8eefb)); tb.position.set(.7, 2.75, 0); G.add(tb);
    mov.dial = new T.Mesh(new T.CylinderGeometry(.28, .28, .06, 24), mat(0xffffff)); mov.dial.rotation.x = Math.PI / 2; mov.dial.position.set(0, 2.2, .43); G.add(mov.dial); mov.needle = new T.Mesh(new T.BoxGeometry(.02, .24, .02), new T.MeshBasicMaterial({ color: 0xc0392b })); mov.needle.position.set(0, 2.2, .47); G.add(mov.needle);
    const ctl = new T.Mesh(new T.BoxGeometry(1.1, .8, .5), mat(0x7b3fb8)); ctl.position.set(2.7, 2.6, -.2); G.add(ctl); const pt = new T.Mesh(new T.SphereGeometry(.16, 16, 12), mat(0x7b3fb8)); pt.position.set(2.5, .72, 0); G.add(pt);
    const tdw = tube([[2.5, .65, 0], [2.5, 1.2, -.1], [2.7, 2.2, -.2]], 0xb78be6, .03), tup = tube([[2.2, 2.6, -.2], [1.3, 2.7, -.1], [.7, 2.75, 0]], 0xb78be6, .03); mov.tubes = [tdw, tup];
    mov.pulse = new T.Mesh(new T.SphereGeometry(.07, 10, 8), new T.MeshBasicMaterial({ color: 0xffffff })); G.add(mov.pulse); mov.pulsePath = new T.CatmullRomCurve3([[2.5, .65, 0], [2.5, 1.2, -.1], [2.7, 2.2, -.2], [2.2, 2.6, -.2], [1.3, 2.7, -.1], [.7, 2.75, 0]].map(p => new T.Vector3(...p)));
    pipePath.push([-xv - 2, 0, 0], [xv + 2, 0, 0]);
  }
  // water particles
  const NP = 220, pc = pipePath.length < 3 ? new T.LineCurve3(new T.Vector3(...pipePath[0]), new T.Vector3(...pipePath[1])) : new T.CatmullRomCurve3(pipePath.map(p => new T.Vector3(...p))), geo = new T.BufferGeometry(), pos = new Float32Array(NP * 3), seed = []; for (let i = 0; i < NP; i++) seed.push([Math.random(), (Math.random() - .5) * 2, (Math.random() - .5) * 2]);
  geo.setAttribute('position', new T.BufferAttribute(pos, 3)); const pm = new T.PointsMaterial({ color: 0x9fd0ff, size: .09, transparent: true, opacity: .95 }), pts = new T.Points(geo, pm); G.add(pts);
  const grid = new T.GridHelper(14, 14, 0x294069, 0x1b2c4d); grid.position.y = -1.6; sc.add(grid);
  function apply() { grid.visible = st.rx > -.05; bodyMats.forEach(m => { m.opacity = opt.glass ? .28 : .92; m.depthWrite = !opt.glass; }); pts.visible = opt.flow; waters.forEach(w => w.m.opacity = opt.flow ? .45 : .12); }
  apply();
  let down = null; canvas.onpointerdown = e => { down = [e.clientX, e.clientY, st.ry, st.rx]; canvas.setPointerCapture(e.pointerId); canvas.style.cursor = 'grabbing'; }; canvas.onpointerup = () => { down = null; canvas.style.cursor = 'grab'; };
  canvas.onpointermove = e => { if (!down) return; st.ry = down[2] + (e.clientX - down[0]) * .008; st.rx = Math.max(-1.5, Math.min(1.5, down[3] + (e.clientY - down[1]) * .006)); };
  canvas.onwheel = e => { e.preventDefault(); st.dist = Math.max(4, Math.min(16, st.dist + e.deltaY * .006)); };
  const S0 = { th: .6, pu: 300, pd: 200, q: 20, qmax: 40, rating: 1600, rev: false, alarm: '', wave: null, text: '' };
  let raf = 0, clock = 0, last = performance.now(), dead = false, cur = S0;
  function frame(now) {
    if (dead) return; raf = requestAnimationFrame(frame); if (!document.body.contains(host)) { api.dispose(); return; } const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt; if (opt.spin && !down) st.ry += dt * .6;
    const d = cur, th = d.th, lift = th * .5;
    if (mov.plug) { mov.plug.position.y = .02 + lift; mov.stem.scale.y = 1.2 + lift; mov.stem.position.y = .1 + lift + .6 + lift / 2; mov.dia.position.y = .62 + lift * 1.1; mov.stem.position.y = (mov.plug.position.y + mov.dia.position.y) / 2; mov.stem.scale.y = (mov.dia.position.y - mov.plug.position.y); mov.spring.position.y = mov.dia.position.y + .03; mov.spring.scale.y = Math.max(.35, 1.0 - lift * .8); }
    if (mov.ball) mov.ball.rotation.y = (1 - th) * Math.PI / 2; if (mov.disc) mov.disc.rotation.y = (1 - th) * Math.PI / 2;
    if (mov.needle) { const a = Math.PI - th * Math.PI; mov.needle.position.set(Math.cos(a) * .12, 2.2 + Math.sin(a) * .12, .47); mov.needle.rotation.z = a - Math.PI / 2; }
    if (mov.pulse) { mov.pulse.position.copy(mov.pulsePath.getPointAt(Math.min(.9999, Math.max(.0001, (clock * .4) % 1)))); }
    const alarm = !!d.alarm, bc = alarm ? 0xc0392b : (s.body === 'globe' ? blue : 0x8a95ab); bodyMats.forEach((m, i) => { if (i > 1) m.color.setHex(bc); else if (i === 0) { m.color.setHex(0x9aa6bd); } });
    waters.forEach(w => { w.m.color.copy(v3Color(w.side === 'u' ? d.pu : d.pd, d.rating)); });
    rings.forEach(r => { const p = d.wave ? d.wave(r.userData.sd, r.userData.d) : (r.userData.sd < 0 ? d.pu : d.pd); r.material.color.copy(v3Color(p, d.rating)); const k = 1 + Math.max(0, Math.min(.35, p / Math.max(100, d.rating) * .3)); r.scale.set(1, k, k); });
    if (mov.tubes) mov.tubes.forEach((t, i) => t.material.color.copy(v3Color(i === 0 ? d.pu : d.pd, d.rating)));
    const speed = Math.min(1.5, Math.abs(d.q) / Math.max(1, d.qmax)) * .35 * (d.rev ? -1 : 1), open = th > .04;
    for (let i = 0; i < NP; i++) { let u = (seed[i][0] + clock * speed) % 1; if (!isFinite(u)) u = 0; if (u < 0) u += 1; const p = pc.getPointAt(Math.min(.9999, Math.max(.0001, u))), rad = s.body === 'globe' ? .3 : .42 * Math.max(.2, Math.abs(Math.sin(th * Math.PI / 2)) * (Math.abs(p.x) < .7 ? 1 : 1) + (Math.abs(p.x) > .8 ? 1 : 0)); const f = Math.abs(p.x) < .7 ? (s.body === 'globe' ? 1 : Math.max(.25, th)) : 1; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y + seed[i][1] * rad * f * .9; pos[i * 3 + 2] = p.z + seed[i][2] * rad * f * .9; }
    geo.attributes.position.needsUpdate = true; pm.visible = open; pm.color.setHex(d.rev ? 0xff7b6b : 0x9fd0ff);
    G.rotation.y = st.ry; G.rotation.x = 0; cam.position.set(0, Math.sin(st.rx) * st.dist, Math.cos(st.rx) * st.dist); cam.up.set(0, 1, 0); cam.lookAt(0, .6, 0); G.rotation.y = st.ry;
    R.render(sc, cam);
    info.innerHTML = (alarm ? '<b style="color:#ff8a7a">' + d.alarm + '</b><br>' : '') + (d.rev ? '<b style="color:#ff8a7a">FLOW REVERSED</b><br>' : '') + d.text;
  }
  raf = requestAnimationFrame(frame);
  const api = { id, host, update(x) { cur = Object.assign({}, S0, x); }, dispose() { dead = true; cancelAnimationFrame(raf); try { R.dispose(); } catch (e) { } }, snapshot() { return canvas.toDataURL('image/png'); } };
  V3.live.push(api); return api;
}
