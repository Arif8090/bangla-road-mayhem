import * as THREE from 'three';
import { GraphicsPreset } from '../types';

export interface ActiveRenderer {
  backend: 'WebGPU' | 'WebGL2';
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setSize(width: number, height: number): void;
  setPixelRatio(ratio: number): void;
  applyPreset(preset: GraphicsPreset): void;
  dispose(): void;
}

interface PresetConfig {
  pixelRatioCap: number;
  shadowEnabled: boolean;
  shadowSize: number;
  exposure: number;
}

export const GRAPHICS_CONFIGS: Record<GraphicsPreset, PresetConfig> = {
  low: { pixelRatioCap: 1.0, shadowEnabled: false, shadowSize: 512, exposure: 1.04 },
  medium: { pixelRatioCap: 1.25, shadowEnabled: true, shadowSize: 1024, exposure: 1.06 },
  high: { pixelRatioCap: 2.0, shadowEnabled: true, shadowSize: 2048, exposure: 1.08 },
  ultra: { pixelRatioCap: 2.0, shadowEnabled: true, shadowSize: 2048, exposure: 1.12 },
};

export async function createRenderer(
  canvas: HTMLCanvasElement,
  preset: GraphicsPreset,
): Promise<ActiveRenderer> {
  const cfg = GRAPHICS_CONFIGS[preset];

  // WebGPU is primary on desktop. On Android WebView/Chrome the WebGPU canvas
  // surface can initialise yet present black frames (observed on real devices),
  // so mobile uses the battle-tested WebGL2 path. ?webgpu=1 forces WebGPU,
  // ?webgl=1 forces WebGL2 — handy for device testing.
  const params = new URLSearchParams(window.location.search);
  const ua = navigator.userAgent || '';
  const isAndroidMobile = /Android/i.test(ua);
  const forceWebGPU = params.get('webgpu') === '1';
  const forceWebGL = params.get('webgl') === '1';
  const webgpuEligible = forceWebGPU || (!forceWebGL && !isAndroidMobile);

  // Try Three.js WebGPURenderer first when browser exposes WebGPU adapter
  if (webgpuEligible && typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu;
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
        await wgpu.init();

        return {
          backend: 'WebGPU',
          render(scene: THREE.Scene, camera: THREE.Camera) {
            wgpu.render(scene, camera);
          },
          setSize(w: number, h: number) {
            wgpu.setSize(w, h, false);
          },
          setPixelRatio(r: number) {
            wgpu.setPixelRatio(r);
          },
          applyPreset(p: GraphicsPreset) {
            const c = GRAPHICS_CONFIGS[p];
            wgpu.setPixelRatio(Math.min(window.devicePixelRatio || 1, c.pixelRatioCap));
            wgpu.shadowMap.enabled = c.shadowEnabled;
            wgpu.toneMappingExposure = c.exposure;
          },
          dispose() {
            wgpu.dispose();
          },
        };
      }
    } catch (err) {
      console.warn('[Renderer] WebGPU initialization failed, falling back to WebGL2:', err);
    }
  }

  // Reliable WebGL2 fallback via THREE.WebGLRenderer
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
  gl.shadowMap.type = THREE.PCFShadowMap;

  return {
    backend: 'WebGL2',
    render(scene: THREE.Scene, camera: THREE.Camera) {
      gl.render(scene, camera);
    },
    setSize(w: number, h: number) {
      gl.setSize(w, h, false);
    },
    setPixelRatio(r: number) {
      gl.setPixelRatio(r);
    },
    applyPreset(p: GraphicsPreset) {
      const c = GRAPHICS_CONFIGS[p];
      gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, c.pixelRatioCap));
      gl.shadowMap.enabled = c.shadowEnabled;
      gl.toneMappingExposure = c.exposure;
    },
    dispose() {
      gl.dispose();
    },
  };
}
