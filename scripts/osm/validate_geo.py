#!/usr/bin/env python3
"""Validate processed Dhaka map package: integrity, connectivity, ENU vs haversine."""
import json
import math
import os
import sys
from collections import defaultdict, deque

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "assets", "maps", "dhaka")
LAT0, LON0, R = 23.745, 90.410, 6371008.8


def enu(lat, lon):
    return ((lon - LON0) * math.cos(math.radians(LAT0)) * R * math.radians(1.0),
            -(lat - LAT0) * R * math.radians(1.0))


def haversine(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def load(name):
    with open(os.path.join(OUT, name), encoding="utf-8") as fh:
        return json.load(fh)


def main():
    roads = load("roads.json")
    meta = load("map-metadata.json")
    buildings = load("buildings.json")
    nodes, edges = roads["nodes"], roads["edges"]
    errors = []

    # Edge endpoint/shape sanity.
    for e in edges:
        if str(e["f"]) not in nodes or str(e["t"]) not in nodes:
            errors.append(f"edge {e['id']} missing endpoint")
        if len(e["shape"]) < 2:
            errors.append(f"edge {e['id']} shape too short")
    print(f"edges={len(edges)} nodes={len(nodes)} buildings={len(buildings)}")

    # Undirected connectivity (ignoring oneway for reachability of the maze).
    adj = defaultdict(set)
    for e in edges:
        adj[str(e["f"])].add(str(e["t"]))
        adj[str(e["t"])].add(str(e["f"]))
    seen = set()
    comps = []
    for start in adj:
        if start in seen:
            continue
        q, comp = deque([start]), []
        seen.add(start)
        while q:
            n = q.popleft()
            comp.append(n)
            for m in adj[n]:
                if m not in seen:
                    seen.add(m)
                    q.append(m)
        comps.append(comp)
    comps.sort(key=len, reverse=True)
    print("undirected components:", [len(c) for c in comps[:6]], "... total", len(comps))
    if comps and len(comps[0]) < 0.9 * len(adj):
        print("WARNING: largest component < 90% of nodes (expected at bbox fringe)")

    # Directed routability: Motijheel-ish centre node -> farthest node via BFS on directed edges.
    dadj = defaultdict(list)
    for e in edges:
        if e["ow"] >= 0:
            dadj[str(e["f"])].append(str(e["t"]))
        if e["ow"] <= 0:
            dadj[str(e["t"])].append(str(e["f"]))

    def nearest_node(x, z):
        return min(nodes.items(), key=lambda kv: (kv[1][0] - x) ** 2 + (kv[1][1] - z) ** 2)[0]

    ox, oz = enu(23.7330, 90.4171)  # Motijheel approx
    src = nearest_node(ox, oz)
    dist = {src: 0}
    q = deque([src])
    while q:
        n = q.popleft()
        for m in dadj.get(n, []):
            if m not in dist:
                dist[m] = dist[n] + 1
                q.append(m)
    print(f"directed reachable from Motijheel node: {len(dist)}/{len(nodes)}")

    # ENU distance vs haversine on 200 sampled node pairs.
    items = list(nodes.values())
    worst = 0.0
    samples = 0
    for i in range(0, len(items) - 1, 37):
        a, b = items[i], items[(i * 7 + 13) % len(items)]
        d_enu = math.hypot(a[0] - b[0], a[1] - b[1])
        d_hav = haversine(a[2], a[3], b[2], b[3])
        if d_hav > 50:
            worst = max(worst, abs(d_enu - d_hav) / d_hav)
            samples += 1
    print(f"ENU vs haversine: {samples} pairs, worst relative error {worst * 100:.3f}%")
    if worst > 0.01:
        errors.append("ENU error > 1%")

    # Heights provenance.
    from collections import Counter
    print("building height sources (0=OSM height,1=levels est,2=procedural):",
          dict(Counter(b[3] for b in buildings)))

    # Chunk files referenced exist.
    missing = [c["file"] for c in meta["chunking"]["cells"]
               if not os.path.exists(os.path.join(OUT, c["file"]))]
    if missing:
        errors.append(f"missing chunk files: {missing[:5]}")

    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs)
    print(f"package size: {total / 1e6:.2f} MB")
    if errors:
        print("ERRORS:"); [print(" -", e) for e in errors]
        return 1
    print("VALIDATION PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
