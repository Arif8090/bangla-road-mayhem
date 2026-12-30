import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { CollisionBox } from '../types';
import { WORLD_HALF_EXTENT } from '../config/districts';
import { RoadSystem } from '../world/RoadSystem';

export interface PhysicsHit {
  kind: CollisionBox['kind'] | 'boundary';
  normalX: number;
  normalZ: number;
  impactSpeed: number;
}

/**
 * Realistic three-wheel battery auto-rickshaw physics (SI units throughout).
 *
 * Fixed-timestep (120 Hz) longitudinal + bicycle-model lateral dynamics,
 * decoupled from rendering via an accumulator + interpolation:
 *   m·dv/dt = F_motor − F_roll − F_drag − F_brake − F_slope
 *   F_drag  = ½·ρ·Cd·A·v²
 *   F_roll  = Crr·m·g·cosθ
 *   F_slope = m·g·sinθ
 *   yawRate = v·tan(δ)/L   (grip-limited: |v·yawRate| ≤ μ·g)
 *
 * Electric motor: torque-limited at low speed, power-limited at high speed,
 * with a smooth nitro factor and battery-state-dependent power curve.
 */
export const VEHICLE_PARAMS = {
  massKg: 380,
  wheelbaseM: 2.16,          // front axle z=-1.24 to rear axle z=+0.92
  gravity: 9.81,
  airDensity: 1.225,
  dragCoeff: 0.58,
  frontalAreaM2: 1.9,
  crrRoad: 0.012,
  crrOffroad: 0.032,
  gripRoad: 0.85,
  gripOffroad: 0.55,
  baseMotorPowerW: 5200,
  powerPerEngineLevelW: 900,
  torqueForceBaseN: 1500,
  torqueForcePerLevelN: 150,
  brakeForceMaxN: 3000,
  reverseMaxSpeed: 7.5,
  batteryCapacityWh: 420,
  accessoryPowerW: 130,
  fixedStepSec: 1 / 120,
};

export class VehiclePhysics {
  private world: RAPIER.World | null = null;
  private ready = false;
  public pos = new THREE.Vector3(3.5, 0, 85);
  public yaw = 0; // 0 = facing -Z
  public speed = 0; // m/s (negative = reverse)
  /** Effective road-wheel steering angle δ (rad, + = left). */
  public steerAngle = 0;
  public pitchSlope = 0;

  // --- dynamic state (debug / game readouts) ---
  public longAccel = 0;
  public latAccel = 0;
  public yawRate = 0;
  public motorForceN = 0;
  public brakeForceN = 0;
  public rollingForceN = 0;
  public dragForceN = 0;
  public slopeForceN = 0;
  public slopeAngleRad = 0;
  public gripRatio = 0;
  public motorPowerW = 0;
  public suspensionX = 0;
  public suspensionVel = 0;
  public simTime = 0;
  public stepCount = 0;

  // --- interpolation (rendering reads these) ---
  public renderPos = new THREE.Vector3(3.5, 0, 85);
  public renderYaw = 0;
  private prevPos = new THREE.Vector3(3.5, 0, 85);
  private prevYaw = 0;
  private accumulator = 0;
  private nitroFactor = 0;
  private prevGroundY = 0;
  private lastHit: PhysicsHit | null = null;

  private colliders: CollisionBox[] = [];
  private roads: RoadSystem;
  private groundProvider: ((x: number, z: number, currentY: number) => number) | null = null;
  private onRoadProvider: ((x: number, z: number) => boolean) | null = null;
  private boundsOverride: { minX: number; maxX: number; minZ: number; maxZ: number } | null = null;
  private rapierChunkHandles = new Map<string, RAPIER.Collider[]>();

  constructor(roads: RoadSystem) {
    this.roads = roads;
  }

  public setGroundProvider(fn: ((x: number, z: number, currentY: number) => number) | null): void {
    this.groundProvider = fn;
  }

  public setOnRoadProvider(fn: ((x: number, z: number) => boolean) | null): void {
    this.onRoadProvider = fn;
  }

  public setBounds(b: { minX: number; maxX: number; minZ: number; maxZ: number } | null): void {
    this.boundsOverride = b;
  }

  public setColliders(boxes: CollisionBox[]): void {
    this.colliders = boxes;
  }

  public addStaticColliders(key: string, boxes: CollisionBox[]): void {
    if (!this.ready || !this.world) return;
    this.removeStaticColliders(key);
    const handles: RAPIER.Collider[] = [];
    for (const box of boxes) {
      const hx = Math.max(0.1, (box.maxX - box.minX) / 2);
      const hy = Math.max(0.1, (box.maxY - box.minY) / 2);
      const hz = Math.max(0.1, (box.maxZ - box.minZ) / 2);
      const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(
        (box.minX + box.maxX) / 2,
        (box.minY + box.maxY) / 2,
        (box.minZ + box.maxZ) / 2,
      );
      handles.push(this.world.createCollider(desc));
    }
    this.rapierChunkHandles.set(key, handles);
  }

  public removeStaticColliders(key: string): void {
    if (!this.world) return;
    const handles = this.rapierChunkHandles.get(key);
    if (!handles) return;
    for (const h of handles) this.world.removeCollider(h, true);
    this.rapierChunkHandles.delete(key);
  }

  public async init(colliders: CollisionBox[]): Promise<boolean> {
    this.colliders = colliders;
    try {
      await RAPIER.init();
      this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      const groundDesc = RAPIER.ColliderDesc.cuboid(WORLD_HALF_EXTENT + 800, 0.5, WORLD_HALF_EXTENT + 800).setTranslation(0, -0.5, 0);
      this.world.createCollider(groundDesc);
      for (const box of colliders) {
        const hx = Math.max(0.1, (box.maxX - box.minX) / 2);
        const hy = Math.max(0.1, (box.maxY - box.minY) / 2);
        const hz = Math.max(0.1, (box.maxZ - box.minZ) / 2);
        const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(
          (box.minX + box.maxX) / 2,
          (box.minY + box.maxY) / 2,
          (box.minZ + box.maxZ) / 2,
        );
        this.world.createCollider(desc);
      }
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('[VehiclePhysics] Rapier3D init fallback to analytical solver:', err);
      this.ready = false;
      return false;
    }
  }

  private groundAt(x: number, z: number, curY: number): number {
    return this.groundProvider ? this.groundProvider(x, z, curY) : this.roads.getGroundHeight(x, z, curY);
  }

  private isOnRoadNow(): boolean {
    return this.onRoadProvider ? this.onRoadProvider(this.pos.x, this.pos.z) : this.roads.isOnRoad(this.pos.x, this.pos.z);
  }

  public reset(x: number, z: number, yaw: number): void {
    const y = this.groundAt(x, z, 0);
    this.pos.set(x, y, z);
    this.prevPos.copy(this.pos);
    this.renderPos.copy(this.pos);
    this.yaw = yaw;
    this.prevYaw = yaw;
    this.renderYaw = yaw;
    this.speed = 0;
    this.steerAngle = 0;
    this.pitchSlope = 0;
    this.longAccel = 0;
    this.latAccel = 0;
    this.yawRate = 0;
    this.motorForceN = 0;
    this.brakeForceN = 0;
    this.rollingForceN = 0;
    this.dragForceN = 0;
    this.slopeForceN = 0;
    this.motorPowerW = 0;
    this.suspensionX = 0;
    this.suspensionVel = 0;
    this.prevGroundY = y;
    this.accumulator = 0;
    this.nitroFactor = 0;
    this.lastHit = null;
  }

  /**
   * Advance physics by a variable frame dt using fixed sub-steps.
   * `batteryFraction` is 0..1 (power curve derates near empty).
   * Returns the strongest collision hit this frame, if any.
   */
  public step(
    dt: number,
    throttle: number,
    brake: number,
    steerInput: number,
    nitroActive: boolean,
    engineLevel: number,
    handlingLevel: number,
    batteryFraction: number,
  ): PhysicsHit | null {
    this.prevPos.copy(this.pos);
    this.prevYaw = this.yaw;
    this.lastHit = null;

    const h = VEHICLE_PARAMS.fixedStepSec;
    this.accumulator = Math.min(this.accumulator + dt, 0.12);
    let steps = 0;
    while (this.accumulator >= h && steps < 16) {
      this.fixedStep(h, throttle, brake, steerInput, nitroActive, engineLevel, handlingLevel, batteryFraction);
      this.accumulator -= h;
      steps++;
    }
    if (steps >= 16) this.accumulator = 0; // avoid death spiral after hitches

    const alpha = THREE.MathUtils.clamp(this.accumulator / h, 0, 1);
    this.renderPos.lerpVectors(this.prevPos, this.pos, alpha);
    let dYaw = this.yaw - this.prevYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.renderYaw = this.prevYaw + dYaw * alpha;

    if (this.ready && this.world) {
      this.world.timestep = h;
      this.world.step();
    }
    return this.lastHit;
  }

  private batteryPowerFactor(frac: number): number {
    const f = THREE.MathUtils.clamp(frac, 0, 1);
    if (f <= 0.001) return 0.22;
    if (f < 0.1) return 0.45 + (f / 0.1) * 0.2;
    if (f < 0.25) return 0.75 + ((f - 0.1) / 0.15) * 0.25;
    return 1;
  }

  private fixedStep(
    h: number,
    throttle: number,
    brake: number,
    steerInput: number,
    nitroActive: boolean,
    engineLevel: number,
    handlingLevel: number,
    batteryFraction: number,
  ): void {
    const P = VEHICLE_PARAMS;
    const m = P.massKg;
    const g = P.gravity;
    this.simTime += h;
    this.stepCount++;

    // Smooth nitro engagement (no step change in force).
    const nitroTarget = nitroActive ? 1 : 0;
    this.nitroFactor += (nitroTarget - this.nitroFactor) * Math.min(1, h * 3.2);

    // --- Slope from ground sampling ahead/behind along heading ---
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const sampleDist = 1.2;
    const hAhead = this.groundAt(this.pos.x + fx * sampleDist, this.pos.z + fz * sampleDist, this.pos.y);
    const hBehind = this.groundAt(this.pos.x - fx * sampleDist, this.pos.z - fz * sampleDist, this.pos.y);
    // A height discontinuity means a crossing structure (flyover above/below),
    // not a drivable slope — treat as flat instead of a spurious cliff force.
    const heightJump = hAhead - hBehind;
    this.slopeAngleRad = Math.abs(heightJump) > 1.2
      ? 0
      : THREE.MathUtils.clamp(Math.atan2(heightJump, sampleDist * 2), -0.28, 0.28);
    const theta = this.slopeAngleRad;
    this.slopeForceN = m * g * Math.sin(theta);

    const onRoad = this.isOnRoadNow();
    const mu = (onRoad ? P.gripRoad : P.gripOffroad) + (handlingLevel - 1) * 0.012;
    const crr = onRoad ? P.crrRoad : P.crrOffroad;

    // --- Motor force (torque-limited low speed, power-limited high speed) ---
    const battFactor = this.batteryPowerFactor(batteryFraction);
    const powerScale = (1 + this.nitroFactor * 0.55) * battFactor;
    const maxPower = (P.baseMotorPowerW + (engineLevel - 1) * P.powerPerEngineLevelW) * powerScale;
    const torqueForceCap = (P.torqueForceBaseN + (engineLevel - 1) * P.torqueForcePerLevelN) * (1 + this.nitroFactor * 0.7);
    const vAbs = Math.abs(this.speed);
    const powerLimitedForce = maxPower / Math.max(vAbs, 0.6);
    let motorForceCap = Math.min(torqueForceCap, powerLimitedForce);

    let motorForce = 0;
    let brakeForce = 0;
    const reversing = brake > 0.01 && this.speed <= 0.6;
    if (throttle > 0.01) {
      motorForce = motorForceCap * throttle;
    } else if (reversing) {
      motorForce = -motorForceCap * 0.45 * brake;
      if (this.speed <= -P.reverseMaxSpeed) motorForce = 0;
    }
    // Braking (forward motion only; reverse handled above).
    if (brake > 0.01 && this.speed > 0.05) {
      const brakeCap = Math.min(P.brakeForceMaxN + (handlingLevel - 1) * 150, mu * m * g * 0.92);
      brakeForce = brakeCap * brake;
    }

    const dragForce = 0.5 * P.airDensity * P.dragCoeff * P.frontalAreaM2 * this.speed * vAbs;
    const rollingForce = Math.sign(this.speed) * crr * m * g * Math.cos(theta);

    let netForce = motorForce - brakeForce * Math.sign(this.speed || 1) - rollingForce - dragForce - this.slopeForceN;
    this.longAccel = netForce / m;
    const prevSpeed = this.speed;
    this.speed += this.longAccel * h;
    if (brake > 0.01 && prevSpeed > 0 && this.speed < 0) this.speed = 0;
    // Static hold: at standstill with no motor/brake input, resistance forces
    // (rolling + slope below static threshold) hold the vehicle instead of
    // letting it creep backwards/forwards.
    if (throttle <= 0.01 && brake <= 0.01 && Math.abs(prevSpeed) < 0.35) {
      const staticThreshold = P.crrRoad * m * g * 1.6;
      if (Math.abs(netForce) < staticThreshold) {
        this.speed = 0;
        this.longAccel = 0;
        netForce = 0;
      }
    }
    this.speed = THREE.MathUtils.clamp(this.speed, -P.reverseMaxSpeed - 2, 32);

    this.motorForceN = motorForce;
    this.brakeForceN = brakeForce;
    this.dragForceN = dragForce;
    this.rollingForceN = rollingForce;
    this.motorPowerW = Math.abs(motorForce * this.speed) + (throttle > 0.01 || brake > 0.01 ? P.accessoryPowerW : P.accessoryPowerW * 0.45);

    // --- Steering: progressive, speed-sensitive bicycle model ---
    const steerTargetMax = (0.16 + 0.46 * Math.exp(-vAbs / 6.5)) * (0.94 + handlingLevel * 0.03);
    const deltaTarget = THREE.MathUtils.clamp(steerInput, -1, 1) * steerTargetMax;
    const steerRate = (3.2 / (1 + vAbs / 18)) * (0.85 + handlingLevel * 0.06);
    this.steerAngle += THREE.MathUtils.clamp(deltaTarget - this.steerAngle, -steerRate * h, steerRate * h);

    let yawRate = (this.speed * Math.tan(this.steerAngle)) / P.wheelbaseM;
    // Grip limit: lateral acceleration cannot exceed mu*g (tire saturation / understeer).
    const maxLat = mu * g;
    let latAccel = this.speed * yawRate;
    if (Math.abs(latAccel) > maxLat && Math.abs(this.speed) > 0.01) {
      yawRate = Math.sign(yawRate) * (maxLat / Math.abs(this.speed));
      latAccel = this.speed * yawRate;
    }
    this.yawRate = yawRate;
    this.latAccel = latAccel;
    this.gripRatio = THREE.MathUtils.clamp(Math.abs(latAccel) / Math.max(0.01, mu * g), 0, 1.25);
    this.yaw += yawRate * h;

    // --- Integrate position along heading ---
    const nfx = -Math.sin(this.yaw);
    const nfz = -Math.cos(this.yaw);
    this.pos.x += nfx * this.speed * h;
    this.pos.z += nfz * this.speed * h;

    // --- Elevation + pitch + suspension (spring-damper) ---
    const groundY = this.groundAt(this.pos.x, this.pos.z, this.pos.y);
    this.pos.y += (groundY - this.pos.y) * Math.min(1, h * 16);
    const slopeTarget = (hAhead - hBehind) / (sampleDist * 2);
    this.pitchSlope = THREE.MathUtils.clamp(slopeTarget, -0.35, 0.35);
    const groundDelta = groundY - this.prevGroundY;
    this.prevGroundY = groundY;
    const roughExcitation = onRoad ? 0 : Math.sin(this.simTime * 23 + this.pos.x * 0.7) * 5.0;
    const suspAcc = -120 * this.suspensionX - 13 * this.suspensionVel + (groundDelta / h) * 0.8 + roughExcitation;
    this.suspensionVel = THREE.MathUtils.clamp(this.suspensionVel + suspAcc * h, -1.4, 1.4);
    this.suspensionX = THREE.MathUtils.clamp(this.suspensionX + this.suspensionVel * h, -0.055, 0.055);

    this.resolveBoundsAndColliders(h);
  }

  private resolveBoundsAndColliders(h: number): void {
    void h;
    if (this.boundsOverride) {
      const b = this.boundsOverride;
      const m = 14;
      let hitBound = false;
      if (this.pos.x < b.minX + m) { this.pos.x = b.minX + m; hitBound = true; }
      if (this.pos.x > b.maxX - m) { this.pos.x = b.maxX - m; hitBound = true; }
      if (this.pos.z < b.minZ + m) { this.pos.z = b.minZ + m; hitBound = true; }
      if (this.pos.z > b.maxZ - m) { this.pos.z = b.maxZ - m; hitBound = true; }
      if (hitBound) {
        const imp = Math.abs(this.speed);
        this.speed *= -0.3;
        if (imp > 4 && !this.lastHit) this.lastHit = { kind: 'boundary', normalX: 0, normalZ: 0, impactSpeed: imp };
        return;
      }
    } else {
      const limit = WORLD_HALF_EXTENT - 7;
      if (this.pos.x < -limit) {
        this.pos.x = -limit;
        const imp = Math.abs(this.speed);
        this.speed *= -0.3;
        if (imp > 4 && !this.lastHit) this.lastHit = { kind: 'boundary', normalX: 1, normalZ: 0, impactSpeed: imp };
        return;
      }
      if (this.pos.x > limit - 46) {
        this.pos.x = limit - 46;
        const imp = Math.abs(this.speed);
        this.speed *= -0.3;
        if (imp > 4 && !this.lastHit) this.lastHit = { kind: 'boundary', normalX: -1, normalZ: 0, impactSpeed: imp };
        return;
      }
      if (this.pos.z < -limit) {
        this.pos.z = -limit;
        const imp = Math.abs(this.speed);
        this.speed *= -0.3;
        if (imp > 4 && !this.lastHit) this.lastHit = { kind: 'boundary', normalX: 0, normalZ: -1, impactSpeed: imp };
        return;
      }
      if (this.pos.z > limit) {
        this.pos.z = limit;
        const imp = Math.abs(this.speed);
        this.speed *= -0.3;
        if (imp > 4 && !this.lastHit) this.lastHit = { kind: 'boundary', normalX: 0, normalZ: 1, impactSpeed: imp };
        return;
      }
    }

    // Building/stall colliders: circle (r=1.05 m) vs AABB with impact velocity
    // measured along the contact normal and tangential friction scrub.
    if (this.pos.y < 3.5) {
      const r = 1.05;
      const fx = -Math.sin(this.yaw);
      const fz = -Math.cos(this.yaw);
      for (const b of this.colliders) {
        if (this.pos.y >= b.maxY) continue;
        const cx = Math.max(b.minX, Math.min(this.pos.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(this.pos.z, b.maxZ));
        const dx = this.pos.x - cx;
        const dz = this.pos.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq >= r * r) continue;
        const dist = Math.sqrt(distSq) || 0.001;
        const nx = dx / dist;
        const nz = dz / dist;
        this.pos.x += nx * (r - dist);
        this.pos.z += nz * (r - dist);
        const impactSpeed = Math.abs(this.speed * (fx * nx + fz * nz));
        // Restitution on the normal response + friction scrub on the remainder.
        this.speed *= -0.28;
        if (impactSpeed > 3 && (!this.lastHit || impactSpeed > this.lastHit.impactSpeed)) {
          this.lastHit = { kind: b.kind, normalX: nx, normalZ: nz, impactSpeed };
        }
        break;
      }
    }
  }

  public getForward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  public get isRapierActive(): boolean {
    return this.ready;
  }

  /** Current analytical collider set (for camera collision clamping). */
  public getAnalyticalColliders(): CollisionBox[] {
    return this.colliders;
  }

  public dispose(): void {
    this.world?.free();
    this.world = null;
  }
}
