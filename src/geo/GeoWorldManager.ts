import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CollisionBox, ChargerLocation } from '../types';
import { ProceduralTextures } from '../world/ProceduralTextures';
import { RoadGraph, GeoEdge } from './RoadGraph';
import { latLonToWorld } from './GeoCoordinates';
import { registerCSMMaterial } from '../core/Renderer';

export const GEO_DECK_Y = 5.2;

export interface GeoArea {
  nameBn: string;
  lat: number;
  lon: number;
}

/** Named real areas inside/near the extracted bbox (OSM coordinates). */
export const GEO_AREAS: GeoArea[] = [
  { nameBn: 'মতিঝিল', lat: 23.7331, lon: 90.4171 },
  { nameBn: 'গুলিস্তান', lat: 23.7285, lon: 90.4105 },
  { nameBn: 'পল্টন', lat: 23.7355, lon: 90.4135 },
  { nameBn: 'শাহবাগ', lat: 23.7371, lon: 90.3953 },
  { nameBn: 'রমনা', lat: 23.7405, lon: 90.4030 },
  { nameBn: 'ফার্মগেট', lat: 23.7616, lon: 90.3890 },
  { nameBn: 'মগবাজার', lat: 23.7578, lon: 90.4148 },
  { nameBn: 'ধানমন্ডি', lat: 23.7520, lon: 90.3740 },
];

interface MapMetadata {
  version: number;
  bbox: { south: number; west: number; north: number; east: number };
  origin: { lat: number; lon: number };
  chunking: { chunkSizeM: number; minX: number; minZ: number; cols: number; rows: number; cells: Array<{ ix: number; iz: number; file: string }> };
}

interface ChunkBuilding {
  // [osmId, flatPts, height, source, kind]
  0: number;
}

interface ChunkData {
  ix: number;
  iz: number;
  roadRuns: Array<{ e: number; pts: Array<[number, number]> }>;
  nodes: Array<[number, number, number, number]>;
  buildings: Array<[number, number[], number | null, number, number]>;
  landuse: Array<{ id: number; kind: string; name: string; pts: Array<[number, number]> }>;
  waterPolys: Array<{ id: number; name: string; pts: Array<[number, number]> }>;
  waterLines: Array<{ id: number; kind: string; pts: Array<[number, number]> }>;
}

interface LoadedChunk {
  key: string;
  ix: number;
  iz: number;
  group: THREE.Group;
  colliders: CollisionBox[];
}

class GeoAcc {
  public pos: number[] = [];
  public norm: number[] = [];
  public uv: number[] = [];
  public idx: number[] = [];
  private vc = 0;

  public tri(p1: number[], p2: number[], p3: number[], uvs: Array<[number, number]>, desired?: number[]): void {
    const ux = p2[0] - p1[0], uy = p2[1] - p1[1], uz = p2[2] - p1[2];
    const vx = p3[0] - p1[0], vy = p3[1] - p1[1], vz = p3[2] - p1[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    let order = [p1, p2, p3];
    let uo = uvs;
    if (desired && nx * desired[0] + ny * desired[1] + nz * desired[2] < 0) {
      order = [p1, p3, p2];
      uo = [uvs[0], uvs[2], uvs[1]];
      nx = -nx; ny = -ny; nz = -nz;
    }
    for (let i = 0; i < 3; i++) {
      this.pos.push(order[i][0], order[i][1], order[i][2]);
      this.norm.push(nx, ny, nz);
      this.uv.push(uo[i][0], uo[i][1]);
    }
    this.idx.push(this.vc, this.vc + 1, this.vc + 2);
    this.vc += 3;
  }

  public quad(a: number[], b: number[], c: number[], d: number[], u0: number, v0: number, u1: number, v1: number, desired?: number[]): void {
    // a-b-c-d around the quad; uv (u0,v0)->(u1,v0)->(u1,v1)->(u0,v1)
    this.tri(a, b, c, [[u0, v0], [u1, v0], [u1, v1]], desired);
    this.tri(a, c, d, [[u0, v0], [u1, v1], [u0, v1]], desired);
  }

  public build(material: THREE.Material): THREE.Mesh | null {
    if (this.idx.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

interface GeoTemplate {
  parts: THREE.BufferGeometry[];
  size: THREE.Vector3;
}

function sliceGeometry(geo: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry | null {
  const index = geo.index;
  const posAttr = geo.attributes.position;
  if (!posAttr) return null;
  const idxs: number[] = [];
  if (index) {
    for (let i = start; i < start + count && i < index.count; i++) idxs.push(index.getX(i));
  } else {
    for (let i = start; i < start + count && i < posAttr.count; i++) idxs.push(i);
  }
  if (idxs.length === 0) return null;
  const expand = (attr: { getComponent: (i: number, c: number) => number } | undefined, itemSize: number): Float32Array => {
    const out = new Float32Array(idxs.length * itemSize);
    if (attr) {
      for (let i = 0; i < idxs.length; i++) {
        for (let c = 0; c < itemSize; c++) out[i * itemSize + c] = attr.getComponent(idxs[i], c);
      }
    }
    return out;
  };
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(expand(posAttr, 3), 3));
  const nor = geo.attributes.normal;
  out.setAttribute('normal', new THREE.BufferAttribute(nor ? expand(nor, 3) : new Float32Array(idxs.length * 3), 3));
  const uv = geo.attributes.uv;
  out.setAttribute('uv', new THREE.BufferAttribute(uv ? expand(uv, 2) : new Float32Array(idxs.length * 2), 2));
  out.computeBoundingSphere();
  return out;
}

function hashId(id: number): number {
  let h = (id * 2654435761) >>> 0;
  h ^= h >> 16;
  return h >>> 0;
}

function proceduralHeight(id: number, kind: number): number {
  const h = hashId(id);
  const t = (h % 1000) / 1000;
  const ranges: Array<[number, number]> = [
    [7, 17], [11, 25], [14, 27], [6, 10], [10, 19], [5, 9], [6, 15],
  ];
  const [lo, hi] = ranges[kind] ?? ranges[6];
  return Math.round((lo + t * (hi - lo)) * 10) / 10;
}

const BASE = import.meta.env.BASE_URL || './';

export class GeoWorldManager {
  public readonly root = new THREE.Group();
  public graph: RoadGraph | null = null;
  public metadata: MapMetadata | null = null;
  public chargers: ChargerLocation[] = [];
  public pois: Array<{ id: number; name: string; kind: string; x: number; z: number }> = [];
  public bounds = { minX: -2500, maxX: 2500, minZ: -2500, maxZ: 2500 };
  public onChunkLoaded?: (key: string, boxes: CollisionBox[]) => void;
  public onChunkUnloaded?: (key: string) => void;

  private scene: THREE.Scene;
  private textures: ProceduralTextures;
  private loaded = new Map<string, LoadedChunk>();
  private loading = new Set<string>();
  private facadeMats: THREE.MeshStandardMaterial[] = [];
  private roofMat: THREE.MeshStandardMaterial;
  private roadMat: THREE.MeshStandardMaterial;
  private sidewalkMat: THREE.MeshStandardMaterial;
  private concreteMat: THREE.MeshStandardMaterial;
  private girderMat: THREE.MeshStandardMaterial;
  private waterMat: THREE.MeshStandardMaterial;
  private landuseMats = new Map<string, THREE.MeshStandardMaterial>();
  private templates: Map<string, GeoTemplate> | null = null;
  private templateMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05 });
  private concreteSidewalkMat: THREE.MeshStandardMaterial | null = null;
  private curbMat: THREE.MeshStandardMaterial;
  private drainMat: THREE.MeshStandardMaterial;
  private propMats = new Map<string, THREE.Material>();
  private signMats: THREE.MeshBasicMaterial[] = [];
  private chargerPads: THREE.Mesh[] = [];
  private beacon: THREE.Group;
  private overlayCenterlines: THREE.LineSegments;
  private overlayNodes: THREE.Points;
  private overlayChunks: THREE.LineSegments;
  private ready = false;

  constructor(scene: THREE.Scene, textures: ProceduralTextures) {
    this.scene = scene;
    this.textures = textures;

    const roadTex = textures.roadAsphalt.clone();
    roadTex.wrapS = THREE.RepeatWrapping;
    roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.anisotropy = 8; // sharper asphalt at grazing road angles
    roadTex.needsUpdate = true;
    this.roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.86, metalness: 0.05 });

    const walkTex = textures.sidewalkBrick.clone();
    walkTex.wrapS = THREE.RepeatWrapping;
    walkTex.wrapT = THREE.RepeatWrapping;
    walkTex.anisotropy = 8;
    walkTex.repeat.set(1, 1);
    walkTex.needsUpdate = true;
    this.sidewalkMat = new THREE.MeshStandardMaterial({ map: walkTex, roughness: 0.94 });

    const curbTex = textures.curbStripe.clone();
    curbTex.wrapS = THREE.RepeatWrapping;
    curbTex.wrapT = THREE.RepeatWrapping;
    curbTex.needsUpdate = true;
    this.curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.85 });
    this.drainMat = new THREE.MeshStandardMaterial({ color: 0x3c3f42, roughness: 0.95 });

    const propDefs: Array<[string, THREE.Material]> = [
      ['wood', new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 })],
      ['darkwood', new THREE.MeshStandardMaterial({ color: 0x4e3620, roughness: 0.9 })],
      ['metal', new THREE.MeshStandardMaterial({ color: 0xb9c2c9, roughness: 0.3, metalness: 0.7 })],
      ['canopyRed', new THREE.MeshStandardMaterial({ color: 0xc23b2e, roughness: 0.8 })],
      ['canopyTeal', new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.8 })],
      ['canopyYellow', new THREE.MeshStandardMaterial({ color: 0xe3a008, roughness: 0.8 })],
      ['leaf', new THREE.MeshStandardMaterial({ color: 0x2f6b36, roughness: 0.95, flatShading: true })],
      ['trunk', new THREE.MeshStandardMaterial({ color: 0x5a402c, roughness: 0.95 })],
      ['fruitOrange', new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 })],
      ['fruitRed', new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 })],
      ['fruitGreen', new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.6 })],
      ['crate', new THREE.MeshStandardMaterial({ color: 0xa16207, roughness: 0.9 })],
      ['white', new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.7 })],
      ['poleDark', new THREE.MeshStandardMaterial({ color: 0x33383d, roughness: 0.7, metalness: 0.4 })],
      ['bulb', new THREE.MeshBasicMaterial({ color: 0xfff3c4 })],
      ['autoYellow', new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5 })],
      ['autoGreen', new THREE.MeshStandardMaterial({ color: 0x148f48, roughness: 0.5 })],
      ['tireDark', new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.92 })],
      ['glassDark', new THREE.MeshStandardMaterial({ color: 0x263847, roughness: 0.2, metalness: 0.4 })],
    ];
    for (const [key, mat] of propDefs) this.propMats.set(key, mat);
    // Register shared receiver materials for cascaded shadows (CSM)
    registerCSMMaterial(this.roadMat);
    registerCSMMaterial(this.sidewalkMat);
    registerCSMMaterial(this.curbMat);
    registerCSMMaterial(this.drainMat);
    registerCSMMaterial(this.templateMaterial);
    for (const m of this.propMats.values()) registerCSMMaterial(m);
    this.signMats = textures.shopSignTextures.map((t) => new THREE.MeshBasicMaterial({ map: t }));

    this.concreteMat = new THREE.MeshStandardMaterial({ color: 0xb0aca2, roughness: 0.9 });
    registerCSMMaterial(this.concreteMat);
    this.girderMat = new THREE.MeshStandardMaterial({ color: 0x8d8a82, roughness: 0.9 });
    registerCSMMaterial(this.girderMat);
    this.roofMat = new THREE.MeshStandardMaterial({ color: 0x59544c, roughness: 0.95 });
    this.waterMat = new THREE.MeshStandardMaterial({
      map: textures.waterTex, transparent: true, opacity: 0.92, roughness: 0.18, metalness: 0.32,
    });

    for (const ft of textures.facadeTextures) {
      const clone = ft.clone();
      clone.wrapS = THREE.RepeatWrapping;
      clone.wrapT = THREE.RepeatWrapping;
      clone.needsUpdate = true;
      const fm = new THREE.MeshStandardMaterial({ map: clone, roughness: 0.86, metalness: 0.04 });
      registerCSMMaterial(fm);
      this.facadeMats.push(fm);
    }

    // Destination beacon (navigation)
    this.beacon = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(4.2, 0.35, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0xff3fa4 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.45;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.4, 3.8, 30, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff3fa4, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.y = 15;
    this.beacon.add(ring, beam);
    this.beacon.visible = false;
    this.root.add(this.beacon);

    this.overlayCenterlines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x2ee6ff, transparent: true, opacity: 0.85 }));
    this.overlayNodes = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffcb1f, size: 2.2, sizeAttenuation: true }));
    this.overlayChunks = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xff3fa4, transparent: true, opacity: 0.8 }));
    this.overlayCenterlines.name = 'centerlines';
    this.overlayNodes.name = 'nodes';
    this.overlayChunks.name = 'chunks';
    for (const o of [this.overlayCenterlines, this.overlayNodes, this.overlayChunks]) {
      o.visible = false;
      o.frustumCulled = false;
      this.root.add(o);
    }
    this.root.visible = false;
  }

  public async load(): Promise<void> {
    if (this.ready) return;
    const [metaRes, roadsRes, intersRes, poisRes] = await Promise.all([
      fetch(`${BASE}assets/maps/dhaka/map-metadata.json`),
      fetch(`${BASE}assets/maps/dhaka/roads.json`),
      fetch(`${BASE}assets/maps/dhaka/intersections.json`),
      fetch(`${BASE}assets/maps/dhaka/pois.json`),
    ]);
    if (!metaRes.ok || !roadsRes.ok) throw new Error('Dhaka OSM assets missing');
    this.metadata = (await metaRes.json()) as MapMetadata;
    const roadsJson = await roadsRes.json();
    const intersections = intersRes.ok ? await intersRes.json() : [];
    this.pois = poisRes.ok ? await poisRes.json() : [];
    const signalIds = (intersections as Array<[number, number, number, number]>)
      .filter((row) => row[3] === 1)
      .map((row) => row[0]);
    this.graph = new RoadGraph(roadsJson, signalIds);

    const ch = this.metadata.chunking;
    this.bounds = {
      minX: ch.minX,
      maxX: ch.minX + ch.cols * ch.chunkSizeM,
      minZ: ch.minZ,
      maxZ: ch.minZ + ch.rows * ch.chunkSizeM,
    };

    // Base ground plane over the whole extraction.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(this.bounds.maxX - this.bounds.minX + 600, this.bounds.maxZ - this.bounds.minZ + 600),
      new THREE.MeshStandardMaterial({ color: 0x5c6450, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((this.bounds.minX + this.bounds.maxX) / 2, -0.09, (this.bounds.minZ + this.bounds.maxZ) / 2);
    ground.receiveShadow = true;
    this.root.add(ground);

    await this.loadTemplates();
    await this.loadConcreteTexture();
    this.buildChargers();
    this.buildOverlays();
    this.scene.add(this.root);
    this.ready = true;
  }

  /** Loads Forge-generated environment templates and bakes them to vertex-coloured merged parts. */
  private async loadTemplates(): Promise<void> {
    try {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      const loader = new GLTFLoader();
      const defs: Array<[string, string]> = [
        ['residential', `${BASE}assets/environment/buildings/residential.glb`],
        ['commercial', `${BASE}assets/environment/buildings/commercial.glb`],
        ['old', `${BASE}assets/environment/buildings/old_shophouse.glb`],
        ['highrise', `${BASE}assets/environment/buildings/highrise.glb`],
        ['warehouse', `${BASE}assets/environment/buildings/warehouse.glb`],
        ['shop', `${BASE}assets/environment/shops/tea_shop.glb`],
        ['grocery', `${BASE}assets/environment/shops/grocery.glb`],
        ['restaurant', `${BASE}assets/environment/shops/restaurant.glb`],
        ['tree', `${BASE}assets/environment/vegetation/tree.glb`],
        ['cables', `${BASE}assets/environment/infrastructure/cables.glb`],
      ];
      this.templates = new Map();
      for (const [key, url] of defs) {
        try {
          const gltf = await loader.loadAsync(url);
          const baked = this.bakeTemplate(gltf.scene);
          if (baked) this.templates.set(key, baked);
        } catch (err) {
          console.warn(`[GeoWorld] environment template ${key} unavailable:`, err);
        }
      }
    } catch {
      this.templates = null;
    }
  }

  private bakeTemplate(scene: THREE.Object3D): GeoTemplate | null {
    scene.updateMatrixWorld(true);
    const parts: THREE.BufferGeometry[] = [];
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geo = o.geometry as THREE.BufferGeometry;
      const groups = geo.groups.length > 0
        ? geo.groups
        : [{ start: 0, count: geo.index ? geo.index.count : geo.attributes.position.count, materialIndex: 0 }];
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const g of groups) {
        const part = sliceGeometry(geo, g.start, g.count);
        if (!part) continue;
        const mat = mats[g.materialIndex ?? 0] ?? mats[0];
        const color = (mat as THREE.MeshStandardMaterial)?.color ?? new THREE.Color(1, 1, 1);
        const count = part.attributes.position.count;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          colors[i * 3] = color.r;
          colors[i * 3 + 1] = color.g;
          colors[i * 3 + 2] = color.b;
        }
        part.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        part.applyMatrix4(o.matrixWorld);
        parts.push(part);
      }
    });
    if (parts.length === 0) return null;
    const bbox = new THREE.Box3();
    for (const p of parts) {
      p.computeBoundingBox();
      if (p.boundingBox) bbox.union(p.boundingBox);
    }
    const size = bbox.getSize(new THREE.Vector3());
    const center = bbox.getCenter(new THREE.Vector3());
    const shift = new THREE.Matrix4().makeTranslation(-center.x, -bbox.min.y, -center.z);
    for (const p of parts) p.applyMatrix4(shift);
    return { parts, size };
  }

  private async loadConcreteTexture(): Promise<void> {
    try {
      const texLoader = new THREE.TextureLoader();
      const load = (name: string) => texLoader.loadAsync(`${BASE}assets/environment/textures/${name}`);
      const [bc, nm, orm] = await Promise.all([
        load('concrete_basecolor.png'),
        load('concrete_normal.png'),
        load('concrete_orm.png'),
      ]);
      for (const t of [bc, nm, orm]) {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = t === bc ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      }
      this.concreteSidewalkMat = new THREE.MeshStandardMaterial({
        map: bc,
        normalMap: nm,
        roughnessMap: orm,
        metalnessMap: orm,
        roughness: 1,
        metalness: 1,
      });
    } catch {
      this.concreteSidewalkMat = null;
    }
  }

  private makeChargerSignTexture(title: string, sub: string, bg: string, fg: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, 500, 116);
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.font = 'bold 44px "Baloo Da 2", "Anek Bangla", sans-serif';
    ctx.fillText(title, 256, 58);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 26px "Anek Bangla", sans-serif';
    ctx.fillText(sub, 256, 98);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildChargers(): void {
    if (!this.graph) return;
    // In-game fictional stations placed near real anchors (market/commercial/
    // stand areas). They are NOT claimed to be verified real-world chargers.
    const spots: Array<{ lat: number; lon: number; nameBn: string; type: 'shop' | 'garage' | 'station' }> = [
      { lat: 23.7331, lon: 90.4171, nameBn: 'মতিঝিল', type: 'garage' },
      { lat: 23.7285, lon: 90.4105, nameBn: 'গুলিস্তান', type: 'station' },
      { lat: 23.7371, lon: 90.3953, nameBn: 'শাহবাগ', type: 'shop' },
      { lat: 23.7355, lon: 90.4135, nameBn: 'পল্টন', type: 'shop' },
      { lat: 23.7460, lon: 90.4020, nameBn: 'রমনা', type: 'garage' },
      { lat: 23.7580, lon: 90.4148, nameBn: 'মগবাজার', type: 'station' },
      { lat: 23.7520, lon: 90.3920, nameBn: 'ধানমন্ডি', type: 'garage' },
      { lat: 23.7310, lon: 90.4240, nameBn: 'কমলাপুর', type: 'station' },
      { lat: 23.7600, lon: 90.3960, nameBn: 'ফার্মগেট', type: 'shop' },
    ];
    const signTex: Record<string, THREE.CanvasTexture> = {
      shop: this.makeChargerSignTexture('ব্যাটারি চার্জ দোকান', 'অটো • ইজিবাইক • রিকশা', '#065f46', '#5dff9b'),
      garage: this.makeChargerSignTexture('অটো চার্জ গ্যারেজ', 'দ্রুত চার্জ • সব ব্যাটারি', '#7c2d12', '#fcd34d'),
      station: this.makeChargerSignTexture('ঢাকা ইভি চার্জিং স্টেশন', 'ফাস্ট চার্জ • ছাড়ের হার', '#0c2d4d', '#7dd3fc'),
    };
    const typeLabel: Record<string, string> = { shop: 'চার্জ দোকান', garage: 'চার্জ গ্যারেজ', station: 'চার্জিং স্টেশন' };
    const baysOf = (t: string) => (t === 'station' ? 4 : t === 'garage' ? 3 : 1);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4, metalness: 0.3 });
    const glowMat = new THREE.MeshBasicMaterial({ color: 0x3dff95 });
    spots.forEach((spot, idx) => {
      const w = latLonToWorld(spot.lat, spot.lon);
      const hit = this.graph!.nearestEdge(w.x, w.z, 160);
      if (!hit) return;
      const p = new THREE.Vector2();
      const t = new THREE.Vector2();
      const dirSign: 1 | -1 = 1;
      const s = THREE.MathUtils.clamp(hit.sAlongShape, 8, Math.max(9, hit.edge.len - 8));
      this.graph!.pointAt(hit.edge.id, dirSign, s, p, t);
      const nx = t.y, nz = -t.x; // left normal
      const cx = p.x + nx * (hit.edge.w / 2 + 4.6);
      const cz = p.y + nz * (hit.edge.w / 2 + 4.6);
      this.chargers.push({
        id: `geo_chg_${idx}`,
        x: cx,
        z: cz,
        districtId: 'geo-dhaka',
        nameBn: `${spot.nameBn} ${typeLabel[spot.type]}`,
        type: spot.type,
        bays: baysOf(spot.type),
        fictional: true,
      });
      const g = new THREE.Group();
      g.position.set(cx, 0, cz);
      // Local +Z faces the road (toward -leftNormal).
      const faceRy = Math.atan2(-nx, -nz);
      g.rotation.y = Math.atan2(-nx, -nz);
      void faceRy;

      const addBox = (mat: THREE.Material, w2: number, h2: number, d2: number, x2: number, y2: number, z2: number, ry2 = 0, rx2 = 0) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), mat);
        m.position.set(x2, y2, z2);
        m.rotation.set(rx2, ry2, 0);
        m.castShadow = true;
        g.add(m);
        return m;
      };
      const addCyl = (mat: THREE.Material, rt: number, rb: number, h2: number, x2: number, y2: number, z2: number, rx2 = 0, rz2 = 0) => {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h2, 8), mat);
        m.position.set(x2, y2, z2);
        m.rotation.set(rx2, 0, rz2);
        m.castShadow = true;
        g.add(m);
        return m;
      };
      const parkedAuto = (matKey: string, x2: number, z2: number, ry2: number) => {
        const sub = new THREE.Group();
        sub.position.set(x2, 0, z2);
        sub.rotation.y = ry2;
        const body = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.6, 2.5), this.propMats.get(matKey) ?? bodyMat);
        body.position.y = 0.62;
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.75, 1.3), this.propMats.get('glassDark') ?? bodyMat);
        cabin.position.set(0, 1.25, -0.1);
        const roofM = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.09, 1.55), this.propMats.get(matKey) ?? bodyMat);
        roofM.position.set(0, 1.68, -0.1);
        sub.add(body, cabin, roofM);
        const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.18, 10);
        const tireMat = this.propMats.get('tireDark') ?? bodyMat;
        for (const [wx3, wz3] of [[0, -1.0], [-0.68, 0.9], [0.68, 0.9]] as Array<[number, number]>) {
          const wheel = new THREE.Mesh(wheelGeo, tireMat);
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(wx3, 0.3, wz3);
          sub.add(wheel);
        }
        g.add(sub);
      };
      const addSign = (w2: number, y2: number, z2: number) => {
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(w2, w2 * 0.25),
          new THREE.MeshBasicMaterial({ map: signTex[spot.type] }),
        );
        sign.position.set(0, y2, z2);
        g.add(sign);
      };
      const addPadAndLines = (bays: number, width: number) => {
        const pad = new THREE.Mesh(
          new THREE.RingGeometry(2.4, 3.6, 26),
          new THREE.MeshBasicMaterial({ color: 0x3dff95, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
        );
        pad.rotation.x = -Math.PI / 2;
        pad.position.set(0, 0.08, 2.2);
        g.add(pad);
        this.chargerPads.push(pad);
        const lineMat = new THREE.MeshBasicMaterial({ color: 0xf2f2ee });
        for (let i = 0; i <= bays; i++) {
          const line = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 3.4), lineMat);
          line.position.set(-width / 2 + (i * width) / bays, 0.05, 2.2);
          g.add(line);
        }
      };
      const addCabinet = (x2: number, z2: number) => {
        addBox(bodyMat, 0.9, 1.5, 0.5, x2, 0.75, z2);
        addBox(glowMat, 0.7, 0.18, 0.06, x2, 1.25, z2 + 0.26);
        const coil = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.07, 6, 14), this.propMats.get('poleDark') ?? bodyMat);
        coil.position.set(x2, 0.8, z2 + 0.3);
        g.add(coil);
      };
      const cableMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.7 });
      const addCable = (x1: number, z1: number, x2: number, z2: number) => {
        const pts = [
          new THREE.Vector3(x1, 1.15, z1 + 0.35),
          new THREE.Vector3((x1 + x2) / 2, 0.3, (z1 + z2) / 2 + 0.35),
          new THREE.Vector3(x2, 0.95, z2),
        ];
        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.035, 5), cableMat);
        g.add(tube);
        const plug = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.22), cableMat);
        plug.position.set(x2, 0.92, z2);
        g.add(plug);
      };

      if (spot.type === 'shop') {
        // Small roadside charging shop.
        addBox(this.propMats.get('wood') ?? bodyMat, 4.6, 2.5, 0.25, 0, 1.25, -1.9);
        addBox(this.propMats.get('wood') ?? bodyMat, 0.25, 2.5, 3.0, -2.3, 1.25, -0.5);
        addBox(this.propMats.get('wood') ?? bodyMat, 0.25, 2.5, 3.0, 2.3, 1.25, -0.5);
        addBox(this.propMats.get('darkwood') ?? bodyMat, 4.2, 0.95, 0.7, 0, 0.5, 0.6);
        addBox(this.propMats.get('canopyTeal') ?? bodyMat, 5.4, 0.09, 3.6, 0, 2.75, 0.1, 0, 0.14);
        addCyl(this.propMats.get('poleDark') ?? bodyMat, 0.05, 0.05, 2.6, -2.4, 1.3, 1.6);
        addCyl(this.propMats.get('poleDark') ?? bodyMat, 0.05, 0.05, 2.6, 2.4, 1.3, 1.6);
        addSign(4.4, 3.1, 1.75);
        addCabinet(-1.9, 0.9);
        // Battery crates.
        addBox(this.propMats.get('poleDark') ?? bodyMat, 0.55, 0.35, 0.4, 1.7, 0.18, 0.7);
        addBox(this.propMats.get('poleDark') ?? bodyMat, 0.55, 0.35, 0.4, 1.7, 0.53, 0.7, 0.3);
        parkedAuto('autoYellow', 1.4, 2.6, 0.35);
        addCable(-1.9, 0.9, 1.05, 2.25);
        addPadAndLines(1, 2.6);
      } else if (spot.type === 'garage') {
        // Medium covered charging garage with 3 bays.
        for (const [px2, pz2] of [[-3.2, -2.2], [3.2, -2.2], [-3.2, 2.2], [3.2, 2.2]] as Array<[number, number]>) {
          addBox(bodyMat, 0.35, 3.1, 0.35, px2, 1.55, pz2);
        }
        addBox(this.propMats.get('canopyRed') ?? bodyMat, 7.2, 0.16, 5.4, 0, 3.25, 0, 0, 0.05);
        addBox(this.concreteMat, 7.0, 2.2, 0.25, 0, 1.1, -2.4);
        addSign(6.0, 3.6, 2.65);
        addCabinet(-2.6, -1.6);
        addCabinet(2.6, -1.6);
        parkedAuto('autoGreen', -2.0, 1.2, 0.08);
        parkedAuto('autoYellow', 1.6, 1.6, -0.14);
        addCable(-2.6, -1.6, -2.0, 1.35);
        addCable(2.6, -1.6, 1.6, 1.75);
        addPadAndLines(3, 6.4);
      } else {
        // Large dedicated fast-charge station, 4 bays.
        for (const [px2, pz2] of [[-4.4, -2.6], [4.4, -2.6], [-4.4, 2.6], [4.4, 2.6]] as Array<[number, number]>) {
          addBox(bodyMat, 0.4, 3.5, 0.4, px2, 1.75, pz2);
        }
        addBox(this.propMats.get('canopyTeal') ?? bodyMat, 9.6, 0.18, 6.2, 0, 3.6, 0, 0, 0.04);
        addBox(this.concreteMat, 9.4, 1.6, 0.25, 0, 0.8, -2.8);
        addSign(7.6, 4.0, 3.05);
        addCabinet(-3.4, -2.0);
        addCabinet(-1.2, -2.0);
        addCabinet(1.2, -2.0);
        addCabinet(3.4, -2.0);
        parkedAuto('autoYellow', -2.6, 1.4, 0.05);
        parkedAuto('autoGreen', 0.4, 1.2, -0.06);
        parkedAuto('autoYellow', 3.0, 1.8, 0.18);
        addCable(-3.4, -2.0, -2.6, 1.55);
        addCable(-1.2, -2.0, 0.4, 1.35);
        addCable(3.4, -2.0, 3.0, 1.95);
        addPadAndLines(4, 8.8);
      }
      this.root.add(g);
    });
  }

  private buildOverlays(): void {
    if (!this.graph || !this.metadata) return;
    const linePts: number[] = [];
    for (const e of this.graph.edges) {
      if (e.tunnel) continue;
      const y = e.bridge ? GEO_DECK_Y + 0.15 : 0.15;
      for (let i = 1; i < e.shape.length; i++) {
        linePts.push(e.shape[i - 1][0], y, e.shape[i - 1][1], e.shape[i][0], y, e.shape[i][1]);
      }
    }
    this.overlayCenterlines.geometry.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));

    const nodePts: number[] = [];
    for (const n of this.graph.nodes.values()) {
      if ((this.graph.degree.get(n.id) ?? 0) >= 3) nodePts.push(n.x, 0.4, n.z);
    }
    this.overlayNodes.geometry.setAttribute('position', new THREE.Float32BufferAttribute(nodePts, 3));

    const { minX, minZ, cols, rows, chunkSizeM } = this.metadata.chunking;
    const borderPts: number[] = [];
    const y = 0.3;
    for (let ix = 0; ix <= cols; ix++) {
      borderPts.push(minX + ix * chunkSizeM, y, minZ, minX + ix * chunkSizeM, y, minZ + rows * chunkSizeM);
    }
    for (let iz = 0; iz <= rows; iz++) {
      borderPts.push(minX, y, minZ + iz * chunkSizeM, minX + cols * chunkSizeM, y, minZ + iz * chunkSizeM);
    }
    this.overlayChunks.geometry.setAttribute('position', new THREE.Float32BufferAttribute(borderPts, 3));
  }

  public setOverlay(name: 'centerlines' | 'nodes' | 'chunks', visible: boolean): void {
    if (name === 'centerlines') this.overlayCenterlines.visible = visible;
    else if (name === 'nodes') this.overlayNodes.visible = visible;
    else this.overlayChunks.visible = visible;
  }

  public setDestination(x: number, z: number): void {
    this.beacon.position.set(x, 0, z);
    this.beacon.visible = true;
  }

  public clearDestination(): void {
    this.beacon.visible = false;
  }

  public findNearestCharger(x: number, z: number): { distance: number; angle: number; charger: ChargerLocation | undefined } {
    let bestDist = Infinity;
    let best = this.chargers[0];
    for (const c of this.chargers) {
      const d = Math.hypot(c.x - x, c.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    const angle = best ? Math.atan2(best.x - x, -(best.z - z)) : 0;
    return { distance: bestDist, angle, charger: best };
  }

  public cellOf(x: number, z: number): { ix: number; iz: number } {
    const ch = this.metadata!.chunking;
    return {
      ix: THREE.MathUtils.clamp(Math.floor((x - ch.minX) / ch.chunkSizeM), 0, ch.cols - 1),
      iz: THREE.MathUtils.clamp(Math.floor((z - ch.minZ) / ch.chunkSizeM), 0, ch.rows - 1),
    };
  }

  public get isReady(): boolean {
    return this.ready;
  }

  public get loadedChunkCount(): number {
    return this.loaded.size;
  }

  public cellKey(ix: number, iz: number): string {
    return `${ix}_${iz}`;
  }

  public async preloadAround(x: number, z: number): Promise<void> {
    const c = this.cellOf(x, z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        await this.loadChunk(c.ix + dx, c.iz + dz);
      }
    }
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, headingX = 0, headingZ = 0): void {
    if (!this.ready) return;
    const c = this.cellOf(playerPos.x, playerPos.z);
    const needed = new Set<string>();
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        needed.add(this.cellKey(c.ix + dx, c.iz + dz));
      }
    }
    // Preload the cell ahead of travel direction.
    if (headingX !== 0 || headingZ !== 0) {
      const ahead = this.cellOf(playerPos.x + headingX * 220, playerPos.z + headingZ * 220);
      needed.add(this.cellKey(ahead.ix, ahead.iz));
    }
    let concurrent = 0;
    for (const key of this.loading) concurrent++;
    for (const key of needed) {
      if (!this.loaded.has(key) && !this.loading.has(key) && concurrent < 3) {
        const [ix, iz] = key.split('_').map(Number);
        concurrent++;
        void this.loadChunk(ix, iz);
      }
    }
    // Unload far chunks.
    for (const [key, chunk] of [...this.loaded.entries()]) {
      if (Math.abs(chunk.ix - c.ix) > 2 || Math.abs(chunk.iz - c.iz) > 2) {
        this.unloadChunk(key);
      }
    }
    const pulse = 1 + Math.sin(elapsed * 3.8) * 0.08;
    for (const pad of this.chargerPads) pad.scale.set(pulse, pulse, 1);
    this.textures.waterTex.offset.y = (elapsed * 0.04) % 1;
    if (this.beacon.visible) {
      this.beacon.rotation.y = elapsed * 1.6;
      const s = 1 + Math.sin(elapsed * 4) * 0.07;
      this.beacon.scale.set(s, 1, s);
    }
    void dt;
  }

  private async loadChunk(ix: number, iz: number): Promise<void> {
    if (!this.metadata) return;
    const ch = this.metadata.chunking;
    if (ix < 0 || iz < 0 || ix >= ch.cols || iz >= ch.rows) return;
    const key = this.cellKey(ix, iz);
    if (this.loaded.has(key) || this.loading.has(key)) return;
    this.loading.add(key);
    try {
      const cell = ch.cells.find((c) => c.ix === ix && c.iz === iz);
      const file = cell?.file ?? `chunks/chunk_${ix}_${iz}.json`;
      const res = await fetch(`${BASE}assets/maps/dhaka/${file}`);
      if (!res.ok) return;
      const data = (await res.json()) as ChunkData;
      const built = this.buildChunk(data);
      this.loaded.set(key, built);
      this.root.add(built.group);
      this.onChunkLoaded?.(key, built.colliders);
    } catch (err) {
      console.warn(`[GeoWorld] chunk ${key} failed to load:`, err);
    } finally {
      this.loading.delete(key);
    }
  }

  private unloadChunk(key: string): void {
    const chunk = this.loaded.get(key);
    if (!chunk) return;
    this.root.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    this.loaded.delete(key);
    this.onChunkUnloaded?.(key);
  }

  public getActiveColliders(): CollisionBox[] {
    const out: CollisionBox[] = [];
    for (const c of this.loaded.values()) out.push(...c.colliders);
    return out;
  }

  private landuseMaterial(kind: string): THREE.MeshStandardMaterial {
    let group = 'other';
    if (['park', 'garden', 'forest', 'meadow', 'playground', 'stadium', 'grass', 'nature_reserve'].includes(kind)) group = 'park';
    else if (kind === 'cemetery') group = 'cemetery';
    else if (kind === 'residential') group = 'residential';
    else if (['commercial', 'retail'].includes(kind)) group = 'commercial';
    else if (kind === 'industrial') group = 'industrial';
    const existing = this.landuseMats.get(group);
    if (existing) return existing;
    const colors: Record<string, number> = {
      park: 0x3e6b34, cemetery: 0x4c5b43, residential: 0x8b8d7c,
      commercial: 0x9b8f79, industrial: 0x7d7f7a, other: 0x6d735f,
    };
    const mat = new THREE.MeshStandardMaterial({ color: colors[group], roughness: 1 });
    this.landuseMats.set(group, mat);
    return mat;
  }

  private ribbon(acc: GeoAcc, pts: Array<[number, number]>, halfW: number, y: number, uvScale = 8, lateralCenter = 0): void {
    if (pts.length < 2) return;
    let dist = 0;
    const leftPts: Array<[number, number, number]> = [];
    const rightPts: Array<[number, number, number]> = [];
    for (let i = 0; i < pts.length; i++) {
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const m = Math.hypot(tx, tz) || 1;
      tx /= m; tz /= m;
      const nx = -tz, nz = tx;
      if (i > 0) dist += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      leftPts.push([pts[i][0] + nx * (halfW + lateralCenter), pts[i][1] + nz * (halfW + lateralCenter), dist]);
      rightPts.push([pts[i][0] - nx * (halfW - lateralCenter), pts[i][1] - nz * (halfW - lateralCenter), dist]);
    }
    for (let i = 1; i < pts.length; i++) {
      const l0 = leftPts[i - 1], l1 = leftPts[i];
      const r0 = rightPts[i - 1], r1 = rightPts[i];
      acc.quad(
        [r0[0], y, r0[1]], [l0[0], y, l0[1]], [l1[0], y, l1[1]], [r1[0], y, r1[1]],
        0, l0[2] / uvScale, 1, l1[2] / uvScale, [0, 1, 0],
      );
    }
  }

  private buildChunk(data: ChunkData): LoadedChunk {
    const group = new THREE.Group();
    const colliders: CollisionBox[] = [];

    // Forge environment templates: merged per chunk into 1 mesh per template.
    const templateGeos = new Map<string, THREE.BufferGeometry[]>();
    const placeTemplate = (key: string, matrix: THREE.Matrix4): boolean => {
      const t = this.templates?.get(key);
      if (!t) return false;
      if (!templateGeos.has(key)) templateGeos.set(key, []);
      const list = templateGeos.get(key)!;
      for (const part of t.parts) {
        const clone = part.clone();
        clone.applyMatrix4(matrix);
        list.push(clone);
      }
      return true;
    };
    let templateBuildingsPlaced = 0;
    const primarySegs: Array<[number, number, number, number]> = [];
    for (const run of data.roadRuns) {
      const e = this.graph?.edges[run.e];
      if (!e || !['primary', 'trunk', 'secondary'].includes(e.cls)) continue;
      for (let i = 1; i < run.pts.length; i++) {
        primarySegs.push([run.pts[i - 1][0], run.pts[i - 1][1], run.pts[i][0], run.pts[i][1]]);
      }
    }
    const nearPrimaryRoad = (x: number, z: number): boolean => {
      for (const [ax, az, bx, bz] of primarySegs) {
        const dx = bx - ax, dz = bz - az;
        const lenSq = dx * dx + dz * dz || 1e-9;
        const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / lenSq, 0, 1);
        if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) < 26) return true;
      }
      return false;
    };
    if (!this.graph) return { key: this.cellKey(data.ix, data.iz), ix: data.ix, iz: data.iz, group, colliders };

    const roadAcc = new GeoAcc();
    const walkAcc = new GeoAcc();
    const curbAcc = new GeoAcc();
    const drainAcc = new GeoAcc();
    const girderAcc = new GeoAcc();
    const pierGeos: THREE.BufferGeometry[] = [];
    const junctionGeos: THREE.BufferGeometry[] = [];
    const junctionWalkGeos: THREE.BufferGeometry[] = [];

    for (const run of data.roadRuns) {
      const e: GeoEdge = this.graph.edges[run.e];
      if (!e || e.tunnel) continue;
      const y = e.bridge ? GEO_DECK_Y : 0.045;
      this.ribbon(roadAcc, run.pts, e.w / 2, y);
      if (!e.bridge) {
        this.ribbon(walkAcc, run.pts, e.w / 2 + 1.7, 0.018);
        // Black/yellow painted curb strips + drainage channel both sides.
        for (const sideSign of [1, -1]) {
          this.ribbon(curbAcc, run.pts, 0.24, 0.03, 2.2, sideSign * (e.w / 2 + 0.2));
          this.ribbon(drainAcc, run.pts, 0.3, 0.012, 8, sideSign * (e.w / 2 + 3.3));
        }
      } else {
        // Bridge deck edge beams + piers every ~28 m.
        for (let i = 1; i < run.pts.length; i++) {
          const [ax, az] = run.pts[i - 1];
          const [bx, bz] = run.pts[i];
          let tx = bx - ax, tz = bz - az;
          const m = Math.hypot(tx, tz) || 1;
          tx /= m; tz /= m;
          const nx = -tz, nz = tx;
          for (const side of [1, -1]) {
            const ox = nx * side * (e.w / 2);
            const oz = nz * side * (e.w / 2);
            girderAcc.quad(
              [ax + ox, GEO_DECK_Y, az + oz], [bx + ox, GEO_DECK_Y, bz + oz],
              [bx + ox, GEO_DECK_Y - 1.25, bz + oz], [ax + ox, GEO_DECK_Y - 1.25, az + oz],
              0, 0, 1, 1, [nx * side, 0, nz * side],
            );
          }
        }
        let accLen = 0;
        for (let i = 1; i < run.pts.length; i++) {
          accLen += Math.hypot(run.pts[i][0] - run.pts[i - 1][0], run.pts[i][1] - run.pts[i - 1][1]);
          if (accLen >= 28) {
            accLen = 0;
            const pier = new THREE.BoxGeometry(1.7, GEO_DECK_Y, 1.7);
            pier.translate(run.pts[i][0], GEO_DECK_Y / 2 - 0.6, run.pts[i][1]);
            pierGeos.push(pier);
          }
        }
      }
    }

    for (const [nid, nx2, nz2] of data.nodes) {
      const node = this.graph.nodes.get(nid);
      if (!node) continue;
      // Junction disc sized by widest incident edge.
      let widest = 4;
      for (const de of this.graph.outgoing(nid)) {
        widest = Math.max(widest, this.graph.edges[de.edgeId].w / 2);
      }
      const disc = new THREE.CircleGeometry(widest + 0.8, 14);
      disc.rotateX(-Math.PI / 2);
      disc.translate(nx2, 0.04, nz2);
      junctionGeos.push(disc);
      const walkDisc = new THREE.CircleGeometry(widest + 2.4, 14);
      walkDisc.rotateX(-Math.PI / 2);
      walkDisc.translate(nx2, 0.016, nz2);
      junctionWalkGeos.push(walkDisc);
    }

    const roadMesh = roadAcc.build(this.roadMat);
    if (roadMesh) {
      roadMesh.receiveShadow = true;
      group.add(roadMesh);
    }
    const useConcreteWalk = this.concreteSidewalkMat !== null && ((data.ix * 31 + data.iz * 17) % 100 < 35);
    const walkMesh = walkAcc.build(useConcreteWalk ? this.concreteSidewalkMat! : this.sidewalkMat);
    if (walkMesh) {
      walkMesh.receiveShadow = true;
      group.add(walkMesh);
    }
    const curbMesh = curbAcc.build(this.curbMat);
    if (curbMesh) {
      curbMesh.receiveShadow = true;
      group.add(curbMesh);
    }
    const drainMesh = drainAcc.build(this.drainMat);
    if (drainMesh) group.add(drainMesh);
    const girderMesh = girderAcc.build(this.girderMat);
    if (girderMesh) group.add(girderMesh);
    if (junctionGeos.length > 0) {
      const merged = mergeGeometries(junctionGeos, false);
      junctionGeos.forEach((g) => g.dispose());
      if (merged) {
        const m = new THREE.Mesh(merged, this.roadMat);
        m.receiveShadow = true;
        group.add(m);
      }
    }
    if (junctionWalkGeos.length > 0) {
      const merged = mergeGeometries(junctionWalkGeos, false);
      junctionWalkGeos.forEach((g) => g.dispose());
      if (merged) {
        const m = new THREE.Mesh(merged, this.sidewalkMat);
        m.receiveShadow = true;
        group.add(m);
      }
    }
    if (pierGeos.length > 0) {
      const merged = mergeGeometries(pierGeos, false);
      pierGeos.forEach((g) => g.dispose());
      if (merged) {
        const m = new THREE.Mesh(merged, this.concreteMat);
        m.castShadow = true;
        group.add(m);
      }
    }

    // ---- Roadside street-life props (merged per chunk) ----
    {
      const propGeos = new Map<string, THREE.BufferGeometry[]>();
      const addGeo = (key: string, geo: THREE.BufferGeometry) => {
        if (!propGeos.has(key)) propGeos.set(key, []);
        propGeos.get(key)!.push(geo);
      };
      const box = (key: string, w: number, h: number, d: number, x: number, y: number, z: number, ry: number, rx = 0) => {
        const geo = new THREE.BoxGeometry(w, h, d);
        if (rx) geo.rotateX(rx);
        geo.rotateY(ry);
        geo.translate(x, y, z);
        addGeo(key, geo);
      };
      const cyl = (key: string, rt: number, rb: number, h: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) => {
        const geo = new THREE.CylinderGeometry(rt, rb, h, 8);
        if (rx) geo.rotateX(rx);
        if (rz) geo.rotateZ(rz);
        geo.rotateY(ry);
        geo.translate(x, y, z);
        addGeo(key, geo);
      };
      const sph = (key: string, r: number, x: number, y: number, z: number) => {
        const geo = new THREE.SphereGeometry(r, 7, 6);
        geo.translate(x, y, z);
        addGeo(key, geo);
      };
      const signMeshes: THREE.Mesh[] = [];

      const mulberry = (seed: number) => {
        let a = seed >>> 0;
        return () => {
          a = (a + 0x6d2b79f5) | 0;
          let t = Math.imul(a ^ (a >>> 15), 1 | a);
          t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };

      let px0 = 0, pz0 = 0, pry = 0;
      const lp = (lx: number, lz: number): [number, number] => {
        const c = Math.cos(pry), s = Math.sin(pry);
        return [px0 + lx * c + lz * s, pz0 - lx * s + lz * c];
      };
      const LBOX = (key: string, w: number, h: number, d: number, lx: number, y: number, lz: number, rx = 0, extraRy = 0) => {
        const [wx, wz] = lp(lx, lz);
        box(key, w, h, d, wx, y, wz, pry + extraRy, rx);
      };
      const LCYL = (key: string, rt: number, rb: number, h: number, lx: number, y: number, lz: number, rx = 0, rz = 0) => {
        const [wx, wz] = lp(lx, lz);
        cyl(key, rt, rb, h, wx, y, wz, pry, rx, rz);
      };
      const LSPH = (key: string, r: number, lx: number, y: number, lz: number) => {
        const [wx, wz] = lp(lx, lz);
        sph(key, r, wx, y, wz);
      };

      const teaStall = () => {
        LBOX('wood', 2.2, 1.05, 0.8, 0, 0.55, 0.35);
        LBOX('darkwood', 2.2, 0.07, 0.5, 0, 1.5, -0.45);
        LBOX('canopyRed', 2.9, 0.08, 1.7, 0, 2.18, 0.1, 0.16);
        LCYL('metal', 0.035, 0.035, 2.1, -1.25, 1.05, 0.75);
        LCYL('metal', 0.035, 0.035, 2.1, 1.25, 1.05, 0.75);
        LCYL('metal', 0.13, 0.15, 0.24, 0.5, 1.2, 0.3);
        for (let i = 0; i < 3; i++) LCYL('white', 0.045, 0.04, 0.09, -0.6 + i * 0.25, 1.12, 0.45);
        LBOX('darkwood', 0.5, 0.4, 0.5, -0.7, 0.2, 0.8);
      };
      const fruitVendor = () => {
        LBOX('wood', 1.9, 0.08, 0.95, 0, 0.78, 0);
        LBOX('darkwood', 0.08, 0.78, 0.08, -0.85, 0.39, 0.4);
        LBOX('darkwood', 0.08, 0.78, 0.08, 0.85, 0.39, 0.4);
        LBOX('darkwood', 0.08, 0.78, 0.08, -0.85, 0.39, -0.4);
        LBOX('darkwood', 0.08, 0.78, 0.08, 0.85, 0.39, -0.4);
        const fruitMats = ['fruitOrange', 'fruitRed', 'fruitGreen'];
        [-0.6, 0, 0.6].forEach((cx2, ci) => {
          LBOX('crate', 0.55, 0.2, 0.42, cx2, 0.93, -0.15);
          for (let i = 0; i < 6; i++) {
            LSPH(fruitMats[ci], 0.09, cx2 - 0.18 + (i % 3) * 0.18, 1.08, -0.24 + Math.floor(i / 3) * 0.18);
          }
        });
        LCYL('poleDark', 0.03, 0.03, 2.2, -1.0, 1.1, -0.5);
        LCYL('poleDark', 0.03, 0.03, 2.2, 1.0, 1.1, -0.5);
        LBOX('canopyYellow', 2.5, 0.07, 1.5, 0, 2.25, -0.1, 0.2);
      };
      const foodCart = () => {
        LBOX('wood', 1.6, 0.85, 0.9, 0, 0.8, 0);
        LBOX('metal', 1.7, 0.07, 1.0, 0, 1.26, 0);
        LCYL('tireDark', 0.3, 0.3, 0.1, -0.55, 0.3, 0.48, 0, Math.PI / 2);
        LCYL('tireDark', 0.3, 0.3, 0.1, 0.55, 0.3, 0.48, 0, Math.PI / 2);
        LCYL('metal', 0.16, 0.18, 0.3, -0.4, 1.45, 0);
        LCYL('metal', 0.13, 0.15, 0.24, 0.35, 1.42, 0.15);
        LCYL('poleDark', 0.03, 0.03, 2.1, 0, 1.35, -0.25);
        const coneGeo = new THREE.ConeGeometry(1.15, 0.5, 9);
        const [cx2, cz2] = lp(0, -0.25);
        coneGeo.rotateY(pry);
        coneGeo.translate(cx2, 2.35, cz2);
        addGeo('canopyTeal', coneGeo);
      };
      const bench = () => {
        LBOX('wood', 1.8, 0.08, 0.45, 0, 0.46, 0);
        LBOX('wood', 1.8, 0.4, 0.07, 0, 0.78, -0.24, -0.18);
        LBOX('darkwood', 0.08, 0.46, 0.4, -0.75, 0.23, 0);
        LBOX('darkwood', 0.08, 0.46, 0.4, 0.75, 0.23, 0);
      };
      const busStop = () => {
        LCYL('poleDark', 0.06, 0.08, 2.9, -1.5, 1.45, -0.5);
        LCYL('poleDark', 0.06, 0.08, 2.9, 1.5, 1.45, -0.5);
        LBOX('canopyTeal', 3.4, 0.08, 1.3, 0, 2.9, -0.3, 0.1);
        bench();
      };
      const treeProp = () => {
        LCYL('trunk', 0.13, 0.2, 2.6, 0, 1.3, 0);
        const c1 = new THREE.DodecahedronGeometry(1.5, 0);
        c1.scale(1.2, 0.85, 1.2);
        const [tx1, tz1] = lp(0, 0);
        c1.rotateY(pry);
        c1.translate(tx1, 3.4, tz1);
        addGeo('leaf', c1);
        const c2 = new THREE.DodecahedronGeometry(1.0, 0);
        const [tx2, tz2] = lp(0.7, 0.2);
        c2.translate(tx2, 4.2, tz2);
        addGeo('leaf', c2);
      };
      const poleLamp = () => {
        LCYL('poleDark', 0.09, 0.13, 6.4, 0, 3.2, 0);
        LBOX('poleDark', 1.5, 0.1, 0.1, 0, 5.9, 0);
        LBOX('poleDark', 0.08, 0.08, 1.7, 0, 6.25, 0.8);
        LSPH('bulb', 0.13, 0, 6.15, 1.6);
      };
      const parkedAuto = (matKey: string, lx: number, lz: number, extraRy: number) => {
        LBOX(matKey, 1.45, 0.6, 2.5, lx, 0.62, lz, 0, extraRy);
        LBOX('glassDark', 1.3, 0.75, 1.3, lx, 1.25, lz - 0.1, 0, extraRy);
        LBOX(matKey, 1.48, 0.09, 1.55, lx, 1.68, lz - 0.1, 0, extraRy);
        LCYL('tireDark', 0.3, 0.3, 0.18, lx, 0.3, lz - 1.0, 0, Math.PI / 2);
        LCYL('tireDark', 0.3, 0.3, 0.18, lx - 0.68, 0.3, lz + 0.9, 0, Math.PI / 2);
        LCYL('tireDark', 0.3, 0.3, 0.18, lx + 0.68, 0.3, lz + 0.9, 0, Math.PI / 2);
      };
      const rickshawStand = () => {
        LCYL('metal', 0.05, 0.05, 2.6, -1.8, 1.3, -1.2);
        LCYL('metal', 0.05, 0.05, 2.6, 1.8, 1.3, -1.2);
        LCYL('metal', 0.05, 0.05, 2.6, -1.8, 1.3, 1.2);
        LCYL('metal', 0.05, 0.05, 2.6, 1.8, 1.3, 1.2);
        LBOX('canopyRed', 4.2, 0.09, 3.0, 0, 2.65, 0, 0.06);
        bench();
        parkedAuto('autoYellow', -0.95, 0.5, 0.12);
        parkedAuto('autoGreen', 0.95, 0.4, -0.1);
      };

      type PropKind = 'tea' | 'fruit' | 'cart' | 'bus' | 'bench' | 'tree' | 'pole' | 'sign' | 'stand';
      const propColliders: Record<PropKind, { r: number; kind: CollisionBox['kind'] }> = {
        tea: { r: 1.5, kind: 'stall' }, fruit: { r: 1.3, kind: 'stall' }, cart: { r: 1.2, kind: 'stall' },
        bus: { r: 1.6, kind: 'stall' }, bench: { r: 0.9, kind: 'stall' }, tree: { r: 0.55, kind: 'tree' },
        pole: { r: 0.35, kind: 'pole' }, sign: { r: 0.3, kind: 'pole' }, stand: { r: 2.6, kind: 'stall' },
      };
      const placeProp = (kind: PropKind, x: number, z: number, ry: number) => {
        px0 = x; pz0 = z; pry = ry;
        if (kind === 'tea') {
          const shopKeys = ['shop', 'grocery', 'restaurant'];
          const pickIdx = Math.abs(Math.round(x * 13) + Math.round(z * 7)) % 3;
          const shopKey = shopKeys[pickIdx];
          const shopTemplate = this.templates?.get(shopKey);
          const useTemplate = !!shopTemplate && (Math.abs(Math.round(x * 13) + Math.round(z * 7)) % 2 === 0);
          if (useTemplate) {
            const s = 3.6 / Math.max(0.1, shopTemplate!.size.x);
            const m4 = new THREE.Matrix4().compose(
              new THREE.Vector3(x, 0, z),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pry, 0)),
              new THREE.Vector3(s, s, s),
            );
            placeTemplate(shopKey, m4);
          } else {
            teaStall();
          }
        }
        else if (kind === 'fruit') fruitVendor();
        else if (kind === 'cart') foodCart();
        else if (kind === 'bus') busStop();
        else if (kind === 'bench') bench();
        else if (kind === 'tree') {
          const treeTpl = this.templates?.get('tree');
          const useTree = !!treeTpl && Math.abs(Math.round(x * 7) + Math.round(z * 11)) % 5 < 3;
          if (useTree) {
            const s = 4.8 / Math.max(0.1, treeTpl!.size.y);
            const m4 = new THREE.Matrix4().compose(
              new THREE.Vector3(x, 0, z),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pry, 0)),
              new THREE.Vector3(s, s, s),
            );
            placeTemplate('tree', m4);
          } else {
            treeProp();
          }
        }
        else if (kind === 'pole') poleLamp();
        else if (kind === 'stand') rickshawStand();
        else if (kind === 'sign') {
          LCYL('poleDark', 0.05, 0.06, 3.2, 0, 1.6, 0);
          if (signMeshes.length < 7) {
            const sign = new THREE.Mesh(
              new THREE.PlaneGeometry(2.4, 0.85),
              this.signMats[Math.floor(Math.random() * this.signMats.length)] ?? this.signMats[0],
            );
            sign.position.set(x, 2.65, z);
            sign.rotation.y = ry;
            signMeshes.push(sign);
          }
        }
        const c = propColliders[kind];
        colliders.push({ minX: x - c.r, maxX: x + c.r, minZ: z - c.r, maxZ: z + c.r, minY: 0, maxY: 2.6, kind: c.kind });
      };

      data.roadRuns.forEach((run, runIdx) => {
        const e: GeoEdge = this.graph!.edges[run.e];
        if (!e || e.bridge || e.tunnel || run.pts.length < 2) return;
        const rng = mulberry((e.id * 7919 + data.ix * 131 + data.iz * 17 + runIdx * 977) >>> 0);
        const spacingBase = e.cls === 'residential' || e.cls === 'living_street' ? 46 : e.cls === 'service' ? 52 : 34;
        let totalLen = 0;
        for (let i = 1; i < run.pts.length; i++) {
          totalLen += Math.hypot(run.pts[i][0] - run.pts[i - 1][0], run.pts[i][1] - run.pts[i - 1][1]);
        }
        let acc = 0;
        let nextAt = 12 + rng() * 18;
        for (let i = 1; i < run.pts.length; i++) {
          const [ax, az] = run.pts[i - 1];
          const [bx, bz] = run.pts[i];
          const segLen = Math.hypot(bx - ax, bz - az);
          while (nextAt <= acc + segLen && nextAt <= totalLen - 11) {
            const t = segLen > 0 ? (nextAt - acc) / segLen : 0;
            const px3 = ax + (bx - ax) * t;
            const pz3 = az + (bz - az) * t;
            let tx3 = bx - ax, tz3 = bz - az;
            const tm = Math.hypot(tx3, tz3) || 1;
            tx3 /= tm; tz3 /= tm;
            const nx3 = -tz3, nz3 = tx3;
            const side = rng() < 0.5 ? -1 : 1;
            const roll = rng();
            let kind: PropKind;
            if (e.cls === 'primary' || e.cls === 'secondary' || e.cls === 'trunk') {
              kind = roll < 0.18 ? 'tea' : roll < 0.38 ? 'sign' : roll < 0.5 ? 'fruit' : roll < 0.62 ? 'cart' : roll < 0.72 ? 'stand' : roll < 0.85 ? 'tree' : 'pole';
            } else if (e.cls === 'pedestrian') {
              kind = roll < 0.35 ? 'bench' : roll < 0.65 ? 'tree' : roll < 0.8 ? 'sign' : 'cart';
            } else {
              kind = roll < 0.3 ? 'tree' : roll < 0.45 ? 'bench' : roll < 0.6 ? 'pole' : roll < 0.72 ? 'tea' : roll < 0.84 ? 'fruit' : 'sign';
            }
            const lateral = e.w / 2 + (kind === 'tree' ? 1.6 : 2.0 + rng() * 1.1);
            const wx = px3 + nx3 * side * lateral;
            const wz = pz3 + nz3 * side * lateral;
            const ry = Math.atan2(-nx3 * side, -nz3 * side); // local +Z faces the road
            placeProp(kind, wx, wz, ry);
            nextAt += spacingBase * (0.7 + rng() * 0.8);
          }
          acc += segLen;
        }
      });

      // Forge cable spans along arterials — DISABLED: the generated rope GLB's
      // axis mapping is scrambled (19.5 x 5.0 x 4.8 m vertical zigzag), so it
      // is kept as a generated asset only and not placed in the world.
      if (false && this.templates?.has('cables')) {
        let cablesPlaced = 0;
        for (const run of data.roadRuns) {
          if (cablesPlaced >= 10) break;
          const e2: GeoEdge = this.graph!.edges[run.e];
          if (!e2 || e2.bridge || e2.tunnel) continue;
          if (!['primary', 'secondary', 'tertiary', 'trunk'].includes(e2.cls)) continue;
          let accC = 0;
          let nextC = 10;
          for (let i = 1; i < run.pts.length; i++) {
            const [ax, az] = run.pts[i - 1];
            const [bx, bz] = run.pts[i];
            const segLen = Math.hypot(bx - ax, bz - az);
            while (nextC <= accC + segLen && cablesPlaced < 10) {
              const t = segLen > 0 ? (nextC - accC) / segLen : 0;
              const px4 = ax + (bx - ax) * t;
              const pz4 = az + (bz - az) * t;
              let tx4 = bx - ax, tz4 = bz - az;
              const tm4 = Math.hypot(tx4, tz4) || 1;
              tx4 /= tm4; tz4 /= tm4;
              const nx4 = -tz4, nz4 = tx4;
              const lat = e2.w / 2 + 1.7;
              const ry4 = Math.atan2(-tz4, tx4);
              const m4 = new THREE.Matrix4().compose(
                new THREE.Vector3(px4 + nx4 * lat, 4.8, pz4 + nz4 * lat),
                new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry4, 0)),
                new THREE.Vector3(1, 1, 1),
              );
              if (placeTemplate('cables', m4)) cablesPlaced++;
              nextC += 24;
            }
            accC += segLen;
          }
        }
      }

      for (const [key, list] of propGeos) {
        if (list.length === 0) continue;
        const merged = mergeGeometries(list, false);
        list.forEach((g2) => g2.dispose());
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, key === 'concrete' ? this.concreteMat : this.propMats.get(key) ?? this.concreteMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const s of signMeshes) group.add(s);
    }



    // Sidewalk ramps at junctions (small wedges onto the footpath).
    {
      const rampGeos: THREE.BufferGeometry[] = [];
      for (const [nid] of data.nodes) {
        const node = this.graph.nodes.get(nid);
        if (!node) continue;
        let widest = 4;
        for (const de of this.graph.outgoing(nid)) {
          const e2 = this.graph.edges[de.edgeId];
          widest = Math.max(widest, e2.w / 2);
          const shape = this.graph.directedShape(e2.id, de.dirSign);
          const [sx, sz] = shape.pts[0];
          const [ex, ez] = shape.pts[1] ?? shape.pts[0];
          const tx = ex - sx, tz = ez - sz;
          const tm = Math.hypot(tx, tz) || 1;
          for (const sideSign of [1, -1]) {
            const nx3 = -(tz / tm) * sideSign;
            const nz3 = (tx / tm) * sideSign;
            const ramp = new THREE.BoxGeometry(1.7, 0.1, 2.1);
            ramp.rotateX(0.14);
            ramp.rotateY(Math.atan2(tx / tm, tz / tm));
            ramp.translate(node.x + nx3 * (widest + 1.2) + (tx / tm) * (widest + 0.9), 0.06, node.z + nz3 * (widest + 1.2) + (tz / tm) * (widest + 0.9));
            rampGeos.push(ramp);
          }
        }
      }
      if (rampGeos.length > 0) {
        const merged = mergeGeometries(rampGeos, false);
        rampGeos.forEach((g2) => g2.dispose());
        if (merged) {
          const mesh = new THREE.Mesh(merged, this.concreteMat);
          mesh.receiveShadow = true;
          group.add(mesh);
        }
      }
    }

    // Buildings: merged prisms per facade texture (+ roofs).
    const facadeAccs = this.facadeMats.map(() => new GeoAcc());
    const roofAcc = new GeoAcc();
    for (const b of data.buildings) {
      const [osmId, flat, hTag, src, kind] = b;
      const h = hTag !== null && src < 2 ? hTag : proceduralHeight(osmId, kind);
      const pts: Array<[number, number]> = [];
      for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
      if (pts.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let cx = 0, cz = 0;
      for (const [x, z] of pts) {
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
        cx += x; cz += z;
      }
      cx /= pts.length; cz /= pts.length;
      colliders.push({ minX, maxX, minZ, maxZ, minY: 0, maxY: h, kind: 'building' });

      // Forge template buildings replace some footprints (deterministic subset,
      // preferring commercial templates near primary roads). Collider above
      // is shared either way; the prism path below is skipped when placed.
      if (this.templates && templateBuildingsPlaced < 3) {
        const fw = maxX - minX;
        const fd = maxZ - minZ;
        const hashv = hashId(osmId);
        if (fw * fd >= 130 && fw >= 6 && fd >= 6 && hashv % 100 < 30) {
          const nearMain = nearPrimaryRoad(cx, cz);
          const chunkIndustrial = data.landuse.some((l) => l.kind === 'industrial');
          let tkey = hashv % 3 === 0 ? 'old' : 'residential';
          if (h >= 20 && nearMain) tkey = 'highrise';
          else if (chunkIndustrial && fw * fd >= 250 && hashv % 100 < 60) tkey = 'warehouse';
          else if (nearMain && hashv % 2 === 0) tkey = 'commercial';
          const t = this.templates.get(tkey);
          if (t && t.size.x > 0.1 && t.size.z > 0.1 && t.size.y > 0.1) {
            const ry = [0, Math.PI / 2, Math.PI, Math.PI * 1.5][hashv % 4];
            const sx = THREE.MathUtils.clamp(fw / t.size.x, 0.7, 1.7);
            const sz = THREE.MathUtils.clamp(fd / t.size.z, 0.7, 1.7);
            const sy = THREE.MathUtils.clamp(h / t.size.y, 0.75, 1.6);
            const m4 = new THREE.Matrix4().compose(
              new THREE.Vector3(cx, 0, cz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
              new THREE.Vector3(sx, sy, sz),
            );
            if (placeTemplate(tkey, m4)) {
              templateBuildingsPlaced++;
              continue;
            }
          }
        }
      }

      const acc = facadeAccs[hashId(osmId) % facadeAccs.length];
      let cum = 0;
      for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i];
        const [bx, bz] = pts[(i + 1) % pts.length];
        const segLen = Math.hypot(bx - ax, bz - az);
        const midX = (ax + bx) / 2, midZ = (az + bz) / 2;
        let ox = midX - cx, oz = midZ - cz;
        const om = Math.hypot(ox, oz) || 1;
        ox /= om; oz /= om;
        acc.quad(
          [ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az],
          cum / 4, 0, (cum + segLen) / 4, h / 3.4, [ox, 0, oz],
        );
        cum += segLen;
        roofAcc.tri([cx, h, cz], [ax, h, az], [bx, h, bz], [[0.5, 0.5], [0, 0], [1, 0]], [0, 1, 0]);
      }
    }
    facadeAccs.forEach((acc) => {
      const mesh = acc.build(this.facadeMats[facadeAccs.indexOf(acc)]);
      if (mesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    });
    const roofMesh = roofAcc.build(this.roofMat);
    if (roofMesh) group.add(roofMesh);

    // Merge Forge template placements (buildings/shops/cables) per template.
    for (const [key, list] of templateGeos) {
      if (list.length === 0) continue;
      const merged = mergeGeometries(list, false);
      list.forEach((g2) => g2.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, this.templateMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      void key;
    }

    // Landuse + water polygons (flat).
    const landAccs = new Map<string, GeoAcc>();
    const addPoly = (acc: GeoAcc, pts: Array<[number, number]>, y: number) => {
      if (pts.length < 3) return;
      const contour = pts.map((p) => new THREE.Vector2(p[0], p[1]));
      let faces: number[][] = [];
      try {
        faces = THREE.ShapeUtils.triangulateShape(contour, []);
      } catch {
        return;
      }
      for (const face of faces) {
        const [a, b, c] = face.map((idx) => pts[idx]);
        if (!a || !b || !c) continue;
        acc.tri([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [[a[0] / 8, a[1] / 8], [b[0] / 8, b[1] / 8], [c[0] / 8, c[1] / 8]], [0, 1, 0]);
      }
    };
    for (const item of data.landuse) {
      if (!landAccs.has(item.kind)) landAccs.set(item.kind, new GeoAcc());
      addPoly(landAccs.get(item.kind)!, item.pts, -0.04);
    }
    for (const [kind, acc] of landAccs) {
      const mesh = acc.build(this.landuseMaterial(kind));
      if (mesh) {
        mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
    const waterAcc = new GeoAcc();
    for (const poly of data.waterPolys) addPoly(waterAcc, poly.pts, -0.02);
    for (const line of data.waterLines) {
      const half = line.kind === 'river' ? 7 : line.kind === 'canal' ? 4.5 : 2.2;
      this.ribbon(waterAcc, line.pts, half, -0.01);
    }
    const waterMesh = waterAcc.build(this.waterMat);
    if (waterMesh) group.add(waterMesh);

    group.matrixAutoUpdate = false;
    return { key: this.cellKey(data.ix, data.iz), ix: data.ix, iz: data.iz, group, colliders };
  }

  /** Bridge-aware ground height with ramp blending at deck ends (see docs). */
  public groundHeightAt(x: number, z: number, currentY: number): number {
    if (!this.graph) return 0;
    let best = 0;
    for (const e of this.graph.edgesNear(x, z, 40)) {
      if (!e.bridge || e.tunnel) continue;
      const hit = this.graph.nearestOnEdge(e, x, z);
      if (hit.dist > e.w / 2 + 1.6) continue;
      const dEnd = Math.min(hit.s, e.len - hit.s);
      if (currentY < 1.5 && dEnd > 34) continue; // passing underneath
      const t = THREE.MathUtils.clamp(dEnd / 34, 0, 1);
      const smooth = t * t * (3 - 2 * t);
      const y = currentY >= 1.5 ? GEO_DECK_Y * Math.max(smooth, dEnd > 34 ? 1 : smooth) : GEO_DECK_Y * smooth;
      if (y > best) best = y;
    }
    return best;
  }

  public isOnRoad(x: number, z: number): boolean {
    if (!this.graph) return false;
    const hit = this.graph.nearestEdge(x, z, 120);
    return !!hit && hit.dist <= hit.edge.w / 2 + 2.5;
  }

  public nearestRoadNameBn(x: number, z: number): string {
    if (!this.graph) return 'ঢাকা (OSM)';
    const hit = this.graph.nearestEdge(x, z, 200);
    if (hit) {
      if (hit.edge.name) return hit.edge.name;
      if (hit.edge.ref) return hit.edge.ref;
    }
    return 'ঢাকা (OSM)';
  }

  public districtLabel(x: number, z: number): string {
    let bestName = '';
    let bestDist = 520;
    for (const poi of this.pois) {
      if (!poi.name) continue;
      const d = Math.hypot(poi.x - x, poi.z - z);
      if (d < bestDist) {
        bestDist = d;
        bestName = poi.name;
      }
    }
    if (bestName) return bestName;
    return this.nearestRoadNameBn(x, z);
  }

  public spawnPoint(): { x: number; z: number; yaw: number } {
    const w = latLonToWorld(23.7330, 90.4171); // Motijheel
    if (!this.graph) return { x: w.x, z: w.z, yaw: 0 };
    // Prefer a long, straight primary carriageway near known anchors
    // (Motijheel/Gulistan/Paltan/Shahbagh) so the first drive is a proper road,
    // not a pedestrian golli or a sharply curving residential lane.
    const anchors = [
      w,
      latLonToWorld(23.7285, 90.4105), // Gulistan
      latLonToWorld(23.7355, 90.4135), // Paltan
      latLonToWorld(23.7371, 90.3953), // Shahbagh
      latLonToWorld(23.7405, 90.4030), // Ramna
    ];
    let best: GeoEdge | null = null;
    let bestScore = Infinity;
    let bestHitS = 0;
    const consider = (e: GeoEdge, ax: number, az: number) => {
      if (e.tunnel || e.w < 8.5 || e.len < 80) return;
      const chord = Math.hypot(
        e.shape[e.shape.length - 1][0] - e.shape[0][0],
        e.shape[e.shape.length - 1][1] - e.shape[0][1],
      );
      if (chord < e.len * 0.88) return; // too curvy for a spawn straight
      const hit = this.graph!.nearestOnEdge(e, ax, az);
      let score = hit.dist + Math.max(0, e.len - 220) * 0.05;
      if (e.cls === 'secondary') score += 25;
      else if (e.cls !== 'primary' && e.cls !== 'trunk') score += 60;
      if (score < bestScore) {
        bestScore = score;
        best = e;
        bestHitS = hit.s;
      }
    };
    for (const a of anchors) {
      for (const e of this.graph.edgesNear(a.x, a.z, 380)) consider(e, a.x, a.z);
    }
    if (!best) {
      // Fallback: widest/longest residential near Motijheel.
      const preferred = ['primary', 'trunk', 'secondary', 'tertiary', 'residential', 'unclassified'];
      for (const e of this.graph.edgesNear(w.x, w.z, 300)) {
        if (!preferred.includes(e.cls) || e.tunnel || e.w < 6.5 || e.len < 55) continue;
        const hit = this.graph.nearestOnEdge(e, w.x, w.z);
        const score = hit.dist - Math.min(e.len, 150) * 0.08;
        if (score < bestScore) {
          bestScore = score;
          best = e;
          bestHitS = hit.s;
        }
      }
    }
    const edge = best ?? this.graph.nearestEdge(w.x, w.z, 200)?.edge;
    if (!edge) return { x: w.x, z: w.z, yaw: 0 };
    const p = new THREE.Vector2();
    const t = new THREE.Vector2();
    const dirSign: 1 | -1 = edge.ow < 0 ? -1 : 1;
    const shapeInfo = this.graph.directedShape(edge.id, dirSign);
    // Start near the beginning of the directed segment so there is a long,
    // straight-ish run ahead of the player.
    let s = Math.min(shapeInfo.len * 0.22, Math.max(6, shapeInfo.len - 55));
    if (!best) {
      // Fallback to the closest point found on this edge.
      s = dirSign === 1 ? bestHitS : shapeInfo.len - bestHitS;
    }
    s = THREE.MathUtils.clamp(s, 4, Math.max(5, shapeInfo.len - 6));
    this.graph.pointAt(edge.id, dirSign, s, p, t);
    // Sit in the left-hand lane for the directed travel direction (BD drives on the left).
    const laneOff = Math.min(edge.w / 2 - 1.2, 2.8);
    const nx = t.y, nz = -t.x;
    return {
      x: p.x + nx * laneOff,
      z: p.y + nz * laneOff,
      yaw: Math.atan2(-t.x, -t.y),
    };
  }

  public dispose(): void {
    for (const key of [...this.loaded.keys()]) this.unloadChunk(key);
  }
}
