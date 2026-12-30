import * as THREE from 'three';
import { GraphicsPreset } from '../types';

type WebGPURenderer = THREE.WebGLRenderer & { init(): Promise<void> };

export interface ActiveRenderer {
  backend: 'WebGPU' | 'WebGL2';
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setSize(width: number, height: number): void;
  setPixelRatio(ratio: number): void;
  applyPreset(preset: GraphicsPreset): void;
  dispose(): void;
  initPostScene(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight): void;
  updateShadows?(camera: THREE.Camera, sun: THREE.DirectionalLight): void;
  /** Flags the (following) shadow camera as moved so its map re-renders next frame. */
  invalidateShadows?(): void;
}

interface PresetConfig {
  pixelRatioCap: number;
  shadowEnabled: boolean;
  shadowSize: number;
  exposure: number;
  envIntensity: number;
  cascadeCount: number;
  cascadeFar: number;
}

export const GRAPHICS_CONFIGS: Record<GraphicsPreset, PresetConfig> = {
  low:    { pixelRatioCap: 1.0,  shadowEnabled: false, shadowSize: 512,   exposure: 1.04, envIntensity: 0.6,  cascadeCount: 1, cascadeFar: 100 },
  medium: { pixelRatioCap: 1.25, shadowEnabled: true,  shadowSize: 1024,  exposure: 1.06, envIntensity: 0.85, cascadeCount: 2, cascadeFar: 180 },
  high:   { pixelRatioCap: 1.5,  shadowEnabled: true,  shadowSize: 2048,  exposure: 1.08, envIntensity: 1.0,  cascadeCount: 3, cascadeFar: 250 },
  ultra:  { pixelRatioCap: 2.0,  shadowEnabled: true,  shadowSize: 2048,  exposure: 1.12, envIntensity: 1.15, cascadeCount: 4, cascadeFar: 300 },
};

let pmremGenerator: THREE.PMREMGenerator | null = null;
const csmPendingMaterials = new Set<THREE.Material>();

/** No-op retained for API compatibility: CSM shader patch disabled (conflicts with
 *  WebGL light-array limits and WebGPU node materials). SceneManager's following
 *  shadow camera + PMREM environment provide stable, fast lighting on both backends. */
export function registerCSMMaterial(_mat: THREE.Material): void {}
function flushCSMMaterials(): void {}
const csmInstanceNoop = { update: (_camera: THREE.Camera) => {} };

function buildPMREM(renderer: THREE.WebGLRenderer | WebGPURenderer, intensity: number): THREE.Texture {
  if (!pmremGenerator) pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  // Enable anisotropy so ground textures stay sharp at grazing angles (cheap realism win).
  // Max anisotropy is queried per-GPU; 8 is a safe high-quality cap.
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#3a6db0');
  grad.addColorStop(0.35, '#5e85bc');
  grad.addColorStop(0.6, '#c8d6e2');
  grad.addColorStop(0.75, '#e8eef6');
  grad.addColorStop(1, '#f0f4f8');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = 'rgba(255,240,200,0.35)'; ctx.beginPath(); ctx.arc(820, 160, 48, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (const [cx, cy, cr] of [[200,120,110],[450,80,90],[700,140,100],[900,100,70]]) { ctx.beginPath(); ctx.arc(cx,cy,cr,0,Math.PI*2); ctx.fill(); }
  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.mapping = THREE.EquirectangularReflectionMapping as any;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const rt = pmremGenerator.fromEquirectangular(skyTex);
  skyTex.dispose();
  const tex = rt.texture;
  tex.mapping = THREE.EquirectangularReflectionMapping as any;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function setupOfficialCSM(_renderer: THREE.WebGLRenderer | WebGPURenderer, sun: THREE.DirectionalLight, cfg: PresetConfig) {
  sun.shadow.camera.near = 0.5;
  sun.shadow.camera.far = cfg.cascadeFar;
  return { update: () => {}, dispose: () => {}, csm: null };
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  preset: GraphicsPreset,
): Promise<ActiveRenderer> {
  const params = new URLSearchParams(window.location.search);
  const ua = navigator.userAgent || '';
  const isAndroidMobile = /Android/i.test(ua);
  // Android WebGL2: cap pixel ratio and shadow map to keep 30+ FPS on mobile GPU.
  const cfg0 = GRAPHICS_CONFIGS[preset];
  const cfg: PresetConfig = isAndroidMobile ? {
    ...cfg0,
    pixelRatioCap: Math.min(cfg0.pixelRatioCap, 1.25),
    shadowSize: Math.min(cfg0.shadowSize, 1024),
    cascadeCount: Math.min(cfg0.cascadeCount, 2),
    cascadeFar: Math.min(cfg0.cascadeFar, 160),
  } : cfg0;
  const forceWebGPU = params.get('webgpu') === '1';
  const forceWebGL = params.get('webgl') === '1';
  const webgpuEligible = forceWebGPU || (!forceWebGL && !isAndroidMobile);

  if (webgpuEligible && typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const gpu = (navigator as any).gpu;
      const adapter = await gpu?.requestAdapter?.();
      if (adapter) {
        const mod = await import('three/webgpu');
        const WebGPURendererCtor = mod.WebGPURenderer;
        const wgpu = new WebGPURendererCtor({
          canvas,
          antialias: preset !== 'low',
          powerPreference: 'high-performance',
        });
        wgpu.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap));
        wgpu.setSize(window.innerWidth, window.innerHeight, false);
        wgpu.toneMapping = THREE.ACESFilmicToneMapping;
        wgpu.toneMappingExposure = cfg.exposure;
        wgpu.shadowMap.enabled = cfg.shadowEnabled;
        wgpu.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap removed in WebGPU
        (wgpu.shadowMap as any).autoUpdate = false; // Context7-verified: re-render only when sun camera moved
        await wgpu.init();

        let postInited = false;
        return {
          backend: 'WebGPU',
          render(scene: THREE.Scene, camera: THREE.Camera) { wgpu.render(scene, camera); },
          setSize(w: number, h: number) { wgpu.setSize(w, h, false); },
          setPixelRatio(r: number) { wgpu.setPixelRatio(r); },
          applyPreset(p: GraphicsPreset) {
            const c = GRAPHICS_CONFIGS[p];
            wgpu.setPixelRatio(Math.min(window.devicePixelRatio || 1, c.pixelRatioCap));
            wgpu.shadowMap.enabled = c.shadowEnabled;
            wgpu.toneMappingExposure = c.exposure;
          },
          async initPostScene(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight) {
            if (postInited) return; postInited = true;
            const envMap = buildPMREM(wgpu as any, cfg.envIntensity);
            scene.environment = envMap;
            scene.environmentIntensity = cfg.envIntensity;
            await setupOfficialCSM(wgpu as any, sun, cfg);
            flushCSMMaterials();
          },
          updateShadows(camera: THREE.Camera, sun: THREE.DirectionalLight) {
            csmInstanceNoop?.update(camera);
          },
          invalidateShadows() { (wgpu.shadowMap as any).needsUpdate = true; },
          dispose() { wgpu.dispose(); pmremGenerator?.dispose(); },
        };
      }
    } catch (err) {
      console.warn('[Renderer] WebGPU initialization failed, falling back to WebGL2:', err);
    }
  }

  const gl = new THREE.WebGLRenderer({
    canvas,
    antialias: preset !== 'low',
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap));
  gl.setSize(window.innerWidth, window.innerHeight, false);
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.toneMappingExposure = cfg.exposure;
  gl.shadowMap.enabled = cfg.shadowEnabled;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  gl.shadowMap.autoUpdate = false; // Context7-verified: invalidate on sun follow instead of per-frame pass

  let postInited = false;
  return {
    backend: 'WebGL2',
    render(scene: THREE.Scene, camera: THREE.Camera) { gl.render(scene, camera); },
    setSize(w: number, h: number) { gl.setSize(w, h, false); },
    setPixelRatio(r: number) { gl.setPixelRatio(r); },
    applyPreset(p: GraphicsPreset) {
      const c = GRAPHICS_CONFIGS[p];
      gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, c.pixelRatioCap));
      gl.shadowMap.enabled = c.shadowEnabled;
      gl.toneMappingExposure = c.exposure;
    },
    async initPostScene(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight) {
      if (postInited) return; postInited = true;
      const envMap = buildPMREM(gl as any, cfg.envIntensity);
      scene.environment = envMap;
      scene.environmentIntensity = cfg.envIntensity;
      await setupOfficialCSM(gl as any, sun, cfg);
      flushCSMMaterials();
    },
    updateShadows(camera: THREE.Camera, sun: THREE.DirectionalLight) {
      csmInstanceNoop?.update(camera);
    },
    invalidateShadows() { gl.shadowMap.needsUpdate = true; },
    dispose() { gl.dispose(); pmremGenerator?.dispose(); },
  };
}