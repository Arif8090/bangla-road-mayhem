import * as THREE from 'three';
import { RoadGraph, RouteResult } from './RoadGraph';
import { bearingDeg, normalizeAngleDeg } from './GeoCoordinates';

export interface NavUpdate {
  textBn: string;
  remainingM: number;
  etaSec: number;
  arrived: boolean;
  hasDestination: boolean;
}

/**
 * Congestion-aware navigation over the OSM road graph.
 * All travel-time estimates shown to the player are game-simulation estimates.
 */
export class GeoNavigation {
  public destination: { x: number; z: number; nodeId: number } | null = null;
  private route: RouteResult | null = null;
  private arrivedLatch = false;

  public clear(): void {
    this.destination = null;
    this.route = null;
    this.arrivedLatch = false;
  }

  public setDestination(
    x: number,
    z: number,
    graph: RoadGraph,
    playerPos: THREE.Vector3,
    playerYaw: number,
    congestion?: Map<number, number>,
  ): boolean {
    const destNode = graph.nearestNode(x, z, 600);
    const nearEdge = graph.nearestEdge(playerPos.x, playerPos.z, 200);
    if (!destNode || !nearEdge) return false;

    const edge = nearEdge.edge;
    const fx = -Math.sin(playerYaw);
    const fz = -Math.cos(playerYaw);
    // Which directed traversal of the current edge matches the player's heading?
    const shape = graph.directedShape(edge.id, 1);
    const endTan = {
      x: shape.pts[shape.pts.length - 1][0] - shape.pts[shape.pts.length - 2][0],
      z: shape.pts[shape.pts.length - 1][1] - shape.pts[shape.pts.length - 2][1],
    };
    void endTan;
    const startTan = {
      x: shape.pts[1][0] - shape.pts[0][0],
      z: shape.pts[1][1] - shape.pts[0][1],
    };
    const dotFwd = startTan.x * fx + startTan.z * fz;
    const starts: number[] = [];
    if (edge.ow >= 0) starts.push(edge.t);
    if (edge.ow <= 0) starts.push(edge.f);
    if (starts.length === 0) starts.push(edge.f);
    const startNode = dotFwd >= 0 ? starts[0] : (starts[starts.length - 1] ?? edge.t);

    // Try the directed continuation first, then every other plausible start
    // (OSM way ends can be node-disconnected at complex junctions).
    const candidates: number[] = [];
    for (const s of [startNode, ...starts, edge.f, edge.t]) {
      if (!candidates.includes(s)) candidates.push(s);
    }
    const nearest = graph.nearestNode(playerPos.x, playerPos.z, 300);
    if (nearest && !candidates.includes(nearest.id)) candidates.push(nearest.id);
    let route: RouteResult | null = null;
    for (const candidate of candidates) {
      route = graph.route(candidate, destNode.id, congestion);
      if (route && route.edges.length > 0) break;
      route = null;
    }
    if (!route) return false;
    this.destination = { x: destNode.x, z: destNode.z, nodeId: destNode.id };
    this.route = route;
    this.arrivedLatch = false;
    return true;
  }

  public getRouteEdgeIds(): Set<number> | null {
    if (!this.route) return null;
    return new Set(this.route.edges.map((e) => e.edgeId));
  }

  public get routeDistanceM(): number {
    return this.route?.distanceM ?? 0;
  }

  public update(graph: RoadGraph, playerPos: THREE.Vector3, congestion?: Map<number, number>): NavUpdate {
    if (!this.destination || !this.route) {
      return { textBn: '', remainingM: 0, etaSec: 0, arrived: false, hasDestination: false };
    }
    const distToDest = Math.hypot(this.destination.x - playerPos.x, this.destination.z - playerPos.z);
    if (distToDest < 14) {
      this.arrivedLatch = true;
    }
    if (this.arrivedLatch) {
      return { textBn: '🏁 গন্তব্যে পৌঁছে গেছেন!', remainingM: 0, etaSec: 0, arrived: true, hasDestination: true };
    }

    // Find the closest route edge near the player (search from the front).
    let bestIdx = 0;
    let bestDist = Infinity;
    let bestS = 0;
    const lookahead = Math.min(this.route.edges.length, 8);
    for (let i = 0; i < lookahead; i++) {
      const de = this.route.edges[i];
      const edge = graph.edges[de.edgeId];
      const hit = graph.nearestOnEdge(edge, playerPos.x, playerPos.z);
      if (hit.dist < bestDist) {
        bestDist = hit.dist;
        bestIdx = i;
        bestS = de.dirSign === 1 ? hit.s : edge.len - hit.s;
      }
    }

    let remainingM = 0;
    let etaSec = 0;
    for (let i = bestIdx; i < this.route.edges.length; i++) {
      const de = this.route.edges[i];
      const edge = graph.edges[de.edgeId];
      const segLen = i === bestIdx ? Math.max(0, de.len - bestS) : de.len;
      remainingM += segLen;
      const cong = congestion?.get(de.edgeId) ?? 0;
      const speed = Math.max(1.5, graph.freeSpeedFor(edge) * (1 - cong * 0.72));
      etaSec += segLen / speed;
    }

    // Next-junction instruction.
    const currentEdge = graph.edges[this.route.edges[bestIdx].edgeId];
    const distToJunction = Math.max(0, this.route.edges[bestIdx].len - bestS);
    const roadLabel = (edgeId: number) => {
      const e = graph.edges[edgeId];
      return e.name || e.ref || clsLabelBn(e.cls);
    };
    let instruction: string;
    if (bestIdx + 1 < this.route.edges.length) {
      const nextDe = this.route.edges[bestIdx + 1];
      const inShape = graph.directedShape(this.route.edges[bestIdx].edgeId, this.route.edges[bestIdx].dirSign);
      const outShape = graph.directedShape(nextDe.edgeId, nextDe.dirSign);
      const inPts = inShape.pts;
      const outPts = outShape.pts;
      const inBearing = bearingDeg(inPts[inPts.length - 2][0], inPts[inPts.length - 2][1], inPts[inPts.length - 1][0], inPts[inPts.length - 1][1]);
      const outBearing = bearingDeg(outPts[0][0], outPts[0][1], outPts[1][0], outPts[1][1]);
      const delta = normalizeAngleDeg(outBearing - inBearing);
      const nextName = roadLabel(nextDe.edgeId);
      const dTxt = `${Math.round(distToJunction)}মি`;
      if (Math.abs(delta) < 28) instruction = `${dTxt} পর সোজা → ${nextName}`;
      else if (delta > 0) instruction = `${dTxt} পর ডানে ↱ ${nextName}`;
      else instruction = `${dTxt} পর বামে ↰ ${nextName}`;
    } else {
      instruction = `সামনে ${Math.round(distToJunction)}মি পর গন্তব্য`;
    }

    const etaMin = Math.max(1, Math.round(etaSec / 60));
    const textBn = `🧭 ${instruction} • বাকি ${Math.round(remainingM)}মি (~${etaMin} মিনিট, সিমুলেটেড)`;
    void currentEdge;
    return { textBn, remainingM, etaSec, arrived: false, hasDestination: true };
  }
}

function clsLabelBn(cls: string): string {
  switch (cls) {
    case 'primary': return 'মূল সড়ক';
    case 'secondary': return 'মূল সড়ক';
    case 'trunk': return 'মহাসড়ক';
    case 'motorway': return 'এক্সপ্রেসওয়ে';
    case 'residential': return 'আবাসিক সড়ক';
    case 'service': return 'সার্ভিস সড়ক';
    case 'pedestrian': return 'পথচারী সড়ক';
    default: return 'সড়ক';
  }
}
