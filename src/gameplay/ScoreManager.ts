export class ScoreManager {
  public damageScore = 0; // জাতীয় ক্ষতি
  public moneyEarned = 0;
  public distanceM = 0;
  public durationSec = 0;
  public hits = 0;
  public maxSpeedKmh = 0;
  public combo = 1;
  private comboTimer = 0;

  public reset(): void {
    this.damageScore = 0;
    this.moneyEarned = 0;
    this.distanceM = 0;
    this.durationSec = 0;
    this.hits = 0;
    this.maxSpeedKmh = 0;
    this.combo = 1;
    this.comboTimer = 0;
  }

  public tick(dt: number, speedMs: number): void {
    this.durationSec += dt;
    const dist = Math.abs(speedMs) * dt;
    this.distanceM += dist;
    const kmh = Math.abs(speedMs) * 3.6;
    if (kmh > this.maxSpeedKmh) this.maxSpeedKmh = kmh;
    // Steady driving reward
    if (speedMs > 2) {
      this.moneyEarned += dist * 0.14;
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
  }

  public addCollision(baseDamage: number, rewardCash: number): number {
    this.hits += 1;
    const total = Math.round(baseDamage * this.combo);
    this.damageScore += total;
    this.moneyEarned += rewardCash;
    this.combo = Math.min(5, this.combo + 1);
    this.comboTimer = 4.0;
    return total;
  }
}
