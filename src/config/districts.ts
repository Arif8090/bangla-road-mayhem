import { DistrictDef } from '../types';

/**
 * World layout constants (Right-handed Y-up, meters).
 * Road grid:
 *   Vertical roads (running along Z) at X = -240, -120, 0, 120, 240
 *   Horizontal roads (running along X) at Z = -240, -120, 0, 120, 240
 * Road width = 16m (4 lanes / wide Dhaka urban avenue), sidewalks = 4m each side.
 */
export const BLOCK_SIZE = 120;
export const GRID_INDICES = [-2, -1, 0, 1, 2];
export const ROAD_COORDS = GRID_INDICES.map((i) => i * BLOCK_SIZE); // -240, -120, 0, 120, 240
export const ROAD_WIDTH = 16;
export const SIDEWALK_WIDTH = 4.2;
export const WORLD_HALF_EXTENT = 300;
export const FLYOVER_START_Z = -90;
export const FLYOVER_END_Z = -270;
export const FLYOVER_X = 0;
export const FLYOVER_HEIGHT = 6.2;

export const DISTRICTS: DistrictDef[] = [
  {
    id: 'motijheel',
    nameBn: 'মতিঝিল বাণিজ্যিক সড়ক',
    nameEn: 'Commercial Market Road',
    descBn: 'অফিস, ব্যাংক আর ব্যস্ত চায়ের দোকানের এলাকা',
    spawnX: 3.5,
    spawnZ: 85,
    spawnYaw: 0,
    centerX: 0,
    centerZ: 0,
    radius: 75,
    tint: '#e8d5b0',
    buildingDensity: 1.0,
    trafficBoost: 1.15,
  },
  {
    id: 'dhanmondi',
    nameBn: 'ধানমন্ডি আবাসিক গলি',
    nameEn: 'Residential Street',
    descBn: 'গাছপালা, অ্যাপার্টমেন্ট ও শান্ত আবাসিক রাস্তা',
    spawnX: -116.5,
    spawnZ: 60,
    spawnYaw: 0,
    centerX: -120,
    centerZ: 0,
    radius: 70,
    tint: '#cce0c6',
    buildingDensity: 0.78,
    trafficBoost: 0.9,
  },
  {
    id: 'mirpur',
    nameBn: 'মিরপুর মেইন রোড',
    nameEn: 'Busy Main Road',
    descBn: 'চওড়া রাস্তা, বাস-ট্রাকের দাপট আর ভিড়',
    spawnX: 3.5,
    spawnZ: 185,
    spawnYaw: 0,
    centerX: 0,
    centerZ: 120,
    radius: 75,
    tint: '#dfd0bc',
    buildingDensity: 0.95,
    trafficBoost: 1.3,
  },
  {
    id: 'newmarket',
    nameBn: 'নিউমার্কেট শপিং এলাকা',
    nameEn: 'Shopping District',
    descBn: 'দোকান, রঙিন সাইনবোর্ড আর কেনাকাটার জমজমাট ভিড়',
    spawnX: -120,
    spawnZ: 123.5,
    spawnYaw: Math.PI / 2,
    centerX: -120,
    centerZ: 120,
    radius: 70,
    tint: '#f2c9d8',
    buildingDensity: 1.0,
    trafficBoost: 1.2,
  },
  {
    id: 'sayedabad',
    nameBn: 'সায়েদাবাদ বাস টার্মিনাল',
    nameEn: 'Bus Terminal',
    descBn: 'দূরপাল্লার বাস ও ট্রাকের ভয়ংকর জ্যাম',
    spawnX: 123.5,
    spawnZ: 180,
    spawnYaw: 0,
    centerX: 120,
    centerZ: 120,
    radius: 75,
    tint: '#e6c5a3',
    buildingDensity: 0.85,
    trafficBoost: 1.4,
  },
  {
    id: 'karwanbazar',
    nameBn: 'কাওরান বাজার',
    nameEn: 'Local Bazaar',
    descBn: 'সবজি-মাছের বাজার, ভ্যান আর পথচারীর ভিড়',
    spawnX: 123.5,
    spawnZ: 45,
    spawnYaw: 0,
    centerX: 120,
    centerZ: 0,
    radius: 70,
    tint: '#ead79f',
    buildingDensity: 0.95,
    trafficBoost: 1.25,
  },
  {
    id: 'olddhaka',
    nameBn: 'পুরান ঢাকা সরু গলি',
    nameEn: 'Narrow Street',
    descBn: 'ঐতিহ্যবাহী ভবন, বিরিয়ানির ঘ্রাণ ও ঘন বৈদ্যুতিক তার',
    spawnX: -236.5,
    spawnZ: 185,
    spawnYaw: 0,
    centerX: -240,
    centerZ: 120,
    radius: 70,
    tint: '#e0b394',
    buildingDensity: 1.0,
    trafficBoost: 1.05,
  },
  {
    id: 'farmgate_flyover',
    nameBn: 'ফার্মগেট ফ্লাইওভার',
    nameEn: 'Flyover',
    descBn: 'উঁচু ফ্লাইওভার দিয়ে দ্রুতগতিতে ছুটে চলুন',
    spawnX: 3.5,
    spawnZ: -35,
    spawnYaw: 0,
    centerX: 0,
    centerZ: -150,
    radius: 75,
    tint: '#cbd8e6',
    buildingDensity: 0.9,
    trafficBoost: 1.2,
  },
  {
    id: 'shahbagh',
    nameBn: 'শাহবাগ মোড়',
    nameEn: 'Major Intersection',
    descBn: 'চার রাস্তার ব্যস্ত সিগন্যাল মোড়',
    spawnX: 60,
    spawnZ: -116.5,
    spawnYaw: Math.PI / 2,
    centerX: 0,
    centerZ: -120,
    radius: 65,
    tint: '#d9d9e8',
    buildingDensity: 0.85,
    trafficBoost: 1.35,
  },
  {
    id: 'hatirjheel',
    nameBn: 'হাতিরঝিল রিভারসাইড রোড',
    nameEn: 'Riverside Road',
    descBn: 'লেকের ধার ঘেঁষে খোলামেলা বাতাস আর সুন্দর সড়ক',
    spawnX: 243.5,
    spawnZ: -40,
    spawnYaw: 0,
    centerX: 240,
    centerZ: -120,
    radius: 85,
    tint: '#a7dce6',
    buildingDensity: 0.55,
    trafficBoost: 0.85,
  },
];

export function getDistrictAt(x: number, z: number): DistrictDef {
  let best = DISTRICTS[0];
  let bestDist = Infinity;
  for (const d of DISTRICTS) {
    const dist = Math.hypot(x - d.centerX, z - d.centerZ);
    if (dist < bestDist) {
      bestDist = dist;
      best = d;
    }
  }
  return best;
}

export function getDistrictById(id: string): DistrictDef {
  return DISTRICTS.find((d) => d.id === id) ?? DISTRICTS[0];
}
