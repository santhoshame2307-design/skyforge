// Shared, mutable visual state read by the 3D aircraft every frame.
export interface Vis {
  prop: number;          // propeller angular speed (rad/s)
  gearCollapse: number;  // 0..1
  elevator: number;      // rad
  aileron: number;       // rad
  rudder: number;
  yokePitch: number;     // -1..1
  yokeRoll: number;      // -1..1
  throttle: number;      // 0..1
  flutter: number;       // left wing flutter amplitude 0..1
  ailFlutter: number;    // left aileron flutter amplitude 0..1
  detach: { wingL: boolean; aileronL: boolean; engine: boolean; tail: boolean; prop: boolean };
  asi: number;           // knots shown on the gauge
  alt: number;           // feet
  rpm: number;
  vsi: number;           // ft/min
}

export const newVis = (): Vis => ({
  prop: 0, gearCollapse: 0, elevator: 0, aileron: 0, rudder: 0, yokePitch: 0, yokeRoll: 0, throttle: 0,
  flutter: 0, ailFlutter: 0,
  detach: { wingL: false, aileronL: false, engine: false, tail: false, prop: false },
  asi: 0, alt: 0, rpm: 0, vsi: 0,
});
