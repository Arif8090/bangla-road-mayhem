#!/usr/bin/env python3
"""Process raw Overpass JSON into compact game-ready Dhaka map packages.

Outputs (public/assets/maps/dhaka/):
  roads.json          - junction nodes + road segments (graph edges with shapes)
  intersections.json  - junction nodes with signal flags
  buildings.json      - footprint polygons (ENU metres) + measured/generated heights
  landuse.json        - land-use / park polygons
  waterways.json      - water polygons + waterway lines
  pois.json           - points of interest
  map-metadata.json   - version, bbox, origin/CRS, OSM attribution, counts, chunk grid
  chunks/chunk_<ix>_<iz>.json - per-500m-cell road runs, buildings, landuse, water

Geographic conversion: local ENU tangent plane about ORIGIN (see docs/PROJECT_AUDIT.md).
Data: OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright).
"""
import json
import math
import os
import re
import sys
from collections import defaultdict

LAT0 = 23.745
LON0 = 90.410
R_EARTH = 6371008.8
CHUNK_SIZE = 500.0

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
RAW = os.path.join(ROOT, "data", "raw")
OUT = os.path.join(ROOT, "public", "assets", "maps", "dhaka")

CLASS_WIDTH = {
    "motorway": (14.0, 22.0, 6), "trunk": (13.0, 20.0, 4), "primary": (11.0, 19.0, 4),
    "secondary": (9.0, 15.0, 4), "tertiary": (8.0, 12.0, 2), "unclassified": (6.5, 9.0, 2),
    "residential": (6.5, 9.0, 2), "living_street": (5.0, 7.0, 2), "service": (4.5, 6.5, 1),
    "pedestrian": (3.5, 5.0, 1), "track": (3.5, 4.5, 1),
    "motorway_link": (6.0, 8.0, 2), "trunk_link": (6.0, 8.0, 2), "primary_link": (6.0, 8.0, 2),
    "secondary_link": (5.5, 7.5, 2), "tertiary_link": (5.5, 7.5, 2),
}
BUILDING_KIND = {"apartments": 0, "residential": 0, "house": 0, "commercial": 1, "retail": 1,
                 "office": 1, "hotel": 2, "school": 3, "university": 3, "education": 3,
                 "hospital": 4, "healthcare": 4, "industrial": 5, "factory": 5, "warehouse": 5}


def enu(lat: float, lon: float) -> tuple[float, float]:
    x = (lon - LON0) * math.cos(math.radians(LAT0)) * R_EARTH * math.radians(1.0)
    z = -(lat - LAT0) * R_EARTH * math.radians(1.0)
    return round(x, 1), round(z, 1)


def dp_simplify(points, tol):
    """Douglas-Peucker on a list of [x, z] points."""
    if len(points) <= 2:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        ax, az = points[a]
        bx, bz = points[b]
        dx, dz = bx - ax, bz - az
        seg_len = math.hypot(dx, dz) or 1e-9
        best_i, best_d = -1, -1.0
        for i in range(a + 1, b):
            px, pz = points[i]
            d = abs((pz - az) * dx - (px - ax) * dz) / seg_len
            if d > best_d:
                best_d, best_i = d, i
        if best_d > tol and best_i > 0:
            keep[best_i] = True
            stack.append((a, best_i))
            stack.append((best_i, b))
    return [p for p, k in zip(points, keep) if k]


def simplify_ring(pts, tol):
    """Simplify a closed ring (no duplicated closing point).

    Splits the ring at the point farthest from pts[0] so Douglas-Peucker
    never sees a zero-length chord (which collapses small buildings).
    """
    if len(pts) <= 4:
        return pts
    x0, z0 = pts[0]
    k = max(range(len(pts)), key=lambda i: (pts[i][0] - x0) ** 2 + (pts[i][1] - z0) ** 2)
    if k == 0:
        return pts
    chain_a = pts[: k + 1]
    chain_b = pts[k:] + [pts[0]]
    a = dp_simplify(chain_a, tol)
    b = dp_simplify(chain_b, tol)
    merged = a[:-1] + b[:-1]
    return merged if len(merged) >= 3 else pts


def polygon_area(pts):
    s = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        s += x1 * z2 - x2 * z1
    return abs(s) / 2.0


def parse_int(value, default=None):
    if value is None:
        return default
    try:
        return int(float(str(value).split(";")[0].strip()))
    except (ValueError, TypeError):
        return default


def load_raw(name):
    with open(os.path.join(RAW, f"{name}.json"), encoding="utf-8") as fh:
        return json.load(fh)


def build_roads(raw):
    ways = []
    signal_nodes = set()
    for el in raw.get("elements", []):
        if el.get("type") == "node" and el.get("tags", {}).get("highway") == "traffic_signals":
            signal_nodes.add(el["id"])
        elif el.get("type") == "way" and "geometry" in el:
            ways.append(el)

    # Node usage across ways -> junction nodes.
    # Overpass `out geom` geometry entries carry lat/lon only; the parallel
    # `nodes` array on the way holds the OSM node ids in the same order.
    def refs_of(way):
        refs = way.get("nodes") or []
        return [(refs[i] if i < len(refs) else -(way["id"] * 1000 + i)) for i in range(len(way["geometry"]))]

    usage = defaultdict(int)
    for w in ways:
        for r in refs_of(w):
            usage[r] += 1

    def is_boundary(ref, idx, geom, refs):
        if idx == 0 or idx == len(geom) - 1:
            return True
        if usage[ref] > 1:
            return True
        if refs and refs[0] == refs[-1]:  # closed ring (e.g. roundabout)
            return True
        return False

    nodes = {}  # osm id -> [x, z, lat, lon]
    edges = []
    seen = set()

    def node_entry(ref, lat, lon):
        if ref not in nodes:
            x, z = enu(lat, lon)
            nodes[ref] = [x, z, round(lat, 6), round(lon, 6)]
        return nodes[ref]

    for w in ways:
        tags = w.get("tags", {})
        geom = w["geometry"]
        if len(geom) < 2:
            continue
        cls = tags.get("highway", "residential")
        name = tags.get("name") or tags.get("name:en") or ""
        ref_name = tags.get("ref") or ""
        oneway_tag = str(tags.get("oneway", "no")).lower()
        ow = 1 if oneway_tag in ("yes", "true", "1") else (-1 if oneway_tag in ("-1", "reverse") else 0)
        lanes = parse_int(tags.get("lanes"))
        defaults = CLASS_WIDTH.get(cls, (6.5, 9.0, 2))
        if lanes is None or lanes <= 0:
            lanes = defaults[2]
        lanes = max(1, min(8, lanes))
        width = max(defaults[0], min(defaults[1], lanes * 3.3))
        ms = parse_int(tags.get("maxspeed"))
        bridge = tags.get("bridge") in ("yes", "viaduct", "true") or tags.get("location") == "elevated"
        tunnel = tags.get("tunnel") in ("yes", "true")
        layer = parse_int(tags.get("layer"), 0) or 0

        # Split way into segments at boundary nodes.
        refs = refs_of(w)
        bounds = [i for i in range(len(geom)) if is_boundary(refs[i], i, geom, refs)]
        if not bounds or bounds[0] != 0:
            bounds = [0] + bounds
        if bounds[-1] != len(geom) - 1:
            bounds.append(len(geom) - 1)
        for bi in range(len(bounds) - 1):
            i0, i1 = bounds[bi], bounds[bi + 1]
            if i1 <= i0:
                continue
            chunk = geom[i0 : i1 + 1]
            a_ref, b_ref = refs[i0], refs[i1]
            shape = []
            for g in chunk:
                x, z = enu(g["lat"], g["lon"])
                if not shape or shape[-1] != [x, z]:
                    shape.append([x, z])
            if len(shape) < 2:
                continue
            shape = dp_simplify(shape, 1.0)
            if len(shape) > 40:
                shape = dp_simplify(shape, 2.5)
            if len(shape) < 2:
                continue
            node_entry(a_ref, chunk[0]["lat"], chunk[0]["lon"])
            node_entry(b_ref, chunk[-1]["lat"], chunk[-1]["lon"])
            mid = shape[len(shape) // 2]
            key = (min(a_ref, b_ref), max(a_ref, b_ref), round(mid[0] / 25), round(mid[1] / 25), cls, name)
            if key in seen:
                continue
            seen.add(key)
            length = sum(
                math.hypot(shape[i + 1][0] - shape[i][0], shape[i + 1][1] - shape[i][1])
                for i in range(len(shape) - 1)
            )
            edges.append({
                "id": len(edges), "f": a_ref, "t": b_ref, "name": name, "ref": ref_name,
                "cls": cls, "ow": ow, "lanes": lanes, "w": round(width, 1),
                "bridge": bool(bridge), "tunnel": bool(tunnel), "layer": layer,
                "ms": ms, "surface": tags.get("surface", ""), "shape": shape,
                "len": round(length, 1),
            })
    return nodes, edges, signal_nodes


def snap_dead_endpoints(nodes, edges, max_dist=14.0):
    """Merge degree-1 endpoint nodes onto a nearby node (<= max_dist metres).

    Dhaka OSM ways often end at distinct nodes a few metres apart at the same
    junction (especially one-way dual carriageways), which would otherwise
    leave the routing graph disconnected. Bridge/layer mismatches are never
    merged, so flyovers stay separated from streets below.
    """
    for _pass in range(2):
        degree = defaultdict(int)
        bridge_nodes = set()
        for e in edges:
            degree[e["f"]] += 1
            degree[e["t"]] += 1
            if e["bridge"] or e["layer"] != 0:
                bridge_nodes.add(e["f"])
                bridge_nodes.add(e["t"])
        # Spatial grid for candidate lookup.
        grid = defaultdict(list)
        for nid, (x, z, _lat, _lon) in nodes.items():
            grid[(int(x // 12), int(z // 12))].append(nid)
        remap = {}
        for nid in sorted([n for n, d in degree.items() if d == 1]):
            if nid not in nodes:
                continue
            x, z, _, _ = nodes[nid]
            gx, gz = int(x // 12), int(z // 12)
            best, best_d = None, max_dist
            for ix in (gx - 1, gx, gx + 1):
                for iz in (gz - 1, gz, gz + 1):
                    for cand in grid.get((ix, iz), []):
                        if cand == nid or cand in remap:
                            continue
                        if (nid in bridge_nodes) != (cand in bridge_nodes):
                            continue
                        cx, cz, _, _ = nodes[cand]
                        d = math.hypot(cx - x, cz - z)
                        bonus = 0 if degree.get(cand, 0) >= 2 else 3.0
                        if d + bonus < best_d + (0 if degree.get(cand, 0) >= 2 else 3.0) and d <= max_dist:
                            if best is None or d < best_d:
                                best, best_d = cand, d
            if best is not None:
                remap[nid] = best
        if not remap:
            break
        new_edges = []
        seen = set()
        for e in edges:
            e = dict(e)
            e["f"] = remap.get(e["f"], e["f"])
            e["t"] = remap.get(e["t"], e["t"])
            if e["f"] == e["t"]:
                continue
            fx, fz = nodes[e["f"]][0], nodes[e["f"]][1]
            tx, tz = nodes[e["t"]][0], nodes[e["t"]][1]
            e["shape"][0] = [fx, fz]
            e["shape"][-1] = [tx, tz]
            mid = e["shape"][len(e["shape"]) // 2]
            key = (min(e["f"], e["t"]), max(e["f"], e["t"]), round(mid[0] / 25), round(mid[1] / 25), e["cls"], e["name"])
            if key in seen:
                continue
            seen.add(key)
            e["id"] = len(new_edges)
            new_edges.append(e)
        used = set()
        for e in new_edges:
            used.add(e["f"])
            used.add(e["t"])
        nodes = {nid: v for nid, v in nodes.items() if nid in used}
        edges = new_edges
        print(f"snap pass: merged {len(remap)} endpoints, edges now {len(edges)}")
    return nodes, edges


def build_buildings(raw):
    out = []
    seen_ids = set()
    for el in raw.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        if el["id"] in seen_ids:  # overlapping pocket bboxes can repeat a way
            continue
        seen_ids.add(el["id"])
        pts = []
        for g in el["geometry"]:
            x, z = enu(g["lat"], g["lon"])
            if not pts or pts[-1] != [x, z]:
                pts.append([x, z])
        if len(pts) >= 4 and pts[0] == pts[-1]:
            pts = pts[:-1]
        if len(pts) < 3:
            continue
        area = polygon_area(pts)
        if area < 12.0:
            continue
        if len(pts) > 4:
            pts = simplify_ring(pts, 1.2)
        if len(pts) > 24:
            pts = simplify_ring(pts, 2.5)
        tags = el.get("tags", {})
        h = None
        src = 2  # procedural (runtime, seeded) — not a measurement
        m = re.match(r"^\s*([\d.]+)\s*m?\s*$", str(tags.get("height", "")))
        if m:
            h = round(float(m.group(1)), 1)
            src = 0
        else:
            lvl = parse_int(tags.get("building:levels"))
            if lvl:
                h = round(lvl * 3.1 + 2.8, 1)
                src = 1
        kind = BUILDING_KIND.get(str(tags.get("building", "")).lower(), 6)
        flat = []
        for x, z in pts:
            flat.extend([x, z])
        out.append([el["id"], flat, h, src, kind])
    return out


def centroid(pts):
    return [round(sum(p[0] for p in pts) / len(pts), 1), round(sum(p[1] for p in pts) / len(pts), 1)]


def build_landuse_water(raw):
    landuse, water_polys, water_lines = [], [], []
    for el in raw.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        pts = []
        for g in el["geometry"]:
            x, z = enu(g["lat"], g["lon"])
            if not pts or pts[-1] != [x, z]:
                pts.append([x, z])
        if len(pts) < 2:
            continue
        closed = len(pts) >= 4 and pts[0] == pts[-1]
        if tags.get("waterway"):
            kind = tags.get("waterway")
            pts = dp_simplify(pts, 1.5)
            water_lines.append({"id": el["id"], "kind": kind, "pts": pts})
            continue
        if not closed:
            continue
        poly = simplify_ring(pts[:-1], 1.5) if len(pts) > 4 else pts[:-1]
        if len(poly) < 3:
            continue
        if tags.get("natural") == "water" or tags.get("water"):
            water_polys.append({"id": el["id"], "name": tags.get("name", ""), "pts": poly})
        else:
            kind = tags.get("leisure") or tags.get("natural") or tags.get("landuse") or "other"
            landuse.append({"id": el["id"], "kind": kind, "name": tags.get("name", ""), "pts": poly})
    return landuse, water_polys, water_lines


def build_pois(raw):
    out = []
    for el in raw.get("elements", []):
        tags = el.get("tags", {})
        kind = tags.get("amenity") or tags.get("tourism") or tags.get("public_transport") or "poi"
        name = tags.get("name") or tags.get("name:en") or ""
        if el.get("type") == "node":
            x, z = enu(el["lat"], el["lon"])
        elif el.get("type") == "way" and "geometry" in el:
            pts = [enu(g["lat"], g["lon"]) for g in el["geometry"]]
            c = centroid([list(p) for p in pts])
            x, z = c[0], c[1]
        else:
            continue
        out.append({"id": el["id"], "name": name, "kind": kind, "x": x, "z": z})
    return out


def main():
    roads_raw = load_raw("roads")
    nodes, edges, signal_nodes = build_roads(roads_raw)
    nodes, edges = snap_dead_endpoints(nodes, edges)
    buildings = build_buildings(load_raw("buildings"))
    landuse, water_polys, water_lines = build_landuse_water(load_raw("landuse_water"))
    pois = build_pois(load_raw("pois"))

    # Degrees for intersections.
    degree = defaultdict(int)
    for e in edges:
        degree[e["f"]] += 1
        degree[e["t"]] += 1
    intersections = []
    for nid, (x, z, lat, lon) in sorted(nodes.items()):
        if degree[nid] >= 3 or nid in signal_nodes:
            intersections.append([nid, x, z, 1 if nid in signal_nodes else 0, lat, lon])

    # World bounds from nodes + buildings extent.
    xs = [v[0] for v in nodes.values()] + [b[1][0] for b in buildings if b[1]]
    zs = [v[1] for v in nodes.values()] + [b[1][1] for b in buildings if len(b[1]) > 1]
    min_x, max_x = min(xs), max(xs)
    min_z, max_z = min(zs), max(zs)
    cols = int(math.ceil((max_x - min_x) / CHUNK_SIZE))
    rows = int(math.ceil((max_z - min_z) / CHUNK_SIZE))

    def cell_of(x, z):
        ix = max(0, min(cols - 1, int((x - min_x) // CHUNK_SIZE)))
        iz = max(0, min(rows - 1, int((z - min_z) // CHUNK_SIZE)))
        return ix, iz

    chunks = {}

    def chunk(ix, iz):
        key = (ix, iz)
        if key not in chunks:
            chunks[key] = {"ix": ix, "iz": iz, "roadRuns": [], "nodes": [], "buildings": [],
                           "landuse": [], "waterPolys": [], "waterLines": []}
        return chunks[key]

    # Road runs split at chunk borders (segment midpoint cell).
    for e in edges:
        shape = e["shape"]
        runs = []
        cur = None
        cur_cell = None
        for i in range(len(shape) - 1):
            mx = (shape[i][0] + shape[i + 1][0]) / 2
            mz = (shape[i][1] + shape[i + 1][1]) / 2
            cell = cell_of(mx, mz)
            if cur is None or cell != cur_cell:
                if cur is not None:
                    runs.append((cur_cell, cur))
                cur_cell = cell
                cur = [shape[i], shape[i + 1]]
            else:
                cur.append(shape[i + 1])
        if cur is not None:
            runs.append((cur_cell, cur))
        for cell, pts in runs:
            chunk(*cell)["roadRuns"].append({"e": e["id"], "pts": pts})
    for nid, (x, z, lat, lon) in nodes.items():
        chunk(*cell_of(x, z))["nodes"].append([nid, x, z, 1 if nid in signal_nodes else 0])
    for b in buildings:
        pts = b[1]
        cx = sum(pts[0::2]) / (len(pts) // 2)
        cz = sum(pts[1::2]) / (len(pts) // 2)
        chunk(*cell_of(cx, cz))["buildings"].append(b)
    for item in landuse:
        c = centroid(item["pts"])
        chunk(*cell_of(c[0], c[1]))["landuse"].append(item)
    for item in water_polys:
        c = centroid(item["pts"])
        chunk(*cell_of(c[0], c[1]))["waterPolys"].append(item)
    for item in water_lines:
        c = centroid(item["pts"])
        chunk(*cell_of(c[0], c[1]))["waterLines"].append(item)

    os.makedirs(os.path.join(OUT, "chunks"), exist_ok=True)
    manifest_cells = []
    for (ix, iz), data in sorted(chunks.items()):
        fname = f"chunk_{ix}_{iz}.json"
        with open(os.path.join(OUT, "chunks", fname), "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
        manifest_cells.append({"ix": ix, "iz": iz, "file": f"chunks/{fname}"})

    def dump(name, payload):
        path = os.path.join(OUT, name)
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"{name}: {os.path.getsize(path) / 1e6:.2f} MB")

    dump("roads.json", {"nodes": {str(k): v for k, v in nodes.items()}, "edges": edges})
    dump("intersections.json", intersections)
    dump("buildings.json", buildings)
    dump("landuse.json", landuse)
    dump("waterways.json", {"polygons": water_polys, "lines": water_lines})
    dump("pois.json", pois)

    center_lat = round((23.695 + 23.882) / 2, 6)
    center_lon = round((90.345 + 90.445) / 2, 6)
    osm_ts = roads_raw.get("osm3s", {}).get("timestamp_osm_base", "")
    metadata = {
        "version": 1,
        "city": "dhaka-core",
        "bbox": {"south": 23.695, "west": 90.345, "north": 23.882, "east": 90.445},
        "buildingCoverage": "Dense 500m-pocket building footprints around each named area (see BUILDING_POCKETS in fetch_dhaka_osm.py); roads/water/POIs cover the full bbox. Areas between pockets are road-only with land-use ground cover.",
        "origin": {"lat": LAT0, "lon": LON0},
        "crs": "Local ENU tangent plane (x east, z south in world view; north = -Z), "
               f"Earth radius {R_EARTH} m. Identical formula in scripts/osm/process_dhaka_osm.py and src/geo/GeoCoordinates.ts.",
        "source": "OpenStreetMap via Overpass API (overpass-api.de)",
        "attribution": "© OpenStreetMap contributors, ODbL https://www.openstreetmap.org/copyright",
        "downloadDate": osm_ts,
        "areasCovered": ["Motijheel", "Gulistan", "Paltan", "Shahbagh", "Ramna", "Farmgate", "Dhanmondi", "Mirpur", "South Uttara", "Banani", "Mohakhali", "Badda", "Jatrabari", "Mohammadpur", "Gulshan"],
        "areasPartial": ["Roads/water/POIs cover the full greater-Dhaka bbox; dense building footprints are concentrated in named-area pockets (see buildingCoverage)."],
        "chunking": {"chunkSizeM": CHUNK_SIZE, "minX": round(min_x, 1), "minZ": round(min_z, 1),
                     "cols": cols, "rows": rows, "cells": manifest_cells},
        "counts": {"roadEdges": len(edges), "nodes": len(nodes), "intersections": len(intersections),
                   "signalNodes": len(signal_nodes), "buildings": len(buildings),
                   "landuse": len(landuse), "waterPolygons": len(water_polys),
                   "waterLines": len(water_lines), "pois": len(pois)},
        "heightNote": "building height source codes: 0=OSM height tag, 1=derived from building:levels "
                      "(levels*3.1+2.8 m estimate), 2=procedural at runtime (seeded by OSM id, NOT a measurement).",
        "centerApprox": {"lat": center_lat, "lon": center_lon},
    }
    dump("map-metadata.json", metadata)
    print(json.dumps(metadata["counts"], indent=1))
    print(f"chunks: {len(manifest_cells)} cols={cols} rows={rows} bounds x[{min_x:.0f},{max_x:.0f}] z[{min_z:.0f},{max_z:.0f}]")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
