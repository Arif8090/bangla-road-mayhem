export class NitroSystem {
  public energy = 100; // 0..100
  public active = false;
  public soundBombCooldown = 0; // seconds until next শব্দবোমা ready

  public reset(initial = 100): void {
    this.energy = initial;
    this.active = false;
    this.soundBombCooldown = 0;
  }

  public update(dt: number, requested: boolean, hasBattery: boolean, nitroLevel: number): boolean {
    if (this.soundBombCooldown > 0) {
      this.soundBombCooldown = Math.max(0, this.soundBombCooldown - dt);
    }

    const canBoost = hasBattery && (this.active ? this.energy > 2 : this.energy > 12);
    if (requested && canBoost) {
      this.active = true;
      const drain = Math.max(14, 28 - (nitroLevel - 1) * 3);
      this.energy = Math.max(0, this.energy - drain * dt);
    } else {
      this.active = false;
      const regen = 10 + (nitroLevel - 1) * 2.5;
      this.energy = Math.min(100, this.energy + regen * dt);
    }
    return this.active;
  }

  public triggerSoundBomb(): boolean {
    if (this.soundBombCooldown > 0) return false;
    this.soundBombCooldown = 5.0;
    return true;
  }
}
