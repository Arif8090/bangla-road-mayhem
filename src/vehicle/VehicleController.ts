import { InputState } from '../types';

export interface ProcessedControl {
  throttle: number;
  brake: number;
  steer: number; // +1 left, -1 right
  nitro: boolean;
}

export class VehicleController {
  public process(input: InputState): ProcessedControl {
    const throttle = Math.max(input.accelerate ? 1 : 0, input.throttleAnalog);
    const brake = Math.max(input.brake ? 1 : 0, input.brakeAnalog);
    let steer = 0;
    if (input.left) steer += 1;
    if (input.right) steer -= 1;
    if (Math.abs(input.steerAnalog) > 0.08) {
      steer = -input.steerAnalog;
    }
    return {
      throttle,
      brake,
      steer: Math.max(-1, Math.min(1, steer)),
      nitro: input.nitro,
    };
  }
}
