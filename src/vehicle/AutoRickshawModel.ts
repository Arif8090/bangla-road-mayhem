import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CustomizationState } from '../types';
import { STICKER_OPTIONS } from '../config/catalog';
import { buildRickshawArtTexture } from '../world/ProceduralTextures';

/**
 * Detailed Bangladeshi battery auto-rickshaw (easybike) model.
 *
 * Single-source builder: used directly in-game as the fallback/spawn model,
 * exported to GLB (LOD0/LOD1) for the GLTFLoader path, and mirrored by the
 * Blender Python script in assets/vehicles/auto_rickshaw/.
 *
 * Hierarchy (names preserved in GLB):
 *   AutoRickshaw_Root
 *     BodyPivot
 *       Chassis / Front_Body / Rear_Body / RoofGroup (Roof_Classic|Curved|VIP|Canopy)
 *       Windshield / Steering_Handlebar / Dashboard (Speedo_Needle, BatteryLED_*)
 *       Front_Wheel_Pivot > Front_Wheel (spin)
 *       Rear_Left_Wheel / Rear_Right_Wheel (spin)
 *       Driver_Torso / Passenger_Seats / Battery_Compartment / Lights...
 * Forward = -Z, ground y=0, width ~1.52 m, length ~3.0 m incl. bumpers.
 */
export interface RickshawMats {
  body: THREE.MeshPhysicalMaterial;
  roof: THREE.MeshStandardMaterial;
  fringe: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  led: THREE.MeshBasicMaterial;
  underglow: THREE.MeshBasicMaterial;
  brake: THREE.MeshBasicMaterial;
  indL: THREE.MeshBasicMaterial;
  indR: THREE.MeshBasicMaterial;
  headlight: THREE.MeshBasicMaterial;
  reverse: THREE.MeshBasicMaterial;
  rearArt: THREE.MeshBasicMaterial;
}

export interface RickshawRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  frontSteer: THREE.Group;
  frontWheelSpin: THREE.Group;
  rearLeftSpin: THREE.Group;
  rearRightSpin: THREE.Group;
  handlebar: THREE.Group;
  driverTorso: THREE.Group;
  speedoNeedle: THREE.Object3D | null;
  batteryLeds: THREE.MeshBasicMaterial[];
  nitroFlames: THREE.Mesh[];
  mats: RickshawMats;
  seatLocal: THREE.Vector3;
  setRoofStyle: (style: CustomizationState['roofStyle']) => void;
}

export type RickshawDetail = 'high' | 'low';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function wearRoughnessTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#6e6e6e';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = 78 + Math.floor(Math.random() * 70);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2.5, 1 + Math.random() * 2.5);
  }
  // Subtle dust patches (rougher = brighter in roughnessMap)
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * 512, y = Math.random() * 512, r = 18 + Math.random() * 46;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(200,200,200,0.20)');
    g.addColorStop(1, 'rgba(200,200,200,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine scratches (smoother = darker)
  ctx.strokeStyle = 'rgba(52,52,52,0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * 512, y = Math.random() * 512;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 14);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function flowerDecalTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  const flower = (cx: number, cy: number, r: number, petal: string, center: string) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.fillStyle = petal;
      ctx.beginPath();
      ctx.ellipse(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, r * 0.42, r * 0.24, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = center;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.3, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.strokeStyle = '#2f7d32';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(50, 220);
  ctx.quadraticCurveTo(90, 130, 128, 150);
  ctx.quadraticCurveTo(180, 170, 205, 210);
  ctx.stroke();
  flower(80, 92, 44, '#ff3fa4', '#ffcb1f');
  flower(172, 78, 36, '#2ee6ff', '#ff6b35');
  flower(128, 150, 30, '#ffcb1f', '#e0242b');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function plateTexture(text: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(384, 112);
  ctx.fillStyle = '#f8f9fa';
  ctx.fillRect(0, 0, 384, 112);
  ctx.strokeStyle = '#065f46';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 372, 100);
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 44px "Anek Bangla", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 192, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function speedoTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#101418';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#f4f1e6';
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#1d2126';
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * 0.75 + (i / 12) * Math.PI * 1.5;
    const big = i % 3 === 0;
    ctx.lineWidth = big ? 5 : 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * (big ? 78 : 88), 128 + Math.sin(a) * (big ? 78 : 88));
    ctx.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100);
    ctx.stroke();
  }
  ctx.strokeStyle = '#d62828';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(128, 128, 92, Math.PI * 0.75 + Math.PI * 1.5 * 0.82, Math.PI * 0.75 + Math.PI * 1.5);
  ctx.stroke();
  ctx.fillStyle = '#1d2126';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('km/h', 128, 176);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface MeshOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  cast?: boolean;
  recv?: boolean;
}

export function cylinderBetween(
  parent: THREE.Object3D,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  r: number,
  mat: THREE.Material,
  seg = 10,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(p2, p1);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r, r, len, seg);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(p1).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

export function buildDetailedRickshaw(
  customization: CustomizationState,
  detail: RickshawDetail = 'high',
  parentRoot?: THREE.Group,
  parentBodyPivot?: THREE.Group,
): RickshawRig {
  const hi = detail === 'high';
  const root = parentRoot ?? new THREE.Group();
  root.name = 'AutoRickshaw_Root';
  const bodyPivot = parentBodyPivot ?? new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  if (bodyPivot.parent !== root) root.add(bodyPivot);

  const wearTex = wearRoughnessTexture();

  const bodyMat = new THREE.MeshPhysicalMaterial({
    name: 'BodyPaint',
    color: customization.bodyColor,
    roughness: 1.0,
    roughnessMap: wearTex,
    metalness: 0.18,
    clearcoat: 0.55,
    clearcoatRoughness: 0.3,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    name: 'RoofPaint',
    color: customization.roofColor,
    roughness: 0.85,
    roughnessMap: wearTex,
    metalness: 0.12,
  });
  const fringeMat = new THREE.MeshStandardMaterial({ name: 'FringeTrim', color: 0xff3fa4, roughness: 0.65 });
  const chromeMat = new THREE.MeshStandardMaterial({ name: 'Chrome', color: 0xdfe6ec, metalness: 0.95, roughness: 0.18 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ name: 'DarkMetal', color: 0x23262a, metalness: 0.55, roughness: 0.5 });
  const steelMat = new THREE.MeshStandardMaterial({ name: 'Steel', color: 0x8f979e, metalness: 0.8, roughness: 0.42 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'Glass',
    color: 0xbfe9ff,
    transparent: true,
    opacity: 0.38,
    roughness: 0.08,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const tireMat = new THREE.MeshStandardMaterial({ name: 'TireRubber', color: 0x151619, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ name: 'RimMetal', color: 0xc9d1d8, metalness: 0.85, roughness: 0.3 });
  const seatMat = new THREE.MeshStandardMaterial({ name: 'SeatFabric', color: 0x0f766e, roughness: 0.88 });
  const seatDarkMat = new THREE.MeshStandardMaterial({ name: 'SeatVinyl', color: 0x0b3d39, roughness: 0.8 });
  const floorMat = new THREE.MeshStandardMaterial({ name: 'FloorDark', color: 0x1c1e20, roughness: 0.96 });
  const dashMat = new THREE.MeshStandardMaterial({ name: 'Dashboard', color: 0x24282c, roughness: 0.6, metalness: 0.2 });
  const batteryMat = new THREE.MeshStandardMaterial({ name: 'BatteryBox', color: 0x1f3a5f, roughness: 0.5, metalness: 0.3 });
  const copperMat = new THREE.MeshStandardMaterial({ name: 'Copper', color: 0xb87333, metalness: 0.9, roughness: 0.35 });
  const redCableMat = new THREE.MeshStandardMaterial({ name: 'CableRed', color: 0xc22424, roughness: 0.55 });
  const blackCableMat = new THREE.MeshStandardMaterial({ name: 'CableBlack', color: 0x14161a, roughness: 0.55 });

  const ledMat = new THREE.MeshBasicMaterial({ name: 'LEDStrip', color: customization.ledColor });
  const underglowMat = new THREE.MeshBasicMaterial({
    name: 'Underglow',
    color: customization.ledColor,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const brakeMat = new THREE.MeshBasicMaterial({ name: 'BrakeLight', color: 0x6b1111 });
  const indLMat = new THREE.MeshBasicMaterial({ name: 'IndicatorLeft', color: 0x5c3e00 });
  const indRMat = new THREE.MeshBasicMaterial({ name: 'IndicatorRight', color: 0x5c3e00 });
  const headlightMat = new THREE.MeshBasicMaterial({ name: 'HeadlightLens', color: 0xfff3b0 });
  const reverseMat = new THREE.MeshBasicMaterial({ name: 'ReverseLight', color: 0x3a3a32 });
  const rearArtMat = new THREE.MeshBasicMaterial({ name: 'RearArt', color: 0xffffff });

  const mats: RickshawMats = {
    body: bodyMat, roof: roofMat, fringe: fringeMat, chrome: chromeMat, led: ledMat,
    underglow: underglowMat, brake: brakeMat, indL: indLMat, indR: indRMat,
    headlight: headlightMat, reverse: reverseMat, rearArt: rearArtMat,
  };

  const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, opts: MeshOpts = {}): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (opts.rx) m.rotation.x = opts.rx;
    if (opts.ry) m.rotation.y = opts.ry;
    if (opts.rz) m.rotation.z = opts.rz;
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = opts.recv ?? true;
    parent.add(m);
    return m;
  };
  const rbox = (parent: THREE.Object3D, w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, opts: MeshOpts = {}): THREE.Mesh => {
    const geo = new RoundedBoxGeometry(w, h, d, hi ? 3 : 1, Math.min(r, Math.min(w, h, d) / 2.01));
    return add(parent, geo, mat, x, y, z, opts);
  };
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, opts: MeshOpts = {}): THREE.Mesh =>
    add(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z, opts);
  const cyl = (parent: THREE.Object3D, rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, opts: MeshOpts = {}, seg = hi ? 16 : 10): THREE.Mesh =>
    add(parent, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, opts);

  // ---------- Chassis ----------
  const chassis = new THREE.Group();
  chassis.name = 'Chassis';
  bodyPivot.add(chassis);
  for (const side of [-1, 1]) {
    box(chassis, 0.09, 0.13, 2.7, darkMetalMat, side * 0.5, 0.36, 0.02);
  }
  for (const cz of [-1.0, 0.05, 1.05]) {
    box(chassis, 1.08, 0.09, 0.12, darkMetalMat, 0, 0.36, cz);
  }
  box(chassis, 1.44, 0.06, 2.66, floorMat, 0, 0.31, 0.04, { recv: true });
  box(chassis, 0.3, 0.13, 1.3, darkMetalMat, 0, 0.4, -0.15);

  // ---------- Rear body (extruded profile with wheel arch) ----------
  const rearProfile = () => {
    const s = new THREE.Shape();
    s.moveTo(0.62, 0.42);
    s.lineTo(0.62, 0.98);
    s.lineTo(-1.38, 1.0);
    s.lineTo(-1.38, 0.42);
    s.lineTo(-1.36, 0.42);
    s.absarc(-0.92, 0.42, 0.44, Math.PI, 0, true);
    s.lineTo(0.62, 0.42);
    return s;
  };
  const rearBodyGeo = new THREE.ExtrudeGeometry(rearProfile(), {
    depth: 1.34, bevelEnabled: true, bevelThickness: 0.045, bevelSize: 0.045, bevelSegments: 2, steps: 1,
  });
  rearBodyGeo.rotateY(Math.PI / 2);
  rearBodyGeo.translate(-0.67, 0, 0);
  const rearBody = new THREE.Mesh(rearBodyGeo, bodyMat);
  rearBody.name = 'Rear_Body';
  rearBody.castShadow = true;
  rearBody.receiveShadow = true;
  bodyPivot.add(rearBody);

  // Chrome side trim + entry steps + side decals.
  for (const side of [-1, 1]) {
    box(bodyPivot, 0.05, 0.07, 1.9, chromeMat, side * 0.72, 0.95, 0.35);
    box(bodyPivot, 0.36, 0.05, 0.66, floorMat, side * 0.84, 0.3, 0.42);
    box(bodyPivot, 0.36, 0.02, 0.08, fringeMat, side * 0.84, 0.34, 0.72);
  }
  const flowerTex = flowerDecalTexture();
  const decalMat = new THREE.MeshBasicMaterial({ map: flowerTex, transparent: true, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const side of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.55), decalMat);
    decal.position.set(side * 0.735, 0.82, 0.95);
    decal.rotation.y = side * Math.PI / 2;
    bodyPivot.add(decal);
    const decal2 = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4), decalMat);
    decal2.position.set(side * 0.645, 0.85, -1.05);
    decal2.rotation.y = side * Math.PI / 2;
    bodyPivot.add(decal2);
  }

  // ---------- Front body (extruded profile) ----------
  const frontProfile = () => {
    const s = new THREE.Shape();
    s.moveTo(0.68, 0.55);
    s.lineTo(0.68, 0.92);
    s.quadraticCurveTo(0.72, 1.1, 0.95, 1.15);
    s.quadraticCurveTo(1.3, 1.18, 1.5, 0.95);
    s.quadraticCurveTo(1.62, 0.78, 1.62, 0.55);
    s.lineTo(1.62, 0.38);
    s.lineTo(0.78, 0.38);
    s.closePath();
    return s;
  };
  const frontBodyGeo = new THREE.ExtrudeGeometry(frontProfile(), {
    depth: 1.12, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, steps: 1,
  });
  frontBodyGeo.rotateY(Math.PI / 2);
  frontBodyGeo.translate(-0.56, 0, 0);
  const frontBody = new THREE.Mesh(frontBodyGeo, bodyMat);
  frontBody.name = 'Front_Body';
  frontBody.castShadow = true;
  frontBody.receiveShadow = true;
  bodyPivot.add(frontBody);

  // Front bumper + guards.
  rbox(bodyPivot, 1.34, 0.15, 0.13, 0.05, chromeMat, 0, 0.44, -1.68);
  for (const side of [-1, 1]) {
    box(bodyPivot, 0.07, 0.34, 0.07, darkMetalMat, side * 0.5, 0.5, -1.66);
  }
  // Front number plate.
  const frontPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.117),
    new THREE.MeshBasicMaterial({ map: plateTexture(customization.plateText) }),
  );
  frontPlate.position.set(0, 0.63, -1.685);
  frontPlate.rotation.y = Math.PI;
  frontPlate.name = 'Front_Plate';
  bodyPivot.add(frontPlate);

  // ---------- Windshield (curved segment in a raked group) ----------
  const windshield = new THREE.Group();
  windshield.name = 'Windshield';
  windshield.position.set(0, 1.52, 0.65);
  windshield.rotation.x = 0.16;
  bodyPivot.add(windshield);
  const glassSeg = new THREE.CylinderGeometry(1.5, 1.5, 0.74, hi ? 20 : 12, 1, true, Math.PI - 0.44, 0.88);
  const glass = new THREE.Mesh(glassSeg, glassMat);
  glass.position.set(0, 0, 0);
  windshield.add(glass);
  for (const ry2 of [0.37, -0.37]) {
    const rail = new THREE.Mesh(
      new THREE.CylinderGeometry(1.53, 1.53, 0.055, hi ? 20 : 12, 1, true, Math.PI - 0.46, 0.92),
      darkMetalMat,
    );
    rail.position.y = ry2;
    windshield.add(rail);
  }
  box(windshield, 0.045, 0.74, 0.03, darkMetalMat, 0, 0, -1.5);

  // ---------- Cabin pillars + side rails ----------
  for (const side of [-1, 1]) {
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.68, 0.98, -0.62), new THREE.Vector3(side * 0.7, 1.96, -0.8), 0.032, chromeMat);
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.72, 1.0, 0.35), new THREE.Vector3(side * 0.72, 1.95, 0.35), 0.03, darkMetalMat);
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.72, 1.0, 1.28), new THREE.Vector3(side * 0.72, 1.95, 1.28), 0.032, chromeMat);
    // Side guard rail along the open entry.
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.72, 1.02, -0.05), new THREE.Vector3(side * 0.72, 1.02, 1.28), 0.026, chromeMat);
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.72, 0.55, 0.35), new THREE.Vector3(side * 0.72, 1.02, 0.35), 0.024, chromeMat);
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.72, 0.55, 0.9), new THREE.Vector3(side * 0.72, 1.02, 0.9), 0.024, chromeMat);
  }

  // ---------- Roof variants ----------
  const roofGroup = new THREE.Group();
  roofGroup.name = 'RoofGroup';
  bodyPivot.add(roofGroup);
  const arcRoof = (rise: number): THREE.BufferGeometry => {
    const s = new THREE.Shape();
    s.moveTo(-0.84, 0);
    s.quadraticCurveTo(0, rise * 2, 0.84, 0);
    s.lineTo(0.84, -0.07);
    s.quadraticCurveTo(0, rise * 2 - 0.07, -0.84, -0.07);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 2.2, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, steps: 1,
    });
    geo.translate(0, 0, -1.1);
    return geo;
  };
  const roofVariants: Record<string, THREE.Group> = {};
  const mkRoofVariant = (name: string, build: (g: THREE.Group) => void) => {
    const g = new THREE.Group();
    g.name = name;
    build(g);
    roofVariants[name] = g;
    roofGroup.add(g);
  };
  mkRoofVariant('Roof_Classic', (g) => {
    const m = new THREE.Mesh(arcRoof(0.09), roofMat);
    m.position.set(0, 1.92, 0.25);
    m.castShadow = true;
    g.add(m);
  });
  mkRoofVariant('Roof_Curved', (g) => {
    const m = new THREE.Mesh(arcRoof(0.17), roofMat);
    m.position.set(0, 1.9, 0.25);
    m.castShadow = true;
    g.add(m);
  });
  mkRoofVariant('Roof_VIP', (g) => {
    rbox(g, 1.66, 0.14, 2.24, 0.05, roofMat, 0, 2.0, 0.25);
    for (let i = 0; i < 5; i++) {
      cyl(g, 0.022, 0.022, 1.4, chromeMat, -0.56 + i * 0.28, 2.16, 0.45, { rz: Math.PI / 2 });
    }
    for (const lx of [-0.66, 0, 0.66]) {
      cyl(g, 0.022, 0.022, 1.5, chromeMat, lx, 2.16, 0.45, { rx: Math.PI / 2 });
    }
  });
  mkRoofVariant('Roof_Canopy', (g) => {
    rbox(g, 1.68, 0.12, 2.26, 0.04, roofMat, 0, 1.98, 0.25);
    rbox(g, 1.4, 0.13, 2.0, 0.05, fringeMat, 0, 2.1, 0.25);
  });
  // Common fringe trim + tassels + LED strips (always visible).
  const fringeGroup = new THREE.Group();
  fringeGroup.name = 'Roof_Trim';
  roofGroup.add(fringeGroup);
  box(fringeGroup, 1.68, 0.09, 0.07, fringeMat, 0, 1.9, 1.37);
  for (const side of [-1, 1]) {
    box(fringeGroup, 0.07, 0.09, 2.2, fringeMat, side * 0.83, 1.9, 0.25);
  }
  if (hi) {
    const tasselGeo = new THREE.ConeGeometry(0.045, 0.18, 6);
    const tassels = new THREE.InstancedMesh(tasselGeo, fringeMat, 18);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < 18; i++) {
      dummy.position.set(-0.78 + i * 0.092, 1.78, 1.38);
      dummy.rotation.set(Math.PI, 0, 0);
      dummy.updateMatrix();
      tassels.setMatrixAt(i, dummy.matrix);
      tassels.setColorAt(i, col.setHex(i % 2 === 0 ? 0xff3fa4 : 0x2ee6ff));
    }
    tassels.instanceMatrix.needsUpdate = true;
    if (tassels.instanceColor) tassels.instanceColor.needsUpdate = true;
    fringeGroup.add(tassels);
  }
  box(fringeGroup, 1.5, 0.06, 0.07, ledMat, 0, 1.48, 1.37, { cast: false });
  box(fringeGroup, 1.52, 0.055, 0.07, ledMat, 0, 2.04, 1.36, { cast: false });
  const setRoofStyle = (style: CustomizationState['roofStyle']) => {
    const map: Record<string, string> = {
      classic: 'Roof_Classic', curved: 'Roof_Curved', vip: 'Roof_VIP', canopy: 'Roof_Canopy',
    };
    for (const [name, g] of Object.entries(roofVariants)) {
      g.visible = name === map[style];
    }
  };

  // ---------- Rear panel + art + lights ----------
  const backPanel = rbox(bodyPivot, 1.52, 0.72, 0.12, 0.04, bodyMat, 0, 0.86, 1.32);
  backPanel.name = 'Rear_Body';
  const artBoard = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.64), rearArtMat);
  artBoard.name = 'Rear_Art_Panel';
  artBoard.position.set(0, 0.87, 1.395);
  bodyPivot.add(artBoard);
  const rearCanopyDrop = rbox(bodyPivot, 1.54, 0.4, 0.08, 0.03, roofMat, 0, 1.92, 1.3);
  rearCanopyDrop.name = 'Rear_Canopy_Drop';
  rbox(bodyPivot, 1.56, 0.11, 0.13, 0.04, chromeMat, 0, 0.42, 1.46);

  // ---------- Wheels ----------
  const createWheel = (radius: number, width: number): THREE.Group => {
    const spin = new THREE.Group();
    const tube = width * 0.46;
    const tireGeo = new THREE.TorusGeometry(radius - tube, tube, hi ? 12 : 8, hi ? 26 : 16);
    tireGeo.rotateY(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spin.add(tire);
    // Tread blocks (instanced).
    const treadCount = hi ? 26 : 12;
    const treadGeo = new THREE.BoxGeometry(width * 0.94, 0.05, 0.11);
    const treads = new THREE.InstancedMesh(treadGeo, tireMat, treadCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < treadCount; i++) {
      const a = (i / treadCount) * Math.PI * 2;
      dummy.position.set(0, Math.cos(a) * radius, Math.sin(a) * radius);
      dummy.rotation.set(-a, (i % 2 === 0 ? 1 : -1) * 0.32, 0);
      dummy.updateMatrix();
      treads.setMatrixAt(i, dummy.matrix);
    }
    treads.instanceMatrix.needsUpdate = true;
    spin.add(treads);
    // Rim + hub + spokes.
    const rimGeo = new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.66, hi ? 18 : 12);
    rimGeo.rotateZ(Math.PI / 2);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    spin.add(rim);
    const hubGeo = new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width * 1.15, 10);
    hubGeo.rotateZ(Math.PI / 2);
    spin.add(new THREE.Mesh(hubGeo, steelMat));
    const spokeCount = hi ? 3 : 2;
    for (let i = 0; i < spokeCount; i++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(width * 0.5, radius * 1.05, 0.055),
        i === 0 ? fringeMat : rimMat,
      );
      spoke.rotation.x = (i * Math.PI) / spokeCount;
      spin.add(spoke);
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.16, 8, 6), chromeMat);
    cap.position.x = width * 0.55;
    spin.add(cap);
    return spin;
  };

  // Front steering pivot + fork + wheel.
  const frontSteer = new THREE.Group();
  frontSteer.name = 'Front_Wheel_Pivot';
  frontSteer.position.set(0, 0.34, -1.24);
  bodyPivot.add(frontSteer);
  const frontWheelSpin = createWheel(0.32, 0.15);
  frontWheelSpin.name = 'Front_Wheel';
  frontSteer.add(frontWheelSpin);
  for (const side of [-1, 1]) {
    cylinderBetween(frontSteer, new THREE.Vector3(side * 0.11, 0, 0), new THREE.Vector3(side * 0.1, 0.34, 0.1), 0.028, chromeMat);
    cylinderBetween(frontSteer, new THREE.Vector3(side * 0.1, 0.3, 0.09), new THREE.Vector3(side * 0.08, 0.68, 0.24), 0.036, darkMetalMat);
  }
  const frontFenderGeo = new THREE.TorusGeometry(0.4, 0.08, 8, hi ? 18 : 10, Math.PI * 0.85);
  frontFenderGeo.rotateY(Math.PI / 2);
  const frontFender = new THREE.Mesh(frontFenderGeo, bodyMat);
  frontFender.name = 'Front_Mudguard';
  frontFender.rotation.x = -0.5;
  frontFender.scale.set(1, 1, 1.5);
  frontFender.castShadow = true;
  frontSteer.add(frontFender);

  const rearLeftSpin = createWheel(0.34, 0.2);
  rearLeftSpin.name = 'Rear_Left_Wheel';
  rearLeftSpin.position.set(-0.78, 0.34, 0.92);
  bodyPivot.add(rearLeftSpin);
  const rearRightSpin = createWheel(0.34, 0.2);
  rearRightSpin.name = 'Rear_Right_Wheel';
  rearRightSpin.position.set(0.78, 0.34, 0.92);
  bodyPivot.add(rearRightSpin);
  // Axle + motor + leaf springs + mudflaps.
  cyl(bodyPivot, 0.045, 0.045, 1.56, steelMat, 0, 0.34, 0.92, { rz: Math.PI / 2 });
  cyl(bodyPivot, 0.17, 0.17, 0.48, darkMetalMat, 0, 0.34, 0.92, { rz: Math.PI / 2 });
  for (const fx of [-0.14, 0, 0.14]) {
    const finGeo = new THREE.TorusGeometry(0.185, 0.02, 6, 16);
    finGeo.rotateY(Math.PI / 2);
    add(bodyPivot, finGeo, steelMat, fx, 0.34, 0.92);
  }
  for (const side of [-1, 1]) {
    const springGeo = new THREE.TorusGeometry(0.34, 0.032, 6, 14, Math.PI * 0.75);
    springGeo.rotateY(Math.PI / 2);
    const spring = new THREE.Mesh(springGeo, darkMetalMat);
    spring.position.set(side * 0.62, 0.5, 0.92);
    spring.scale.set(1, 0.45, 1.7);
    spring.rotation.x = Math.PI * 1.12;
    bodyPivot.add(spring);
    box(bodyPivot, 0.3, 0.26, 0.04, tireMat, side * 0.78, 0.2, 1.36);
    const refl = box(bodyPivot, 0.16, 0.05, 0.02, brakeMat, side * 0.78, 0.3, 1.39, { cast: false });
    refl.name = 'Rear_Reflector';
  }

  // ---------- Steering column + handlebar + dashboard ----------
  cylinderBetween(bodyPivot, new THREE.Vector3(0, 0.96, -1.0), new THREE.Vector3(0, 1.14, -0.72), 0.035, darkMetalMat);
  const handlebar = new THREE.Group();
  handlebar.name = 'Steering_Handlebar';
  handlebar.position.set(0, 1.14, -0.72);
  bodyPivot.add(handlebar);
  cyl(handlebar, 0.026, 0.026, 0.68, chromeMat, 0, 0, 0, { rz: Math.PI / 2 }, 8);
  for (const side of [-1, 1]) {
    cyl(handlebar, 0.032, 0.032, 0.17, darkMetalMat, side * 0.37, -0.01, 0.07, { rx: Math.PI / 2 }, 8);
    // Mirror stalk + mirror.
    cylinderBetween(handlebar, new THREE.Vector3(side * 0.3, 0.02, 0), new THREE.Vector3(side * 0.44, 0.24, -0.04), 0.014, chromeMat, 6);
    const mirror = rbox(handlebar, 0.19, 0.12, 0.03, 0.04, chromeMat, side * 0.46, 0.27, -0.05, { ry: side * 0.35, rx: -0.15 });
    mirror.name = side < 0 ? 'Mirror_L' : 'Mirror_R';
    const mirrorGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(0.16, 0.095),
      new THREE.MeshStandardMaterial({ color: 0xd7e3ea, metalness: 0.95, roughness: 0.08 }),
    );
    mirrorGlass.position.set(side * 0.46, 0.27, -0.032);
    mirrorGlass.rotation.y = Math.PI + side * 0.35;
    handlebar.add(mirrorGlass);
    box(handlebar, 0.07, 0.05, 0.06, darkMetalMat, side * 0.2, -0.02, 0.03);
  }

  const dashGroup = new THREE.Group();
  dashGroup.name = 'Dashboard';
  dashGroup.position.set(0, 1.1, -0.66);
  dashGroup.rotation.x = -0.32;
  bodyPivot.add(dashGroup);
  rbox(dashGroup, 1.16, 0.3, 0.26, 0.06, dashMat, 0, 0, 0);
  // Speedometer (left) with live needle.
  const speedoGroup = new THREE.Group();
  speedoGroup.position.set(-0.3, 0.03, 0.14);
  dashGroup.add(speedoGroup);
  const speedoPodGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.07, 18);
  speedoPodGeo.rotateX(Math.PI / 2);
  const speedoPod = new THREE.Mesh(speedoPodGeo, chromeMat);
  speedoGroup.add(speedoPod);
  const speedoFace = new THREE.Mesh(
    new THREE.CircleGeometry(0.092, 20),
    new THREE.MeshBasicMaterial({ map: speedoTexture() }),
  );
  speedoFace.position.z = 0.037;
  speedoGroup.add(speedoFace);
  const speedoNeedle = new THREE.Group();
  speedoNeedle.name = 'Speedo_Needle';
  speedoNeedle.position.z = 0.045;
  const needleMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.075, 0.005),
    new THREE.MeshBasicMaterial({ color: 0xd62828 }),
  );
  needleMesh.position.y = 0.032;
  speedoNeedle.add(needleMesh);
  speedoGroup.add(speedoNeedle);
  speedoNeedle.rotation.z = 2.2;
  // Battery gauge (right) + LED bar.
  const battPodGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.07, 18);
  battPodGeo.rotateX(Math.PI / 2);
  const battPod = new THREE.Mesh(battPodGeo, chromeMat);
  battPod.position.set(0.28, 0.03, 0.14);
  dashGroup.add(battPod);
  const battFace = new THREE.Mesh(new THREE.CircleGeometry(0.072, 18), new THREE.MeshBasicMaterial({ color: 0x1d3a24 }));
  battFace.position.set(0.28, 0.03, 0.176);
  dashGroup.add(battFace);
  const batteryLeds: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const ledMatI = new THREE.MeshBasicMaterial({ color: 0x39ff6a });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.017, 8, 6), ledMatI);
    led.name = `BatteryLED_${i}`;
    led.position.set(0.16 + i * 0.05, -0.09, 0.135);
    dashGroup.add(led);
    batteryLeds.push(ledMatI);
  }
  // Switchgear + ignition key.
  box(dashGroup, 0.1, 0.05, 0.04, darkMetalMat, 0, -0.08, 0.14);
  cyl(dashGroup, 0.016, 0.016, 0.05, chromeMat, 0.08, -0.12, 0.14, { rx: Math.PI / 2 }, 8);
  box(dashGroup, 0.03, 0.07, 0.015, chromeMat, 0.08, -0.16, 0.17, { rz: 0.5 });

  // ---------- Seats + interior + battery ----------
  const driverSeat = rbox(bodyPivot, 0.56, 0.15, 0.48, 0.06, seatMat, 0, 0.72, -0.18);
  driverSeat.name = 'Driver_Seat';
  const driverBack = rbox(bodyPivot, 0.54, 0.42, 0.12, 0.05, seatDarkMat, 0, 0.98, 0.06, { rx: -0.14 });
  driverBack.name = 'Driver_Backrest';
  cyl(bodyPivot, 0.03, 0.03, 0.3, steelMat, -0.2, 0.5, -0.18);
  cyl(bodyPivot, 0.03, 0.03, 0.3, steelMat, 0.2, 0.5, -0.18);

  const benchGroup = new THREE.Group();
  benchGroup.name = 'Passenger_Seats';
  bodyPivot.add(benchGroup);
  const cushion = rbox(benchGroup, 1.36, 0.16, 0.58, 0.06, seatMat, 0, 0.72, 0.95);
  cushion.name = 'Passenger_Bench';
  const backrest = rbox(benchGroup, 1.36, 0.5, 0.15, 0.06, seatDarkMat, 0, 1.0, 1.24, { rx: -0.12 });
  backrest.name = 'Passenger_Backrest';
  for (const sx of [-0.45, 0.45]) {
    box(benchGroup, 0.03, 0.02, 0.5, seatDarkMat, sx, 0.805, 0.95, { cast: false });
  }
  for (const side of [-1, 1]) {
    box(benchGroup, 0.08, 0.36, 0.5, darkMetalMat, side * 0.58, 0.46, 0.95);
  }

  const batteryGroup = new THREE.Group();
  batteryGroup.name = 'Battery_Compartment';
  bodyPivot.add(batteryGroup);
  rbox(batteryGroup, 0.62, 0.34, 0.48, 0.03, batteryMat, 0, 0.5, -0.18);
  box(batteryGroup, 0.66, 0.05, 0.52, darkMetalMat, 0, 0.69, -0.18);
  cyl(batteryGroup, 0.028, 0.028, 0.06, copperMat, -0.18, 0.74, -0.3);
  cyl(batteryGroup, 0.028, 0.028, 0.06, darkMetalMat, 0.18, 0.74, -0.3);
  const cableGeo = new THREE.TorusGeometry(0.22, 0.022, 6, 14, Math.PI * 0.9);
  const cable = new THREE.Mesh(cableGeo, redCableMat);
  cable.position.set(-0.18, 0.78, -0.3);
  cable.rotation.set(0.4, 0.3, 1.2);
  batteryGroup.add(cable);

  // Accelerator / brake pedals.
  for (const side of [-1, 1]) {
    box(bodyPivot, 0.09, 0.03, 0.16, darkMetalMat, side * 0.2, 0.44, -0.62, { rx: -0.4 });
    cylinderBetween(bodyPivot, new THREE.Vector3(side * 0.2, 0.4, -0.55), new THREE.Vector3(side * 0.2, 0.34, -0.35), 0.018, steelMat, 6);
  }

  // ---------- Driver character ----------
  const driverTorso = new THREE.Group();
  driverTorso.name = 'Driver_Torso';
  driverTorso.position.set(0, 0.98, -0.2);
  bodyPivot.add(driverTorso);
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xa46b42, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.85 });
  const lungiMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.9 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x181412, roughness: 0.9 });
  const torsoMesh = rbox(driverTorso, 0.44, 0.52, 0.28, 0.07, shirtMat, 0, 0.26, 0);
  torsoMesh.name = 'Driver_Torso_Mesh';
  const gamcha = box(driverTorso, 0.47, 0.1, 0.32, new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.9 }), 0, 0.5, 0);
  gamcha.name = 'Driver_Gamcha';
  box(driverTorso, 0.09, 0.3, 0.03, gamcha.material as THREE.Material, -0.1, 0.28, 0.16);
  const headMesh = add(driverTorso, new THREE.SphereGeometry(0.16, 12, 10), skinMat, 0, 0.69, 0);
  headMesh.name = 'Driver_Head';
  const hairGeo = new THREE.SphereGeometry(0.165, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const hairMesh = new THREE.Mesh(hairGeo, hairMat);
  hairMesh.position.set(0, 0.71, 0.01);
  driverTorso.add(hairMesh);
  for (const side of [-1, 1]) {
    cylinderBetween(driverTorso, new THREE.Vector3(side * 0.24, 0.42, 0), new THREE.Vector3(side * 0.3, 0.2, -0.2), 0.062, shirtMat, 8);
    cylinderBetween(driverTorso, new THREE.Vector3(side * 0.3, 0.2, -0.2), new THREE.Vector3(side * 0.34, 0.16, -0.46), 0.05, skinMat, 8);
  }
  for (const side of [-1, 1]) {
    const thigh = box(bodyPivot, 0.15, 0.15, 0.44, lungiMat, side * 0.12, 0.76, -0.36, { rx: 0.18 });
    thigh.name = 'Driver_Leg';
    box(bodyPivot, 0.13, 0.42, 0.13, skinMat, side * 0.13, 0.5, -0.56);
    box(bodyPivot, 0.13, 0.05, 0.24, darkMetalMat, side * 0.13, 0.3, -0.62);
  }

  // ---------- Lights ----------
  const headlightHousing = cyl(bodyPivot, 0.115, 0.095, 0.13, chromeMat, 0, 0.94, -1.6, { rx: Math.PI / 2 }, 14);
  headlightHousing.name = 'Headlight_Housing';
  const headlightLens = new THREE.Mesh(new THREE.CircleGeometry(0.098, 16), headlightMat);
  headlightLens.name = 'Headlight_Lens';
  headlightLens.position.set(0, 0.94, -1.67);
  headlightLens.rotation.y = Math.PI;
  bodyPivot.add(headlightLens);
  cyl(bodyPivot, 0.03, 0.03, 0.1, darkMetalMat, 0, 0.8, -1.58);
  for (const side of [-1, 1]) {
    const ind = cyl(bodyPivot, 0.045, 0.045, 0.07, side < 0 ? indLMat : indRMat, side * 0.52, 0.94, -1.56, { rx: Math.PI / 2 }, 10);
    ind.name = side < 0 ? 'Indicator_Front_L' : 'Indicator_Front_R';
    const brakeMesh = box(bodyPivot, 0.26, 0.13, 0.06, brakeMat, side * 0.52, 0.64, 1.42, { cast: false });
    brakeMesh.name = side < 0 ? 'Brake_Light_L' : 'Brake_Light_R';
    const indRear = box(bodyPivot, 0.13, 0.13, 0.06, side < 0 ? indLMat : indRMat, side * 0.7, 0.64, 1.42, { cast: false });
    indRear.name = side < 0 ? 'Indicator_Rear_L' : 'Indicator_Rear_R';
  }
  const reverseMesh = box(bodyPivot, 0.2, 0.1, 0.05, reverseMat, 0, 0.64, 1.42, { cast: false });
  reverseMesh.name = 'Reverse_Light';

  // Nitro flames (named; wrapper controls visibility).
  const nitroFlames: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 1.05, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd02e, transparent: true, opacity: 0.9 }),
    );
    flame.name = side < 0 ? 'NitroFlame_L' : 'NitroFlame_R';
    flame.rotation.x = Math.PI / 2;
    flame.position.set(side * 0.42, 0.34, 1.95);
    flame.visible = false;
    bodyPivot.add(flame);
    nitroFlames.push(flame);
  }

  // Soft radial contact shadow (NOT a coloured rectangle): a radial-gradient
  // alpha blob that fades to transparent at every edge, darkest under the
  // tyres/body centre. The previous rectangular LED underglow plane caused a
  // pink/purple rectangle artifact and has been removed entirely.
  const blobTex = (() => {
    const [c, ctx] = makeCanvas(256, 256);
    const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 126);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.55, 'rgba(0,0,0,0.34)');
    g.addColorStop(0.82, 'rgba(0,0,0,0.10)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    return t;
  })();
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 3.7),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  contactShadow.name = 'ContactShadow';
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.025, 0.05);
  contactShadow.renderOrder = 1;
  root.add(contactShadow);

  setRoofStyle(customization.roofStyle);

  const rig: RickshawRig = {
    root,
    bodyPivot,
    frontSteer,
    frontWheelSpin: frontWheelSpin as unknown as THREE.Group,
    rearLeftSpin,
    rearRightSpin,
    handlebar,
    driverTorso,
    speedoNeedle,
    batteryLeds,
    nitroFlames,
    mats,
    seatLocal: new THREE.Vector3(-0.32, 0.26, 1.12),
    setRoofStyle,
  };
  (rig.frontWheelSpin as THREE.Object3D).name = 'Front_Wheel';
  return rig;
}

/** Finds the rig parts inside an imported GLB scene by node/material name. */
export function rigFromGLTF(gltfScene: THREE.Object3D, fallback: RickshawRig): RickshawRig | null {
  const byName = new Map<string, THREE.Object3D>();
  gltfScene.traverse((o) => {
    if (o.name) byName.set(o.name, o);
  });
  const frontSteer = byName.get('Front_Wheel_Pivot') as THREE.Group | undefined;
  const frontSpin = byName.get('Front_Wheel') as THREE.Group | undefined;
  const rearL = byName.get('Rear_Left_Wheel') as THREE.Group | undefined;
  const rearR = byName.get('Rear_Right_Wheel') as THREE.Group | undefined;
  if (!frontSteer || !frontSpin || !rearL || !rearR) return null;

  const matsByName = new Map<string, THREE.Material>();
  gltfScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (m && m.name && !matsByName.has(m.name)) matsByName.set(m.name, m);
      }
    }
  });
  const pick = <T extends THREE.Material>(name: string, fb: T): T =>
    (matsByName.get(name) as T | undefined) ?? fb;

  const batteryLeds: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const node = byName.get(`BatteryLED_${i}`) as THREE.Mesh | undefined;
    if (node && node.material instanceof THREE.MeshBasicMaterial) {
      batteryLeds.push(node.material);
    }
  }

  const roofVariants = ['Roof_Classic', 'Roof_Curved', 'Roof_VIP', 'Roof_Canopy'];
  const bodyPivotNode = (byName.get('BodyPivot') as THREE.Group | undefined) ?? fallback.bodyPivot;

  const rig: RickshawRig = {
    root: fallback.root,
    bodyPivot: bodyPivotNode,
    frontSteer,
    frontWheelSpin: frontSpin,
    rearLeftSpin: rearL,
    rearRightSpin: rearR,
    handlebar: (byName.get('Steering_Handlebar') as THREE.Group | undefined) ?? fallback.handlebar,
    driverTorso: (byName.get('Driver_Torso') as THREE.Group | undefined) ?? fallback.driverTorso,
    speedoNeedle: byName.get('Speedo_Needle') ?? fallback.speedoNeedle,
    batteryLeds: batteryLeds.length > 0 ? batteryLeds : fallback.batteryLeds,
    nitroFlames: (() => {
      const flames: THREE.Mesh[] = [];
      for (const n of ['NitroFlame_L', 'NitroFlame_R']) {
        const node = byName.get(n);
        if (node instanceof THREE.Mesh) flames.push(node);
      }
      return flames.length > 0 ? flames : fallback.nitroFlames;
    })(),
    mats: {
      body: pick('BodyPaint', fallback.mats.body),
      roof: pick('RoofPaint', fallback.mats.roof),
      fringe: pick('FringeTrim', fallback.mats.fringe),
      chrome: pick('Chrome', fallback.mats.chrome),
      led: pick('LEDStrip', fallback.mats.led),
      underglow: fallback.mats.underglow,
      brake: pick('BrakeLight', fallback.mats.brake),
      indL: pick('IndicatorLeft', fallback.mats.indL),
      indR: pick('IndicatorRight', fallback.mats.indR),
      headlight: pick('HeadlightLens', fallback.mats.headlight),
      reverse: pick('ReverseLight', fallback.mats.reverse),
      rearArt: pick('RearArt', fallback.mats.rearArt),
    },
    seatLocal: fallback.seatLocal,
    setRoofStyle: (style) => {
      const map: Record<string, string> = {
        classic: 'Roof_Classic', curved: 'Roof_Curved', vip: 'Roof_VIP', canopy: 'Roof_Canopy',
      };
      const active = map[style];
      let any = false;
      for (const name of roofVariants) {
        const node = byName.get(name);
        if (node) {
          node.visible = name === active;
          if (name === active) any = true;
        }
      }
      if (!any && byName.get('Roof_Classic')) byName.get('Roof_Classic')!.visible = true;
    },
  };
  return rig;
}

export { STICKER_OPTIONS };
