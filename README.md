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
| `data.js` | Symbol types, questions, WA defaults, materials/salinity table, vendors. **Edit this to tune the tool.** |
| `model.js` | Model, rule checks, missing-data finder, lists + Excel (SheetJS) |
| `layout.js` | Layout engine: follows the sketch, routes pipes, enforces the bend / in-line rules |
| `render.js` | Layouts, P&ID SVG, isometric SVG, sketch overlay |
| `ai.js` | AI adapter (Claude artifact or API key) and prompts |
| `app.js` | UI |
| `legend.js` | Your starter symbol legend (image) |

All defaults are starter values for the responsible engineer to verify. Outputs are DRAFT until issued for review.

## Drawing rules enforced by the layout engine
1. Valves, instruments and pumps are in-line with the pipe that links them.
2. No valve or instrument sits on a bend (any turn is kept clear of the symbol).
3. Fewest possible bends on every pipe.
4. Never more bends than the hand sketch (bend symbols + diagonal pipes). Rules are checked live in the Checks tab.
