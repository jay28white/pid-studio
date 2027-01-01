/* ================= One tank (or turkey's nest) as a small 3D model that fills and empties =================
   tk3Make(host, id, cfg) builds the scene in host (a div) and returns { set(state), dispose() }.
   state = { pct (0-100), inQ (L/s into the tank), outQ (L/s out) }.  Drag to turn through 360 degrees, wheel to zoom.
   The rings are the control levels of the Water balance rules (minimum, call, stop / divert, high alarm, inlet closed). */
function tk3Make(host, id, cfg) {
  const T = window.THREE; if (!T) { host.innerHTML = '<div class="hint" style="padding:12px">3D is not available here.</div>'; return { set() { }, dispose() { } }; }
  const e = E(id), nest = tkKind(e) === 'turkeys_nest', g = tankGeom(e, 'dst'), W = Math.max(200, host.clientWidth || 360), Hh = Math.max(220, host.clientHeight || 300);
  const Ht = 4, asp = Math.max(.55, Math.min(2.6, Math.sqrt(g.A) / g.H * 1.1)), R = nest ? Math.max(3.2, Ht * asp * 1.05) : Math.max(1.6, Math.min(5.2, Ht * asp * .62));
  const renderer = new T.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W, Hh); renderer.setClearColor(0xeef3fa, 1); host.innerHTML = ''; host.appendChild(renderer.domElement); renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;cursor:grab;touch-action:none';
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(38, W / Hh, .1, 300);
  scene.add(new T.AmbientLight(0xffffff, .75)); const sun = new T.DirectionalLight(0xffffff, .8); sun.position.set(6, 12, 8); scene.add(sun);
  const grid = new T.GridHelper(40, 40, 0xb7c3d6, 0xd6deea); grid.position.y = -.02; scene.add(grid);
  const grp = new T.Group(), PH = Math.PI / 4; scene.add(grp);
  const wallMat = nest ? new T.MeshLambertMaterial({ color: 0x556070, side: T.DoubleSide }) : new T.MeshPhongMaterial({ color: 0x9db4d6, transparent: true, opacity: .2, side: T.DoubleSide, depthWrite: false });
  const Rb = nest ? R * .62 : R, Rtop = nest ? R * 1.25 : R, segs = nest ? 4 : 56;
  const rAt = f => Rb + (Rtop - Rb) * f, rr = segs === 4 ? 1 / Math.cos(Math.PI / 4) : 1;      // a 4-sided cylinder has corner radius: use it for the square
  const wg = new T.CylinderGeometry(Rtop * rr, Rb * rr, Ht, segs, 1, true); if (nest) wg.rotateY(PH); const wall = new T.Mesh(wg, wallMat); wall.position.y = Ht / 2; grp.add(wall);
  const fl = new T.Mesh(new T.CylinderGeometry(Rb * rr, Rb * rr, .1, segs), new T.MeshLambertMaterial({ color: nest ? 0x3f4854 : 0x8b98ad })); if (nest) fl.rotation.y = PH; fl.position.y = .05; grp.add(fl);
  if (nest) { const bank = new T.Mesh(new T.CylinderGeometry(Rtop * rr * 1.08, Rtop * rr * 2.1, Ht * 1.02, 4, 1, true), new T.MeshLambertMaterial({ color: 0xc9a46b, side: T.DoubleSide })); bank.rotation.y = PH; bank.position.y = Ht * .51; grp.add(bank); const crest = new T.Mesh(new T.CylinderGeometry(Rtop * rr * 1.08, Rtop * rr * 1.08, .12, 4, 1, true), new T.MeshLambertMaterial({ color: 0x8a6a3c, side: T.DoubleSide })); crest.rotation.y = PH; crest.position.y = Ht + .04; grp.add(crest); }
  // water
  const wm = new T.MeshPhongMaterial({ color: 0x2f7fe0, transparent: true, opacity: .8, shininess: 70 }); let water = null, lastF = -1;
  const setWater = f => { f = Math.max(0, Math.min(1, f)); if (Math.abs(f - lastF) < .0005) return; lastF = f; if (water) { grp.remove(water); water.geometry.dispose(); } const h = Math.max(.02, f * Ht), ro = rAt(f) * rr * .985, ri = Rb * rr * .985; const wgm = new T.CylinderGeometry(ro, ri, h, segs, 1, false); if (nest) wgm.rotateY(PH); water = new T.Mesh(wgm, wm); water.position.y = .1 + h / 2; grp.add(water); };
  // control levels
  const rings = [], mk = (pct, label, col) => { const side = rings.length % 2 ? -1 : 1; if (!(pct > 0 && pct <= 100)) return; const f = pct / 100, y = .1 + f * Ht, ro = rAt(f) * rr * 1.01; const pts = []; for (let i = 0; i <= segs; i++) { const a = i / segs * Math.PI * 2 + (nest ? PH : 0); pts.push(new T.Vector3(Math.cos(a) * ro, 0, Math.sin(a) * ro)); } const ln = new T.LineLoop(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: col })); ln.position.y = y; grp.add(ln);
    const cv = document.createElement('canvas'); cv.width = 320; cv.height = 50; const cx = cv.getContext('2d'); cx.font = 'bold 30px Arial'; cx.textBaseline = 'middle'; cx.textAlign = side > 0 ? 'left' : 'right'; const tx = side > 0 ? 6 : 314, tt = label + ' ' + pct.toFixed(0) + '%'; cx.lineWidth = 6; cx.strokeStyle = '#fff'; cx.strokeText(tt, tx, 25); cx.fillStyle = '#' + col.toString(16).padStart(6, '0'); cx.fillText(tt, tx, 25); const sp = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthTest: false })); const sc = Math.max(4, R * .7); sp.scale.set(sc, sc / 6.4, 1); sp.position.set(side * (ro + sc * .5 + .3), y, 0); grp.add(sp); rings.push(ln); };
  const c = cfg || {}; mk(c.min, 'min', 0x6b7280); mk(c.call, 'call', 0x0891b2); mk(c.stop, 'stop/divert', 0xd97706); mk(c.alarm, 'high alarm', 0xea580c); mk(c.closed, 'inlet closed', 0xdc2626); mk(100, 'full', 0x111827);
  // inlet pipe and the falling stream
  const pipe = new T.Mesh(new T.CylinderGeometry(.22, .22, R * 1.5 + 2, 16), new T.MeshLambertMaterial({ color: 0x8a97ab })); pipe.rotation.z = Math.PI / 2; pipe.position.set(-(R * 1.2 + 1), Ht + .9, 0); grp.add(pipe);
  const elbow = new T.Mesh(new T.SphereGeometry(.24, 12, 8), new T.MeshLambertMaterial({ color: 0x8a97ab })); elbow.position.set(-R * .3, Ht + .9, 0); grp.add(elbow);
  const NP = 120, pp = new Float32Array(NP * 3), seed = Array.from({ length: NP }, () => Math.random()), pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(pp, 3)); const parts = new T.Points(pg, new T.PointsMaterial({ color: 0x1d6fe0, size: .16 })); parts.frustumCulled = false; grp.add(parts);
  const cl = R * 1.3; let S0 = { pct: 0, inQ: 0, outQ: 0 }, clock = 0, dead = false, raf = 0, ry = -.7, rx = .42, dist = Math.max(14, R * (nest ? 4.4 : 3.6) + 6), vy = .004, down = false, lx = 0, ly = 0;
  const cur = { f: (S0.pct) / 100 }; setWater(0);
  const el = renderer.domElement; el.onpointerdown = ev => { down = true; lx = ev.clientX; ly = ev.clientY; vy = 0; try { el.setPointerCapture(ev.pointerId); } catch (x) { } el.style.cursor = 'grabbing'; };
  el.onpointermove = ev => { if (!down) return; const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY; ry -= dx * .008; rx = Math.max(.05, Math.min(1.5, rx + dy * .006)); vy = -dx * .0008; };
  el.onpointerup = el.onpointercancel = () => { down = false; el.style.cursor = 'grab'; }; el.onwheel = ev => { ev.preventDefault(); dist = Math.max(6, Math.min(60, dist * (ev.deltaY > 0 ? 1.1 : .9))); };
  let last = performance.now();
  const frame = now => { if (dead) return; raf = requestAnimationFrame(frame); if (!document.body.contains(host)) { api.dispose(); return; } if (!host.offsetParent) return; const dt = Math.min(.05, (now - last) / 1000); last = now; clock += dt;
    if (!down) { ry += vy; vy *= .96; }
    const tf = S0.pct / 100; cur.f += (tf - cur.f) * Math.min(1, dt * 3); setWater(cur.f);
    cam.position.set(Math.sin(ry) * Math.cos(rx) * dist, Math.sin(rx) * dist + Ht * .45, Math.cos(ry) * Math.cos(rx) * dist); cam.lookAt(0, Ht * .42, 0);
    const wl = .1 + cur.f * Ht, on = S0.inQ > .05; parts.visible = on; if (on) { const sp = Math.max(.25, Math.min(1.4, S0.inQ / 40)); for (let i = 0; i < NP; i++) { const u = (seed[i] + clock * sp * .9) % 1; let x, y; if (u < .5) { const w = u / .5; x = -(R * 1.2 + 1) + w * (R * 1.2 + 1 - R * .3); y = Ht + .9; } else { const w = (u - .5) / .5; x = -R * .3 + (seed[(i * 7) % NP] - .5) * .25; y = Ht + .9 - w * (Ht + .9 - wl); } pp[i * 3] = x; pp[i * 3 + 1] = y; pp[i * 3 + 2] = (seed[(i * 13) % NP] - .5) * .25; } pg.attributes.position.needsUpdate = true; }
    renderer.render(scene, cam); };
  raf = requestAnimationFrame(frame);
  const api = { set(s) { S0 = Object.assign(S0, s); }, dispose() { dead = true; cancelAnimationFrame(raf); try { renderer.dispose(); } catch (x) { } } };
  return api;
}
