import * as THREE from 'three';

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class VehicleDamage {
  public integrity = 100; // 100 = brand new, 0 = wrecked
  private sparks: SparkParticle[] = [];
  private scene: THREE.Scene;
  private sparkGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public reset(): void {
    this.integrity = 100;
  }

  public applyDamage(amount: number, pos: THREE.Vector3): boolean {
    this.integrity = Math.max(0, this.integrity - amount);
    this.spawnBurst(pos, 14, amount > 25 ? 0xff4d4d : 0xffcb1f);
    return this.integrity <= 0;
  }

  public spawnBurst(pos: THREE.Vector3, count = 12, colorHex = 0xffcb1f): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0xffffff : colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x + (Math.random() - 0.5) * 0.8, pos.y + 0.8, pos.z + (Math.random() - 0.5) * 0.8);
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        vel: new THREE.Vector3((Math.random() - 0.5) * 10, 3 + Math.random() * 6, (Math.random() - 0.5) * 10),
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
      });
    }
  }

  public spawnShockwave(pos: THREE.Vector3): void {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 1.1, 24),
      new THREE.MeshBasicMaterial({ color: 0xff3fa4, transparent: true, opacity: 0.95, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, pos.y + 0.25, pos.z);
    this.scene.add(ring);
    this.sparks.push({
      mesh: ring,
      vel: new THREE.Vector3(0, 0, 0),
      life: 0,
      maxLife: 0.55,
    });
  }

  public update(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      const t = p.life / p.maxLife;
      if (p.mesh.geometry.type === 'RingGeometry') {
        const s = 1 + t * 14;
        p.mesh.scale.set(s, s, 1);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      } else {
        p.vel.y -= 18 * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.mesh.rotation.x += dt * 8;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - t;
      }
    }
  }
}
