import * as THREE from 'three';
import { MissionDef } from '../types';
import { MISSIONS } from '../config/missions';

export class MissionManager {
  public active: MissionDef = MISSIONS[0];
  public checkpointIndex = 0;
  public elapsed = 0;
  private scene: THREE.Scene;
  private marker: THREE.Group;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.marker = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.35, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xffcb1f }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.45;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 4.0, 28, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffcb1f, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.y = 14;
    this.marker.add(ring, beam);
    this.marker.visible = false;
    this.scene.add(this.marker);
  }

  public start(mission: MissionDef): void {
    this.active = mission;
    this.checkpointIndex = 0;
    this.elapsed = 0;
    this.updateMarker();
  }

  public getCurrentTarget(): { x: number; z: number } | null {
    if (this.active.checkpoints && this.active.checkpoints.length > 0) {
      return this.active.checkpoints[Math.min(this.checkpointIndex, this.active.checkpoints.length - 1)];
    }
    if (this.active.targetX !== undefined && this.active.targetZ !== undefined) {
      return { x: this.active.targetX, z: this.active.targetZ };
    }
    return null;
  }

  private updateMarker(): void {
    const t = this.getCurrentTarget();
    if (t) {
      this.marker.visible = true;
      this.marker.position.set(t.x, 0, t.z);
    } else {
      this.marker.visible = false;
    }
  }

  public update(
    dt: number,
    elapsedTotal: number,
    playerPos: THREE.Vector3,
    score: number,
    distance: number,
    hits: number,
  ): 'ongoing' | 'complete' | 'failed_time' | 'failed_crash' {
    if (this.active.mode === 'free_drive') {
      this.marker.visible = false;
      return 'ongoing';
    }
    this.elapsed += dt;
    if (this.marker.visible) {
      this.marker.rotation.y = elapsedTotal * 1.8;
      const s = 1 + Math.sin(elapsedTotal * 4.2) * 0.08;
      this.marker.scale.set(s, 1, s);
    }

    if (this.active.timeLimit && this.elapsed >= this.active.timeLimit) {
      return 'failed_time';
    }
    if (this.active.maxCollisions !== undefined && hits > this.active.maxCollisions) {
      return 'failed_crash';
    }

    if (this.active.targetScore !== undefined && score >= this.active.targetScore) {
      return 'complete';
    }
    if (this.active.targetDistance !== undefined && distance >= this.active.targetDistance) {
      return 'complete';
    }

    const t = this.getCurrentTarget();
    if (t) {
      const dist = Math.hypot(playerPos.x - t.x, playerPos.z - t.z);
      if (dist < 7.5) {
        if (this.active.checkpoints && this.checkpointIndex < this.active.checkpoints.length - 1) {
          this.checkpointIndex += 1;
          this.updateMarker();
        } else {
          return 'complete';
        }
      }
    }
    return 'ongoing';
  }

  public getStatusTextBn(score: number, distance: number): string {
    const m = this.active;
    if (m.mode === 'free_drive') return '';
    const left = m.timeLimit ? ` ⏱ ${Math.max(0, Math.ceil(m.timeLimit - this.elapsed))}s` : '';
    if (m.targetScore !== undefined) return `${m.icon} ${score}/${m.targetScore}${left}`;
    if (m.targetDistance !== undefined) return `${m.icon} ${Math.round(distance)}/${m.targetDistance}মি${left}`;
    if (m.checkpoints) return `${m.icon} চেকপয়েন্ট ${this.checkpointIndex + 1}/${m.checkpoints.length}${left}`;
    return `${m.icon} ${m.titleBn}${left}`;
  }
}
