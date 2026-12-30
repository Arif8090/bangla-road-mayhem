import * as THREE from 'three';
import { CameraMode, CollisionBox } from '../types';

export class CameraManager {
  public readonly camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'rear';
  public orbitYaw = 0;
  public orbitPitch = 0.22;
  public garageAngle = 2.45;
  public garageZoom = 6.4;
  private shake = 0;
  private currentPos = new THREE.Vector3(3.5, 4.2, 92);
  private currentLook = new THREE.Vector3(3.5, 1.4, 80);
  private colliderProvider: (() => CollisionBox[]) | null = null;

  /** Supplies collider AABBs for camera collision clamping (gameplay only). */
  public setColliderProvider(fn: (() => CollisionBox[]) | null): void {
    this.colliderProvider = fn;
  }

  /** Earliest segment-vs-AABB entry t in (0,1) along from->to, or Infinity. */
  private segmentHitT(from: THREE.Vector3, to: THREE.Vector3, box: CollisionBox): number {
    const pad = 0.35;
    const minX = box.minX - pad, maxX = box.maxX + pad;
    const minY = box.minY, maxY = box.maxY + pad;
    const minZ = box.minZ - pad, maxZ = box.maxZ + pad;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    let tmin = 0, tmax = 1;
    const axes: Array<[number, number, number, number]> = [
      [from.x, dx, minX, maxX],
      [from.y, dy, minY, maxY],
      [from.z, dz, minZ, maxZ],
    ];
    for (const [origin, dir, lo, hi] of axes) {
      if (Math.abs(dir) < 1e-9) {
        if (origin < lo || origin > hi) return Infinity;
      } else {
        let t1 = (lo - origin) / dir;
        let t2 = (hi - origin) / dir;
        if (t1 > t2) [t1, t2] = [t2, t1];
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return Infinity;
      }
    }
    return tmin;
  }

  constructor() {
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 650);
  }

  public addShake(amount: number): void {
    this.shake = Math.min(1.2, this.shake + amount);
  }

  public cycleMode(): CameraMode {
    const order: CameraMode[] = ['rear', 'close', 'far', 'cinematic', 'free'];
    const idx = order.indexOf(this.mode);
    this.mode = order[(idx + 1) % order.length];
    return this.mode;
  }

  public getModeLabelBn(): string {
    switch (this.mode) {
      case 'rear': return 'রিয়ার ভিউ';
      case 'close': return 'ক্লোজ ভিউ';
      case 'far': return 'ওয়াইড ভিউ';
      case 'cinematic': return 'সিনেম্যাটিক';
      case 'lookback': return 'পিছনে দেখুন';
      case 'free': return 'ফ্রি ক্যামেরা';
    }
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  public updateGarage(dt: number, target: THREE.Vector3): void {
    const desired = new THREE.Vector3(
      target.x + Math.sin(this.garageAngle) * this.garageZoom,
      target.y + 2.5 + Math.sin(this.orbitPitch) * 1.4,
      target.z + Math.cos(this.garageAngle) * this.garageZoom,
    );
    this.currentPos.lerp(desired, Math.min(1, dt * 8));
    // Aim slightly below the rickshaw centre so it sits in the visible area
    // above the garage bottom sheet.
    this.currentLook.lerp(new THREE.Vector3(target.x, target.y + 0.55, target.z), Math.min(1, dt * 8));
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  public updateMenu(elapsed: number, target: THREE.Vector3): void {
    const a = Math.sin(elapsed * 0.25) * 0.35 + 0.25;
    this.camera.position.set(target.x + Math.sin(a) * 6.8, target.y + 2.8, target.z + Math.cos(a) * 6.8);
    this.camera.lookAt(target.x, target.y + 1.25, target.z - 2.5);
  }

  public updateGameplay(
    dt: number,
    elapsed: number,
    target: THREE.Vector3,
    yaw: number,
    speed: number,
    steer: number,
    nitroActive: boolean,
    lookBackHeld: boolean,
  ): void {
    const activeMode: CameraMode = lookBackHeld ? 'lookback' : this.mode;
    const isPortrait = window.innerHeight > window.innerWidth;

    let dist = isPortrait ? 8.2 : 6.9;
    let height = isPortrait ? 4.1 : 3.35;
    let lookAhead = 11;
    let lookHeight = 1.65;
    let extraYaw = steer * 0.14;

    if (activeMode === 'close') {
      dist = isPortrait ? 5.9 : 5.0;
      height = 2.75;
      lookAhead = 9;
    } else if (activeMode === 'far') {
      dist = isPortrait ? 11.8 : 10.2;
      height = 5.6;
      lookAhead = 14;
    } else if (activeMode === 'cinematic') {
      dist = 7.4;
      height = 3.1 + Math.sin(elapsed * 0.8) * 0.55;
      extraYaw = Math.sin(elapsed * 0.45) * 0.55;
      lookAhead = 6;
    } else if (activeMode === 'lookback') {
      dist = 7.2;
      height = 3.6;
      extraYaw = Math.PI;
      lookAhead = -10;
    } else if (activeMode === 'free') {
      extraYaw = this.orbitYaw;
      height = 3.2 + Math.max(0.2, this.orbitPitch * 6);
      dist = 7.8;
    }

    const totalYaw = yaw + extraYaw;
    const bx = Math.sin(totalYaw);
    const bz = Math.cos(totalYaw);
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);

    const desiredPos = new THREE.Vector3(target.x + bx * dist, target.y + height, target.z + bz * dist);
    const desiredLook = new THREE.Vector3(target.x + fx * lookAhead, target.y + lookHeight, target.z + fz * lookAhead);

    // Collision-aware positioning: clamp the boom so the camera segment from
    // the vehicle does not penetrate buildings (keeps at least ~1.2 m clear).
    if (this.colliderProvider) {
      const boxes = this.colliderProvider();
      const from = new THREE.Vector3(target.x, target.y + 1.2, target.z);
      let nearestT = Infinity;
      for (const b of boxes) {
        if (desiredPos.y > b.maxY + 0.4) continue;
        const t = this.segmentHitT(from, desiredPos, b);
        if (t < nearestT) nearestT = t;
      }
      if (Number.isFinite(nearestT) && nearestT < 1) {
        const clampedDist = Math.max(1.6, nearestT * dist * 0.86);
        desiredPos.set(target.x + bx * clampedDist, target.y + height * (clampedDist / dist), target.z + bz * clampedDist);
      }
    }

    this.currentPos.lerp(desiredPos, Math.min(1, dt * 7.8));
    this.currentLook.lerp(desiredLook, Math.min(1, dt * 10.5));

    // Smooth camera FOV kick during Nitro boost
    const targetFov = nitroActive ? 74 : 62 + Math.min(Math.abs(speed) / 28, 1) * 6;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }

    // Subtle rough-road rumble + collision shake
    this.shake = Math.max(0, this.shake - dt * 2.8);
    const roadVib = Math.min(Math.abs(speed) / 20, 1) * 0.032;
    const amp = this.shake * 0.42 + roadVib;
    this.camera.position.set(
      this.currentPos.x + (Math.random() - 0.5) * amp,
      this.currentPos.y + (Math.random() - 0.5) * amp,
      this.currentPos.z + (Math.random() - 0.5) * amp,
    );
    this.camera.lookAt(this.currentLook);
  }
}
