import { ChargerLocation } from '../types';
import {
  ROAD_COORDS,
  ROAD_WIDTH,
  FLYOVER_START_Z,
  FLYOVER_END_Z,
  FLYOVER_X,
  FLYOVER_HEIGHT,
  WORLD_HALF_EXTENT,
} from '../config/districts';

export const CHARGER_LOCATIONS: ChargerLocation[] = [
  { id: 'chg_motijheel', x: 11.2, z: 42, districtId: 'motijheel', nameBn: 'মতিঝিল চার্জিং পয়েন্ট' },
  { id: 'chg_mirpur', x: -11.2, z: 162, districtId: 'mirpur', nameBn: 'মিরপুর ব্যাটারি হাব' },
  { id: 'chg_dhanmondi', x: -108.8, z: 32, districtId: 'dhanmondi', nameBn: 'ধানমন্ডি ই-চার্জ' },
  { id: 'chg_newmarket', x: -158, z: 131.2, districtId: 'newmarket', nameBn: 'নিউমার্কেট চার্জার' },
  { id: 'chg_sayedabad', x: 131.2, z: 155, districtId: 'sayedabad', nameBn: 'সায়েদাবাদ পাওয়ার স্টেশন' },
  { id: 'chg_karwan', x: 108.8, z: 22, districtId: 'karwanbazar', nameBn: 'কাওরান বাজার চার্জ' },
  { id: 'chg_shahbagh', x: 48, z: -108.8, districtId: 'shahbagh', nameBn: 'শাহবাগ ফাস্ট চার্জ' },
  { id: 'chg_hatirjheel', x: 228.8, z: -72, districtId: 'hatirjheel', nameBn: 'হাতিরঝিল সোলার চার্জ' },
  { id: 'chg_olddhaka', x: -228.8, z: 145, districtId: 'olddhaka', nameBn: 'পুরান ঢাকা চার্জ পয়েন্ট' },
];

// In-game fictional station metadata (names/types are presentation, not verified sites).
CHARGER_LOCATIONS.forEach((c, i) => {
  c.type = i % 3 === 0 ? 'station' : i % 3 === 1 ? 'garage' : 'shop';
  c.bays = c.type === 'station' ? 4 : c.type === 'garage' ? 3 : 1;
  c.fictional = true;
});

export class RoadSystem {
  public readonly roadCoords = ROAD_COORDS;
  public readonly roadWidth = ROAD_WIDTH;
  public readonly chargers = CHARGER_LOCATIONS;

  /**
   * Returns ground elevation Y at world (x, z), including the elevated Farmgate Flyover.
   */
  public getGroundHeight(x: number, z: number, currentY = 0): number {
    // Check flyover deck/ramps along X = FLYOVER_X, Z in [FLYOVER_END_Z, FLYOVER_START_Z]
    const halfW = 4.6;
    if (Math.abs(x - FLYOVER_X) <= halfW && z <= FLYOVER_START_Z && z >= FLYOVER_END_Z) {
      const rampLen = 44;
      let flyY = FLYOVER_HEIGHT;
      if (z > FLYOVER_START_Z - rampLen) {
        const t = (FLYOVER_START_Z - z) / rampLen;
        flyY = FLYOVER_HEIGHT * t * t * (3 - 2 * t); // smoothstep ramp up
      } else if (z < FLYOVER_END_Z + rampLen) {
        const t = (z - FLYOVER_END_Z) / rampLen;
        flyY = FLYOVER_HEIGHT * t * t * (3 - 2 * t); // smoothstep ramp down
      }
      // If driving near/on deck level OR on entry/exit ramp, snap onto flyover deck
      if (flyY < 1.8 || Math.abs(currentY - flyY) < 2.2) {
        return flyY;
      }
    }
    return 0;
  }

  public isOnRoad(x: number, z: number): boolean {
    const half = this.roadWidth / 2 + 0.5;
    for (const rx of this.roadCoords) {
      if (Math.abs(x - rx) <= half && Math.abs(z) <= WORLD_HALF_EXTENT) return true;
    }
    for (const rz of this.roadCoords) {
      if (Math.abs(z - rz) <= half && Math.abs(x) <= WORLD_HALF_EXTENT) return true;
    }
    return false;
  }

  public findNearestCharger(x: number, z: number): { charger: ChargerLocation; distance: number; angle: number } {
    let best = this.chargers[0];
    let bestDist = Infinity;
    for (const c of this.chargers) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    const angle = Math.atan2(best.x - x, -(best.z - z));
    return { charger: best, distance: bestDist, angle };
  }

  public isNearIntersection(x: number, z: number, pad = 10): boolean {
    let nearX = false;
    let nearZ = false;
    for (const rx of this.roadCoords) {
      if (Math.abs(x - rx) <= pad) {
        nearX = true;
        break;
      }
    }
    for (const rz of this.roadCoords) {
      if (Math.abs(z - rz) <= pad) {
        nearZ = true;
        break;
      }
    }
    return nearX && nearZ;
  }
}
