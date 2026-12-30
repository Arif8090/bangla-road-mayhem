import * as THREE from 'three';
import { TrafficDensity, VehicleKind } from '../types';
import { ROAD_COORDS, WORLD_HALF_EXTENT } from '../config/districts';
import { TrafficUnit, createTrafficMesh } from './TrafficVehicle';

const DENSITY_COUNT: Record<TrafficDensity, number> = {
  low: 14,
  medium: 24,
  high: 36,
  extreme: 48,
};

const VEHICLE_WEIGHTS: VehicleKind[] = [
  'car', 'car', 'car',
  'cng', 'cng', 'cng',
  'auto', 'auto',
  'motorcycle', 'motorcycle',
  'rickshaw', 'rickshaw',
  'van',
  'bus', 'bus',
  'truck',
];

export class TrafficManager {
  public readonly units: TrafficUnit[] = [];
  public readonly root = new THREE.Group();
  private scene: THREE.Scene;
  private targetCount = 24;

  constructor(scene: THREE.Scene, density: TrafficDensity) {
    this.scene = scene;
    this.root.name = 'GridTraffic';
    this.scene.add(this.root);
    this.setDensity(density);
  }

  public setDensity(density: TrafficDensity): void {
    this.targetCount = DENSITY_COUNT[density];
    while (this.units.length > this.targetCount) {
      const u = this.units.pop()!;
      this.root.remove(u.mesh);
    }
  }

  public reset(playerPos: THREE.Vector3): void {
    for (const u of this.units) {
      this.root.remove(u.mesh);
    }
    this.units.length = 0;
    for (let i = 0; i < this.targetCount; i++) {
      this.spawnOne(playerPos, 28 + Math.random() * 115);
    }
  }

  private spawnOne(playerPos: THREE.Vector3, minDist: number): void {
    const kind = VEHICLE_WEIGHTS[Math.floor(Math.random() * VEHICLE_WEIGHTS.length)];
    const { mesh, w, d, lethal, wheels } = createTrafficMesh(kind);
    const axis: 'x' | 'z' = Math.random() < 0.5 ? 'z' : 'x';
    const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;

    // Choose road nearest player with slight variety
    const sortedRoads = [...ROAD_COORDS].sort((a, b) =>
      Math.abs((axis === 'z' ? playerPos.x : playerPos.z) - a) -
      Math.abs((axis === 'z' ? playerPos.x : playerPos.z) - b),
    );
    const roadCoord = sortedRoads[Math.random() < 0.65 ? 0 : Math.min(1, sortedRoads.length - 1)];
    const laneOffset = dir * (kind === 'rickshaw' ? 5.8 : 3.2 + (Math.random() < 0.4 ? 2.1 : 0));
    const laneCoord = roadCoord + laneOffset;

    const alongBase = axis === 'z' ? playerPos.z : playerPos.x;
    const sign = Math.random() < 0.6 ? -1 : 1;
    let along = alongBase + sign * (minDist + Math.random() * 95);
    along = THREE.MathUtils.clamp(along, -WORLD_HALF_EXTENT + 20, WORLD_HALF_EXTENT - 20);

    if (axis === 'z') {
      mesh.position.set(laneCoord, 0, along);
      mesh.rotation.y = dir === 1 ? Math.PI : 0;
    } else {
      mesh.position.set(along, 0, laneCoord);
      mesh.rotation.y = dir === 1 ? -Math.PI / 2 : Math.PI / 2;
    }

    const baseSpeed =
      kind === 'motorcycle' ? 11 + Math.random() * 5 :
      kind === 'rickshaw' ? 4.2 + Math.random() * 1.8 :
      kind === 'bus' || kind === 'truck' ? 8 + Math.random() * 3.5 :
      8.5 + Math.random() * 4.5;

    this.root.add(mesh);
    this.units.push({
      mesh,
      kind,
      w,
      d,
      axis,
      dir,
      laneCoord,
      speed: baseSpeed,
      baseSpeed,
      lethal,
      hitCooldown: 0,
      panicTimer: 0,
      wheels,
    });
  }

  public scareNearby(origin: THREE.Vector3, radius: number): void {
    for (const u of this.units) {
      const dist = Math.hypot(u.mesh.position.x - origin.x, u.mesh.position.z - origin.z);
      if (dist < radius) {
        u.panicTimer = 1.6;
        if (!u.lethal) {
          // Small vehicles swerve slightly outward when honked/sound-bombed!
          u.laneCoord += u.dir * 0.9;
        }
      }
    }
  }

  public update(dt: number, playerPos: THREE.Vector3, greenAxis: 'x' | 'z'): void {
    // Top up traffic around player
    while (this.units.length < this.targetCount) {
      this.spawnOne(playerPos, 68);
    }

    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (u.hitCooldown > 0) u.hitCooldown -= dt;
      if (u.panicTimer > 0) u.panicTimer -= dt;

      // Remove if far from player
      const distPlayer = Math.hypot(u.mesh.position.x - playerPos.x, u.mesh.position.z - playerPos.z);
      if (distPlayer > 175) {
        this.root.remove(u.mesh);
        this.units.splice(i, 1);
        continue;
      }

      // Traffic signal slow/stop logic
      let targetSpeed = u.panicTimer > 0 ? u.baseSpeed * 1.4 : u.baseSpeed;
      if (u.axis !== greenAxis) {
        const posAlong = u.axis === 'z' ? u.mesh.position.z : u.mesh.position.x;
        for (const inter of ROAD_COORDS) {
          const delta = (inter - posAlong) * u.dir;
          if (delta > 8.5 && delta < 16) {
            targetSpeed = 0;
            break;
          }
        }
      }

      // Simple headway spacing against vehicles ahead on same lane
      for (let j = 0; j < this.units.length; j++) {
        if (i === j) continue;
        const other = this.units[j];
        if (other.axis !== u.axis || other.dir !== u.dir) continue;
        const lat = Math.abs(other.laneCoord - u.laneCoord);
        if (lat > 2.2) continue;
        const ahead =
          u.axis === 'z'
            ? (other.mesh.position.z - u.mesh.position.z) * u.dir
            : (other.mesh.position.x - u.mesh.position.x) * u.dir;
        if (ahead > 0 && ahead < (u.d + other.d) * 0.55 + 5.5) {
          targetSpeed = Math.min(targetSpeed, other.speed * 0.5);
        }
      }

      u.speed += (targetSpeed - u.speed) * Math.min(1, dt * 4.2);

      // Advance position
      const step = u.speed * u.dir * dt;
      if (u.axis === 'z') {
        u.mesh.position.z += step;
        u.mesh.position.x += (u.laneCoord - u.mesh.position.x) * Math.min(1, dt * 3);
        if (Math.abs(u.mesh.position.z) > WORLD_HALF_EXTENT - 14) {
          u.dir = (u.dir * -1) as 1 | -1;
          u.mesh.rotation.y = u.dir === 1 ? Math.PI : 0;
        }
      } else {
        u.mesh.position.x += step;
        u.mesh.position.z += (u.laneCoord - u.mesh.position.z) * Math.min(1, dt * 3);
        if (Math.abs(u.mesh.position.x) > WORLD_HALF_EXTENT - 14) {
          u.dir = (u.dir * -1) as 1 | -1;
          u.mesh.rotation.y = u.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
        }
      }

      // Spin wheels
      const spin = u.speed * dt * 2.4;
      for (const w of u.wheels) w.rotation.x += spin;
    }
  }
}
