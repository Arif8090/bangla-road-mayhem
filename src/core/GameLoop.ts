export type LoopCallback = (dt: number, elapsed: number) => void;

export class GameLoop {
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private running = false;
  private fpsAccum = 0;
  private fpsFrames = 0;
  public fps = 60;
  private onUpdate: LoopCallback;

  constructor(onUpdate: LoopCallback) {
    this.onUpdate = onUpdate;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.elapsed += dt;

      this.fpsAccum += rawDt;
      this.fpsFrames += 1;
      if (this.fpsAccum >= 0.5) {
        this.fps = Math.round(this.fpsFrames / this.fpsAccum);
        this.fpsAccum = 0;
        this.fpsFrames = 0;
      }

      this.onUpdate(dt, this.elapsed);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
