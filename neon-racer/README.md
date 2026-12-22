# NEON RACER 🏎️

Endless highway racer — collect coins, dodge traffic, crash and it's over.

Pure vanilla JS + Canvas + Web Audio API. **No assets, no dependencies.**

## Files

| File | Purpose |
|---|---|
| `index.html` | Page shell: canvas, HUD, menus, overlays |
| `style.css` | Neon UI styling |
| `audio.js` | `Sound` object — synthesized SFX + engine drone |
| `game.js` | Game engine: road, traffic AI, coins, difficulty curve |
| `README.md` | This file |

## Run

Double-click `index.html`, or serve the folder:

```bash
python -m http.server 8000     # then open http://localhost:8000
```

## Controls

| Action | Keys |
|---|---|
| Steer | `← →` or `A` `D` |
| Pause | `P` / `Esc` |
| Mute | `M` |
| Start / restart | `Enter` or button |
| Mobile | drag left / right anywhere on the road |

## Rules & progression (the spec)

- 🪙 **Coin = +50 score** (near-miss traffic = +25)
- 💥 **Crash = game over** (one hit, no lives)
- ⚡ **Every 400 m travelled:**
  - **MAX SPEED +10%** → your car's top speed grows `base × (1 + 0.10 × boosts)`
  - **DANGER +5%** → traffic spawns `5%` more often (and starts blocking 2 lanes at higher levels)

So the game gets faster *and* harder in lockstep — speed caps out, but traffic density keeps climbing.

## Tuning

All in `game.js → CFG`:

```js
baseSpeed: 300,     // reference top speed (px/s)
milestone: 400,     // metres between boosts
speedStep: 0.10,    // +10% max speed
diffStep: 0.05,     // +5% difficulty
coinValue: 50
```

High score is stored in `localStorage` under `neonRacerBest`.
