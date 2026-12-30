# Dhaka Environment (Forge-generated assets + OSM geo world)

## Principle

**OpenStreetMap remains the source of truth** for roads, junctions, footprints and
landmarks (see `docs/DHAKA_MAP_SETUP.md`). Forge MCP generated *reusable assets*
(buildings, a shop, cable span, textures, a 40 m test-district diorama) that are
placed onto that real geometry — Forge road layouts are never substituted for OSM.

## What was generated with Forge MCP (inspected, not assumed)

| Asset | Forge tool | Tris | Verdict |
|---|---|---|---|
| `buildings/residential.glb` | `blender_scene architecture` (6 floors) | 3,224 | ✅ Integrated (footprint-fitted) |
| `buildings/commercial.glb` | `blender_scene architecture` (10 floors) | 6,728 | ✅ Integrated near primary roads |
| `buildings/old_shophouse.glb` | `blender_building` (shutters+balcony) | 2,544 | ✅ Integrated |
| `shops/tea_shop.glb` | `blender_core model` kind=house | 3,024 | ⚠️ Small shop house; used as roadside shop template (has pitched roof, no counter/sign — signs come from chunk props) |
| `infrastructure/cables.glb` | `blender_scene procedural rope` | 120 | ❌ Generated but **not placed** — axis mapping scrambled (19.5×5.0×4.8 m vertical zigzag) |
| `textures/concrete_*.png` | `blender_studio texture` (concrete, wear 0.65) | — | ✅ Basecolor/normal/ORM (resized 1024→512, 9 MB→224 KB), used for concrete sidewalks on ~35% of chunks |
| `test_district/world.glb` | `blender_scene world` (city, 40 m, seed 7) | 3,736 | 📐 Reference diorama only — 40 m scale cannot represent real districts; not integrated |
| Bharat auto-rickshaw (earlier) | `blender_scene bharat` | 552 | ❌ Rejected (closed-box primitive, no pivots) — see vehicle docs |

Quality notes: Forge's *render-from-spec* rebuild loses parametric floors
(rendered buildings collapse to 2 storeys) — the shipped **GLBs are the real
architecture-tool output** (bounds confirm 11.4 m residential / 18.7 m commercial
heights) and were verified by loading them in-game, not via Forge renders.

Each asset folder also keeps its Forge `scene.py` (Blender regeneration source)
as `*.scene.py`.

## Integration (`GeoWorldManager`)

- Templates are baked at load: per-material vertex-coloured merged geometry in
  template space (ground-aligned, centred), then **merged per chunk into one
  mesh per template** (≤3 building placements + shop/cable placements per chunk,
  shared vertex-colour material) — negligible draw-call cost on top of the
  existing merged chunk meshes.
- **Buildings**: deterministic subset (~30% by footprint hash, cap 3/chunk) of
  suitable footprints (≥130 m²) near primary/secondary/trunk roads are *replaced*
  by fitted templates (scale clamped 0.7–1.7×, height fitted to the OSM-derived
  footprint height, 4 rotations). Colliders are unchanged (footprint AABB).
  Commercial templates prefer near-main-road footprints; others residential/old.
- **Shops**: the tea-shop template replaces ~50% of procedural tea-stall
  placements (same collider). Our procedural stalls/vendors/carts/stands remain
  the majority (they have counters, signboards and canopies the Forge house lacks).
- **Sidewalks**: brick ribbons everywhere (generated from OSM road geometry,
  widths by road class) + black/yellow curbs + drainage strips (previous add-on);
  ~35% of chunks use the Forge concrete PBR set (map/normal/ORM) instead.
- **Cables**: disabled (see table). Grid-city overhead wires remain the reference.

## LOD / streaming / performance

Templates are the LOD1-class assets themselves (2.5–6.7k tris); LOD by distance
is the existing chunk streaming (500 m cells, 3×3 + lookahead loaded, rest
unloaded/disposed). Measured in-game: 26 template meshes across 8 loaded chunks
at spawn, FPS unchanged (~35–49 in the desktop-size test view, geo spawn).

## Layout

```
assets/environment/            (source of truth, mirrors public/)
  buildings/  residential.glb commercial.glb old_shophouse.glb (+ *.scene.py)
  shops/      tea_shop.glb (+ scene.py)
  infrastructure/ cables.glb   (generated, not placed — see above)
  textures/   concrete_basecolor/normal/orm.png (512px)
  test_district/ world.glb     (Forge 40 m diorama reference)
public/assets/environment/     runtime copies served to the game
```

`roads/`, `sidewalks/`, `bridges/` from the requested tree are generated
procedurally in-game from OSM (`GeoWorldManager` ribbons/curbs/ramps/flyover
decks) rather than stored as GLBs — that pipeline is documented in
`docs/ROAD_GENERATION.md` and `docs/MAP_STREAMING.md`.

## Greater Dhaka expansion (added to the same ENU origin — saves compatible)

- OSM bbox widened to lat 23.695–23.882, lon 90.345–90.445 (Motijheel,
  Gulistan, Paltan, Shahbagh, Farmgate, Dhanmondi, Mirpur, south Uttara,
  Banani, Mohakhali, Badda, Jatrabari, Mohammadpur, Gulshan). Roads/water/POIs
  cover the full bbox (48,646 edges, 37,389 nodes, 98.8% reachable from the
  Motijheel node). Dense building footprints (116,803) are concentrated in
  named-area 500 m pockets (`BUILDING_POCKETS` in
  `scripts/osm/fetch_dhaka_osm.py`) because the full bbox holds ~287k building
  ways; gaps between pockets are road-only with land-use ground cover —
  disclosed in `map-metadata.json` (`buildingCoverage`), never presented as
  exact replicas.
- Chunking regenerated: 1,026 occupied 500 m cells (38×48 grid metadata);
  stale core-map chunk files removed so `dist/` matches metadata exactly.
  Streaming unchanged (3×3 around player + lookahead, far chunks disposed).
- New Forge templates integrated (all 9 verified loaded in-game):
  `buildings/highrise.glb` (12-floor tower, near primary roads, h≥20 m) and
  `buildings/warehouse.glb` (industrial land-use chunks) placed by
  height/land-use rules in `GeoWorldManager`; `shops/grocery.glb` and
  `shops/restaurant.glb` rotate with the tea-shop template at roadside spots.
  Editable `*.scene.py` sources kept beside each GLB (also in
  `~/blender-forge/`); runtime copies mirrored under `public/assets/environment/`.
- Cutaway MCP shop-interior film (`assets/ui-cutaway/shop-interior-film.json`,
  validated clean, Web3D preview in `shop-preview/`) documents the tea-stall
  interior structure (shelves/counter/staircase/upper room) used as the
  reference section for shop interiors; interiors are inspector visualizations,
  not exposed in normal driving.
- Verified in-game (geo mode, mobile viewport): spawn test district from
  driving/close/road-level/top-down cameras, Uttara and Dhanmondi aerials show
  streamed real roads/footpaths/buildings; no pink planes under vehicles; zero
  console errors. Blender binary remains unavailable in this environment
  (Termux `blender4`/`blender5` deps broken) — Forge-generated `scene.py`
  files are the retained editable sources; run them in desktop Blender to
  produce `.blend` files.
