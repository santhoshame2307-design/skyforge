// Kinematic test-flight simulation. A normal flight is scripted; the primary fault
// (earliest to bite) takes over at its trigger point with its own failure behaviour.
import * as THREE from 'three';
import { FAULTS, Fault, FaultId } from './gameData';
import { Vis, newVis } from './vis';

export const RUNWAY_END = 520;
export const RUNWAY_W = 30;
export const TREE_Z = 600;
export const TREE_H = 15;

const deg = (d: number) => (d * Math.PI) / 180;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const approach = (cur: number, target: number, rate: number, dt: number) => cur + clamp(target - cur, -rate * dt, rate * dt);

export type Phase = 'start' | 'roll' | 'rotate' | 'climb' | 'cruise' | 'failing' | 'ended';
export type Outcome = 'success' | 'crash' | 'abort';
export interface SimEvent { t: number; text: string; level: 'info' | 'warn' | 'bad' | 'good' }

export interface Sim {
  t: number;
  phase: Phase;
  phaseT: number;
  pos: THREE.Vector3;
  speed: number;
  vy: number;
  pitch: number;
  roll: number;
  yaw: number;
  yawRate: number;
  rollRate: number;
  groundY: number;
  airborne: boolean;
  stalled: boolean;
  scriptY: boolean;
  fault: Fault | null;
  trig: boolean;
  tTrig: number;
  cruiseT: number;
  endT: number;
  outcome: Outcome | null;
  events: SimEvent[];
  once: Set<string>;
  vis: Vis;
  fx: { sparks: number; smoke: string | null; smokeAt: 'engine' | 'cockpit' | 'wreck' | 'tail'; fire: boolean; explode: number; dust: number; shake: number };
  lastPhaseLabel: string;
}

export function createSim(faultId: FaultId | null): Sim {
  return {
    t: 0, phase: 'start', phaseT: 0,
    pos: new THREE.Vector3(0, 0, 12),
    speed: 0, vy: 0, pitch: 0, roll: 0, yaw: 0, yawRate: 0, rollRate: 0, groundY: 0,
    airborne: false, stalled: false, scriptY: false,
    fault: faultId ? FAULTS[faultId] : null,
    trig: false, tTrig: 0, cruiseT: 0, endT: 0, outcome: null,
    events: [], once: new Set(), vis: newVis(),
    fx: { sparks: 0, smoke: null, smokeAt: 'engine', fire: false, explode: 0, dust: 0, shake: 0 },
    lastPhaseLabel: 'Engine start',
  };
}

function ev(s: Sim, text: string, level: SimEvent['level'] = 'info') {
  s.events.push({ t: s.t, text, level });
}
function once(s: Sim, key: string, text: string, level: SimEvent['level'] = 'info') {
  if (s.once.has(key)) return;
  s.once.add(key);
  ev(s, text, level);
}
function setPhase(s: Sim, p: Phase) {
  s.phase = p;
  s.phaseT = 0;
  const labels: Partial<Record<Phase, string>> = { start: 'Engine start', roll: 'Takeoff roll', rotate: 'Rotation', climb: 'Climb', cruise: 'Cruise' };
  if (labels[p]) s.lastPhaseLabel = labels[p]!;
}
function end(s: Sim, o: Outcome) {
  s.phase = 'ended';
  s.outcome = o;
  s.endT = s.t;
}
function trigger(s: Sim) {
  if (!s.fault || s.trig) return;
  s.trig = true;
  s.tTrig = s.t;
  setPhase(s, 'failing');
  ev(s, '⚠ ' + s.fault.title, 'warn');
}
function climbRate(f: Fault | null) {
  return f?.mods?.climb !== undefined ? f.mods.climb * 1.4 : 6;
}

function crash(s: Sim, text: string) {
  if (s.phase === 'ended') return;
  ev(s, text, 'bad');
  s.fx.explode = 1;
  s.fx.fire = true;
  s.fx.smoke = '#2a2a2a';
  s.fx.smokeAt = 'wreck';
  s.fx.sparks = 1.2;
  s.pos.y = -0.5;
  s.pitch = clamp(s.pitch, -0.45, 0.25);
  s.roll = clamp(s.roll, -0.9, 0.9);
  s.speed = 0;
  s.vy = 0;
  s.yawRate = 0;
  s.vis.prop = 0;
  s.vis.detach.prop = true;
  s.vis.gearCollapse = 1;
  end(s, 'crash');
}

function stallFall(s: Sim, dt: number, spin: number) {
  s.pitch = approach(s.pitch, -deg(50), deg(45), dt);
  s.roll = approach(s.roll, deg(75), deg(70), dt);
  s.vy = approach(s.vy, -20, 12, dt);
  s.speed = approach(s.speed, 14, 4, dt);
  s.yawRate = spin;
}

function glide(s: Sim, dt: number) {
  s.roll = approach(s.roll, 0, deg(12), dt);
  if (s.pos.y > 7) {
    s.pitch = approach(s.pitch, -deg(11), deg(6), dt);
    s.vy = approach(s.vy, -9, 3, dt);
    s.speed = approach(s.speed, 30, 2, dt);
  } else {
    once(s, 'flare', 'Brace! Brace! Brace!', 'bad');
    s.pitch = approach(s.pitch, deg(6), deg(20), dt);
    s.vy = approach(s.vy, -4.2, 8, dt);
  }
}

function failStep(s: Sim, dt: number) {
  const f = s.fault!;
  const m = f.mods ?? {};
  const v = s.vis;
  const ft = s.t - s.tTrig;
  switch (f.mode) {
    case 'noStart': {
      v.prop = ft < 2.4 ? (Math.sin(ft * 16) > 0.3 ? 5 : 0) : 0;
      once(s, 'ns1', 'Starter clicks… propeller barely moves', 'warn');
      if (ft > 3) { ev(s, 'Engine will not start — test flight cancelled', 'bad'); end(s, 'abort'); }
      break;
    }
    case 'reverse': {
      v.prop = approach(v.prop, 140, 80, dt);
      v.throttle = 1;
      s.speed = approach(s.speed, -2.2, 0.9, dt);
      if (ft > 1.5) once(s, 'rv', 'Aircraft is rolling BACKWARDS!', 'bad');
      if (ft > 6) { s.speed = 0; v.prop = approach(v.prop, 0, 80, dt); ev(s, 'Power off — take-off impossible', 'bad'); end(s, 'abort'); }
      break;
    }
    case 'collapse': {
      v.gearCollapse = approach(v.gearCollapse, 1, 1.6, dt);
      s.groundY = -0.62 * v.gearCollapse;
      s.roll = approach(s.roll, 0.05, 0.2, dt);
      s.pitch = approach(s.pitch, -0.02, 0.2, dt);
      s.fx.sparks = v.gearCollapse > 0.4 && s.speed > 1 ? 1 : 0;
      s.speed = approach(s.speed, 0, 6, dt);
      v.prop = approach(v.prop, 0, 50, dt);
      v.throttle = 0;
      if (ft > 0.8) once(s, 'gc', 'Sliding on the belly — sparks everywhere', 'bad');
      if (s.speed <= 0 && ft > 2) { s.fx.smoke = '#777'; s.fx.smokeAt = 'wreck'; end(s, 'crash'); }
      break;
    }
    case 'veer': {
      s.yawRate = approach(s.yawRate, 0.3, 0.35, dt);
      v.rudder = -0.4;
      const off = Math.abs(s.pos.x) > RUNWAY_W / 2 + 1;
      if (!off) s.speed = approach(s.speed, 22, 3, dt);
      else {
        once(s, 'vo', 'Off the runway into the grass!', 'bad');
        s.fx.dust = 1;
        s.speed = approach(s.speed, 0, 8, dt);
        s.pitch = approach(s.pitch, -0.3, 0.6, dt);
        if (s.pitch < -0.15) { s.fx.sparks = 0.5; v.prop = 0; v.detach.prop = true; v.gearCollapse = approach(v.gearCollapse, 0.6, 1, dt); }
        if (s.speed <= 0) { s.yawRate = 0; s.fx.dust = 0; end(s, 'crash'); }
      }
      break;
    }
    case 'abort': {
      if (f.id === 'WATER_IN_FUEL') {
        v.prop = ft < 1.8 ? 140 * (0.35 + 0.65 * Math.abs(Math.sin(ft * 7))) : approach(v.prop, 0, 60, dt);
        if (ft < 2) s.fx.smoke = '#d8d8d8'; else s.fx.smoke = null;
      } else if (f.id === 'PROP_OVERSPEED') {
        v.prop = ft < 1.4 ? 230 : approach(v.prop, 0, 90, dt);
        if (ft > 0.6) { s.fx.smoke = '#4a4a4a'; once(s, 'os', 'RPM far past red-line — oil smoke!', 'bad'); }
      } else if (f.id === 'PROP_STRIKE') {
        v.detach.prop = true;
        v.prop = 0;
        s.fx.sparks = ft < 0.6 ? 1 : 0;
        once(s, 'ps', 'Propeller tips hit the runway!', 'bad');
      } else {
        v.prop = approach(v.prop, 0, 45, dt);
        once(s, 'fo', 'Engine coughing… engine stopped', 'bad');
      }
      v.throttle = ft > 1 ? 0 : 1;
      s.speed = approach(s.speed, 0, ft < 1.2 ? 1.5 : 5, dt);
      if (ft > 1.2) once(s, 'ab', 'ABORT — throttle closed, braking', 'warn');
      if (s.speed <= 0 && ft > 2) { ev(s, 'Aircraft disabled on the runway', 'bad'); end(s, 'abort'); }
      break;
    }
    case 'overrun': {
      const lock = f.id === 'CONTROL_LOCK';
      v.yokePitch = lock ? 0 : 1;
      v.throttle = 1;
      if (lock) once(s, 'cl', 'Yoke will not move — controls locked!', 'bad');
      else once(s, 'ow', 'Rotating… the aircraft will not lift off', 'bad');
      s.pitch = approach(s.pitch, lock ? 0 : deg(3), deg(4), dt);
      if (s.pos.z < RUNWAY_END) s.speed = approach(s.speed, 32, 6 * (m.accel ?? 1), dt);
      else {
        once(s, 'oe', 'Off the end of the runway!', 'bad');
        s.fx.dust = 1;
        s.speed = approach(s.speed, 0, 2.8, dt);
        s.pitch = Math.sin(s.t * 14) * 0.02;
        if (s.speed <= 0) { s.fx.dust = 0; v.gearCollapse = 0.7; end(s, 'crash'); }
      }
      break;
    }
    case 'hop': {
      s.scriptY = true;
      const amp = 2.6 * Math.exp(-ft * 0.45);
      s.pos.y = ft < 6.5 ? Math.abs(Math.sin(ft * 1.35)) * amp : 0;
      s.airborne = s.pos.y > 0.05;
      s.pitch = deg(4) + Math.cos(ft * 1.35) * deg(4) * Math.exp(-ft * 0.3);
      v.yokePitch = 1;
      once(s, 'h1', 'Lift-off… sinking back! Not enough lift', 'bad');
      if (ft > 2.5) once(s, 'h2', 'Bouncing down the runway', 'bad');
      if (s.pos.z < RUNWAY_END) s.speed = approach(s.speed, 27, 1, dt);
      else {
        once(s, 'h3', 'Off the end of the runway!', 'bad');
        s.fx.dust = 1;
        s.speed = approach(s.speed, 0, 5, dt);
        v.gearCollapse = approach(v.gearCollapse, 1, 1, dt);
        s.groundY = -0.62 * v.gearCollapse;
        if (s.speed <= 0) { s.fx.dust = 0; end(s, 'crash'); }
      }
      break;
    }
    case 'noseDown': {
      v.yokePitch = 1;
      v.elevator = f.id === 'REVERSED_ELEVATOR' ? deg(20) : -deg(20);
      once(s, 'nd', f.id === 'REVERSED_ELEVATOR' ? 'Back pressure… the nose goes DOWN!' : 'Full back pressure — the nose will not lift!', 'bad');
      s.pitch = approach(s.pitch, -deg(8), deg(f.id === 'REVERSED_ELEVATOR' ? 25 : 8), dt);
      if (s.pitch < -deg(4)) {
        v.detach.prop = true;
        v.prop = 0;
        s.fx.sparks = s.speed > 2 ? 1 : 0;
        once(s, 'nd2', 'Nose gear collapsed — propeller strike', 'bad');
        s.speed = approach(s.speed, 0, 7, dt);
      }
      if (s.speed <= 0) end(s, 'crash');
      break;
    }
    case 'overRotate': {
      v.yokePitch = -0.6;
      if (!s.airborne) {
        s.pitch = approach(s.pitch, deg(22), deg(28), dt);
        if (s.pitch > deg(10)) { s.fx.sparks = 1; once(s, 'ts', 'Tail strike! Nose pitching up on its own', 'bad'); }
        if (s.pitch > deg(14)) { s.airborne = true; s.fx.sparks = 0; }
      } else if (!s.stalled) {
        s.vy = approach(s.vy, 7, 7, dt);
        s.speed = approach(s.speed, 14, 5, dt);
        s.pitch = approach(s.pitch, deg(28), deg(10), dt);
        if (s.speed < 19) { s.stalled = true; ev(s, 'STALL! Wing drop', 'bad'); }
      } else stallFall(s, dt, 0.8);
      break;
    }
    case 'stallSpin': {
      if (!s.stalled) {
        if (f.id === 'PITCH_OSCILLATION') {
          const amp = Math.min(deg(16), deg(2) + ft * deg(2.6));
          s.pitch = deg(9) + amp * Math.sin(ft * 3.3);
          s.vy = s.speed * Math.sin(s.pitch) * 0.85;
          s.speed -= Math.max(0, s.pitch - deg(12)) * 14 * dt;
          v.yokePitch = -Math.sin(ft * 3.3);
          once(s, 'po', 'Nose bobbing — oscillation growing!', 'warn');
        } else {
          s.pitch = approach(s.pitch, deg(30), deg(4), dt);
          s.vy = s.speed * Math.sin(s.pitch) * 0.8;
          s.speed = approach(s.speed, 8, 1.2 + Math.max(0, s.pitch - deg(12)) * 9, dt);
          v.yokePitch = 0.8;
          once(s, 'bp', 'Airspeed indicator reads far too fast — pilot raising the nose', 'warn');
        }
        if (s.speed < 19) { s.stalled = true; ev(s, 'STALL — spinning!', 'bad'); }
      } else stallFall(s, dt, 1.7);
      break;
    }
    case 'rollOver': {
      const dir = f.id === 'ROLL_DIVERGENCE' ? -1 : 1;
      s.rollRate += (m.rollRate ?? 1) * 0.55 * dt;
      s.roll += dir * s.rollRate * dt;
      v.yokeRoll = -dir;
      v.aileron = (f.id === 'REVERSED_AILERON' ? dir : -dir) * 0.3;
      s.vy = approach(s.vy, 6 * Math.cos(s.roll) - (1 - Math.cos(s.roll)) * 24, 9, dt);
      if (Math.abs(s.roll) > deg(50)) s.pitch = approach(s.pitch, -deg(35), deg(22), dt);
      if (f.id === 'REVERSED_AILERON') once(s, 'ra', 'Correcting the roll… it gets WORSE!', 'bad');
      else if (f.id === 'HINGE_JAM') once(s, 'hj', 'Ailerons jammed — cannot level the wings', 'bad');
      else once(s, 'rd', 'Wings keep rolling — no natural stability', 'bad');
      break;
    }
    case 'wingFail': {
      const flutterTime = f.id === 'SPAR_CRACK' ? 0.15 : 1.9;
      if (ft < flutterTime) {
        if (m.detach === 'aileronL') { v.ailFlutter = ft / flutterTime; once(s, 'af', 'Left aileron buzzing violently!', 'warn'); }
        else { v.flutter = ft / flutterTime; if (f.id !== 'SPAR_CRACK') once(s, 'wf', 'Severe wing flutter!', 'warn'); }
        s.fx.shake = 0.4 * (ft / flutterTime);
      } else {
        const key = m.detach === 'aileronL' ? 'aileronL' : 'wingL';
        if (!v.detach[key]) {
          v.detach[key] = true;
          v.flutter = 0;
          v.ailFlutter = 0;
          s.fx.shake = 0.2;
          ev(s, key === 'wingL' ? (f.id === 'SPAR_CRACK' ? 'Left wing spar snapped — wing folded!' : 'Left wing torn off!') : 'Left aileron ripped away!', 'bad');
        }
        s.rollRate += (m.rollRate ?? 1) * dt * 1.3;
        s.roll -= s.rollRate * dt;
        s.vy = approach(s.vy, key === 'wingL' ? -26 : -16, key === 'wingL' ? 12 : 6, dt);
        s.pitch = approach(s.pitch, -deg(45), deg(25), dt);
        s.yawRate = 0.7;
      }
      break;
    }
    case 'engineOut': {
      if (m.detach === 'engine') {
        if (!v.detach.engine) { v.detach.engine = true; ev(s, 'Engine mount failed — engine torn away!', 'bad'); }
        s.fx.shake = 0;
        if (!s.stalled) {
          s.pitch = approach(s.pitch, deg(38), deg(30), dt);
          s.speed = approach(s.speed, 8, 7, dt);
          s.vy = approach(s.vy, 2, 5, dt);
          if (s.speed < 19) { s.stalled = true; ev(s, 'Tail-heavy — STALL!', 'bad'); }
        } else stallFall(s, dt, 1.2);
      } else {
        if (f.id === 'DETONATION' && ft < 1.6) {
          v.prop = 140 * (0.55 + 0.45 * Math.sin(ft * 30));
          s.fx.shake = 0.15;
          once(s, 'dt', 'Engine knocking — black smoke!', 'bad');
        } else {
          s.fx.shake = 0;
          v.prop = approach(v.prop, 9, 50, dt);
          v.throttle = 0;
          once(s, 'eo', f.id === 'FUEL_STARVATION' ? 'Engine quiet — fuel gauges read EMPTY' : 'ENGINE FAILURE — gliding', 'bad');
        }
        if (f.id === 'DETONATION') { s.fx.smoke = '#151515'; s.fx.smokeAt = 'engine'; }
        glide(s, dt);
      }
      break;
    }
    case 'fire': {
      s.fx.smoke = '#8d8d8d';
      s.fx.smokeAt = 'cockpit';
      once(s, 'f1', 'Smoke in the cockpit! Radios dead', 'bad');
      if (ft > 1.5) once(s, 'f2', 'MAYDAY — emergency descent', 'bad');
      v.prop = 110;
      glide(s, dt);
      break;
    }
    case 'tailFail': {
      if (!v.detach.tail) v.detach.tail = true;
      once(s, 'tf', 'BANG — tailplane gone! Nose tucking under', 'bad');
      s.pitch = approach(s.pitch, -deg(78), deg(70), dt);
      s.vy = approach(s.vy, -42, 25, dt);
      s.roll += 0.7 * dt;
      s.speed = approach(s.speed, 18, 10, dt);
      break;
    }
    default:
      break;
  }
}

export function stepSim(s: Sim, rawDt: number) {
  const dt = Math.min(rawDt, 0.05);
  const v = s.vis;
  s.t += dt;
  s.fx.explode = Math.max(0, s.fx.explode - dt * 1.5);
  if (s.phase === 'ended' && s.outcome === 'success') {
    // victory lap: keep circling with a white celebration smoke trail
    const lt = s.t - s.endT;
    v.prop = approach(v.prop, 125, 40, dt);
    s.speed = approach(s.speed, 48, 2, dt);
    s.roll = approach(s.roll, deg(30), deg(10), dt);
    s.pitch = approach(s.pitch, deg(3) + Math.sin(lt * 0.8) * deg(2), deg(5), dt);
    s.vy = Math.sin(lt * 0.8) * 2;
    s.fx.smoke = '#ffffff';
    s.fx.smokeAt = 'tail';
    integrate(s, dt);
    gauges(s);
    return;
  }
  if (s.phase === 'ended') {
    v.prop = approach(v.prop, 0, 60, dt);
    s.fx.sparks = Math.max(0, s.fx.sparks - dt);
    gauges(s);
    return;
  }
  s.phaseT += dt;
  const f = s.fault;
  const m = f?.mods ?? {};
  const accel = 6.2 * (m.accel ?? 1);
  const liftoff = m.liftoff ?? 28;
  s.fx.shake = m.shake && s.phase !== 'failing' && s.phase !== 'start' ? m.shake * Math.min(1, s.phaseT / 4) * 0.25 : s.phase === 'failing' ? s.fx.shake : 0;

  switch (s.phase) {
    case 'start': {
      if (f?.id === 'NO_START') { once(s, 'st', 'Master ON — starter engaged'); if (s.phaseT > 1) trigger(s); break; }
      once(s, 'st', 'Master ON — starter engaged');
      v.prop = approach(v.prop, s.phaseT < 0.8 ? 12 : 70, 50, dt);
      if (s.phaseT > 1.2) once(s, 'st2', 'Engine running — checks normal');
      if (s.phaseT > 2.6) {
        setPhase(s, 'roll');
        ev(s, 'Full power — brakes released');
        if (f?.trigger.kind === 'start') trigger(s);
      }
      break;
    }
    case 'roll': {
      v.prop = approach(v.prop, 140, 80, dt);
      v.throttle = approach(v.throttle, 1, 2, dt);
      s.speed = Math.min(s.speed + accel * dt, 36);
      if (f?.trigger.kind === 'speed' && s.speed >= f.trigger.v) { trigger(s); break; }
      if (s.speed >= liftoff) {
        setPhase(s, 'rotate');
        ev(s, 'Rotate');
        if (f?.trigger.kind === 'rotate') trigger(s);
      }
      break;
    }
    case 'rotate': {
      s.speed = Math.min(s.speed + accel * 0.5 * dt, 36);
      v.yokePitch = 0.8;
      s.pitch = approach(s.pitch, deg(9), deg(7), dt);
      if (s.pitch > deg(6)) {
        s.airborne = true;
        s.vy = approach(s.vy, f?.mode === 'sink' ? climbRate(f) : 6, 4, dt);
      }
      if (s.pos.y > 3) { setPhase(s, 'climb'); ev(s, 'Lift-off — positive climb'); }
      checkAlt(s);
      break;
    }
    case 'climb': {
      const sink = f?.mode === 'sink';
      v.yokePitch = 0.3;
      if (sink) {
        s.speed = approach(s.speed, 29, 2, dt);
        s.vy = s.pos.y < 7 ? climbRate(f) : approach(s.vy, Math.sin(s.t * 2) * 0.4, 2, dt);
        s.pitch = approach(s.pitch, deg(7) + Math.sin(s.t * 2.3) * deg(1.5), deg(5), dt);
        if (s.phaseT > 2) once(s, 'sk', 'Not climbing! Stall horn — trees ahead', 'bad');
      } else {
        s.speed = approach(s.speed, 34, 2, dt);
        s.vy = approach(s.vy, 6, 3, dt);
        s.pitch = approach(s.pitch, deg(10), deg(4), dt);
      }
      if (s.pos.y > 60) once(s, 'c200', 'Passing 200 ft — climbing normally');
      if (s.pos.y >= 110) { setPhase(s, 'cruise'); ev(s, 'Levelling off at 360 ft — cruise'); }
      v.yokeRoll = 0;
      checkAlt(s);
      break;
    }
    case 'cruise': {
      s.cruiseT += dt;
      v.yokePitch = 0;
      s.vy = approach(s.vy, 0, 3, dt);
      s.pitch = approach(s.pitch, deg(1), deg(4), dt);
      s.speed = approach(s.speed, 48, 2, dt);
      s.roll = approach(s.roll, s.cruiseT > 2 ? deg(22) : 0, deg(12), dt);
      v.yokeRoll = s.cruiseT > 2 && s.roll < deg(20) ? 0.3 : 0;
      v.prop = approach(v.prop, 125, 40, dt);
      if (s.cruiseT > 3) once(s, 'tr', 'Turning onto the downwind leg');
      if (f?.trigger.kind === 'cruise' && s.cruiseT >= f.trigger.v) { trigger(s); break; }
      if (!f && s.cruiseT > 11) { ev(s, 'Test flight complete — the AERO-180 flies!', 'good'); end(s, 'success'); }
      break;
    }
    case 'failing':
      failStep(s, dt);
      break;
  }
  if ((s.phase as Phase) === 'ended') { gauges(s); return; }
  integrate(s, dt);
  checkImpact(s);
  gauges(s);
}

function checkAlt(s: Sim) {
  const f = s.fault;
  if (f && f.trigger.kind === 'alt' && s.airborne && s.pos.y >= f.trigger.v) trigger(s);
}

function integrate(s: Sim, dt: number) {
  if (s.airborne && s.speed > 5) s.yaw += (-9.81 * Math.tan(clamp(s.roll, -1.3, 1.3)) / Math.max(s.speed, 12)) * dt;
  s.yaw += s.yawRate * dt;
  s.pos.x += Math.sin(s.yaw) * s.speed * dt;
  s.pos.z += Math.cos(s.yaw) * s.speed * dt;
  if (s.scriptY) return;
  if (s.airborne) s.pos.y += s.vy * dt;
  else s.pos.y = approach(s.pos.y, s.groundY, 2, dt);
}

function checkImpact(s: Sim) {
  if (s.phase === 'ended') return;
  if (s.pos.z > TREE_Z - 4 && s.pos.z < TREE_Z + 14 && s.pos.y < TREE_H && Math.abs(s.pos.x) < 220 && s.speed > 2) {
    crash(s, 'Impact with the treeline beyond the runway');
    return;
  }
  if (s.airborne && !s.scriptY && s.pos.y <= 0) {
    const hard = s.vy < -3.5 || Math.abs(s.roll) > 0.5 || s.pitch < -0.25;
    if (hard) crash(s, s.vy < -12 ? 'Ground impact' : 'Crash-landed — aircraft destroyed');
    else { s.pos.y = 0; s.vy = 0; s.airborne = false; }
  }
}

function gauges(s: Sim) {
  const v = s.vis;
  v.asi = s.fault?.id === 'BLOCKED_PITOT' ? (s.airborne ? s.pos.y * 1.25 : 0) : Math.abs(s.speed) * 1.944;
  v.alt = Math.max(0, s.pos.y) * 3.28;
  v.rpm = (v.prop / 140) * 2500;
  v.vsi = s.vy * 196.85;
  if (s.phase !== 'failing' || s.fault?.id !== 'NOSE_HEAVY') v.elevator = -v.yokePitch * 0.35;
}

/** the active simulation, shared with the HTML HUD */
export const simHolder: { s: Sim | null } = { s: null };
