import * as THREE from 'three';

/** Anything that can locate the nearest EV charging station (grid or geo world). */
export interface ChargerFinder {
  findNearestCharger(x: number, z: number): { distance: number; angle: number; charger?: unknown };
}

export class BatterySystem {
  public charge = 100; // 0..100
  public isCharging = false;
  public isLow = false;
  /** Interactive charging session (started from the station dialog, not proximity). */
  public chargingActive = false;
  public chargeTarget = 100;
  private chargeTickTimer = 0;
  private justFinished = false;

  public reset(initial = 100): void {
    this.charge = Math.max(0, Math.min(100, initial));
    this.isCharging = false;
    this.isLow = this.charge < 20;
    this.chargingActive = false;
    this.justFinished = false;
  }

  public chargeRatePerSec(batteryLevel: number): number {
    return 2.4 + (batteryLevel - 1) * 0.35;
  }

  public beginCharge(target: number): void {
    this.chargeTarget = Math.max(0, Math.min(100, target));
    this.chargingActive = this.charge < this.chargeTarget - 0.05;
    this.justFinished = false;
  }

  public cancelCharge(): void {
    this.chargingActive = false;
    this.isCharging = false;
  }

  public takeJustFinished(): boolean {
    const v = this.justFinished;
    this.justFinished = false;
    return v;
  }

  /**
   * Energy-based drain: EnergyUsed = Power × Time, with the pack capacity
   * scaled by battery upgrades. `motorPowerW` comes from the physics motor
   * model (force × speed + accessories), so consumption responds to actual
   * acceleration demand — hard launches and nitro drain measurably faster.
   */
  public update(
    dt: number,
    playerPos: THREE.Vector3,
    speedAbs: number,
    nitroActive: boolean,
    batteryLevel: number,
    roads: ChargerFinder,
    onChargeTick?: () => void,
    motorPowerW = 0,
  ): boolean {
    void speedAbs;
    void nitroActive;
    void roads; // proximity is handled by Game's station dialog; sessions charge in place
    void playerPos;
    if (this.chargingActive) {
      const rate = this.chargeRatePerSec(batteryLevel);
      this.charge = Math.min(this.chargeTarget, this.charge + rate * dt);
      this.isCharging = true;
      this.chargeTickTimer += dt;
      if (this.chargeTickTimer > 0.35 && this.charge < this.chargeTarget - 0.05) {
        this.chargeTickTimer = 0;
        onChargeTick?.();
      }
      if (this.charge >= this.chargeTarget - 0.001) {
        this.chargingActive = false;
        this.isCharging = false;
        this.justFinished = true;
      }
    } else {
      this.isCharging = false;
      const capacityWh = 420 * (1 + (batteryLevel - 1) * 0.18);
      const drainPctPerSec = (motorPowerW / (capacityWh * 3600)) * 100;
      this.charge = Math.max(0, this.charge - drainPctPerSec * dt);
    }
    this.isLow = this.charge < 22;
    return this.charge <= 0.01;
  }
}
