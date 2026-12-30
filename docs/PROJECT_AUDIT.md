# Phase 1 — Project Audit (Mamar Rasta BD v1 → v2 Geo Dhaka)

Date: 2026-12-30. Scope: existing playable game in this repository root.

## Stack found

| Area | Implementation |
|---|---|
| Language / build | TypeScript (strict), Vite 6.4.6, `pnpm` |
| Rendering | Three.js 0.188.0; `src/core/Renderer.ts` tries `three/webgpu` WebGPURenderer when a WebGPU adapter exists, falls back to WebGLRenderer WebGL2. Android uses WebGL2 (WebGPU surface presents black frames on some Android WebViews despite correct pixels). Graphics presets low→ultra in `GRAPHICS_CONFIGS`. |
| Physics | Rapier3D compat 0.21 (`@dimforge/rapier3d-compat`) world created in `VehiclePhysics.init()` with static colliders for every building/stall AABB; vehicle motion itself is an analytical 3-wheel bicycle solver (speed/steer integration, circle-vs-AABB resolution, bounds). |
| Vehicle | `AutoRickshaw` fully procedural (body materials, wheels, driver, rear Rickshaw-art canvas texture, LED modes, nitro flames); `VehicleController` merges keyboard/touch/gamepad analog into throttle/brake/steer. |
| Camera | `CameraManager`: rear/close/far/cinematic/look-back/free, smoothed follow, nitro FOV kick, rough-road vibration, garage orbit. |
| World v1 | Grid city: `CityBuilder.buildDhakaCity()` — 5×5 road grid (120 m blocks, 16 m roads), procedural buildings/shops/tea stalls/poles/wires/trees/billboards, Farmgate-style flyover, Hatirjheel lake, EV chargers, traffic signals. `WorldManager` culls block groups by draw radius and cycles signals. `RoadSystem` = grid helpers + flyover elevation + chargers. |
| Traffic v1 | `TrafficManager`/`TrafficVehicle`: lane-following on the grid axes (x/z), headway spacing vs. same-lane leaders, signal stop logic, panic/sway on horn. No pathfinding — vehicles drive straight along one axis and flip at bounds. |
| Pedestrians v1 | `PedestrianManager`: sidewalk walkers along the central grid road, sine limb swing, flee from player, mob-chase is absent in this build (dodge only). |
| Minimap | `Minimap` canvas: grid roads heading-up, traffic dots (red=lethal), chargers, mission marker. `MapManager`: full-map overlay with zoom, fixed grid rendering. |
| UI/controls | DOM HUD (`GameHUD`: জাতীয় ক্ষতি score, money, speed, battery pill, charger pill+arrow, minimap, pause/camera/look-back, হর্ন/শব্দবোমা/বামে/ডানে/ব্রেক/চালান/টান, news ticker), `MainMenu`, `PauseMenu`, `GarageUI`, `MissionsUI`, `SettingsUI`, newspaper game-over. Keyboard + `GamepadControls` (analog steer/RT/LT). Multi-touch via pointer events. |
| Audio | Web Audio synth engine hum, horns (4 unlockable), crash, nitro, charge ticks, ambience bed. |
| Save | IndexedDB (`MamarRastaBD`, store `saves`, key `main`, version 1) with localStorage fallback; versioned migration merges defaults. Stores money/score/customization/upgrades/settings/leaderboard/daily tasks/last session snapshot. |
| Gameplay | `BatterySystem`, `NitroSystem` (+sound-bomb cooldown), `ScoreManager` (damage score, combos, cash), `MissionManager` (8 modes), districts config (10 grid districts). |

## Reuse plan for v2 (no rewrites of working systems)

- **Keep intact**: renderer factory (add nothing), vehicle model/physics/camera/audio/HUD/save/garage/missions.
- **Generalise (additive)**: `VehiclePhysics` gains optional bounds override + ground-height provider + collider replacement (needed so geo chunks can stream colliders and bridges can elevate); traffic collision in `Game` switches to rotation-aware AABB (works for grid axes too); `BatterySystem` accepts any object with `findNearestCharger()` (geo chargers); `PedestrianManager` gains an optional spawn-provider hook; `Minimap`/`MapManager` gain geo render branches with congestion colours and destination picking; `MainMenu` gains a map-mode toggle fed by a new `SettingsState.mapMode`.
- **New modules** (`src/geo/`): ENU coordinate system, OSM road graph + A*/Dijkstra routing, chunked city builder (road ribbons, junction discs, sidewalks, markings, footprint buildings, land/water), `GeoWorldManager` (chunk streaming, colliders, chargers, overlays), `GeoTrafficManager` (lane graph following, car-following queues, signals, congestion metrics), `GeoPedestrian` provider use, `DebugPanel`.
- **Data**: `scripts/osm/` pipeline (Overpass fetch → processed compact JSON in `public/assets/maps/dhaka/`, chunked at 500 m). OSM data © OpenStreetMap contributors, ODbL.

## Known bottlenecks (v1)

1. Grid traffic has no routing/queues — vehicles flip direction at world bounds.
2. All city block groups are built up-front (fine at 600×600 m, impossible for real Dhaka) → geo city must chunk-stream geometry and colliders.
3. Rapier static colliders are created once for the whole grid city → geo mode needs per-chunk add/remove (analytical AABB list is the gameplay authority; Rapier world mirrors loaded chunks).
4. Minimap/full-map hardcode grid roads → geo branches needed; destination picking must invert the map transform.
5. Pedestrian spawner hardcodes grid ROAD_COORDS → needs a provider hook for geo sidewalks.
6. `VehiclePhysics` bounds/ground height hardcode the grid + flyover → provider/override hooks.
7. Mobile FPS ~25 in the in-app WebView at High preset (draw-call heavy merged-less building windows in grid city) → geo builder merges geometry per chunk/material and caps pixel ratio by preset.

## Geo coordinates decision

Local ENU tangent plane about a documented origin (bbox centre, lat 23.745, lon 90.410,
R = 6,371,008.8 m): `x = (lon−lon0)·cos(lat0)·R·π/180`, `z = −(lat−lat0)·R·π/180`.
North = −Z matches the existing yaw convention (`yaw=0` faces −Z). Python pipeline and
TypeScript share the identical formula; `scripts/osm/validate_geo.py` checks ENU
distances against haversine on real OSM node pairs.
