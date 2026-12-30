import { DISTRICTS, ROAD_COORDS, ROAD_WIDTH, WORLD_HALF_EXTENT } from '../config/districts';
import { CHARGER_LOCATIONS } from '../world/RoadSystem';
import { RoadGraph } from '../geo/RoadGraph';
import { GEO_AREAS } from '../geo/GeoWorldManager';
import { latLonToWorld } from '../geo/GeoCoordinates';
import { congestionColor, PaxDestMark } from './Minimap';

export interface GeoMapProviders {
  graph: RoadGraph;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  congestion: Map<number, number>;
  chargers: Array<{ x: number; z: number; type?: string }>;
  destination: { x: number; z: number } | null;
  routeEdgeIds: Set<number> | null;
  traffic: Array<{ x: number; z: number; lethal: boolean }>;
  passengerDests?: PaxDestMark[];
}

export class MapManager {
  public readonly el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private zoom = 1.0;
  private open = false;
  private onClose?: () => void;
  private geo: GeoMapProviders | null = null;
  private geoMode = false;
  private lastTransform: { scale: number; centerX: number; centerZ: number } | null = null;
  public onGeoDestinationPick?: (x: number, z: number) => void;

  constructor(container: HTMLElement, onClose?: () => void) {
    this.onClose = onClose;
    this.el = document.createElement('div');
    this.el.className = 'modal-overlay';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="modal-card map-card">
        <div class="modal-head">
          <h3>🗺️ ঢাকা শহর ম্যাপ</h3>
          <button class="icon-btn" id="mapCloseBtn" aria-label="বন্ধ">✕</button>
        </div>
        <div class="map-wrap">
          <canvas id="fullMapCanvas" width="520" height="520"></canvas>
        </div>
        <div class="map-controls">
          <button class="chip-btn" id="mapZoomIn">＋ জুম</button>
          <button class="chip-btn" id="mapZoomOut">－ জুম</button>
          <span class="map-legend"><i style="background:#ffcb1f"></i> আপনি</span>
          <span class="map-legend"><i style="background:#3dff95"></i> চার্জ</span>
          <span class="map-legend"><i style="background:#ff3fa4"></i> মিশন</span>
        </div>
      </div>
    `;
    container.appendChild(this.el);
    this.canvas = this.el.querySelector('#fullMapCanvas')!;
    this.ctx = this.canvas.getContext('2d')!;

    this.el.querySelector('#mapCloseBtn')?.addEventListener('click', () => this.hide());
    this.el.querySelector('#mapZoomIn')?.addEventListener('click', () => {
      this.zoom = Math.min(2.6, this.zoom + 0.35);
    });
    this.el.querySelector('#mapZoomOut')?.addEventListener('click', () => {
      this.zoom = Math.max(0.75, this.zoom - 0.35);
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.geoMode || !this.lastTransform) return;
      const rect = this.canvas.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * this.canvas.width;
      const sy = ((e.clientY - rect.top) / rect.height) * this.canvas.height;
      const wx = this.lastTransform.centerX + (sx - this.canvas.width / 2) / this.lastTransform.scale;
      const wz = this.lastTransform.centerZ + (sy - this.canvas.height / 2) / this.lastTransform.scale;
      this.onGeoDestinationPick?.(wx, wz);
    });
  }

  public updateGeoProviders(providers: GeoMapProviders): void {
    this.geo = providers;
  }

  public setGeoMode(on: boolean, providers?: GeoMapProviders): void {
    this.geoMode = on;
    if (providers) this.geo = providers;
    const legend = this.el.querySelector('.map-controls');
    if (legend) {
      legend.innerHTML = on
        ? `<button class="chip-btn" id="mapZoomIn2">＋ জুম</button>
           <button class="chip-btn" id="mapZoomOut2">－ জুম</button>
           <span class="map-legend">ট্যাপ করে গন্তব্য বাছুন</span>
           <span class="map-legend"><i style="background:#3dff95"></i> সবুজ=ফাঁকা</span>
           <span class="map-legend"><i style="background:#ef3348"></i> লাল=জ্যাম (সিমুলেটেড)</span>`
        : `<button class="chip-btn" id="mapZoomIn">＋ জুম</button>
           <button class="chip-btn" id="mapZoomOut">－ জুম</button>
           <span class="map-legend"><i style="background:#ffcb1f"></i> আপনি</span>
           <span class="map-legend"><i style="background:#3dff95"></i> চার্জ</span>
           <span class="map-legend"><i style="background:#ff3fa4"></i> মিশন</span>`;
      this.el.querySelector('#mapZoomIn2')?.addEventListener('click', () => { this.zoom = Math.min(3.2, this.zoom + 0.35); });
      this.el.querySelector('#mapZoomOut2')?.addEventListener('click', () => { this.zoom = Math.max(0.6, this.zoom - 0.35); });
    }
  }

  public get isOpen(): boolean {
    return this.open;
  }

  public show(): void {
    this.open = true;
    this.el.hidden = false;
  }

  public hide(): void {
    this.open = false;
    this.el.hidden = true;
    this.onClose?.();
  }

  public render(px: number, pz: number, yaw: number, missionTarget: { x: number; z: number } | null): void {
    if (!this.open) return;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f1f1b';
    ctx.fillRect(0, 0, w, h);

    const baseScale = (w * 0.85) / (WORLD_HALF_EXTENT * 2);
    const scale = baseScale * this.zoom;

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-px * (this.zoom > 1 ? 0.65 : 0), -pz * (this.zoom > 1 ? 0.65 : 0));

    // Lake
    ctx.fillStyle = '#18596e';
    ctx.fillRect(260, -WORLD_HALF_EXTENT, 120, WORLD_HALF_EXTENT * 2);

    // Roads
    ctx.fillStyle = '#475569';
    for (const rx of ROAD_COORDS) ctx.fillRect(rx - ROAD_WIDTH / 2, -WORLD_HALF_EXTENT, ROAD_WIDTH, WORLD_HALF_EXTENT * 2);
    for (const rz of ROAD_COORDS) ctx.fillRect(-WORLD_HALF_EXTENT, rz - ROAD_WIDTH / 2, WORLD_HALF_EXTENT * 2, ROAD_WIDTH);

    // District names
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = 'bold 18px "Anek Bangla", sans-serif';
    ctx.textAlign = 'center';
    for (const d of DISTRICTS) {
      ctx.fillText(d.nameBn.split(' ')[0], d.centerX, d.centerZ - 14);
    }

    // Charging stations
    for (const c of CHARGER_LOCATIONS) {
      ctx.fillStyle = '#3dff95';
      ctx.beginPath();
      ctx.arc(c.x, c.z, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mission marker
    if (missionTarget) {
      ctx.fillStyle = '#ff3fa4';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(missionTarget.x, missionTarget.z, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Player marker
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffcb1f';
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(12, 12);
    ctx.lineTo(0, 6);
    ctx.lineTo(-12, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  /** Full-screen geographic map over the OSM graph. Tap sets the navigation destination. */
  public renderGeo(px: number, pz: number, yaw: number): void {
    if (!this.open || !this.geo) return;
    const { graph, bounds, congestion, chargers, destination, routeEdgeIds, traffic, passengerDests } = this.geo;
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f1f1b';
    ctx.fillRect(0, 0, w, h);

    const spanX = Math.max(1, bounds.maxX - bounds.minX);
    const spanZ = Math.max(1, bounds.maxZ - bounds.minZ);
    const baseScale = Math.min(w / spanX, h / spanZ) * 0.98;
    const scale = baseScale * this.zoom;
    const centerX = this.zoom > 1.15 ? px : (bounds.minX + bounds.maxX) / 2;
    const centerZ = this.zoom > 1.15 ? pz : (bounds.minZ + bounds.maxZ) / 2;
    this.lastTransform = { scale, centerX, centerZ };

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(scale, scale);
    ctx.translate(-centerX, -centerZ);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const viewHalfW = w / 2 / scale;
    const viewHalfH = h / 2 / scale;
    const edges = graph.edges;

    if (routeEdgeIds) {
      for (const e of edges) {
        if (!routeEdgeIds.has(e.id)) continue;
        ctx.strokeStyle = 'rgba(46,230,255,0.65)';
        ctx.lineWidth = e.w + 6 / scale;
        ctx.beginPath();
        e.shape.forEach(([sx, sz], i) => (i === 0 ? ctx.moveTo(sx, sz) : ctx.lineTo(sx, sz)));
        ctx.stroke();
      }
    }
    for (const e of edges) {
      if (e.tunnel) continue;
      const mx = e.shape[Math.floor(e.shape.length / 2)][0];
      const mz = e.shape[Math.floor(e.shape.length / 2)][1];
      if (Math.abs(mx - centerX) > viewHalfW + 60 || Math.abs(mz - centerZ) > viewHalfH + 60) continue;
      ctx.strokeStyle = e.bridge ? '#5b7d8f' : congestionColor(congestion.get(e.id) ?? 0);
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = Math.max(e.w * 0.85, 5 / scale);
      ctx.beginPath();
      e.shape.forEach(([sx, sz], i) => (i === 0 ? ctx.moveTo(sx, sz) : ctx.lineTo(sx, sz)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const t of traffic) {
      ctx.fillStyle = t.lethal ? '#ff3246' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(t.x, t.z, 14 / scale, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const c of chargers) {
      const ringColor = c.type === 'shop' ? '#fcd34d' : c.type === 'garage' ? '#2ee6ff' : '#3dff95';
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 3 / scale;
      ctx.beginPath();
      ctx.arc(c.x, c.z, 26 / scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#3dff95';
      ctx.font = `${Math.round(26 / scale)}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡', c.x, c.z);
    }
    if (destination) {
      ctx.fillStyle = '#ff3fa4';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3 / scale;
      ctx.beginPath();
      ctx.arc(destination.x, destination.z, 34 / scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    // Passenger destination pins (seat colours, active highlighted).
    if (passengerDests) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const d of passengerDests) {
        const pr = (d.active ? 30 : 24) / scale;
        ctx.fillStyle = d.color;
        ctx.strokeStyle = d.active ? '#ffffff' : 'rgba(0,0,0,0.6)';
        ctx.lineWidth = (d.active ? 4 : 2) / scale;
        ctx.beginPath();
        ctx.arc(d.x, d.z, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#101418';
        ctx.font = `bold ${Math.round(26 / scale)}px sans-serif`;
        ctx.fillText(String(d.seat), d.x, d.z);
        ctx.font = `bold ${Math.round(20 / scale)}px "Anek Bangla", sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 5 / scale;
        ctx.strokeText(d.labelBn, d.x, d.z - pr - 16 / scale);
        ctx.fillStyle = d.active ? '#ffd84d' : '#ffffff';
        ctx.fillText(d.labelBn, d.x, d.z - pr - 16 / scale);
      }
    }

    // Area labels (real OSM coordinates).
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `bold ${Math.round(15 / scale)}px "Anek Bangla", sans-serif`;
    ctx.textAlign = 'center';
    for (const area of GEO_AREAS) {
      const p = latLonToWorld(area.lat, area.lon);
      if (Math.abs(p.x - centerX) > viewHalfW || Math.abs(p.z - centerZ) > viewHalfH) continue;
      ctx.fillText(area.nameBn, p.x, p.z);
    }
    // A few primary road names near the centre.
    ctx.font = `${Math.round(10 / scale)}px "Anek Bangla", sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    let labels = 0;
    for (const e of graph.edgesNear(centerX, centerZ, Math.min(viewHalfW, viewHalfH))) {
      if (labels >= 10) break;
      if (!e.name || (e.cls !== 'primary' && e.cls !== 'trunk' && e.cls !== 'secondary')) continue;
      const mid = e.shape[Math.floor(e.shape.length / 2)];
      ctx.fillText(e.name, mid[0], mid[1]);
      labels++;
    }

    // Player marker (north-up).
    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffcb1f';
    ctx.beginPath();
    const s = 30 / scale;
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.7, s * 0.7);
    ctx.lineTo(0, s * 0.35);
    ctx.lineTo(-s * 0.7, s * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();

    // Simulated traffic banner (screen space).
    ctx.save();
    ctx.font = 'bold 13px "Anek Bangla", sans-serif';
    const label = '🗺️ REAL DHAKA ROADS • SIMULATED TRAFFIC';
    const tw = ctx.measureText(label).width + 22;
    ctx.fillStyle = 'rgba(8,14,12,0.85)';
    ctx.beginPath();
    ctx.roundRect(10, 10, tw, 24, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(61,255,149,0.65)';
    ctx.stroke();
    ctx.fillStyle = '#7dffb0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 21, 23);
    ctx.restore();
  }
}
