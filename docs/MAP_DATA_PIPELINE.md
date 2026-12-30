# Dhaka Map Data Pipeline

Royal-ready: how real Dhaka streets become game assets. Source data is
**OpenStreetMap contributors, ODbL** (https://www.openstreetmap.org/copyright).
Never invent coordinates: if OSM has no name/height, the game says so (see below).

## Steps

1. **Fetch** — `scripts/osm/fetch_dhaka_osm.py` (stdlib only, no osmium needed)
   POSTs four Overpass queries for the configured bbox to
   `overpass-api.de` (mirror fallback `overpass.kumi.systems`):
   - `roads`: ways with `highway` in
     motorway/trunk/primary/secondary/tertiary/unclassified/residential/*_link/living_street/service/pedestrian,
     excluding `access=private|no`, plus `highway=traffic_signals` nodes. `out geom`.
   - `buildings`: `way["building"]` footprints, `out geom` (22,715 ways in the core bbox).
   - `landuse_water`: `landuse`, `leisure`, `natural=water|wetland|beach`, `waterway` ways.
   - `pois`: amenity (cafe/restaurant/fast_food/marketplace/fuel/bus_station/school/hospital/
     place_of_worship/market), tourism and public_transport station nodes/ways.
   Raw responses land in `data/raw/` (not shipped).

2. **Process** — `scripts/osm/process_dhaka_osm.py`:
   - Converts lat/lon → local ENU metres (origin lat 23.745, lon 90.410, R=6,371,008.8;
     identical formula in `src/geo/GeoCoordinates.ts`).
   - Splits ways into graph **edges** at junction nodes (OSM node used by >1 way, way
     endpoints, ring nodes), Douglas-Peucker simplifies shapes (1.0 m tol).
   - Preserves per-edge tags: `name`, `ref`, `highway`, `oneway` (fwd/rev), `lanes`,
     `maxspeed`, `surface`, `bridge`, `tunnel`, `layer`. Width = clamp(lanes×3.3 m, class range).
   - **Endpoint snapping**: degree-1 dead-end nodes within 14 m of another node are merged
     onto it (Dhaka one-way carriageway ends are often node-disconnected by a few metres).
     Bridge/layer mismatches are never merged, so flyovers stay grade-separated.
   - Buildings: polygons kept if area ≥ 12 m², ring-simplified (1.2 m). Height provenance:
     `0` = OSM `height` tag, `1` = estimated from `building:levels` (×3.1+2.8 m),
     `2` = **procedural at runtime, seeded by OSM id — not a measurement**.
   - Splits everything into 500 m **chunks** (`chunk_<ix>_<iz>.json`): road runs are cut at
     chunk borders by segment midpoint so neighbouring chunks tile without gaps/overlaps.

3. **Validate** — `scripts/osm/validate_geo.py`: edge/node sanity, undirected components,
   directed reachability from Motijheel, ENU-vs-haversine error on real node pairs
   (0.02–0.04% over the core), height-source census, chunk manifest integrity, package size.

## Output package (`public/assets/maps/dhaka/`, served at `/assets/maps/dhaka/`)

| File | Contents (core extraction) |
|---|---|
| `roads.json` (1.4 MB) | 3,819 junction nodes `{id:[x,z,lat,lon]}`, 4,748 edges with shapes |
| `intersections.json` | 2,318 junctions (degree ≥ 3 or signal-tagged), 21 signal nodes |
| `buildings.json` (1.9 MB) | 22,428 footprints with height + provenance code |
| `landuse.json` / `waterways.json` | 377 land-use polys, 54 water polys, waterway lines |
| `pois.json` | 893 POIs (name may be empty — never invented) |
| `chunks/chunk_*.json` ×96 | Per-cell road runs, nodes, buildings, land/water for streaming |
| `map-metadata.json` | version, bbox, origin/CRS, OSM attribution, download timestamp, counts, chunk grid |

Edge classes in the core: residential 1,837 · service 699 · primary 692 · living_street 382 ·
tertiary 322 · secondary 293 · trunk 178 · pedestrian 126 · others (links/unclassified).
1,869 edges carry real OSM names; 1,239 are one-way; 76 are bridges; 0 tunnels in this bbox.

## Re-running for a bigger Dhaka

Edit `BBOX` in `fetch_dhaka_osm.py`, re-run fetch → process → validate. Chunk count and
package size grow linearly; runtime only fetches nearby chunks (see MAP_STREAMING.md),
but `roads.json` (the routing graph) is loaded whole — keep bboxes ≤ ~25 km² until the
graph itself is chunked. The Overpass timestamp in metadata is the OSM base timestamp.
