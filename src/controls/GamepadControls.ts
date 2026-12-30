import { InputState } from '../types';

export interface GamepadActions {
  onHorn: () => void;
  onSoundBomb: () => void;
  onCameraCycle: () => void;
  onPauseToggle: () => void;
}

export class GamepadControls {
  private prevButtons: boolean[] = [];

  public poll(input: InputState, actions: GamepadActions): void {
    if (typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const gp = pads[0];
    if (!gp) {
      input.steerAnalog = 0;
      input.throttleAnalog = 0;
      input.brakeAnalog = 0;
      return;
    }

    const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    input.steerAnalog = dead(gp.axes[0] ?? 0);
    input.throttleAnalog = gp.buttons[7]?.value ?? 0; // RT
    input.brakeAnalog = gp.buttons[6]?.value ?? 0;    // LT
    if (gp.buttons[0]?.pressed) input.nitro = true;

    const justPressed = (idx: number) => {
      const cur = Boolean(gp.buttons[idx]?.pressed);
      const prev = Boolean(this.prevButtons[idx]);
      return cur && !prev;
    };

    if (justPressed(1)) actions.onHorn();         // B
    if (justPressed(2)) actions.onSoundBomb();    // X
    if (justPressed(3)) actions.onCameraCycle();  // Y
    if (justPressed(9)) actions.onPauseToggle();  // Start

    this.prevButtons = gp.buttons.map((b) => b.pressed);
  }
}
