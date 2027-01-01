# Sketch to P&ID Studio

Browser tool: paste a OneNote sketch -> AI recognises your symbols (asks about unknown ones) -> you add fluid,
temperature, sizes, materials -> rule checks + AI review -> P&ID drawing, isometric check view and Excel lists/MTO.

## Run it
* **In Claude (artifact):** works as published. AI uses the viewer's Claude access, no key needed.
* **On GitHub Pages / any static host:** push this folder to a repo, enable Pages. Open the site,
  Project -> Settings (API key) and paste your Anthropic API key (kept for the browser session only; calls go
  straight from your browser to api.anthropic.com).
* **Locally:** `python3 -m http.server` in this folder, open http://localhost:8000.

## Files
| File | Purpose |
|---|---|
| `js/data.js` | Symbol types, questions, WA defaults, materials/salinity table, vendors. **Edit this to tune the tool.** |
| `js/model.js` | Model, rule checks, missing-data finder, lists + Excel (SheetJS) |
| `js/layout.js` | Layout engine: follows the sketch, routes pipes, enforces the bend / in-line rules |
| `js/render.js` | Layouts, P&ID SVG, isometric SVG, sketch overlay |
| `js/ai.js` | AI adapter (Claude artifact or API key) and prompts |
| `js/app.js` | UI |
| `js/legend.js` | Your starter symbol legend (image) |

All defaults are starter values for the responsible engineer to verify. Outputs are DRAFT until issued for review.

## Drawing rules enforced by the layout engine
1. Valves, instruments and pumps are in-line with the pipe that links them.
2. No valve or instrument sits on a bend (any turn is kept clear of the symbol).
3. Fewest possible bends on every pipe.
4. Never more bends than the hand sketch (bend symbols + diagonal pipes). Rules are checked live in the Checks tab.


## Hydraulics, spool drawings and section edits (build 2026-12-03b)

| File | What it does |
|---|---|
| `hydro.js` | Steady state (Darcy-Weisbach + Colebrook-White, global gradient solver over the whole network) and transients (method of characteristics): pump start-up, power-failure trip, isolation valve closure, check valve closing/slam. |
| `hydui.js` | Hydraulics tab: scenario controls, results, head and pressure envelopes, time histories, Excel export. |
| `spool.js` | Spool tab: spool list, cut lengths, BOM, one sheet per spool, catalogue import (CSV). |

**Every default is an assumption** (pump curve = 125% shut-off head, pipe modulus, valve K, flange and face-to-face dimensions...). The Hydraulics tab lists the assumptions used on each run. Enter real values in the Item tab (elevations, tank levels, pump curve, inertia, lengths) and re-run.
Not modelled: air valve action, column separation/rejoining, unsteady friction, VSD ramps, pump reverse rotation. Check any result against a recognised surge package before design use.

Supplier data: the tool cannot read a supplier website or PDF. Use *Download catalogue template* on the Spool tab, fill it from the supplier's catalogue, and *Import catalogue (CSV)*. Items still on starter data are listed under "Data to confirm with the supplier".

## Build 2026-12-03c
- Save button (Ctrl+S) writes a project file including pen marks; Undo / Redo (Ctrl+Z / Ctrl+Y) cover edits and mark-ups.
- P&ID labels run parallel to the pipe, shortened where space is tight (abbreviations listed in the notes box), and never overlap symbols or each other.
- Air valve symbol redrawn from the hand sketch (hatched triangle, apex up).
- Hydraulics: new system profile chart (ground, steady HGL, max/min surge envelopes, rating, vapour limit, equipment markers, pipe utilisation and velocity strips).

## Build 2026-12-06a
- P&ID: drag any item to move it (Reset positions puts everything back). Pipes re-route; moves are saved with the project and are undoable.
- In-line items and tees carrying an air valve never sit on a corner: the pipe runs straight after the item and turns later.
- Air valve symbol includes its isolating valve and always stands square to the pipe it taps.
- New flanged T-piece symbol; 90 degree bend added to the legend; corner dots removed.
- Hydraulic nodes: add pressure points on a pipe (Item tab); results appear in a table, the profile chart and the Excel export.

## Build 2026-12-06b
- A valve, instrument or pump between two items that sit on one axis in the hand sketch stays on that axis (the control valve between two isolation valves is drawn straight, not with two bends).
- Isometric: T-piece drawn as a flanged tee; the air valve shows its isolating valve.

## Build 2026-12-06c
- Sketch reading: new prompt (trace main pipe source to sink; air/scour valves are branches off a tee; actuator bell is part of the control valve), a second AI checking pass, and an automatic repair that turns an air/scour valve wired in series into tee + branch.
- Layout: a tee carrying an air or scour valve sits on a straight run; the valve stands square to the pipe (air valve up, scour valve down); no tee on a corner.
- Hydraulic nodes can be dragged along their pipe on the P&ID tab (chainage updates).

## Build 2026-12-06d
- Spool sections: pick runs (e.g. TK-101 to FT-101, IV-103 to TK-102) in the Spool tab. They are outlined in orange on the P&ID with a SPOOL tag and a legend entry, and each gets a station sheet (also in "All sheets" and the Excel file).
- Valves on the station sheet are drawn to the vendor's face-to-face length (and height) when the catalogue has them (import CSV or "Add vendor valve data"). Otherwise a placeholder reads "NO VENDOR DATA FOUND - TBC" and the pipe cut length beside it is marked TBC.
- Hydraulic node grab area enlarged; nodes drag along the pipe on the P&ID tab.

## Build 2026-12-07a
- Spool: key plan diagram (where each section sits in the P&ID) in the Spool tab and on every section sheet; indicative standard dimensions (EN 558 / API 594) where no vendor data, drawn in blue and labelled INDICATIVE (tick box to turn off); "Find vendor data" search links and a paste-CSV import.
- Hydraulics: animated surge profile (play / pause / seek / speed): live HGL, envelopes building over the run, vacuum shading, pressure-time strip at a chosen point.
- Air valves: modelled in the transient run (orifice inflow / outflow, air volume tracked). Switch them on/off, or run both and compare (table + dashed overlay). Orifice sizes are Item-tab fields on the air valve.

## 2026-12-08a
- Mark-up "Apply your corrections?" dialog: the last (note / assumption) tick boxes can now be ticked; ticked notes are logged to the project.
- Spool sections are no longer drawn on the P&ID by default. Tick "Spool sections" in the toolbar to show the band, tag and legend. The Spool drawings tab is unchanged.
- New tab "Pump selection": headloss (Darcy-Weisbach, Colebrook-White, viscosity from temperature or override, fittings K) -> system curve band (low/high static head) against 1-6 identical pumps in parallel. All curves stay on the graph, running ones bold. Hover for values, +/- or slider to change pumps, Play ramps up, down, or up-then-down. Operating-point table, efficiency chart, "Take from the P&ID model", Excel export.

## 2026-12-08b
- Mark-up: new "add parallel branch" correction. Drawing a second/bypass train on the P&ID now produces a real change (tee off the main line, the items you drew in order, tee back onto the main line). Previously the AI had no way to add items, so it returned only a note and Apply did nothing.
- If the AI can only leave notes, you are told so instead of the dialog just closing.

## 2026-12-08c
- Parallel branch from a mark-up is now laid out as a true parallel train: new items sit directly under (or over) the matching items of the main train, tees go on straight pipe just upstream of the first item and just downstream of the last. Splitting a line no longer copies its bend count (which caused false "valve on a bend" errors) and halves its length.
- P&ID: every item (tees, valves, pumps, instruments) can be dragged from anywhere on its symbol (bigger hit area) to correct a layout; "Reset positions" undoes all drags.

## 2026-12-08d
- P&ID: pipe bends are draggable. A small square handle sits on every bend. Drag a Z-shaped bend and its middle run slides (snaps to 5); drag an L-shaped bend towards the opposite corner to flip which way the pipe turns. "Reset positions" clears moved items and moved bends. Handles are not included in Download SVG or in the picture sent to the AI.

## 2026-12-08e
- Pump selection: the graph now draws one curve per pump running (select 2 pumps = the 1-pump and 2-pump curves only; during Play each curve appears as that pump starts and leaves as it stops). Axes stay fixed so the change-over is easy to follow.
- Pump specification dropdown: four generic indicative shapes (clearly marked as not vendor data) plus a vendor library. "Add a vendor pump / paste a curve": vendor, model, rpm, motor kW, impeller, flow units (L/s, m3/h, m3/s, L/min, USgpm), head units (m, kPa, bar, ft, psi), paste or load a CSV of flow, head, efficiency. Saved pumps are kept in the project and in this browser, and can be deleted. Vendor search links open a search for the pump's curve/datasheet (no open vendor feed exists).

## 2026-12-08f
- Pump selection: new "Suction side" section. NPSHa = (atmospheric from altitude + tank pressure - vapour pressure from temperature)/(rho g) + (tank level - pump centreline) - suction losses (Darcy-Weisbach, separate common-header and per-pump sections), at the low and high tank level, for every pump count. NPSHr comes from a new NPSHr column in the curve table (speed corrected); margin allowance is an input. Diagram: tank, levels, pump and suction line, with a waterfall of NPSHa against NPSHr and the margin. Flags: cavitation risk, margin below allowance, suction velocity above 2 m/s, suction lift.
- New "Selection review": the selected pump is compared with every other pump in the library (same system and suction) on % of BEP flow, efficiency, NPSH margin, motor loading and whether the required flow is met; a recommended pump is named with reasons. "Ask the AI to review this selection" adds written engineering commentary from the same numbers.
- "Take from the P&ID model" also fills tank levels and pump elevation.

## Build 2026-12-08g
- Pump selection graph: curve portions below the system curve are grey/dashed, earlier pump-count dots turn grey once flow passes them, a "PUMP n STARTING" callout and a numbered change-over explanation were added.
- Isometric view: mouse-wheel zoom about the pointer.
- New Mitigation section (Hydraulics tab): anti-surge air valve and bladder vessel on/off toggles, sizing tools with diagrams (js/mitigation.js), with/without-mitigation surge envelope chart and comparison table.

## Build 2026-12-08h
- Tank levels are metres above the floor; if the floor RL is set and the levels look like RLs (e.g. floor 100, levels 102/103/108) they are converted automatically, so the tank is 8 m tall, not 108 m. Level labels now say 'm above floor'.

## Build 2026-12-08k
- Pump selection tab: 'Link to the Hydraulics tab' (curve, speed %, pumps installed feed the P&ID pumps and refresh the steady state); new pump field 'Running speed (% of rated)' used by the hydraulics solver (affinity laws). 'Take from the P&ID model' now also reads speed and running pump count.
- Closed-NRV finding; out-of-date results banner.

## Build 2026-12-08l
- New spring-loaded pressure relief valve symbol (PRV, between check valve and isolation valve, branch off a tee). Transient cases only: opens from its set pressure (default 95% of the lowest pipe rating) to full lift at +10%. Switch it on/off in the Mitigation tab; the steady state ignores it.
- Mitigation and NPSH are now their own tabs (removed from Hydraulics and Pump selection).
- Pumps in operation chips (1 pump / all pumps) on the Hydraulics and Mitigation tabs.
- Hydraulics charts share one head (m RL) scale, show chainage labels in the equal-spacing view, and draw the pump lift line.

## Build 2026-12-08n
- 'Add branch valve' on every pipe line (Item tab): tee + pressure relief / air / scour valve. Mark-up op add_branch so a zig-zag scribble on a pipe adds a relief valve.

## Build 2026-12-08o
- Symbols tab: symbol key showing each symbol next to its description; symbols also shown in the low-confidence list.

## Build 2026-12-08p
- Pump data with a shut-off head below the duty head is corrected (125% of duty head) with a CHECK note in the assumptions, so parallel pumps no longer split flow arbitrarily.

## 2026-12-09a
- New first tabs: **General instructions** (workflow, tab guide, units, symbols) and **System information** (fluid type, fluid and outside temperature, density, viscosity, head-loss method, design flow, discharge back pressure, minimum air-valve pressure, each with a source/reference). Read by hydraulics, pump selection, NPSH, mitigation, the rule checks and the AI review.
- Pump head is now calculated from the discharge back pressure (System information, "Calculate pump head") and can be written to the pump duty points.
- Alerts when steady pressure at an air valve (or on a line) is below 5 m H2O.
- Mitigation devices are no longer drawn: **Add mitigation** (P&ID and isometric tabs) places, sizes and checks the spring-loaded relief valve, anti-surge air valve and bladder vessel after the surge analysis. New symbols from the sketches. **Remove mitigation** takes them out.
- Hazen-Williams option for the steady state; pressure KPIs in m H2O.

## 2026-12-09b
- NPSH tab: basis calculation imported from NPSH_Power_Wavespeed_calc_A.xlsx (NPSHa for max and min flow, pump absorbed power, HDPE wave speed), with an import button for the same workbook layout and a side-by-side comparison with the tool's own method. Review notes list where the two differ.
- Surge wave speed now includes the Poisson term (1 - v^2), as in the workbook.

## Build 2026-12-09c
- Delete / Backspace removes the selected item or line on the P&ID and isometric (Ctrl+Z restores). In-line items leave the pipe continuous; branch devices close up their tee.
- "Insert on a pipe" buttons on the P&ID tab: pick Relief valve, Anti-surge AV or Bladder vessel, click the pipe, enter the data, OK. The device is installed vertically above the pipe like an air valve, joins the model, appears on the isometric, and the surge events are re-run. Esc cancels.
- Manually inserted devices are kept when "Add mitigation" is run (automatic placement only replaces its own devices).

## Build 2026-12-09d
- Mitigation is never placed automatically. "Add mitigation" shows the surge results and a choice of device; pick one, click the pipe on the P&ID, enter the data.
- Pump Selection and Hydraulics now use one design flow (System information). "Fill from the P&ID model" sets the pump duty to meet it and fits the system curve through that point; a flow-check line on the Pump tab compares design flow, pump-tab flow and Hydraulics flow.
- New animated diagrams with play buttons (js/anim.js): air valve operation (Hydraulics tab, real run data: upstream / at-valve / downstream pressure, air volume, float and water level); suction diagram (NPSH tab: tank level, hydraulic grade line, NPSHa vs NPSHr, pump start-up and tank drawdown); selected mitigation device (Mitigation tab: pressure wave along the line, relief valve opening / air valve / bladder vessel action, with and without mitigation).
- Relief valve opening and discharge are now recorded in the surge run.

## Build 2026-12-09e
- Isometric: the anti-surge air valve now uses its own symbol (rectangle on the valve) instead of the standard air-valve triangle.
- Relief valve and bladder vessel always stand upright (vertical) on the P&ID and the isometric, even if the line had an older "down" setting.

## Build 2026-12-09f
- Mitigation tab: the three device cards are replaced by one drop-down (None / Anti-surge air valves / Spring-loaded relief valve / Bladder vessel / All devices in the model).
- The device animation now sits directly under the surge envelope on the same chainage scale, with every device drawn at its real chainage (click a device to select it). Pressing Play draws the live head along the pipe (the pressure wave forming and travelling) in the top graph, over the envelope.
- Relief valves are marked on the envelope graph.

## Build 2026-12-10a
- Sketch panel: "Start a blank sketch page (OneNote-style)" in the empty box, plus Blank page and Draw buttons in the sketch toolbar. Draw the hand sketch directly on a plain, grid or dot page (landscape, large or portrait) with pen or mouse. Colours, thin/medium/thick, eraser, Undo stroke (Ctrl+Z), pen pressure and palm rejection. The drawing is the sketch image, so Auto-trim, Crop and Recognise sketch work as for a pasted OneNote snip. The red Pen is kept for corrections.

## Build 2026-12-10b
- System information: new **Flow unit** (L/s or m³/h, also a selector in the header). Flows are stored in L/s; every tab, chart, table, P&ID label, Excel list and message shows and accepts the chosen unit (item fields, pump curve entry and the NPSH basis included).
- System information: **pipe and valve defaults**: default DN, material and PN (the same defaults as the Data tab; every line without its own value uses them in Hydraulics, Pump selection, NPSH, Spools and Mitigation), valve sizing rules (isolation, check, control: same as the line or one standard size smaller; flowmeters line size), air valve connection DN and scour valve DN. Sizes typed on an item are never overwritten. Velocity and a suggested DN are shown for the design flow, with checks SYS-DN, SYS-DN-V, SYS-MAT.
- NPSH basis: button "Use the System information pipe" sets the suction pipe ID from the default DN, material and PN. New pump-selection sections start from the defaults.
- Blank sketch page no longer shows the old P&ID: it asks whether to start a new P&ID (default) or keep the current one (symbols hidden until Recognise sketch).
- NPSH start-up: a "Why the pump cavitates at start-up" panel gives the acceleration head, the lowest NPSHa, the minimum run-up time, the suction pipe ID and the lift change that remove the problem.

## Build 2026-12-10c
- System information defaults now drive the P&ID. Changing the default DN, material, PN, installation or design temperature (on System information or the Data tab) asks whether every line should follow it (recommended) or keep its own value. Lines follow by holding no value of their own.
- A line that holds a value different from the default is flagged: `*` and an orange label on the P&ID (with a note), a "Differs from the System information default" message and "Use the default" link on the Item tab fields, a list with reset buttons on System information, an Excel column, and an info check. Typing the default value on a line makes it follow the default again.

## Build 2026-12-10d
- Valves now follow the System information sizing rules (same as the line, or one size smaller) unless a size was typed on the item (flagged as an override, with "Use the rule" on the Item tab and "Make them follow the rules" on System information). Valves that previously held a size of their own now follow the rule.


## Build 10e (2026-12-10e): control valves, Valve sizing tab

* P&ID: Insert on a pipe now has Pressure reducing, Pressure sustaining and Flow control valves (in line, with make/series, DN and set point). Distinct R, S, F marks on the symbol; same symbol on the isometric.
* New Valve sizing tab: sizing at the model duty (IEC 60534 liquid equation, equal-percentage curve), DN table, swap/interchange comparison (Bermad series against Rotork-type actuated bodies, face-to-face change, rating, minimum drop, fail-safe, power), cross-section animation with gauges and cavitation bubbles, system-impact charts (flow, pressures, drop, pump head and power), logic tests (fails open, closes, pump trip backflow, vacuum, surge) and a suitability review of every isolation, check and control valve.
* Hydraulics: control valves with a set point now regulate in the steady solver (reducing holds downstream, sustaining holds upstream, flow control limits flow). In the surge model a regulating valve is held at its steady setting.
* Catalogue values are indicative (Bermad 730 body data from a distributor submittal used for the 700 series; actuated bodies Kv = c x DN^2). Confirm with the manufacturer. Rotork makes actuators and control loops, not self-acting hydraulic valves.

## Build 10f (2026-12-10f)

* Valve sizing tab: surge event section (pump shutdown, valve closure, check slam, start-up) with the pressure wave along the pipeline, the valve cross-section reacting to live pressures, flow reversal, overpressure and vacuum alarms, and pressure and flow traces.
* Redrawn Bermad (pilot, strainer, needle valve, diaphragm, spring, plug, seat) and Rotork-type (handwheel, gearbox, position dial, motor, terminals, PID controller and pressure transmitter loop) cross-sections with pressure-coloured water.
* Recommended make and DN for the duty, with reasons and a fit score; the user still chooses.
* The active valve row is outlined in blue instead of filled white.

## Build 10g (2026-12-10g)

* Valve cross-section redrawn with the real flow pathway: inlet chamber, seat, outlet chamber, and the pilot circuit (strainer, needle valves, pilot, control chamber, sense/drain lines) numbered as in the Bermad drawing, with moving water in every path. Rotork-type drawing shows converging streamlines through the V-notch, the pressure transmitter, PID controller and the 4-20 mA signal.
* New 3D model (three.js, vendored as three.min.js) under the animation and under the surge event: see-through body, moving plug / ball / disc, pilot or actuator and control loop, animated water, pressure-coloured pipes and a travelling pressure wave, red body on alarm. Drag for a full 360 degree turn in both directions, wheel to zoom, Spin 360, Top view, Reset.
* Isometric check view: Spin 360 button, and the tilt can now go below horizontal (-90 to 90 degrees) as well as to plan view.

## Build 10h (2026-12-10h)

* Control valves: On failure (fail open, fail closed, stay in last position) and Fail stroke time, set in the Item panel, the insert dialog and the Valve sizing tab. The surge model moves the valve to its fail position when a pump trip or check slam starts. "Compare fail open / closed / last" runs the same event three times and recommends the gentlest.
* Surge summary says where reverse water goes (back to the pump, a check valve or the tank) and explains negative pressure.
* The 3D model now sits on the right of the page beside the long section and the cross-section. The pipe wave is shown as pressure-coloured pipe segments instead of rings.
* The control valve location is marked on the surge long section, the Hydraulics animated profile and the Mitigation envelope.

## Build 2026-12-10i
- Valve sizing: optional "slam shut against slow actuator closure" comparison. Runs the surge event with the valve staying open and with closing times you list (default 0.3, 5, 15, 40 s); table of highest/lowest pressure, peak reverse flow, time reversed, plus overlay charts and a plain-language reading.
- 3D valve model is now the main picture: numbered call-outs on the model with a legend underneath (Bermad diaphragm valve, actuated globe, ball/butterfly with actuator, gearbox, PID controller, transmitter), bolts on flanges/bonnet, taller canvas. The 2D schematic has its own legend.

## Build 2026-12-10j
- Valve sizing 2D is now an engineering section drawing: sheet frame and title block, hatched cast metal in section, flanges with bolts, centreline, dimension lines (DN, face to face), numbered balloons, pressure-coloured water. Bermad diaphragm valve, actuated globe, ball and butterfly each have their own section.
- Parts list under the drawing (number, name, what it does) shared by the 2D drawing and the 3D model.
- 3D model rebuilt: cut-away is the default so the butterfly disc / ball / plug is visible; Exploded parts button pulls every component apart; more components (seat, stem bearing and gland, mounting flange, gearbox, motor, handwheel, terminal box, controller, transmitter, bolts, gaskets).

## Build 2026-12-10k
- Pump selection: new 3D pump station on the right of the curve. It shows every installed pump (1 to 6) as an end-suction pump with motor, coupling guard, bearing housing, volute casing, impeller and suction/discharge valves, on common suction and discharge headers. The pumps running (the Pumps running slider and the Play ramp) spin their impellers and carry water through the suction pipe, impeller and riser; the rest stand by. Exploded parts, see-through casing, water flow, spin 360, top view, reset view, numbered parts list.
- Valve sizing: the 3D column no longer overlaps the 2D view (columns are contained, 3D framed to fit).

## Build 2026-12-10l
- Pump selection follows the P&ID: the number of pumps installed is the number of pumps drawn (one in the example); the other counts are greyed out in the lists. Draw more pumps on the P&ID and they are added.
- "Pumps running" is now a drop-down: 1 pump, 1 & 2 pumps, 1, 2 & 3 pumps, and so on up to the pumps drawn.
- The 3D view is now called Pump station and runs from the suction tank to the flow meter: tank, flexible joint, main suction valve, strainer, suction header, each pump with its valves and non-return valve, discharge header, pressure transmitter and gauge, air valve (when drawn), flow meter and delivery valve. Numbered parts list extended to match.

## Build 2026-12-10m
- Pump station 3D is now generated from the P&ID: every element sits where the P&ID / isometric layout puts it, in the same order and line sizes (pumps, check valves, isolation and scour valves, flow meter, control valve, tees, air valve, tank, terminal and so on). The numbered legend is the P&ID item list (ID, type, DN). It rebuilds whenever the P&ID changes.
- Swing-check valves show the flap opening as the pump(s) upstream run and closing when they stop (the readout shows open %). See-through shows the flap inside the body.
- "Zoom to" list jumps the camera to any item; Exploded pumps pulls each pump apart.
- Pump tab layout tidied: fields in rows, the station view under the pipework, the system and pump curve chart beside the efficiency chart.

## Build 2026-12-10n
- New "Pump changeover demo" in the Pump selection tab: pump 1 starts, pump 2 joins, pump 2 stops and the system returns to pump 1. A 3D model runs from the suction tank to the flow meter (suction valves, pumps with spinning impellers, swing check valves whose flaps open and shut, discharge valves, header, flow meter). Pipe colour shows pressure.
- Plain-English explanation: a check valve is a one-way door that opens only when the pump behind it pushes harder than the pipe pushes back. Two bars (what the pump can push, what the pipe pushes back with) and a sentence that follows the numbers at each moment, for example why pump 2's door stays shut until it reaches about 72% speed.
- Strip chart of pipe pressure, the gauge at the pump outlet and the flows against time, with the moments the check valve opens and shuts marked.
- Controls: Play / Pause / Restart, a scrubber, stage buttons, slow / normal / fast, repeat. With more than two pumps on the P&ID a list picks the changeover (1 to 2, 2 to 3 and so on). With one pump on the P&ID a second pump is shown as demo only.
- The older numbered changeover steps under the pump curves were reworded to the same simple explanation.

## Build 2026-12-10o
- Two new tank symbols from your sketch: the **storage tank** (upright cylinder with a water squiggle) and the **turkey's nest** (open-top trapezoid, lined earth storage). Both are the same Tank element underneath, so levels, volumes, hydraulics, pump suction and surge all work for either.
- Symbol key lists both; Add by hand has both; the Item panel has a Tank type field. The AI is told to read the cylinder as a storage tank and the open trapezoid as a turkey's nest.
- P&ID, isometric (with the animated water level) and the 3D pump station draw the chosen kind (the nest is a sloped-sided open pond).

## Build 10p – Diagram logic tab and tab order
- New **Diagram logic** tab: a steady-state flow regime review. Finds every route from each pump to each tank / turkey's nest / delivery point, checks the pump can drive it (pump curve vs static + friction + minor losses, pressure sustaining hold level, flow control cap), flags run-out, deadhead pressure, bore yield, missing check/isolation valves, starved branches at diversion tees and chokes. Spells out the logic in numbered steps (make-before-break switching) and asks questions it cannot know; answers are saved with the project.
- Tabs are now in working order: System information, P&ID, Isometric check view, Diagram logic, Pump selection, NPSH, Hydraulics, Valve sizing, Mitigation, Spool drawings, General instructions (moved to the end).

## Build 10q – Recognise fix
- "The AI reply was cut off or malformed" no longer stops recognition: a cut-off reply is repaired (kept up to the last complete item), a compact-JSON retry is made if repair is impossible, and API max tokens raised to 16000. A warning shows when part of the sketch may be missing.

## Build 10r – Isometric 3D, layout fixes, move handles, logic 3D
- **Isometric check view** is now a real 3D model built from the same layout as the sketch / P&ID (the same engine as the pump station): drag to turn a full 360 degrees with glide, right-drag or Shift-drag to pan, wheel to zoom, double-click to reset, Plan / Front / Side / Underside / Reset buttons. "Isometric drawing (2D)" still gives the flat drawing for print and SVG; "3D model" returns.
- Colours: isolation valves light green, control valves light orange, bore pumps light brown. The turkey's nest is an earth dam (embankment, lined inside, water on the floor).
- P&ID: control valves keep their actuator on top (never upside down); every valve, check valve, pump and instrument gets at least 30 units of straight pipe before any corner (nothing sits on a bend); pump trains (pump, check valve, isolation valve) are spaced identically on every bore.
- P&ID moving: select an item and use the four blue arrow handles on the drawing (click = 10, Shift-click = 50, hold to repeat) or the arrow keys; dragging has a lower threshold, bigger grab area, 10-unit snap, Shift locks to one axis.
- Diagram logic: new section 3 with a 3D view of every option (pumps running, route lit, valves OPEN green / CLOSED red, other pipes greyed).

## Build 10s – bore pumps, rectangular turkey's nest, pan, direction control
- Bore / submersible pumps are drawn as a bore pump in all 3D views: headworks plate, discharge elbow, rising main inside the casing, stacked bowls and the motor at the bottom (light brown). Other pumps stay horizontal centrifugal.
- Turkey's nest is a rectangular earth dam (sloped embankment, liner, water). The isometric and Diagram-logic 3D views have a white background.
- Every 3D view (isometric, Diagram logic, pump station, changeover demo, valve model) can be slid left / right / up / down: arrow buttons, "Move view" then drag, Shift-drag or right-drag, or a sideways trackpad swipe. Left-drag still turns the model through 360 degrees.
- P&ID: new "Symbol direction" control in the Item tab (Auto, right, down, left, up, Rotate 90) so the designer can fix any valve, pump or instrument drawn the wrong way round. Pump trains are only evenly spaced while the items really are in line with the pump (a valve on the riser stays on the riser). Blue move arrows removed; arrow keys still nudge the selected item.

## Build 10t - connected tabs
- **Hydraulics section from the P&ID**: Select section on the P&ID tab, then "Show in Hydraulics". The whole system is still solved (so boundary conditions are right); the Hydraulics tab shows only the picked section (profile, charts, tables, findings). Blue halo on the P&ID marks it. "Show the whole system" resets.
- **Pump selection is linked to System information, the P&ID and Hydraulics (on by default)**: pumps are grouped by destination, pipework/levels/design flow are read from the P&ID, the curves are labelled with the P&ID pump tags, and the curve/speed/pumps running are sent to the Hydraulics tab automatically. A supplier/library curve is kept and sent to the P&ID pumps.
- **Changeover demo** now runs on the same 3D pump station as the P&ID (the group's real pumps, check valves, tank).

## Build 10u
- Pump selection: pumps grouped by the tank they feed (all bores to one tank = one group); the design flow is shared out by pump, so one bore with a 10 L/s duty shows 10 L/s, not the whole 30 L/s.
- Hydraulics: pump duties sync from System information before every run; closed check valves are labelled on the profile (a closed NRV is not a pump lift); "Pressure check points" form (pick pipe and distance, or one on every pipe).
- P&ID: new "Hydraulics sections" button. Click pipe lines (Shift+click = a whole run); picked lines turn blue; "Show in Hydraulics" opens the tab.
- Changeover demo: simple schematic (pump, check valve OPEN/SHUT, flow) with the 3D model and chart folded away.

## Build 10v
- Diagram logic: every pump combination on every route variant is listed (bores can run together, other pumps run alone); the 3D view is replaced by a P&ID check with a pathway dropdown: green = open/running, light red = closed/stopped, brown = missing items to add (by-pass to a second tank, valves, check valves, pressure sustaining valve). Route text contrast fixed.
- Pump selection: 3D station replaced by an installation detail of the pump type; changeover demo replaced by a pipeline performance profile (head along the pipe for each number of pumps); recommendation section for steady state and transient (runs start-up, power failure, check-valve slam for the pumps shown).
- Hydraulics: P&ID copy with warning/error markers; tank level and back pressure per tank before the run; pumps shown as groups (bores, P-104, P-105) with a changeover option; hour glass while solving.

## Build 10w
- Hydraulics: the System profile chart (nodes, pump lift, utilisation and velocity strips) is now the animated chart. Play / Restart / Speed / time slider build the max and min surge envelopes with a black "head right now" line. The separate "Animated surge profile" chart is removed.
- Fixed the gap in the min (and max) surge grade line at check valves and pumps: the envelope is now one continuous line, so the vertical step between the two sides shows (NRV closed: pump side low, pipe side held by the tank). Static chart labels the step.

## Build 10x
- P&ID: new "Accept changes" button (turns blue when the drawing changed): re-reads sizes and data, refreshes Pump selection and re-runs the steady state so every tab uses the current P&ID.
- P&ID: "Apply corrections" can now insert an in-line item (isolation valve, check valve, control valve, flowmeter) drawn in a pipe (new op add_inline). "Isolation valve" and "Check valve" added to Insert on a pipe (no AI needed).
- P&ID: "Valve / pump states": click a valve to open or close it, a pump to switch it on or off. Closed valves are cut out of the Hydraulics steady-state solution; pump state is shared with Hydraulics.
- P&ID: line labels with a * (value differs from the System information default) are now blue, not red-orange. Red now means an actual finding.
- Pump selection: "Cross-check against the Hydraulics tab" compares the system-curve duty flow with the network solver and lists the reasons if they differ, with a button to push the pump curve to the P&ID pumps.
- Diagram logic: each pathway shows flow, pressure (% of rating), minimum pressure and velocity from the network solver; the pathway P&ID now zooms with the wheel, drag pans, +/- / Fit.
- Hydraulics: "Balance pumps to the design flow" finds the speed (or throttling) that gives each running bore pump the same flow, and can apply it.
- Hydraulics profile: dashed connectors with labels show the head each side of a check valve / pump / valve while the envelope animates.

## Build 10y
- New tab **Bentley calibration**: add screenshots of the WaterGEMS / HAMMER input and output (the AI reads values into the table; or type them), match each value to this model (pump flow / head, pipe flow / velocity / head loss, node pressure / HGL, surge max / min), see difference, % and PASS / CHECK, a summary, calibration suggestions (roughness, pump curve, wave speed, inertia) and an Excel report.
- New tab **Water balance**: extended-period simulation of every tank and pump group using the network-solver flow of each pathway. Rules per tank: call level, stop / divert level, high alarm (inlet valve starts to close), inlet closed level, draw-off, minimum. Bores feed the primary tank, divert to the secondary when it is at its stop level, transfer pumps run only when the bores are off. Level chart with a play cursor, pump strips, buffer to alarm and time to alarm / full, summary and event log.
- Isometric check view: the 2D drawing now has the same handedness and default view as the 3D model (south toward the viewer, 45 degrees, 28 degrees tilt).
- 3D view: **Play** button runs the water balance in the model: pumps start and stop, tank water rises and falls, with a clock and levels.

## Build 10z
- P&ID: the Mark up button now opens a symbol menu (valves, PRV / PSV / FCV, air valve, relief valve, scour valve, pump, surge vessel, flowmeter). Pick one, click the pipe where it goes (repeat for more, Esc stops), then press Accept changes. Pen markup is still available from the same menu.
- Lists tab: new "Open / closed, on / off" list. Valves open / closed and pumps on / off with one click, plus the status of every pipeline (flowing, no flow, isolated). The Item tab has the same state button for the selected valve or pump.

## Build 11a
- Mark up menu: added Storage tank, Turkey's nest (click an empty spot), Bend, T-piece and Pipeline (click the upstream then the downstream item; Esc stops). The menu now fits the screen height.
- Connection confirmations: every added or joined item reports whether it is connected (which lines in and out) or NOT connected. Removing an item or a line reports what was rejoined or left detached. Shown in the Connections box (bottom left of the P&ID tab).
- Bends and T-pieces are now visible, draggable elements on the P&ID (dashed handle ring); bends were previously invisible so could not be grabbed.
- Hydraulics: the P&ID copy is replaced by a link to the P&ID tab. The Results by line table is replaced by a zoomable P&ID showing flow, velocity and operating pressure (plus surge envelope after a transient run) on each line, colour coded green / amber / red (out of range). The table stays under a collapsed heading.

## Build 11b
- Diagram logic: the pathway drawing is now the 2D isometric layout (same as the Isometric check view) instead of the P&ID drawing.
- Green = open / running, light red = closed / stopped, brown = missing, now with a tick (✓) or cross (✕) badge on each valve and pump. Water-path lines animate.
- Every active line carries a label with flow, velocity, pressure (kPa start → end) and head (m), coloured green / amber / red against the acceptable ranges. Values come from the same network solver as the Hydraulics tab, for that pathway's pumps and closed valves.
- Play scenarios button steps through every pathway (Slow / Normal / Fast); Pause stops it. Zoom is kept between scenarios.

## Build 11c
- Zoom fixed on the Diagram logic drawing and the new Hydraulics results diagram (a CSS rule was overriding the zoom width): mouse wheel and the +/-/Fit buttons now work.
- Play flow (isometric): each pump now sends its own water front down its own pipe; a downstream pipe is wetted when the earliest upstream front arrives, so P-102 and P-103 no longer wait for P-101's water. Pumps start in order, a fixed gap apart.
- Diagram logic: new "Start-up sequence" mode (next to "All scenarios"): Step 1 first bore pump starts (idle pump check valves stay closed and hold the line pressure), Step 2 next pump starts and its check valve opens to join, Step 3 and so on, then the changeover step (normally-closed by-pass valve opens, duty valves close) with an editable trigger pressure (default 3 m). Each step shows check valves OPEN/CLOSED from the solver flow, the pressure sustaining valve's upstream head against its set point, flows, velocities, pressure and head on the 2D isometric. Play steps through it.

## Build 11d
- Water balance: new "Animation" panel (2D isometric) that follows the time cursor and Play. Pumps show RUN / OFF, valves on the active route show OPEN (green), the tank inlet control valve shows THROTTLING n% then CLOSED as the tank passes its high alarm, the by-pass route opens when the primary tank reaches its stop / divert level, and each tank's water level, volume (m3) and % fill is drawn live. Line labels show flow, velocity and pressure for the active route.
- Rotate slider, Spin 360 and Reset view on the Diagram logic 2D drawing and the water-balance animation (wheel zoom and drag pan as before).
- Diagram logic: new "Manual: switch pumps and valves" mode. Click a pump button (or the pump / any isolation, control or scour valve on the drawing) to switch it ON / OFF or OPEN / CLOSED, then press Run simulation for the flows, velocities, pressures and heads. States live in this view only and do not change the P&ID.

## Build 11e
- Every flow/velocity/pressure label now says why it is amber or red (a "reason" row). Scenario views no longer compare part-load flows with the line's design flow.
- T-pieces, bends and control valves are nodes with readouts (pressure kPa and head, flows, velocities, up/down-stream and drop for control valves) on Diagram logic, manual mode, the Water balance animation and the Hydraulics results diagram.
- Hydraulics: new "Control valves: upstream, downstream and flow" table.
- Water balance: 3D model of the plant (tanks and turkey's nests fill, pipes show flow only on active lines) and a live used/spare capacity panel with net inflow and time to the high-alarm level.
- New rule PARALLEL-LINES flags two lines joining the same pair of items (flow splits, so each shows a lower velocity).
- The watermark is hidden on screen; it is still in SVG downloads and print.

## Build 11f (2027-01-01a)
- 360° rotation is now by mouse on every 2D isometric view (Diagram logic, manual mode, Water balance): drag to turn (yaw and pitch, as in the 3D view), wheel to zoom, Shift+drag or "Move view" to pan. The rotate slider is gone.
- Water balance: each tank / turkey's nest has its own 3D model that fills and empties with the time cursor (level, volume, used and spare capacity, control-level rings, inflow stream). The level chart is now a collapsible section.
- Water balance: the 3D plant model shows every isolation and control valve as a lever (in line = open, across the pipe = closed; green / amber / red) that turns during a changeover; the 2D animation shows OPENING / CLOSING percentages and a "Valve and pump operations" panel lists every valve and pump state and the last changeover. The event log now lists the valves closing and opening at each diversion.
- New rule BACKFLOW-IV and a one-click "Insert IV between TE-xxx and NRV-xxx" on the Water balance tab, for a check valve fed straight from a tee.
- Rule PARALLEL-LINES now also catches two lines joining the same two items when one is drawn the other way (shown as reverse flow, each carrying half the flow).
- Fix: the turkey's nest water is now drawn in the 2D animation (it was missing, so nests looked empty).

## Build 11g (2027-01-01b)
- System information: new "System design progress" chart. Nine stages (P&ID, System information, Isometric, Diagram logic, Pump selection, NPSH, Valve sizing, Hydraulics, Mitigation) each scored from the model itself, with the top issues linked to the item, a "Run all checks" button and a written review of the stage order and labels.
- New System Review tab (after Mitigation): runs every stage (steady state and the surge cases), then gives a summary outcome of Accepted, Update with Comments or Rejected, a prioritised recommendation list, optional AI commentary, and a printable / downloadable report. The review is flagged stale when the model changes.
- Every item tag (P-101, L-012, TE-103 ...) inside a warning or result on Diagram logic, Pump selection, NPSH, Valve sizing, Hydraulics, Mitigation, Spool drawings, Calibration, System information and System Review is now a link: click it to open that item in the Item tab and amend it.
- Pump selection: new "Pump curve check" banner. It compares the P&ID pump duty, the design calculation and the curve on the tab, flags a curve that is too short, efficiency entered as a fraction, a pump that cannot lift the static head, and a pump whose head is short of what the system needs, with two buttons: set the P&ID pump duty from the design calculation (keeps a supplier curve) or rebuild a generic curve from it.
