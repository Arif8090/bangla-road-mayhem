#!/usr/bin/env python3
"""Fetch Dhaka OSM data from Overpass API for Mamar Rasta BD v2.

Layers: roads (with traffic_signals nodes), building footprints,
landuse/leisure/natural water polygons, waterways, POIs.
Raw JSON is saved under data/raw/ (never shipped). Processed output
is produced by process_dhaka_osm.py into public/assets/maps/dhaka/.

Source: OpenStreetMap contributors, ODbL. https://www.openstreetmap.org/copyright
"""
import json
import os
import sys
import time
import urllib.parse
import urllib.request

# Greater-Dhaka road bbox (roads/water/POIs): connects all target areas.
# (south, west, north, east)
BBOX = (23.695, 90.345, 23.882, 90.445)
S, W, N, E = BBOX
B = f"{S},{W},{N},{E}"

# Dense-building pockets around each named area (buildings for the full
# 200 km^2 bbox would be ~287k ways; pockets keep the package tractable
# while every named area gets real footprints). (south, west, north, east)
BUILDING_POCKETS = [
    (23.728, 90.392, 23.772, 90.428),  # core: Motijheel/Gulistan/Paltan/Shahbagh/Ramna/Farmgate S
    (23.752, 90.38, 23.772, 90.40),    # Farmgate full
    (23.738, 90.36, 23.762, 90.385),   # Dhanmondi
    (23.758, 90.352, 23.775, 90.372),  # Mohammadpur
    (23.783, 90.345, 23.803, 90.365),  # Mirpur
    (23.862, 90.395, 23.882, 90.415),  # Uttara (south)
    (23.785, 90.40, 23.80, 90.42),     # Banani
    (23.768, 90.398, 23.785, 90.425),  # Mohakhali / Gulshan
    (23.768, 90.425, 23.785, 90.445),  # Badda
    (23.695, 90.425, 23.712, 90.445),  # Jatrabari
]
BP = ";".join(f'way["building"]({s},{w},{n},{e})' for (s, w, n, e) in BUILDING_POCKETS)

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

QUERIES = {
    "roads": f"""
[out:json][timeout:850];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link|living_street|service|pedestrian)$"]["access"!~"^(private|no)$"]({B});
  node["highway"="traffic_signals"]({B});
);
out geom;
""",
    "buildings": f"""
[out:json][timeout:850];
(
  {BP};
);
out geom;
""",
    "landuse_water": f"""
[out:json][timeout:850];
(
  way["landuse"]({B});
  way["leisure"]({B});
  way["natural"~"^(water|wetland|beach)$"]({B});
  way["waterway"]({B});
);
out geom;
""",
    "pois": f"""
[out:json][timeout:850];
(
  node["amenity"~"^(cafe|restaurant|fast_food|marketplace|fuel|bus_station|school|hospital|place_of_worship|market)$"]({B});
  way["amenity"~"^(cafe|restaurant|fast_food|marketplace|fuel|bus_station|school|hospital|place_of_worship|market)$"]({B});
  node["tourism"]({B});
  node["public_transport"="station"]({B});
);
out geom;
""",
}


def fetch(name: str, query: str) -> dict:
    data = urllib.parse.urlencode({"data": query}).encode()
    last_err = None
    for attempt in range(3):
        url = ENDPOINTS[attempt % len(ENDPOINTS)]
        req = urllib.request.Request(
            url,
            data=data,
            headers={"User-Agent": "MamarRastaBD/2.0 osm-pipeline (education game project)", "Accept-Encoding": "gzip"},
        )
        try:
            print(f"[{name}] attempt {attempt + 1} -> {url}", flush=True)
            with urllib.request.urlopen(req, timeout=950) as resp:
                raw = resp.read()
                if resp.headers.get("Content-Encoding") == "gzip":
                    import gzip

                    raw = gzip.decompress(raw)
            parsed = json.loads(raw.decode("utf-8"))
            count = len(parsed.get("elements", []))
            print(f"[{name}] OK {count} elements, {len(raw) / 1e6:.1f} MB", flush=True)
            return parsed
        except Exception as exc:  # noqa: BLE001 - retry on any network/parse failure
            last_err = exc
            print(f"[{name}] failed: {exc}; retrying...", flush=True)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {name}: {last_err}")


def main() -> int:
    out_dir = os.path.join(os.path.dirname(__file__), "..", "..", "data", "raw")
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    only = sys.argv[1] if len(sys.argv) > 1 else None
    for name, query in QUERIES.items():
        if only and only != name:
            continue
        parsed = fetch(name, query)
        path = os.path.join(out_dir, f"{name}.json")
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(parsed, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"[{name}] saved {path}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
