# Bangladesh Expansion Plan

The v2 engine is city-agnostic: every geo system is driven by a **map package**
in `public/assets/maps/dhaka/` today, designed to become
`public/assets/maps/<city>/` tomorrow.

## Package contract (per city)

```
assets/maps/<city>/
  map-metadata.json   version, bbox, origin (lat/lon), CRS note, OSM attribution,
                      download timestamp, counts, chunk grid manifest
  roads.json          nodes {id:[x,z,lat,lon]} + directed-ready edges with tags/shapes
  intersections.json  junction nodes + signal flags
  buildings.json      footprints + height provenance (0 OSM, 1 levels-est, 2 procedural)
  landuse.json / waterways.json / pois.json
  chunks/chunk_<ix>_<iz>.json   500 m streaming cells
```

Runtime assumptions (keep these true for every new city):

- ENU tangent plane about the package origin; radius 6,371,008.8 m.
  (For very large packages — e.g. a whole-division extract — switch the
  *pipeline* to per-chunk origins; the TS converter already takes an origin.)
- OSM node/way ids preserved; no invented names/heights (provenance codes).
- Endpoint snapping ≤14 m with bridge/layer guard (in the processor).

## Pipeline (already city-generic)

`scripts/osm/fetch_dhaka_osm.py` (edit `BBOX`) → `process_dhaka_osm.py` →
`validate_geo.py`. Geofabrik Bangladesh extract
(https://download.geofabrik.de/asia/bangladesh.html) is the better source for
multi-city packages: one national PBF, slice per-city bboxes offline with
osmium (`osmium tags-filter` / `osmium extract -b`), then the same processor.

## Rollout order

1. **Greater Dhaka** (next): lat 23.70–23.83, lon 90.36–90.46 — adds Uttara,
   Banani, Badda, Jatrabari, Mohammadpur, full Dhanmondi/Mirpur/Farmgate.
   Watch `roads.json` size; if > ~4 MB, chunk the graph (see MAP_STREAMING).
2. **Gazipur, Narayanganj** (Dhaka satellites, same extract).
3. **Chattogram → Sylhet → Rajshahi → Khulna → Barishal → Rangpur →
   Mymensingh → Cumilla**, then remaining districts from the national PBF.

## Engine changes needed per city (expected: none)

- Menu map picker lists packages found in a future `assets/maps/index.json`.
- Spawn anchors / charger spots / area labels are the only city-specific data
  (`GEO_AREAS`, `buildChargers()` spots, `spawnPoint()` anchors) — parameterise
  them from `map-metadata.json` (`spawnAreas`, `chargerAreas`) when adding city #2.

## Licensing

All packages: © OpenStreetMap contributors, ODbL. Keep attribution in-game
(main menu footer + settings) and in each `map-metadata.json`.
