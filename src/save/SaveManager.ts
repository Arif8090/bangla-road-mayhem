import { SaveData } from '../types';
import { createDailyTasks } from '../config/missions';

const DB_NAME = 'MamarRastaBD';
const DB_VERSION = 1;
const STORE_NAME = 'saves';
const SAVE_KEY = 'main';
const LS_FALLBACK_KEY = 'mamar_rasta_bd_save_v1';

export function getDefaultSave(): SaveData {
  const today = new Date().toISOString().slice(0, 10);
  return {
    version: 1,
    money: 1200,
    bestScore: 0,
    totalDamageScore: 0,
    totalDistance: 0,
    xp: 0,
    level: 1,
    runsCount: 0,
    completedMissions: [],
    customization: {
      bodyColor: '#ffcb1f',
      roofColor: '#0f6e3c',
      roofStyle: 'classic',
      stickerId: 'stk_default',
      ledColor: '#ff3fa4',
      ledMode: 'solid',
      plateText: 'ঢাকা মেট্রো-অ ১৪-২৫২৬',
      hornId: 'horn_classic',
      ownedItems: ['body_yellow', 'roof_green', 'classic', 'stk_default', 'led_pink', 'led_off', 'horn_classic'],
    },
    upgrades: {
      engine: 1,
      battery: 1,
      handling: 1,
      nitro: 1,
    },
    settings: {
      graphics: detectInitialGraphicsPreset(),
      trafficDensity: 'medium',
      weather: 'sunny',
      masterVolume: 0.85,
      sfxVolume: 0.9,
      engineVolume: 0.55,
      muted: false,
      vibration: true,
      showFps: false,
      cameraMode: 'rear',
      mapMode: 'grid',
      showDebug: false,
    },
    leaderboard: [
      { id: 'seed1', name: 'মামা বাদশা', score: 18500, distance: 2450, district: 'সায়েদাবাদ', date: '২০২৬-১২-২০' },
      { id: 'seed2', name: 'রকি অটো', score: 12400, distance: 1800, district: 'মিরপুর', date: '২০২৬-১২-২২' },
      { id: 'seed3', name: 'ঢাকা বস', score: 8900, distance: 1320, district: 'মতিঝিল', date: '২০২৬-১২-২৫' },
    ],
    dailyDate: today,
    dailyTasks: createDailyTasks(),
    lastSession: null,
    passengerStats: {
      tripsCompleted: 0,
      totalFareEarned: 0,
      totalPassengerKm: 0,
      chargingSessions: 0,
      totalChargedPct: 0,
      totalChargingCost: 0,
      achievements: [],
      todayDate: today,
      todayFare: 0,
    },
    chargingHistory: [],
    transactions: [],
    tripHistory: [],
  };
}

export const DEFAULT_PASSENGER_STATS = {
  tripsCompleted: 0,
  totalFareEarned: 0,
  totalPassengerKm: 0,
  chargingSessions: 0,
  totalChargedPct: 0,
  totalChargingCost: 0,
  achievements: [] as string[],
  todayDate: '',
  todayFare: 0,
};

function detectInitialGraphicsPreset(): 'low' | 'medium' | 'high' | 'ultra' {
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (isMobile) {
    if (mem >= 8 && cores >= 8) return 'high';
    if (mem >= 4) return 'medium';
    return 'low';
  }
  if (cores >= 8 && mem >= 8) return 'high';
  return 'medium';
}

function migrateSave(raw: Partial<SaveData> | null | undefined): SaveData {
  const base = getDefaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const today = new Date().toISOString().slice(0, 10);
  const merged: SaveData = {
    ...base,
    ...raw,
    customization: {
      ...base.customization,
      ...(raw.customization ?? {}),
      ownedItems: Array.isArray(raw.customization?.ownedItems)
        ? Array.from(new Set([...base.customization.ownedItems, ...raw.customization.ownedItems]))
        : base.customization.ownedItems,
    },
    upgrades: { ...base.upgrades, ...(raw.upgrades ?? {}) },
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    leaderboard: Array.isArray(raw.leaderboard) && raw.leaderboard.length > 0 ? raw.leaderboard : base.leaderboard,
    completedMissions: Array.isArray(raw.completedMissions) ? raw.completedMissions : [],
    dailyDate: raw.dailyDate === today ? raw.dailyDate : today,
    dailyTasks:
      raw.dailyDate === today && Array.isArray(raw.dailyTasks) && raw.dailyTasks.length === 3
        ? raw.dailyTasks
        : createDailyTasks(),
    lastSession: raw.lastSession ?? null,
    passengerStats: {
      ...DEFAULT_PASSENGER_STATS,
      ...(raw.passengerStats ?? {}),
      achievements: Array.isArray(raw.passengerStats?.achievements) ? raw.passengerStats.achievements : [],
      todayDate: raw.passengerStats?.todayDate === today ? raw.passengerStats.todayDate : today,
      todayFare: raw.passengerStats?.todayDate === today ? (raw.passengerStats.todayFare ?? 0) : 0,
    },
    chargingHistory: Array.isArray(raw.chargingHistory) ? raw.chargingHistory.slice(0, 20) : [],
    transactions: Array.isArray(raw.transactions) ? raw.transactions.slice(0, 100) : [],
    tripHistory: Array.isArray(raw.tripHistory) ? raw.tripHistory.slice(0, 50) : [],
    version: 1,
  };
  return merged;
}

export class SaveManager {
  private db: IDBDatabase | null = null;
  public data: SaveData = getDefaultSave();
  private saveTimer: number | null = null;

  public async init(): Promise<SaveData> {
    try {
      this.db = await this.openDb();
      const loaded = await this.readFromDb();
      if (loaded) {
        this.data = migrateSave(loaded);
        return this.data;
      }
    } catch {
      // Fallback to localStorage below
    }
    try {
      const text = localStorage.getItem(LS_FALLBACK_KEY);
      if (text) {
        this.data = migrateSave(JSON.parse(text) as Partial<SaveData>);
      }
    } catch {
      this.data = getDefaultSave();
    }
    return this.data;
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  private readFromDb(): Promise<Partial<SaveData> | null> {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        resolve(null);
        return;
      }
      const tx = this.db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(SAVE_KEY);
      req.onsuccess = () => resolve((req.result as Partial<SaveData>) ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  public scheduleSave(): void {
    if (this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.saveNow();
    }, 350);
  }

  public async saveNow(): Promise<void> {
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(this.data));
    } catch {
      // ignore quota errors
    }
    if (!this.db) return;
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = this.db!.transaction(STORE_NAME, 'readwrite');
        const req = tx.objectStore(STORE_NAME).put(this.data, SAVE_KEY);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    } catch {
      // localStorage already updated
    }
  }

  public async reset(): Promise<SaveData> {
    this.data = getDefaultSave();
    await this.saveNow();
    return this.data;
  }

  public addXp(amount: number): void {
    this.data.xp += Math.max(0, Math.round(amount));
    const needed = (lvl: number) => 200 + (lvl - 1) * 180;
    while (this.data.xp >= needed(this.data.level)) {
      this.data.xp -= needed(this.data.level);
      this.data.level += 1;
    }
  }

  public recordLeaderboard(score: number, distance: number, district: string): void {
    if (score <= 0) return;
    const entry = {
      id: 'run_' + Date.now(),
      name: 'আপনি (মামা)',
      score: Math.round(score),
      distance: Math.round(distance),
      district,
      date: new Date().toLocaleDateString('bn-BD'),
    };
    this.data.leaderboard = [...this.data.leaderboard, entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, 10);
  }
}
