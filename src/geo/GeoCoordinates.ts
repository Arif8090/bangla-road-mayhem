import * as THREE from 'three';

/**
 * Geographic <-> world conversion for the Dhaka OSM map package.
 *
 * Local ENU tangent plane about ORIGIN (bbox centre of the core extraction):
 *   x = (lon - lon0) * cos(lat0) * R * PI/180        (east, metres)
 *   z = -(lat - lat0) * R * PI/180                    (south positive in world view; north = -Z)
 * This is the identical formula used by scripts/osm/process_dhaka_osm.py, so
 * precomputed ENU geometry in the JSON assets matches runtime conversions.
 * Validated against haversine on real OSM node pairs: worst error 0.04%
 * over the ~5 km core area (see scripts/osm/validate_geo.py).
 */
export const DHAKA_ORIGIN = { lat: 23.745, lon: 90.41 };
export const EARTH_RADIUS_M = 6371008.8;

const COS_LAT0 = Math.cos(THREE.MathUtils.degToRad(DHAKA_ORIGIN.lat));
const METERS_PER_DEG = EARTH_RADIUS_M * (Math.PI / 180);

export interface LatLon {
  lat: number;
  lon: number;
}

export function latLonToWorld(lat: number, lon: number, out = new THREE.Vector3()): THREE.Vector3 {
  out.set(
    (lon - DHAKA_ORIGIN.lon) * COS_LAT0 * METERS_PER_DEG,
    0,
    -(lat - DHAKA_ORIGIN.lat) * METERS_PER_DEG,
  );
  return out;
}

export function worldToLatLon(x: number, z: number): LatLon {
  return {
    lat: DHAKA_ORIGIN.lat - z / METERS_PER_DEG,
    lon: DHAKA_ORIGIN.lon + x / (COS_LAT0 * METERS_PER_DEG),
  };
}

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = THREE.MathUtils.degToRad(lat2 - lat1);
  const dLon = THREE.MathUtils.degToRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(THREE.MathUtils.degToRad(lat1)) * Math.cos(THREE.MathUtils.degToRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

/** Compass bearing (deg, 0=N, clockwise) between two world points. */
export function bearingDeg(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  let deg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  if (deg < 0) deg += 360;
  return deg;
}

export function normalizeAngleDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

/**
 * Sanity check against two real, well-known Dhaka coordinates
 * (Motijheel → Shahbagh). Returns worst relative ENU-vs-haversine error.
 */
export function geoSelfTestError(): number {
  const a = { lat: 23.7331, lon: 90.4171 }; // Motijheel
  const b = { lat: 23.7371, lon: 90.3953 }; // Shahbagh
  const wa = latLonToWorld(a.lat, a.lon);
  const wb = latLonToWorld(b.lat, b.lon);
  const enuDist = Math.hypot(wa.x - wb.x, wa.z - wb.z);
  const havDist = haversineMeters(a.lat, a.lon, b.lat, b.lon);
  return Math.abs(enuDist - havDist) / havDist;
}
