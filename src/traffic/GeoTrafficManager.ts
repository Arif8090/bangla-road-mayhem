import * as THREE from 'three';
import { TrafficDensity, VehicleKind } from '../types';
import { TrafficUnit, createTrafficMesh } from './TrafficVehicle';
import { RoadGraph, DirectedEdge, GeoEdge } from '../geo/RoadGraph';
import { GeoWorldManager } from '../geo/GeoWorldManager';

export interface GeoUnit extends TrafficUnit {
  edgeId: number;
  dirSign: 1 | -1;
  s: number;
  laneIdx: number;
  laneOffset: number;
  targetLaneOffset: number;
  route: DirectedEdge[];
  routeIdx: number;
  freeSpeed: number;
  y: number;
  panicSwerve: number;
  repathTimer: number;
  laneChangeTimer: number;
  pathLine: THREE.Line | null;
  pathDirty: boolean;
}

const DENSITY_COUNT: Record<TrafficDensity, number> = { low: 12, medium: 22, high: 34, extreme: 46 };

const KIND_WEIGHTS: Array<{ kind: VehicleKind; w: number; factor: number }> = [
  { kind: 'car', w: 0.26, factor: 1.0 },
  { kind: 'cng', w: 0.18, factor: 0.8 },
  { kind: 'motorcycle', w: 0.14, factor: 1.25 },
  { kind: 'auto', w: 0.12, factor: 0.8 },
  { kind: 'rickshaw', w: 0.1, factor: 0.5 },
  { kind: 'van', w: 0.08, factor: 0.95 },
  { kind: 'bus', w: 0.07, factor: 0.85 },
  { kind: 'truck', w: 0.05, factor: 0.8 },
];

function pickKind(edgeCls: string): { kind: VehicleKind; factor: number } {
  let roll = Math.random();
  for (const entry of KIND_WEIGHTS) {
    if (entry.kind === 'rickshaw' && (edgeCls === 'trunk' || edgeCls === 'motorway' || edgeCls === 'primary')) {
      continue; // cycle rickshaws keep off the fastest arterials
    }
    roll -= entry.w;
    if (roll <= 0) return entry;
  }
  return KIND_WEIGHTS[0];
}

export class GeoTrafficManager {
  public readonly units: GeoUnit[] = [];
  /** Simulated congestion per OSM edge id, 0 (free) .. 1 (jammed). */
  public readonly congestion = new Map<number, number>();
  private scene: THREE.Scene;
  private graph: RoadGraph;
  private geoWorld: GeoWorldManager;
  private targetCount = 22;
  private densityFactor = 1;
  private congestionTimer = 0;
  private pathsGroup = new THREE.Group();
  private pathsVisible = false;
  private tmpPos = new THREE.Vector2();
  private tmpTan = new THREE.Vector2();

  constructor(scene: THREE.Scene, graph: RoadGraph, geoWorld: GeoWorldManager, density: TrafficDensity) {
    this.scene = scene;
    this.graph = graph;
    this.geoWorld = geoWorld;
    this.pathsGroup.visible = false;
    scene.add(this.pathsGroup);
    this.setDensity(density);
  }

  public setDensity(density: TrafficDensity): void {
    this.targetCount = DENSITY_COUNT[density];
    this.densityFactor = density === 'extreme' ? 0.72 : density === 'high' ? 0.85 : density === 'low' ? 1.12 : 1;
    while (this.units.length > this.targetCount) {
      const u = this.units.pop()!;
      this.removeUnit(u);
    }
  }

  public setPathsVisible(visible: boolean): void {
    this.pathsVisible = visible;
    this.pathsGroup.visible = visible;
    if (visible) {
      for (const u of this.units) u.pathDirty = true;
    }
  }

  private dirLanes(edge: GeoEdge): number {
    const total = Math.max(1, edge.lanes);
    return edge.ow !== 0 ? total : Math.max(1, Math.ceil(total / 2));
  }

  private laneOffsetFor(edge: GeoEdge, laneIdx: number): number {
    const dirLanes = this.dirLanes(edge);
    const laneW = edge.ow !== 0 ? edge.w / dirLanes : edge.w / 2 / dirLanes;
    const carriageHalf = edge.w / 2;
    return carriageHalf - laneW / 2 - laneIdx * laneW;
  }

  private freeSpeedFor(unit: GeoUnit, edge: GeoEdge): number {
    const factor = (unit as GeoUnit & { factor?: number }).factor ?? 1;
    return Math.max(1.6, this.graph.freeSpeedFor(edge) * factor * this.densityFactor);
  }

  private randomDestinationNode(nearX: number, nearZ: number): number | null {
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 450 + Math.random() * 1000;
      const node = this.graph.nearestNode(nearX + Math.cos(angle) * dist, nearZ + Math.sin(angle) * dist, 500);
      if (node) return node.id;
    }
    return null;
  }

  private planRoute(unit: GeoUnit, fromNode: number, playerPos: THREE.Vector3): DirectedEdge[] {
    const dest = this.randomDestinationNode(playerPos.x, playerPos.z);
    if (dest !== null && dest !== fromNode) {
      const route = this.graph.route(fromNode, dest, this.congestion);
      if (route && route.edges.length > 0) return route.edges;
    }
    // Fallback: any outgoing edge from here.
    const outs = this.graph.outgoing(fromNode);
    return outs.length > 0 ? [outs[Math.floor(Math.random() * outs.length)]] : [];
  }

  private rebuildPathLine(unit: GeoUnit): void {
    if (!this.pathsVisible) return;
    if (unit.pathLine) {
      this.pathsGroup.remove(unit.pathLine);
      unit.pathLine.geometry.dispose();
      unit.pathLine = null;
    }
    const pts: THREE.Vector3[] = [];
    for (let i = unit.routeIdx; i < unit.route.length; i++) {
      const de = unit.route[i];
      const { pts: shape } = this.graph.directedShape(de.edgeId, de.dirSign);
      for (const [x, z] of shape) {
        const y = this.graph.edges[de.edgeId].bridge ? 5.6 : 0.5;
        pts.push(new THREE.Vector3(x, y, z));
      }
      if (pts.length > 320) break;
    }
    if (pts.length < 2) return;
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: unit.lethal ? 0xff3246 : 0x2ee6ff,
      transparent: true,
      opacity: 0.55,
    });
    unit.pathLine = new THREE.Line(geo, mat);
    unit.pathLine.frustumCulled = false;
    this.pathsGroup.add(unit.pathLine);
    unit.pathDirty = false;
  }

  private removeUnit(unit: GeoUnit): void {
    this.scene.remove(unit.mesh);
    if (unit.pathLine) {
      this.pathsGroup.remove(unit.pathLine);
      unit.pathLine.geometry.dispose();
      (unit.pathLine.material as THREE.Material).dispose();
      unit.pathLine = null;
    }
    unit.mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
  }

  public reset(playerPos: THREE.Vector3): void {
    for (const u of this.units) this.removeUnit(u);
    this.units.length = 0;
    this.congestion.clear();
    for (let i = 0; i < this.targetCount; i++) {
      this.spawnOne(playerPos);
    }
  }

  private spawnOne(playerPos: THREE.Vector3): void {
    for (let attempt = 0; attempt < 14; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 60 + Math.random() * 95;
      const px = playerPos.x + Math.cos(angle) * dist;
      const pz = playerPos.z + Math.sin(angle) * dist;
      const hit = this.graph.nearestEdge(px, pz, 160);
      if (!hit || hit.dist > 26) continue;
      const edge = hit.edge;
      if (edge.tunnel) continue;
      const dirSign: 1 | -1 = edge.ow < 0 ? -1 : Math.random() < 0.5 ? 1 : -1;
      if (edge.ow === 1 && dirSign !== 1) continue;
      if (edge.ow === -1 && dirSign !== -1) continue;

      const shapeInfo = this.graph.directedShape(edge.id, dirSign);
      const s0 = dirSign === 1 ? hit.sAlongShape : shapeInfo.len - hit.sAlongShape;
      const s = THREE.MathUtils.clamp(s0, 3, Math.max(4, shapeInfo.len - 4));

      const picked = pickKind(edge.cls);
      const { mesh, w, d, lethal, wheels } = createTrafficMesh(picked.kind);
      const dirLanes = this.dirLanes(edge);
      const laneIdx = Math.floor(Math.random() * dirLanes);
      const laneOffset = this.laneOffsetFor(edge, laneIdx);

      this.graph.pointAt(edge.id, dirSign, s, this.tmpPos, this.tmpTan);
      const nx = this.tmpTan.y, nz = -this.tmpTan.x;
      const wx = this.tmpPos.x + nx * laneOffset;
      const wz = this.tmpPos.y + nz * laneOffset;
      let blocked = false;
      for (const u of this.units) {
        if (Math.hypot(u.mesh.position.x - wx, u.mesh.position.z - wz) < 7) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const unit: GeoUnit = {
        mesh, kind: picked.kind, w, d,
        axis: 'z', dir: dirSign, laneCoord: 0,
        speed: 3, baseSpeed: 6, lethal, hitCooldown: 0, panicTimer: 0, wheels,
        edgeId: edge.id, dirSign, s, laneIdx, laneOffset,
        targetLaneOffset: laneOffset,
        route: [], routeIdx: 0, freeSpeed: 6,
        y: 0, panicSwerve: 0, repathTimer: 20 + Math.random() * 30,
        laneChangeTimer: 4 + Math.random() * 8, pathLine: null, pathDirty: true,
      };
      (unit as GeoUnit & { factor?: number }).factor = picked.factor;
      unit.freeSpeed = this.freeSpeedFor(unit, edge);
      unit.baseSpeed = unit.freeSpeed;

      const current: DirectedEdge = { edgeId: edge.id, dirSign, from: dirSign === 1 ? edge.f : edge.t, to: dirSign === 1 ? edge.t : edge.f, len: shapeInfo.len };
      const rest = this.planRoute(unit, current.to, playerPos);
      unit.route = [current, ...rest];
      unit.routeIdx = 0;

      const y = this.geoWorld.groundHeightAt(wx, wz, 0);
      unit.y = y;
      mesh.position.set(wx, y, wz);
      mesh.rotation.y = Math.atan2(-this.tmpTan.x, -this.tmpTan.y);
      this.scene.add(mesh);
      this.units.push(unit);
      return;
    }
  }

  public scareNearby(origin: THREE.Vector3, radius: number): void {
    for (const u of this.units) {
      const dx = u.mesh.position.x - origin.x;
      const dz = u.mesh.position.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius && dist > 0.01 && !u.lethal) {
        u.panicTimer = 1.8;
        // Swerve away from the honking player side.
        const side = dx * u.mesh.position.z >= 0 ? 1 : -1;
        u.panicSwerve = side * 1.1;
      } else if (dist < radius && u.lethal) {
        u.panicTimer = 1.2;
      }
    }
  }

  public update(dt: number, playerPos: THREE.Vector3, elapsedTotal: number): void {
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i];
      if (u.hitCooldown > 0) u.hitCooldown -= dt;
      if (u.panicTimer > 0) u.panicTimer -= dt;
      else u.panicTimer = Math.max(0, u.panicTimer);
      const distPlayer = Math.hypot(u.mesh.position.x - playerPos.x, u.mesh.position.z - playerPos.z);
      if (distPlayer > 195) {
        this.removeUnit(u);
        this.units.splice(i, 1);
      }
    }
    let spawns = 0;
    while (this.units.length < this.targetCount && spawns < 2) {
      const before = this.units.length;
      this.spawnOne(playerPos);
      if (this.units.length === before) break;
      spawns++;
    }

    // Same-edge/same-lane ordering for car-following queues.
    const laneGroups = new Map<string, GeoUnit[]>();
    for (const u of this.units) {
      const key = `${u.edgeId}:${u.dirSign}:${u.laneIdx}`;
      if (!laneGroups.has(key)) laneGroups.set(key, []);
      laneGroups.get(key)!.push(u);
    }
    const leaderOf = new Map<GeoUnit, GeoUnit | null>();
    for (const group of laneGroups.values()) {
      group.sort((a, b) => b.s - a.s);
      for (let i = 0; i < group.length; i++) {
        leaderOf.set(group[i], i > 0 ? group[i - 1] : null);
      }
    }

    const pVec = new THREE.Vector2();
    const tVec = new THREE.Vector2();

    for (const u of this.units) {
      const edge = this.graph.edges[u.edgeId];
      const shapeInfo = this.graph.directedShape(u.edgeId, u.dirSign);
      const remaining = shapeInfo.len - u.s;
      let desired = this.freeSpeedFor(u, edge);
      u.freeSpeed = desired;

      // --- Signal stop line ---
      const endNode = u.dirSign === 1 ? edge.t : edge.f;
      if (this.graph.isSignalized(endNode)) {
        const state = this.graph.signalState(endNode, elapsedTotal);
        const distToStop = remaining - 7.5;
        const runsYellow = state === 1 && distToStop <= 6;
        if (state !== 2 && !runsYellow && distToStop < 26) {
          const factor = THREE.MathUtils.clamp(distToStop / 26, 0, 1);
          desired = Math.min(desired, desired * factor);
          if (distToStop <= 0.3) desired = 0;
        }
      }

      // --- Junction yield: another vehicle is (closer to) entering the same node ---
      if (remaining < 15) {
        const node = this.graph.nodes.get(endNode);
        if (node) {
          for (const other of this.units) {
            if (other === u || other.edgeId === u.edgeId) continue;
            const od = Math.hypot(other.mesh.position.x - node.x, other.mesh.position.z - node.z);
            if (od < 11 && remaining > 5) {
              desired = Math.min(desired, 1.4);
            }
          }
        }
      }

      // --- Car following (same lane queue) ---
      const leader = leaderOf.get(u) ?? null;
      if (leader) {
        const gap = (leader.s - leader.d / 2) - (u.s + u.d / 2);
        const desiredGap = 2.2 + u.speed * 0.9;
        if (gap < desiredGap * 2.2) {
          desired = Math.min(desired, leader.speed * THREE.MathUtils.clamp(gap / desiredGap, 0, 1));
          if (gap < 0.9) desired = 0;
        }
      }

      // Heading for proximity checks.
      this.graph.pointAt(u.edgeId, u.dirSign, u.s, pVec, tVec);
      const fx = tVec.x, fz = tVec.y;

      // --- Player ahead reaction ---
      const toPlayerX = playerPos.x - u.mesh.position.x;
      const toPlayerZ = playerPos.z - u.mesh.position.z;
      const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
      if (distToPlayer < 15 && distToPlayer > 0.01) {
        const aheadDot = (toPlayerX * fx + toPlayerZ * fz) / distToPlayer;
        if (aheadDot > 0.35) {
          desired = Math.min(desired, desired * THREE.MathUtils.clamp((distToPlayer - 4) / 11, 0, 1));
          if (distToPlayer < 5) desired = 0;
        }
      }

      // --- General proximity safety (prevents overlaps at junctions) ---
      for (const other of this.units) {
        if (other === u) continue;
        const dx = other.mesh.position.x - u.mesh.position.x;
        const dz = other.mesh.position.z - u.mesh.position.z;
        const dist = Math.hypot(dx, dz);
        const threshold = (u.d + other.d) / 2 + 4;
        if (dist < threshold && dist > 0.01) {
          const aheadDot = (dx * fx + dz * fz) / dist;
          if (aheadDot > 0.25) {
            desired = Math.min(desired, Math.max(0, other.speed * 0.85));
            if (dist < (u.d + other.d) / 2 + 1.1) desired = 0;
          }
        }
      }

      if (u.panicTimer > 0 && !u.lethal) desired *= 1.25;

      // --- Smooth accel / brake ---
      const accel = desired > u.speed ? 3.1 : 6.5;
      u.speed += THREE.MathUtils.clamp(desired - u.speed, -accel * dt * (desired > u.speed ? 1 : 1.4), accel * dt);
      u.speed = Math.max(0, u.speed);

      // --- Lane changing (overtake a slow leader) ---
      u.laneChangeTimer -= dt;
      if (u.laneChangeTimer <= 0) {
        u.laneChangeTimer = 5 + Math.random() * 9;
        const lanes = this.dirLanes(edge);
        if (lanes > 1 && leader && u.speed < this.freeSpeedFor(u, edge) * 0.72) {
          const cand = u.laneIdx + (Math.random() < 0.5 ? -1 : 1);
          if (cand >= 0 && cand < lanes) {
            let clear = true;
            for (const other of this.units) {
              if (other !== u && other.edgeId === u.edgeId && other.dirSign === u.dirSign && other.laneIdx === cand && Math.abs(other.s - u.s) < 10) {
                clear = false;
                break;
              }
            }
            if (clear) {
              u.laneIdx = cand;
              u.targetLaneOffset = this.laneOffsetFor(edge, cand);
            }
          }
        }
      }
      if (u.panicTimer > 0 && !u.lethal) {
        u.targetLaneOffset = this.laneOffsetFor(edge, u.laneIdx) + u.panicSwerve;
      }
      const latRate = 1.1 * dt;
      u.laneOffset += THREE.MathUtils.clamp(u.targetLaneOffset - u.laneOffset, -latRate, latRate);

      // --- Advance along directed shape ---
      u.s += u.speed * dt;
      u.repathTimer -= dt;
      if (u.s >= shapeInfo.len) {
        const carry = u.s - shapeInfo.len;
        u.routeIdx++;
        if (u.routeIdx >= u.route.length) {
          const fromNode = endNode;
          u.route = this.planRoute(u, fromNode, playerPos);
          u.routeIdx = 0;
          u.pathDirty = true;
          if (u.route.length === 0) {
            u.speed = 0;
            continue;
          }
        }
        const next = u.route[u.routeIdx];
        u.edgeId = next.edgeId;
        u.dirSign = next.dirSign;
        u.s = Math.max(0, carry);
        const nextEdge = this.graph.edges[u.edgeId];
        u.laneIdx = Math.min(u.laneIdx, this.dirLanes(nextEdge) - 1);
        u.targetLaneOffset = this.laneOffsetFor(nextEdge, u.laneIdx);
        u.pathDirty = true;
      } else if (u.repathTimer <= 0) {
        // Occasional re-route so vehicles do not all converge on one destination.
        u.repathTimer = 35 + Math.random() * 30;
        const destNode = u.route.length > 0 ? u.route[u.route.length - 1].to : endNode;
        const replanned = this.graph.route(endNode, destNode, this.congestion);
        if (replanned && replanned.edges.length > 1) {
          u.route = [u.route[u.routeIdx], ...replanned.edges];
          u.routeIdx = 0;
          u.pathDirty = true;
        }
      }

      // --- Place mesh ---
      this.graph.pointAt(u.edgeId, u.dirSign, u.s, pVec, tVec);
      const nx = tVec.y, nz = -tVec.x;
      const wx = pVec.x + nx * u.laneOffset;
      const wz = pVec.y + nz * u.laneOffset;
      const targetY = this.geoWorld.groundHeightAt(wx, wz, u.y);
      u.y += (targetY - u.y) * Math.min(1, dt * 7);
      u.mesh.position.set(wx, u.y, wz);
      u.mesh.rotation.y = Math.atan2(-tVec.x, -tVec.y);
      const spin = u.speed * dt * 2.4;
      for (const wheel of u.wheels) wheel.rotation.x += spin;
      if (u.pathDirty) {
        this.rebuildPathLine(u);
        u.pathDirty = false;
      }
    }

    // --- Congestion estimation (edges with traffic slow down far below free speed) ---
    this.congestionTimer -= dt;
    if (this.congestionTimer <= 0) {
      this.congestionTimer = 0.8;
      const sums = new Map<number, { ratio: number; n: number }>();
      for (const u of this.units) {
        const e = this.graph.edges[u.edgeId];
        const free = Math.max(1, this.graph.freeSpeedFor(e));
        const entry = sums.get(u.edgeId) ?? { ratio: 0, n: 0 };
        entry.ratio += u.speed / free;
        entry.n++;
        sums.set(u.edgeId, entry);
      }
      for (const [edgeId, entry] of sums) {
        const avgRatio = entry.n > 0 ? entry.ratio / entry.n : 1;
        const target = THREE.MathUtils.clamp(1 - avgRatio, 0, 1);
        const prev = this.congestion.get(edgeId) ?? 0;
        this.congestion.set(edgeId, prev * 0.45 + target * 0.55);
      }
      for (const [edgeId, value] of [...this.congestion.entries()]) {
        if (!sums.has(edgeId)) {
          const decayed = value * 0.82;
          if (decayed < 0.03) this.congestion.delete(edgeId);
          else this.congestion.set(edgeId, decayed);
        }
      }
    }
  }
}
