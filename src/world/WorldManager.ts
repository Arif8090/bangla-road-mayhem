import * as THREE from 'three';
import { CollisionBox, GraphicsPreset, WeatherMode } from '../types';
import { ProceduralTextures } from './ProceduralTextures';
import { RoadSystem } from './RoadSystem';
import { BuiltCity, buildDhakaCity } from './CityBuilder';
import { getDistrictAt } from '../config/districts';

export class WorldManager {
  public readonly textures: ProceduralTextures;
  public readonly roads: RoadSystem;
  public readonly city: BuiltCity;
  private signalTimer = 0;
  public greenAxis: 'x' | 'z' = 'z';
  private drawRadius = 290;

  constructor(scene: THREE.Scene) {
    this.textures = new ProceduralTextures();
    this.roads = new RoadSystem();
    this.city = buildDhakaCity(this.textures);
    scene.add(this.city.root);
  }

  public get colliders(): CollisionBox[] {
    return this.city.colliders;
  }

  public applyGraphics(preset: GraphicsPreset): void {
    this.drawRadius = preset === 'low' ? 185 : preset === 'medium' ? 245 : preset === 'high' ? 320 : 420;
  }

  public applyWeather(weather: WeatherMode): void {
    // Wet roads reflect more light in rain!
    this.city.roadMat.roughness = weather === 'rain' ? 0.28 : weather === 'cloudy' ? 0.78 : 0.88;
    this.city.roadMat.metalness = weather === 'rain' ? 0.36 : 0.06;
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    // Chunk/block distance culling for smooth mobile performance
    const rSq = this.drawRadius * this.drawRadius;
    for (const bg of this.city.blockGroups) {
      const dx = bg.cx - playerPos.x;
      const dz = bg.cz - playerPos.z;
      bg.group.visible = dx * dx + dz * dz <= rSq;
    }

    // Animate traffic signals (cycle every 9s)
    this.signalTimer += dt;
    const phase = this.signalTimer % 18;
    const isZGreen = phase < 7.5;
    const isYellow = (phase >= 7.5 && phase < 9) || (phase >= 16.5 && phase < 18);
    this.greenAxis = isZGreen ? 'z' : 'x';

    for (const s of this.city.signalLights) {
      const rMat = s.red.material as THREE.MeshBasicMaterial;
      const yMat = s.yellow.material as THREE.MeshBasicMaterial;
      const gMat = s.green.material as THREE.MeshBasicMaterial;
      if (isYellow) {
        rMat.color.setHex(0x3a0e0e);
        yMat.color.setHex(0xffd000);
        gMat.color.setHex(0x0a3a1a);
      } else if (isZGreen) {
        rMat.color.setHex(0x3a0e0e);
        yMat.color.setHex(0x3a3200);
        gMat.color.setHex(0x28ff6a);
      } else {
        rMat.color.setHex(0xff2b2b);
        yMat.color.setHex(0x3a3200);
        gMat.color.setHex(0x0a3a1a);
      }
    }

    // Pulse EV charging station rings
    const pulse = 1 + Math.sin(elapsed * 3.8) * 0.08;
    for (const pad of this.city.chargerPads) {
      pad.scale.set(pulse, pulse, 1);
    }

    // Animate river ripple texture offset
    this.textures.waterTex.offset.y = (elapsed * 0.05) % 1;
  }

  public getDistrictName(x: number, z: number): string {
    return getDistrictAt(x, z).nameBn;
  }

  public dispose(): void {
    this.textures.dispose();
  }
}
