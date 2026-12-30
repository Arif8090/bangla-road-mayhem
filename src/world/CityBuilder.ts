import * as THREE from 'three';
import { CollisionBox } from '../types';
import {
  BLOCK_SIZE,
  GRID_INDICES,
  ROAD_COORDS,
  ROAD_WIDTH,
  SIDEWALK_WIDTH,
  WORLD_HALF_EXTENT,
  FLYOVER_START_Z,
  FLYOVER_END_Z,
  FLYOVER_X,
  FLYOVER_HEIGHT,
} from '../config/districts';
import { ProceduralTextures } from './ProceduralTextures';
import { CHARGER_LOCATIONS } from './RoadSystem';

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface BuiltCity {
  root: THREE.Group;
  blockGroups: Array<{ cx: number; cz: number; group: THREE.Group }>;
  colliders: CollisionBox[];
  signalLights: Array<{ red: THREE.Mesh; yellow: THREE.Mesh; green: THREE.Mesh; axis: 'x' | 'z' }>;
  chargerPads: THREE.Mesh[];
  waterMesh: THREE.Mesh;
  roadMat: THREE.MeshStandardMaterial;
}

export function buildDhakaCity(tex: ProceduralTextures): BuiltCity {
  const root = new THREE.Group();
  const blockGroups: Array<{ cx: number; cz: number; group: THREE.Group }> = [];
  const colliders: CollisionBox[] = [];
  const signalLights: BuiltCity['signalLights'] = [];
  const chargerPads: THREE.Mesh[] = [];

  // Shared materials
  const roadMat = new THREE.MeshStandardMaterial({
    map: tex.roadAsphalt,
    roughnessMap: tex.roadRoughness,
    roughness: 0.88,
    metalness: 0.06,
  });
  const intersectionMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e41,
    roughness: 0.9,
    metalness: 0.05,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: tex.sidewalkBrick,
    roughness: 0.92,
  });
  const curbMat = new THREE.MeshStandardMaterial({
    map: tex.curbStripe,
    roughness: 0.85,
  });
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x5c644c, roughness: 1.0 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x565a5e, roughness: 0.8, metalness: 0.3 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x16181a, transparent: true, opacity: 0.82 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a402c, roughness: 0.95 });
  const leafMat1 = new THREE.MeshStandardMaterial({ color: 0x2f6b36, roughness: 0.9 });
  const leafMat2 = new THREE.MeshStandardMaterial({ color: 0x41853e, roughness: 0.9 });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb4b1a9, roughness: 0.9 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x2c3035, roughness: 0.6, metalness: 0.5 });

  // Vast base ground plane
  const baseGround = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_HALF_EXTENT * 2.8, WORLD_HALF_EXTENT * 2.8), groundMat);
  baseGround.rotation.x = -Math.PI / 2;
  baseGround.position.y = -0.06;
  baseGround.receiveShadow = true;
  root.add(baseGround);

  // Build road network (vertical + horizontal avenues)
  const fullLen = WORLD_HALF_EXTENT * 2 + 20;
  const vRoadTex = tex.roadAsphalt.clone();
  vRoadTex.needsUpdate = true;
  vRoadTex.repeat.set(1, 34);
  const vRoadMat = roadMat.clone();
  vRoadMat.map = vRoadTex;

  const hRoadTex = tex.roadAsphalt.clone();
  hRoadTex.needsUpdate = true;
  hRoadTex.repeat.set(1, 34);
  const hRoadMat = roadMat.clone();
  hRoadMat.map = hRoadTex;

  for (const rx of ROAD_COORDS) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, fullLen), vRoadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(rx, 0.01, 0);
    road.receiveShadow = true;
    root.add(road);
  }
  for (const rz of ROAD_COORDS) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, fullLen), hRoadMat);
    road.rotation.x = -Math.PI / 2;
    road.rotation.z = Math.PI / 2;
    road.position.set(0, 0.012, rz);
    road.receiveShadow = true;
    root.add(road);
  }

  // Intersections & zebra crossings + traffic signals
  const stripeMat = new THREE.MeshBasicMaterial({ color: 0xeee9da });
  for (const ix of ROAD_COORDS) {
    for (const iz of ROAD_COORDS) {
      const box = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH + 0.6, ROAD_WIDTH + 0.6), intersectionMat);
      box.rotation.x = -Math.PI / 2;
      box.position.set(ix, 0.02, iz);
      box.receiveShadow = true;
      root.add(box);

      // Zebra crosswalk stripes on all 4 sides
      for (let s = -5.2; s <= 5.2; s += 2.6) {
        const z1 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 3.0), stripeMat);
        z1.rotation.x = -Math.PI / 2;
        z1.position.set(ix + s, 0.026, iz + ROAD_WIDTH / 2 + 1.8);
        root.add(z1);

        const z2 = z1.clone();
        z2.position.set(ix + s, 0.026, iz - ROAD_WIDTH / 2 - 1.8);
        root.add(z2);

        const z3 = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.1), stripeMat);
        z3.rotation.x = -Math.PI / 2;
        z3.position.set(ix + ROAD_WIDTH / 2 + 1.8, 0.026, iz + s);
        root.add(z3);

        const z4 = z3.clone();
        z4.position.set(ix - ROAD_WIDTH / 2 - 1.8, 0.026, iz + s);
        root.add(z4);
      }

      // Traffic lights on major intersections
      if (Math.abs(ix) <= 120 && Math.abs(iz) <= 120) {
        const sigX = ix + ROAD_WIDTH / 2 + 1.5;
        const sigZ = iz + ROAD_WIDTH / 2 + 1.5;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 6), darkMetalMat);
        pole.position.set(sigX, 3.1, sigZ);
        root.add(pole);

        const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.5, 0.42), darkMetalMat);
        head.position.set(sigX, 5.5, sigZ);
        root.add(head);

        const red = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2b2b }));
        const yellow = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0x3a3200 }));
        const green = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0x0a3a1a }));
        red.position.set(sigX, 5.95, sigZ + 0.18);
        yellow.position.set(sigX, 5.5, sigZ + 0.18);
        green.position.set(sigX, 5.05, sigZ + 0.18);
        root.add(red, yellow, green);
        signalLights.push({ red, yellow, green, axis: 'z' });
      }
    }
  }

  // Build Hatirjheel Riverside Lake along the far east edge (X > 260)
  const waterMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(110, WORLD_HALF_EXTENT * 2.2),
    new THREE.MeshStandardMaterial({
      map: tex.waterTex,
      roughness: 0.16,
      metalness: 0.35,
    }),
  );
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(316, -0.25, 0);
  root.add(waterMesh);

  // Riverside embankment promenade wall
  const seawall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, WORLD_HALF_EXTENT * 2.1), concreteMat);
  seawall.position.set(259, 0.5, 0);
  root.add(seawall);
  colliders.push({ minX: 258.4, maxX: 259.6, minZ: -WORLD_HALF_EXTENT, maxZ: WORLD_HALF_EXTENT, minY: 0, maxY: 1.5, kind: 'barrier' });

  // Build Elevated Farmgate Flyover along X = 0, Z in [-270, -90]
  const flyGroup = new THREE.Group();
  const segCount = 24;
  const totalLen = FLYOVER_START_Z - FLYOVER_END_Z;
  const segLen = totalLen / segCount;
  const rampLen = 44;
  for (let i = 0; i < segCount; i++) {
    const z0 = FLYOVER_START_Z - i * segLen;
    const z1 = z0 - segLen;
    const getH = (z: number) => {
      if (z > FLYOVER_START_Z - rampLen) {
        const t = (FLYOVER_START_Z - z) / rampLen;
        return FLYOVER_HEIGHT * t * t * (3 - 2 * t);
      }
      if (z < FLYOVER_END_Z + rampLen) {
        const t = (z - FLYOVER_END_Z) / rampLen;
        return FLYOVER_HEIGHT * t * t * (3 - 2 * t);
      }
      return FLYOVER_HEIGHT;
    };
    const y0 = getH(z0);
    const y1 = getH(z1);
    const dy = y1 - y0;
    const slopeLen = Math.hypot(segLen, dy);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.55, slopeLen + 0.12), concreteMat);
    deck.position.set(FLYOVER_X, (y0 + y1) / 2 - 0.27, (z0 + z1) / 2);
    deck.rotation.x = Math.atan2(dy, segLen);
    deck.receiveShadow = true;
    deck.castShadow = true;
    flyGroup.add(deck);

    // Asphalt strip on top
    const topStrip = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.08, slopeLen + 0.1), intersectionMat);
    topStrip.position.set(FLYOVER_X, (y0 + y1) / 2 + 0.02, (z0 + z1) / 2);
    topStrip.rotation.x = Math.atan2(dy, segLen);
    flyGroup.add(topStrip);

    // Side concrete guardrails
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.95, slopeLen + 0.1), curbMat);
      rail.position.set(FLYOVER_X + side * 4.35, (y0 + y1) / 2 + 0.45, (z0 + z1) / 2);
      rail.rotation.x = Math.atan2(dy, segLen);
      flyGroup.add(rail);
    }

    // Support piers in elevated section
    if (i % 4 === 2 && (y0 + y1) / 2 > 3.2) {
      const h = (y0 + y1) / 2;
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, h, 8), concreteMat);
      pier.position.set(FLYOVER_X, h / 2, (z0 + z1) / 2);
      pier.castShadow = true;
      flyGroup.add(pier);
    }
  }
  root.add(flyGroup);

  // Build City Blocks between roads (buildings, shops, tea stalls, poles, overhead wires, trees, billboards)
  const blockCenters: number[] = [];
  for (let i = 0; i < GRID_INDICES.length - 1; i++) {
    blockCenters.push((ROAD_COORDS[i] + ROAD_COORDS[i + 1]) / 2);
  }
  // Also outer skirt blocks for skyline immersion
  const outerCenters = [-300, ...blockCenters, 300];
  const innerSpan = BLOCK_SIZE - ROAD_WIDTH; // 104m between road edges

  for (const bx of outerCenters) {
    for (const bz of outerCenters) {
      // Skip Hatirjheel lake side
      if (bx >= 280) continue;

      const rng = seededRand(Math.round((bx + 500) * 131 + (bz + 500) * 977));
      const group = new THREE.Group();
      const isOuter = Math.abs(bx) >= 280 || Math.abs(bz) >= 280;
      const usableW = isOuter ? 78 : innerSpan;
      const usableD = isOuter ? 78 : innerSpan;

      // Sidewalk platform + black/yellow curb for inner city blocks
      if (!isOuter) {
        const sw = new THREE.Mesh(new THREE.BoxGeometry(usableW, 0.22, usableD), sidewalkMat);
        sw.position.set(bx, 0.11, bz);
        sw.receiveShadow = true;
        group.add(sw);

        const curbBorder = new THREE.Mesh(new THREE.BoxGeometry(usableW + 0.3, 0.2, usableD + 0.3), curbMat);
        curbBorder.position.set(bx, 0.09, bz);
        group.add(curbBorder);
      }

      // Buildings arranged around the perimeter of each block facing the road
      const pad = SIDEWALK_WIDTH + 6;
      const positions: Array<{ x: number; z: number; rotY: number; w: number; d: number }> = [
        // North side
        { x: bx - 28, z: bz - usableD / 2 + pad + 4, rotY: 0, w: 22, d: 18 },
        { x: bx, z: bz - usableD / 2 + pad + 4, rotY: 0, w: 24, d: 18 },
        { x: bx + 28, z: bz - usableD / 2 + pad + 4, rotY: 0, w: 22, d: 18 },
        // South side
        { x: bx - 28, z: bz + usableD / 2 - pad - 4, rotY: Math.PI, w: 22, d: 18 },
        { x: bx, z: bz + usableD / 2 - pad - 4, rotY: Math.PI, w: 24, d: 18 },
        { x: bx + 28, z: bz + usableD / 2 - pad - 4, rotY: Math.PI, w: 22, d: 18 },
        // West side
        { x: bx - usableW / 2 + pad + 4, z: bz, rotY: -Math.PI / 2, w: 28, d: 18 },
        // East side
        { x: bx + usableW / 2 - pad - 4, z: bz, rotY: Math.PI / 2, w: 28, d: 18 },
      ];

      for (let i = 0; i < positions.length; i++) {
        if (isOuter && i % 2 === 1) continue;
        const p = positions[i];
        const h = isOuter ? 16 + rng() * 24 : 10 + rng() * 22;
        const bw = p.w * (0.86 + rng() * 0.14);
        const bd = p.d * (0.82 + rng() * 0.18);
        const fTex = tex.facadeTextures[Math.floor(rng() * tex.facadeTextures.length)];
        const wallMat = new THREE.MeshStandardMaterial({ map: fTex, roughness: 0.85, metalness: 0.04 });
        const roofMat = new THREE.MeshStandardMaterial({ color: 0x7c766d, roughness: 0.95 });

        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(bw, h, bd),
          [wallMat, wallMat, roofMat, roofMat, wallMat, wallMat],
        );
        mesh.position.set(p.x, h / 2, p.z);
        mesh.rotation.y = p.rotY;
        mesh.castShadow = !isOuter && i % 2 === 0;
        mesh.receiveShadow = true;
        group.add(mesh);

        // Register solid collider (axis aligned)
        const halfX = p.rotY === 0 || p.rotY === Math.PI ? bw / 2 : bd / 2;
        const halfZ = p.rotY === 0 || p.rotY === Math.PI ? bd / 2 : bw / 2;
        colliders.push({
          minX: p.x - halfX,
          maxX: p.x + halfX,
          minZ: p.z - halfZ,
          maxZ: p.z + halfZ,
          minY: 0,
          maxY: h,
          kind: 'building',
        });

        // Rooftop blue/black water tank (classic Dhaka skyline detail)
        if (rng() < 0.72) {
          const tankColor = rng() < 0.65 ? 0x162238 : 0x2068a0;
          const tank = new THREE.Mesh(
            new THREE.CylinderGeometry(1.1, 1.1, 1.9, 8),
            new THREE.MeshStandardMaterial({ color: tankColor, roughness: 0.45 }),
          );
          tank.position.set(p.x + (rng() - 0.5) * 6, h + 0.95, p.z + (rng() - 0.5) * 5);
          group.add(tank);
        }

        // Ground-floor Bengali signboard + colorful awning
        if (!isOuter) {
          const sTex = tex.shopSignTextures[Math.floor(rng() * tex.shopSignTextures.length)];
          const signW = Math.min(bw * 0.76, 11);
          const sign = new THREE.Mesh(
            new THREE.PlaneGeometry(signW, 2.2),
            new THREE.MeshBasicMaterial({ map: sTex }),
          );
          const outDist = bd / 2 + 0.14;
          const nx = -Math.sin(p.rotY);
          const nz = -Math.cos(p.rotY);
          sign.position.set(p.x + nx * outDist, 3.6, p.z + nz * outDist);
          sign.rotation.y = p.rotY + Math.PI;
          group.add(sign);

          // Shop awning canopy
          const awningColors = [0xd93838, 0x0f766e, 0x1d4ed8, 0xd97706, 0x9333ea];
          const awning = new THREE.Mesh(
            new THREE.BoxGeometry(signW + 0.6, 0.14, 2.2),
            new THREE.MeshStandardMaterial({ color: awningColors[Math.floor(rng() * awningColors.length)], roughness: 0.85 }),
          );
          awning.position.set(p.x + nx * (outDist + 1.0), 2.55, p.z + nz * (outDist + 1.0));
          awning.rotation.y = p.rotY;
          awning.rotation.x = 0.22;
          group.add(awning);
        }
      }

      // Inner courtyard plaza / park tree cluster
      if (!isOuter) {
        const parkGrass = new THREE.Mesh(
          new THREE.PlaneGeometry(36, 36),
          new THREE.MeshStandardMaterial({ color: 0x456b38, roughness: 1 }),
        );
        parkGrass.rotation.x = -Math.PI / 2;
        parkGrass.position.set(bx, 0.24, bz);
        group.add(parkGrass);

        // Roadside tea stall (টং দোকান) + umbrella on block corner
        const stallX = bx - usableW / 2 + 2.5;
        const stallZ = bz - usableD / 2 + 12;
        const stallBody = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 2.1, 3.8),
          new THREE.MeshStandardMaterial({ color: 0x0d9488, roughness: 0.85 }),
        );
        stallBody.position.set(stallX, 1.25, stallZ);
        stallBody.castShadow = true;
        group.add(stallBody);
        const stallRoof = new THREE.Mesh(
          new THREE.BoxGeometry(3.5, 0.16, 4.6),
          new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.7 }),
        );
        stallRoof.position.set(stallX, 2.4, stallZ);
        group.add(stallRoof);
        colliders.push({
          minX: stallX - 1.35,
          maxX: stallX + 1.35,
          minZ: stallZ - 1.95,
          maxZ: stallZ + 1.95,
          minY: 0,
          maxY: 2.5,
          kind: 'stall',
        });

        // Electric poles + dense overhead cables along block edges
        const poleCoords: Array<[number, number]> = [];
        for (const offset of [-38, -12, 14, 38]) {
          poleCoords.push([bx - usableW / 2 + 0.9, bz + offset]);
          poleCoords.push([bx + usableW / 2 - 0.9, bz + offset]);
        }
        for (let k = 0; k < poleCoords.length; k++) {
          const [px, pz] = poleCoords[k];
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 7.6, 6), poleMat);
          pole.position.set(px, 3.8, pz);
          group.add(pole);

          // Crossbar
          const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.12), darkMetalMat);
          arm.position.set(px, 6.8, pz);
          group.add(arm);

          // Streetlamp arm & bulb every other pole
          if (k % 2 === 0) {
            const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.08, 0.08), darkMetalMat);
            const sideDir = px < bx ? -1 : 1;
            lampArm.position.set(px + sideDir * 0.9, 7.3, pz);
            group.add(lampArm);
            const bulb = new THREE.Mesh(
              new THREE.SphereGeometry(0.18, 6, 6),
              new THREE.MeshBasicMaterial({ color: 0xfff3c4 }),
            );
            bulb.position.set(px + sideDir * 1.7, 7.2, pz);
            group.add(bulb);
          }

          // Connect sagging black overhead wires along the road
          if (k + 2 < poleCoords.length && Math.abs(poleCoords[k + 2][0] - px) < 0.5) {
            const [nx, nz] = poleCoords[k + 2];
            for (const wireOff of [-0.45, 0, 0.45]) {
              const pts: THREE.Vector3[] = [];
              for (let s = 0; s <= 6; s++) {
                const t = s / 6;
                const sag = Math.sin(t * Math.PI) * (0.65 + (wireOff === 0 ? 0.25 : 0));
                pts.push(new THREE.Vector3(px + wireOff, 6.8 - sag, pz + (nz - pz) * t));
              }
              const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
              group.add(line);
            }
          }
        }

        // Cross-street sagging wires (signature Dhaka skyline detail!)
        for (const zWire of [bz - 25, bz + 25]) {
          for (const dy of [0, 0.35]) {
            const pts: THREE.Vector3[] = [];
            const x0 = bx - usableW / 2 - ROAD_WIDTH - 0.8;
            const x1 = bx - usableW / 2 + 0.8;
            for (let s = 0; s <= 6; s++) {
              const t = s / 6;
              pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, 6.9 - dy - Math.sin(t * Math.PI) * 0.72, zWire));
            }
            group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
          }
        }

        // Roadside rain trees / banyan trees
        for (let t = 0; t < 4; t++) {
          const tx = bx + (t % 2 === 0 ? -usableW / 2 + 2.2 : usableW / 2 - 2.2);
          const tz = bz + (t < 2 ? -24 : 26);
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.8, 7), trunkMat);
          trunk.position.set(tx, 1.9, tz);
          group.add(trunk);

          const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.8, 0), leafMat1);
          c1.position.set(tx, 4.9, tz);
          c1.scale.set(1.2, 0.85, 1.2);
          group.add(c1);

          const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.0, 0), leafMat2);
          c2.position.set(tx + 1.0, 5.7, tz - 0.6);
          group.add(c2);
        }

        // Tall roadside billboard
        if (rng() < 0.7) {
          const bTex = tex.billboardTextures[Math.floor(rng() * tex.billboardTextures.length)];
          const bX = bx + usableW / 2 - 3;
          const bZ = bz - usableD / 2 + 6;
          const bPole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 8.2, 6), darkMetalMat);
          bPole.position.set(bX, 4.1, bZ);
          group.add(bPole);
          const board = new THREE.Mesh(
            new THREE.BoxGeometry(9.6, 4.2, 0.35),
            new THREE.MeshBasicMaterial({ map: bTex }),
          );
          board.position.set(bX, 8.4, bZ);
          board.rotation.y = Math.PI / 4;
          group.add(board);
        }
      }

      root.add(group);
      blockGroups.push({ cx: bx, cz: bz, group });
    }
  }

  // EV Battery Charging Stations with glowing green neon arches
  const chgGlowMat = new THREE.MeshBasicMaterial({ color: 0x3dff95 });
  const chgBodyMat = new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.4, metalness: 0.3 });
  for (const c of CHARGER_LOCATIONS) {
    const cg = new THREE.Group();
    cg.position.set(c.x, 0, c.z);

    // Glowing floor pad
    const pad = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.8, 28),
      new THREE.MeshBasicMaterial({ color: 0x3dff95, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.08;
    cg.add(pad);
    chargerPads.push(pad);

    // Archway pillars
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.6, 0.45), chgBodyMat);
    p1.position.set(-2.6, 2.3, 0);
    const p2 = p1.clone();
    p2.position.set(2.6, 2.3, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.85, 0.7), chgBodyMat);
    top.position.set(0, 4.6, 0);
    const neonStrip = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.22, 0.8), chgGlowMat);
    neonStrip.position.set(0, 4.2, 0);

    // Floating lightning sign
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 64;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = '#064e3b';
    sctx.fillRect(0, 0, 256, 64);
    sctx.fillStyle = '#5dff9b';
    sctx.font = 'bold 28px "Anek Bangla", sans-serif';
    sctx.textAlign = 'center';
    sctx.textBaseline = 'middle';
    sctx.fillText('⚡ চার্জিং পয়েন্ট', 128, 32);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    signMesh.position.set(0, 5.4, 0);

    cg.add(p1, p2, top, neonStrip, signMesh);
    root.add(cg);
  }

  // City boundary glowing barrier walls (subtle soft stop)
  const edgeLimit = WORLD_HALF_EXTENT - 4;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x3f4347, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const bw1 = new THREE.Mesh(new THREE.BoxGeometry(WORLD_HALF_EXTENT * 2, 1.6, 1.2), wallMat);
    bw1.position.set(0, 0.8, side * edgeLimit);
    root.add(bw1);
    const bw2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.6, WORLD_HALF_EXTENT * 2), wallMat);
    bw2.position.set(side * edgeLimit, 0.8, 0);
    root.add(bw2);
  }

  return { root, blockGroups, colliders, signalLights, chargerPads, waterMesh, roadMat };
}
