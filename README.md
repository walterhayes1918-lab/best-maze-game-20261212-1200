# THE MAZE REMEMBERS

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/walterhayes1918-lab/best-maze-game-20261212-1200/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/walterhayes1918-lab/best-maze-game-20261212-1200/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

**Escape the maze — but it learns your route, and seals the corridors you love most.**

Every tile you step on heats up and glows. On a fixed cadence the maze
studies your footprint heat map, warns you for 3 steps (the doomed corridor
cracks red), then permanently seals your most-walked corridor with thorns —
choosing, among your hottest tiles, the one whose loss forces the longest
detour. It never creates a dead game: every seal is BFS-checked so all
remaining shards and the exit stay reachable. Your counterplay is the game:
walk fake routes to teach it lies, spread your heat thin, or spend a
limited **Forget** to wipe its memory at a step cost.

## How to play

- **Goal:** collect 3 memory shards ◆ to unlock the golden exit door, then escape. 3 levels, mazes grow (15×11 → 19×13 → 23×15) and the maze learns faster (every 14 → 11 → 9 steps).
- **Move:** arrow keys / WASD, click a neighbouring tile, or swipe.
- **SPACE — Forget** (2 per level): clears all footprint heat and cancels the current cracking warning, costs +5 steps.
- **R** restart · **M** mute.
- Finish all 3 levels for a rating (S/A/B/C) based on total steps. Fewer steps = it learned less about you.

## Run locally

The game is a single self-contained HTML file with zero external assets —
it plays offline.

```sh
# any static server works, e.g.
python3 -m http.server 8000
# then open http://localhost:8000/game/
```

Add `?seed=N` for a reproducible maze. Frozen states for screenshots:
`?seed=7&shot=title|play|warn|win` (driven by a scripted bot through the
real movement rules, then frozen).

## Screenshots

| | |
|---|---|
| ![Title](screenshots/01-title.jpg) | ![Footprints heating up](screenshots/02-play.jpg) |
| ![A corridor cracks while thorns seal another](screenshots/03-warn.jpg) | ![Escape rating](screenshots/04-win.jpg) |

## Does the mechanism actually matter? (ablation)

`node ablation.mjs` runs a greedy BFS bot over 200 seeds × 3 levels with
the learning rule on and off:

- Learning **off**: 100% wins, 158.9 avg steps, 0 seals.
- Learning **on**: 100% wins, 163.8 avg steps (+3.0%), 4.33 corridors sealed per run.
- Learning on + bot spends Forget charges when the cracking tile blocks its route: 162.7 avg steps, 3.94 seals.

Same mazes, same bot — the only difference is the maze remembering. It
measurably reroutes play while the BFS fairness check keeps every run
winnable.

## Tech

- `game/index.html` — the whole game: seeded procedural mazes (recursive
  backtracker + loop carving), heat-map learning with detour-maximising
  seal choice, canvas rendering (glassmorphism HUD, glowing footprints,
  cracking warnings, thorn walls, particles), synthesised WebAudio SFX.
  No dependencies, no network, no audio files.
- `main.ts` — make.fun entry point: copies `game/` + `screenshots/` to the
  output directory and builds `dossier.json` via `vendor/makefun-game.ts`.
- `ablation.mjs` — headless mechanism ablation (same rules, independent
  implementation).

Rating thresholds (total steps across all 3 levels, Forget costs included):
**S** ≤ 150 · **A** ≤ 185 · **B** ≤ 240 · **C** above that. A greedy
shortest-path bot averages ~164 steps, so S demands genuinely misleading
the maze — not just walking efficiently.
