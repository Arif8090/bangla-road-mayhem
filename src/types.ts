export type GamePhase =
  | 'loading'
  | 'menu'
  | 'garage'
  | 'playing'
  | 'paused'
  | 'gameover'
  | 'mission_complete';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';
export type TrafficDensity = 'low' | 'medium' | 'high' | 'extreme';
export type WeatherMode = 'sunny' | 'cloudy' | 'evening' | 'rain';
export type CameraMode = 'rear' | 'close' | 'far' | 'cinematic' | 'lookback' | 'free';

export type VehicleKind =
  | 'bus'
  | 'truck'
  | 'car'
  | 'motorcycle'
  | 'cng'
  | 'auto'
  | 'rickshaw'
  | 'van';

export type PedestrianKind =
  | 'man'
  | 'woman'
  | 'child'
  | 'elderly'
  | 'shopkeeper'
  | 'vendor'
  | 'office'
  | 'student'
  | 'passenger'
  | 'police'
  | 'worker';

export type MissionMode =
  | 'free_drive'
  | 'traffic_challenge'
  | 'time_trial'
  | 'delivery'
  | 'long_distance'
  | 'avoid_traffic'
  | 'damage_challenge'
  | 'checkpoint_race';

export interface DistrictDef {
  id: string;
  nameBn: string;
  nameEn: string;
  descBn: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
  centerX: number;
  centerZ: number;
  radius: number;
  tint: string;
  buildingDensity: number;
  trafficBoost: number;
}

export interface CustomizationState {
  bodyColor: string;
  roofColor: string;
  roofStyle: 'classic' | 'curved' | 'vip' | 'canopy';
  stickerId: string;
  ledColor: string;
  ledMode: 'solid' | 'pulse' | 'rainbow' | 'off';
  plateText: string;
  hornId: string;
  ownedItems: string[];
}

export interface UpgradesState {
  engine: number;   // 1..5
  battery: number;  // 1..5
  handling: number; // 1..5
  nitro: number;    // 1..5
}

export interface SettingsState {
  graphics: GraphicsPreset;
  trafficDensity: TrafficDensity;
  weather: WeatherMode;
  masterVolume: number;
  sfxVolume: number;
  engineVolume: number;
  muted: boolean;
  vibration: boolean;
  showFps: boolean;
  cameraMode: CameraMode;
  mapMode: 'grid' | 'geo';
  showDebug: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  distance: number;
  district: string;
  date: string;
}

export interface DailyTaskProgress {
  id: string;
  titleBn: string;
  target: number;
  current: number;
  reward: number;
  claimed: boolean;
}

export interface SessionSnapshot {
  x: number;
  z: number;
  yaw: number;
  battery: number;
  nitro: number;
  damage: number;
  score: number;
  distance: number;
  districtId: string;
  missionId: string | null;
  mapMode?: 'grid' | 'geo';
  passengerTrip?: PassengerTripSnapshot | null;
  passengerTrips?: PassengerTripSnapshot[] | null;
}

export interface SaveData {
  version: number;
  money: number;
  bestScore: number;
  totalDamageScore: number;
  totalDistance: number;
  xp: number;
  level: number;
  runsCount: number;
  completedMissions: string[];
  customization: CustomizationState;
  upgrades: UpgradesState;
  settings: SettingsState;
  leaderboard: LeaderboardEntry[];
  dailyDate: string;
  dailyTasks: DailyTaskProgress[];
  lastSession: SessionSnapshot | null;
  passengerStats: PassengerStats;
  chargingHistory: ChargingRecord[];
  transactions: EconomyTransaction[];
  tripHistory: TripRecord[];
}

export interface InputState {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  steerAnalog: number; // -1..1 (gamepad)
  throttleAnalog: number; // 0..1
  brakeAnalog: number; // 0..1
  nitro: boolean;
  horn: boolean;
  soundBomb: boolean;
  lookBack: boolean;
}

export interface ChargerLocation {
  id: string;
  x: number;
  z: number;
  districtId: string;
  nameBn: string;
  /** shop = small roadside shop, garage = medium charging garage, station = large dedicated station */
  type?: 'shop' | 'garage' | 'station';
  bays?: number;
  /** Geo-mode stations are in-game placements near real anchors, not verified real-world sites. */
  fictional?: boolean;
}

export interface PassengerStats {
  tripsCompleted: number;
  totalFareEarned: number;
  totalPassengerKm: number;
  chargingSessions: number;
  totalChargedPct: number;
  totalChargingCost: number;
  achievements: string[];
  todayDate: string;
  todayFare: number;
}

export type TransactionType = 'PASSENGER_FARE' | 'CHARGING_PAYMENT' | 'REWARD' | 'EXPENSE';

export interface EconomyTransaction {
  id: string;
  type: TransactionType;
  /** Signed amount in Taka (+ income, − expense). */
  amount: number;
  labelBn: string;
  date: string;
  refId?: string;
}

export interface TripRecord {
  id: string;
  passengerId: string;
  pickupBn: string;
  destBn: string;
  fare: number;
  distanceM: number;
  status: 'completed' | 'cancelled';
  date: string;
}

export interface ChargingRecord {
  date: string;
  station: string;
  pct: number;
  cost: number;
}

export interface PassengerTripSnapshot {
  passengerId: string;
  seatIndex: number;
  pickupNameBn: string;
  destX: number;
  destZ: number;
  destNameBn: string;
  fare: number;
  distanceM: number;
  transactionId: string;
  phase: 'seated';
}

export interface MissionDef {
  id: string;
  mode: MissionMode;
  titleBn: string;
  descBn: string;
  icon: string;
  startDistrictId: string;
  targetX?: number;
  targetZ?: number;
  checkpoints?: Array<{ x: number; z: number }>;
  targetDistance?: number;
  targetScore?: number;
  timeLimit?: number;
  maxCollisions?: number;
  rewardMoney: number;
  rewardXp: number;
}

export interface CollisionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  kind: 'building' | 'pole' | 'stall' | 'tree' | 'barrier' | 'ramp';
}

export interface RunSummary {
  reasonBn: string;
  score: number;
  bestScore: number;
  moneyEarned: number;
  distanceM: number;
  durationSec: number;
  hits: number;
  maxSpeedKmh: number;
  districtNameBn: string;
  headlineBn: string;
  isNewBest: boolean;
  level: number;
}
