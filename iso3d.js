/* Isometric check view as a real 3D model: the same layout as the P&ID / sketch, every item where the P&ID puts it,
   full 360 degree orbit (drag), pan (right-drag or Shift-drag), zoom (wheel), preset views, double-click to reset. */
function isoKeyHTML() {
  const chip = (c, t) => `<span class="iso3chip"><i style="background:${c}"></i>${t}</span>`;
  return `<div class="iso3key">${chip('#9fdc9c', 'Isolation valve')}${chip('#ffb870', 'Control valve')}${chip('#c9a27a', 'Bore pump')}${chip('#2457b5', 'Other pump')}${chip('#2f5cc0', 'Check valve')}${chip('#9a7b50', "Turkey's nest (earth dam)")}${chip('#8ea4c8', 'Storage tank')}</div>`;
}
function isoRender() {
  const pane = $('#isoPane'); if (!pane) return;
  const pumps = (S.elements || []).filter(e => e.type === 'pump').length;
  pane.innerHTML = `<div class="iso3bar"><div><b>Isometric check view, 3D</b> <span class="hint">Drag to turn through a full 360 degrees (it keeps gliding). To slide the model left, right, up or down use the arrow buttons, turn on <b>Move view</b> and drag, or Shift-drag. Wheel zooms, double-click resets.</span></div><div class="row" style="gap:6px"><button class="btn pri sm" id="btnIso3Play" title="Play the water balance in the 3D model: pumps start and stop and the tank levels rise and fall over time">&#9654; Play</button><label class="small">Speed <select id="iso3Spd" class="in" style="width:auto"><option value="1">1x</option><option value="4" selected>4x</option><option value="16">16x</option><option value="64">64x</option></select></label><span id="iso3Hud" class="small" style="font-weight:600"></span><button class="btn sm" id="btnIso2D" title="The flat isometric drawing (for printing and SVG download)">Isometric drawing (2D)</button></div></div>${isoKeyHTML()}<div id="iso3host" class="iso3host"></div><div id="iso3leg" class="small"></div>`;
  $('#btnIso2D').onclick = () => { view.isoMode = 'draw'; renderDrawing(); };
  const host = $('#iso3host');
  if (!v3Supported() || typeof p3Make !== 'function') { host.innerHTML = '<div class="hint" style="padding:20px">3D needs WebGL, which this browser does not offer here. Use the 2D isometric drawing.</div>'; return; }
  if (!(S.elements || []).length) { host.innerHTML = '<div class="hint" style="padding:20px">Nothing to show yet: recognise a sketch or add items first.</div>'; return; }
  try {
    const H = Math.max(520, Math.min(900, (window.innerHeight || 800) - 250));
    const api = p3Make(host, 0, 'iso3d', { n: Math.max(1, pumps), h: H, white: true });
    isoPlayBind(api);
    $('#iso3leg').innerHTML = '<b>Numbers on the model</b> (same order as the item list)<div class="pm3dleg">' + api.legend.map(r => `<span class="pm3item"><b>${r[0]}</b> ${esc(r[1])}${r[2] ? ' <i>' + esc(r[2]) + '</i>' : ''}</span>`).join('') + '</div>';
  } catch (e) { console.error(e); host.innerHTML = '<div class="hint" style="padding:20px">The 3D model could not be built: ' + esc(e.message || String(e)) + '</div>'; }
}

/* Play: the water balance (Water balance tab) drives the 3D model: pumps run and stop, the tank water rises and falls */
let ISOP = { raf: 0, on: false, pos: 0 };
function isoPlayBind(api) {
  const btn = $('#btnIso3Play'), hud = $('#iso3Hud'); if (!btn) return; ISOP.on = false; cancelAnimationFrame(ISOP.raf);
  const stop = () => { ISOP.on = false; cancelAnimationFrame(ISOP.raf); btn.innerHTML = '&#9654; Play'; };
  btn.onclick = async () => {
    if (ISOP.on) { stop(); return; }
    if (!EPS.res || EPS.res.err) { try { await busyRun('Running the water balance...', () => { EPS.res = epsRun(); EPS.k = 0; EPS.pos = 0; }); } catch (e) { console.error(e); } }
    const r = EPS.res; if (!r || r.err) { toast((r && r.err) || 'The water balance could not be run: check the Water balance tab.'); return; }
    if (ISOP.pos >= r.t.length - 1) ISOP.pos = 0; ISOP.on = true; btn.innerHTML = '&#10074;&#10074; Pause'; let last = 0;
    const tick = ts => { if (!ISOP.on) return; if (!document.body.contains(btn)) { ISOP.on = false; return; } if (!last) last = ts; const dt = (ts - last) / 1000; last = ts; const sp = +($('#iso3Spd') || { value: 4 }).value;
      ISOP.pos = Math.min(r.t.length - 1, ISOP.pos + dt * sp * 3); const f = epsFrame(ISOP.pos); if (f) { api.playState(f); hud.textContent = `t = ${(f.t / 3600).toFixed(1)} h   ` + Object.keys(f.levels).map(id => `${id} ${(f.levels[id] * 100).toFixed(0)}%`).join('   ') + `   pumps: ${[...f.pumps].join(', ') || 'none'}`; }
      if (ISOP.pos >= r.t.length - 1) { stop(); return; } ISOP.raf = requestAnimationFrame(tick); };
    ISOP.raf = requestAnimationFrame(tick); };
}
