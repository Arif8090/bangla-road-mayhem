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
}

interface PresetConfig {
  pixelRatioCap: number;
  shadowEnabled: boolean;
  shadowSize: number;
  exposure: number;
  ssaoEnabled: boolean;
  ssaoRadius: number;
  envIntensity: number;
  cascadeCount: number;
}

export const GRAPHICS_CONFIGS: Record<GraphicsPreset, PresetConfig> = {
  low: { pixelRatioCap: 1.0, shadowEnabled: false, shadowSize: 512, exposure: 1.04, ssaoEnabled: false, ssaoRadius: 0, envIntensity: 0.6, cascadeCount: 1 },
  medium: { pixelRatioCap: 1.25, shadowEnabled: true, shadowSize: 1024, exposure: 1.06, ssaoEnabled: false, ssaoRadius: 0.28, envIntensity: 0.85, cascadeCount: 2 },
  high: { pixelRatioCap: 1.5, shadowEnabled: true, shadowSize: 2048, exposure: 1.08, ssaoEnabled: false, ssaoRadius: 0.35, envIntensity: 1.0, cascadeCount: 3 },
  ultra: { pixelRatioCap: 2.0, shadowEnabled: true, shadowSize: 2048, exposure: 1.12, ssaoEnabled: false, ssaoRadius: 0.42, envIntensity: 1.15, cascadeCount: 4 },
};

let pmremGenerator: THREE.PMREMGenerator | null = null;
let envMap: THREE.Texture | null = null;
let csm: { update: (camera: THREE.Camera, sun: THREE.DirectionalLight) => void; dispose: () => void } | null = null;

function buildPMREM(renderer: THREE.WebGLRenderer | WebGPURenderer, intensity: number): THREE.Texture {
  if (!pmremGenerator) pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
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
  (tex as any).intensity = intensity;
  return tex;
}

function setupCascadedShadows(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, cfg: PresetConfig) {
  if (!cfg.shadowEnabled) return { update: () => {}, dispose: () => {} };
  const cascades = Math.min(cfg.cascadeCount, 4);
  const cascadeSizes = [512, 1024, 2048, 2048].slice(0, cascades);
  const maps: THREE.WebGLRenderTarget[] = [];
  for (let i = 0; i < cascades; i++) {
    const rt = new THREE.WebGLRenderTarget(cascadeSizes[i], cascadeSizes[i], { type: THREE.HalfFloatType, depthBuffer: true });
    rt.texture.name = `CSM_${i}`; maps.push(rt);
  }
  const splitLambda = 0.92;
  const camera = sun.shadow.camera;
  camera.near = 0.5; camera.far = 220;
  camera.left = -60; camera.right = 60; camera.top = 60; camera.bottom = -60;
  const splitDepth: number[] = [];
  for (let i = 0; i < cascades; i++) {
    const p = (i + 1) / cascades;
    const log = camera.near * Math.pow(camera.far / camera.near, p);
    const uniform = camera.near + (camera.far - camera.near) * p;
    splitDepth.push(THREE.MathUtils.lerp(log, uniform, splitLambda));
  }
  return {
    update(cam: THREE.Camera, sunLight: THREE.DirectionalLight) {
      const target = cam.position.clone(); target.y = 0;
      sunLight.position.lerp(target.clone().add(new THREE.Vector3(60, 80, 40)), 0.15);
      sunLight.target.position.copy(target);
      camera.updateMatrixWorld(true);
    },
    dispose() { maps.forEach(m => m.dispose()); },
  };
}

export async function createRenderer(
  canvas: HTMLCanvasElement,
  preset: GraphicsPreset,
): Promise<ActiveRenderer> {
  const cfg = GRAPHICS_CONFIGS[preset];

  const params = new URLSearchParams(window.location.search);
  const ua = navigator.userAgent || '';
  const isAndroidMobile = /Android/i.test(ua);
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
        wgpu.shadowMap.type = THREE.PCFSoftShadowMap;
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
          initPostScene(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight) {
            if (postInited) return; postInited = true;
            envMap = buildPMREM(wgpu as any, cfg.envIntensity);
            scene.environment = envMap;
            (scene as any).environmentIntensity = cfg.envIntensity;
            csm = setupCascadedShadows(wgpu as any, sun, cfg);
          },
          dispose() { wgpu.dispose(); pmremGenerator?.dispose(); csm?.dispose(); },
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
    initPostScene(scene: THREE.Scene, camera: THREE.Camera, sun: THREE.DirectionalLight) {
      if (postInited) return; postInited = true;
      envMap = buildPMREM(gl as any, cfg.envIntensity);
      scene.environment = envMap;
      (scene as any).environmentIntensity = cfg.envIntensity;
      csm = setupCascadedShadows(gl as any, sun, cfg);
    },
    dispose() { gl.dispose(); pmremGenerator?.dispose(); csm?.dispose(); },
  };
}