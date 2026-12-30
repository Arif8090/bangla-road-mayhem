import { InputState } from '../types';

export interface KeyboardActions {
  onHorn: () => void;
  onSoundBomb: () => void;
  onCameraCycle: () => void;
  onPauseToggle: () => void;
  onDebugToggle?: () => void;
}

export class KeyboardControls {
  private input: InputState;
  private actions: KeyboardActions;
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;

  constructor(input: InputState, actions: KeyboardActions) {
    this.input = input;
    this.actions = actions;

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
        e.preventDefault();
      }
      if (k === 'w' || k === 'arrowup') this.input.accelerate = true;
      if (k === 's' || k === 'arrowdown') this.input.brake = true;
      if (k === 'a' || k === 'arrowleft') this.input.left = true;
      if (k === 'd' || k === 'arrowright') this.input.right = true;
      if (k === 'shift') this.input.nitro = true;
      if (k === 'v') this.input.lookBack = true;
      if (!e.repeat) {
        if (k === 'h' || k === ' ') this.actions.onHorn();
        if (k === 'b') this.actions.onSoundBomb();
        if (k === 'c') this.actions.onCameraCycle();
        if (k === 'p' || k === 'escape') this.actions.onPauseToggle();
        if (k === '`' || k === '~') this.actions.onDebugToggle?.();
      }
    };

    this.onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') this.input.accelerate = false;
      if (k === 's' || k === 'arrowdown') this.input.brake = false;
      if (k === 'a' || k === 'arrowleft') this.input.left = false;
      if (k === 'd' || k === 'arrowright') this.input.right = false;
      if (k === 'shift') this.input.nitro = false;
      if (k === 'v') this.input.lookBack = false;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }
}
