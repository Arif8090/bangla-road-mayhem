# Road Generation (OSM → playable geometry)

All road geometry is built by `GeoWorldManager.buildChunk()` from the processed
OSM package (`src/geo/`, data from `scripts/osm/process_dhaka_osm.py`).
The v1 grid city (`src/world/CityBuilder.ts`) is untouched and remains the
default fallback map.

## Per-edge geometry (merged per chunk, one draw call per material)

- **Carriageway ribbon**: quad strip along the edge shape, width from OSM
  `lanes` × 3.3 m clamped per class (trunk 13–20 m, primary 11–19 m,
  secondary 9–15 m, tertiary 8–12 m, residential/unclassified 6.5–9 m,
  service 4.5–6.5 m, pedestrian 3.5–5 m). UVs: across = 0..1, along = metres/8
  on the shared asphalt texture (edge lines + centre dashes come from the texture).
- **Sidewalks**: wider ribbon (half-width + 1.7 m) at y=0.018 under the road
  (brick texture), so every street gets footpaths without extra objects.
- **Junctions**: discs (radius = widest incident half-width + 0.8 m) at node
  positions y=0.04 + sidewalk discs y=0.016 — no gaps at intersections,
  no z-fighting (layered Y offsets).
- **Bridges** (`bridge=yes/viaduct` or elevated): deck ribbon at y=5.2 m with
  concrete edge girders and support piers every ~28 m. Player elevation uses
  `groundHeightAt()`: ramps blend over the first/last 34 m of a bridge edge;
  driving *under* a flyover mid-span does not lift the vehicle.
- **Tunnels**: kept in the routing graph, surface ribbon skipped (none in the
  core bbox).

## Lane model (used by traffic, defined here)

Bangladesh drives on the **left**. For a directed edge, lanes live on the
driver's left half: two-way roads split `lanes` across both directions,
one-way roads use all lanes. Lane centres are computed in
`GeoTrafficManager.laneOffsetFor()` from edge width + lane count — geometry
width and traffic lanes always agree.

## Markings

Centre dashes and edge lines are in the asphalt texture (shared with the grid
city). Junctions get zebra crossings only in the grid city; geo crossings are
where OSM `highway=crossing` exists in future extractions (not yet rendered).

## Colliders

Every building footprint gets an AABB collider (chunk-local list). Loaded
chunks feed both the analytical solver (`VehiclePhysics.setColliders`) and
Rapier static colliders (`addStaticColliders` per chunk key). Roadside props
in geo mode are non-colliding by design (chargers are pass-through pads).
