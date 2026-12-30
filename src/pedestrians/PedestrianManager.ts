import * as THREE from 'three';
import { GraphicsPreset, PedestrianKind, WeatherMode } from '../types';
import { ROAD_COORDS, ROAD_WIDTH, WORLD_HALF_EXTENT } from '../config/districts';
import { RoadGraph } from '../geo/RoadGraph';

export type PedestrianMode = 'walk' | 'stand' | 'talk' | 'phone' | 'waitCross' | 'cross';

export interface PedestrianGeoState {
  edgeId: number;
  dirSign: 1 | -1;
  s: number;
  sideSign: 1 | -1;
}

export interface PedestrianCrossState {
  phase: 'wait' | 'cross';
  targetX: number;
  targetZ: number;
  edgeId: number;
  dirSign: 1 | -1;
  s: number;
  sideSign: 1 | -1;
  timer: number;
}

export interface PedestrianUnit {
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  head: THREE.Mesh;
  kind: PedestrianKind;
  speed: number;
  dirX: number;
  dirZ: number;
  phase: number;
  fleeTimer: number;
  hitCooldown: number;
  mode: PedestrianMode;
  modeTimer: number;
  geo: PedestrianGeoState | null;
  cross: PedestrianCrossState | null;
  crossCooldown: number;
  lodSeed: number;
}

export interface PedestrianParts {
  mesh: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  head: THREE.Mesh;
}

const SKIN_TONES = [0x8a5a38, 0xa46c44, 0xb97f52, 0x74472a];
const SHIRT_COLORS = [0xf8fafc, 0xbfdbfe, 0xfecaca, 0xbbf7d0, 0xfde68a, 0xe9d5ff, 0x1d4ed8, 0x15803d];
const LUNGI_COLORS = [0x7c2d12, 0x14532d, 0x1e3a5f, 0x6b21a8, 0x831843];
const DRESS_COLORS = [0xe11d48, 0x9333ea, 0xdb2777, 0x0d9488, 0xd97706, 0x2563eb];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Builds one varied Bangladeshi pedestrian (procedural, low-poly).
 * Clothing variants: panjabi, salwar-kameez with hijab, school uniform with
 * backpack, office shirt + tie + bag, lungi, vendor shoulder pole, elderly
 * beard + walking stick, police cap, worker helmet.
 */
export function buildPedestrianMesh(kind: PedestrianKind): PedestrianParts {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: pick(SKIN_TONES), roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18120e, roughness: 0.92 });

  let scale = 1;
  if (kind === 'child') scale = 0.62 + Math.random() * 0.1;
  else if (kind === 'student') scale = 0.88 + Math.random() * 0.08;
  else if (kind === 'elderly') scale = 0.94;

  // --- clothing selection ---
  let topColor = pick(SHIRT_COLORS);
  let botColor = pick([0x1e293b, 0x374151, 0x44403c]);
  let longTop = false; // panjabi / kameez length
  let skirt = false;
  let hijab = false;

  switch (kind) {
    case 'woman':
      topColor = pick(DRESS_COLORS);
      botColor = topColor;
      skirt = true;
      longTop = true;
      hijab = Math.random() < 0.55;
      break;
    case 'elderly':
      topColor = pick([0xf5f0e1, 0xd6e4f0, 0xe7e5d8]);
      botColor = pick(LUNGI_COLORS);
      longTop = true;
      break;
    case 'police':
      topColor = 0x0ea5e9;
      botColor = 0x0c4a6e;
      break;
    case 'vendor':
      topColor = pick([0xd97706, 0xea580c, 0x65a30d]);
      botColor = pick(LUNGI_COLORS);
      break;
    case 'worker':
      topColor = 0xeab308;
      botColor = 0x1e293b;
      break;
    case 'shopkeeper':
      topColor = pick([0x0f766e, 0x155e75, 0x3f6212]);
      botColor = pick(LUNGI_COLORS);
      break;
    case 'office':
      topColor = pick([0xf8fafc, 0xdbeafe, 0xe0e7ff]);
      botColor = pick([0x1e293b, 0x312e81, 0x3f3f46]);
      break;
    case 'student':
      if (Math.random() < 0.6) {
        topColor = 0xf8fafc;
        botColor = 0x1d4ed8;
      }
      break;
    case 'child':
      if (Math.random() < 0.5) topColor = pick(DRESS_COLORS);
      break;
    default:
      if (Math.random() < 0.3) {
        topColor = pick([0xf5f0e1, 0xdcfce7, 0xfee2e2]);
        longTop = true; // panjabi
        botColor = pick(LUNGI_COLORS);
      } else if (Math.random() < 0.35) {
        botColor = pick(LUNGI_COLORS);
      }
  }

  const topMat = new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.88 });
  const botMat = new THREE.MeshStandardMaterial({ color: botColor, roughness: 0.9 });

  const legH = 0.7;
  // Pivot at the hip so the walk swing rotates from the top (not mid-leg).
  const legGeo = new THREE.BoxGeometry(0.16, legH, 0.17);
  legGeo.translate(0, -legH / 2, 0);
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.85 });
  const shoeGeo = new THREE.BoxGeometry(0.14, 0.09, 0.27);
  const leftLeg = new THREE.Mesh(legGeo, botMat);
  leftLeg.position.set(-0.11, legH, 0);
  const leftShoe = new THREE.Mesh(shoeGeo, shoeMat);
  leftShoe.position.set(0, -legH + 0.045, 0.05);
  leftLeg.add(leftShoe);
  const rightLeg = new THREE.Mesh(legGeo, botMat);
  rightLeg.position.set(0.11, legH, 0);
  const rightShoe = new THREE.Mesh(shoeGeo, shoeMat);
  rightShoe.position.set(0, -legH + 0.045, 0.05);
  rightLeg.add(rightShoe);
  g.add(leftLeg, rightLeg);

  if (skirt) {
    const skirtMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.3, 0.72, 8), botMat);
    skirtMesh.position.set(0, 0.55, 0);
    g.add(skirtMesh);
  }

  const torsoH = longTop ? 0.82 : 0.58;
  const torsoY = longTop ? 0.82 : 0.96;
  // Tapered rounded torso (shoulders narrower than hips) instead of a plain box.
  const torsoGeo = new THREE.CylinderGeometry(0.195, 0.235, torsoH, 8);
  torsoGeo.scale(1, 1, 0.62);
  const torso = new THREE.Mesh(torsoGeo, topMat);
  torso.position.set(0, torsoY, 0);
  torso.castShadow = true;
  g.add(torso);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 0.14, 6), skin);
  neck.position.set(0, torsoY + torsoH / 2 + 0.04, 0);
  g.add(neck);

  if (kind === 'office') {
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.34, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.7 }),
    );
    tie.position.set(0, torsoY + 0.08, 0.155);
    g.add(tie);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.32), new THREE.MeshStandardMaterial({ color: 0x78350f }));
    bag.position.set(-0.3, torsoY - 0.12, 0);
    g.add(bag);
  }
  if (kind === 'student' || kind === 'child') {
    if (Math.random() < 0.75) {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.42, 0.14),
        new THREE.MeshStandardMaterial({ color: pick([0xdc2626, 0x2563eb, 0x059669]) }),
      );
      pack.position.set(0, torsoY + 0.05, -0.175);
      g.add(pack);
    }
  }

  // Pivot at the shoulder so arm swing rotates from the top.
  const armGeo = new THREE.BoxGeometry(0.12, 0.52, 0.12);
  armGeo.translate(0, -0.26, 0);
  const leftArm = new THREE.Mesh(armGeo, topMat);
  leftArm.position.set(-0.27, torsoY + torsoH / 2 - 0.06, 0);
  const rightArm = new THREE.Mesh(armGeo, topMat);
  rightArm.position.set(0.27, torsoY + torsoH / 2 - 0.06, 0);
  // Hands (skin tips) + phone in right hand + shopping bag in left.
  const handGeo = new THREE.BoxGeometry(0.11, 0.12, 0.11);
  const lh = new THREE.Mesh(handGeo, skin);
  lh.position.set(0, -0.56, 0);
  leftArm.add(lh);
  const rh = new THREE.Mesh(handGeo, skin);
  rh.position.set(0, -0.56, 0);
  rightArm.add(rh);
  const phone = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.16, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.35 }),
  );
  phone.position.set(0, -0.6, 0.07);
  rightArm.add(phone);
  if (Math.random() < 0.3 && kind !== 'worker' && kind !== 'police') {
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.26, 0.14),
      new THREE.MeshStandardMaterial({ color: pick([0xf59e0b, 0xef4444, 0xf8fafc]) }),
    );
    bag.position.set(0, -0.74, 0.02);
    leftArm.add(bag);
  }
  g.add(leftArm, rightArm);

  const headY = torsoY + torsoH / 2 + 0.24;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), skin);
  head.position.set(0, headY, 0);
  g.add(head);

  if (hijab) {
    const hijabMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.195, 8, 6),
      new THREE.MeshStandardMaterial({ color: pick(DRESS_COLORS), roughness: 0.9 }),
    );
    hijabMesh.position.set(0, headY + 0.015, -0.012);
    hijabMesh.scale.set(1, 1.12, 1);
    g.add(hijabMesh);
    // Re-add face opening illusion: small skin patch in front.
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.155, 8, 6), skin);
    face.position.set(0, headY, 0.035);
    g.add(face);
  } else if (kind === 'elderly') {
    const beard = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.22, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xe7e5e4 }),
    );
    beard.position.set(0, headY - 0.16, 0.1);
    g.add(beard);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.175, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.4), new THREE.MeshStandardMaterial({ color: 0xd6d3d1 }));
    hair.position.set(0, headY + 0.02, -0.01);
    g.add(hair);
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.175, 8, 6, 0, Math.PI * 2, 0, Math.PI * (kind === 'woman' ? 0.62 : 0.5)), hairMat);
    hair.position.set(0, headY + 0.02, -0.015);
    g.add(hair);
    if (kind === 'man' && Math.random() < 0.3) {
      const tupi = new THREE.Mesh(
        new THREE.CylinderGeometry(0.15, 0.165, 0.09, 8),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc }),
      );
      tupi.position.set(0, headY + 0.15, 0);
      g.add(tupi);
    }
  }

  if (kind === 'worker') {
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xfacc15 }),
    );
    helmet.position.set(0, headY + 0.03, 0);
    g.add(helmet);
  } else if (kind === 'police') {
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.18, 0.1, 8),
      new THREE.MeshStandardMaterial({ color: 0x0c4a6e }),
    );
    cap.position.set(0, headY + 0.13, 0);
    g.add(cap);
  }
  if (kind === 'vendor') {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 1.5, 5),
      new THREE.MeshStandardMaterial({ color: 0x7a5230 }),
    );
    pole.rotation.z = Math.PI / 2;
    pole.position.set(0, torsoY + 0.32, -0.05);
    g.add(pole);
    for (const side of [-1, 1]) {
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.17, 0.13, 0.18, 7),
        new THREE.MeshStandardMaterial({ color: 0xa16207 }),
      );
      basket.position.set(side * 0.68, torsoY + 0.12, -0.05);
      g.add(basket);
    }
  }
  if (kind === 'elderly') {
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.95, 5),
      new THREE.MeshStandardMaterial({ color: 0x5b3a1e }),
    );
    stick.position.set(0.36, 0.42, 0.12);
    stick.rotation.x = 0.15;
    g.add(stick);
  }

  g.scale.setScalar(scale);
  return { mesh: g, leftLeg, rightLeg, leftArm, rightArm, head };
}

export interface PedestrianSpawnPoint {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  speed: number;
}

interface KindWeight { kind: PedestrianKind; w: number }

const BASE_WEIGHTS: KindWeight[] = [
  { kind: 'man', w: 0.27 }, { kind: 'woman', w: 0.2 }, { kind: 'child', w: 0.07 },
  { kind: 'elderly', w: 0.05 }, { kind: 'office', w: 0.12 }, { kind: 'student', w: 0.1 },
  { kind: 'shopkeeper', w: 0.05 }, { kind: 'vendor', w: 0.05 }, { kind: 'worker', w: 0.045 },
  { kind: 'police', w: 0.015 },
];

export class PedestrianManager {
  public readonly units: PedestrianUnit[] = [];
  /** Optional spawner (legacy): returns a sidewalk spawn near the player. */
  public spawnProvider: ((playerPos: THREE.Vector3, minDist: number) => PedestrianSpawnPoint | null) | null = null;
  /** Positions of traffic vehicles (for crossing gap checks) in geo mode. */
  public trafficProvider: (() => Array<{ x: number; z: number }>) | null = null;
  private scene: THREE.Scene;
  private baseCount = 26;
  private densityMult = 1;
  private weather: WeatherMode = 'sunny';
  private geoGraph: RoadGraph | null = null;
  private pool = new Map<PedestrianKind, PedestrianParts[]>();
  private frameCounter = 0;
  private tmpPos = new THREE.Vector2();
  private tmpTan = new THREE.Vector2();

  constructor(scene: THREE.Scene, preset: GraphicsPreset) {
    this.scene = scene;
    this.applyGraphics(preset);
  }

  public setGeoGraph(graph: RoadGraph | null): void {
    this.geoGraph = graph;
    // Existing units keep their current (grid) behaviour until they despawn.
  }

  public setWeatherMode(weather: WeatherMode): void {
    this.weather = weather;
    this.densityMult = weather === 'rain' ? 0.55 : weather === 'evening' ? 1.12 : weather === 'cloudy' ? 0.92 : 1;
    this.recount(true);
  }

  public applyGraphics(preset: GraphicsPreset): void {
    this.baseCount = preset === 'low' ? 12 : preset === 'medium' ? 24 : preset === 'high' ? 36 : 48;
    this.recount(true);
  }

  private get targetCount(): number {
    return Math.max(6, Math.round(this.baseCount * this.densityMult));
  }

  private recount(trim: boolean): void {
    if (!trim) return;
    while (this.units.length > this.targetCount) {
      const p = this.units.pop()!;
      this.releaseUnit(p);
    }
  }

  private pickKind(): PedestrianKind {
    let total = 0;
    const weights = BASE_WEIGHTS.map((e) => {
      let w = e.w;
      if (this.weather === 'sunny' && (e.kind === 'office' || e.kind === 'student')) w *= 1.6;
      if (this.weather === 'evening' && (e.kind === 'vendor' || e.kind === 'shopkeeper')) w *= 1.9;
      if (this.weather === 'evening' && e.kind === 'woman') w *= 1.25;
      if (this.weather === 'rain' && e.kind === 'vendor') w *= 0.4;
      total += w;
      return { kind: e.kind, w };
    });
    let roll = Math.random() * total;
    for (const e of weights) {
      roll -= e.w;
      if (roll <= 0) return e.kind;
    }
    return 'man';
  }

  private acquireParts(kind: PedestrianKind): PedestrianParts {
    const bucket = this.pool.get(kind);
    if (bucket && bucket.length > 0) {
      const parts = bucket.pop()!;
      parts.leftLeg.rotation.set(0, 0, 0);
      parts.rightLeg.rotation.set(0, 0, 0);
      parts.leftArm.rotation.set(0, 0, 0);
      parts.rightArm.rotation.set(0, 0, 0);
      parts.head.rotation.set(0, 0, 0);
      parts.mesh.rotation.set(0, 0, 0);
      return parts;
    }
    return buildPedestrianMesh(kind);
  }

  private releaseUnit(unit: PedestrianUnit): void {
    this.scene.remove(unit.mesh);
    const bucket = this.pool.get(unit.kind) ?? [];
    if (bucket.length < 6) {
      bucket.push({
        mesh: unit.mesh, leftLeg: unit.leftLeg, rightLeg: unit.rightLeg,
        leftArm: unit.leftArm, rightArm: unit.rightArm, head: unit.head,
      });
      this.pool.set(unit.kind, bucket);
    } else {
      unit.mesh.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mat = obj.material as THREE.Material;
          mat.dispose();
        }
      });
    }
  }

  private baseSpeedFor(kind: PedestrianKind): number {
    switch (kind) {
      case 'elderly': return 0.8 + Math.random() * 0.4;
      case 'child': return 1.5 + Math.random() * 0.8;
      case 'office': return 1.5 + Math.random() * 0.6;
      case 'student': return 1.4 + Math.random() * 0.7;
      case 'shopkeeper': case 'vendor': case 'police': return 0;
      default: return 1.1 + Math.random() * 0.9;
    }
  }

  private makeUnit(kind: PedestrianKind, parts: PedestrianParts, speed: number): PedestrianUnit {
    return {
      ...parts, kind, speed,
      dirX: 0, dirZ: 1,
      phase: Math.random() * Math.PI * 2,
      fleeTimer: 0, hitCooldown: 0,
      mode: speed <= 0.01 ? 'stand' : 'walk',
      modeTimer: 3 + Math.random() * 7,
      geo: null, cross: null, crossCooldown: 4 + Math.random() * 10,
      lodSeed: Math.floor(Math.random() * 3),
    };
  }

  public reset(playerPos: THREE.Vector3): void {
    for (const p of this.units) this.releaseUnit(p);
    this.units.length = 0;
    for (let i = 0; i < this.targetCount; i++) {
      this.spawnOne(playerPos, 16 + Math.random() * 85);
    }
  }

  private spawnOne(playerPos: THREE.Vector3, minDist: number): void {
    if (this.geoGraph) {
      this.spawnGeo(playerPos, minDist);
      return;
    }
    const kind = this.pickKind();
    const parts = this.acquireParts(kind);
    if (this.spawnProvider) {
      const spot = this.spawnProvider(playerPos, minDist);
      if (spot) {
        parts.mesh.position.set(spot.x, 0.15, spot.z);
        this.scene.add(parts.mesh);
        const unit = this.makeUnit(kind, parts, spot.speed);
        unit.dirX = spot.dirX;
        unit.dirZ = spot.dirZ;
        this.units.push(unit);
        return;
      }
    }
    const roadZ = ROAD_COORDS.reduce((a, b) => (Math.abs(a - playerPos.x) < Math.abs(b - playerPos.x) ? a : b));
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = roadZ + side * (ROAD_WIDTH / 2 + 1.8 + Math.random() * 1.4);
    const z = THREE.MathUtils.clamp(
      playerPos.z + (Math.random() < 0.65 ? -1 : 1) * (minDist + Math.random() * 65),
      -WORLD_HALF_EXTENT + 20,
      WORLD_HALF_EXTENT - 20,
    );
    parts.mesh.position.set(x, 0.2, z);
    const speed = this.baseSpeedFor(kind);
    const unit = this.makeUnit(kind, parts, speed);
    unit.dirZ = speed > 0 ? (Math.random() < 0.5 ? 1 : -1) : 0;
    unit.dirX = 0;
    this.scene.add(parts.mesh);
    this.units.push(unit);
  }

  private spawnGeo(playerPos: THREE.Vector3, minDist: number): void {
    const graph = this.geoGraph!;
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = minDist + Math.random() * 60;
      const px = playerPos.x + Math.cos(angle) * dist;
      const pz = playerPos.z + Math.sin(angle) * dist;
      const hit = graph.nearestEdge(px, pz, 150);
      if (!hit || hit.dist > 22 || hit.edge.tunnel) continue;
      const edge = hit.edge;
      const dirOpts: Array<1 | -1> = [];
      if (edge.ow >= 0) dirOpts.push(1);
      if (edge.ow <= 0) dirOpts.push(-1);
      if (dirOpts.length === 0) continue;
      const dirSign = pick(dirOpts);
      const shape = graph.directedShape(edge.id, dirSign);
      if (shape.len < 12) continue;
      const s = 4 + Math.random() * Math.max(5, shape.len - 10);
      const sideSign: 1 | -1 = Math.random() < 0.5 ? 1 : -1;

      const kind = this.pickKind();
      const speed = this.baseSpeedFor(kind);
      const parts = this.acquireParts(kind);
      const unit = this.makeUnit(kind, parts, speed);
      unit.geo = { edgeId: edge.id, dirSign, s, sideSign };
      this.placeGeoUnit(unit);
      this.scene.add(parts.mesh);
      this.units.push(unit);

      // Occasional family/group companions on the same sidewalk stretch.
      if (Math.random() < 0.22) {
        const mates = Math.random() < 0.5 ? 1 : 2;
        for (let m = 0; m < mates; m++) {
          const mk = m === 0 && Math.random() < 0.4 ? 'child' : pick(['man', 'woman', 'child'] as PedestrianKind[]);
          const mp = this.acquireParts(mk);
          const mu = this.makeUnit(mk, mp, this.baseSpeedFor(mk));
          mu.geo = { edgeId: edge.id, dirSign, s: Math.max(2, s - 1.4 - m * 1.3), sideSign };
          this.placeGeoUnit(mu);
          this.scene.add(mp.mesh);
          this.units.push(mu);
        }
      }
      return;
    }
  }

  private placeGeoUnit(unit: PedestrianUnit): void {
    if (!unit.geo || !this.geoGraph) return;
    const graph = this.geoGraph;
    const edge = graph.edges[unit.geo.edgeId];
    graph.pointAt(unit.geo.edgeId, unit.geo.dirSign, unit.geo.s, this.tmpPos, this.tmpTan);
    const lateral = unit.geo.sideSign * (edge.w / 2 + 1.15);
    const nx = this.tmpTan.y, nz = -this.tmpTan.x;
    unit.mesh.position.set(this.tmpPos.x + nx * lateral, 0.12, this.tmpPos.y + nz * lateral);
    unit.dirX = this.tmpTan.x;
    unit.dirZ = this.tmpTan.y;
    if (unit.speed > 0.05) {
      unit.mesh.rotation.y = Math.atan2(unit.dirX, unit.dirZ);
    }
  }

  private resyncGeo(unit: PedestrianUnit): void {
    if (!this.geoGraph || !unit.geo) return;
    const graph = this.geoGraph;
    const hit = graph.nearestEdge(unit.mesh.position.x, unit.mesh.position.z, 160);
    if (!hit) return;
    const edge = hit.edge;
    const dirOpts: Array<1 | -1> = [];
    if (edge.ow >= 0) dirOpts.push(1);
    if (edge.ow <= 0) dirOpts.push(-1);
    if (dirOpts.length === 0) return;
    let bestDir: 1 | -1 = dirOpts[0];
    let bestDot = -Infinity;
    for (const d of dirOpts) {
      const shape = graph.directedShape(edge.id, d);
      const t = { x: shape.pts[1][0] - shape.pts[0][0], z: shape.pts[1][1] - shape.pts[0][1] };
      const m = Math.hypot(t.x, t.z) || 1;
      const dot = (t.x * unit.dirX + t.z * unit.dirZ) / m;
      if (dot > bestDot) {
        bestDot = dot;
        bestDir = d;
      }
    }
    const shape = graph.directedShape(edge.id, bestDir);
    const sAlong = bestDir === 1 ? hit.sAlongShape : shape.len - hit.sAlongShape;
    const pos = new THREE.Vector2();
    const tan = new THREE.Vector2();
    graph.pointAt(edge.id, bestDir, sAlong, pos, tan);
    const offX = unit.mesh.position.x - pos.x;
    const offZ = unit.mesh.position.z - pos.y;
    // Left normal of travel is (tz, -tx); sideSign follows the offset side.
    const sideDot = offX * tan.y - offZ * tan.x;
    const sideSign: 1 | -1 = sideDot >= 0 ? 1 : -1;
    unit.geo = { edgeId: edge.id, dirSign: bestDir, s: THREE.MathUtils.clamp(sAlong, 0, shape.len), sideSign };
    unit.cross = null;
  }

  private chooseNextTraversal(unit: PedestrianUnit, endNodeId: number, endTanX: number, endTanZ: number): boolean {
    const graph = this.geoGraph!;
    const outs = graph.outgoing(endNodeId);
    if (outs.length === 0) return false;
    // Previous world offset direction (to keep the same sidewalk side).
    const prevEdge = graph.edges[unit.geo!.edgeId];
    const prevNx = -endTanZ * unit.geo!.sideSign;
    const prevNz = endTanX * unit.geo!.sideSign;
    void prevEdge;
    const scored = outs.map((de) => {
      const shape = graph.directedShape(de.edgeId, de.dirSign);
      const tx = shape.pts[1][0] - shape.pts[0][0];
      const tz = shape.pts[1][1] - shape.pts[0][1];
      const m = Math.hypot(tx, tz) || 1;
      const dot = (tx * endTanX + tz * endTanZ) / m;
      return { de, dot, tx: tx / m, tz: tz / m };
    }).sort((a, b) => b.dot - a.dot);
    const chosen = Math.random() < 0.68 || scored.length === 1
      ? scored[0]
      : scored[Math.floor(Math.random() * Math.min(3, scored.length))];
    // Pick the sidewalk side whose offset best matches the previous side.
    const candNx = -chosen.tz, candNz = chosen.tx;
    const sideSign: 1 | -1 = (candNx * prevNx + candNz * prevNz) >= 0 ? 1 : -1;
    unit.geo = { edgeId: chosen.de.edgeId, dirSign: chosen.de.dirSign, s: 0.05, sideSign };
    return true;
  }

  public scareNearby(origin: THREE.Vector3, radius: number): void {
    for (const p of this.units) {
      const dx = p.mesh.position.x - origin.x;
      const dz = p.mesh.position.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius && dist > 0.01) {
        p.fleeTimer = 2.2;
        p.dirX = dx / dist;
        p.dirZ = dz / dist;
        p.cross = null;
      }
    }
  }

  private updateGeoUnit(unit: PedestrianUnit, dt: number): void {
    const graph = this.geoGraph!;
    if (unit.fleeTimer > 0) return; // world-space flee handled by caller
    if (unit.cross) {
      unit.cross.timer += dt;
      const c = unit.cross;
      if (c.phase === 'wait') {
        // Face along the crossing direction, head scanning traffic.
        const dx = c.targetX - unit.mesh.position.x;
        const dz = c.targetZ - unit.mesh.position.z;
        if (Math.hypot(dx, dz) > 0.3) unit.mesh.rotation.y = Math.atan2(dx, dz);
        unit.dirX = dx;
        unit.dirZ = dz;
        let clear = true;
        const traffic = this.trafficProvider?.() ?? [];
        const midX = (unit.mesh.position.x + c.targetX) / 2;
        const midZ = (unit.mesh.position.z + c.targetZ) / 2;
        for (const t of traffic) {
          if (Math.hypot(t.x - midX, t.z - midZ) < 13) {
            clear = false;
            break;
          }
        }
        if ((clear && c.timer > 0.4) || c.timer > 5) {
          c.phase = 'cross';
        }
        return;
      }
      // Crossing: walk briskly to the far sidewalk point.
      const dx = c.targetX - unit.mesh.position.x;
      const dz = c.targetZ - unit.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.9) {
        unit.geo = { edgeId: c.edgeId, dirSign: c.dirSign, s: c.s, sideSign: c.sideSign };
        unit.cross = null;
        unit.crossCooldown = 14 + Math.random() * 10;
        unit.mode = 'walk';
        this.placeGeoUnit(unit);
        return;
      }
      const sp = 2.0 * dt;
      unit.mesh.position.x += (dx / dist) * sp;
      unit.mesh.position.z += (dz / dist) * sp;
      unit.dirX = dx / dist;
      unit.dirZ = dz / dist;
      unit.mesh.rotation.y = Math.atan2(unit.dirX, unit.dirZ);
      unit.mode = 'cross';
      return;
    }
    if (!unit.geo) return;
    if (unit.crossCooldown > 0) unit.crossCooldown -= dt;
    if (unit.speed <= 0.01) {
      this.placeGeoUnit(unit);
      if (unit.mode === 'walk') unit.mode = 'stand';
      return;
    }
    const phoneFactor = unit.mode === 'phone' ? 0.85 : 1;
    unit.geo.s += unit.speed * phoneFactor * dt;
    const shape = graph.directedShape(unit.geo.edgeId, unit.geo.dirSign);
    if (unit.geo.s >= shape.len) {
      const curEdge = graph.edges[unit.geo.edgeId];
      const endNode = unit.geo.dirSign === 1 ? curEdge.t : curEdge.f;
      const endPts = shape.pts;
      const etx = endPts[endPts.length - 1][0] - endPts[endPts.length - 2][0];
      const etz = endPts[endPts.length - 1][1] - endPts[endPts.length - 2][1];
      const em = Math.hypot(etx, etz) || 1;
      const etanX = etx / em, etanZ = etz / em;
      // Decide crossing at multi-way junctions.
      const deg = graph.degree.get(endNode) ?? 0;
      const outs = graph.outgoing(endNode);
      if (deg >= 3 && outs.length > 0 && unit.crossCooldown <= 0 && Math.random() < 0.3) {
        // Choose a continuation traversal and cross to its sidewalk start.
        const scored = outs.map((de) => {
          const sh = graph.directedShape(de.edgeId, de.dirSign);
          const tx = sh.pts[1][0] - sh.pts[0][0];
          const tz = sh.pts[1][1] - sh.pts[0][1];
          const m = Math.hypot(tx, tz) || 1;
          return { de, dot: (tx * etanX + tz * etanZ) / m };
        }).sort((a, b) => b.dot - a.dot);
        const chosen = scored[0].de;
        const cEdge = graph.edges[chosen.edgeId];
        const cShape = graph.directedShape(chosen.edgeId, chosen.dirSign);
        const startPos = new THREE.Vector2();
        const startTan = new THREE.Vector2();
        graph.pointAt(chosen.edgeId, chosen.dirSign, Math.min(6, cShape.len * 0.3), startPos, startTan);
        // Match previous world sidewalk side.
        const prevNx = -etanZ * unit.geo.sideSign;
        const prevNz = etanX * unit.geo.sideSign;
        const candNx = -startTan.y, candNz = startTan.x;
        const sideSign: 1 | -1 = (candNx * prevNx + candNz * prevNz) >= 0 ? 1 : -1;
        const lat = sideSign * (cEdge.w / 2 + 1.15);
        const nx = startTan.y, nz = -startTan.x;
        unit.cross = {
          phase: 'wait',
          targetX: startPos.x + nx * lat,
          targetZ: startPos.y + nz * lat,
          edgeId: chosen.edgeId,
          dirSign: chosen.dirSign,
          s: Math.min(6, cShape.len * 0.3),
          sideSign,
          timer: 0,
        };
        unit.mode = 'waitCross';
        unit.geo.s = shape.len - 0.05;
        this.placeGeoUnit(unit);
        return;
      }
      if (!this.chooseNextTraversal(unit, endNode, etanX, etanZ)) {
        // Dead end in graph: turn around on the same edge.
        unit.geo.dirSign = (unit.geo.dirSign * -1) as 1 | -1;
        unit.geo.s = 0.05;
        if (unit.geo.dirSign === -1 && curEdge.ow === 1) unit.geo.dirSign = 1;
      }
    }
    this.placeGeoUnit(unit);
  }

  private applyAnimation(unit: PedestrianUnit, dt: number, curSpeed: number, full: boolean): void {
    if (!full) return;
    const t = unit.phase;
    const walking = curSpeed > 0.2 || unit.mode === 'cross';
    if (walking) {
      const sp = unit.mode === 'cross' ? 2.0 : curSpeed;
      unit.phase += dt * sp * 4.6;
      const swing = Math.sin(unit.phase) * 0.52;
      unit.leftLeg.rotation.x = swing;
      unit.rightLeg.rotation.x = -swing;
      if (unit.mode === 'phone') {
        unit.rightArm.rotation.x = -0.85 + Math.sin(t * 2) * 0.06;
        unit.rightArm.rotation.z = 0.22;
        unit.leftArm.rotation.x = -swing * 0.8;
        unit.leftArm.rotation.z = 0;
        unit.head.rotation.z = 0.1;
        unit.head.rotation.y = Math.sin(t * 0.6) * 0.15;
      } else {
        unit.leftArm.rotation.x = -swing * 0.8;
        unit.rightArm.rotation.x = swing * 0.8;
        unit.leftArm.rotation.z = 0;
        unit.rightArm.rotation.z = 0;
        unit.head.rotation.z = 0;
        unit.head.rotation.y = Math.sin(t * 0.35 + unit.lodSeed) * 0.22;
      }
      unit.head.rotation.x = 0;
      return;
    }
    // Standing family of animations.
    unit.leftLeg.rotation.x = 0;
    unit.rightLeg.rotation.x = 0;
    unit.head.rotation.z = 0;
    if (unit.mode === 'phone') {
      unit.rightArm.rotation.x = -2.15;
      unit.rightArm.rotation.z = 0.3;
      unit.leftArm.rotation.x = 0.05;
      unit.head.rotation.x = 0.12;
      unit.head.rotation.z = 0.14;
      unit.head.rotation.y = Math.sin(t * 0.5) * 0.12;
    } else if (unit.mode === 'talk') {
      unit.head.rotation.x = Math.max(0, Math.sin(t * 3.1)) * 0.09;
      unit.head.rotation.y = Math.sin(t * 0.4) * 0.3;
      unit.rightArm.rotation.x = -0.35 + Math.max(0, Math.sin(t * 0.8)) * Math.sin(t * 6) * 0.16;
      unit.rightArm.rotation.z = 0;
      unit.leftArm.rotation.x = Math.sin(t * 1.3) * 0.06;
    } else if (unit.mode === 'waitCross') {
      unit.head.rotation.y = Math.sin(t * 1.7) * 0.55;
      unit.head.rotation.x = 0;
      unit.leftArm.rotation.x = 0;
      unit.rightArm.rotation.x = 0;
      unit.rightArm.rotation.z = 0;
    } else {
      // stand / idle (+ police directing flourish)
      unit.head.rotation.y = Math.sin(t * 0.43 + unit.lodSeed * 2) * 0.45;
      unit.head.rotation.x = 0;
      unit.leftArm.rotation.x = Math.sin(t * 1.1 + unit.lodSeed) * 0.05;
      if (unit.kind === 'police') {
        unit.rightArm.rotation.x = -1.25 + Math.sin(t * 2.6) * 0.3;
        unit.rightArm.rotation.z = 0.15;
      } else {
        unit.rightArm.rotation.x = Math.sin(t * 1.1 + unit.lodSeed + 1) * 0.05;
        unit.rightArm.rotation.z = 0;
      }
    }
  }

  public update(dt: number, playerPos: THREE.Vector3): void {
    this.frameCounter++;
    while (this.units.length < this.targetCount) {
      const before = this.units.length;
      this.spawnOne(playerPos, 48);
      if (this.units.length === before) break;
    }

    for (let i = this.units.length - 1; i >= 0; i--) {
      const p = this.units[i];
      if (p.hitCooldown > 0) p.hitCooldown -= dt;
      const dxp = playerPos.x - p.mesh.position.x;
      const dzp = playerPos.z - p.mesh.position.z;
      const dist = Math.hypot(dxp, dzp);
      if (dist > 115) {
        this.releaseUnit(p);
        this.units.splice(i, 1);
        continue;
      }

      // Dodge away when auto-rickshaw gets close!
      const wasFleeing = p.fleeTimer > 0;
      if (dist < 7 && dist > 0.05 && p.fleeTimer <= 0) {
        p.fleeTimer = 1.0;
        p.dirX = -dxp / dist;
        p.dirZ = -dzp / dist;
        p.cross = null;
      }

      let curSpeed = p.speed;
      if (p.fleeTimer > 0) {
        p.fleeTimer -= dt;
        curSpeed = 4.2;
        p.mesh.position.x += p.dirX * curSpeed * dt;
        p.mesh.position.z += p.dirZ * curSpeed * dt;
        p.mesh.rotation.y = Math.atan2(p.dirX, p.dirZ);
        if (p.fleeTimer <= 0 && p.geo) this.resyncGeo(p);
      } else if (p.geo && this.geoGraph) {
        this.updateGeoUnit(p, dt);
        curSpeed = p.mode === 'cross' ? 2.0 : p.mode === 'waitCross' ? 0 : p.speed;
        void wasFleeing;
      } else {
        if (p.mode === 'waitCross') curSpeed = 0;
        p.mesh.position.x += p.dirX * curSpeed * dt;
        p.mesh.position.z += p.dirZ * curSpeed * dt;
        if (curSpeed > 0.2) p.mesh.rotation.y = Math.atan2(p.dirX, p.dirZ);
      }

      // Mode cycling for idle behaviours.
      p.modeTimer -= dt;
      if (p.modeTimer <= 0) {
        p.modeTimer = 3 + Math.random() * 8;
        const standing = p.speed <= 0.01;
        if (standing && p.kind !== 'police') {
          const r = Math.random();
          p.mode = r < 0.4 ? 'talk' : r < 0.62 ? 'phone' : 'stand';
        } else if (!p.geo && !p.cross) {
          p.mode = Math.random() < 0.14 ? 'phone' : 'walk';
        } else if (p.geo && p.mode === 'phone') {
          p.mode = 'walk';
        } else if (p.geo && p.mode === 'walk' && Math.random() < 0.1) {
          p.mode = 'phone';
        }
      }
      if (p.mode === 'waitCross') p.mode = 'waitCross';

      // LOD: full animation near, reduced updates far.
      const fullAnim = dist < 42 || (this.frameCounter + p.lodSeed) % 3 === 0;
      this.applyAnimation(p, dt, curSpeed, fullAnim);
      if (!fullAnim) p.phase += dt * Math.max(0.4, curSpeed) * 4.6;
    }
  }
}
