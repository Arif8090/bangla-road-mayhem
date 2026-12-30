import { ROAD_COORDS, ROAD_WIDTH, WORLD_HALF_EXTENT } from '../config/districts';
import { CHARGER_LOCATIONS } from '../world/RoadSystem';
import { TrafficUnit } from '../traffic/TrafficVehicle';
import { RoadGraph } from '../geo/RoadGraph';

export interface PaxDestMark {
  x: number;
  z: number;
  color: string;
  labelBn: string;
  seat: number;
  active: boolean;
}

export function congestionColor(cong: number): string {
  if (cong < 0.3) return '#2fae62';
  if (cong < 0.55) return '#e8c832';
  if (cong < 0.8) return '#f07f2e';
  return '#ef3348';
}

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
  }

  public render(
    px: number,
    pz: number,
    yaw: number,
    traffic: TrafficUnit[],
    missionTarget: { x: number; z: number } | null,
    passengerDests: PaxDestMark[] = [],
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(cx, cy) - 2;
    const scale = 0.62; // px per meter

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    // Dark emerald-charcoal background matching reference
    ctx.fillStyle = '#0f211c';
    ctx.fillRect(0, 0, w, h);

    // Subtle radar rings
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();

    // Transform to player-centered heading-up coordinates
    ctx.translate(cx, cy);
    ctx.rotate(yaw);
    ctx.scale(scale, scale);
    ctx.translate(-px, -pz);

    // Hatirjheel Lake
    ctx.fillStyle = '#185468';
    ctx.fillRect(260, -WORLD_HALF_EXTENT, 120, WORLD_HALF_EXTENT * 2);

    // Roads
    ctx.fillStyle = '#475559';
    for (const rx of ROAD_COORDS) {
      ctx.fillRect(rx - ROAD_WIDTH / 2, -WORLD_HALF_EXTENT, ROAD_WIDTH, WORLD_HALF_EXTENT * 2);
    }
    for (const rz of ROAD_COORDS) {
      ctx.fillRect(-WORLD_HALF_EXTENT, rz - ROAD_WIDTH / 2, WORLD_HALF_EXTENT * 2, ROAD_WIDTH);
    }

    // Center lines
    ctx.strokeStyle = 'rgba(255,203,31,0.55)';
    ctx.lineWidth = 1.4;
    for (const rx of ROAD_COORDS) {
      ctx.beginPath();
      ctx.moveTo(rx, -WORLD_HALF_EXTENT);
      ctx.lineTo(rx, WORLD_HALF_EXTENT);
      ctx.stroke();
    }
    for (const rz of ROAD_COORDS) {
      ctx.beginPath();
      ctx.moveTo(-WORLD_HALF_EXTENT, rz);
      ctx.lineTo(WORLD_HALF_EXTENT, rz);
      ctx.stroke();
    }

    // Charging stations (bright green dots with bolt icon)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of CHARGER_LOCATIONS) {
      ctx.fillStyle = '#3dff95';
      ctx.beginPath();
      ctx.arc(c.x, c.z, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '15px serif';
      ctx.fillText('⚡', c.x, c.z);
    }

    // Nearby traffic indicators (red for lethal bus/truck, cyan for others)
    for (const u of traffic) {
      const dist = Math.hypot(u.mesh.position.x - px, u.mesh.position.z - pz);
      if (dist > 110) continue;
      ctx.fillStyle = u.lethal ? '#ff3246' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(u.mesh.position.x, u.mesh.position.z, u.lethal ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mission objective beacon
    if (missionTarget) {
      ctx.fillStyle = '#ffcb1f';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(missionTarget.x, missionTarget.z, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Passenger destination pins (screen space, heading-up projection).
    this.drawPaxPins(px, pz, yaw, scale, cx, cy, r, passengerDests);

    // Player direction arrow in center (bright yellow/pink tip)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffcb1f';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawPaxPins(
    px: number, pz: number, yaw: number, scale: number,
    cx: number, cy: number, r: number, dests: PaxDestMark[],
  ): void {
    if (dests.length === 0) return;
    const ctx = this.ctx;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const d of dests) {
      const dx = d.x - px;
      const dz = d.z - pz;
      const sx = cx + (dx * cosY - dz * sinY) * scale;
      const sy = cy + (dx * sinY + dz * cosY) * scale;
      if (Math.hypot(sx - cx, sy - cy) > r - 7) continue;
      ctx.fillStyle = d.color;
      ctx.strokeStyle = d.active ? '#ffffff' : 'rgba(0,0,0,0.55)';
      ctx.lineWidth = d.active ? 2.2 : 1.2;
      ctx.beginPath();
      ctx.arc(sx, sy, d.active ? 7.5 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#101418';
      ctx.font = 'bold 8px sans-serif';
      ctx.fillText(String(d.seat), sx, sy + 0.5);
      if (d.active && d.labelBn) {
        ctx.font = 'bold 8.5px "Anek Bangla", sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 3;
        ctx.strokeText(d.labelBn, sx, sy - 11);
        ctx.fillStyle = '#ffd84d';
        ctx.fillText(d.labelBn, sx, sy - 11);
      }
    }
    ctx.restore();
  }

  /** Geographic minimap over the real OSM road graph with simulated congestion colours. */
  public renderGeo(
    px: number,
    pz: number,
    yaw: number,
    graph: RoadGraph,
    congestion: Map<number, number>,
    traffic: TrafficUnit[],
    chargers: Array<{ x: number; z: number }>,
    destination: { x: number; z: number } | null,
    routeEdgeIds: Set<number> | null,
    passengerDests: PaxDestMark[] = [],
  ): void {
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const r = Math.min(cx, cy) - 2;
    const scale = 0.55;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#0f211c';
    ctx.fillRect(0, 0, w, h);

    ctx.translate(cx, cy);
    ctx.rotate(yaw);
    ctx.scale(scale, scale);
    ctx.translate(-px, -pz);

    const nearEdges = graph.edgesNear(px, pz, 185);
    // Route highlight underlay.
    if (routeEdgeIds) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const e of nearEdges) {
        if (!routeEdgeIds.has(e.id)) continue;
        ctx.strokeStyle = 'rgba(46,230,255,0.55)';
        ctx.lineWidth = e.w + 3.5;
        ctx.beginPath();
        e.shape.forEach(([sx, sz], i) => (i === 0 ? ctx.moveTo(sx, sz) : ctx.lineTo(sx, sz)));
        ctx.stroke();
      }
    }
    // Roads coloured by simulated congestion.
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const e of nearEdges) {
      if (e.tunnel) continue;
      const cong = congestion.get(e.id) ?? 0;
      ctx.strokeStyle = e.bridge ? '#5b7d8f' : congestionColor(cong);
      ctx.globalAlpha = e.bridge ? 0.9 : 0.88;
      ctx.lineWidth = Math.max(2.2, e.w * 0.82);
      ctx.beginPath();
      e.shape.forEach(([sx, sz], i) => (i === 0 ? ctx.moveTo(sx, sz) : ctx.lineTo(sx, sz)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const c of chargers) {
      ctx.fillStyle = '#3dff95';
      ctx.beginPath();
      ctx.arc(c.x, c.z, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '17px serif';
      ctx.fillText('⚡', c.x, c.z);
    }
    for (const u of traffic) {
      const dist = Math.hypot(u.mesh.position.x - px, u.mesh.position.z - pz);
      if (dist > 140) continue;
      ctx.fillStyle = u.lethal ? '#ff3246' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(u.mesh.position.x, u.mesh.position.z, u.lethal ? 4.2 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
    if (destination) {
      ctx.fillStyle = '#ff3fa4';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(destination.x, destination.z, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    this.drawPaxPins(px, pz, yaw, scale, cx, cy, r, passengerDests);

    // Player arrow.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffcb1f';
    ctx.strokeStyle = '#141414';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Simulated-traffic label (never "live").
    ctx.save();
    ctx.font = 'bold 8.5px "Anek Bangla", sans-serif';
    const label = 'SIMULATED TRAFFIC';
    const tw = ctx.measureText(label).width + 12;
    ctx.fillStyle = 'rgba(8,14,12,0.82)';
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - r + 5, tw, 15, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(61,255,149,0.6)';
    ctx.stroke();
    ctx.fillStyle = '#7dffb0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, cy - r + 13);
    ctx.restore();
  }
}
