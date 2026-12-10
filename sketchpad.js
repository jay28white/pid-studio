/* Sketch page: draw the hand sketch directly in the tool (a blank "OneNote-style" page) as well as pasting or opening one.
   Strokes go onto the sketch image itself, so Recognise sketch reads them exactly like a pasted OneNote snip. The red Pen stays for corrections. */
const SKP = { color: '#111827', w: 4, eraser: false, strokes: [], bg: null, grid: 'plain', cur: null };
const SP_COLORS = [['#111827', 'Black'], ['#1d4ed8', 'Blue'], ['#15803d', 'Green'], ['#92400e', 'Brown']];
function spBackground(c, kind) {   // white page with an optional light grid or dots (light enough that Auto-trim and recognition ignore it)
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  if (kind === 'grid') { g.strokeStyle = '#e6eaf0'; g.lineWidth = 1; for (let x = 0; x <= c.width; x += 40) { g.beginPath(); g.moveTo(x + .5, 0); g.lineTo(x + .5, c.height); g.stroke(); } for (let y = 0; y <= c.height; y += 40) { g.beginPath(); g.moveTo(0, y + .5); g.lineTo(c.width, y + .5); g.stroke(); } }
  if (kind === 'dots') { g.fillStyle = '#d5dbe5'; for (let x = 40; x < c.width; x += 40) for (let y = 40; y < c.height; y += 40) g.fillRect(x - 1, y - 1, 2.5, 2.5); }
}
async function spNewPage() {
  const haveModel = S.elements.length > 0, replaceImg = !!view.base && (haveModel || view.ink);
  const r = await modal('New sketch page', `<p class="small">Draw the sketch here, like a OneNote page. Use the pen or a mouse; when you are done, press Recognise sketch.</p>
    <div class="fld"><label>Page</label><select data-mf="size"><option value="1600x1000">Landscape (1600 x 1000)</option><option value="2400x1500">Large landscape (2400 x 1500)</option><option value="1000x1600">Portrait (1000 x 1600)</option></select></div>
    <div class="fld"><label>Background</label><select data-mf="bg"><option value="plain">Plain white</option><option value="grid">Light grid</option><option value="dots">Light dots</option></select></div>
    ${haveModel ? `<p class="small" style="margin-top:10px"><b>The tool already holds a P&amp;ID</b> (${S.elements.length} items, ${S.lines.length} lines)${S.example ? ', the built-in example' : ''}. What should happen to it?</p>
    <label class="chk" style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="np" data-mf="fresh" checked> <span><b>Start a new P&amp;ID (recommended).</b> Clears the items, lines and AI review. Project details, fluids, System information and defaults are kept.</span></label><br>
    <label class="chk" style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="np" data-mf="keep"> <span><b>Keep the current P&amp;ID.</b> The blank page stays empty (no old symbols drawn on it) until you press Recognise sketch, which then replaces the P&amp;ID.</span></label>` : ''}`,
    [{ label: 'Cancel', value: false }, { label: 'Start drawing', value: true, pri: true }]);
  if (!r.value) return;
  const [w, h] = r.inputs.size.split('x').map(Number), c = document.createElement('canvas'); c.width = w; c.height = h; SKP.grid = r.inputs.bg; spBackground(c, SKP.grid);
  if (haveModel && !r.inputs.keep) { setMode('pen', false); const k = [S.project, S.fluids, S.defaults, S.custom, S.sys]; S = newState(); [S.project, S.fluids, S.defaults, S.custom, S.sys] = k; S.sys = S.sys || {}; view.aiReview = null; view.sel = null; view.layoutMode = 'auto'; const sl = $('#selLayout'); if (sl) sl.value = 'auto'; autosave(); }
  view.hideOv = haveModel && !!r.inputs.keep;
  view.base = c; view.imgW = w; view.imgH = h; view.ink = document.createElement('canvas'); view.ink.width = w; view.ink.height = h; view.blank = true; view.skAuto = true;
  layoutSketchStage(); refresh({ side: true }); setMode('draw', true);
  toast('Blank page ready. Draw your sketch, then press Recognise sketch.');
}
function spRebase() { if (view.draw) { const c = document.createElement('canvas'); c.width = view.imgW; c.height = view.imgH; c.getContext('2d').drawImage(view.base, 0, 0); SKP.bg = c; SKP.strokes = []; } }
function spEnter(on) {
  const bar = $('#spBar'); if (bar) bar.hidden = !on; if (!on) { SKP.cur = null; return; }
  if (!view.base) { spNewPage(); return; }
  spRebase(); spBarRender();
}
function spBarRender() {
  const bar = $('#spBar'); if (!bar) return;
  bar.innerHTML = `<span class="hint">Draw:</span>${SP_COLORS.map(([c, n]) => `<button class="btn sm sw ${!SKP.eraser && SKP.color === c ? 'on' : ''}" data-spc="${c}" title="${n}" aria-label="${n}"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${c}"></span></button>`).join('')}
    <select class="in" style="width:auto" data-spw title="Pen width"><option value="2" ${SKP.w == 2 ? 'selected' : ''}>Thin</option><option value="4" ${SKP.w == 4 ? 'selected' : ''}>Medium</option><option value="8" ${SKP.w == 8 ? 'selected' : ''}>Thick</option></select>
    <button class="btn sm tog ${SKP.eraser ? 'on' : ''}" data-spe>Eraser</button><button class="btn sm" data-spu title="Undo the last stroke (Ctrl+Z)">Undo stroke</button>
    ${view.blank ? `<select class="in" style="width:auto" data-spg title="Page background"><option value="plain" ${SKP.grid === 'plain' ? 'selected' : ''}>Plain</option><option value="grid" ${SKP.grid === 'grid' ? 'selected' : ''}>Grid</option><option value="dots" ${SKP.grid === 'dots' ? 'selected' : ''}>Dots</option></select>` : ''}
    <span class="hint">Draw each symbol roughly as you would on paper and label lines with DN / PN.</span>`;
}
function spRedraw() {
  const g = view.base.getContext('2d'); g.clearRect(0, 0, view.imgW, view.imgH); g.drawImage(SKP.bg, 0, 0);
  SKP.strokes.forEach(s => { for (let i = 1; i < s.pts.length; i++) spSeg(g, s, s.pts[i - 1], s.pts[i]); if (s.pts.length === 1) spSeg(g, s, s.pts[0], s.pts[0]); });
  layoutSketchStage();
}
function spSeg(g, s, a, b) { g.strokeStyle = s.e ? '#fff' : s.c; g.lineCap = g.lineJoin = 'round'; g.lineWidth = (s.e ? s.w * 4 : s.w) * (b[2] || 1); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); }
function spBind() {
  const ink = $('#skInkC'), bar = $('#spBar'); if (!ink || !bar) return;
  const pt = e => { const p = imgPoint(e); return [p[0], p[1], e.pointerType === 'pen' && e.pressure ? .4 + e.pressure * 1.2 : 1]; };
  let penSeen = false;
  ink.addEventListener('pointerdown', e => {
    if (!view.draw) return; if (e.pointerType === 'pen') penSeen = true; if (penSeen && e.pointerType === 'touch') return;   // palm rejection once a pen is used
    e.preventDefault(); ink.setPointerCapture(e.pointerId); SKP.cur = { c: SKP.color, w: SKP.w, e: SKP.eraser, pts: [pt(e)] }; SKP.strokes.push(SKP.cur); spSeg(view.base.getContext('2d'), SKP.cur, SKP.cur.pts[0], SKP.cur.pts[0]); spSeg($('#skCanvas').getContext('2d'), SKP.cur, SKP.cur.pts[0], SKP.cur.pts[0]);
  });
  ink.addEventListener('pointermove', e => {
    if (!view.draw || !SKP.cur) return; const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (evs.length ? evs : [e]).forEach(ev => { const a = SKP.cur.pts[SKP.cur.pts.length - 1], b = pt(ev); SKP.cur.pts.push(b); spSeg(view.base.getContext('2d'), SKP.cur, a, b); spSeg($('#skCanvas').getContext('2d'), SKP.cur, a, b); });
  });
  const end = () => { SKP.cur = null; };
  ink.addEventListener('pointerup', end); ink.addEventListener('pointercancel', end);
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.spc) { SKP.color = b.dataset.spc; SKP.eraser = false; spBarRender(); }
    else if ('spe' in b.dataset) { SKP.eraser = !SKP.eraser; spBarRender(); }
    else if ('spu' in b.dataset) spUndo();
  });
  bar.addEventListener('change', e => {
    if ('spw' in e.target.dataset) SKP.w = +e.target.value;
    if ('spg' in e.target.dataset) { SKP.grid = e.target.value; const c = document.createElement('canvas'); c.width = view.imgW; c.height = view.imgH; spBackground(c, SKP.grid); SKP.bg = c; spRedraw(); }
  });
  $('#tDraw').onclick = () => setMode('draw'); $('#tBlank').onclick = spNewPage; const bb = $('#btnBlank'); if (bb) bb.onclick = spNewPage;
  document.addEventListener('keydown', e => { if (view.draw && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(input|textarea|select)$/i.test(e.target.tagName || '')) { e.preventDefault(); e.stopImmediatePropagation(); spUndo(); } }, true);
}
function spUndo() { if (!SKP.strokes.length) return toast('Nothing to undo on this page.'); SKP.strokes.pop(); spRedraw(); }
