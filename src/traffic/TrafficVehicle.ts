import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VehicleKind } from '../types';

export interface TrafficUnit {
  mesh: THREE.Group;
  kind: VehicleKind;
  w: number;
  d: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCoord: number;
  speed: number;
  baseSpeed: number;
  lethal: boolean;
  hitCooldown: number;
  panicTimer: number;
  wheels: THREE.Object3D[];
}

const WHEEL_MAT = new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.9 });
const GLASS_MAT = new THREE.MeshStandardMaterial({ color: 0x263847, roughness: 0.2, metalness: 0.4 });
const HEAD_MAT = new THREE.MeshBasicMaterial({ color: 0xfff3b0 });
const TAIL_MAT = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
const RED_GLOW_MAT = new THREE.MeshBasicMaterial({
  color: 0xff1e2d,
  transparent: true,
  opacity: 0.56,
  side: THREE.DoubleSide,
  depthWrite: false,
});

/* ---- GLB traffic templates (Forge car / exported rickshaw), loaded async by Game ---- */
/** One merged, normalized Group per (kind, tintIndex) — cuts ~56 meshes/car to ~3. */
const trafficTemplates = new Map<VehicleKind, THREE.Group[]>();

const CAR_TINTS: Array<[number, number, number]> = [
  [1, 1, 1], [0.72, 0.76, 0.82], [0.55, 0.72, 1.25], [1.25, 0.62, 0.6],
  [0.55, 1.1, 0.95], [1.2, 0.95, 0.55], [0.85, 0.85, 0.9],
];
const AUTO_TINTS: Array<[number, number, number]> = [
  [0.45, 1.15, 0.55], [0.45, 1.15, 0.55], // CNG green
  [1.15, 1.0, 0.5], [0.6, 0.8, 1.3],      // auto yellow/blue
];

export function setTrafficTemplate(kind: VehicleKind, root: THREE.Object3D): void {
  const tints = kind === 'car' ? CAR_TINTS : AUTO_TINTS;
  const mergedVariants: THREE.Group[] = [];
  for (const tint of tints) {
    const clone = root.clone(true);
    clone.updateMatrixWorld(true);
    // Bake world transforms into each geometry, group by material signature.
    const byMat = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
    clone.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.geometry) return;
      const src = o.geometry;
      const geo = src.index ? src.toNonIndexed() : src.clone();
      geo.applyMatrix4(o.matrixWorld);
      // Strip attributes that differ between meshes so mergeGeometries succeeds.
      for (const key of Object.keys(geo.attributes)) {
        if (!['position', 'normal', 'uv'].includes(key)) geo.deleteAttribute(key);
      }
      if (!geo.attributes.normal) geo.computeVertexNormals();
      if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const base = mats[0] as THREE.MeshStandardMaterial;
      const key = `${base?.name || ''}|${base?.color?.getHexString() || 'x'}|${base?.roughness ?? 0}|${base?.metalness ?? 0}|${base?.map?.uuid || ''}`;
      const c = (base as THREE.MeshStandardMaterial).clone();
      const col = c.color;
      if (col) {
        const lum = 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
        if (lum > 0.26) col.multiply(new THREE.Color(tint[0], tint[1], tint[2]));
      }
      let entry = byMat.get(key);
      if (!entry) { entry = { mat: c, geos: [] }; byMat.set(key, entry); }
      entry.geos.push(geo);
    });
    const group = new THREE.Group();
    for (const { mat, geos } of byMat.values()) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) continue;
      if (geos.length > 1) geos.forEach(g => g.dispose());
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      group.add(m);
    }
    // Normalize bounds & orient long axis to Z (front -Z)
    const box = new THREE.Box3().setFromObject(group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const inner = new THREE.Group();
    inner.add(group);
    group.position.set(-center.x, -box.min.y, -center.z);
    const targetW = kind === 'car' ? 1.85 : 1.44;
    const targetD = kind === 'car' ? 4.0 : kind === 'cng' ? 2.65 : 2.75;
    const longIsX = size.x > size.z;
    inner.rotation.y = longIsX ? Math.PI / 2 : 0;
    const sw = longIsX ? size.z : size.x;
    const sd = longIsX ? size.x : size.z;
    const sLen = targetD / Math.max(0.1, sd);
    inner.scale.set(targetW / Math.max(0.1, sw), sLen, sLen);
    inner.updateMatrix();
    inner.matrixAutoUpdate = false;
    mergedVariants.push(inner);
  }
  trafficTemplates.set(kind, mergedVariants);
}

function buildFromTemplate(
  kind: VehicleKind,
): { mesh: THREE.Group; w: number; d: number; lethal: boolean; wheels: THREE.Object3D[] } | null {
  const variants = trafficTemplates.get(kind);
  if (!variants || variants.length === 0) return null;
  const variant = variants[Math.floor(Math.random() * variants.length)];
  // Lightweight clone: shares geometry & materials, no per-mesh cloning cost.
  const g = variant.clone(true);
  return {
    mesh: g,
    w: kind === 'car' ? 1.85 : 1.44,
    d: kind === 'car' ? 4.0 : kind === 'cng' ? 2.65 : 2.75,
    lethal: false,
    wheels: [],
  };
}

function addWheels(g: THREE.Group, wheelPositions: Array<[number, number]>, r = 0.36, w = 0.22): THREE.Object3D[] {
  const wheels: THREE.Object3D[] = [];
  const geo = new THREE.CylinderGeometry(r, r, w, 10);
  for (const [x, z] of wheelPositions) {
    const m = new THREE.Mesh(geo, WHEEL_MAT);
    m.rotation.z = Math.PI / 2;
    m.position.set(x, r, z);
    g.add(m);
    wheels.push(m);
  }
  return wheels;
}

export function createTrafficMesh(kind: VehicleKind): { mesh: THREE.Group; w: number; d: number; lethal: boolean; wheels: THREE.Object3D[] } {
  if (kind === 'car' || kind === 'auto' || kind === 'cng') {
    const built = buildFromTemplate(kind);
    if (built) return built;
  }
  const g = new THREE.Group();
  let w = 2.0;
  let d = 4.0;
  let lethal = false;
  let wheels: THREE.Object3D[] = [];

  if (kind === 'bus') {
    w = 2.55;
    d = 8.4;
    lethal = true;
    const busPalette = [0xd92626, 0x1e6b43, 0x1d4ed8, 0xea580c];
    const col = busPalette[Math.floor(Math.random() * busPalette.length)];
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 2.55, d), new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }));
    body.position.y = 1.65;
    body.castShadow = true;
    g.add(body);
    // White stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.35, d - 0.1), new THREE.MeshStandardMaterial({ color: 0xf8f4e8 }));
    stripe.position.y = 1.3;
    g.add(stripe);
    // Windows band
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.72, d - 0.6), GLASS_MAT);
    winBand.position.y = 2.15;
    g.add(winBand);
    // Sloped windshield, destination board, bumpers and mirrors (front = -Z)
    const shield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.3, 0.85, 0.08), GLASS_MAT);
    shield.position.set(0, 2.0, -d / 2 - 0.02);
    shield.rotation.x = 0.32;
    g.add(shield);
    const dest = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.34, 0.06), new THREE.MeshStandardMaterial({ color: 0xffb020, roughness: 0.4, emissive: 0x442a00 }));
    dest.position.set(0, 2.62, -d / 2 - 0.03);
    g.add(dest);
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7 });
    for (const fz of [-1, 1]) {
      const bump = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.32, 0.22), bumperMat);
      bump.position.set(0, 0.62, fz * (d / 2 + 0.08));
      g.add(bump);
    }
    for (const sx of [-1, 1]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.2), bumperMat);
      mir.position.set(sx * (w / 2 + 0.16), 2.15, -d / 2 + 0.25);
      g.add(mir);
    }
    // Signature red lethal underglow!
    const underglow = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.8, d + 1.6), RED_GLOW_MAT);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.06;
    g.add(underglow);
    wheels = addWheels(g, [[-1.18, -2.5], [1.18, -2.5], [-1.18, 2.6], [1.18, 2.6]], 0.5, 0.32);
  } else if (kind === 'truck') {
    w = 2.4;
    d = 6.8;
    lethal = true;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.85, 2.0), new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5 }));
    cab.position.set(0, 1.45, -2.2);
    cab.castShadow = true;
    g.add(cab);
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(w, 2.1, 4.4), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.75 }));
    cargo.position.set(0, 1.7, 1.1);
    cargo.castShadow = true;
    g.add(cargo);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.28, 4.45), new THREE.MeshBasicMaterial({ color: 0xffcb1f }));
    trim.position.set(0, 2.55, 1.1);
    g.add(trim);
    // Cab windshield, grille, bumper, mirrors, side fuel tank (front = -Z)
    const cabShield = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.8, 0.08), GLASS_MAT);
    cabShield.position.set(0, 1.95, -3.22);
    cabShield.rotation.x = 0.18;
    g.add(cabShield);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 0.1), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.7 }));
    grille.position.set(0, 0.95, -3.24);
    g.add(grille);
    const tbump = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.3, 0.22), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7 }));
    tbump.position.set(0, 0.55, -3.3);
    g.add(tbump);
    for (const sx of [-1, 1]) {
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.22), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.6 }));
      mir.position.set(sx * 1.28, 2.0, -3.05);
      g.add(mir);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xb9c0c7, roughness: 0.3, metalness: 0.8 }));
      tank.rotation.x = Math.PI / 2;
      tank.position.set(sx * 1.05, 0.72, -0.9);
      g.add(tank);
    }
    const underglow = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.6, d + 1.5), RED_GLOW_MAT);
    underglow.rotation.x = -Math.PI / 2;
    underglow.position.y = 0.06;
    g.add(underglow);
    wheels = addWheels(g, [[-1.1, -2.1], [1.1, -2.1], [-1.1, 1.9], [1.1, 1.9]], 0.48, 0.3);
  } else if (kind === 'car') {
    w = 1.85;
    d = 4.0;
    const colors = [0x2563eb, 0xe5e7eb, 0x374151, 0x991b1b, 0x0d9488, 0xf59e0b];
    const bodyMat = new THREE.MeshStandardMaterial({
      color: colors[Math.floor(Math.random() * colors.length)],
      roughness: 0.32,
      metalness: 0.55,
    });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.68, d), bodyMat);
    lower.position.y = 0.66;
    lower.castShadow = true;
    g.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.58, d * 0.52), bodyMat);
    cabin.position.set(0, 1.24, 0.15);
    g.add(cabin);
    const win = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.42, d * 0.46), GLASS_MAT);
    win.position.set(0, 1.24, 0.15);
    g.add(win);
    wheels = addWheels(g, [[-0.86, -1.25], [0.86, -1.25], [-0.86, 1.25], [0.86, 1.25]], 0.34, 0.22);
  } else if (kind === 'van') {
    w = 1.95;
    d = 4.4;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 1.55, d), new THREE.MeshStandardMaterial({ color: 0xeae6df, roughness: 0.6 }));
    body.position.y = 1.12;
    body.castShadow = true;
    g.add(body);
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.48, d * 0.35), GLASS_MAT);
    band.position.set(0, 1.48, -1.1);
    g.add(band);
    const vShield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.25, 0.75, 0.08), GLASS_MAT);
    vShield.position.set(0, 1.35, -d / 2 - 0.02);
    vShield.rotation.x = 0.3;
    g.add(vShield);
    const vbump = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.28, 0.2), new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7 }));
    vbump.position.set(0, 0.5, -d / 2 - 0.06);
    g.add(vbump);
    wheels = addWheels(g, [[-0.9, -1.35], [0.9, -1.35], [-0.9, 1.35], [0.9, 1.35]], 0.35, 0.22);
  } else if (kind === 'cng') {
    // Classic Dhaka Green CNG Auto-Rickshaw
    w = 1.42;
    d = 2.65;
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x0f7a3d, roughness: 0.45 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, d), greenMat);
    base.position.y = 0.66;
    base.castShadow = true;
    g.add(base);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.18, d * 0.78), new THREE.MeshStandardMaterial({ color: 0x1e2022 }));
    roof.position.set(0, 1.72, 0.15);
    g.add(roof);
    const cage = new THREE.Mesh(new THREE.BoxGeometry(w - 0.1, 0.72, d * 0.68), GLASS_MAT);
    cage.position.set(0, 1.32, 0.2);
    g.add(cage);
    wheels = addWheels(g, [[0, -1.0], [-0.66, 0.85], [0.66, 0.85]], 0.28, 0.16);
  } else if (kind === 'auto') {
    w = 1.46;
    d = 2.75;
    const col = Math.random() < 0.5 ? 0xeab308 : 0x2563eb;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.64, d), new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 }));
    base.position.y = 0.64;
    g.add(base);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.16, d * 0.82), new THREE.MeshStandardMaterial({ color: 0x0f766e }));
    roof.position.set(0, 1.82, 0.15);
    g.add(roof);
    wheels = addWheels(g, [[0, -1.05], [-0.68, 0.88], [0.68, 0.88]], 0.3, 0.16);
  } else if (kind === 'rickshaw') {
    // Traditional Bangladeshi Cycle Rickshaw with colorful hood
    w = 1.25;
    d = 2.4;
    const hoodMat = new THREE.MeshStandardMaterial({ color: Math.random() < 0.5 ? 0xe11d74 : 0x0284c7, roughness: 0.8 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.45, 0.8), new THREE.MeshStandardMaterial({ color: 0x7c2d12 }));
    seat.position.set(0, 0.72, 0.55);
    g.add(seat);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.88, 0.9), hoodMat);
    hood.position.set(0, 1.38, 0.6);
    g.add(hood);
    const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.55, 4, 6), new THREE.MeshStandardMaterial({ color: 0x1e40af }));
    rider.position.set(0, 1.05, -0.45);
    g.add(rider);
    wheels = addWheels(g, [[0, -0.95], [-0.56, 0.65], [0.56, 0.65]], 0.38, 0.08);
  } else {
    // Motorcycle with rider
    w = 0.75;
    d = 2.0;
    const bike = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 1.6), new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.4, metalness: 0.5 }));
    bike.position.y = 0.62;
    g.add(bike);
    const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 6), new THREE.MeshStandardMaterial({ color: 0x334155 }));
    rider.position.set(0, 1.25, 0.1);
    g.add(rider);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf8fafc }));
    helmet.position.set(0, 1.72, 0.02);
    g.add(helmet);
    wheels = addWheels(g, [[0, -0.72], [0, 0.72]], 0.3, 0.12);
  }

  // Headlights & taillights on all traffic vehicles
  const hl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.14, 0.08), HEAD_MAT);
  hl.position.set(0, 0.78, -d / 2 - 0.02);
  g.add(hl);
  const tl = new THREE.Mesh(new THREE.BoxGeometry(w * 0.55, 0.14, 0.08), TAIL_MAT);
  tl.position.set(0, 0.78, d / 2 + 0.02);
  g.add(tl);

  return { mesh: g, w, d, lethal, wheels };
}
