# Chimera Life

An interactive Conway's Game of Life web game with a **tri-strain genetics & Chimera fusion** twist, catalyst fields, generative Web Audio, a live Sandbox, and a 5-level tactical Campaign.

## Features
- **Tri-Strain Inheritance:** Cells carry **Cyan**, **Amber**, or **Violet** genomes (`B3/S23`), inheriting the majority neighbor strain on birth.
- **Chimera Fusion:** Births triggered by all three strains (or catalyzed by existing Chimeras + base strains) spawn radiant golden-white **Chimera** cells that persist for 5 generations before decaying into the rarest nearby strain to preserve biodiversity.
- **Catalyst Fields:** **Nutrient Wells** expand survival to `1–4` neighbors inside their emerald aura; **Void Walls** block all life and channel ships through gates.
- **Two Modes:**
  - **Sandbox:** Live converging gliders showcase, paint/erase, pattern stamps (`Glider`, `LWSS Ship`, `Chimera Triad`, `Tri-Glider`, `R-Pentomino`, `Pulsar`, `Gosper Gun`), catalysts, random soup, rule presets (`Chimera`, `Classic Life`, `HighLife`, `Day & Night`), and toroidal wrap toggle.
  - **Campaign (5 Puzzles):** Design patterns inside the **Launch Zone** within your **Bio-Ink** budget, press Play to ignite standard and golden **Chimera Beacons**, and iterate quickly with **Edit Blueprint**.
- **Generative Web Audio:** D-minor/F-major pentatonic chimes mapped to cell position, strain, Chimera fusions, and beacon ignitions.

## Controls
- **Left-Click / Drag:** Paint cells or stamp patterns
- **Right-Click / Drag:** Erase
- **`Space`:** Play / Pause
- **`.` / `→`:** Step 1 generation
- **`R`:** Rotate stamp 90°
- **`1`–`4`:** Select strain (Cyan / Amber / Violet / Cycle)
- **`M`:** Mute / Unmute audio
- **`Backspace`:** Reset / Edit Blueprint
- **`?`:** Rules & shortcuts

## Run Locally
Zero dependencies — open `index.html` directly in any modern browser, or serve locally:

```bash
python -m http.server 8765
```

## Verify
```bash
node tests/verify.mjs
```
