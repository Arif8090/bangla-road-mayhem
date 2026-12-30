export interface DebugInfo {
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  roadLabel: string;
  roadId: string;
  nodeId: string;
  chunkId: string;
  activeChunks: number;
  trafficCount: number;
  pedestrianCount: number;
  fps: number;
  frameMs: number;
  physicsMs: number;
  trafficMs: number;
  rendererBackend: string;
  rapierActive: boolean;
  memoryMb: number | null;
  mapMode: string;
  // v3 physics readouts (SI units)
  accelMs2: number;
  steerDeg: number;
  yawRateDeg: number;
  motorForceN: number;
  brakeForceN: number;
  rollingForceN: number;
  dragForceN: number;
  slopeForceN: number;
  gripPct: number;
  suspensionMm: number;
  stepLabel: string;
}

export interface DebugOverlayCallbacks {
  onOverlay: (name: 'centerlines' | 'nodes' | 'chunks' | 'paths' | 'physics', visible: boolean) => void;
}

export class DebugPanel {
  public readonly el: HTMLElement;
  private body: HTMLElement;
  private cb: DebugOverlayCallbacks;
  private refreshTimer = 0;

  constructor(container: HTMLElement, cb: DebugOverlayCallbacks) {
    this.cb = cb;
    this.el = document.createElement('div');
    this.el.className = 'debug-panel';
    this.el.hidden = true;
    this.el.innerHTML = `
      <div class="debug-head">
        <span>🐛 DEBUG (v2 Geo)</span>
        <button class="icon-btn" id="dbgClose" aria-label="বন্ধ">✕</button>
      </div>
      <div class="debug-body" id="dbgBody">…</div>
      <div class="debug-toggles">
        <label><input type="checkbox" id="dbgCenter" /> রোড সেন্টারলাইন</label>
        <label><input type="checkbox" id="dbgNodes" /> জংশন নোড</label>
        <label><input type="checkbox" id="dbgChunks" /> চাঙ্ক বর্ডার</label>
        <label><input type="checkbox" id="dbgPaths" /> ট্রাফিক পাথ</label>
        <label><input type="checkbox" id="dbgPhysics" /> ফিজিক্স ওভারলে</label>
      </div>
    `;
    container.appendChild(this.el);
    this.body = this.el.querySelector('#dbgBody')!;
    this.el.querySelector('#dbgClose')?.addEventListener('click', () => this.setVisible(false));
    const bind = (id: string, name: 'centerlines' | 'nodes' | 'chunks' | 'paths' | 'physics') => {
      this.el.querySelector(id)?.addEventListener('change', (e) => {
        this.cb.onOverlay(name, (e.target as HTMLInputElement).checked);
      });
    };
    bind('#dbgCenter', 'centerlines');
    bind('#dbgNodes', 'nodes');
    bind('#dbgChunks', 'chunks');
    bind('#dbgPaths', 'paths');
    bind('#dbgPhysics', 'physics');
  }

  public get visible(): boolean {
    return !this.el.hidden;
  }

  public setVisible(v: boolean): void {
    this.el.hidden = !v;
  }

  public toggle(): boolean {
    this.setVisible(!this.visible);
    return this.visible;
  }

  public update(dt: number, info: DebugInfo | null): void {
    if (this.el.hidden || !info) return;
    this.refreshTimer -= dt;
    if (this.refreshTimer > 0) return;
    this.refreshTimer = 0.25;
    const mem = info.memoryMb !== null ? `${info.memoryMb.toFixed(0)} MB` : 'n/a';
    this.body.innerHTML = [
      `ম্যাপ: ${info.mapMode} • রেন্ডার: ${info.rendererBackend} • Rapier: ${info.rapierActive ? 'on' : 'off'}`,
      `lat ${info.lat.toFixed(6)} · lon ${info.lon.toFixed(6)}`,
      `world x ${info.worldX.toFixed(1)} · z ${info.worldZ.toFixed(1)}`,
      `রোড: ${info.roadLabel} (${info.roadId}) · নোড: ${info.nodeId}`,
      `চাঙ্ক: ${info.chunkId} · সক্রিয়: ${info.activeChunks}`,
      `ট্রাফিক ${info.trafficCount} · পথচারী ${info.pedestrianCount}`,
      `FPS ${info.fps} · frame ${info.frameMs.toFixed(1)}ms`,
      `physics ${info.physicsMs.toFixed(1)}ms · traffic ${info.trafficMs.toFixed(1)}ms`,
      `a ${info.accelMs2.toFixed(2)}m/s² · δ ${info.steerDeg.toFixed(1)}° · yaw ${info.yawRateDeg.toFixed(0)}°/s`,
      `Fmot ${Math.round(info.motorForceN)}N Fbrk ${Math.round(info.brakeForceN)}N Froll ${Math.round(info.rollingForceN)}N Fdrag ${Math.round(info.dragForceN)}N Fslope ${Math.round(info.slopeForceN)}N`,
      `grip ${Math.round(info.gripPct)}% · susp ${info.suspensionMm.toFixed(0)}mm · ${info.stepLabel}`,
      `JS heap: ${mem}`,
    ].join('<br>');
  }
}
