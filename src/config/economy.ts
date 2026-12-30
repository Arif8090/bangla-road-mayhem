import * as THREE from 'three';

/**
 * Passenger + wallet economy configuration.
 * These are GAME economy values — configurable by design, not claims
 * about real-world Dhaka fares or charging prices.
 */

/** Rear bench seat assignments (vehicle-local, metres). Bench spans x −0.68..0.68. */
export const PASSENGER_SEATS: Array<{ index: number; nameBn: string; local: THREE.Vector3; color: string }> = [
  { index: 1, nameBn: 'বাম দিকের সিট', local: new THREE.Vector3(-0.44, 0.26, 1.12), color: '#4da3ff' },
  { index: 2, nameBn: 'মাঝের সিট', local: new THREE.Vector3(0, 0.26, 1.12), color: '#3dff95' },
  { index: 3, nameBn: 'ডান দিকের সিট', local: new THREE.Vector3(0.44, 0.26, 1.12), color: '#ff9f2e' },
];

export const MAX_PASSENGERS = 3;

/** Base fare formula (used when no route-specific fare exists). */
export const FARE_BASE = 30;
export const FARE_PER_KM = 14;
export const FARE_MIN = 50;

/**
 * Route-specific fares by destination zone (matched by Bengali/English name
 * containment, case-insensitive). When a destination matches a zone, this
 * configured fare takes priority over the distance formula.
 */
export const ROUTE_FARES: Array<{ zone: string; nameBn: string; fare: number }> = [
  { zone: 'motijheel', nameBn: 'মতিঝিল', fare: 140 },
  { zone: 'গুলিস্তান', nameBn: 'গুলিস্তান', fare: 120 },
  { zone: 'gulistan', nameBn: 'গুলিস্তান', fare: 120 },
  { zone: 'paltan', nameBn: 'পল্টন', fare: 130 },
  { zone: 'পল্টন', nameBn: 'পল্টন', fare: 130 },
  { zone: 'farmgate', nameBn: 'ফার্মগেট', fare: 160 },
  { zone: 'ফার্মগেট', nameBn: 'ফার্মগেট', fare: 160 },
  { zone: 'shahbagh', nameBn: 'শাহবাগ', fare: 110 },
  { zone: 'শাহবাগ', nameBn: 'শাহবাগ', fare: 110 },
  { zone: 'dhanmondi', nameBn: 'ধানমন্ডি', fare: 180 },
  { zone: 'ধানমন্ডি', nameBn: 'ধানমন্ডি', fare: 180 },
  { zone: 'mirpur', nameBn: 'মিরপুর', fare: 260 },
  { zone: 'মিরপুর', nameBn: 'মিরপুর', fare: 260 },
  { zone: 'uttara', nameBn: 'উত্তরা', fare: 340 },
  { zone: 'উত্তরা', nameBn: 'উত্তরা', fare: 340 },
  { zone: 'mohakhali', nameBn: 'মহাখালী', fare: 230 },
  { zone: 'মহাখালী', nameBn: 'মহাখালী', fare: 230 },
  { zone: 'banani', nameBn: 'বনানী', fare: 210 },
  { zone: 'বনানী', nameBn: 'বনানী', fare: 210 },
  { zone: 'badda', nameBn: 'বাড্ডা', fare: 240 },
  { zone: 'বাড্ডা', nameBn: 'বাড্ডা', fare: 240 },
  { zone: 'jatrabari', nameBn: 'যাত্রাবাড়ী', fare: 190 },
  { zone: 'যাত্রাবাড়ী', nameBn: 'যাত্রাবাড়ী', fare: 190 },
  { zone: 'mohammadpur', nameBn: 'মোহাম্মদপুর', fare: 230 },
  { zone: 'মোহাম্মদপুর', nameBn: 'মোহাম্মদপুর', fare: 230 },
];

export function zoneForDestination(destNameBn: string): { zone: string; nameBn: string; fare: number } | null {
  const hay = destNameBn.toLowerCase();
  for (const entry of ROUTE_FARES) {
    if (hay.includes(entry.zone.toLowerCase())) return entry;
  }
  return null;
}

/**
 * Fare for a trip: configured route fare wins when the destination matches a
 * zone; otherwise base + per-km × area factor. Rounded to ৳5, minimum FARE_MIN.
 */
export function fareForTrip(destNameBn: string, distanceM: number, areaFactor = 1): number {
  const zone = zoneForDestination(destNameBn);
  if (zone) return Math.max(FARE_MIN, zone.fare);
  const raw = FARE_BASE + (distanceM / 1000) * FARE_PER_KM * areaFactor;
  return Math.max(FARE_MIN, Math.round(raw / 5) * 5);
}

export function fareForDistance(distanceM: number, areaFactor = 1): number {
  const raw = FARE_BASE + (distanceM / 1000) * FARE_PER_KM * areaFactor;
  return Math.max(FARE_MIN, Math.round(raw / 5) * 5);
}

/** Charging prices (game economy): Taka per kWh by station type. */
export const CHARGING_PRICE_PER_KWH: Record<string, number> = {
  shop: 520,
  garage: 430,
  station: 340,
};
export const CHARGING_EFFICIENCY = 0.88;

export function batteryCapacityKwh(batteryLevel: number): number {
  return 0.42 * (1 + (batteryLevel - 1) * 0.18);
}

/** Taka per battery-percent for a station type at a battery upgrade level. */
export function chargingCostPerPct(stationType: string | undefined, batteryLevel: number): number {
  const price = CHARGING_PRICE_PER_KWH[stationType ?? 'garage'] ?? CHARGING_PRICE_PER_KWH.garage;
  return (batteryCapacityKwh(batteryLevel) * price) / 100 / CHARGING_EFFICIENCY;
}

export function chargingCostEstimate(
  stationType: string | undefined,
  batteryLevel: number,
  fromPct: number,
  targetPct: number,
): number {
  return Math.max(0, Math.round((targetPct - fromPct) * chargingCostPerPct(stationType, batteryLevel)));
}

let txnCounter = 0;
export function makeTransactionId(prefix: string): string {
  txnCounter++;
  return `${prefix}_${Date.now().toString(36)}_${txnCounter}_${Math.floor(Math.random() * 1e6).toString(36)}`;
}
