# Map Streaming

Real Dhaka cannot be loaded whole. The geo world streams by **500 m ENU cells**.

## Layout

- `public/assets/maps/dhaka/chunks/chunk_<ix>_<iz>.json` — 96 chunk files for the
  core extraction (11×11 grid, of which 96 cells contain data).
- Each chunk: road runs (edge shapes split at cell borders), junction nodes,
  building footprints, land-use polygons, water polygons/lines.
- `map-metadata.json` carries the grid (`minX/minZ`, cols/rows, cell→file manifest).
- The routing **graph** (`roads.json`, 1.4 MB) is loaded once — it is small enough
  and needed globally for A\*, minimap and navigation. Chunk *geometry* is what streams.

## Runtime behaviour (`GeoWorldManager`)

- **Load**: player cell ±1 (3×3) plus the cell 220 m ahead of travel heading.
  Max 3 concurrent fetches; fetches are plain `fetch()` of static JSON
  (service worker is network-first for `/assets/maps/`, cache fallback offline).
- **Spawn preload**: `preloadAround()` awaits the 3×3 block before a run starts
  (behind the loading screen) so there is no pop-in at spawn.
- **Unload**: cells with Chebyshev distance > 2 from the player cell are removed;
  geometries disposed, Rapier colliders removed per chunk key, analytical
  collider list refreshed.
- **Borders**: road runs are pre-cut at cell borders in the pipeline, so adjacent
  chunks tile exactly — no gaps, no overlapping ribbons, no z-fighting seam.
  Buildings/polygons are assigned by centroid (a large park may pop at a border —
  documented simplification).
- **Draw calls**: each chunk merges into ~10 meshes (road, sidewalk, junction,
  girder, piers, ≤6 facade materials, roofs, land-use per kind, water). 9 loaded
  chunks ≈ 90 draws + vehicles.

## Memory/perf notes

- JS heap measured ~58 MB in the debug panel after spawn preload (incl. graph).
- Chunk unload disposes geometries; shared materials/textures are never disposed.
- Next step when scaling beyond the core: chunk the graph itself (load adjacent
  edge sets) and add an LRU cap on cached chunk JSON.
