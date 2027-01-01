/* App wiring: viewers, workbench tabs, AI actions, exports. */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const view = {
  tab: 'symbols', dtab: 'pid', sel: null, findings: [], aiReview: null, listTab: 'equipment', fchip: 'ALL',
  base: null, ink: null, imgW: 0, imgH: 0, zoom: 1, skAuto: true, drZoom: 1, drAuto: true,
  marks: { pid: [], iso: [] }, sec: [], secMode: false, secAnchor: null, mark: false, markTool: 'pen', stroke: null, isoSig: '',
  pen: false, crop: false, conn: false, connFrom: null, layoutMode: 'sketch', isoScale: 'schematic', dots: true,
  lib: { exemplars: [], useStarter: true }, legendBlob: null, accept: false, dl: null,
};

/* ================= utilities ================= */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3800); }
async function withBusy(text, fn) {
  $('#busyText').textContent = text; $('#busy').hidden = false;
  try { return await fn(); } catch (e) { toast(e.message || String(e)); console.error(e); } finally { $('#busy').hidden = true; }
}
function modal(title, bodyHTML, buttons) {
  return new Promise(res => {
    const root = $('#modalRoot'); root.innerHTML = `<div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><h2>${esc(title)}</h2><div>${bodyHTML}</div><div class="row" style="justify-content:flex-end">${buttons.map((b, i) => `<button class="btn ${b.pri ? 'pri' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div></div>`;
    $$('button', root).forEach(b => b.onclick = () => { const v = buttons[+b.dataset.i].value; const inputs = {}; $$('[data-mf]', root).forEach(i => inputs[i.dataset.mf] = (i.type === 'checkbox' || i.type === 'radio') ? i.checked : i.value); root.innerHTML = ''; res({ value: v, inputs }); });
    const f = $('input,select,button', root); if (f) f.focus();
  });
}
async function saveFile(name, data) {
  try {
    if (view.dl) { await view.dl.save({ filename: name, data }); toast('Saved ' + name); return; }
    const blob = data instanceof Blob ? data : new Blob([data]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) { if (e && e.code === 'declined') return; toast('Could not save: ' + (e.message || e.code || e)); }
}
function dataUriToBlob(u) { const [h, b] = u.split(','), mime = h.match(/:(.*?);/)[1], bin = atob(b), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: mime }); }
const strip = o => JSON.parse(JSON.stringify(o, (k, v) => k.startsWith('_') ? undefined : v));
function stamp() { const s = JSON.stringify([S.elements.map(e => ({ ...e, x: 0, y: 0, w: 0, h: 0, conf: 0 })), S.lines, S.defaults, S.fluids]); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }

/* ================= persistence ================= */
function saveLib() { try { localStorage.setItem('pidstudio.lib', JSON.stringify(view.lib)); } catch {} }
function loadLib() { try { const j = JSON.parse(localStorage.getItem('pidstudio.lib') || 'null'); if (j) view.lib = { exemplars: j.exemplars || [], useStarter: j.useStarter !== false }; } catch {} }
function autosave() { try { localStorage.setItem('pidstudio.project', JSON.stringify(strip({ ...S, example: S.example }))); } catch {} }


/* ================= undo / redo and save ================= */
const HIST = { u: [], r: [], cur: null, lock: false, dirty: false, saved: null };
const histSnap = () => JSON.stringify({ m: strip(S), k: view.marks, l: view.layoutMode });
function histInit() { HIST.u = []; HIST.r = []; HIST.cur = histSnap(); updateHistUI(); }
function histPush() {
  if (HIST.lock || HIST.cur === null) return;
  const sn = histSnap(); if (sn === HIST.cur) return;
  HIST.u.push(HIST.cur); if (HIST.u.length > 100) HIST.u.shift(); HIST.r = []; HIST.cur = sn; HIST.dirty = true; updateHistUI();
}
function histRestore(sn) {
  const o = JSON.parse(sn); HIST.lock = true;
  try {
    S = { ...newState(), ...o.m }; view.marks = o.k || { pid: [], iso: [] }; view.stroke = null; view.sel = null; view.sec = []; view.secAnchor = null; view.layoutMode = o.l || view.layoutMode; $('#selLayout').value = view.layoutMode;
    view.aiReview = null; autosave(); refresh({ side: true });
  } finally { HIST.lock = false; }
  HIST.cur = sn; HIST.dirty = true; updateHistUI();
}
function undo() { if (!HIST.u.length) return toast('Nothing to undo.'); HIST.r.push(HIST.cur); histRestore(HIST.u.pop()); }
function redo() { if (!HIST.r.length) return toast('Nothing to redo.'); HIST.u.push(HIST.cur); histRestore(HIST.r.pop()); }
function updateHistUI() {
  const u = $('#btnUndo'), r = $('#btnRedo'); if (!u) return;
  u.disabled = !HIST.u.length; r.disabled = !HIST.r.length;
  const mu = $('#mkUndo'), mr = $('#mkRedo'); if (mu) { mu.disabled = !HIST.u.length; mr.disabled = !HIST.r.length; }
  const st = $('#saveStat'); if (st) { st.className = 'savestat' + (HIST.dirty ? ' dirty' : ''); st.textContent = HIST.dirty ? 'Unsaved changes' : (HIST.saved ? 'Saved ' + HIST.saved : ''); }
}
async function doSave() {
  autosave();
  const name = `${S.project.drawing_no}_rev${S.project.revision}.pidproject.json`;
  await saveFile(name, JSON.stringify({ v: 2, model: strip(S), marks: view.marks, layout: view.layoutMode, image: view.base ? view.base.toDataURL('image/jpeg', .85) : null }));
  HIST.dirty = false; HIST.saved = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); updateHistUI();
}
function bindHistory() {
  $('#selFlowU').onchange = e => setFlowUnit(e.target.value); syncFlowUnitSel();
  $('#btnUndo').onclick = undo; $('#btnRedo').onclick = redo; $('#btnSave').onclick = doSave; $('#mkRedo').onclick = redo;
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase(), typing = /^(input|textarea|select)$/i.test((e.target.tagName || '')) || e.target.isContentEditable;
    if (k === 's') { e.preventDefault(); doSave(); }
    else if (!typing && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (!typing && k === 'y') { e.preventDefault(); redo(); }
  });
}

/* ================= refresh pipeline ================= */
function addNode(lid) {
  const l = S.lines.find(x => x.id === lid); if (!l) return;
  const L = num(lget(l, 'length_m')) || 10, cur = lineNodes(l), at = cur.length ? (Math.max(...cur.map(n => +n.at_m || 0)) + L) / 2 : L / 2;
  const used = new Set(S.lines.flatMap(x => lineNodes(x).map(n => n.id))); let k = 1; while (used.has('N-' + String(k).padStart(2, '0'))) k++;
  (l.nodes = l.nodes || []).push({ id: 'N-' + String(k).padStart(2, '0'), at_m: Math.round(at * 10) / 10 }); touch(); renderSide();
}
function touch() { if (S.issued) { S.issued = false; toast('Edited after issue: status is back to draft.'); } S.example = S.example && false; autosave(); refresh({ side: false }); }
function refresh(o = {}) {
  syncFlowUnitSel();
  try { if (typeof sysApplySizing === 'function') sysApplySizing(); } catch (e) { /* sizing is a convenience */ }
  histPush();
  view.findings = runRules(); try { accBtn(); } catch (e) { /* not ready */ }
  $('#projName').textContent = S.project.name + (S.example ? '' : '');
  renderSteps(); renderBadges();
  renderSketchOverlay(); renderDrawing();
  if (o.side !== false) renderSide();
}
function counts() { const f = view.findings; return { err: f.filter(x => x.sev === 'ERROR').length, warn: f.filter(x => x.sev === 'WARN').length, q: f.filter(x => x.sev === 'QUESTION').length }; }
function unknowns() { return S.elements.filter(e => e.type === 'unknown'); }
function lowConf() { return S.elements.filter(e => e.type !== 'unknown' && has(e.conf) && +e.conf < 0.7 && !e.confirmed); }
function renderBadges() {
  const c = counts(), u = unknowns().length + lowConf().length, m = missingItems().length;
  const set = (id, txt, cls) => { const el = $(id); el.textContent = txt; el.className = 'bdg ' + (cls || ''); };
  set('#bSym', u ? u : '', u ? 'err' : ''); set('#bData', m ? m : '', m ? 'warn' : '');
  set('#bChk', c.err ? c.err : (c.warn ? c.warn : ''), c.err ? 'err' : 'warn');
}
function renderSteps() {
  const hasImg = !!view.base, recog = S.elements.length > 0 && !S.example, conf = recog && !unknowns().length && !lowConf().length;
  const data = S.elements.length > 0 && missingItems().length === 0, c = counts();
  const checked = !!view.aiReview && c.err === 0;
  const st = [['Sketch', hasImg], ['Recognise', recog], ['Confirm symbols', conf], ['Add data', data], ['Check', checked], ['Issue', S.issued]];
  let cur = st.findIndex(s => !s[1]);
  $('#steps').innerHTML = st.map((s, i) => `<li class="${s[1] ? 'done' : i === cur ? 'cur' : ''}">${esc(s[0])}</li>`).join('');
}

/* ================= sketch viewer ================= */
function setImageFrom(src) {
  const img = new Image();
  img.onload = () => {
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    view.base = c; view.imgW = c.width; view.imgH = c.height;
    view.ink = document.createElement('canvas'); view.ink.width = c.width; view.ink.height = c.height;
    view.blank = false; view.hideOv = false; view.skAuto = true; layoutSketchStage(); refresh({ side: true }); if (typeof spRebase === 'function') spRebase();
    toast('Sketch loaded. Auto-trim and Crop remove OneNote margins; then press Recognise sketch.');
  };
  img.onerror = () => toast('That file could not be read as an image.');
  img.src = src;
}
function setImageFile(f) { if (!f || !f.type.startsWith('image/')) return; const r = new FileReader(); r.onload = () => setImageFrom(r.result); r.readAsDataURL(f); }
function layoutSketchStage() {
  const stg = $('#skStage'), emp = $('#skEmpty');
  if (!view.base) { stg.hidden = true; emp.hidden = false; return; }
  emp.hidden = true; stg.hidden = false;
  const v = $('#skViewer');
  if (view.skAuto) view.zoom = Math.max(.1, Math.min(2, (v.clientWidth - 24) / view.imgW, (v.clientHeight - 24) / view.imgH));
  stg.style.width = view.imgW * view.zoom + 'px'; stg.style.height = view.imgH * view.zoom + 'px';
  for (const id of ['skCanvas', 'skInkC']) { const c = $('#' + id); c.width = view.imgW; c.height = view.imgH; }
  $('#skCanvas').getContext('2d').drawImage(view.base, 0, 0);
  const ic = $('#skInkC').getContext('2d'); ic.clearRect(0, 0, view.imgW, view.imgH); ic.drawImage(view.ink, 0, 0);
  $('#skOverlay').setAttribute('viewBox', `0 0 ${view.imgW} ${view.imgH}`);
}
function renderSketchOverlay() {
  if (!view.base) return;
  if (view.hideOv) { $('#skOverlay').innerHTML = ''; return; }
  $('#skOverlay').innerHTML = sketchOverlay({ selected: view.sel, connectFrom: view.connFrom, findings: view.findings });
}
function skZoom(f) { view.skAuto = false; view.zoom = Math.max(.1, Math.min(4, view.zoom * f)); layoutSketchStage(); }
function cropTo(r) {
  r = { x: Math.max(0, Math.round(r.x)), y: Math.max(0, Math.round(r.y)), w: Math.round(r.w), h: Math.round(r.h) };
  r.w = Math.min(r.w, view.imgW - r.x); r.h = Math.min(r.h, view.imgH - r.y);
  if (r.w < 30 || r.h < 30) return;
  const mk = src => { const c = document.createElement('canvas'); c.width = r.w; c.height = r.h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, r.w, r.h); g.drawImage(src, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); return c; };
  view.base = mk(view.base); view.ink = mk(view.ink); view.imgW = r.w; view.imgH = r.h;
  S.elements.forEach(e => { if (has(e.x)) { e.x -= r.x; e.y -= r.y; } });
  view.skAuto = true; layoutSketchStage(); refresh({ side: false }); if (typeof spRebase === 'function') spRebase();
}
function autoTrim() {
  if (!view.base) return;
  const g = view.base.getContext('2d'), d = g.getImageData(0, 0, view.imgW, view.imgH).data;
  let x0 = view.imgW, y0 = view.imgH, x1 = 0, y1 = 0;
  for (let y = 0; y < view.imgH; y += 2) for (let x = 0; x < view.imgW; x += 2) { const i = (y * view.imgW + x) * 4; if (d[i] < 215 || d[i + 1] < 215 || d[i + 2] < 215) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 <= x0) return toast('Nothing to trim.');
  const p = 24; cropTo({ x: x0 - p, y: y0 - p, w: x1 - x0 + 2 * p, h: y1 - y0 + 2 * p });
}
function imgPoint(ev) { const r = $('#skStage').getBoundingClientRect(); return [(ev.clientX - r.left) * view.imgW / r.width, (ev.clientY - r.top) * view.imgH / r.height]; }
function bindSketch() {
  const stg = $('#skStage'), ink = $('#skInkC');
  let drawing = false, last = null, cstart = null;
  ink.addEventListener('pointerdown', e => { if (!view.pen || view.draw) return; drawing = true; last = imgPoint(e); ink.setPointerCapture(e.pointerId); });
  ink.addEventListener('pointermove', e => {
    if (!drawing) return; const p = imgPoint(e);
    for (const c of [view.ink, $('#skInkC')]) { const g = c.getContext('2d'); g.strokeStyle = '#e11d1d'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); }
    last = p;
  });
  ink.addEventListener('pointerup', () => drawing = false);
  stg.addEventListener('pointerdown', e => { if (!view.crop) return; cstart = imgPoint(e); stg.setPointerCapture(e.pointerId); });
  stg.addEventListener('pointermove', e => {
    if (!view.crop || !cstart) return; const p = imgPoint(e), k = view.zoom, b = $('#cropBox');
    b.hidden = false; b.style.left = Math.min(cstart[0], p[0]) * k + 'px'; b.style.top = Math.min(cstart[1], p[1]) * k + 'px'; b.style.width = Math.abs(p[0] - cstart[0]) * k + 'px'; b.style.height = Math.abs(p[1] - cstart[1]) * k + 'px';
  });
  stg.addEventListener('pointerup', e => {
    if (!view.crop || !cstart) return; const p = imgPoint(e); $('#cropBox').hidden = true;
    const r = { x: Math.min(cstart[0], p[0]), y: Math.min(cstart[1], p[1]), w: Math.abs(p[0] - cstart[0]), h: Math.abs(p[1] - cstart[1]) }; cstart = null;
    setMode('crop', false); cropTo(r);
  });
  $('#skOverlay').addEventListener('click', e => pick(e));
  const v = $('#skViewer');
  v.addEventListener('dragover', e => { e.preventDefault(); v.classList.add('drag'); });
  v.addEventListener('dragleave', () => v.classList.remove('drag'));
  v.addEventListener('drop', e => { e.preventDefault(); v.classList.remove('drag'); setImageFile(e.dataTransfer.files[0]); });
  document.addEventListener('paste', e => { const it = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/')); if (it) { e.preventDefault(); setImageFile(it.getAsFile()); } });
  $('#fileIn').addEventListener('change', e => { setImageFile(e.target.files[0]); e.target.value = ''; });
  $('#tTrim').onclick = autoTrim;
  $('#tInk').onclick = () => { if (!view.ink) return; view.ink.getContext('2d').clearRect(0, 0, view.imgW, view.imgH); layoutSketchStage(); };
  $('#tClear').onclick = clearSketch;
  $('#tPen').onclick = () => setMode('pen'); $('#tCrop').onclick = () => setMode('crop'); $('#tConn').onclick = () => setMode('conn');
  if (typeof spBind === 'function') spBind();
  $('#skZp').onclick = () => skZoom(1.25); $('#skZm').onclick = () => skZoom(.8); $('#skFit').onclick = () => { view.skAuto = true; layoutSketchStage(); };
}
async function clearSketch() {
  if (!view.base && !S.elements.length) return toast('Nothing to clear.');
  const r = await modal('Clear the sketch?', `<p>Use this when the layout or isometric looks wrong, or after a last-minute change: clear it, paste the revised sketch, and press Recognise sketch again.</p>
    <label class="chk" style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="cs" data-mf="keep" checked> <span><b>Clear the sketch image and pen marks only.</b> Keep the P&amp;ID, the data you entered and the AI review.</span></label><br>
    <label class="chk" style="display:flex;gap:8px;align-items:flex-start"><input type="radio" name="cs" data-mf="wipe"> <span><b>Clear the sketch and the P&amp;ID built from it.</b> Project details, fluids and defaults are kept; items, lines and the AI review are removed.</span></label>`,
    [{ label: 'Cancel', value: false }, { label: 'Clear', value: true, pri: true }]);
  if (!r.value) return;
  setMode('pen', false);
  view.base = null; view.ink = null; view.imgW = view.imgH = 0; view.blank = false;
  if (r.inputs.wipe) { const k = [S.project, S.fluids, S.defaults, S.custom, S.sys]; S = newState(); [S.project, S.fluids, S.defaults, S.custom, S.sys] = k; view.aiReview = null; view.sel = null; view.layoutMode = 'auto'; $('#selLayout').value = 'auto'; autosave(); }
  else if (S.elements.some(e => has(e.x))) toast('Sketch cleared. The P&ID keeps your sketch layout; choose Auto layout to rearrange it.');
  layoutSketchStage(); refresh({ side: true });
}
function setMode(m, on) {
  const cur = view[m]; const next = on === undefined ? !cur : on;
  view.pen = view.crop = view.conn = view.draw = false; view.connFrom = null; view[m] = next;
  $('#tPen').classList.toggle('on', view.pen); $('#tCrop').classList.toggle('on', view.crop); $('#tConn').classList.toggle('on', view.conn); $('#tDraw').classList.toggle('on', view.draw);
  $('#skInkC').classList.toggle('pen', view.pen || view.draw); $('#skStage').classList.toggle('cropping', view.crop);
  $('#skOverlay').classList.toggle('nopt', view.crop || view.pen || view.draw); if (typeof spEnter === 'function') spEnter(!!view.draw);
  if (next && m === 'conn') toast('Connect: click the upstream item, then the downstream item.');
  renderSketchOverlay();
}

/* selection (shared by sketch + drawings) */
function pick(ev) {
  const g = ev.target.closest('[data-id]'); if (!g) return;
  const id = g.dataset.id;
  if (view.conn) {
    if (!E(id)) return;
    if (!view.connFrom) { view.connFrom = id; renderSketchOverlay(); toast(`From ${id}. Now click the downstream item.`); return; }
    if (view.connFrom !== id) { addLine(view.connFrom, id); }
    view.connFrom = null; return;
  }
  if (view.stMode && E(id) && (E(id).type === 'pump' || VALVES.has(E(id).type))) { stToggle(id); return; }
  if (view.hydMode && S.lines.some(l => l.id === id)) { hydToggle(id, ev.shiftKey); return; }
  if (view.secMode && S.lines.some(l => l.id === id)) { secClick(id); return; }
  select(id);
}
/* ---- Hydraulics sections: click pipe lines on the P&ID to choose what the Hydraulics tab shows ---- */
function hydSecOrdered(set) {   // keep the order of the main path so the profile reads source to destination
  let full = []; try { full = hydMainPath(hydBuild(), true); } catch (e) { /* no net */ }
  const a = full.filter(id => set.has(id)); return a.concat([...set].filter(id => !a.includes(id)));
}
function hydToggle(id, range) {
  const cur = new Set(Array.isArray(S.hydSec) ? S.hydSec : []); let add = [id];
  if (range && view.hydAnchor && view.hydAnchor !== id) { const a = S.lines.find(x => x.id === view.hydAnchor), b = S.lines.find(x => x.id === id); if (a && b) add = linePath(a, b); }
  const on = add.every(x => cur.has(x)); add.forEach(x => on ? cur.delete(x) : cur.add(x)); view.hydAnchor = id;
  if (cur.size) S.hydSec = hydSecOrdered(cur); else delete S.hydSec;
  touch(); renderDrawing(); hydBarRender();
}
function hydBarRender() {
  const b = $('#hydBar'); if (!b) return; b.hidden = !view.hydMode; const bt = $('#btnHyd'); if (bt) { bt.classList.toggle('on', !!view.hydMode); bt.setAttribute('aria-pressed', !!view.hydMode); }
  if (!view.hydMode) return; const n = Array.isArray(S.hydSec) ? S.hydSec.length : 0;
  b.innerHTML = `<span class="small"><b>Click pipe lines</b> to add or remove them (Shift+click = whole run). ${n ? `<b>${n} line(s)</b> are blue = simulated.` : 'Nothing picked: the whole system is shown.'}</span> <button class="btn sm" data-hb="main">Main path</button><button class="btn sm" data-hb="all">Whole system</button><button class="btn sm" data-hb="clear">Clear</button><button class="btn sm pri" data-hb="go">Show in Hydraulics</button>`;
}
function hydBarClick(ev) {
  const a = ev.target.dataset && ev.target.dataset.hb; if (!a) return;
  if (a === 'main') { try { S.hydSec = hydMainPath(hydBuild(), true).slice(); } catch (e) { toast('No main path yet.'); return; } }
  else if (a === 'all' || a === 'clear') delete S.hydSec;
  else if (a === 'go') { view.hydMode = false; hydBarRender(); renderDrawing(); const t = $$('.dtab').find(x => x.dataset.d === 'hyd'); if (t) t.click(); return; }
  touch(); renderDrawing(); hydBarRender();
}
/* ---- section select: pick the first and last line of a run to change material / PN together ---- */
function linePath(a, b) {
  const adj = {}; S.lines.forEach(l => { (adj[l.from] = adj[l.from] || []).push([l.to, l.id]); (adj[l.to] = adj[l.to] || []).push([l.from, l.id]); });
  let best = null;
  [a.from, a.to].forEach(s => [b.from, b.to].forEach(t => {
    const prev = { [s]: null }, q = [s];
    while (q.length) { const n = q.shift(); if (n === t) break; (adj[n] || []).forEach(([m, lid]) => { if (!(m in prev)) { prev[m] = [n, lid]; q.push(m); } }); }
    if (!(t in prev)) return; const ids = []; let c = t; while (prev[c]) { ids.unshift(prev[c][1]); c = prev[c][0]; }
    if (!best || ids.length < best.length) best = ids;
  }));
  return best ? [...new Set([a.id, ...best, b.id])] : [a.id, b.id];
}
function secClick(id) {
  const l = S.lines.find(x => x.id === id);
  if (!view.secAnchor || view.sec.length > 1) { view.secAnchor = id; view.sec = [id]; toast(`Section starts at ${id}. Click the last line of the section.`); }
  else { view.sec = view.secAnchor === id ? [id] : linePath(S.lines.find(x => x.id === view.secAnchor), l); toast(`Section: ${view.sec.length} line(s). Change the material in the Item tab.`); view.secAnchor = null; }
  view.tab = 'item'; renderDrawing(); renderSide();
}
function secOff() { view.secMode = false; view.sec = []; view.secAnchor = null; const b = $('#btnSec'); if (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); } renderDrawing(); renderSide(); }
function secCard() {
  if (!view.sec.length) return '';
  const ls = view.sec.map(i => S.lines.find(x => x.id === i)).filter(Boolean), tot = ls.reduce((s, l) => s + (num(lget(l, 'length_m')) || 0), 0), cnt = {};
  ls.forEach(l => { const m = lget(l, 'material') || '(none)'; cnt[m] = (cnt[m] || 0) + 1; });
  const f = (k, list) => `<div class="fld"><label>${esc(ATTRS[k].label)}</label><select id="sec_${k}">${optHTML(list, '', '(keep)')}</select></div>`;
  return `<div class="sec secbox"><h3>Section: ${ls.length} line${ls.length > 1 ? 's' : ''} <span class="hint">${tot ? tot + ' m' : ''}</span></h3>
    <p class="hint">${ls.map(l => esc(l.id)).join(' → ')}<br>Now: ${Object.entries(cnt).map(([m, n]) => `${esc(nice(m))} × ${n}`).join(', ')}</p>
    ${f('material', Object.keys(REF.materials))}${f('pressure_class', ATTRS.pressure_class.choices)}${f('dn', ATTRS.dn.choices)}${f('installation', ATTRS.installation.choices)}
    <div class="row sp"><button class="btn sm pri" data-act="secHyd" title="The Hydraulics tab shows its profile, tables and findings for this section only (the simulation still solves the whole system)">Show in Hydraulics</button></div>
    <div class="row sp"><button class="btn sm pri" data-act="secApply">Apply to ${ls.length} line${ls.length > 1 ? 's' : ''}</button><button class="btn sm" data-act="secClear">Clear section</button></div>
    <p class="hint">Hydraulics (pipe ID, wave speed, rating) and spool data pick up the new material automatically.</p></div>`;
}
function secApply() {
  const ks = ['material', 'pressure_class', 'dn', 'installation'], vals = {}; ks.forEach(k => { const v = $('#sec_' + k).value; if (v !== '') vals[k] = ATTRS[k].type === 'num' ? +v : v; });
  if (!Object.keys(vals).length) { toast('Pick at least one value to change.'); return; }
  view.sec.forEach(id => { const l = S.lines.find(x => x.id === id); if (l) Object.assign(l, vals); });
  toast(`Updated ${view.sec.length} line(s): ${Object.entries(vals).map(([k, v]) => k + ' = ' + v).join(', ')}`); touch(); refresh();
}
function select(id, find) { view.sel = id; view.tab = 'item'; renderSketchOverlay(); renderDrawing(); renderSide(); if (find) locate(id); }
/* Scroll the drawing so the selected item sits in the middle of the viewer (the item pulses so it is easy to spot). */
function locate(id) {
  const v = $('#drViewer'), el = v && v.querySelector(`[data-id="${CSS.escape(id)}"]`); if (!el) return;
  const vr = v.getBoundingClientRect(), er = el.getBoundingClientRect();
  v.scrollLeft += er.left + er.width / 2 - (vr.left + vr.width / 2); v.scrollTop += er.top + er.height / 2 - (vr.top + vr.height / 2);
}
/* ---- copy data between items of the same type ---- */
const dataKeys = e => [...new Set([...(tdef(e).req || []), ...(OPTIONAL[e.type] || [])])];
const filledKeys = e => dataKeys(e).filter(k => has(e[k]));
function gapFrom(src, tgt, over) { return dataKeys(src).filter(k => has(src[k]) && (over || !has(tgt[k])) && String(src[k]) !== String(tgt[k])); }
function conflicts(src, tgt) { return dataKeys(src).filter(k => has(src[k]) && has(tgt[k]) && String(src[k]) !== String(tgt[k])).length; }
function donorsFor(e) {
  return S.elements.filter(x => x.id !== e.id && x.type === e.type && filledKeys(x).length)
    .map(x => ({ x, gain: gapFrom(x, e).length, conf: conflicts(x, e), n: filledKeys(x).length }))
    .sort((p, q) => p.conf - q.conf || q.gain - p.gain || q.n - p.n);
}
function copyData(fromId, toIds, over) {
  const src = E(fromId); let n = 0, items = 0;
  toIds.forEach(id => { const t = E(id); if (!t || !src) return; const ks = gapFrom(src, t, over); ks.forEach(k => { t[k] = src[k]; }); if (ks.length) items++; n += ks.length; });
  touch(); renderSide(); toast(n ? `Copied ${n} value(s) from ${fromId} to ${items} item(s).` : 'Nothing to copy: the other item already has those values.');
}
function addLine(a, b) {
  if (S.lines.some(l => l.from === a && l.to === b)) return toast('That line already exists.');
  const id = nextLineId(); S.lines.push({ id, from: a, to: b }); touch(); renderSide(); renderDrawing(); toast(`Added ${id}: ${a} → ${b}`); connCheck(a, 'joined'); connCheck(b, 'joined');
}

/* ================= drawing viewer ================= */

/* ================= Play: water flowing through the isometric ================= */
const flow = { mode: false, playing: false, t: 0, last: 0, raf: 0, speed: 1, refs: null };
const FLOW_SPEED = 170;                                   // drawing units per second at normal speed
function flowAttach() {
  if (!flow.mode || view.dtab !== 'iso') { flow.refs = null; return; }
  const st = $('#drStage'), lines = {};
  $$('#drStage .water').forEach(w => { lines[w.dataset.wl] = { w, s: st.querySelector(`.sheen[data-wl="${CSS.escape(w.dataset.wl)}"]`), len: w.getTotalLength(), dist: 0 }; });
  /* every pump sends its own water front down its own pipe: a pipe is wetted as soon as the EARLIEST upstream front reaches it (water from the other pumps joins in, it is never waited for).
     Pumps start one after the other (P-101, then P-102, then P-103), a fixed gap apart. */
  const pOrd = S.elements.filter(e => e.type === 'pump').map(e => e.id).sort(), STAG = 260;
  const firstPump = (id, seen = new Set()) => { if (seen.has(id)) return null; seen.add(id); const e = E(id); if (e && e.type === 'pump') return id; for (const o of outs(id)) { const r = firstPump(o.to, seen); if (r) return r; } return null; };
  S.lines.forEach(l => { const me = lines[l.id]; if (!me) return; const ups = ins(l.from).filter(u => lines[u.id]); me.src = !ups.length; me.dist = me.src ? Math.max(0, pOrd.indexOf(firstPump(l.to))) * STAG : Infinity; });
  for (let k = 0; k <= S.lines.length; k++) S.lines.forEach(l => { const me = lines[l.id]; if (!me || me.src) return; ins(l.from).forEach(u => { const up = lines[u.id]; if (up && up.dist + up.len < me.dist) me.dist = up.dist + up.len; }); });
  Object.values(lines).forEach(o => { if (!isFinite(o.dist)) o.dist = 0; });
  const total = Math.max(1, ...Object.values(lines).map(x => x.dist + x.len));
  // flows for the readouts and tank levels: from the steady hydraulic solution (falls back to the line data)
  const q = {}; let asm = 0;
  try { const net = hydBuild(), sol = hydSteady(net); asm = net.assume.length; sol.pipes.forEach(x => q[x.id] = Math.abs(x.Q)); } catch (e) { S.lines.forEach(l => q[l.id] = num(lget(l, 'flow_ls')) || 0); }
  const tk = {}; S.elements.filter(e => e.type === 'tank').forEach(e => { const role = !ins(e.id).length ? 'src' : !outs(e.id).length ? 'dst' : 'mid', g = tankGeom(e, role);
    tk[e.id] = { role, g, q: role === 'src' ? outs(e.id).reduce((s, l) => s + (q[l.id] || 0), 0) : ins(e.id).reduce((s, l) => s + (q[l.id] || 0), 0) }; });
  const src = Object.values(tk).find(x => x.role === 'src'), dst = Object.values(tk).find(x => x.role === 'dst');
  const Qs = S.lines.filter(l => !ins(l.from).length && E(l.from) && E(l.from).type !== 'air_valve').reduce((s, l) => s + (q[l.id] || 0), 0);
  const comp = Math.max(30, Math.min(7200, Qs > 0 ? (src ? .5 * src.g.A * Math.max(.2, src.g.init - src.g.minL) : dst ? .5 * dst.g.A * Math.max(.2, dst.g.maxL - dst.g.init) : 0) / (Qs / 1000) / 20 || 600 : 600));
  flow.refs = { lines, total, q, tk, comp, Qs, asm, tanks: $$('#drStage .tw-body'), tops: $$('#drStage .tw-top'), marks: $$('#drStage .tw-mark'), lbls: $$('#drStage .tw-lbl'), reads: $$('#drStage .ft-read'), clock: $('#flowClock'), spins: $$('#drStage .rotpart') };
  flowFrame();
}
function flowFrame() {
  const R = flow.refs; if (!R) return;
  const t = flow.t, front = t * FLOW_SPEED, arrive = R.total / FLOW_SPEED;
  Object.values(R.lines).forEach(o => {
    const vis = Math.max(0, Math.min(o.len, front - o.dist));
    o.w.setAttribute('stroke-dasharray', `${vis.toFixed(1)} ${(o.len + 30).toFixed(1)}`);
    if (o.s) { o.s.setAttribute('opacity', vis >= o.len - .5 ? 1 : 0); o.s.setAttribute('stroke-dashoffset', (-((t * 80) % 26)).toFixed(1)); }
  });
  const level = {};
  Object.entries(R.tk).forEach(([id, x]) => {
    const g = x.g, vol = x.q / 1000 * R.comp;                 // m3 moved per display second
    let L = g.init;
    if (x.role === 'src') L = Math.max(g.minL, g.init - vol * t / g.A);
    else if (x.role === 'dst') L = Math.min(g.maxL, g.init + vol * Math.max(0, t - arrive) / g.A);
    level[id] = L;
  });
  R.tanks.forEach((el, i) => {
    const id = el.dataset.tk, g = R.tk[id].g, f = level[id] / g.H, w = (el.dataset.nest === '1' ? tankWaterN : tankWaterD)(+el.dataset.cx, +el.dataset.cy, f); el.setAttribute('d', w.body); if (R.tops[i]) { R.tops[i].setAttribute('cy', w.top); R.tops[i].setAttribute('rx', w.rx); R.tops[i].setAttribute('ry', w.ry); }
  });
  R.marks.forEach(m => { const id = m.dataset.tk, g = R.tk[id].g, y = +m.dataset.yb - 68 * level[id] / g.H; m.setAttribute('transform', `translate(0,${y})`); });
  R.lbls.forEach(m => { const id = m.dataset.tk, g = R.tk[id].g, y = +m.dataset.yb - 68 * level[id] / g.H; m.setAttribute('y', y - 6); m.textContent = `${level[id].toFixed(2)} m${g.base ? ' (RL ' + (g.base + level[id]).toFixed(2) + ')' : ''}${level[id] <= g.minL + 1e-6 && R.tk[id].role === 'src' ? ' LWL' : ''}`; });
  R.reads.forEach(el => {
    const fm = E(el.dataset.ft), up = fm && ins(fm.id)[0], o = up && R.lines[up.id];
    const reached = o ? Math.max(0, Math.min(1, (front - (o.dist + o.len)) / 60)) : 0, qv = up ? (R.q[up.id] || 0) * reached : 0;
    el.textContent = fq(qv, 1);
  });
  if (R.clock) { const secs = Math.max(0, t) * R.comp, hh = Math.floor(secs / 3600), mm = Math.floor((secs % 3600) / 60); R.clock.textContent = `Pumping ${hh} h ${String(mm).padStart(2, '0')} min  ·  ${fq(R.Qs, 1)}  ·  1 s = ${Math.round(R.comp / 60)} min${R.asm ? '  ·  draft flows' : ''}`; }
  const th = t * 11;                                      // rad/s: fast enough to read as spinning, slow enough not to strobe
  R.spins.forEach(el => { const sp = ISO_SPIN[+el.dataset.sp]; if (sp) el.setAttribute('d', spinPath(sp, th)); });
}
function flowTick(now) {
  if (!flow.playing) return;
  flow.t += Math.min(.05, (now - flow.last) / 1000) * flow.speed; flow.last = now;
  flowFrame(); flow.raf = requestAnimationFrame(flowTick);
}
function flowButtons() { const b = $('#btnPlay'); if (b) b.innerHTML = flow.playing ? '&#10074;&#10074; Pause' : (flow.t > 0 ? '&#9654; Resume' : '&#9654; Play flow'); }
function flowPlay() {
  if (view.dtab !== 'iso') return;
  if (!flow.mode) { flow.mode = true; flow.t = 0; renderDrawing(); }
  flow.playing = true; flow.last = performance.now(); cancelAnimationFrame(flow.raf); flow.raf = requestAnimationFrame(flowTick); flowButtons();
}
function flowPause() { flow.playing = false; cancelAnimationFrame(flow.raf); flowButtons(); }
function flowReset() { flowPause(); flow.mode = false; flow.t = 0; renderDrawing(); flowButtons(); }
function bindFlow() {
  $('#btnPlay').onclick = () => flow.playing ? flowPause() : flowPlay();
  $('#btnFlowReset').onclick = flowReset;
  $('#selFlowSpd').onchange = e => { flow.speed = +e.target.value; };
}

function renderDrawing() {
  const v = $('#drViewer'), st = $('#drStage'), paneTab = ['info', 'sys', 'hyd', 'spool', 'pump', 'npsh', 'mit', 'valve', 'logic', 'eps', 'cal', 'rev'].includes(view.dtab) || (view.dtab === 'iso' && view.isoMode !== 'draw');
  $('#infoPane').hidden = view.dtab !== 'info'; $('#sysPane').hidden = view.dtab !== 'sys'; $('#hydPane').hidden = view.dtab !== 'hyd'; $('#spoolPane').hidden = view.dtab !== 'spool'; $('#pumpPane').hidden = view.dtab !== 'pump'; $('#npshPane').hidden = view.dtab !== 'npsh'; $('#mitPane').hidden = view.dtab !== 'mit'; $('#valvePane').hidden = view.dtab !== 'valve'; $('#logicPane').hidden = view.dtab !== 'logic'; $('#epsPane').hidden = view.dtab !== 'eps'; $('#calPane').hidden = view.dtab !== 'cal'; $('#revPane').hidden = view.dtab !== 'rev'; $('#isoPane').hidden = !(view.dtab === 'iso' && view.isoMode !== 'draw'); { const b3 = $('#btnIso3D'); if (b3) { b3.hidden = !(view.dtab === 'iso' && view.isoMode === 'draw'); b3.onclick = () => { view.isoMode = '3d'; renderDrawing(); }; } } st.hidden = paneTab; $('#drTools').classList.toggle('panemode', paneTab);
  if (paneTab) { const sc = v.scrollTop; view.dtab === 'info' ? infoRender() : view.dtab === 'sys' ? sysRender() : view.dtab === 'hyd' ? hydRender() : view.dtab === 'pump' ? pumpRender() : view.dtab === 'npsh' ? npshRender() : view.dtab === 'mit' ? mitRender() : view.dtab === 'valve' ? vlvRender() : view.dtab === 'logic' ? logicRender() : view.dtab === 'eps' ? epsRender() : view.dtab === 'cal' ? calRender() : view.dtab === 'rev' ? stgReviewRender() : view.dtab === 'iso' ? isoRender() : spoolRender(); v.scrollTop = sc; return; }
  const r = view.dtab === 'pid' ? renderPID({ mode: view.layoutMode, findings: view.findings, selected: view.sel, dots: view.dots }) : renderIso({ scaleMode: view.isoScale, mode: view.layoutMode, findings: view.findings, selected: view.sel, flow: flow.mode });
  const sig = `${Math.round(ISO.yaw)}|${Math.round(ISO.pitch)}|${view.isoScale}`;
  if (sig !== view.isoSig) { if (view.marks.iso.length) { view.marks.iso = []; toast('Isometric marks cleared because the view changed.'); } view.isoSig = sig; }
  r.svg = r.svg.replace(/<\/svg>\s*$/, marksSVG() + '</svg>');
  view.drawing = r; st.innerHTML = r.svg; st.classList.toggle('marking', view.mark);
  if (view.drAuto) view.drZoom = Math.max(.2, Math.min(1.3, (v.clientWidth - 16) / r.w, (v.clientHeight - 16) / r.h));
  st.style.width = r.w * view.drZoom + 'px';
  const iso = view.dtab === 'iso'; updateResetPos();
  $('#lblLayout').hidden = iso; $('#lblScale').hidden = !iso;
  ['lblRot', 'lblTilt', 'btnIsoReset', 'btnSpin', 'btnPlan', 'flowBar'].forEach(id => $('#' + id).hidden = !iso);
  flowAttach();
  st.classList.toggle('iso', iso);
  $('#rngYaw').value = Math.round(ISO.yaw); $('#outYaw').textContent = Math.round(ISO.yaw) + '°'; $('#rngPitch').value = Math.round(ISO.pitch); $('#outPitch').textContent = Math.round(ISO.pitch) + '°';
}

/* ================= mark-up pen on the drawing + AI "apply corrections" ================= */
function marksSVG() {
  const m = view.marks[view.dtab] || [], cur = view.stroke ? [...m, view.stroke] : m;
  return `<g id="marks" fill="none" stroke="#d62728" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" pointer-events="none">${cur.map(s => `<polyline vector-effect="non-scaling-stroke" points="${s.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}"/>`).join('')}</g>`;
}
function drawPoint(stg, e) {
  const svg = stg.querySelector('svg'); if (!svg) return null;
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const q = pt.matrixTransform(svg.getScreenCTM().inverse()); return [q.x, q.y];
}
const currentSVG = () => view.drawing.svg.replace(/<g data-id="[^"]*" data-bi="\d+" class="hit bendh">[\s\S]*?<\/g>/g, '').replace(/<g id="marks"[\s\S]*?<\/g>\s*<\/svg>\s*$/, marksSVG() + '</svg>');
function liveMarks(stg) { const g = stg.querySelector('#marks'); if (g) g.outerHTML = marksSVG(); }
function bindMarkup(stg) {
  stg.addEventListener('pointerdown', e => {
    if (!view.mark || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); try { stg.setPointerCapture(e.pointerId); } catch {}
    const q = drawPoint(stg, e); if (!q) return;
    if (view.markTool === 'erase') { eraseAt(stg, q); view.stroke = 'erase'; return; }
    view.stroke = [q];
  }, true);
  stg.addEventListener('pointermove', e => {
    if (!view.mark || !view.stroke) return;
    const q = drawPoint(stg, e); if (!q) return;
    if (view.stroke === 'erase') { eraseAt(stg, q); return; }
    view.stroke.push(q); liveMarks(stg);
  });
  const end = () => {
    if (!view.stroke) return;
    if (view.stroke === 'erase') { view.stroke = null; histPush(); updateMarkButtons(); return; }
    if (view.stroke !== 'erase') { if (view.stroke.length === 1) view.stroke.push([view.stroke[0][0] + .1, view.stroke[0][1]]); view.marks[view.dtab].push(view.stroke); }
    view.stroke = null; liveMarks(stg); histPush(); updateMarkButtons();
  };
  stg.addEventListener('pointerup', end); stg.addEventListener('pointercancel', end);
}
function eraseAt(stg, q) {
  const r = 16 / Math.max(.05, view.drZoom), m = view.marks[view.dtab], n = m.length;
  view.marks[view.dtab] = m.filter(s => !s.some(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < r));
  if (view.marks[view.dtab].length !== n) liveMarks(stg);
}
function updateMarkButtons() {
  const has = (view.marks[view.dtab] || []).length > 0;
  $('#markTools').hidden = !view.mark; $('#btnMark').classList.toggle('on', view.mark); $('#btnMark').setAttribute('aria-pressed', view.mark);
  $('#mkPen').classList.toggle('on', view.markTool === 'pen'); $('#mkErase').classList.toggle('on', view.markTool === 'erase');
  $('#mkClear').disabled = !has; $('#mkApply').disabled = !has;
}

const SYM_MENU = [
  ['Valves', [['isolation_valve', 'Isolation valve'], ['check_valve', 'Check valve (NRV)'], ['control_valve', 'Control valve (plain)'], ['cv_prv', 'Pressure reducing valve (PRV)'], ['cv_psv', 'Pressure sustaining valve (PSV)'], ['cv_fcv', 'Flow control valve (FCV)'], ['air_valve', 'Air valve / anti-surge'], ['relief_valve', 'Pressure relief valve'], ['scour_valve', 'Scour valve']]],
  ['Pumps and equipment', [['pump', 'Pump'], ['bladder_vessel', 'Bladder surge vessel']]],
  ['Tanks', [['tank', 'Storage tank'], ['turkeys_nest', "Turkey's nest (dam)"]]],
  ['Pipework', [['bend', 'Bend (elbow)'], ['tee', 'T-piece'], ['__pipe', 'Pipeline: join two items']]],
  ['Instruments', [['flowmeter', 'Flowmeter']]]];
function symMenu() {
  let m = document.getElementById('symMenu'); if (m) { m.remove(); return; }
  const b = $('#btnMark'), r = b.getBoundingClientRect(); m = document.createElement('div'); m.id = 'symMenu';
  m.style.cssText = `position:fixed;left:${Math.min(r.left, window.innerWidth - 300)}px;top:${r.bottom + 4}px;width:290px;max-height:${Math.max(220, window.innerHeight - r.bottom - 16)}px;overflow:auto;background:#fff;color:#0f172a;border:1px solid #94a3b8;border-radius:8px;box-shadow:0 8px 24px #0004;z-index:60;padding:6px`;
  m.innerHTML = `<div class="hint" style="padding:2px 6px">Pick a symbol, then click the pipe where it goes (tanks: click an empty spot). Several can be added; Esc stops. Then press Accept changes.</div>` + SYM_MENU.map(([g, items]) => `<div style="font-weight:700;font-size:11px;color:#475569;padding:6px 6px 2px">${g}</div>` + items.map(([k, n]) => `<button class="btn sm" data-sym="${k}" style="display:flex;gap:8px;align-items:center;width:100%;justify-content:flex-start;margin:1px 0;color:#0f172a;background:#f8fafc"><span style="width:30px;display:inline-block">${symIcon(/^cv_/.test(k) ? 'control_valve' : k, 26)}</span>${n}</button>`).join('')).join('') + `<hr><button class="btn sm" data-sym="__pen" style="width:100%;color:#0f172a;background:#f8fafc">Draw corrections with the pen instead</button>`;
  document.body.appendChild(m);
  m.onclick = ev => { const x = ev.target.closest('[data-sym]'); if (!x) return; const k = x.dataset.sym; m.remove(); if (k === '__pipe') { if (view.mark) { view.mark = false; $('#drStage').classList.remove('marking'); updateMarkButtons(); } view.ins = null; updateInsBar(); view.conn = true; view.connFrom = null; toast('Pipeline: click the upstream item, then the downstream item. Esc to stop.'); } else if (k === '__pen') { view.mark = !view.mark; $('#drStage').classList.toggle('marking', view.mark); updateMarkButtons(); } else { if (view.mark) { view.mark = false; $('#drStage').classList.remove('marking'); updateMarkButtons(); } insStart(k); } };
  setTimeout(() => document.addEventListener('click', function f(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('click', f); } }), 0);
}
function bindMarkupButtons() {
  $('#btnMark').onclick = ev => { ev.stopPropagation(); symMenu(); };
  $('#mkPen').onclick = () => { view.markTool = 'pen'; updateMarkButtons(); };
  $('#mkErase').onclick = () => { view.markTool = 'erase'; updateMarkButtons(); };
  $('#mkUndo').onclick = undo;
  $('#mkClear').onclick = () => { view.marks[view.dtab] = []; liveMarks($('#drStage')); histPush(); updateMarkButtons(); };
  $('#mkApply').onclick = applyMarkup;
  updateMarkButtons();
}
function svgToBlob(svg, w, h) {
  return new Promise((res, rej) => {
    const img = new Image(), k = Math.min(1, 1600 / w);
    img.onload = () => { const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => b ? res(b) : rej(new Error('Could not render the drawing.')), 'image/jpeg', .9); };
    img.onerror = () => rej(new Error('Could not render the drawing.'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
function sketchSpacing() {
  const c = e => [has(e.px) ? e.px : e.x + e.w / 2, has(e.py) ? e.py : e.y + e.h / 2];
  const d = S.lines.map(l => [E(l.from), E(l.to)]).filter(([a, b]) => a && b && has(a.x) && has(b.x)).map(([a, b]) => Math.hypot(c(a)[0] - c(b)[0], c(a)[1] - c(b)[1])).sort((a, b) => a - b);
  return d.length ? d[Math.floor(d.length / 2)] : 100;
}
const MOVES = ['left_of', 'right_of', 'above', 'below', 'same_row_as', 'same_column_as'];
function describeOp(o) {
  switch (o.op) {
    case 'reverse_line': return `Reverse flow direction of ${o.line}`;
    case 'delete_line': return `Delete line ${o.line}`;
    case 'delete_element': return `Delete ${o.id}`;
    case 'add_line': return `Add a line ${o.from} → ${o.to}`;
    case 'set_type': return `Change ${o.id} to ${tdef(o.type).name}`;
    case 'set_attr': return `Set ${o.id} ${(ATTRS[o.attr] || {}).label || o.attr} = ${o.value}`;
    case 'set_branch': return `Draw ${o.line} leaving to the ${o.dir} (auto layout)`;
    case 'add_inline': return `Insert a ${tdef(o.type).name} in line ${o.line}`;
    case 'add_branch': return `Add a ${tdef(o.type).name} branching off ${o.line}`;
    case 'add_parallel': return `Add a parallel branch ${o.side || 'below'} the main line: tee on ${o.split_line}, ${(o.items || []).map(t => tdef(t).name).join(' → ')}, rejoining at ${o.join_line}`;
    case 'move': return `Move ${o.id} ${nice(o.where)} ${o.ref}`;
    default: return o.text || '';
  }
}
function validOp(o) {
  if (!o || typeof o !== 'object') return false;
  const el = x => !!E(x), ln = x => S.lines.some(l => l.id === x);
  switch (o.op) {
    case 'reverse_line': case 'delete_line': return ln(o.line);
    case 'delete_element': return el(o.id);
    case 'add_line': return el(o.from) && el(o.to) && o.from !== o.to;
    case 'set_type': return el(o.id) && !!(TYPES[o.type] || S.custom[o.type]);
    case 'set_attr': return (el(o.id) || ln(o.id)) && has(o.attr) && has(o.value);
    case 'set_branch': return ln(o.line) && ['up', 'down', 'left', 'right'].includes(o.dir);
    case 'move': return el(o.id) && el(o.ref) && MOVES.includes(o.where) && o.id !== o.ref;
    case 'add_inline': return ln(o.line) && !!(TYPES[o.type] || S.custom[o.type]) && INLINE.has(o.type);
    case 'add_branch': return ln(o.line) && ['relief_valve', 'air_valve', 'scour_valve'].includes(o.type);
    case 'add_parallel': return ln(o.split_line) && ln(o.join_line) && o.split_line !== o.join_line && Array.isArray(o.items) && o.items.length >= 1 && o.items.length <= 8 && o.items.every(t => TYPES[t] || S.custom[t]);
    case 'note': return has(o.text);
    default: return false;
  }
}
function applyOps(ops) {
  let n = 0;
  ops.forEach(o => {
    if (o.op === 'reverse_line') { const l = S.lines.find(x => x.id === o.line); [l.from, l.to] = [l.to, l.from]; l.flow_dir_assumed = false; n++; }
    else if (o.op === 'delete_line') { S.lines = S.lines.filter(l => l.id !== o.line); n++; }
    else if (o.op === 'delete_element') { delEl(o.id); n++; }
    else if (o.op === 'add_line') { if (!S.lines.some(l => l.from === o.from && l.to === o.to)) { S.lines.push({ id: nextLineId(), from: o.from, to: o.to }); n++; } }
    else if (o.op === 'set_type') { const e = E(o.id); if (e) { retag(e, o.type); n++; } }
    else if (o.op === 'set_attr') { const t = E(o.id) || S.lines.find(l => l.id === o.id); const d = ATTRS[o.attr]; t[o.attr] = d && d.type === 'num' && !isNaN(+o.value) ? +o.value : o.value; n++; }
    else if (o.op === 'set_branch') { S.lines.find(l => l.id === o.line).branch = o.dir; n++; }
    else if (o.op === 'add_inline') { if (addInline(o.line, o.type, +o.at || .5)) n++; }
    else if (o.op === 'add_branch') { if (addBranchOnLine(o.line, o.type, +o.at || .5)) n++; }
    else if (o.op === 'add_parallel') n += addParallel(o);
    else if (o.op === 'move') {
      const e = E(o.id), r = E(o.ref); if (!e || !r || !has(r.x)) return;
      const k = sketchSpacing(), rc = [has(r.px) ? r.px : r.x + r.w / 2, has(r.py) ? r.py : r.y + r.h / 2], cur = [has(e.px) ? e.px : (has(e.x) ? e.x + e.w / 2 : rc[0]), has(e.py) ? e.py : (has(e.y) ? e.y + e.h / 2 : rc[1])];
      const to = { left_of: [rc[0] - k, rc[1]], right_of: [rc[0] + k, rc[1]], above: [rc[0], rc[1] - k], below: [rc[0], rc[1] + k], same_row_as: [cur[0], rc[1]], same_column_as: [rc[0], cur[1]] }[o.where];
      e.px = to[0]; e.py = to[1]; n++;
    }
  });
  return n;
}

function addInline(lid, type, frac) {   // put a new in-line item (isolation valve, check valve ...) in series in a pipe
  const l = S.lines.find(x => x.id === lid); if (!l || !(TYPES[type] || S.custom[type])) return null; const a = E(l.from), b = E(l.to); if (!a || !b) return null;
  const c = e => [has(e.px) ? e.px : e.x + e.w / 2, has(e.py) ? e.py : e.y + e.h / 2], f = frac > 0 && frac < 1 ? Math.min(.9, Math.max(.1, frac)) : .5;
  const sk = [a, b].every(e => has(e.x)), e = { id: nextTag(type), type, w: 24, h: 24, conf: 1, manual: true };
  if (sk) { const pa = c(a), pb = c(b), pt = [pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f]; e.x = pt[0] - 12; e.y = pt[1] - 12; e.px = pt[0]; e.py = pt[1]; }
  S.elements.push(e);
  const second = { ...l, id: nextLineId(), from: e.id }; delete second.branch; delete second.bendAt; delete second.flip; if (has(l.corners)) second.corners = 0;
  if (num(l.length_m) > 0) { const L0 = +l.length_m; l.length_m = +(L0 * f).toFixed(1); second.length_m = +(L0 - l.length_m).toFixed(1); }
  l.to = e.id; S.lines.push(second); return e;
}
/* ---- valve open / closed and pump on / off, set on the P&ID and shared with Hydraulics, Diagram logic and Pump selection ---- */
function stToggle(id) {
  const e = E(id); if (!e) return;
  if (e.type === 'pump') { HYD.p.off[id] = !HYD.p.off[id]; toast(`${id} is now ${HYD.p.off[id] ? 'OFF' : 'ON'}.`); }
  else { e.state = e.state === 'closed' ? 'open' : 'closed'; if (e.state === 'open') delete e.state; toast(`${id} is now ${e.state === 'closed' ? 'CLOSED' : 'OPEN'}.`); }
  touch(); renderDrawing(); stBar();
}
function stBar() {
  const b = $('#stBar'), bt = $('#btnSt'); if (bt) { bt.classList.toggle('on', !!view.stMode); bt.setAttribute('aria-pressed', !!view.stMode); }
  if (!b) return; b.hidden = !view.stMode; if (!view.stMode) return;
  const cl = S.elements.filter(e => e.state === 'closed').map(e => e.id), off = S.elements.filter(e => e.type === 'pump' && HYD.p.off[e.id]).map(e => e.id);
  b.innerHTML = `<b>Valve and pump states.</b> Click a valve to open or close it, a pump to switch it on or off. Closed valves: ${cl.length ? cl.join(', ') : 'none'}. Pumps off: ${off.length ? off.join(', ') : 'none'}. <button class="btn sm" data-st="reset">All valves open, pumps on</button> <button class="btn sm" data-st="done">Done</button>`;
  b.onclick = ev => { const a = ev.target.dataset.st; if (a === 'reset') { S.elements.forEach(e => { delete e.state; }); Object.keys(HYD.p.off).forEach(k => { HYD.p.off[k] = false; }); touch(); renderDrawing(); stBar(); } if (a === 'done') { view.stMode = false; stBar(); renderDrawing(); } };
}
/* ---- accept the sizing / data changes made on the P&ID and carry them through the whole model ---- */
function accSig() { return JSON.stringify([S.elements.map(e => ({ ...e, mx: 0, my: 0 })), S.lines.map(l => ({ ...l, bendAt: 0, flip: 0 })), S.defaults, S.sys]); }
function accBtn() {
  const b = $('#btnAccept'); if (!b) return; const dirty = !S.accepted || S.accepted.sig !== accSig();
  b.classList.toggle('pri', dirty); b.textContent = dirty ? 'Accept changes' : 'Changes accepted'; b.title = dirty ? 'The P&ID has changed since you last accepted. Press to apply the changes to Hydraulics, Pump selection, Diagram logic, Valve sizing and the lists.' : 'The rest of the model is up to date with this P&ID. Accepted ' + S.accepted.when;
}
function accAccept() {
  const prev = S.accepted && S.accepted.snap || null, now = {}; S.lines.forEach(l => { now[l.id] = [lget(l, 'dn'), lget(l, 'pressure_class'), lget(l, 'material'), lget(l, 'length_m')].join('|'); });
  const ch = prev ? Object.keys(now).filter(k => prev[k] !== now[k]).length + Object.keys(prev).filter(k => !(k in now)).length : S.lines.length;
  try { if (typeof sysApplySizing === 'function') sysApplySizing(); } catch (e) { /* convenience */ }
  HYD.last = null; HYD.all = null; try { PMTR = {}; } catch (e) { /* not defined yet */ } try { if (window.PM) { PM._sig = null; PM._P = null; } } catch (e) { /* ok */ }
  try { S.pump && S.pump.d && (S.pump.d._sig = null); } catch (e) { /* ok */ }
  let msg = ''; try { if (typeof pmFromModel === 'function') pmFromModel(true); const r = hydRun('steady'); HYD.last = r; const q = r.steady.elems.filter(e => e.el.type === 'pump' && e.el.run).map(e => `${e.id} ${fq(Math.max(0, e.Q), 1)}`); msg = ' Steady state re-run: ' + q.join(', ') + '.'; } catch (e) { msg = ' (Hydraulics could not run: ' + e.message + ')'; }
  S.accepted = { sig: accSig(), when: new Date().toLocaleString(), snap: now };
  touch(); refresh({ side: true }); accBtn();
  toast(`Changes accepted (${ch} line(s) changed). Hydraulics, Pump selection, Diagram logic and the lists now use the current P&ID.${msg}`);
}
function splitLineWithTee(lid, frac, pt) {   // put a tee in the middle of a line; returns the tee
  const l = S.lines.find(x => x.id === lid), t = { id: nextTag('tee'), type: 'tee', x: pt[0] - 8, y: pt[1] - 8, w: 16, h: 16, px: pt[0], py: pt[1], conf: 1 };
  S.elements.push(t); const second = { ...l, id: nextLineId(), from: t.id }; delete second.branch; if (has(l.corners)) { second.corners = 0; } if (num(l.length_m) > 0) { const L0 = +l.length_m, f1 = Math.min(.9, Math.max(.1, frac || .5)); l.length_m = +(L0 * f1).toFixed(1); second.length_m = +(L0 - l.length_m).toFixed(1); } l.to = t.id; S.lines.push(second); return t;
}
function addBranchOnLine(lid, type, frac) {   // tee on a pipe line plus a branch item (relief / air / scour valve) hanging off it
  const l = S.lines.find(x => x.id === lid); if (!l || !(TYPES[type] || S.custom[type])) return null; const a = E(l.from), b = E(l.to); if (!a || !b) return null;
  const c = e => [has(e.px) ? e.px : e.x + e.w / 2, has(e.py) ? e.py : e.y + e.h / 2], f = frac > 0 && frac < 1 ? frac : .5;
  const sk = [a, b].every(e => has(e.x)), pa = sk ? c(a) : [0, 0], pb = sk ? c(b) : [0, 0], pt = [pa[0] + (pb[0] - pa[0]) * f, pa[1] + (pb[1] - pa[1]) * f];
  const t = splitLineWithTee(lid, f, pt), e = { id: nextTag(type), type, w: 24, h: 24, conf: 1 };
  if (type === 'relief_valve') e.style = 'spring_loaded';
  if (sk) { const up = type !== 'scour_valve', dy = up ? -38 : 38; e.x = pt[0] - 12; e.y = pt[1] + dy - 12; e.px = pt[0]; e.py = pt[1] + dy; } else { ['x', 'y', 'px', 'py'].forEach(k => delete t[k]); }
  S.elements.push(e); S.lines.push({ id: nextLineId(), from: t.id, to: e.id }); return e;
}
function addParallel(o) {   // a second train (e.g. isolation valve, pump, check valve, isolation valve) between two points of the main line
  const c = e => [has(e.px) ? e.px : e.x + e.w / 2, has(e.py) ? e.py : e.y + e.h / 2];
  const sl = S.lines.find(x => x.id === o.split_line), jl = S.lines.find(x => x.id === o.join_line), sa = E(sl.from), sb = E(sl.to), ja = E(jl.from), jb = E(jl.to);
  if (![sa, sb, ja, jb].every(e => e)) return 0;
  if (![sa, sb, ja, jb].every(e => has(e.x))) {   // no sketch positions: topology only, the auto layout draws the branch
    const t1 = splitLineWithTee(o.split_line, .5, [0, 0]), t2 = splitLineWithTee(o.join_line, .5, [0, 0]); [t1, t2].forEach(t => { delete t.x; delete t.y; delete t.px; delete t.py; });
    let prev = t1; const mk = o.items.map(type => { const e = { id: nextTag(type), type, w: 24, h: 24, conf: 1 }; if (type === 'pump') e.note = 'added from mark-up: parallel train, duty not specified'; S.elements.push(e); return e; });
    [t1, ...mk, t2].forEach((e, i, arr) => { if (i) S.lines.push({ id: nextLineId(), from: arr[i - 1].id, to: e.id }); }); t1.branch_train = true; return 1;
  }
  const k = sketchSpacing(), cb = c(sb), cj = c(ja);
  // main axis = the direction the main train runs between the item after the split and the item before the join
  const ax = Math.abs(cj[0] - cb[0]) >= Math.abs(cj[1] - cb[1]) ? 0 : 1, pp = 1 - ax, dir = Math.sign(cj[ax] - cb[ax]) || 1, side = o.side === 'above' ? -1 : 1;
  const P = (along, across) => ax === 0 ? [along, across] : [across, along];
  const t1 = splitLineWithTee(o.split_line, .5, P(cb[ax] - dir * k * .5, cb[pp])), t2 = splitLineWithTee(o.join_line, .5, P(cj[ax] + dir * k * .5, cj[pp]));
  const across = cb[pp] + side * k * 1.3, items = o.items;
  // line the new items up under (or over) the matching items of the main train when the counts agree; otherwise space them evenly
  const main = []; { let cur = sb, guard = 0; main.push(cur); while (cur && cur.id !== ja.id && guard++ < 12) { const nx = S.lines.filter(l => l.from === cur.id && l.id !== o.join_line); cur = nx.length === 1 ? E(nx[0].to) : null; if (cur) main.push(cur); } if (!cur || cur.id !== ja.id) main.length = 0; }
  const x0 = t1.px, x1 = t2.px, along = items.map((t, i) => main.length === items.length ? c(main[i])[ax] : (ax === 0 ? x0 + (x1 - x0) * (i + 1) / (items.length + 1) : t1.py + (t2.py - t1.py) * (i + 1) / (items.length + 1)));
  const made = items.map((type, i) => { const q = P(along[i], across), e = { id: nextTag(type), type, x: q[0] - 12, y: q[1] - 12, w: 24, h: 24, px: q[0], py: q[1], conf: 1 }; if (type === 'pump') e.note = 'added from mark-up: parallel train, duty not specified'; S.elements.push(e); return e; });
  [t1, ...made, t2].forEach((e, i, arr) => { if (i) S.lines.push({ id: nextLineId(), from: arr[i - 1].id, to: e.id, ...(has(sl.dn) ? { dn: sl.dn } : {}), ...(has(sl.material) ? { material: sl.material } : {}), ...(has(sl.fluid) ? { fluid: sl.fluid } : {}) }); });
  return 1;
}
function markupPrompt(which) {
  const els = S.elements.map(e => `${e.id} = ${tdef(e).name}${has(e.dn) ? ' DN' + e.dn : ''}`).join('; ');
  const lns = S.lines.map(l => `${l.id}: ${l.from} -> ${l.to}`).join('; ');
  return `You are checking an engineer's corrections on a ${which === 'pid' ? 'P&ID' : 'isometric'} drawing (water conveyance / mining, Western Australia).
The image is the CURRENT drawing. Red freehand marks drawn over it are the engineer's corrections: circles, arrows, crosses, lines showing where a pipe or item should go, and short handwritten notes.
Items (tag = type): ${els}
Lines (id: from -> to, the arrow is the flow direction): ${lns}
Work out what each red mark asks for and return ONLY JSON:
{"summary":"one line","changes":[{"op":"...","reason":"what in the marks asks for this", ...}]}
Allowed ops (use ONLY these, with tags exactly as listed above):
- {"op":"move","id":"P-102","where":"left_of|right_of|above|below|same_row_as|same_column_as","ref":"P-101"}   (move item id relative to item ref; "same_row_as" lines it up horizontally with ref, "same_column_as" vertically. A parallel second pump train is made with same_row_as on its items, offset from the first train.)
- {"op":"reverse_line","line":"L-003"}
- {"op":"delete_line","line":"L-003"}   {"op":"delete_element","id":"IV-104"}
- {"op":"add_line","from":"TE-101","to":"IV-105"}
- {"op":"set_type","id":"IV-105","type":"check_valve"}   (types: ${[...Object.keys(TYPES), ...Object.keys(S.custom)].join(', ')})
- {"op":"set_attr","id":"IV-105","attr":"dn","value":150}
- {"op":"set_branch","line":"L-008","dir":"up|down|left|right"}   (which way a branch leaves a tee in the auto layout)
- {"op":"add_inline","line":"L-010","type":"isolation_valve","at":0.5}   (a valve symbol drawn IN a pipe, or a NEW valve / check valve / flowmeter the engineer sketched on a line in red, means insert that item in series in that line. type is an in-line type: isolation_valve, check_valve, control_valve, flowmeter. A red cross through an existing item means delete_element.)
- {"op":"add_branch","line":"L-004","type":"relief_valve|air_valve|scour_valve","at":0.5}   (a spring or zig-zag scribble, or a drawn valve stub, ON a pipe means a NEW branch valve: a spring-loaded pressure relief valve for a spring/coil/zig-zag, an air valve for a small vertical stub with a triangle, a scour valve for a downward stub. Use add_branch, do not ask. "line" is the pipe the mark sits on; "at" is 0 to 1 along it)
- {"op":"add_parallel","split_line":"L-001","join_line":"L-005","side":"below|above","items":["isolation_valve","pump","check_valve","isolation_valve"]}   (a second/parallel train drawn off the main line: split_line = the existing line it branches OFF (the tee goes on it, upstream of the first item); join_line = the existing line it REJOINS (tee goes on it, downstream of the last item); items = the in-line items of the new train in flow order, using type keys. USE THIS whenever the marks show a new branch, bypass or parallel train. Do not return a note for this.)
- {"op":"note","text":"..."}   (anything you could not turn into one of the ops above, or are unsure of)
Rules: valves and instruments must stay in-line on straight pipe, never on a bend; use as few bends as possible; never add more bends than the hand sketch. Do not invent items, sizes or materials. If a mark is unclear, return a "note" asking what it means instead of guessing.`;
}
async function applyMarkup() {
  const marks = view.marks[view.dtab];
  if (!marks.length) return toast('Draw your corrections on the drawing first (pen), then press Apply corrections.');
  if (!AI.ready()) return toast('The AI needs access: add an API key under Project → Settings. You can also fix things by hand in the Item tab.');
  const r = await withBusy('Reading your corrections…', async () => { const blob = await svgToBlob(currentSVG(), view.drawing.w, view.drawing.h); return AI.json(markupPrompt(view.dtab), [blob]); });
  if (!r) return;
  const all = (r.changes || []).filter(validOp);
  if (!all.some(o => o.op !== 'note')) { if (all.length) toast('The AI could only leave notes for those marks, no change it can draw. Try marking the single change (a line, a cross, one item), or edit in the Item tab.'); }
  if (!all.length) return toast('The AI found no changes it could apply from those marks. Try a clearer mark, or edit in the Item tab.');
  const body = `<p class="hint">${esc(r.summary || 'Proposed changes from your marks.')} Untick anything that is wrong.</p>` + all.map((o, i) => `<label class="chg"><input type="checkbox" data-mf="c${i}" checked><span><b>${esc(describeOp(o))}</b>${o.reason ? `<small>${esc(o.reason)}</small>` : ''}</span></label>`).join('');
  const m = await modal('Apply your corrections?', body, [{ label: 'Cancel', value: 'no' }, { label: 'Apply selected', value: 'yes', pri: true }]);
  if (m.value !== 'yes') return;
  const chosen = all.filter((o, i) => o.op !== 'note' && m.inputs['c' + i]), noted = all.filter((o, i) => o.op === 'note' && m.inputs['c' + i]);
  if (noted.length) { S.markupNotes = (S.markupNotes || []).concat(noted.map(o => ({ note: describeOp(o), when: new Date().toISOString().slice(0, 10) }))); }
  const n = applyOps(chosen);
  view.marks[view.dtab] = []; view.layoutMode = 'sketch'; $('#selLayout').value = S.elements.some(e => has(e.x)) ? 'sketch' : 'auto'; if (!S.elements.some(e => has(e.x))) view.layoutMode = 'auto';
  touch(); refresh({ side: true }); updateMarkButtons();
  toast(n ? `Applied ${n} correction(s)${noted.length ? ', confirmed ' + noted.length + ' assumption(s)' : ''}. The drawing has been re-laid out; check it, then carry on with the data.` : 'Nothing was applied.');
}

function liveDrawing() {          // redraw the P&ID while an item is being dragged (zoom stays put)
  const st = $('#drStage'); if (view.dtab !== 'pid') return;
  const r = renderPID({ mode: view.layoutMode, findings: view.findings, selected: view.sel, dots: view.dots });
  r.svg = r.svg.replace(/<\/svg>\s*$/, marksSVG() + '</svg>'); view.drawing = r; st.innerHTML = r.svg; st.style.width = r.w * view.drZoom + 'px';
}
function updateMitBtn() { updateInsBar(); const b = $('#btnMit'); if (b) { b.hidden = !['pid', 'iso'].includes(view.dtab); b.onclick = () => mitDlg(); } }
function updateResetPos() { updateMitBtn(); const b = $('#btnResetPos'); if (b) b.hidden = view.dtab !== 'pid' || !(S.elements.some(e => has(e.mx) || has(e.my)) || S.lines.some(l => l.bendAt || l.flip)); }
function bindDrawing() {
  const stg = $('#drStage');
  stg.addEventListener('click', e => { if (insClick(e)) { e.stopPropagation(); return; } if (view.mark) { e.stopPropagation(); return; } if (view.noClick) { view.noClick = false; e.stopPropagation(); return; } }, true);
  bindMarkup(stg);
  stg.addEventListener('click', pick);
  // ---- drag items around the P&ID (not the isometric); pipes re-route and the layout rules still apply ----
  let mv = null, mraf = 0;
  // ---- nudge the selected item with the arrow keys (Shift = bigger steps) ----
  const nudge = (id, dx, dy) => { const el = E(id); if (!el) return; el.mx = (+el.mx || 0) + dx; el.my = (+el.my || 0) + dy; if (!el.mx) delete el.mx; if (!el.my) delete el.my; if (!mraf) mraf = requestAnimationFrame(() => { mraf = 0; liveDrawing(); }); };
  const nudgeEnd = () => { touch(); renderDrawing(); updateResetPos(); };
  document.addEventListener('keydown', e => {
    if (view.dtab !== 'pid' || !view.sel || !E(view.sel) || !e.key.startsWith('Arrow')) return;
    const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.preventDefault(); const st = e.shiftKey ? 50 : 10, m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    nudge(view.sel, m[0], m[1]); clearTimeout(view._nt); view._nt = setTimeout(nudgeEnd, 350);
  });
  stg.addEventListener('pointerdown', e => {
    if (view.dtab !== 'pid' || view.mark || view.conn || view.secMode || view.hydMode || view.stMode || e.button !== 0) return;
    const g = e.target.closest('g.el[data-id]'); const el = g && E(g.dataset.id); if (!el) return;
    const svg = stg.querySelector('svg'); if (!svg) return;
    mv = { id: el.id, x: e.clientX, y: e.clientY, k: svg.getScreenCTM().a || view.drZoom || 1, mx: +el.mx || 0, my: +el.my || 0, moved: false, pid: e.pointerId };
  });
  window.addEventListener('pointermove', e => {
    if (!mv) return; const dx = e.clientX - mv.x, dy = e.clientY - mv.y;
    if (!mv.moved) { if (Math.hypot(dx, dy) < 3) return; mv.moved = true; view.sel = mv.id; stg.classList.add('dragging'); try { stg.setPointerCapture(mv.pid); } catch {} }
    const el = E(mv.id); if (!el) return;
    let ddx = dx / mv.k, ddy = dy / mv.k; if (e.shiftKey) { if (Math.abs(ddx) > Math.abs(ddy)) ddy = 0; else ddx = 0; }
    el.mx = Math.round((mv.mx + ddx) / 10) * 10; el.my = Math.round((mv.my + ddy) / 10) * 10;
    if (!mraf) mraf = requestAnimationFrame(() => { mraf = 0; liveDrawing(); });
  });
  const mvEnd = () => {
    if (!mv) return; const done = mv.moved; stg.classList.remove('dragging'); const id = mv.id; mv = null;
    if (!done) return; view.noClick = true;
    const el = E(id); if (el && !el.mx) delete el.mx; if (el && !el.my) delete el.my;
    touch(); renderDrawing(); updateResetPos(); toast(`Moved ${id}. Pipes re-routed; "Reset positions" puts everything back.`);
  };
  window.addEventListener('pointerup', mvEnd); window.addEventListener('pointercancel', mvEnd);
  $('#btnResetPos').onclick = () => { S.elements.forEach(e => { delete e.mx; delete e.my; }); S.lines.forEach(l => { delete l.bendAt; delete l.flip; }); touch(); renderDrawing(); updateResetPos(); };
  // ---- drag a bend (pipe corner) on the P&ID ----
  let bd = null;
  stg.addEventListener('pointerdown', e => {
    if (view.dtab !== 'pid' || view.mark || view.conn || view.secMode || view.hydMode || view.stMode || e.button !== 0) return;
    const g = e.target.closest('g.bendh'); if (!g) return; const l = S.lines.find(x => x.id === g.dataset.id); if (!l) return;
    e.stopPropagation(); bd = { l, moved: false, x: e.clientX, y: e.clientY };
  }, true);
  window.addEventListener('pointermove', e => {
    if (!bd) return; if (!bd.moved) { if (Math.hypot(e.clientX - bd.x, e.clientY - bd.y) < 4) return; bd.moved = true; stg.classList.add('dragging'); }
    const sv = stg.querySelector('svg'), m = sv && sv.getScreenCTM(); if (!m) return; const pt = sv.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m.inverse());
    const l = bd.l, saveB = l.bendAt, saveF = l.flip; delete l.bendAt; delete l.flip; const r0 = computeLayout(view.layoutMode).routes[l.id]; l.bendAt = saveB; l.flip = saveF;   // the route without any override
    if (!r0) return;
    if (r0.length === 4) { const vertMid = Math.abs(r0[1][1] - r0[0][1]) < 0.5; l.bendAt = { v: Math.round((vertMid ? q.x : q.y) / 5) * 5 }; delete l.flip; }
    else if (r0.length === 3) { const c = r0[1], alt = [r0[0][0] + r0[2][0] - c[0], r0[0][1] + r0[2][1] - c[1]]; l.flip = Math.hypot(q.x - alt[0], q.y - alt[1]) < Math.hypot(q.x - c[0], q.y - c[1]); if (!l.flip) delete l.flip; }
    if (!mraf) mraf = requestAnimationFrame(() => { mraf = 0; liveDrawing(); });
  });
  const bdEnd = () => { if (!bd) return; const done = bd.moved, l = bd.l; bd = null; stg.classList.remove('dragging'); if (!done) return; view.noClick = true; touch(); renderDrawing(); updateResetPos(); toast(`Bend on ${l.id} moved. "Reset positions" puts everything back.`); };
  window.addEventListener('pointerup', bdEnd); window.addEventListener('pointercancel', bdEnd);
  // ---- drag a hydraulic node along its pipe (P&ID tab only); its chainage (m) updates ----
  let nd = null;
  stg.addEventListener('pointerdown', e => {
    if (view.dtab !== 'pid' || view.mark || view.conn || view.secMode || view.hydMode || view.stMode || e.button !== 0) return;
    const g = e.target.closest('g.node[data-nid]'); if (!g) return;
    const l = S.lines.find(x => x.id === g.dataset.id), n = l && lineNodes(l).find(q => q.id === g.dataset.nid); if (!n) return;
    const svg = stg.querySelector('svg'); if (!svg) return;
    e.stopPropagation(); nd = { l, n, svg, moved: false, x: e.clientX, y: e.clientY, pid: e.pointerId };
  }, true);
  window.addEventListener('pointermove', e => {
    if (!nd) return; if (!nd.moved) { if (Math.hypot(e.clientX - nd.x, e.clientY - nd.y) < 4) return; nd.moved = true; stg.classList.add('dragging'); }
    const pts = computeLayout(view.layoutMode).routes[nd.l.id]; if (!pts || pts.length < 2) return;
    const sv = stg.querySelector('svg'); const m = sv && sv.getScreenCTM(); if (!m) return; const pt = sv.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m.inverse());
    let tot = 0, best = 1e18, bd = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, len = Math.sqrt(L2);
      const t = L2 ? Math.max(0, Math.min(1, ((q.x - a[0]) * dx + (q.y - a[1]) * dy) / L2)) : 0, d = Math.hypot(q.x - (a[0] + dx * t), q.y - (a[1] + dy * t));
      if (d < best) { best = d; bd = tot + t * len; } tot += len;
    }
    const L = num(lget(nd.l, 'length_m')) || 10; nd.n.at_m = Math.round(Math.max(0, Math.min(1, tot ? bd / tot : .5)) * L * 10) / 10;
    if (!mraf) mraf = requestAnimationFrame(() => { mraf = 0; liveDrawing(); });
  });
  const ndEnd = () => { if (!nd) return; const done = nd.moved, n = nd.n, l = nd.l; nd = null; stg.classList.remove('dragging'); if (!done) return; view.noClick = true; touch(); renderDrawing(); renderSide(); toast(`${n.id} is now ${n.at_m} m along ${l.id}.`); };
  window.addEventListener('pointerup', ndEnd); window.addEventListener('pointercancel', ndEnd);
  let drag = null, raf = 0;
  const redraw = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; renderDrawing(); }); };
  stg.addEventListener('pointerdown', e => { if (view.mark || view.dtab !== 'iso' || e.button !== 0) return; drag = { x: e.clientX, y: e.clientY, yaw: ISO.yaw, pitch: ISO.pitch, moved: false }; });
  window.addEventListener('pointermove', e => {
    if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return; drag.moved = true;
    ISO.yaw = (((drag.yaw + dx * 0.5) % 360) + 360) % 360; ISO.pitch = Math.max(-90, Math.min(90, drag.pitch + dy * 0.3)); redraw();
  });
  window.addEventListener('pointerup', () => { if (drag && drag.moved) view.noClick = true; drag = null; });
  $('#rngYaw').oninput = e => { ISO.yaw = +e.target.value; renderDrawing(); };
  $('#rngPitch').oninput = e => { ISO.pitch = +e.target.value; renderDrawing(); };
  $('#btnIsoReset').onclick = () => { ISO.yaw = 45; ISO.pitch = 28; renderDrawing(); };
  let spinT = null; $('#btnSpin').onclick = () => { if (spinT) { clearInterval(spinT); spinT = null; $('#btnSpin').classList.remove('pri'); return; } $('#btnSpin').classList.add('pri'); spinT = setInterval(() => { if (view.dtab !== 'iso' || drag) { return; } ISO.yaw = (ISO.yaw + 2) % 360; renderDrawing(); }, 90); };
  $('#btnPlan').onclick = () => { ISO.yaw = 0; ISO.pitch = 90; renderDrawing(); };
  $$('.dtab').forEach(b => b.onclick = () => { view.dtab = b.dataset.d; $$('.dtab').forEach(x => x.classList.toggle('on', x === b)); view.drAuto = true; if (view.dtab !== 'iso') flowPause(); renderDrawing(); updateMarkButtons(); });
  $('#btnSt').onclick = () => { view.stMode = !view.stMode; if (view.stMode) { view.hydMode = false; view.secMode = false; view.conn = false; toast('Click a valve to open or close it, a pump to switch it on or off.'); } stBar(); renderDrawing(); };
  $('#btnAccept').onclick = accAccept; accBtn(); stBar();
  $('#btnHyd').onclick = () => { view.hydMode = !view.hydMode; view.secMode = false; view.conn = false; const sb = $('#btnSec'); if (sb) { sb.classList.remove('on'); sb.setAttribute('aria-pressed', 'false'); } if (view.hydMode) toast('Hydraulics sections: click the pipe lines you want simulated. They turn blue.'); hydBarRender(); renderDrawing(); };
  $('#hydBar').onclick = hydBarClick; hydBarRender();
  $('#btnSec').onclick = () => { view.hydMode = false; hydBarRender(); view.secMode = !view.secMode; const b = $('#btnSec'); b.classList.toggle('on', view.secMode); b.setAttribute('aria-pressed', view.secMode); if (view.secMode) { view.secAnchor = null; view.sec = []; toast('Select section: click the first line, then the last line of the run.'); } else { view.sec = []; view.secAnchor = null; } renderDrawing(); renderSide(); };
  $('#selLayout').onchange = e => { view.layoutMode = e.target.value; renderDrawing(); };
  $('#selScale').onchange = e => { view.isoScale = e.target.value; renderDrawing(); };
  $('#chkDots').onchange = e => { view.dots = e.target.checked; renderDrawing(); };
  $('#chkSpool').onchange = e => { view.showSpool = e.target.checked; renderDrawing(); };
  $('#btnExpand').onclick = e => { const on = $('.left').classList.toggle('exp'); e.target.textContent = on ? 'Show sketch' : 'Full height'; view.drAuto = true; setTimeout(renderDrawing, 30); };
  $('#drZp').onclick = () => { view.drAuto = false; view.drZoom *= 1.25; renderDrawing(); };
  $('#drZm').onclick = () => { view.drAuto = false; view.drZoom *= .8; renderDrawing(); };
  $('#drFit').onclick = () => { view.drAuto = true; renderDrawing(); };
  // mouse wheel zoom about the pointer: plain wheel on the isometric view, Ctrl + wheel on the P&ID
  $('#drViewer').addEventListener('wheel', e => {
    if (!(view.dtab === 'iso' || (view.dtab === 'pid' && e.ctrlKey)) || !view.drawing) return;
    e.preventDefault(); const st = $('#drStage'), v = $('#drViewer'), old = view.drZoom, nz = Math.max(.15, Math.min(14, old * Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0016)))), k = nz / old; if (Math.abs(k - 1) < 1e-4) return;
    const rc = st.getBoundingClientRect(); view.drAuto = false; view.drZoom = nz; st.style.width = view.drawing.w * nz + 'px';
    v.scrollLeft += (e.clientX - rc.left) * (k - 1); v.scrollTop += (e.clientY - rc.top) * (k - 1);
  }, { passive: false });
  $('#btnSvg').onclick = () => saveFile(`${S.project.drawing_no}_${view.dtab === 'pid' ? 'PID' : 'ISO'}_rev${S.project.revision}.svg`, '<?xml version="1.0" encoding="UTF-8"?>\n' + currentSVG());
  window.addEventListener('resize', () => { if (view.skAuto) layoutSketchStage(); if (view.drAuto) renderDrawing(); });
}

/* ================= side tabs ================= */
function renderSide() {
  $$('#sideTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === view.tab));
  const b = $('#sideBody');
  b.innerHTML = ({ symbols: tabSymbols, item: tabItem, data: tabData, checks: tabChecks, lists: tabLists, library: tabLibrary }[view.tab])();
  if (view.tab === 'library') initPad();
}
const optHTML = (list, cur, blank) => `<option value="">${esc(blank ?? '')}</option>` + [...new Set([...list, ...(has(cur) && !list.includes(cur) ? [cur] : [])])].map(o => `<option value="${esc(o)}" ${String(o) === String(cur) ? 'selected' : ''}>${esc(nice(o))}</option>`).join('');
function fieldHTML(scope, owner, attr) {
  const d = ATTRS[attr] || { label: attr };
  const isLine = scope === 'line', fu = d.unit === 'flow', val = fu ? fe(owner[attr]) : owner[attr];
  const inh = isLine ? S.defaults[attr] : undefined;
  const missing = (isLine ? !has(lget(owner, attr)) : !has(val)) && ((isLine ? LINE_REQ : tdef(owner).req || []).includes(attr));
  const key = `data-sc="${scope}" data-id="${esc(owner.id)}" data-at="${esc(attr)}"`;
  const ch = choicesFor(attr, isLine ? null : owner);
  let input;
  if (d.type === 'num' && ch.length) input = `<input ${key} class="${missing ? 'miss' : ''}" type="number" step="any" list="dl_${esc(attr)}" value="${esc(val ?? '')}" placeholder="${inh !== undefined ? 'default ' + esc(inh) : ''}"><datalist id="dl_${esc(attr)}">${ch.map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
  else if (ch.length || ['fluid', 'material', 'vendor', 'subtype', 'style'].includes(attr) && d.choices) input = `<select ${key} class="${missing ? 'miss' : ''}">${optHTML(ch, val, inh !== undefined ? `(default: ${nice(inh)})` : '')}</select>`;
  else input = `<input ${key} class="${missing ? 'miss' : ''}" type="${d.type === 'num' ? 'number' : 'text'}" step="any" value="${esc(val ?? '')}" placeholder="${inh !== undefined ? 'default ' + esc(inh) : ''}">`;
  const h = hint(scope, owner, attr);
  let badge = '';
  if (isLine && DEF_ATTRS.includes(attr) && has(S.defaults[attr])) badge = has(owner[attr]) && String(owner[attr]) !== String(S.defaults[attr]) ? `<span class="inh" style="color:#c2410c"><b>Differs from the System information default (${esc(attr === 'dn' ? 'DN' + S.defaults[attr] : nice(S.defaults[attr]))}).</b> <a href="#" data-resetdef="${esc(owner.id)}.${esc(attr)}">Use the default</a></span>` : `<span class="inh">Follows the System information default.</span>`;
  if (!isLine && attr === 'dn' && owner.type in SYS_VALVE_TYPES) badge = owner.dn_own ? `<span class="inh" style="color:#c2410c"><b>Size typed on this item: overrides the sizing rule.</b> <a href="#" data-resetel="${esc(owner.id)}">Use the rule</a></span>` : `<span class="inh">Sized by the System information rule.</span>`;
  return `<div class="fld"><label>${esc(d.label || attr)}</label>${input}${badge}${h ? `<span class="inh">${esc(h.trim())}</span>` : ''}</div>`;
}
const typeOptions = cur => `${Object.keys(TYPES).map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(TYPES[k].name)}</option>`).join('')}${Object.entries(S.custom).map(([k, v]) => `<option value="${esc(k)}" ${k === cur ? 'selected' : ''}>${esc(v.name)} (custom)</option>`).join('')}${cur === 'unknown' ? '<option value="unknown" selected>Unconfirmed</option>' : ''}`;

/* ---- Symbols ---- */
function cropThumb(e, pad = 14) {
  if (!view.base || !has(e.x)) return null;
  const x = Math.max(0, e.x - pad), y = Math.max(0, e.y - pad), w = Math.min(view.imgW - x, e.w + 2 * pad), h = Math.min(view.imgH - y, e.h + 2 * pad);
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(view.base, x, y, w, h, 0, 0, c.width, c.height); g.drawImage(view.ink, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}
function symIcon(type, sz = 30) {   // the drawn symbol as a small inline picture, fitted to its own bounding box
  let g = '', bx = [-15, -15, 15, 15]; try { g = symbolSVG(TYPES[type] || S.custom[type] || ['antisurge_av', 'storage_tank', 'turkeys_nest'].includes(type) ? type : 'custom', 2.2); if (typeof SYMBOX !== 'undefined' && SYMBOX[type]) bx = SYMBOX[type]; if (['air_valve', 'antisurge_av', 'relief_valve', 'bladder_vessel'].includes(type)) { g = `<g transform="rotate(-90)">${g}</g>`; bx = [bx[1], -bx[2], bx[3], -bx[0]]; } } catch (e) { g = ''; }
  const pad = 3, x0 = bx[0] - pad, y0 = bx[1] - pad, w = bx[2] - bx[0] + 2 * pad, h = bx[3] - bx[1] + 2 * pad, k = sz / Math.max(w, h);
  return `<svg class="symico" width="${Math.round(w * k)}" height="${Math.round(h * k)}" viewBox="${x0} ${y0} ${w} ${h}" aria-hidden="true"><g stroke-linecap="round">${g}</g></svg>`;
}
function symbolKey() {
  const ids = [...Object.keys(TYPES).filter(t => t !== 'tank'), 'storage_tank', 'turkeys_nest', 'antisurge_av', ...Object.keys(S.custom || {})].filter(t => !['custom', 'bend', 'terminal'].includes(t)); const KD = { storage_tank: { name: 'Storage tank', prefix: 'TK', cat: 'equipment' }, turkeys_nest: { name: "Turkey's nest (lined earth storage)", prefix: 'TK', cat: 'equipment' }, antisurge_av: { name: 'Anti-surge air valve (added by the Mitigation tool)', prefix: 'AV', vc: 'valve' } };
  return `<details class="sec" open><summary><b>Symbol key</b> <span class="hint">what each symbol looks like on the P&amp;ID</span></summary><div class="symkey">${ids.map(t => { const d = TYPES[t] || KD[t] || S.custom[t]; return `<div class="symrow">${symIcon(t, 46)}<span><b>${esc(d.name || t)}</b><br><span class="hint mono">${esc(d.prefix || '')}${d.vc || d.cat ? ' &middot; ' + esc(d.vc || d.cat) : ''}</span></span></div>`; }).join('')}</div></details>`;
}
function tabSymbols() {
  const unk = unknowns(), low = lowConf();
  let h = `<div class="sec"><h3>Confirm symbols</h3><p class="hint">${S.elements.length ? 'Red = the AI could not identify it and will ask you. Amber = low confidence. Confirm each before issuing.' : 'Load a sketch and press Recognise sketch, or add elements by hand below.'}</p></div>`;
  h += symbolKey();
  if (S.example) h += `<div class="card warn"><span><span class="ex-tag">EXAMPLE</span> A demo P&amp;ID with deliberate faults is loaded so you can see the drawing, isometric and checks. Paste your own sketch to replace it.</span></div>`;
  unk.forEach(e => {
    const c = cropThumb(e), url = c ? c.toDataURL('image/png') : '';
    const sug = e.suggest || (TYPES[e.best_guess] ? e.best_guess : '');
    h += `<div class="card err" data-card="${esc(e.id)}"><div class="row sp"><b class="mono">${esc(e.id)}</b><span class="hint">${esc(e.looks_like || 'unclear drawing')}</span></div>
      ${url ? `<img class="thumb" src="${url}" alt="Crop of unidentified symbol ${esc(e.id)}">` : ''}
      <div class="log">${(e.history || []).map(x => `<span><b>${x.role === 'ai' ? 'AI' : 'You'}:</b> ${esc(x.text)}</span>`).join('') || `<span><b>AI:</b> ${esc(e.question || 'What is this symbol?')}</span>`}</div>
      <textarea class="in" data-uans="${esc(e.id)}" placeholder="Answer the question, e.g. 'strainer, sits before the pump suction'" rows="2"></textarea>
      <div class="row"><button class="btn sm" data-act="askAI" data-id="${esc(e.id)}">Reply to AI</button>
        <select class="in grow" data-utype="${esc(e.id)}" aria-label="Symbol type"><option value="">Choose type…</option>${typeOptions(sug)}<option value="__new">New symbol type…</option></select></div>
      <div class="row" data-newwrap="${esc(e.id)}" hidden><input class="in grow" data-nname="${esc(e.id)}" placeholder="Name, e.g. Strainer"><input class="in" style="width:70px" data-npre="${esc(e.id)}" placeholder="Tag, e.g. STR"><label class="chk"><input type="checkbox" data-ninl="${esc(e.id)}" checked> in-line</label></div>
      <div class="row sp"><label class="chk"><input type="checkbox" data-remember="${esc(e.id)}" checked> Remember how I draw this</label><span class="row"><button class="btn sm danger" data-act="delEl" data-id="${esc(e.id)}">Delete</button><button class="btn sm pri" data-act="confirmUnk" data-id="${esc(e.id)}">Confirm</button></span></div></div>`;
  });
  if (low.length) {
    h += `<div class="sec"><h3>Low confidence</h3>` + low.map(e => `<div class="card warn"><div class="row sp"><span class="row" style="gap:8px">${symIcon(e.type, 24)}<b class="mono">${esc(e.id)}</b> ${esc(tdef(e).name)} <span class="hint">${Math.round(e.conf * 100)}%</span></span><span class="row"><button class="btn sm" data-act="sel" data-id="${esc(e.id)}">Look</button><button class="btn sm pri" data-act="okEl" data-id="${esc(e.id)}">It is right</button></span></div></div>`).join('') + '</div>';
  }
  h += `<div class="sec"><h3>All items <span class="hint">${S.elements.length}</span></h3><div class="tw"><table class="t"><thead><tr><th>Tag</th><th>Description</th><th>Conf.</th></tr></thead><tbody>${S.elements.map(e => `<tr class="hit" data-act="sel" data-id="${esc(e.id)}"><td class="n">${esc(e.id)}</td><td>${esc(descOf(e))}</td><td class="n">${has(e.conf) ? Math.round(e.conf * 100) + '%' : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
  h += `<div class="sec"><h3>Add by hand</h3><div class="row"><select class="in grow" id="addType">${typeOptions('').replace(/<option value="tank"[^>]*>[^<]*<\/option>/, '<option value="storage_tank">Storage tank</option><option value="turkeys_nest">Turkey\'s nest</option>')}</select><button class="btn sm" data-act="addEl">Add item</button></div></div>`;
  return h;
}

/* ---- Item ---- */
function tabItem() {
  const sc = secCard(), body = tabItem0();
  return sc + body;
}
function tabItem0() {
  const id = view.sel, e = E(id), l = S.lines.find(x => x.id === id);
  if (!e && !l) return `<p class="hint">Click a symbol or a line in the sketch or the drawing to edit it here. Or use <b>Select section</b> above the drawing to change the material of a whole run of pipe.</p>`;
  if (e) {
    const t = tdef(e), fields = [...(t.req || []), ...(OPTIONAL[e.type] || [])].filter((a, i, arr) => arr.indexOf(a) === i);
    const o = outs(id), i = ins(id);
    const don = donorsFor(e), best = don.find(d => d.gain > 0 && d.conf === 0);
    const need = e.type !== 'unknown' && (t.req || []).some(k => !has(e[k]));
    const peers = S.elements.filter(x => x.id !== id && x.type === e.type && gapFrom(e, x).length);
    let h = `<div class="sec"><h3>${esc(id)} <span class="hint">${esc(t.name)}</span></h3>
      <p class="desc">${esc(descOf(e))}</p>
      <div class="row"><button class="btn sm" data-act="locate" data-id="${esc(id)}">Find on drawing</button>${e.type === 'pump' || VALVES.has(e.type) ? `<button class="btn sm ${(e.type === 'pump' ? !HYD.p.off[id] : e.state !== 'closed') ? '' : 'danger'}" data-act="stTog" data-id="${esc(id)}" title="Click to change">${e.type === 'pump' ? (HYD.p.off[id] ? 'Pump OFF' : 'Pump ON') : (e.state === 'closed' ? 'Valve CLOSED' : 'Valve OPEN')}</button>` : ''}</div>
      ${isStrict(e) ? `<div class="fld"><label>Symbol direction on the P&amp;ID</label><div class="row" style="gap:4px;flex-wrap:wrap">${[['auto', 'Auto'], ['right', '&rarr;'], ['down', '&darr;'], ['left', '&larr;'], ['up', '&uarr;']].map(f => `<button class="btn sm ${(e.facing || 'auto') === f[0] ? 'pri' : ''}" data-act="face" data-id="${esc(id)}" data-v="${f[0]}">${f[1]}</button>`).join('')}<button class="btn sm" data-act="face" data-id="${esc(id)}" data-v="rot90" title="Turn the symbol a quarter turn">Rotate 90&deg;</button></div><p class="hint">If the symbol is drawn the wrong way round or across the pipe, set its direction here.</p></div>` : ''}
      ${need && best ? `<div class="banner copy"><span><b>${esc(best.x.id)}</b> (${esc(descOf(best.x))}) already has data. Copy its ${best.gain} missing value(s) into ${esc(id)}?</span><span class="row"><button class="btn sm pri" data-act="copyFrom" data-id="${esc(id)}" data-from="${esc(best.x.id)}">Copy from ${esc(best.x.id)}</button></span></div>` : ''}
      <div class="fld"><label>Description</label><input data-sc="element" data-id="${esc(id)}" data-at="desc" value="${esc(e.desc ?? '')}" placeholder="${esc(autoDesc(e))}"></div>
      <div class="fld"><label>Type</label><select data-sc="etype" data-id="${esc(id)}">${typeOptions(e.type)}</select></div>
      ${e.handwritten ? `<p class="hint">Handwritten tag on sketch: ${esc(e.handwritten)}</p>` : ''}${e.note ? `<p class="hint">AI note: ${esc(e.note)}</p>` : ''}
      ${has(e.conf) && !e.confirmed && e.type !== 'unknown' ? `<div class="row"><span class="hint">Recognition confidence ${Math.round(e.conf * 100)}%</span><button class="btn sm" data-act="okEl" data-id="${esc(id)}">Confirm symbol</button></div>` : ''}</div>
      <div class="sec"><h3>Data</h3>${fields.map(a => fieldHTML('element', e, a)).join('') || '<p class="hint">No data needed for this item.</p>'}`;
    if (e.type === 'bend') h += `<div class="fld"><label>P&amp;ID turn</label><select data-sc="element" data-id="${esc(id)}" data-at="turn">${optHTML(['down', 'up', 'left', 'right'], e.turn, '(auto)')}</select></div><div class="fld"><label>Iso turn</label><select data-sc="element" data-id="${esc(id)}" data-at="turn3">${optHTML(['E', 'W', 'N', 'S', 'U', 'D'], e.turn3, '(auto)')}</select></div>`;
    h += `</div>`;
    if (don.length) h += `<div class="sec"><h3>Copy data</h3><p class="hint">Same spec as another ${esc(t.name.toLowerCase())}? Copy its data instead of typing it again. Only empty fields are filled unless you tick overwrite.</p>
      <div class="row"><select class="in grow" id="cpFrom">${don.map(d => `<option value="${esc(d.x.id)}">${esc(d.x.id)}: ${esc(descOf(d.x).slice(0, 48))}</option>`).join('')}</select><button class="btn sm" data-act="copyFromSel" data-id="${esc(id)}">Copy into ${esc(id)}</button></div></div>`;
    if (peers.length && filledKeys(e).length) h += `<div class="sec"><h3>Copy ${esc(id)} to others</h3>
      <div class="cpl">${peers.map(x => `<label class="chk"><input type="checkbox" data-cpto="${esc(x.id)}" checked> <b class="mono">${esc(x.id)}</b> <span class="hint">${esc(descOf(x).slice(0, 44))}</span></label>`).join('')}</div>
      <div class="row sp"><label class="chk"><input type="checkbox" id="cpOver"> overwrite existing values</label><button class="btn sm pri" data-act="copyTo" data-id="${esc(id)}">Copy to ticked</button></div></div>`;
    h += `<div class="sec"><h3>Connections</h3>
      ${[...i.map(x => ['in', x]), ...o.map(x => ['out', x])].map(([d, x]) => `<div class="row sp"><span class="mono">${d === 'in' ? '←' : '→'} ${esc(x.id)}</span><span class="hint">${esc(d === 'in' ? x.from : x.to)}</span><button class="btn sm" data-act="sel" data-id="${esc(x.id)}">Edit line</button></div>`).join('') || '<p class="hint">Not connected.</p>'}
      <div class="row"><select class="in grow" id="newLineTo">${S.elements.filter(x => x.id !== id).map(x => `<option value="${esc(x.id)}">${esc(x.id)} ${esc(tdef(x).name)}</option>`).join('')}</select><button class="btn sm" data-act="lineTo" data-id="${esc(id)}">Add line to</button></div></div>
      <div class="row"><button class="btn sm danger" data-act="delEl" data-id="${esc(id)}">Delete item</button></div>`;
    return h;
  }
  const els = S.elements.map(x => x.id);
  return `<div class="sec"><h3>${esc(id)} <span class="hint">pipe line</span></h3>
    <div class="fld"><label>From</label><select data-sc="lfrom" data-id="${esc(id)}">${els.map(x => `<option ${x === l.from ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    <div class="fld"><label>To</label><select data-sc="lto" data-id="${esc(id)}">${els.map(x => `<option ${x === l.to ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
    ${l.flow_dir_assumed ? `<p class="hint">The sketch had no flow arrow here; direction was assumed. Check it.</p>` : ''}${l.note ? `<p class="hint">Handwriting on the sketch: ${esc(l.note)}</p>` : ''}</div>
    <div class="sec"><h3>Data</h3>${LINE_REQ.map(a => fieldHTML('line', l, a)).join('')}
    <div class="fld"><label>Pipe ID (mm)</label><input type="number" step="any" data-sc="line" data-id="${esc(id)}" data-at="id_mm" value="${esc(l.id_mm ?? '')}" placeholder="defaults to DN"></div>
    <div class="fld"><label>Roughness (mm)</label><input type="number" step="any" data-sc="line" data-id="${esc(id)}" data-at="roughness_mm" value="${esc(l.roughness_mm ?? '')}" placeholder="from material"></div>
    <div class="fld"><label>UV protection</label><select data-sc="line" data-id="${esc(id)}" data-at="uv_protection">${optHTML(['yes'], l.uv_protection, 'none')}</select></div></div>
    <div class="sec"><h3>Drawing direction</h3>
    <div class="fld"><label>P&amp;ID branch</label><select data-sc="line" data-id="${esc(id)}" data-at="branch">${optHTML(['up', 'down', 'left', 'right'], l.branch, '(auto)')}</select></div>
    <div class="fld"><label>Iso direction</label><select data-sc="line" data-id="${esc(id)}" data-at="dir3">${optHTML(['E', 'W', 'N', 'S', 'U', 'D'], l.dir3, '(auto)')}</select></div>
    <p class="hint">Isometric: E/W east-west, N/S north-south in plan, U/D up/down. Use it to show a vertical drop or a rise.</p></div>
    <div class="sec"><h3>Hydraulic nodes <span class="hint">pressure points</span></h3>
      ${lineNodes(l).map(n => `<div class="row sp"><b class="mono">${esc(n.id)}</b><span class="row"><input type="number" step="any" class="in" style="width:84px" data-sc="node" data-id="${esc(id)}" data-nid="${esc(n.id)}" value="${esc(n.at_m ?? '')}"> m<button class="btn sm danger" data-act="delNode" data-id="${esc(id)}" data-nid="${esc(n.id)}">Remove</button></span></div>`).join('') || '<p class="hint">None. Add a node wherever you want the pressure reported (steady state and surge envelope). Nodes are chainage in metres from the start of this line.</p>'}
      <div class="row"><button class="btn sm" data-act="addNode" data-id="${esc(id)}">Add node on this line</button></div><div class="row"><select class="in" id="addBrType"><option value="relief_valve">Pressure relief valve (spring loaded)</option><option value="air_valve">Air valve</option><option value="scour_valve">Scour valve</option></select><button class="btn sm" data-act="addBranch" data-id="${esc(id)}">Add branch valve</button>${num(lget(l, 'length_m')) ? `<span class="hint">line length ${esc(lget(l, 'length_m'))} m</span>` : '<span class="hint">no length yet: using 10 m</span>'}</div></div>
    <div class="row"><button class="btn sm danger" data-act="delLine" data-id="${esc(id)}">Delete line</button></div>`;
}

/* ---- Data ---- */
function tabData() {
  const P = S.project, items = missingItems();
  const pf = (k, lbl) => `<div class="fld"><label>${lbl}</label><input data-sc="project" data-at="${k}" value="${esc(P[k] ?? '')}"></div>`;
  let h = `<div class="sec"><h3>Project</h3>${pf('name', 'Title')}${pf('drawing_no', 'Drawing no.')}${pf('revision', 'Revision')}${pf('site', 'Site')}</div>
  <div class="sec"><h3>Watermark</h3><p class="hint">Shown diagonally on the P&ID, isometric and SVG downloads. Leave the second line blank to hide it.</p>
  <div class="fld"><label>Main stamp</label><input data-sc="project" data-at="stamp" placeholder="DRAFT MODEL" value="${esc(P.stamp ?? '')}"></div>
  <div class="fld"><label>Second line</label><input data-sc="project" data-at="stamp_sub" value="${esc(P.stamp_sub ?? 'NOT FINAL - NOT FOR CONSTRUCTION OR PROCUREMENT')}"></div></div>
  <div class="sec"><h3>Fluids</h3><p class="hint">Define the fluid once; lines pick it from a list. Salinity drives the material checks.</p>
  ${Object.entries(S.fluids).map(([k, f]) => `<div class="card"><div class="row sp"><b class="mono">${esc(k)}</b><button class="btn sm danger" data-act="delFluid" data-id="${esc(k)}">Remove</button></div>
    <div class="fld"><label>Preset</label><select data-sc="fluid" data-id="${esc(k)}" data-at="preset">${optHTML(Object.keys(REF.fluidPresets), f.preset, '(custom)')}</select></div>
    <div class="fld"><label>Name</label><input data-sc="fluid" data-id="${esc(k)}" data-at="name" value="${esc(f.name ?? REF.fluidPresets[f.preset]?.name ?? '')}"></div>
    <div class="fld"><label>Salinity</label><select data-sc="fluid" data-id="${esc(k)}" data-at="salinity">${optHTML(Object.keys(REF.salIndex), f.salinity, REF.fluidPresets[f.preset]?.salinity ? `(preset: ${REF.fluidPresets[f.preset].salinity})` : '')}</select></div>
    <div class="fld"><label>Temp (°C)</label><input type="number" step="any" data-sc="fluid" data-id="${esc(k)}" data-at="temp_c" value="${esc(f.temp_c ?? '')}"></div></div>`).join('')}
  <button class="btn sm" data-act="addFluid">Add fluid</button></div>
  <div class="sec"><h3>Defaults for all lines</h3><p class="hint">A line only needs a value when it differs from these.</p>
  ${['fluid', 'material', 'dn', 'pressure_class', 'installation', 'design_temp_c'].map(a => { const d = ATTRS[a], ch = choicesFor(a, null); return `<div class="fld"><label>${esc(d.label)}</label>${ch.length ? `<select data-sc="defaults" data-at="${a}">${optHTML(ch, S.defaults[a], '')}</select>` : `<input data-sc="defaults" data-at="${a}" type="${d.type === 'num' ? 'number' : 'text'}" step="any" value="${esc(S.defaults[a] ?? '')}">`}</div>`; }).join('')}</div>
  <div class="sec"><h3>Open data items <span class="hint">${items.length}</span></h3>`;
  if (!items.length) h += `<p class="hint">Nothing missing.</p>`;
  const by = {}; items.forEach(i => (by[i.target] = by[i.target] || []).push(i));
  Object.entries(by).slice(0, 25).forEach(([t, arr]) => {
    const e = E(t), l = S.lines.find(x => x.id === t), owner = e || l;
    const dn = e ? donorsFor(e).find(d => d.gain > 0 && d.conf === 0) : null;
    h += `<div class="card"><div class="row sp"><span><b class="mono">${esc(t)}</b>${e ? `<br><span class="desc">${esc(descOf(e))}</span>` : ''}</span><span class="row"><button class="btn sm" data-act="locate" data-id="${esc(t)}">Find</button><button class="btn sm" data-act="sel" data-id="${esc(t)}">Open</button></span></div>${dn ? `<div class="banner copy"><span>Same type as <b>${esc(dn.x.id)}</b>, which has data.</span><button class="btn sm pri" data-act="copyFrom" data-id="${esc(t)}" data-from="${esc(dn.x.id)}">Copy from ${esc(dn.x.id)}</button></div>` : ''}${arr.map(i => fieldHTML(i.scope, owner, i.attr)).join('')}</div>`;
  });
  if (Object.keys(by).length > 25) h += `<p class="hint">${Object.keys(by).length - 25} more items. Fill defaults above or open items one by one.</p>`;
  return h + '</div>';
}

/* ---- Checks ---- */
function tabChecks() {
  const c = counts(), f = view.findings, r = view.aiReview, stale = r && r.stamp !== stamp();
  const shown = view.fchip === 'ALL' ? f : f.filter(x => x.sev === view.fchip);
  let h = `<div class="sec"><h3>Rule checks <span class="hint">live</span></h3><div class="chips">${[['ALL', `All ${f.length}`], ['ERROR', `Errors ${c.err}`], ['WARN', `Warnings ${c.warn}`], ['QUESTION', `Questions ${c.q}`]].map(([k, l]) => `<button class="chip ${view.fchip === k ? 'on' : ''}" data-act="chip" data-id="${k}">${l}</button>`).join('')}</div>
  ${shown.map(x => `<div class="f" data-act="selF" data-id="${esc(x.ids[0] || '')}"><span class="sv ${x.sev}">${x.sev === 'QUESTION' ? 'ASK' : x.sev}</span><span class="tg">${esc(x.target)} · ${esc(x.rule)}</span><span class="ms">${esc(x.msg)}</span></div>`).join('') || '<p class="hint">No findings in this view.</p>'}</div>`;
  h += `<div class="sec"><h3>AI review <span class="hint">${r ? (stale ? 'out of date' : 'current') : 'not run'}</span></h3>
    <p class="hint">Claude reviews the whole P&amp;ID for process logic, operability, maintainability and WA site conditions, beyond the rule checks.</p>
    <div class="row"><button class="btn pri" data-act="aiReview" ${AI.ready() ? '' : 'disabled'}>${r ? 'Run AI review again' : 'Run AI review'}</button>${AI.ready() ? '' : '<span class="hint">AI unavailable here: add an API key under Project → Settings.</span>'}</div>`;
  if (r) {
    h += `<div class="banner ${r.verdict === 'ready_to_issue' ? 'ok' : 'draft'}">${r.verdict === 'ready_to_issue' ? 'AI: ready to issue' : 'AI: needs work'}</div><p>${esc(r.summary || '')}</p>`;
    h += (r.notes || []).map(n => `<div class="f" data-act="selF" data-id="${esc(n.target && n.target !== 'general' ? n.target : '')}"><span class="sv ${esc(n.severity)}">${esc(n.severity)}</span><span class="tg">${esc(n.target || 'general')}</span><span class="ms">${esc(n.message)}</span>${n.suggestion ? `<span class="sg">Suggestion: ${esc(n.suggestion)}</span>` : ''}</div>`).join('');
  }
  h += '</div>';
  const un = unknowns().length, ok = [['No errors in the rule checks', c.err === 0], ['All symbols confirmed', un === 0 && !lowConf().length], ['AI review run' + (stale ? ' (changes since: re-run advised)' : ''), !!r || !AI.ready()], ['All data entered', missingItems().length === 0]];
  const gate = c.err === 0 && un === 0 && (!!r || !AI.ready());
  h += `<div class="sec"><h3>Issue for review</h3>${S.issued ? '<div class="banner ok">Issued for review. Editing anything returns it to draft.</div>' : '<div class="banner draft">Draft</div>'}
    <ul class="checklist">${ok.map(([t, v]) => `<li class="${v ? 'ok' : 'bad'}">${esc(t)}</li>`).join('')}</ul>
    ${(c.warn || missingItems().length) ? `<label class="chk"><input type="checkbox" id="accept" ${view.accept ? 'checked' : ''}> I accept the remaining ${c.warn} warning(s) and ${missingItems().length} open data item(s) as noted exceptions</label>` : ''}
    <button class="btn pri" data-act="issue" ${gate && (view.accept || (!c.warn && !missingItems().length)) ? '' : 'disabled'}>${S.issued ? 'Re-issue' : 'Issue for review'}</button>
    <p class="hint">Issuing stamps the P&amp;ID and isometric "ISSUED FOR REVIEW" so the engineer can check the designers' drawing against it. Use Excel and Download SVG to take the outputs out.</p></div>`;
  return h;
}

/* ---- Lists ---- */

function stListHTML() {
  const q = {}; try { const r = HYD.last || null; if (r && r.steady) { r.steady.pipes.forEach(p => { q[p.id] = Math.abs(p.Q); }); } } catch (e) { /* no run yet */ }
  const items = S.elements.filter(e => e.type === 'pump' || VALVES.has(e.type)), tg = (id, on, a, b) => `<button class="btn sm ${on ? '' : 'danger'}" data-act="stTog" data-id="${esc(id)}" style="min-width:76px">${on ? a : b}</button>`;
  const rows = items.map(e => { const pump = e.type === 'pump', on = pump ? !HYD.p.off[e.id] : e.state !== 'closed'; return `<tr><td><b>${esc(e.id)}</b></td><td>${esc(tdef(e).name)}</td><td>${tg(e.id, on, pump ? 'ON' : 'OPEN', pump ? 'OFF' : 'CLOSED')}</td></tr>`; }).join('');
  const lr = S.lines.map(l => { const f = q[l.id]; const closedEnd = [E(l.from), E(l.to)].find(x => x && x.state === 'closed'); return `<tr><td><b>${esc(l.id)}</b></td><td>${esc(l.from)} &rarr; ${esc(l.to)}</td><td>${closedEnd ? `<span style="color:#c62828"><b>isolated</b> by ${esc(closedEnd.id)}</span>` : f === undefined ? '<span class="hint">run Hydraulics</span>' : f > 1e-3 ? `<span style="color:#15803d"><b>flowing</b> ${fr(f, 1)} ${fL()}</span>` : '<span style="color:#6b7280"><b>no flow</b></span>'}</td></tr>`; }).join('');
  return `<div class="sec"><h3>Valves and pumps</h3><p class="hint">Click to open / close a valve or switch a pump on / off. The same states are used by Hydraulics, Diagram logic and Water balance. Press <b>Accept changes</b> on the P&amp;ID tab to carry them through.</p><div class="tw"><table class="t"><thead><tr><th>Tag</th><th>Item</th><th>State</th></tr></thead><tbody>${rows || '<tr><td colspan="3">No valves or pumps.</td></tr>'}</tbody></table></div></div>
  <div class="sec"><h3>Pipelines</h3><div class="tw"><table class="t"><thead><tr><th>Line</th><th>From &rarr; to</th><th>Status</th></tr></thead><tbody>${lr}</tbody></table></div></div>`;
}
function tabLists() {
  const L = buildLists(), tabs = [['equipment', 'Equipment'], ['valves', 'Valves'], ['instruments', 'Instruments'], ['lines', 'Lines'], ['states', 'Open / closed, on / off'], ['mto', 'MTO']];
  const tbl = o => `<div class="tw"><table class="t"><thead><tr>${o.head.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${o.rows.map(r => `<tr>${r.map(v => `<td class="${typeof v === 'number' ? 'n' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${o.head.length}" class="hint">Empty</td></tr>`}</tbody></table></div>`;
  let h = `<div class="row sp"><div class="chips">${tabs.map(([k, l]) => `<button class="chip ${view.listTab === k ? 'on' : ''}" data-act="ltab" data-id="${k}">${l}</button>`).join('')}</div><button class="btn pri sm" data-act="excel">Excel</button></div>`;
  if (view.listTab === 'states') h += stListHTML(); else if (view.listTab === 'mto') h += L.mto.map(s => `<div class="sec"><h3>${esc(s.title)}</h3>${tbl(s)}</div>`).join(''); else h += tbl(L[view.listTab]);
  return h + `<p class="hint">These are built from the drawing. The Excel file has all of them, plus findings and open items.</p>`;
}

/* ---- Library ---- */
function tabLibrary() {
  return `<div class="sec"><h3>My symbol legend</h3><p class="hint">The AI reads your sketch against your own handwriting. Your starter legend is used until you remove it.</p>
    <label class="chk"><input type="checkbox" id="useStarter" ${view.lib.useStarter ? 'checked' : ''}> Use starter legend</label><img class="legendimg" src="${LEGEND_DATAURI}" alt="Starter symbol legend: pump, check valve, control valve, isolation valve, pipe, tee, bend, air valve, scour valve, flow direction, flowmeter"><img class="legendimg" src="${LEGEND_UPDATE_DATAURI}" alt="Updated air valve and scour valve symbols"></div>
  <div class="sec"><h3>Teach a symbol</h3><p class="hint">Draw the way you draw it, choose what it is, and save. It is sent to the AI with every recognition. Also saved automatically when you confirm an unknown symbol.</p>
    <canvas id="pad" width="600" height="300"></canvas>
    <div class="row"><select class="in grow" id="padType">${typeOptions('')}</select><button class="btn sm" data-act="padClear">Clear</button><button class="btn sm pri" data-act="padSave">Save symbol</button></div></div>
  <div class="sec"><h3>Saved examples <span class="hint">${view.lib.exemplars.length}</span></h3>
    ${view.lib.exemplars.map((x, i) => `<div class="ex"><img src="${x.dataUrl}" alt="${esc(x.label)}"><span>${esc(x.label)}</span><button class="btn sm danger" data-act="delEx" data-id="${i}">Remove</button></div>`).join('') || '<p class="hint">None yet.</p>'}</div>`;
}
function initPad() {
  const c = $('#pad'); if (!c) return; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  let down = false, last;
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { down = true; last = pt(e); c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => { if (!down) return; const p = pt(e); g.strokeStyle = '#111'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; };
  c.onpointerup = () => down = false;
}
function addExemplar(typeKey, canvas) {
  const k = 160 / Math.max(canvas.width, canvas.height), t = document.createElement('canvas');
  t.width = Math.max(1, Math.round(canvas.width * Math.min(1, k))); t.height = Math.max(1, Math.round(canvas.height * Math.min(1, k)));
  t.getContext('2d').drawImage(canvas, 0, 0, t.width, t.height);
  view.lib.exemplars.push({ label: tdef(typeKey).name, type: typeKey, dataUrl: t.toDataURL('image/png') });
  if (view.lib.exemplars.length > 24) view.lib.exemplars.shift();
  saveLib();
}

/* ================= actions on the model ================= */
function rename(e, nid) { const old = e.id; S.lines.forEach(l => { if (l.from === old) l.from = nid; if (l.to === old) l.to = nid; }); e.id = nid; if (view.sel === old) view.sel = nid; }
function retag(e, type) { e.type = type; const pre = tdef(type).prefix; if (!e.id.startsWith(pre + '-')) rename(e, nextTag(type)); }
function delEl(id) { S.elements = S.elements.filter(e => e.id !== id); S.lines = S.lines.filter(l => l.from !== id && l.to !== id); if (view.sel === id) view.sel = null; }
const slug = s => 'c_' + String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function confirmUnknown(id) {
  const e = E(id), root = $(`[data-card="${CSS.escape(id)}"]`); if (!e || !root) return;
  let type = $(`[data-utype="${CSS.escape(id)}"]`, root).value;
  if (!type) return toast('Choose what this symbol is first.');
  if (type === '__new') {
    const name = $(`[data-nname="${CSS.escape(id)}"]`, root).value.trim(), pre = $(`[data-npre="${CSS.escape(id)}"]`, root).value.trim().toUpperCase();
    if (!name || !pre) return toast('Give the new symbol a name and a tag prefix.');
    type = slug(name); S.custom[type] = { name, prefix: pre, cat: 'custom', inline: $(`[data-ninl="${CSS.escape(id)}"]`, root).checked };
  }
  const th = $(`[data-remember="${CSS.escape(id)}"]`, root).checked ? cropThumb(e) : null;
  retag(e, type); e.confirmed = true; e.conf = 1; ['question', 'looks_like', 'best_guess', 'history', 'suggest'].forEach(k => delete e[k]);
  if (th) addExemplar(type, th);
  touch(); renderSide(); toast(`${e.id} confirmed as ${tdef(e).name}.`);
}
async function askAI(id) {
  const e = E(id), root = $(`[data-card="${CSS.escape(id)}"]`), reply = $(`[data-uans="${CSS.escape(id)}"]`, root).value.trim();
  if (!AI.ready()) return toast('AI is not available here. Choose the type yourself, or add an API key under Project → Settings.');
  if (!reply) return toast('Type your answer first.');
  await withBusy('Asking Claude about this symbol…', async () => {
    e.history = e.history || [{ role: 'ai', text: e.question || 'What is this symbol?' }]; e.history.push({ role: 'eng', text: reply });
    const th = cropThumb(e, 20), blob = await canvasToBlob(th, .9);
    const r = await AI.json(symbolFollowupPrompt(e, e.history), [blob]);
    if (r.type === 'new') { e.history.push({ role: 'ai', text: `This looks like a new symbol type${r.new_name ? ': ' + r.new_name : ''}. ${r.summary || ''}` }); e._newDef = r; }
    else if (r.type && (TYPES[r.type] || S.custom[r.type]) && (r.confidence ?? 0) >= 0.7) { e.suggest = r.type; e.history.push({ role: 'ai', text: `I think this is: ${tdef(r.type).name}. ${r.summary || ''} Check the type below and press Confirm.` }); }
    if (r.question) { e.history.push({ role: 'ai', text: r.question }); e.question = r.question; }
    renderSide();
  });
}

/* ---- recognition ---- */
function parseLineText(t) {
  const o = {}; t = t || ''; let m;
  if ((m = t.match(/DN\s*(\d{2,4})/i) || t.match(/(\d{2,4})\s*(?:mm|NB)\b/i))) o.dn = +m[1];
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*(?:L\/s|l\/s|lps)/i))) o.flow_ls = +m[1];
  else if ((m = t.match(/(\d+(?:\.\d+)?)\s*(?:m3\/h|m³\/h|m3\/hr|m³\/hr|cmh)/i))) { o.flow_ls = +(+m[1] / 3.6).toFixed(3); t = t.replace(m[0], ' '); }
  if ((m = t.match(/PN\s*(\d+(?:\.\d+)?)/i))) o.pressure_class = +m[1];
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*m(?![a-z])/i))) o.length_m = +m[1];
  Object.keys(REF.materials).forEach(k => { if (t.toLowerCase().includes(k.toLowerCase())) o.material = k; });
  return o;
}
/* Air and scour valves are always branches. If the reading wired one in series on the pipe, turn it into tee + branch. */
function repairTopology(j) {
  const els = (j.elements || []).slice(), lines = (j.lines || []).map(l => ({ ...l }));
  const ctr = e => { const b = e.bbox.map(Number); return [b[0] + b[2] / 2, b[1] + b[3] / 2]; };
  els.forEach((e, i) => {
    if (!e || !['air_valve', 'scour_valve', 'relief_valve'].includes(e.type) || !Array.isArray(e.bbox)) return;
    const inn = lines.filter(l => l.to === i), out = lines.filter(l => l.from === i);
    if (!(inn.length >= 1 && out.length >= 1)) return;              // already a branch end (or isolated)
    const a = els[inn[0].from], b = els[out[0].to]; if (!a || !b || !Array.isArray(a.bbox) || !Array.isArray(b.bbox)) return;
    const ca = ctr(a), cb = ctr(b), c = ctr(e), horiz = Math.abs(cb[0] - ca[0]) >= Math.abs(cb[1] - ca[1]);
    const k = horiz ? 1 : 0, nearA = Math.abs(c[k] - ca[k]) <= Math.abs(c[k] - cb[k]), pipe = nearA ? ca : cb, t = horiz ? [c[0], pipe[1]] : [pipe[0], c[1]];
    const ti = els.length; els.push({ type: 'tee', bbox: [t[0] - 8, t[1] - 8, 16, 16], confidence: .8, note: 'added: ' + e.type.replace('_', ' ') + ' is a branch' });
    inn.forEach(l => { l.to = ti; }); out.forEach(l => { l.from = ti; });
    lines.push({ from: ti, to: i, flow_known: false, corners: 0, text: null });
  });
  return { ...j, elements: els, lines };
}
function applyRecognition(j) {
  const keepP = S.project, keepF = S.fluids, keepD = S.defaults, keepC = S.custom, keepS = S.sys;
  S = newState(); S.project = keepP; S.fluids = keepF; S.defaults = keepD; S.custom = keepC; S.sys = keepS || {};
  const map = [];
  (j.elements || []).forEach(x => {
    let type = x.type, conf = typeof x.confidence === 'number' ? x.confidence : .5;
    const bb = (x.bbox || []).map(Number); if (bb.length !== 4 || bb.some(isNaN)) { map.push(null); return; }
    if (!TYPES[type] && !S.custom[type]) type = 'unknown';
    else if (conf < .4) { x.best_guess = x.best_guess || type; x.looks_like = x.looks_like || 'low-confidence ' + tdef(type).name; type = 'unknown'; }
    const e = { id: '', type, x: Math.max(0, bb[0]), y: Math.max(0, bb[1]), w: Math.max(24, bb[2]), h: Math.max(24, bb[3]), conf };
    e.id = nextTag(type); if (x.subtype && type === 'pump' && TYPES.pump.subtypes.includes(x.subtype)) e.subtype = x.subtype;
    if (x.tag) e.handwritten = x.tag; if (x.note) e.note = x.note;
    if (type === 'unknown') { e.looks_like = x.looks_like || 'unclear'; e.best_guess = x.best_guess || undefined; e.question = x.question || 'What is this symbol, and where does the flow enter and leave it?'; e.history = [{ role: 'ai', text: e.question }]; }
    S.elements.push(e); map.push(e);
  });
  (j.lines || []).forEach(x => {
    const a = map[x.from], b = map[x.to]; if (!a || !b || a === b || S.lines.some(l => l.from === a.id && l.to === b.id)) return;
    const l = { id: nextLineId(), from: a.id, to: b.id, ...parseLineText(x.text) };
    if (x.text && !Object.keys(parseLineText(x.text)).length) l.note = x.text;
    if (x.flow_known === false) l.flow_dir_assumed = true;
    if (Number.isFinite(+x.corners) && x.corners !== null) l.corners = Math.max(0, Math.min(6, Math.round(+x.corners)));
    S.lines.push(l);
  });
  S.aiNotes = j.notes || [];
}
async function recognise() {
  if (!view.base) return toast('Load a sketch first: paste it with Ctrl+V or use Open image.');
  if (!AI.ready()) return toast('AI is not available here. Open this in the Claude app, or add an API key under Project → Settings.');
  view.hideOv = false;
  if (S.elements.length && !S.example) {
    const r = await modal('Replace the current P&ID?', '<p>Recognising again rebuilds the elements and lines from the sketch. Project details, fluids and defaults are kept; data typed into items is replaced.</p>', [{ label: 'Cancel', value: false }, { label: 'Replace', value: true, pri: true }]);
    if (!r.value) return;
  }
  await withBusy('Reading your sketch with Claude. This can take up to a minute…', async () => {
    const m = document.createElement('canvas'); m.width = view.imgW; m.height = view.imgH; const g = m.getContext('2d'); g.drawImage(view.base, 0, 0); g.drawImage(view.ink, 0, 0);
    const hasInk = view.ink.getContext('2d').getImageData(0, 0, view.imgW, view.imgH).data.some((v, i) => i % 4 === 3 && v > 0);
    const blobs = [await canvasToBlob(m)];
    if (view.lib.useStarter) { blobs.push(dataUriToBlob(LEGEND_DATAURI)); blobs.push(dataUriToBlob(LEGEND_UPDATE_DATAURI)); }
    if (view.lib.exemplars.length) blobs.push(await exemplarSheet(view.lib.exemplars));
    let j = await AI.json(recognisePrompt(view.imgW, view.imgH, hasInk, blobs.length > 1), blobs);
    try { const j2 = await AI.json(auditPrompt(view.imgW, view.imgH, j), blobs); if (j2 && j2.elements && j2.elements.length >= Math.ceil(j.elements.length * .7)) j = j2; } catch (e) { /* keep the first pass */ }
    j = repairTopology(j);
    if (!j.elements || !j.elements.length) throw new Error('No symbols were found. Check that the sketch is cropped to the drawing and the lines are dark and clear.');
    applyRecognition(j);
    view.sel = null; view.aiReview = null; view.tab = unknowns().length || lowConf().length ? 'symbols' : 'data'; view.layoutMode = 'sketch';
    $('#selLayout').value = 'sketch'; autosave(); refresh({ side: true });
    toast((j.__partial ? 'Reply was cut off, so part of the sketch may be missing: check it or crop and run again. ' : '') + `Found ${S.elements.length} items and ${S.lines.length} lines. ${unknowns().length ? unknowns().length + ' need your confirmation.' : 'Now add the data.'}`);
  });
}
async function aiReview() {
  if (!AI.ready()) return toast('AI is not available here.');
  await withBusy('Claude is reviewing the P&ID…', async () => {
    const els = S.elements.map(e => { const o = { ...e }; ['x', 'y', 'w', 'h', 'conf', 'history', 'question'].forEach(k => delete o[k]); return o; });
    const lines = S.lines.map(l => { const o = { id: l.id, from: l.from, to: l.to }; LINE_REQ.concat(['id_mm', 'uv_protection']).forEach(a => { const v = lget(l, a); if (has(v)) o[a] = v; }); const fl = fluidOf(l); if (fl) o.fluid_detail = { name: fl.name, salinity: fl.salinity, temp_c: fl.temp_c }; return o; });
    const rule_findings = view.findings.filter(f => f.sev !== 'QUESTION').slice(0, 40).map(f => ({ sev: f.sev, target: f.target, msg: f.msg }));
    const r = await AI.json(reviewPrompt({ project: S.project, system_information: sysSummary(), elements: els, lines, rule_findings }));
    r.stamp = stamp(); view.aiReview = r; view.tab = 'checks'; refresh({ side: true });
  });
}
function issue() {
  S.issued = true; S.project.issued_on = new Date().toISOString().slice(0, 10); autosave(); refresh({ side: true });
  toast('Issued for review. Download the Excel, P&ID and isometric from the toolbar.');
}
function doExcel() {
  if (typeof XLSX === 'undefined') return toast('The Excel library did not load. Check the connection and reload.');
  const wb = buildWorkbook(view.findings, view.aiReview && view.aiReview.notes);
  saveFile(`${S.project.drawing_no}_rev${S.project.revision}_lists.xlsx`, XLSX.write(wb, { bookType: 'xlsx', type: 'array' }));
}

/* ================= project menu ================= */
function bindMenu() {
  const m = $('#projMenu');
  $('#btnProject').onclick = e => { e.stopPropagation(); m.hidden = !m.hidden; m.innerHTML = ['New blank P&ID|new', 'Load the example|example', 'Save project (.json)|save', 'Open project|open', AI.backend === 'artifact' ? '' : 'Settings (API key)|key'].filter(Boolean).map(s => { const [l, a] = s.split('|'); return `<button data-m="${a}">${l}</button>`; }).join('') + '<input type="file" id="projIn" accept=".json" hidden>'; };
  document.addEventListener('click', e => { if (!e.target.closest('#projMenu') && e.target.id !== 'btnProject') m.hidden = true; });
  m.addEventListener('click', async e => {
    const a = e.target.dataset.m; if (!a) return; m.hidden = true;
    if (a === 'new') { S = newState(); view.aiReview = null; view.sel = null; refresh({ side: true }); }
    if (a === 'example') { S = { ...newState(), ...exampleModel(), example: true }; view.aiReview = null; view.sel = null; view.layoutMode = 'auto'; $('#selLayout').value = 'auto'; refresh({ side: true }); }
    if (a === 'save') doSave();
    if (a === 'open') { const inp = $('#projIn'); inp.onchange = () => { const f = inp.files[0]; if (!f) return; const r = new FileReader(); r.onload = () => { try { const j = JSON.parse(r.result); S = { ...newState(), ...j.model }; view.sel = null; view.aiReview = null; if (j.image) setImageFrom(j.image); view.layoutMode = j.layout || 'sketch'; view.marks = j.marks || { pid: [], iso: [] }; $('#selLayout').value = view.layoutMode; HIST.lock = true; refresh({ side: true }); HIST.lock = false; histInit(); HIST.dirty = false; updateHistUI(); } catch { toast('That file is not a project file.'); } }; r.readAsText(f); }; inp.click(); }
    if (a === 'key') { const r = await modal('API key', '<p>Outside the Claude app, AI calls go straight from your browser to the Anthropic API with your own key. It is kept for this browser session only.</p><input class="in" data-mf="k" type="password" placeholder="sk-ant-…" autocomplete="off">', [{ label: 'Cancel', value: 0 }, { label: 'Save', value: 1, pri: true }]); if (r.value && r.inputs.k) { AI.setKey(r.inputs.k.trim()); toast('Key set for this session.'); renderSide(); } }
  });
}

/* ================= side delegation ================= */
function bindSide() {
  const b = $('#sideBody');
  $('#sideTabs').addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; view.tab = t.dataset.t; renderSide(); });
  b.addEventListener('click', async e => {
    const re = e.target.closest('[data-resetel]'); if (re) { e.preventDefault(); const x = E(re.dataset.resetel); if (x) { delete x.dn_own; sysApplySizing(); touch(); renderSide(); } return; }
    const rd = e.target.closest('[data-resetdef]'); if (rd) { e.preventDefault(); const [lid, at] = rd.dataset.resetdef.split('.'); sysResetOvr(lid, at); renderSide(); return; }
    const t = e.target.closest('[data-act]'); if (!t) return; const a = t.dataset.act, id = t.dataset.id;
    if (a === 'sel') select(id, true);
    if (a === 'locate') select(id, true);
    if (a === 'face') { const x = E(id); if (x) { const cyc = ['right', 'down', 'left', 'up']; let v = t.dataset.v; if (v === 'rot90') { const d0 = (x.facing && cyc.includes(x.facing)) ? x.facing : (view.drawing && view.drawing.lay && view.drawing.lay.dir && view.drawing.lay.dir[id] ? (({ '1,0': 'right', '0,1': 'down', '-1,0': 'left', '0,-1': 'up' })[view.drawing.lay.dir[id].join(',')] || 'right') : 'right'); v = cyc[(cyc.indexOf(d0) + 1) % 4]; } if (v === 'auto') delete x.facing; else x.facing = v; touch(); renderDrawing(); renderSide(); } }
    if (a === 'secApply') secApply();
    if (a === 'secHyd') { S.hydSec = view.sec.slice(); if (HYD) HYD.xsLock = null; touch(); toast(`Hydraulics will show ${S.hydSec.length} line(s): ${S.hydSec.join(' > ')}. Open the Hydraulics tab and press Run.`); renderDrawing(); renderSide(); }
    if (a === 'hydAll') { delete S.hydSec; touch(); renderDrawing(); renderSide(); if (view.dtab === 'hyd') hydRender(); }
    if (a === 'secClear') secOff();
    if (a === 'copyFrom') copyData(t.dataset.from, [id], false);
    if (a === 'copyFromSel') copyData($('#cpFrom').value, [id], false);
    if (a === 'copyTo') copyData(id, $$('[data-cpto]').filter(x => x.checked).map(x => x.dataset.cpto), $('#cpOver').checked);
    if (a === 'selF') { if (id && (E(id) || S.lines.find(l => l.id === id))) { view.sel = id; renderSketchOverlay(); renderDrawing(); toast('Selected ' + id + ' on the drawings.'); } }
    if (a === 'chip') { view.fchip = id; renderSide(); }
    if (a === 'ltab') { view.listTab = id; renderSide(); }
    else if (a === 'stTog') { stToggle(id); renderSide(); }
    if (a === 'okEl') { E(id).confirmed = true; touch(); renderSide(); }
    if (a === 'delEl') { delElSmart(id); touch(); renderSide(); }
    if (a === 'addNode') addNode(id);
    if (a === 'addBranch') { const e = addBranchOnLine(id, ($('#addBrType') || {}).value || 'relief_valve', .5); if (e) { touch(); select(e.id); toast(`${e.id} added on a new tee. Set its set pressure and size in the Item tab.`); } else toast('Could not add a branch on this line.'); }
    if (a === 'delNode') { const l = S.lines.find(x => x.id === id); if (l) { l.nodes = lineNodes(l).filter(n => n.id !== t.dataset.nid); if (!l.nodes.length) delete l.nodes; touch(); renderSide(); } }
    if (a === 'delLine') { connDelLine(id); view.sel = null; touch(); renderSide(); }
    if (a === 'addEl') { let ty = $('#addType').value, kind = ''; if (ty === 'storage_tank' || ty === 'turkeys_nest') { kind = ty; ty = 'tank'; } const e2 = { id: nextTag(ty), type: ty, confirmed: true }; if (kind) { e2.tank_kind = kind; if (kind === 'turkeys_nest') e2.tank_material = 'turkeys_nest_lined'; } S.elements.push(e2); view.sel = e2.id; view.tab = 'item'; touch(); renderSide(); }
    if (a === 'lineTo') { addLine(id, $('#newLineTo').value); }
    if (a === 'addFluid') { let n = 1; while (S.fluids['F' + n]) n++; S.fluids['F' + n] = { preset: 'raw_fresh', name: REF.fluidPresets.raw_fresh.name }; if (!S.defaults.fluid) S.defaults.fluid = 'F' + n; touch(); renderSide(); }
    if (a === 'delFluid') { delete S.fluids[id]; touch(); renderSide(); }
    if (a === 'confirmUnk') confirmUnknown(id);
    if (a === 'askAI') askAI(id);
    if (a === 'aiReview') aiReview();
    if (a === 'issue') issue();
    if (a === 'excel') doExcel();
    if (a === 'padClear') initPad();
    if (a === 'padSave') { const ty = $('#padType').value; if (!ty) return; addExemplar(ty, $('#pad')); initPad(); renderSide(); toast('Symbol saved to your library.'); }
    if (a === 'delEx') { view.lib.exemplars.splice(+id, 1); saveLib(); renderSide(); }
  });
  b.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'accept') { view.accept = t.checked; renderSide(); return; }
    if (t.id === 'useStarter') { view.lib.useStarter = t.checked; saveLib(); return; }
    if (t.dataset.utype) { const w = $(`[data-newwrap="${CSS.escape(t.dataset.utype)}"]`); if (w) w.hidden = t.value !== '__new'; return; }
    const sc = t.dataset.sc; if (!sc) return;
    const id = t.dataset.id, at = t.dataset.at;
    let v = t.value; const d = ATTRS[at];
    if (t.type === 'number' || (d && d.type === 'num' && v !== '')) v = v === '' ? '' : +v;
    if (d && d.unit === 'flow' && v !== '') v = +(+fin(v)).toFixed(6);   // typed in the chosen flow unit, stored in L/s
    const put = obj => { if (v === '' || v === undefined) delete obj[at]; else obj[at] = v; };
    if (sc === 'project') S.project[at] = v;
    else if (sc === 'defaults') { if (DEF_ATTRS.includes(at)) { sysChangeDefault(at, v).then(() => renderSide()); return; } put(S.defaults); }
    else if (sc === 'fluid') { put(S.fluids[id]); if (at === 'preset' && v && !S.fluids[id].name) S.fluids[id].name = REF.fluidPresets[v].name; }
    else if (sc === 'element') { const el = E(id); put(el); if (at === 'dn') { delete el.dn_auto; if (has(el.dn)) el.dn_own = true; else delete el.dn_own; } }
    else if (sc === 'line') { const ln = S.lines.find(l => l.id === id); put(ln); if (DEF_ATTRS.includes(at) && has(ln[at]) && String(ln[at]) === String(S.defaults[at])) delete ln[at]; }   // typing the default value means: follow the default
    else if (sc === 'node') { const l = S.lines.find(x => x.id === id), n = l && lineNodes(l).find(q => q.id === t.dataset.nid), L = num(lget(l, 'length_m')); if (n) n.at_m = Math.max(0, L ? Math.min(L, +v || 0) : (+v || 0)); }
    else if (sc === 'lfrom') S.lines.find(l => l.id === id).from = v;
    else if (sc === 'lto') S.lines.find(l => l.id === id).to = v;
    else if (sc === 'etype') { retag(E(id), v); touch(); renderSide(); return; }
    if (sc === 'fluid' || sc === 'defaults') { touch(); renderSide(); return; }
    touch();
    t.classList.remove('miss');
  });
}

/* ================= init ================= */
function syncFlowUnitSel() { const e = $('#selFlowU'); if (e) e.value = flowUnit(); }
function setFlowUnit(u) {
  if (!S.sys) S.sys = {}; S.sys.flow_unit = u === 'm3h' ? 'm3h' : 'ls'; touch(); syncFlowUnitSel();
  renderDrawing(); renderSide();
}
async function init() {
  loadLib();
  let restored = false;
  try { const j = JSON.parse(localStorage.getItem('pidstudio.project') || 'null'); if (j && j.elements && j.elements.length && !j.example) { S = { ...newState(), ...j }; restored = true; } } catch {}
  if (!S) { S = { ...newState(), ...exampleModel(), example: true }; view.layoutMode = 'auto'; $('#selLayout').value = 'auto'; }
  bindSketch(); bindDrawing(); bindMarkupButtons(); bindFlow(); bindSide(); bindMenu(); bindHistory();
  $('#btnRecognise').onclick = recognise;
  $('#btnCheck').onclick = () => { view.tab = 'checks'; renderSide(); if (AI.ready()) aiReview(); else toast('Rule checks are live. The AI review needs AI access (Project → Settings).'); };
  $('#btnExcel').onclick = doExcel;
  view.tab = S.example ? 'checks' : (restored ? 'data' : 'symbols');
  refresh({ side: true }); histInit();
  if (restored) toast('Restored your last project from this browser.');
  AI.init().then(b => { if (!b) $('#btnRecognise').title = 'AI unavailable here: add an API key under Project → Settings'; renderSide(); });
  try { if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { if (d) view.dl = d; }).catch(() => {}); } catch {}
}
document.addEventListener('DOMContentLoaded', init);


/* ================= connection confirmations: is an added item joined up, and what was left behind when one is removed ================= */
view.connLog = view.connLog || [];
function connPush(kind, msg) { view.connLog.unshift({ kind, msg, t: Date.now() }); view.connLog = view.connLog.slice(0, 6); connRender(); }
function connRender() {
  let b = document.getElementById('connBox'); const L = view.connLog || [];
  if (!L.length) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'connBox'; b.style.cssText = 'position:fixed;left:12px;bottom:12px;width:430px;max-width:calc(100vw - 24px);max-height:42vh;overflow:auto;background:#fff;border:1px solid #94a3b8;border-radius:8px;box-shadow:0 6px 20px #0004;z-index:55;padding:6px 8px;font-size:12px;color:#0f172a'; document.body.appendChild(b); b.onclick = ev => { if (ev.target.closest('[data-cclr]')) { view.connLog = []; connRender(); } }; }
  b.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b>Connections</b><button class="btn sm" data-cclr="1">Clear</button></div>` + L.map(x => `<div style="padding:3px 0;border-top:1px solid #e2e8f0;color:${x.kind === 'ok' ? '#166534' : x.kind === 'bad' ? '#b91c1c' : '#475569'}">${esc(x.msg)}</div>`).join('');
  b.hidden = view.dtab !== 'pid' && view.dtab !== 'iso';
}
function connRole(e) { const t = e.type; return t === 'tank' || t === 'terminal' ? 'end' : t === 'pump' || t === 'bend' || INLINE.has(t) ? 'inline' : t === 'tee' ? 'tee' : ['air_valve', 'relief_valve', 'bladder_vessel', 'scour_valve'].includes(t) ? 'branch' : 'inline'; }
function connCheck(id, verb) {
  const e = E(id); if (!e) return; const li = ins(id), lo = outs(id), r = connRole(e), nm = l => `${l.id} (${l.from === id ? l.to : l.from})`;
  const up = li.map(nm).join(', '), dn = lo.map(nm).join(', '), miss = [];
  if (r === 'end') { if (!li.length && !lo.length) miss.push('no pipe attached'); }
  else if (r === 'branch') { if (!li.length) miss.push('no pipe in'); }
  else if (r === 'tee') { if (!li.length) miss.push('no pipe in'); else if (!lo.length) miss.push('no pipe out'); else if (li.length + lo.length < 3) miss.push('no branch pipe yet (a T-piece needs three pipes)'); }
  else { if (!li.length) miss.push('no pipe in'); if (!lo.length) miss.push('no pipe out'); }
  if (miss.length) connPush('bad', `⚠ ${id} is NOT connected: ${miss.join(' and ')}.${li.length ? ` In: ${up}.` : ''}${lo.length ? ` Out: ${dn}.` : ''} Use Mark up → Pipeline, then click ${id} and the item it joins.`);
  else connPush('ok', `✔ ${id} is connected${verb ? ' (' + verb + ')' : ''}: ${li.length ? 'in from ' + li.map(l => `${l.from} via ${l.id}`).join(', ') : 'no inlet needed'}${lo.length ? '; out to ' + lo.map(l => `${l.to} via ${l.id}`).join(', ') : '; no outlet needed'}.`);
}
function connSnap(id) { return { ins: ins(id).map(l => ({ ...l })), outs: outs(id).map(l => ({ ...l })) }; }
function connRemoved(id, snap) {
  const before = S.lines.length; const gone = [...snap.ins, ...snap.outs].filter(l => !S.lines.some(x => x.id === l.id));
  const joined = snap.ins.length === 1 && snap.outs.length === 1 && S.lines.some(x => x.id === snap.ins[0].id && x.to === snap.outs[0].to);
  if (joined) connPush('info', `✖ ${id} removed. ${snap.ins[0].id} now runs ${snap.ins[0].from} → ${snap.outs[0].to}: the pipe is still continuous.`);
  else { const left = []; snap.ins.forEach(l => { if (E(l.from) && !outs(l.from).length && connRole(E(l.from)) !== 'end') left.push(`${l.from} has no outlet`); }); snap.outs.forEach(l => { if (E(l.to) && !ins(l.to).length && connRole(E(l.to)) !== 'end') left.push(`${l.to} has no inlet`); });
    connPush(left.length ? 'bad' : 'info', `✖ ${id} removed${gone.length ? ' with line ' + gone.map(l => l.id).join(', ') : ''}.${left.length ? ' DETACHED: ' + left.join('; ') + '.' : ''}`); }
}
function connDelLine(id) {
  const l = S.lines.find(x => x.id === id); S.lines = S.lines.filter(x => x.id !== id); if (!l) return;
  const left = []; if (E(l.from) && !outs(l.from).length && connRole(E(l.from)) !== 'end') left.push(`${l.from} has no outlet`); if (E(l.to) && !ins(l.to).length && connRole(E(l.to)) !== 'end') left.push(`${l.to} has no inlet`);
  connPush(left.length ? 'bad' : 'info', `✖ Line ${id} (${l.from} → ${l.to}) deleted.${left.length ? ' DETACHED: ' + left.join('; ') + '.' : ' Both ends are still joined to other lines.'}`);
}
