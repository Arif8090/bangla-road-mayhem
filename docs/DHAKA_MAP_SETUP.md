# Dhaka Map Setup (v2 Geo Mode)

## What is playable now

The **core Dhaka extraction** (query bbox lat 23.728–23.762, lon 90.392–90.428; OSM ways
intersecting it extend the drivable extent to roughly x ∈ [−2421, 2782], z ∈ [−2969, 2276]
in ENU metres about origin 23.745/90.410):

| Area (prompt target) | Status |
|---|---|
| Motijheel | ✅ Real roads/buildings; spawn area (Syed Nazrul Islam Sarani) |
| Gulistan | ✅ Inside bbox |
| Paltan | ✅ Inside bbox |
| Shahbagh | ✅ Western edge inside bbox |
| Ramna | ✅ Inside bbox |
| Farmgate | ⚠️ South fringe only (bbox north edge 23.762 ≈ Farmgate) |
| Mohakhali | ❌ North of bbox — needs larger extraction |
| Banani | ❌ North of bbox |
| Badda | ❌ East of bbox |
| Uttara | ❌ Far north — future chunk package |
| Jatrabari | ❌ South of bbox |
| Mohammadpur | ❌ West of bbox |
| Dhanmondi | ⚠️ Eastern fringe only (lon ≥ 90.392) |

“Completed” here means: real OSM graph + chunk geometry + colliders + traffic + minimap
verified in-browser. Areas marked ❌ are honestly **not yet implemented** — enlarge `BBOX`
in `scripts/osm/fetch_dhaka_osm.py` (suggested next: lat 23.70–23.83, lon 90.36–90.46 for
greater Dhaka incl. Uttara/Banani/Badda/Jatrabari/Mohammadpur/Dhanmondi) and re-run the
pipeline; no engine changes are needed.

## In-game coverage/progress

- Menu button **“🗺️ ঢাকা OSM ম্যাপ”** toggles `settings.mapMode` (persisted in the save).
- HUD district chip shows the nearest real POI/road name (e.g. “Fakirapul”,
  “সৈয়দ নজরুল ইসলাম সরণী”) — from OSM/POI data, never invented.
- Debug panel (`` ` `` key or Settings → 🐛) shows current lat/lon, chunk id and active
  chunk count — your coverage readout while driving between areas.

## Coordinates quick reference (real OSM points)

| Place | Lat | Lon |
|---|---|---|
| Motijheel | 23.7331 | 90.4171 |
| Gulistan | 23.7285 | 90.4105 |
| Paltan | 23.7355 | 90.4135 |
| Shahbagh | 23.7371 | 90.3953 |
| Farmgate | 23.7616 | 90.3890 |

Conversion: `src/geo/GeoCoordinates.ts` (`latLonToWorld` / `worldToLatLon`),
validated vs haversine (worst 0.04% at core scale).
