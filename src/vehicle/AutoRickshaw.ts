import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CustomizationState } from '../types';
import { STICKER_OPTIONS } from '../config/catalog';
import { buildRickshawArtTexture } from '../world/ProceduralTextures';
import { buildDetailedRickshaw, rigFromGLTF, RickshawRig } from './AutoRickshawModel';

const BASE = import.meta.env.BASE_URL || './';

/**
 * Player auto-rickshaw: detailed procedural model that upgrades itself to the
 * exported GLB (LOD0 desktop / LOD1 mobile) when available, keeping the same
 * pivots, materials-by-name, customization, lights and passenger seat space.
 * Physics/collision are unchanged (analytical solver + proxies in VehiclePhysics).
 */
export class AutoRickshaw {
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  private rig: RickshawRig;
  private rearArtTex: THREE.CanvasTexture | null = null;
  private customization: CustomizationState;
  private headlightSpot: THREE.SpotLight;
  private headlightsOn = false;

  constructor(initial: CustomizationState, opts?: { glbUrl?: string }) {
    this.customization = { ...initial };
    this.root.name = 'AutoRickshaw_Root';
    this.bodyPivot.name = 'BodyPivot';
    this.root.add(this.bodyPivot);

    this.rig = buildDetailedRickshaw(initial, 'high', this.root, this.bodyPivot);
    this.applyCustomization(initial);

    // Headlight beam (wrapper-owned so it survives the GLB swap).
    this.headlightSpot = new THREE.SpotLight(0xffe9b8, 0, 30, 0.55, 0.5, 1.1);
    this.headlightSpot.position.set(0, 0.94, -1.6);
    this.headlightSpot.target.position.set(0, 0.1, -10);
    this.bodyPivot.add(this.headlightSpot);
    this.bodyPivot.add(this.headlightSpot.target);

    if (opts?.glbUrl) {
      void this.tryLoadGLB(opts.glbUrl);
    }
  }

  public get frontFork(): THREE.Group { return this.rig.frontSteer; }
  public get frontWheel(): THREE.Group { return this.rig.frontWheelSpin; }
  public get rearLeftWheel(): THREE.Group { return this.rig.rearLeftSpin; }
  public get rearRightWheel(): THREE.Group { return this.rig.rearRightSpin; }
  public get handlebar(): THREE.Group { return this.rig.handlebar; }
  public get driverTorso(): THREE.Group { return this.rig.driverTorso; }
  public get nitroFlames(): THREE.Mesh[] { return this.rig.nitroFlames; }
  public get seatLocal(): THREE.Vector3 { return this.rig.seatLocal; }

  private async tryLoadGLB(url: string): Promise<void> {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      const glbScene = gltf.scene;
      glbScene.name = 'AutoRickshaw_Root';
      // Remove ground planes from the GLB: the wrapper owns one soft radial
      // contact shadow on the permanent root (legacy GLBs had a pink LED
      // underglow rectangle; duplicates would z-fight).
      const toRemove: THREE.Object3D[] = [];
      glbScene.traverse((o) => {
        if (o.name === 'Underglow' || o.name === 'ContactShadow') toRemove.push(o);
      });
      for (const node of toRemove) {
        node.removeFromParent();
        if (node instanceof THREE.Mesh) node.geometry.dispose();
      }

      // Normalise: width -> 1.52 m, ground -> y=0, centred on origin.
      const wrap = new THREE.Group();
      wrap.name = 'GLBModel';
      wrap.add(glbScene);
      const bbox = new THREE.Box3().setFromObject(wrap);
      const size = new THREE.Vector3();
      bbox.getSize(size);
      if (size.x > 0.05) {
        const s = 1.52 / size.x;
        wrap.scale.setScalar(s);
      }
      const bbox2 = new THREE.Box3().setFromObject(wrap);
      const center = new THREE.Vector3();
      bbox2.getCenter(center);
      wrap.position.set(-center.x, -bbox2.min.y, -center.z);

      // Find BodyPivot inside the GLB and lift it into the wrapper group so
      // suspension transforms and the passenger seat space stay identical.
      let glbBodyPivot: THREE.Object3D | null = null;
      glbScene.traverse((o) => {
        if (o.name === 'BodyPivot' && !glbBodyPivot) glbBodyPivot = o;
      });
      const holder = new THREE.Group();
      holder.name = 'GLBModel';
      holder.add(wrap);
      if (glbBodyPivot) {
        (glbBodyPivot as THREE.Object3D).removeFromParent();
        holder.add(glbBodyPivot as THREE.Object3D);
        // GLBModel holder carries the normalisation via wrap; body pivot
        // contents were authored in vehicle space, so re-wrap them:
        const inner = new THREE.Group();
        inner.add(glbBodyPivot as THREE.Object3D);
        inner.scale.copy(wrap.scale);
        inner.position.copy(wrap.position);
        holder.clear();
        holder.add(inner);
      }

      const candidate = rigFromGLTF(holder, this.rig);
      if (!candidate) {
        console.warn('[AutoRickshaw] GLB missing required pivots, keeping procedural model');
        return;
      }
      // Swap procedural children of the permanent bodyPivot for the GLB.
      const oldChildren = [...this.bodyPivot.children];
      for (const child of oldChildren) {
        if (child === this.headlightSpot || child === this.headlightSpot.target) continue;
        this.bodyPivot.remove(child);
      }
      this.disposeRigChildren(oldChildren);
      this.bodyPivot.add(holder);
      // Re-attach headlight beam (kept across swap).
      this.bodyPivot.add(this.headlightSpot);
      this.bodyPivot.add(this.headlightSpot.target);
      candidate.bodyPivot = this.bodyPivot;
      this.rig = candidate;
      gltf.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      this.applyCustomization(this.customization);
      this.setHeadlights(this.headlightsOn);
      console.log('[AutoRickshaw] GLB model loaded:', url);
    } catch (err) {
      console.warn('[AutoRickshaw] GLB load failed, using procedural model:', err);
    }
  }

  private disposeRigChildren(children: THREE.Object3D[]): void {
    for (const child of children) {
      child.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m.dispose();
        }
      });
    }
  }

  public applyCustomization(c: CustomizationState): void {
    this.customization = { ...c };
    const mats = this.rig.mats;
    mats.body.color.set(c.bodyColor);
    mats.roof.color.set(c.roofColor);
    mats.led.color.set(c.ledMode === 'off' ? '#222222' : c.ledColor);
    mats.underglow.color.set(c.ledColor);
    mats.underglow.opacity = c.ledMode === 'off' ? 0 : 0.42;

    this.rig.setRoofStyle(c.roofStyle);

    const sticker = STICKER_OPTIONS.find((s) => s.id === c.stickerId) ?? STICKER_OPTIONS[0];
    this.rearArtTex?.dispose();
    this.rearArtTex = buildRickshawArtTexture(sticker.slogan, sticker.bg, sticker.accent, c.plateText);
    mats.rearArt.map = this.rearArtTex;
    mats.rearArt.needsUpdate = true;
  }

  public setBatteryFraction(frac: number): void {
    const clamped = THREE.MathUtils.clamp(frac, 0, 1);
    const lit = Math.round(clamped * 5);
    const onColor = clamped < 0.22 ? 0xff5a3c : 0x39ff6a;
    this.rig.batteryLeds.forEach((mat, i) => {
      mat.color.setHex(i < lit ? onColor : 0x14401f);
    });
  }

  public setHeadlights(on: boolean): void {
    this.headlightsOn = on;
    this.rig.mats.headlight.color.setHex(on ? 0xfff6c9 : 0x9a9584);
    this.headlightSpot.intensity = on ? 90 : 0;
  }

  public updateVisuals(
    dt: number,
    elapsed: number,
    speed: number,
    steerAngleRad: number,
    braking: boolean,
    nitroActive: boolean,
    roughRoad: number,
    latAccel = 0,
    longAccel = 0,
    suspensionX = 0,
  ): void {
    const rig = this.rig;
    const wheelDelta = (speed * dt) / 0.34;
    rig.frontWheelSpin.rotation.x -= wheelDelta;
    rig.rearLeftSpin.rotation.x -= wheelDelta;
    rig.rearRightSpin.rotation.x -= wheelDelta;

    // Front fork + handlebar follow the physics steering angle δ directly.
    const targetFork = THREE.MathUtils.clamp(steerAngleRad, -0.65, 0.65);
    rig.frontSteer.rotation.y += (targetFork - rig.frontSteer.rotation.y) * Math.min(1, dt * 14);
    rig.handlebar.rotation.y = rig.frontSteer.rotation.y;
    rig.driverTorso.rotation.z = THREE.MathUtils.clamp(-latAccel * 0.02, -0.18, 0.18);

    // Body roll from lateral acceleration, pitch from longitudinal accel
    // (squat on acceleration, dive on braking), bounce from the spring state.
    const speedFactor = Math.min(Math.abs(speed) / 18, 1);
    const targetRoll = THREE.MathUtils.clamp(-latAccel * 0.016, -0.16, 0.16);
    const targetPitch = THREE.MathUtils.clamp(longAccel * 0.013, -0.09, 0.07);
    rig.bodyPivot.rotation.z += (targetRoll - rig.bodyPivot.rotation.z) * Math.min(1, dt * 10);
    rig.bodyPivot.rotation.x += (targetPitch - rig.bodyPivot.rotation.x) * Math.min(1, dt * 10);
    rig.bodyPivot.position.y = suspensionX + Math.sin(elapsed * 24) * 0.004 * speedFactor * roughRoad;

    // Live speedometer needle.
    if (rig.speedoNeedle) {
      const frac = THREE.MathUtils.clamp(Math.abs(speed) / 26, 0, 1);
      rig.speedoNeedle.rotation.z = 2.2 - frac * 4.4;
    }

    rig.mats.brake.color.setHex(braking ? 0xff2b2b : 0x5c1414);
    rig.mats.reverse.color.setHex(speed < -0.3 ? 0xffffff : 0x3a3a32);

    const blink = Math.floor(elapsed * 5) % 2 === 0;
    rig.mats.indL.color.setHex(steerAngleRad > 0.08 && blink ? 0xffb703 : 0x523900);
    rig.mats.indR.color.setHex(steerAngleRad < -0.08 && blink ? 0xffb703 : 0x523900);

    if (this.customization.ledMode === 'pulse') {
      const p = 0.22 + 0.3 * (0.5 + 0.5 * Math.sin(elapsed * 5));
      rig.mats.underglow.opacity = p;
    } else if (this.customization.ledMode === 'rainbow') {
      const col = new THREE.Color().setHSL((elapsed * 0.45) % 1, 0.95, 0.58);
      rig.mats.led.color.copy(col);
      rig.mats.underglow.color.copy(col);
      rig.mats.underglow.opacity = 0.48;
    }

    for (const f of rig.nitroFlames) {
      f.visible = nitroActive;
      if (nitroActive) {
        const s = 0.8 + Math.random() * 0.55;
        f.scale.set(1, s, 1);
        (f.material as THREE.MeshBasicMaterial).color.setHex(Math.random() < 0.5 ? 0xffd02e : 0x2ee6ff);
      }
    }
  }

  public dispose(): void {
    this.rearArtTex?.dispose();
  }
}

export { BASE as RICKSHAW_ASSET_BASE };
