import * as THREE from 'three';
import { GraphicsPreset, WeatherMode } from '../types';
import { GRAPHICS_CONFIGS } from './Renderer';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly sun: THREE.DirectionalLight;
  public readonly hemi: THREE.HemisphereLight;
  public readonly fill: THREE.DirectionalLight;
  public readonly fog: THREE.FogExp2;
  private readonly skyMesh: THREE.Mesh;
  private readonly skyCanvas: HTMLCanvasElement;
  private readonly skyTex: THREE.CanvasTexture;
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private rainEnabled = false;

  constructor() {
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0xd8e0e6, 0.0052);
    this.scene.fog = this.fog;

    // Sky dome with painted Dhaka daylight/haze/clouds gradient
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 512;
    this.skyCanvas.height = 256;
    this.skyTex = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    this.paintSky('sunny');
    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(520, 24, 14),
      new THREE.MeshBasicMaterial({ map: this.skyTex, side: THREE.BackSide, fog: false, depthWrite: false }),
    );
    this.scene.add(this.skyMesh);

    // Three-point outdoor Dhaka urban lighting
    this.hemi = new THREE.HemisphereLight(0xdff2ff, 0x5c5346, 0.92);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff1d2, 2.0);
    this.sun.position.set(55, 95, 42);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.camera.near = 10;
    this.sun.shadow.camera.far = 260;
    const d = 68;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.06; // reduces shadow acne on merged geo geometry (Context7 pattern)
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.fill = new THREE.DirectionalLight(0x9bc4f2, 0.45);
    this.fill.position.set(-40, 30, -50);
    this.scene.add(this.fill);

    // Monsoon rain streak system
    const count = 420;
    this.rainPositions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * 70;
      const ry = Math.random() * 28;
      const rz = (Math.random() - 0.5) * 70;
      this.rainPositions[i * 6 + 0] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.12;
      this.rainPositions[i * 6 + 4] = ry - 1.35;
      this.rainPositions[i * 6 + 5] = rz - 0.1;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd4e8f7,
      transparent: true,
      opacity: 0.48,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  private paintSky(weather: WeatherMode): void {
    const ctx = this.skyCanvas.getContext('2d')!;
    const w = this.skyCanvas.width;
    const h = this.skyCanvas.height;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    if (weather === 'sunny') {
      g.addColorStop(0.0, '#2c7ac9');
      g.addColorStop(0.32, '#69b0ea');
      g.addColorStop(0.54, '#cbe3f2');
      g.addColorStop(0.68, '#ebe2d1');
      g.addColorStop(1.0, '#c2b9aa');
    } else if (weather === 'cloudy') {
      g.addColorStop(0.0, '#5a6b7d');
      g.addColorStop(0.4, '#8fa0b2');
      g.addColorStop(0.65, '#c2ccd4');
      g.addColorStop(1.0, '#8d9398');
    } else if (weather === 'evening') {
      g.addColorStop(0.0, '#162447');
      g.addColorStop(0.28, '#4a3060');
      g.addColorStop(0.48, '#c2524c');
      g.addColorStop(0.6, '#f4a261');
      g.addColorStop(0.75, '#7e6058');
      g.addColorStop(1.0, '#2b242c');
    } else {
      g.addColorStop(0.0, '#2f3d4c');
      g.addColorStop(0.42, '#536270');
      g.addColorStop(0.68, '#7a8894');
      g.addColorStop(1.0, '#465057');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Soft sun halo
    if (weather === 'sunny' || weather === 'evening') {
      const sx = w * 0.62;
      const sy = weather === 'sunny' ? h * 0.28 : h * 0.49;
      const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 70);
      sg.addColorStop(0, weather === 'sunny' ? 'rgba(255,250,220,0.95)' : 'rgba(255,210,120,0.92)');
      sg.addColorStop(0.3, weather === 'sunny' ? 'rgba(255,235,175,0.45)' : 'rgba(255,140,80,0.4)');
      sg.addColorStop(1, 'rgba(255,230,180,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(sx - 70, sy - 70, 140, 140);
    }

    // Cumulus cloud puffs
    const cloudAlpha = weather === 'sunny' ? 0.55 : weather === 'evening' ? 0.32 : 0.42;
    ctx.fillStyle = weather === 'rain' ? `rgba(60,72,84,${cloudAlpha})` : `rgba(255,250,242,${cloudAlpha})`;
    for (let i = 0; i < 24; i++) {
      const cx = ((i * 73) % w);
      const cy = h * 0.28 + ((i * 29) % (h * 0.22));
      const rx = 20 + (i % 4) * 14;
      const ry = 7 + (i % 3) * 5;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    this.skyTex.needsUpdate = true;
  }

  public applyWeather(weather: WeatherMode): void {
    this.paintSky(weather);
    this.rainEnabled = weather === 'rain';
    this.rainLines.visible = this.rainEnabled;

    if (weather === 'sunny') {
      this.scene.background = new THREE.Color(0xc8dff0);
      this.fog.color.setHex(0xd8e0e4);
      this.fog.density = 0.0046;
      this.hemi.color.setHex(0xdff2ff);
      this.hemi.groundColor.setHex(0x695a45);
      this.hemi.intensity = 0.92;
      this.sun.color.setHex(0xfff1d2);
      this.sun.intensity = 2.0;
      this.fill.intensity = 0.45;
    } else if (weather === 'cloudy') {
      this.scene.background = new THREE.Color(0xa6b2bd);
      this.fog.color.setHex(0xb4bec6);
      this.fog.density = 0.0068;
      this.hemi.color.setHex(0xdde4ec);
      this.hemi.groundColor.setHex(0x4d4e50);
      this.hemi.intensity = 1.0;
      this.sun.color.setHex(0xe8eef2);
      this.sun.intensity = 1.1;
      this.fill.intensity = 0.55;
    } else if (weather === 'evening') {
      this.scene.background = new THREE.Color(0x614357);
      this.fog.color.setHex(0x7c575c);
      this.fog.density = 0.0062;
      this.hemi.color.setHex(0xffb88c);
      this.hemi.groundColor.setHex(0x282130);
      this.hemi.intensity = 0.72;
      this.sun.color.setHex(0xff9955);
      this.sun.intensity = 1.55;
      this.fill.color.setHex(0x5a7bc0);
      this.fill.intensity = 0.5;
    } else {
      this.scene.background = new THREE.Color(0x5a6875);
      this.fog.color.setHex(0x6b7882);
      this.fog.density = 0.0095;
      this.hemi.color.setHex(0xb8c8d6);
      this.hemi.groundColor.setHex(0x2c3236);
      this.hemi.intensity = 0.85;
      this.sun.color.setHex(0xc8d8e6);
      this.sun.intensity = 0.8;
      this.fill.intensity = 0.45;
    }
  }

  public applyGraphics(preset: GraphicsPreset): void {
    const cfg = GRAPHICS_CONFIGS[preset];
    this.sun.castShadow = cfg.shadowEnabled;
    if (cfg.shadowEnabled && this.sun.shadow.mapSize.x !== cfg.shadowSize) {
      this.sun.shadow.mapSize.set(cfg.shadowSize, cfg.shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  private sunFollowAcc = 0;
  private sunLastX = Infinity;
  private sunLastZ = Infinity;
  /** Set by Renderer when the shadow map is on-demand (autoUpdate=false). */
  public shadowInvalidator: (() => void) | null = null;

  public update(dt: number, targetPos: THREE.Vector3): void {
    // Keep sky dome and shadow frustum centered on player
    this.skyMesh.position.set(targetPos.x, 0, targetPos.z);
    this.sun.position.set(targetPos.x + 55, targetPos.y + 92, targetPos.z + 42);
    this.sun.target.position.set(targetPos.x, targetPos.y, targetPos.z);
    this.sun.target.updateMatrixWorld();
    // On-demand shadow map: only refresh when the frustum actually moved.
    const moved = Math.hypot(targetPos.x - this.sunLastX, targetPos.z - this.sunLastZ);
    this.sunFollowAcc += dt;
    if (this.shadowInvalidator && (moved > 6 || this.sunFollowAcc > 0.5)) {
      this.shadowInvalidator();
      this.sunLastX = targetPos.x;
      this.sunLastZ = targetPos.z;
      this.sunFollowAcc = 0;
    }

    if (this.rainEnabled) {
      this.rainLines.position.set(targetPos.x, 0, targetPos.z);
      const arr = this.rainPositions;
      const fall = 32 * dt;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= fall;
        arr[i + 4] -= fall;
        if (arr[i + 1] < 0) {
          const rx = (Math.random() - 0.5) * 70;
          const ry = 22 + Math.random() * 8;
          const rz = (Math.random() - 0.5) * 70;
          arr[i + 0] = rx;
          arr[i + 1] = ry;
          arr[i + 2] = rz;
          arr[i + 3] = rx - 0.12;
          arr[i + 4] = ry - 1.35;
          arr[i + 5] = rz - 0.1;
        }
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }
  }
}
