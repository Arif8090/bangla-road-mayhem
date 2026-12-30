# মামার রাস্তা · Mamar Rasta BD

A realistic 3D open-world **Bangladesh battery auto-rickshaw (easybike) driving simulator**
for mobile + desktop browsers. Explore a dense Dhaka-inspired city — crowded bazaars,
tea stalls, overhead wires, lethal red-underglow buses & trucks, battery charging
stations, nitro "টান", horn, sound bomb (শব্দবোমা), missions, garage customization,
upgrades, daily tasks and a Bengali news-style game-over screen (দৈনিক যানজট).

> Original implementation & procedural assets created for this project. The layout is
> inspired by the reference gameplay presentation (HUD, minimap, touch controls,
> rear-follow camera) without copying any proprietary code, logos or artwork.

## Play

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

Production build (static, deploy anywhere / install as PWA):

```bash
pnpm run build    # outputs dist/
pnpm preview      # serve the production build locally
```

Serve `dist/` with any static host (`python3 -m http.server 4173 -d dist`, Netlify,
Vercel, GitHub Pages…). On Android Chrome the PWA is installable ("Add to Home screen")
and works offline after the first visit (service worker in `public/sw.js`).

## Controls

| Action | Touch (on-screen) | Keyboard | Gamepad |
|---|---|---|---|
| Accelerate | চালান (green) | W / ↑ | RT |
| Brake / Reverse | ব্রেক (red) | S / ↓ | LT |
| Steer | বামে / ডানে | A D / ← → | Left stick |
| Nitro "টান" | ⚡ টান (hold) | Shift | A |
| Horn | হর্ন | H / Space | B |
| Sound bomb | শব্দবোমা | B | X |
| Camera | 📷 | C | Y |
| Look back | ↺ (hold) | V (hold) | — |
| Pause / Map | ⏸ / tap minimap | P / Esc | Start |

Drag on the 3D view to orbit the camera in Free-Camera mode (C) and in the Garage
(scroll/pinch to zoom).

## Gameplay

- **জাতীয় ক্ষতি (National Damage)** — ram cars, CNGs & bikes for cash + score combos;
  hit a red-underglow **bus/truck and the run ends** (newspaper game over).
- **Battery** drains while driving (faster with nitro) — stop at a **charging
  station** (⚡ on the minimap), choose 50/80/100% in the dialog and pay per %
  (shop/garage/station rates). Below 22% the game auto-navigates you to the
  nearest station. See `docs/STREET_LIFE.md`.
- **Passengers**: waiting people on footpaths wave you down — stop, tap
  **যাত্রী নিন**, drive them to their destination on the real road graph and
  collect the fare (৳30 + ৳14/km). Trips, fares and charging history save
  across sessions, with achievements.
- **Nitro** recharges over time; upgrades in the Garage improve motor, battery,
  handling and nitro.
- **8 missions/modes**: Free Drive, Traffic Challenge, Time Trial, Delivery,
  Long Distance, Avoid Traffic, Damage Challenge, Checkpoint Race.
- **Real Dhaka (OSM) map mode** (menu toggle): 4,748 real road segments with
  graph traffic, signals, queues, congestion minimap, A* navigation with
  turn-by-turn directions, brick footpaths with curbs/ramps, street-life props
  (tea stalls, vendors, bus stops, rickshaw stands), sidewalk pedestrians with
  crossings, passenger pickups and charging stations. Details: `docs/` —
  start with `docs/DHAKA_MAP_SETUP.md` and `docs/STREET_LIFE.md`.
- **10 Dhaka districts** on a connected road grid: মতিঝিল, ধানমন্ডি, মিরপুর,
  নিউমার্কেট, সায়েদাবাদ বাস টার্মিনাল, কাওরান বাজার, পুরান ঢাকা, ফার্মগেট
  ফ্লাইওভার (drive the elevated flyover!), শাহবাগ মোড়, হাতিরঝিল (lakeside).
- Progress (money, score, customization, upgrades, settings, session) saves locally
  via IndexedDB with a localStorage fallback.

## Graphics & performance

- **WebGPU primary on desktop** (Three.js WebGPURenderer, `?webgpu=1` forces it);
  **WebGL2 fallback** on Android/mobile (some Android WebGPU surfaces present black
  frames) — `?webgl=1` forces WebGL2 anywhere. Backend shown in Settings.
- Presets Low → Ultra (pixel ratio, shadows, draw distance, NPC density),
  auto-selected from device memory/cores; LOD-style block culling, object pooling,
  instancing-friendly shared materials/geometries, adaptive DPR caps.
- Physics: **Rapier3D** rigid-body world for static city colliders with an
  analytical bicycle-model vehicle solver on top (3-wheel steering, suspension
  lean/bounce, flyover ramps).

## Tech & architecture

TypeScript + Vite + Three.js 0.188 + Rapier3D 0.21 (`@dimforge/rapier3d-compat`).
Modular `src/` layout: `core/` (Game, Renderer, SceneManager, GameLoop),
`world/` (CityBuilder, RoadSystem, ProceduralTextures, WorldManager),
`vehicle/`, `traffic/`, `pedestrians/`, `camera/`, `gameplay/`, `minimap/`,
`controls/`, `ui/`, `audio/`, `save/`, `config/`. All textures (asphalt, brick
sidewalks, painted rickshaw rear art, Bengali shop signs, facades) are generated
procedurally at runtime — no external asset downloads, instant load offline.

## Android installation

1. Deploy `dist/` to any HTTPS static host (or serve on your LAN for testing).
2. Open the URL in Chrome on Android → menu → **Install app / Add to Home screen**.
3. Launch from the home-screen icon — full-screen, offline-capable PWA.
