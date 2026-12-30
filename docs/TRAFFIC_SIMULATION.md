# Traffic Simulation (Advanced AI on the OSM graph)

`src/traffic/GeoTrafficManager.ts` + `src/geo/RoadGraph.ts`. This is a
**simulation** — no live data, and the UI labels it “SIMULATED TRAFFIC”.

## Graph & routing

- Directed graph built from OSM segments honouring `oneway` (fwd/rev).
  95.7% of nodes are directed-reachable from Motijheel; the rest are genuine
  one-way/cul-de-sac pockets (verified by `validate_geo.py`).
- Vehicles route with **A\*** over estimated travel time
  (edge length / speed, congestion-aware). Heuristic = euclidean/16 m/s.
  Each vehicle picks a random destination 450–1,450 m away (near the player),
  re-routes on arrival/periodically. `routeAlternative()` (penalise middle
  edge ×3.2) exists for future multi-route UI.
- Movement follows the edge **shape polyline** (arc-length parameterised), so
  turning paths follow real curves; heading comes from the local tangent.

## Driving behaviour (per vehicle, every frame)

1. **Free speed** from OSM `maxspeed` or class defaults × vehicle factor
   (motorcycle 1.25, rickshaw 0.5, bus/truck 0.8–0.85…) × density factor.
2. **Car following**: same-edge/same-lane leader gap control →
   queues propagate backwards vehicle-by-vehicle (stop-and-go emerges).
3. **Signals**: signalized nodes (OSM `traffic_signals` nodes + degree≥4
   primary/trunk junctions) run a 24 s cycle with per-node offsets.
   Vehicles stop ~7.5 m before the stop line on red/yellow (run a yellow
   only when within 6 m). Queues form behind the stop line via rule 2.
4. **Junction yield**: within 15 m of a junction, vehicles creep if another
   vehicle is entering the same node closer — reduces conflicting overlaps.
5. **Proximity safety net**: any vehicle ahead within the stopping envelope
   forces matching speed/0 — prevents stacking at merges.
6. **Lane changing**: if stuck behind a slow leader, vehicles try an adjacent
   free lane (lateral move ~1.1 m/s). Horn panic = swerve + speed burst
   (non-lethal), hard brake for buses/trucks.
7. **Player reaction**: braking when the auto-rickshaw is ahead in-lane.

Density modes spawn 12 / 22 / 34 / 46 vehicles (Low/Medium/High/Extreme)
in a 60–155 m ring around the player; far vehicles despawn (>195 m) so
congestion concentrates at real hotspots (signals, narrow lanes, markets)
instead of everywhere. Extreme also lowers all free speeds (×0.72).

## Congestion metric → minimap & routing

Every 0.8 s, each occupied edge gets `congestion = 1 − avg(speed/freeSpeed)`
(smoothed, decays when empty). The minimap colours edges green→yellow→
orange→red by this value, and A\* routing costs time with the same values,
so routes bend around simulated jams.

## Vehicle types

Battery auto, CNG, cycle rickshaw, bus & truck (lethal, red underglow —
unchanged from v1 rules), private car, motorcycle, delivery van — all reuse
`createTrafficMesh()`.

## Known limitations (honest list)

- Lane changes are opportunistic, not gap-acceptance modelled.
- At very short edges (< vehicle length) following uses the proximity net.
- Signal timing is uniform 24 s cycles, not per-junction real timings.
- Spawn/despawn at 60–195 m can occasionally pop a vehicle into view on
  long straights; geometry disposal on despawn prevents leaks.
