/* AI adapter + prompts.
   Backend 1 (Claude artifact): claude.use('sample') - no key needed.
   Backend 2 (GitHub Pages / local): direct browser call to the Anthropic API with the user's own key (kept in sessionStorage). */

const AI = {
  backend: null, sample: null, canImages: false, model: 'claude-sonnet-5-5',
  async init() {
    try {
      if (window.claude && window.claude.use) {
        const s = await window.claude.use('sample');
        if (s) { this.sample = s; this.backend = 'artifact'; try { const l = await s.limits(); this.canImages = !!(l && l.images); } catch { this.canImages = true; } return this.backend; }
      }
    } catch (e) { /* fall through */ }
    let key = null; try { key = sessionStorage.getItem('pid_api_key'); } catch {}
    if (key) { this.backend = 'api'; this.canImages = true; }
    return this.backend;
  },
  setKey(k) { try { sessionStorage.setItem('pid_api_key', k); } catch {} this.backend = k ? 'api' : null; this.canImages = !!k; },
  ready() { return !!this.backend; },
  async text(prompt, blobs = []) {
    if (this.backend === 'artifact') {
      const opts = {}; if (blobs.length && this.canImages) opts.images = blobs;
      const r = await this.sample(prompt, opts);
      return r.text;
    }
    if (this.backend === 'api') {
      const key = sessionStorage.getItem('pid_api_key');
      const content = [];
      for (const b of blobs) content.push({ type: 'image', source: { type: 'base64', media_type: b.type || 'image/jpeg', data: await blobToB64(b) } });
      content.push({ type: 'text', text: prompt });
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: this.model, max_tokens: 16000, messages: [{ role: 'user', content }] }),
      });
      if (!res.ok) throw new Error('API error ' + res.status);
      const j = await res.json();
      return (j.content || []).map(c => c.text || '').join('');
    }
    throw new Error('AI is not available here. In the Claude app it works automatically; elsewhere add an API key (Settings).');
  },
  async json(prompt, blobs = []) {
    let lastErr;
    for (let tryN = 0; tryN < 2; tryN++) {
      const t = await this.text(tryN ? prompt + '\n\nIMPORTANT: your previous reply was cut off. Reply with COMPACT JSON only: no spaces or line breaks, no notes, keep every "note" under 8 words, and omit empty fields.' : prompt, blobs);
      const a = t.indexOf('{');
      if (a < 0) { lastErr = new Error('The AI reply was not valid JSON. Try again.'); continue; }
      const body = t.slice(a);
      const b = body.lastIndexOf('}');
      try { return JSON.parse(body.slice(0, b + 1)); } catch {}
      const fixed = repairJSON(body);
      if (fixed) { fixed.__partial = true; return fixed; }
      lastErr = new Error('The AI reply was cut off or malformed. Try again, or crop the sketch to fewer items.');
    }
    throw lastErr;
  },
};
// Rebuild a reply that was cut off mid-way: keep everything up to the last complete {...} or [...] and close the open brackets.
function repairJSON(t) {
  const stack = []; let inStr = false, esc = false, best = null;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') stack.push('}');
    else if (ch === '[') stack.push(']');
    else if (ch === '}' || ch === ']') { stack.pop(); if (stack.length) best = { i: i + 1, close: stack.slice().reverse().join('') }; else return null; }
  }
  if (!best) return null;
  try { return JSON.parse(t.slice(0, best.i) + best.close); } catch { return null; }
}
function blobToB64(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(b); }); }

const TYPE_GUIDE = `Symbol types (use these exact keys):
- pump: circle with a triangle/impeller and a base; sub-types booster | inline | transfer | bore (set "subtype" if the engineer wrote it or it is obvious)
- check_valve: a bar then a triangle (|>) or a bow-tie-like flap with a dot; both drawings in the legend mean check / non-return valve
- control_valve: bow-tie with an actuator/diaphragm on top
- isolation_valve: bow-tie between two vertical bars (|><|)
- tee: a T junction of pipe lines
- bend: a 90 degree corner of pipe
- air_valve: UPDATED drawing: a horizontal bar with a tick at each end (the flange), a coiled/zig-zag stem standing on it and a small triangle on top, off the main pipe (see the 'updated symbols' image)
- scour_valve: UPDATED drawing: a horizontal bar with a tick at each end (the flange) and a single line running off diagonally from it to a small arrow/outlet mark (drain), off the main pipe (see the 'updated symbols' image)
- relief_valve: a spring-loaded pressure relief valve drawn as a flange bar on a short stub off a tee, a zig-zag (spring) stem and a discharge arrow/triangle at its end. It is a BRANCH off a tee, usually between a check valve and an isolation valve just after a pump.
- flowmeter: a small rectangle on the pipe containing a wave/M
- tank: a rectangle or cylinder drawn as a storage vessel. Two symbols: an upright CYLINDER with a water squiggle is a STORAGE TANK; an open-topped TRAPEZOID (wide at the top, narrow at the base, no lid) is a TURKEY'S NEST (lined earth storage). Always write "turkey's nest" in the note for the trapezoid, and "storage tank" for the cylinder
- terminal: a boundary point such as a source, sink, drain or tie-in
Pipes are plain lines (NOT elements). A flow-direction arrow on a pipe sets that line's direction.`;

function recognisePrompt(w, h, hasInk, hasLegend) {
  return `You are reading an engineer's HAND-DRAWN P&ID sketch for a mining / water conveyance system in Western Australia.
IMAGE 1 is the sketch (${w} x ${h} px).${hasLegend ? ' The following image(s) are the engineer\'s OWN symbol legend and example symbols with labels: match the sketch to THEIR handwriting, not generic ISA symbols. One image shows the engineer\'s UPDATED air valve and scour valve; these two drawings replace the older versions of those symbols in the legend.' : ''}${hasInk ? ' Red freehand marks on image 1 are the engineer\'s corrections or notes: obey them.' : ''}

${TYPE_GUIDE}

Return ONLY one JSON object, no prose, in this exact shape:
{"elements":[{"type":"<key or unknown>","subtype":null,"tag":null,"bbox":[x,y,w,h],"confidence":0.0,"looks_like":null,"best_guess":null,"question":null,"note":null}],
 "lines":[{"from":0,"to":1,"flow_known":true,"corners":0,"text":null}],
 "notes":[]}
HOW THIS ENGINEER DRAWS (read the sketch with these conventions):
- Method: first find the source tank and the sink tank. Then trace the MAIN PIPE from source to sink and list every symbol in the order it is met. Only then add branches. Elements are listed in flow order along the main path, branches after the part of the path they leave.
- Short vertical tick marks across a pipe are flange marks. They are not elements. A pair of ticks beside a stub that leaves the pipe marks a TEE.
- A vertical stub that leaves the main pipe carrying a stacked drawing (a small triangle on top of a coiled/zig-zag or bow-tie isolating valve) is ONE air_valve (it includes its isolating valve). It is a BRANCH: create a tee element on the main pipe and a line tee -> air_valve. The main pipe continues through the tee and does NOT pass through the air valve.
- A short diagonal stub with an arrow/outlet mark leaving the main pipe is ONE scour_valve, also a BRANCH off a tee in the same way.
- A bow-tie with a bell/dome (actuator) drawn above it is ONE control_valve in-line on the pipe. Never make the bell, stem or yoke a separate element. A control valve between two isolation valves stays in series: isolation valve -> control valve -> isolation valve.
- A rectangle on the pipe with a wave or "m" in it is a flowmeter (in-line). A circle with a triangle and a base is a pump (in-line).
- A tank is drawn as an open-top box or cylinder; a squiggle inside it is only water, not a symbol.
- Count each pipe turn: where the drawn pipe changes direction by 90 degrees, add 1 to "corners" of that line.
Rules:
- bbox is in pixels of image 1: [left, top, width, height], tight around the symbol.
- "from"/"to" are indexes into "elements". Direction follows the flow arrows; if there is no arrow, infer flow from source (pump, bore) to sink (tank, drain) and set flow_known false.
- Make a tee element at every pipe junction (every branch, including each air valve and scour valve) and a bend element only where a corner symbol is drawn. Never create elements for plain pipe.
- "tag" is only text the engineer actually wrote next to the symbol (e.g. "P1", "NRV-2"); otherwise null.
- "corners" is how many times the drawn pipe turns through 90 degrees between its two elements (0 if it runs straight). Do not count bend symbols that are their own elements. This sets the bend budget of the drawing, so count carefully.
- "text" on a line is only handwriting along that pipe (sizes like DN150, flows like 25 L/s, materials like PE100); copy it exactly, never invent.
- Anything you cannot match to a type with confidence of at least 0.6 is still an element, with "type":"unknown", a short "looks_like" description, an optional "best_guess" key, and a concrete "question" for the engineer (what is it for, which end is inlet, etc.). Connect it with lines like any other element. Do not guess silently.
- Set confidence honestly. Do not invent sizes, materials, fluids or vendors.`;
}

function auditPrompt(w, h, j) {
  return `You are auditing a first-pass reading of an engineer's hand-drawn P&ID. IMAGE 1 is the sketch (${w} x ${h} px); the later images are the engineer's symbol legend.
Below is the first-pass JSON. Check it against the sketch item by item and return the CORRECTED complete JSON in exactly the same shape.
Check, in this order:
1. Walk the main pipe from the source tank to the sink tank. Every symbol met must appear once, in order, with a tight bbox and the right type. Remove duplicates and invented items; add anything missed.
2. Air valves and scour valves are BRANCHES: each must hang off a tee element on the main pipe through ONE line (tee -> valve). If one is wired in series on the main pipe, rewire it: main pipe items connect to the tee, the tee connects onward, and the valve hangs off the tee.
3. A control valve with an actuator bell is one in-line element between its neighbours (no separate actuator element), in series with any isolation valves beside it.
4. Flow direction follows the arrows or source to sink. Lines list "from" and "to" element indexes of the array you return.
5. "corners" on each line equals the number of 90 degree turns the drawn pipe makes between those two elements.
Return ONLY the JSON object.
FIRST PASS:
${JSON.stringify(j)}`;
}

function symbolFollowupPrompt(u, history) {
  return `The image is a crop of ONE symbol from an engineer's hand-drawn P&ID (water conveyance, mining, Western Australia).
${TYPE_GUIDE}
So far: it looks like "${u.looks_like || 'unclear'}"${u.best_guess ? `, best guess ${u.best_guess}` : ''}.
Conversation:
${history.map(h => `${h.role === 'ai' ? 'You asked' : 'Engineer answered'}: ${h.text}`).join('\n')}
Decide what the symbol is. Return ONLY JSON:
{"type":"<existing key or 'new'>","new_name":null,"new_prefix":null,"inline":false,"confidence":0.0,"question":null,"summary":"one line"}
- Use "new" only if it is clearly none of the existing types; then give new_name, a tag prefix (1-4 capital letters) and whether it sits in-line on a pipe (inline true) or at an end.
- If you still need information, put ONE short question in "question" and keep confidence below 0.7.`;
}

function reviewPrompt(summary) {
  return `Act as a senior process/mechanical engineer reviewing a P&ID for a water conveyance system on a Western Australian mine site (hot, high UV, saline/hypersaline groundwater, remote, flash flood/cyclone exposure).
The engineer will ISSUE this for review after your check. The mechanical rule checker has already produced the findings listed under "rule_findings"; do NOT repeat them. Find what a rule checker misses: process logic, operability, maintainability and isolation, drainage and air management, surge and transients, instrumentation and control philosophy, corrosion and materials for the fluid, thermal effects, safety and environmental issues, missing items for this duty, inconsistencies between the data entered.
The input includes "system_information" (fluid, temperatures, density, viscosity, head-loss method, design flow, back pressure, references). It is the single source of the design basis: flag any line, pump, tank or note that contradicts it, any value that appears to be duplicated or entered differently elsewhere, and any system_information value with no reference. Pressures are quoted in m H2O and flows in L/s.
Do not invent specifications. If you suggest a number or standard, say "verify". Be specific (give tags). Maximum 12 items, most important first.
Return ONLY JSON: {"verdict":"ready_to_issue"|"needs_work","summary":"2 sentences","notes":[{"severity":"high|medium|low","target":"tag or general","message":"what is wrong or missing","suggestion":"what to do"}]}

P&ID DATA:
${JSON.stringify(summary)}`;
}

/* ---------- image helpers ---------- */
function canvasToBlob(c, q = 0.88) { return new Promise(r => c.toBlob(b => r(b), 'image/jpeg', q)); }
async function exemplarSheet(exemplars) {   // contact sheet: crop + label per exemplar
  const cell = 150, cols = 4, rows = Math.ceil(exemplars.length / cols) || 1;
  const c = document.createElement('canvas'); c.width = cols * cell; c.height = rows * (cell + 24);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < exemplars.length; i++) {
    const ex = exemplars[i], img = await loadImage(ex.dataUrl);
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (cell + 24), k = Math.min((cell - 16) / img.width, (cell - 16) / img.height, 2);
    g.drawImage(img, x + (cell - img.width * k) / 2, y + 6, img.width * k, img.height * k);
    g.fillStyle = '#000'; g.font = '14px sans-serif'; g.textAlign = 'center'; g.fillText(ex.label, x + cell / 2, y + cell + 12);
  }
  return canvasToBlob(c);
}
function loadImage(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }
