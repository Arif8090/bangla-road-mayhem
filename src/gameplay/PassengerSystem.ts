import * as THREE from 'three';
import { PassengerTripSnapshot, PedestrianKind, WeatherMode } from '../types';
import { buildPedestrianMesh, PedestrianParts } from '../pedestrians/PedestrianManager';
import { RoadGraph } from '../geo/RoadGraph';
import { latLonToWorld } from '../geo/GeoCoordinates';
import { GEO_AREAS } from '../geo/GeoWorldManager';
import { DISTRICTS, ROAD_COORDS, ROAD_WIDTH } from '../config/districts';

import { PASSENGER_SEATS, MAX_PASSENGERS, fareForTrip, makeTransactionId } from '../config/economy';

export { FARE_BASE, FARE_PER_KM, FARE_MIN, fareForDistance } from '../config/economy';

export type PassengerTripStatus = 'WAITING' | 'BOARDING' | 'ONBOARD' | 'COMPLETED' | 'CANCELLED';

export interface PassengerTrip {
  passengerId: string;
  seatIndex: number;
  pickupNameBn: string;
  destX: number;
  destZ: number;
  destNameBn: string;
  fare: number;
  distanceM: number;
  transactionId: string;
  status: PassengerTripStatus;
}

export interface PassengerCallbacks {
  onDialogue: (text: string) => void;
  onAccepted: (trip: PassengerTrip) => void;
  onTripComplete: (trip: PassengerTrip) => void;
}

type ActorState = 'waiting' | 'noticing' | 'waving' | 'boarding' | 'seated' | 'alighting';

interface Actor {
  id: number;
  kind: PedestrianKind;
  parts: PedestrianParts;
  state: ActorState;
  waitX: number;
  waitZ: number;
  faceYaw: number;
  idleMode: 'stand' | 'talk' | 'phone';
  idleTimer: number;
  phase: number;
  sprite: THREE.Sprite;
  declineUntil: number;
  greeted: boolean;
  boardAnchorX: number;
  boardAnchorZ: number;
  abortReturned: boolean;
  trip: PassengerTrip | null;
  seatIndex: number | null;
  saidCareful: boolean;
  saidStop: boolean;
  alightX: number;
  alightZ: number;
  paid: boolean;
}

const WAITING_KINDS: Array<{ kind: PedestrianKind; w: number }> = [
  { kind: 'man', w: 0.3 }, { kind: 'woman', w: 0.25 }, { kind: 'office', w: 0.18 },
  { kind: 'student', w: 0.15 }, { kind: 'elderly', w: 0.12 },
];

let waveTexture: THREE.CanvasTexture | null = null;
function getWaveTexture(): THREE.CanvasTexture {
  if (waveTexture) return waveTexture;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.font = '64px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('🙋', 48, 52);
  waveTexture = new THREE.CanvasTexture(c);
  waveTexture.colorSpace = THREE.SRGBColorSpace;
  return waveTexture;
}

const BOARDING_LINES = [
  'ভাই, যাবেন?',
  'ভাই, একটু সামনে যাবেন?',
  'এই অটোতে যাওয়া যাবে?',
];
const ONBOARD_LINES = ['ভাই, সাবধানে চালান।', 'আস্তে চালান ভাই, তাড়াহুড়া নেই।'];

export class PassengerSystem {
  private scene: THREE.Scene;
  private bodyPivot: THREE.Group;
  private cb: PassengerCallbacks;
  private actors: Actor[] = [];
  private nextId = 1;
  private graph: RoadGraph | null = null;
  private pois: Array<{ name: string; kind: string; x: number; z: number }> = [];
  private weather: WeatherMode = 'sunny';
  private spawnTimer = 0;
  private tmpPos = new THREE.Vector2();
  private tmpTan = new THREE.Vector2();

  constructor(scene: THREE.Scene, bodyPivot: THREE.Group, cb: PassengerCallbacks) {
    this.scene = scene;
    this.bodyPivot = bodyPivot;
    this.cb = cb;
  }

  public setGeo(graph: RoadGraph | null, pois: Array<{ name: string; kind: string; x: number; z: number }> = []): void {
    this.graph = graph;
    this.pois = pois;
  }

  public setWeatherMode(w: WeatherMode): void {
    this.weather = w;
  }

  private get maxWaiting(): number {
    return this.weather === 'rain' ? 2 : this.weather === 'evening' ? 6 : 4;
  }

  public activeTrip(): PassengerTrip | null {
    return this.activeTrips()[0] ?? null;
  }

  /** All in-progress trips (boarding + seated), ordered by seat index. */
  public activeTrips(): PassengerTrip[] {
    return this.actors
      .filter((a) => (a.state === 'seated' || a.state === 'boarding') && a.trip)
      .sort((a, b) => (a.seatIndex ?? 99) - (b.seatIndex ?? 99))
      .map((a) => a.trip!);
  }

  public occupancy(): { onboard: number; freeSeats: number[]; taken: boolean[] } {
    const taken = [false, false, false];
    let onboard = 0;
    for (const a of this.actors) {
      if ((a.state === 'seated' || a.state === 'boarding') && a.seatIndex !== null) {
        taken[a.seatIndex - 1] = true;
      }
      if (a.state === 'seated') onboard++;
    }
    const freeSeats: number[] = [];
    taken.forEach((t, i) => {
      if (!t) freeSeats.push(i + 1);
    });
    return { onboard, freeSeats, taken };
  }

  private lowestFreeSeat(): number | null {
    const { freeSeats } = this.occupancy();
    return freeSeats.length > 0 ? freeSeats[0] : null;
  }

  private pickupLabel(actor: Actor): string {
    let bestName = '';
    let bestDist = 450;
    for (const poi of this.pois) {
      if (!poi.name) continue;
      const d = Math.hypot(poi.x - actor.waitX, poi.z - actor.waitZ);
      if (d < bestDist) {
        bestDist = d;
        bestName = poi.name;
      }
    }
    if (bestName) return bestName;
    if (this.graph) {
      const hit = this.graph.nearestEdge(actor.waitX, actor.waitZ, 160);
      if (hit?.edge.name) return hit.edge.name;
    }
    // Grid city: nearest district stand.
    let bestDistrict = DISTRICTS[0];
    let bd = Infinity;
    for (const d of DISTRICTS) {
      const dd = Math.hypot(d.spawnX - actor.waitX, d.spawnZ - actor.waitZ);
      if (dd < bd) {
        bd = dd;
        bestDistrict = d;
      }
    }
    return bestDistrict.nameBn;
  }

  public reset(playerPos: THREE.Vector3): void {
    this.clearAll();
    for (let i = 0; i < this.maxWaiting; i++) this.spawnWaiting(playerPos);
  }

  public clearAll(): void {
    for (const a of this.actors) this.disposeActor(a);
    this.actors = [];
  }

  private disposeActor(a: Actor): void {
    if (a.parts.mesh.parent === this.bodyPivot) this.bodyPivot.remove(a.parts.mesh);
    else this.scene.remove(a.parts.mesh);
    a.parts.mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      } else if (obj instanceof THREE.Sprite) {
        // shared sprite texture/material kept
        obj.material.dispose();
      }
    });
  }

  private pickKind(): PedestrianKind {
    let roll = Math.random();
    for (const e of WAITING_KINDS) {
      roll -= e.w;
      if (roll <= 0) return e.kind;
    }
    return 'man';
  }

  private makeSprite(): THREE.Sprite {
    const mat = new THREE.SpriteMaterial({ map: getWaveTexture(), transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.85, 0.85, 1);
    sprite.position.set(0, 2.25, 0);
    sprite.visible = false;
    sprite.userData.shared = true;
    return sprite;
  }

  private spawnWaiting(playerPos: THREE.Vector3): boolean {
    const kind = this.pickKind();
    const parts = buildPedestrianMesh(kind);
    const sprite = this.makeSprite();
    parts.mesh.add(sprite);

    let wx = 0, wz = 0, faceYaw = 0;
    let placed = false;
    if (this.graph) {
      for (let attempt = 0; attempt < 12 && !placed; attempt++) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 45 + Math.random() * 110;
        const px = playerPos.x + Math.cos(angle) * dist;
        const pz = playerPos.z + Math.sin(angle) * dist;
        const hit = this.graph.nearestEdge(px, pz, 150);
        if (!hit || hit.dist > 22 || hit.edge.tunnel || hit.edge.bridge) continue;
        const dirSign: 1 | -1 = hit.edge.ow < 0 ? -1 : 1;
        const shape = this.graph.directedShape(hit.edge.id, dirSign);
        const s = 5 + Math.random() * Math.max(6, shape.len - 12);
        this.graph.pointAt(hit.edge.id, dirSign, s, this.tmpPos, this.tmpTan);
        const side = Math.random() < 0.5 ? -1 : 1;
        const nx = this.tmpTan.y, nz = -this.tmpTan.x;
        wx = this.tmpPos.x + nx * side * (hit.edge.w / 2 + 1.35);
        wz = this.tmpPos.y + nz * side * (hit.edge.w / 2 + 1.35);
        faceYaw = Math.atan2(-nx * side, -nz * side);
        placed = true;
      }
    }
    if (!placed) {
      // Grid city fallback: sidewalk beside the nearest vertical grid road.
      const roadX = ROAD_COORDS.reduce((a, b) => (Math.abs(a - playerPos.x) < Math.abs(b - playerPos.x) ? a : b));
      const side = Math.random() < 0.5 ? -1 : 1;
      wx = roadX + side * (ROAD_WIDTH / 2 + 1.6);
      wz = playerPos.z + (Math.random() < 0.6 ? -1 : 1) * (45 + Math.random() * 100);
      faceYaw = Math.atan2(-side, 0);
    }

    parts.mesh.position.set(wx, 0.15, wz);
    parts.mesh.rotation.y = faceYaw;
    this.scene.add(parts.mesh);
    this.actors.push({
      id: this.nextId++, kind, parts, state: 'waiting',
      waitX: wx, waitZ: wz, faceYaw,
      idleMode: 'stand', idleTimer: 2 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
      sprite,
      declineUntil: 0, greeted: false,
      boardAnchorX: 0, boardAnchorZ: 0, abortReturned: false,
      trip: null, seatIndex: null, saidCareful: false, saidStop: false,
      alightX: 0, alightZ: 0, paid: false,
    });
    return true;
  }

  /** Nearest passenger currently waving for a ride (within pickup radius). */
  public nearestOffer(playerPos: THREE.Vector3, elapsed: number): { actorId: number; distance: number } | null {
    let best: Actor | null = null;
    let bestDist = Infinity;
    for (const a of this.actors) {
      if (a.state !== 'waving') continue;
      if (elapsed < a.declineUntil) continue;
      const d = Math.hypot(a.parts.mesh.position.x - playerPos.x, a.parts.mesh.position.z - playerPos.z);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    if (best && bestDist < 5.4) return { actorId: best.id, distance: bestDist };
    return null;
  }

  public declineOffer(actorId: number, elapsed: number): void {
    const a = this.actors.find((x) => x.id === actorId);
    if (!a) return;
    a.declineUntil = elapsed + 25;
    a.greeted = false;
  }

  private generateDestination(actor: Actor, playerPos: THREE.Vector3): PassengerTrip | null {
    if (this.graph) {
      const candidates: Array<{ x: number; z: number; nameBn: string; factor: number }> = [];
      for (const area of GEO_AREAS) {
        const p = latLonToWorld(area.lat, area.lon);
        candidates.push({ x: p.x, z: p.z, nameBn: area.nameBn, factor: 1.05 });
      }
      for (const poi of this.pois) {
        if (!poi.name) continue;
        const factor = /market|shop|commercial|mall|bazaar/i.test(poi.kind) ? 1.15 : 1;
        candidates.push({ x: poi.x, z: poi.z, nameBn: poi.name, factor });
      }
      // Shuffle candidates.
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      const fromNode = this.graph.nearestNode(playerPos.x, playerPos.z, 400);
      if (!fromNode) return null;
      for (const cand of candidates.slice(0, 14)) {
        const destNode = this.graph.nearestNode(cand.x, cand.z, 600);
        if (!destNode || destNode.id === fromNode.id) continue;
        const route = this.graph.route(fromNode.id, destNode.id);
        if (!route) continue;
        if (route.distanceM < 450 || route.distanceM > 3000) continue;
        const zoneFare = fareForTrip(cand.nameBn, route.distanceM, cand.factor);
        return {
          passengerId: `pax_${actor.id}`,
          seatIndex: 0, // assigned by acceptOffer
          pickupNameBn: this.pickupLabel(actor),
          destX: destNode.x,
          destZ: destNode.z,
          destNameBn: cand.nameBn,
          fare: zoneFare,
          distanceM: route.distanceM,
          transactionId: makeTransactionId('fare'),
          status: 'BOARDING',
        };
      }
      return null;
    }
    // Grid city destinations: district stands.
    const options = DISTRICTS.filter((d) => Math.hypot(d.spawnX - playerPos.x, d.spawnZ - playerPos.z) > 180);
    if (options.length === 0) return null;
    const dest = options[Math.floor(Math.random() * options.length)];
    const dist = Math.hypot(dest.spawnX - playerPos.x, dest.spawnZ - playerPos.z);
    return {
      passengerId: `pax_${actor.id}`,
      seatIndex: 0,
      pickupNameBn: this.pickupLabel(actor),
      destX: dest.spawnX,
      destZ: dest.spawnZ,
      destNameBn: dest.nameBn,
      fare: fareForTrip(dest.nameBn, dist, 1),
      distanceM: dist,
      transactionId: makeTransactionId('fare'),
      status: 'BOARDING',
    };
  }

  public acceptOffer(actorId: number, playerPos: THREE.Vector3): PassengerTrip | null {
    const seat = this.lowestFreeSeat();
    if (seat === null) return null; // full — Game shows the "সিট ভর্তি" message
    const a = this.actors.find((x) => x.id === actorId) ?? this.actors.find((x) => x.state === 'waving');
    if (!a) return null;
    const trip = this.generateDestination(a, playerPos);
    if (!trip) return null;
    trip.seatIndex = seat;
    a.trip = trip;
    a.seatIndex = seat;
    a.state = 'boarding';
    a.boardAnchorX = playerPos.x;
    a.boardAnchorZ = playerPos.z;
    a.abortReturned = false;
    a.sprite.visible = false;
    this.cb.onDialogue(BOARDING_LINES[Math.floor(Math.random() * BOARDING_LINES.length)]);
    this.cb.onAccepted(trip);
    return trip;
  }

  private seatPassenger(a: Actor): void {
    a.state = 'seated';
    if (a.trip) a.trip.status = 'ONBOARD';
    a.sprite.visible = false;
    this.bodyPivot.attach(a.parts.mesh);
    // Assigned rear seat (PASSENGER_SEATS config): hips on the cushion,
    // head in the rear opening so the passenger reads clearly from behind.
    const seat = PASSENGER_SEATS[(a.seatIndex ?? 2) - 1] ?? PASSENGER_SEATS[1];
    a.parts.mesh.position.copy(seat.local);
    a.parts.mesh.rotation.set(0, Math.PI, 0);
    a.parts.leftLeg.rotation.x = -1.2;
    a.parts.rightLeg.rotation.x = -1.2;
    a.parts.leftArm.rotation.x = -0.45;
    a.parts.rightArm.rotation.x = -0.45;
    a.parts.leftArm.rotation.z = 0;
    a.parts.rightArm.rotation.z = 0;
    a.parts.head.rotation.set(0, 0, 0);
  }

  private startAlighting(a: Actor, playerPos: THREE.Vector3): void {
    a.state = 'alighting';
    a.seatIndex = null; // seat becomes available as soon as they stand up
    if (a.trip) a.trip.status = 'COMPLETED';
    a.parts.leftLeg.rotation.x = 0;
    a.parts.rightLeg.rotation.x = 0;
    this.scene.attach(a.parts.mesh);
    // Walk target: roadside point near the destination.
    if (this.graph) {
      const hit = this.graph.nearestEdge(a.trip!.destX, a.trip!.destZ, 160);
      if (hit) {
        const dirSign: 1 | -1 = hit.edge.ow < 0 ? -1 : 1;
        const shape = this.graph.directedShape(hit.edge.id, dirSign);
        const s = dirSign === 1 ? hit.sAlongShape : shape.len - hit.sAlongShape;
        this.graph.pointAt(hit.edge.id, dirSign, THREE.MathUtils.clamp(s, 2, Math.max(3, shape.len - 2)), this.tmpPos, this.tmpTan);
        const side = 1;
        const nx = this.tmpTan.y, nz = -this.tmpTan.x;
        a.alightX = this.tmpPos.x + nx * side * (hit.edge.w / 2 + 1.5);
        a.alightZ = this.tmpPos.y + nz * side * (hit.edge.w / 2 + 1.5);
      } else {
        a.alightX = a.trip!.destX + 2.5;
        a.alightZ = a.trip!.destZ;
      }
    } else {
      a.alightX = a.trip!.destX + 3;
      a.alightZ = a.trip!.destZ + 1;
    }
    void playerPos;
    if (!a.paid && a.trip) {
      a.paid = true;
      this.cb.onDialogue(`ভাই, ভাড়া ৳${a.trip.fare} — এইখানে নামিয়ে দিন।`);
      this.cb.onTripComplete(a.trip);
    }
  }

  public restoreTrip(snapshot: PassengerTripSnapshot, playerPos: THREE.Vector3, yaw: number): void {
    this.restoreTrips([snapshot], playerPos, yaw);
  }

  public restoreTrips(snapshots: PassengerTripSnapshot[], playerPos: THREE.Vector3, yaw: number): void {
    this.clearAll();
    for (const snapshot of snapshots.slice(0, MAX_PASSENGERS)) {
      const trip: PassengerTrip = {
        passengerId: snapshot.passengerId || `pax_restored_${this.nextId}`,
        seatIndex: snapshot.seatIndex || 1,
        pickupNameBn: snapshot.pickupNameBn || 'রাস্তার পাশে',
        destX: snapshot.destX,
        destZ: snapshot.destZ,
        destNameBn: snapshot.destNameBn,
        fare: snapshot.fare,
        distanceM: snapshot.distanceM || Math.hypot(snapshot.destX - playerPos.x, snapshot.destZ - playerPos.z),
        transactionId: snapshot.transactionId || makeTransactionId('fare'),
        status: 'ONBOARD',
      };
      const kind = this.pickKind();
      const parts = buildPedestrianMesh(kind);
      const sprite = this.makeSprite();
      parts.mesh.add(sprite);
      this.scene.add(parts.mesh);
      const a: Actor = {
        id: this.nextId++, kind, parts, state: 'waiting',
        waitX: playerPos.x, waitZ: playerPos.z, faceYaw: yaw,
        idleMode: 'stand', idleTimer: 3, phase: Math.random() * 2,
        sprite, declineUntil: 0, greeted: true,
        boardAnchorX: playerPos.x, boardAnchorZ: playerPos.z, abortReturned: true,
        trip, seatIndex: trip.seatIndex, saidCareful: false, saidStop: false,
        alightX: 0, alightZ: 0, paid: false,
      };
      this.actors.push(a);
      this.seatPassenger(a);
    }
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, playerYaw: number, playerSpeed: number): void {
    // Maintain waiting-passenger population near the player.
    this.spawnTimer -= dt;
    const waitingCount = this.actors.filter((a) => a.state === 'waiting' || a.state === 'noticing' || a.state === 'waving').length;
    if (waitingCount < this.maxWaiting && this.spawnTimer <= 0) {
      this.spawnTimer = 2.5;
      this.spawnWaiting(playerPos);
    }

    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = -fwdZ;
    const rightZ = fwdX;

    for (let i = this.actors.length - 1; i >= 0; i--) {
      const a = this.actors[i];
      const mesh = a.parts.mesh;
      const distToPlayer = Math.hypot(mesh.position.x - playerPos.x, mesh.position.z - playerPos.z);

      // Despawn stale waiting passengers far away.
      if ((a.state === 'waiting' || a.state === 'noticing') && distToPlayer > 175) {
        this.disposeActor(a);
        this.actors.splice(i, 1);
        continue;
      }
      // Decline expiry when the player has left.
      if (a.declineUntil > 0 && distToPlayer > 38) a.declineUntil = 0;
      if (elapsed > a.declineUntil && a.declineUntil > 0 && a.state === 'waiting') a.greeted = false;

      // Vehicle nearly hits a roadside passenger: they jump aside.
      if ((a.state === 'waiting' || a.state === 'noticing' || a.state === 'waving') && distToPlayer < 1.7 && Math.abs(playerSpeed) > 3.2) {
        const awayX = (mesh.position.x - playerPos.x) / (distToPlayer || 1);
        const awayZ = (mesh.position.z - playerPos.z) / (distToPlayer || 1);
        mesh.position.x += awayX * 2.2;
        mesh.position.z += awayZ * 2.2;
        a.waitX = mesh.position.x;
        a.waitZ = mesh.position.z;
        if (elapsed > a.declineUntil) {
          a.declineUntil = elapsed + 8;
          this.cb.onDialogue('আরে ভাই! দেখে চালান!');
        }
      }

      switch (a.state) {
        case 'waiting': {
          a.sprite.visible = false;
          mesh.rotation.y = a.faceYaw;
          this.animIdle(a, dt, elapsed);
          if (distToPlayer < 27 && elapsed >= a.declineUntil) {
            a.state = 'noticing';
          }
          break;
        }
        case 'noticing': {
          a.sprite.visible = false;
          const targetYaw = Math.atan2(playerPos.x - mesh.position.x, playerPos.z - mesh.position.z);
          mesh.rotation.y += normalizeYawDelta(targetYaw - mesh.rotation.y) * Math.min(1, dt * 6);
          this.animIdle(a, dt, elapsed);
          if (distToPlayer < 20 && elapsed >= a.declineUntil) {
            a.state = 'waving';
            if (!a.greeted) {
              a.greeted = true;
              this.cb.onDialogue(BOARDING_LINES[Math.floor(Math.random() * BOARDING_LINES.length)]);
            }
          } else if (distToPlayer > 34) {
            a.state = 'waiting';
          }
          break;
        }
        case 'waving': {
          a.sprite.visible = true;
          const targetYaw = Math.atan2(playerPos.x - mesh.position.x, playerPos.z - mesh.position.z);
          mesh.rotation.y += normalizeYawDelta(targetYaw - mesh.rotation.y) * Math.min(1, dt * 8);
          // Clearly visible raised-hand wave.
          a.parts.rightArm.rotation.x = -2.65 + Math.sin(elapsed * 9 + a.phase) * 0.32;
          a.parts.rightArm.rotation.z = Math.sin(elapsed * 9 + a.phase) * 0.25;
          a.parts.leftArm.rotation.x = Math.sin(elapsed * 1.4 + a.phase) * 0.06;
          a.parts.leftLeg.rotation.x = 0;
          a.parts.rightLeg.rotation.x = 0;
          if (distToPlayer > 30) {
            a.state = 'noticing';
            a.sprite.visible = false;
          }
          break;
        }
        case 'boarding': {
          // Entry side follows the assigned seat (left seat boards from the left).
          const sideSign = a.seatIndex === 1 ? -1 : 1;
          const doorX = playerPos.x + rightX * 1.55 * sideSign + fwdX * 0.35;
          const doorZ = playerPos.z + rightZ * 1.55 * sideSign + fwdZ * 0.35;
          const movedAway = Math.hypot(playerPos.x - a.boardAnchorX, playerPos.z - a.boardAnchorZ) > 6.5;
          const targetX = movedAway ? a.waitX : doorX;
          const targetZ = movedAway ? a.waitZ : doorZ;
          const dx = targetX - mesh.position.x;
          const dz = targetZ - mesh.position.z;
          const dist = Math.hypot(dx, dz);
          if (movedAway && !a.abortReturned) {
            a.abortReturned = true;
            this.cb.onDialogue('আরে ভাই, দাঁড়ান!');
            if (a.trip) a.trip.status = 'CANCELLED';
            a.trip = null;
            a.seatIndex = null; // free the reserved seat
          }
          if (dist > 0.45) {
            const sp = 2.4 * dt;
            mesh.position.x += (dx / dist) * Math.min(sp, dist);
            mesh.position.z += (dz / dist) * Math.min(sp, dist);
            mesh.rotation.y = Math.atan2(dx, dz);
            a.phase += dt * 11;
            const swing = Math.sin(a.phase) * 0.55;
            a.parts.leftLeg.rotation.x = swing;
            a.parts.rightLeg.rotation.x = -swing;
            a.parts.leftArm.rotation.x = -swing * 0.8;
            a.parts.rightArm.rotation.x = swing * 0.8;
            a.parts.rightArm.rotation.z = 0;
          } else if (movedAway) {
            a.state = 'waiting';
            a.declineUntil = elapsed + 6;
          } else {
            this.seatPassenger(a);
          }
          break;
        }
        case 'seated': {
          a.parts.leftLeg.rotation.x = -1.2;
          a.parts.rightLeg.rotation.x = -1.2;
          mesh.rotation.z = Math.sin(elapsed * 2.2 + a.phase) * 0.035;
          a.parts.head.rotation.y = Math.sin(elapsed * 0.45 + a.phase) * 0.5;
          if (a.trip) {
            const remaining = Math.hypot(a.trip.destX - playerPos.x, a.trip.destZ - playerPos.z);
            if (!a.saidCareful && remaining < 320 && a.trip.distanceM > 600) {
              a.saidCareful = true;
              this.cb.onDialogue(ONBOARD_LINES[Math.floor(Math.random() * ONBOARD_LINES.length)]);
            }
            if (!a.saidStop && remaining < 130) {
              a.saidStop = true;
              this.cb.onDialogue('ভাই, এইখানে নামিয়ে দিন।');
            }
            if (remaining < 13 && Math.abs(playerSpeed) < 8) {
              this.startAlighting(a, playerPos);
            }
          }
          break;
        }
        case 'alighting': {
          const dx = a.alightX - mesh.position.x;
          const dz = a.alightZ - mesh.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.7) {
            const sp = 1.8 * dt;
            mesh.position.x += (dx / dist) * Math.min(sp, dist);
            mesh.position.z += (dz / dist) * Math.min(sp, dist);
            mesh.rotation.y = Math.atan2(dx, dz);
            a.phase += dt * 8.5;
            const swing = Math.sin(a.phase) * 0.5;
            a.parts.leftLeg.rotation.x = swing;
            a.parts.rightLeg.rotation.x = -swing;
            a.parts.leftArm.rotation.x = -swing * 0.75;
            a.parts.rightArm.rotation.x = swing * 0.75;
            a.parts.rightArm.rotation.z = 0;
          } else {
            this.disposeActor(a);
            this.actors.splice(i, 1);
          }
          break;
        }
      }
    }
  }

  private animIdle(a: Actor, dt: number, elapsed: number): void {
    a.idleTimer -= dt;
    if (a.idleTimer <= 0) {
      a.idleTimer = 3 + Math.random() * 6;
      const r = Math.random();
      a.idleMode = r < 0.45 ? 'stand' : r < 0.72 ? 'talk' : 'phone';
    }
    a.parts.leftLeg.rotation.x = 0;
    a.parts.rightLeg.rotation.x = 0;
    if (a.idleMode === 'phone') {
      a.parts.rightArm.rotation.x = -2.1;
      a.parts.rightArm.rotation.z = 0.28;
      a.parts.head.rotation.x = 0.1;
      a.parts.head.rotation.z = 0.12;
    } else if (a.idleMode === 'talk') {
      a.parts.rightArm.rotation.x = -0.35 + Math.max(0, Math.sin(elapsed * 0.8 + a.phase)) * Math.sin(elapsed * 6 + a.phase) * 0.16;
      a.parts.rightArm.rotation.z = 0;
      a.parts.head.rotation.x = Math.max(0, Math.sin(elapsed * 3 + a.phase)) * 0.08;
      a.parts.head.rotation.z = 0;
    } else {
      a.parts.rightArm.rotation.x = Math.sin(elapsed * 1.1 + a.phase) * 0.05;
      a.parts.rightArm.rotation.z = 0;
      a.parts.head.rotation.x = 0;
      a.parts.head.rotation.z = 0;
      a.parts.head.rotation.y = Math.sin(elapsed * 0.4 + a.phase) * 0.35;
    }
    a.parts.leftArm.rotation.x = Math.sin(elapsed * 1.1 + a.phase + 1) * 0.05;
  }

  /** Elapsed-time based decline check used by Game before opening the offer dialog. */
  public offerReady(actorId: number, elapsed: number): boolean {
    const a = this.actors.find((x) => x.id === actorId);
    return !!a && elapsed >= a.declineUntil;
  }
}

function normalizeYawDelta(delta: number): number {
  let d = delta % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
