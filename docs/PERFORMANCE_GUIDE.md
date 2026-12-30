# Performance Guide (v2)

Measured in the in-app Android WebView (the harshest target we test on):

| Mode | FPS | Frame | Notes |
|---|---|---|---|
| Grid city (High preset) | ~40 | — | v1 regression-checked after v2 changes |
| Geo Dhaka spawn area (High) | 33–49 | physics 1.5 ms, traffic 1.8 ms | debug panel readings |
| Geo Dhaka, menu backdrop | ~35 | — | 22 traffic units, 9 chunks |

## Budgets & controls

- **Graphics presets** (Settings): Low/Medium/High/Ultra scale pixel-ratio cap
  (1.0/1.25/2.0/2.0), shadow size/enabled, draw radius and pedestrian counts.
  Auto-selection uses `deviceMemory` + core count. If geo mode feels heavy on a
  phone, Medium is the sweet spot.
- **Renderer**: WebGPU on desktop, WebGL2 on Android (some Android WebGPU surfaces
  present black frames — see `src/core/Renderer.ts`). `?webgpu=1` / `?webgl=1` force.
- **Chunk streaming** caps loaded geometry to ~9–12 chunks (see MAP_STREAMING.md).
- **Traffic simulation** is O(n²) proximity with n ≤ 46 (≈2k checks/frame) +
  lane-group following O(n log n). Far vehicles despawn; no per-frame allocation
  in the hot loop beyond a few Vector2s reused as statics.
- **Pedestrians** distance-cull at 115 m; spawn provider only samples nearby edges.
- **Physics**: analytical solver is O(colliders in loaded chunks) with an early
  Y-exit; Rapier world steps an empty-ish world (static colliders only churn on
  chunk load/unload).

## Debug tooling

Press `` ` `` (or Settings → 🐛) for lat/lon, world coords, road/node/chunk ids,
active chunks, traffic/pedestrian counts, FPS, frame/physics/traffic ms, renderer
backend, Rapier state and JS heap. Overlay toggles: road centre-lines, junction
nodes, chunk borders, traffic paths.

## Known hotspots / next optimisations

1. Facade texture repeats make distant buildings shimmer — mipmaps are on;
   a distance-based facade LOD (flat colours far away) is the next win.
2. Chunk builds are synchronous on fetch completion (~10–40 ms hitch possible);
   preload-ahead (220 m) hides most of it.
3. `roads.json` whole-graph load (~1.4 MB) is fine now; chunk the graph before
   scaling to all of greater Dhaka.
