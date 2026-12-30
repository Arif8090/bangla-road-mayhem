import * as THREE from 'three';

export interface GeoNode {
  id: number;
  x: number;
  z: number;
  lat: number;
  lon: number;
}

export interface GeoEdge {
  id: number;
  f: number;
  t: number;
  name: string;
  ref: string;
  cls: string;
  /** 0 = two-way, 1 = one-way f->t, -1 = one-way t->f */
  ow: number;
  lanes: number;
  w: number;
  bridge: boolean;
  tunnel: boolean;
  layer: number;
  ms: number | null;
  surface: string;
  shape: Array<[number, number]>;
  len: number;
}

export interface DirectedEdge {
  edgeId: number;
  from: number;
  to: number;
  dirSign: 1 | -1;
  len: number;
}

export interface RouteResult {
  nodes: number[];
  edges: DirectedEdge[];
  distanceM: number;
  estTimeSec: number;
}

interface RoadsJson {
  nodes: Record<string, [number, number, number, number]>;
  edges: GeoEdge[];
}

const CLASS_FREE_SPEED: Record<string, number> = {
  motorway: 16, trunk: 14.5, primary: 11.5, secondary: 9.5, tertiary: 8.5,
  unclassified: 7.5, residential: 7, living_street: 5, service: 5.5, pedestrian: 2.5,
  motorway_link: 11, trunk_link: 10, primary_link: 9, secondary_link: 8, tertiary_link: 7.5, track: 5,
};

export function classFreeSpeedMs(cls: string, maxspeedKmh: number | null): number {
  if (maxspeedKmh && maxspeedKmh > 0) {
    return THREE.MathUtils.clamp(maxspeedKmh / 3.6, 3, 16);
  }
  return CLASS_FREE_SPEED[cls] ?? 7;
}

const CELL = 120;

export class RoadGraph {
  public readonly nodes = new Map<number, GeoNode>();
  public readonly edges: GeoEdge[] = [];
  public readonly signalNodes = new Set<number>();
  public readonly degree = new Map<number, number>();
  private adjacency = new Map<number, DirectedEdge[]>();
  private edgeCells = new Map<string, number[]>();
  private nodeCells = new Map<string, number[]>();
  private directedShapeCache = new Map<string, { pts: Array<[number, number]>; cum: number[]; len: number }>();

  constructor(roadsJson: RoadsJson, signalNodeIds: number[]) {
    for (const id of signalNodeIds) this.signalNodes.add(id);
    for (const [key, v] of Object.entries(roadsJson.nodes)) {
      const id = Number(key);
      this.nodes.set(id, { id, x: v[0], z: v[1], lat: v[2], lon: v[3] });
    }
    this.edges = roadsJson.edges;
    for (const e of this.edges) {
      const add = (from: number, to: number, dirSign: 1 | -1) => {
        if (!this.adjacency.has(from)) this.adjacency.set(from, []);
        this.adjacency.get(from)!.push({ edgeId: e.id, from, to, dirSign, len: e.len });
      };
      if (e.ow >= 0) add(e.f, e.t, 1);
      if (e.ow <= 0) add(e.t, e.f, -1);
      this.degree.set(e.f, (this.degree.get(e.f) ?? 0) + 1);
      this.degree.set(e.t, (this.degree.get(e.t) ?? 0) + 1);

      // Spatial index by edge bbox cells (expanded 12 m).
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const [x, z] of e.shape) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
      const cx0 = Math.floor((minX - 12) / CELL), cx1 = Math.floor((maxX + 12) / CELL);
      const cz0 = Math.floor((minZ - 12) / CELL), cz1 = Math.floor((maxZ + 12) / CELL);
      for (let ix = cx0; ix <= cx1; ix++) {
        for (let iz = cz0; iz <= cz1; iz++) {
          const key = `${ix},${iz}`;
          if (!this.edgeCells.has(key)) this.edgeCells.set(key, []);
          this.edgeCells.get(key)!.push(e.id);
        }
      }
    }
    for (const n of this.nodes.values()) {
      const key = `${Math.floor(n.x / CELL)},${Math.floor(n.z / CELL)}`;
      if (!this.nodeCells.has(key)) this.nodeCells.set(key, []);
      this.nodeCells.get(key)!.push(n.id);
    }
  }

  public outgoing(nodeId: number): DirectedEdge[] {
    return this.adjacency.get(nodeId) ?? [];
  }

  public directedShape(edgeId: number, dirSign: 1 | -1): { pts: Array<[number, number]>; cum: number[]; len: number } {
    const key = `${edgeId}:${dirSign}`;
    const cached = this.directedShapeCache.get(key);
    if (cached) return cached;
    const e = this.edges[edgeId];
    const pts = dirSign === 1 ? e.shape : [...e.shape].reverse();
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const value = { pts, cum, len: cum[cum.length - 1] };
    this.directedShapeCache.set(key, value);
    return value;
  }

  /** Point + tangent (unit) at arc-length s along a directed edge shape. */
  public pointAt(edgeId: number, dirSign: 1 | -1, s: number, outPos: THREE.Vector2, outTan: THREE.Vector2): void {
    const { pts, cum, len } = this.directedShape(edgeId, dirSign);
    const clamped = THREE.MathUtils.clamp(s, 0, len);
    let i = 1;
    while (i < cum.length - 1 && cum[i] < clamped) i++;
    const segLen = Math.max(0.001, cum[i] - cum[i - 1]);
    const t = (clamped - cum[i - 1]) / segLen;
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    outPos.set(ax + (bx - ax) * t, az + (bz - az) * t);
    const dx = bx - ax, dz = bz - az;
    const m = Math.hypot(dx, dz) || 1;
    outTan.set(dx / m, dz / m);
  }

  public edgesNear(x: number, z: number, radius: number): GeoEdge[] {
    const result: GeoEdge[] = [];
    const seen = new Set<number>();
    const cx0 = Math.floor((x - radius) / CELL), cx1 = Math.floor((x + radius) / CELL);
    const cz0 = Math.floor((z - radius) / CELL), cz1 = Math.floor((z + radius) / CELL);
    for (let ix = cx0; ix <= cx1; ix++) {
      for (let iz = cz0; iz <= cz1; iz++) {
        for (const id of this.edgeCells.get(`${ix},${iz}`) ?? []) {
          if (seen.has(id)) continue;
          seen.add(id);
          result.push(this.edges[id]);
        }
      }
    }
    return result;
  }

  /** Distance from point to polyline; also returns s + nearest point. */
  public nearestOnEdge(edge: GeoEdge, x: number, z: number): { dist: number; s: number; px: number; pz: number } {
    let bestDist = Infinity, bestS = 0, bestX = edge.shape[0][0], bestZ = edge.shape[0][1];
    let acc = 0;
    for (let i = 1; i < edge.shape.length; i++) {
      const [ax, az] = edge.shape[i - 1];
      const [bx, bz] = edge.shape[i];
      const dx = bx - ax, dz = bz - az;
      const segLenSq = dx * dx + dz * dz;
      const t = segLenSq > 0 ? THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / segLenSq, 0, 1) : 0;
      const px = ax + dx * t, pz = az + dz * t;
      const d = Math.hypot(x - px, z - pz);
      const segLen = Math.sqrt(segLenSq);
      if (d < bestDist) {
        bestDist = d;
        bestS = acc + segLen * t;
        bestX = px;
        bestZ = pz;
      }
      acc += segLen;
    }
    return { dist: bestDist, s: bestS, px: bestX, pz: bestZ };
  }

  public nearestEdge(x: number, z: number, maxRadius = 320): { edge: GeoEdge; dist: number; sAlongShape: number; px: number; pz: number } | null {
    for (const radius of [60, 160, maxRadius]) {
      let best: { edge: GeoEdge; dist: number; sAlongShape: number; px: number; pz: number } | null = null;
      for (const e of this.edgesNear(x, z, radius)) {
        const hit = this.nearestOnEdge(e, x, z);
        if (!best || hit.dist < best.dist) {
          best = { edge: e, dist: hit.dist, sAlongShape: hit.s, px: hit.px, pz: hit.pz };
        }
      }
      if (best && best.dist <= radius) return best;
    }
    return null;
  }

  public nearestNode(x: number, z: number, maxRadius = 400): GeoNode | null {
    let best: GeoNode | null = null;
    let bestDist = Infinity;
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let ring = 0; ring <= Math.ceil(maxRadius / CELL); ring++) {
      for (let ix = cx - ring; ix <= cx + ring; ix++) {
        for (let iz = cz - ring; iz <= cz + ring; iz++) {
          if (ring > 0 && ix > cx - ring && ix < cx + ring && iz > cz - ring && iz < cz + ring) continue;
          for (const id of this.nodeCells.get(`${ix},${iz}`) ?? []) {
            const n = this.nodes.get(id)!;
            const d = Math.hypot(n.x - x, n.z - z);
            if (d < bestDist) {
              bestDist = d;
              best = n;
            }
          }
        }
      }
      if (best && bestDist <= ring * CELL + CELL) break;
    }
    return best;
  }

  public isSignalized(nodeId: number): boolean {
    if (this.signalNodes.has(nodeId)) return true;
    if ((this.degree.get(nodeId) ?? 0) < 4) return false;
    for (const de of this.outgoing(nodeId)) {
      const cls = this.edges[de.edgeId].cls;
      if (cls === 'primary' || cls === 'trunk' || cls === 'motorway') return true;
    }
    return false;
  }

  /** Signal state at a node: 0=red, 1=yellow, 2=green. 24 s cycle, per-node offset. */
  public signalState(nodeId: number, timeSec: number): 0 | 1 | 2 {
    const offset = ((nodeId % 24) + 24) % 24;
    const phase = (timeSec + offset) % 24;
    if (phase < 10) return 2;
    if (phase < 12) return 1;
    return 0;
  }

  /**
   * A* route minimising estimated travel time (distance / speed, congestion-aware).
   * Heuristic: euclidean distance / 16 m/s (admissible).
   */
  public route(fromNode: number, toNode: number, congestion?: Map<number, number>, penalizedEdges?: Set<number>): RouteResult | null {
    if (!this.nodes.has(fromNode) || !this.nodes.has(toNode)) return null;
    const target = this.nodes.get(toNode)!;
    const edgeTime = (de: DirectedEdge): number => {
      const e = this.edges[de.edgeId];
      const cong = congestion?.get(de.edgeId) ?? 0;
      const speed = Math.max(1.2, classFreeSpeedMs(e.cls, e.ms) * (1 - cong * 0.72));
      let t = de.len / speed;
      if (penalizedEdges?.has(de.edgeId)) t *= 3.2;
      return t;
    };
    const heuristic = (n: GeoNode) => Math.hypot(n.x - target.x, n.z - target.z) / 16;

    const open: Array<{ id: number; f: number }> = [];
    const gScore = new Map<number, number>([[fromNode, 0]]);
    const came = new Map<number, DirectedEdge>();
    const closed = new Set<number>();
    const push = (id: number, f: number) => {
      open.push({ id, f });
      let i = open.length - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (open[parent].f <= open[i].f) break;
        [open[parent], open[i]] = [open[i], open[parent]];
        i = parent;
      }
    };
    const pop = (): number => {
      const top = open[0].id;
      const last = open.pop()!;
      if (open.length > 0) {
        open[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1, r = l + 1;
          let smallest = i;
          if (l < open.length && open[l].f < open[smallest].f) smallest = l;
          if (r < open.length && open[r].f < open[smallest].f) smallest = r;
          if (smallest === i) break;
          [open[smallest], open[i]] = [open[i], open[smallest]];
          i = smallest;
        }
      }
      return top;
    };

    push(fromNode, heuristic(this.nodes.get(fromNode)!));
    while (open.length > 0) {
      const current = pop();
      if (current === toNode) break;
      if (closed.has(current)) continue;
      closed.add(current);
      const curG = gScore.get(current) ?? Infinity;
      for (const de of this.outgoing(current)) {
        const ng = curG + edgeTime(de);
        if (ng < (gScore.get(de.to) ?? Infinity)) {
          gScore.set(de.to, ng);
          came.set(de.to, de);
          push(de.to, ng + heuristic(this.nodes.get(de.to)!));
        }
      }
    }
    if (!came.has(toNode) && fromNode !== toNode) return null;

    const edges: DirectedEdge[] = [];
    const nodePath: number[] = [toNode];
    let cursor = toNode;
    while (cursor !== fromNode) {
      const de = came.get(cursor)!;
      edges.push(de);
      cursor = de.from;
      nodePath.push(cursor);
    }
    edges.reverse();
    nodePath.reverse();
    const distanceM = edges.reduce((sum, de) => sum + de.len, 0);
    const estTimeSec = edges.reduce((sum, de) => sum + edgeTime(de), 0);
    return { nodes: nodePath, edges, distanceM, estTimeSec };
  }

  /** Second-best route: penalise the middle edge of the best route and re-route. */
  public routeAlternative(fromNode: number, toNode: number, congestion?: Map<number, number>): RouteResult | null {
    const best = this.route(fromNode, toNode, congestion);
    if (!best || best.edges.length < 3) return null;
    const mid = best.edges[Math.floor(best.edges.length / 2)].edgeId;
    const alt = this.route(fromNode, toNode, congestion, new Set([mid]));
    if (!alt || alt.edges.some((e) => e.edgeId === mid)) return null;
    return alt;
  }

  public freeSpeedFor(edge: GeoEdge): number {
    return classFreeSpeedMs(edge.cls, edge.ms);
  }
}
