// ─────────────────────────────────────────────────────────────
//  SKYFORGE — game data: stations, parts, configs, faults, manual
// ─────────────────────────────────────────────────────────────

export type Vec3 = [number, number, number];

export type FaultId =
  | 'NO_START' | 'FUEL_OFF' | 'GEAR_COLLAPSE' | 'REVERSED_THRUST' | 'WATER_IN_FUEL'
  | 'PROP_OVERSPEED' | 'PROP_STRIKE' | 'RUNWAY_EXCURSION' | 'OVERWEIGHT' | 'OVERWEIGHT_FUEL'
  | 'INSUFFICIENT_LIFT' | 'CONTROL_LOCK' | 'NOSE_HEAVY' | 'REVERSED_ELEVATOR' | 'SPAR_CRACK'
  | 'AFT_CG' | 'ROLL_DIVERGENCE' | 'REVERSED_AILERON' | 'HINGE_JAM' | 'UNDERPOWERED'
  | 'FLAP_DRAG' | 'PITCH_OSCILLATION' | 'BLOCKED_PITOT' | 'DETONATION' | 'ENGINE_VIBRATION'
  | 'WING_FLUTTER' | 'ELECTRICAL_FIRE' | 'TAIL_SEPARATION' | 'PIN_WALKOUT' | 'FUEL_STARVATION';

export type CrashMode =
  | 'noStart' | 'collapse' | 'veer' | 'reverse' | 'abort' | 'overrun' | 'hop' | 'noseDown'
  | 'overRotate' | 'stallSpin' | 'rollOver' | 'wingFail' | 'engineOut' | 'fire' | 'tailFail' | 'sink';

export type Trigger =
  | { kind: 'start' }
  | { kind: 'speed'; v: number }      // during takeoff roll, at airspeed (m/s)
  | { kind: 'rotate' }
  | { kind: 'alt'; v: number }        // altitude in metres
  | { kind: 'cruise'; v: number };    // seconds into cruise

export interface Fault {
  id: FaultId;
  title: string;
  phase: string;
  mode: CrashMode;
  trigger: Trigger;
  /** modifiers applied from the start of the flight when this fault is the primary one */
  mods?: { accel?: number; climb?: number; liftoff?: number; shake?: number; rollRate?: number; smoke?: string; detach?: 'wingL' | 'aileronL' | 'engine' | 'tail' | 'prop' };
  happened: string; // what the pilot/observers saw
  cause: string;    // the engineering reason
  fix: string;      // what the manual says
}

const F = (f: Fault) => f;

export const FAULTS: Record<FaultId, Fault> = {
  NO_START: F({
    id: 'NO_START', title: 'Engine would not crank', phase: 'Engine start', mode: 'noStart', trigger: { kind: 'start' },
    happened: 'The starter clicked and turned the propeller a few degrees, then stopped. The engine never fired. The aircraft never left the ramp.',
    cause: 'A 6 V battery was installed in a 12 V aircraft. The starter motor needs 12 V to turn the engine over against compression.',
    fix: 'Manual §8: the electrical system is 12 V. Install the 12 V / 35 Ah battery only.',
  }),
  REVERSED_THRUST: F({
    id: 'REVERSED_THRUST', title: 'Propeller pushed the aircraft backwards', phase: 'Takeoff roll', mode: 'reverse', trigger: { kind: 'start' },
    happened: 'At full throttle the aircraft crept backwards off the hold line instead of accelerating down the runway.',
    cause: 'The propeller was mounted back-to-front. A blade is an airfoil; with the cambered face toward the pilot it pulls the wrong way and makes almost no useful thrust.',
    fix: 'Manual §4: cambered (curved) face of the blades points FORWARD, flat face toward the pilot.',
  }),
  GEAR_COLLAPSE: F({
    id: 'GEAR_COLLAPSE', title: 'Main landing gear collapsed', phase: 'Takeoff roll', mode: 'collapse', trigger: { kind: 'speed', v: 7 },
    happened: 'A few seconds into the roll the main gear legs bent outwards. The belly and wingtips scraped the runway in a shower of sparks.',
    cause: 'The LG-450 gear is rated for 450 kg. The loaded aircraft weighs about 1,050 kg — more than double the rating. The legs yielded under bump loads.',
    fix: 'Manual §1: gear rating must be at least the maximum take-off weight (1,100 kg).',
  }),
  FUEL_OFF: F({
    id: 'FUEL_OFF', title: 'Engine starved — fuel selector OFF', phase: 'Takeoff roll', mode: 'abort', trigger: { kind: 'speed', v: 9 }, mods: { detach: undefined },
    happened: 'The engine started and ran on the fuel already in the lines, then coughed and stopped early in the takeoff roll. The aircraft coasted to a halt.',
    cause: 'The fuel selector valve was left OFF, so no fuel could flow from the tanks to the engine.',
    fix: 'Manual §9: pre-flight checklist — fuel selector to BOTH before engine start.',
  }),
  PROP_STRIKE: F({
    id: 'PROP_STRIKE', title: 'Propeller struck the runway', phase: 'Takeoff roll', mode: 'abort', trigger: { kind: 'speed', v: 14 }, mods: { detach: 'prop' },
    happened: 'The nose dipped over a runway joint and the propeller tips hit the asphalt. Blade fragments flew off and the engine stopped instantly.',
    cause: 'The 86-inch propeller leaves almost no ground clearance on this airframe. Normal nose-gear compression is enough to bring the tips into the runway.',
    fix: 'Manual §4: propeller diameter 74 in — required for the 23 cm minimum ground clearance.',
  }),
  RUNWAY_EXCURSION: F({
    id: 'RUNWAY_EXCURSION', title: 'Veered off the runway', phase: 'Takeoff roll', mode: 'veer', trigger: { kind: 'speed', v: 12 },
    happened: 'The aircraft swung left as power came up. The pilot pressed the rudder pedals but the nose wheel did not respond. It left the runway into the grass and nosed over.',
    cause: 'The nose-wheel steering link was not connected. On the ground, at low speed, the rudder is not effective — the pedals steer through the nose wheel.',
    fix: 'Manual §1: connect and pin the nose-wheel steering link.',
  }),
  WATER_IN_FUEL: F({
    id: 'WATER_IN_FUEL', title: 'Water in the fuel — engine quit', phase: 'Takeoff roll', mode: 'abort', trigger: { kind: 'speed', v: 18 }, mods: { smoke: '#d8d8d8' },
    happened: 'The engine stumbled, ran rough, and died at full power halfway through the roll. The takeoff was aborted.',
    cause: 'The drum had not passed its sump check. Water is heavier than fuel, settled at the bottom of the tank and reached the engine first.',
    fix: 'Manual §5: only use fuel that has passed a sump (water drain) check.',
  }),
  PROP_OVERSPEED: F({
    id: 'PROP_OVERSPEED', title: 'Engine over-speed failure', phase: 'Takeoff roll', mode: 'abort', trigger: { kind: 'speed', v: 22 }, mods: { smoke: '#555555' },
    happened: 'The engine screamed far past red-line, a valve failed and oil smoke poured from the cowling. The engine seized.',
    cause: 'The 58-inch propeller is too small to load the engine. Without enough resistance the engine over-revved beyond its 2,700 RPM limit.',
    fix: 'Manual §4: propeller diameter 74 in — matched to the 180 hp engine.',
  }),
  OVERWEIGHT: F({
    id: 'OVERWEIGHT', title: 'Too heavy to fly — runway overrun', phase: 'Takeoff roll', mode: 'overrun', trigger: { kind: 'rotate' }, mods: { accel: 0.58 },
    happened: 'Acceleration was sluggish. At rotation speed the aircraft would not unstick. It ran off the end of the runway and into the boundary trees.',
    cause: 'The LG-2500 heavy-duty gear adds 95 kg of steel. That pushed the aircraft well above its 1,100 kg maximum take-off weight.',
    fix: 'Manual §1: approved gear weighs no more than 40 kg. Heavier gear eats the weight margin.',
  }),
  OVERWEIGHT_FUEL: F({
    id: 'OVERWEIGHT_FUEL', title: 'Fuel overload — could not climb', phase: 'Initial climb', mode: 'sink', trigger: { kind: 'alt', v: 9999 }, mods: { accel: 0.72, climb: 0.9 },
    happened: 'The take-off roll was very long. The aircraft staggered into the air but hung just above the ground and flew into the trees past the runway end.',
    cause: 'More than 140 L of fuel was loaded. Fuel weighs 0.72 kg per litre; the extra fuel put the aircraft over maximum take-off weight.',
    fix: 'Manual §5: fuel quantity between 110 L and 140 L.',
  }),
  CONTROL_LOCK: F({
    id: 'CONTROL_LOCK', title: 'Controls locked — could not rotate', phase: 'Rotation', mode: 'overrun', trigger: { kind: 'rotate' },
    happened: 'At rotation speed the pilot pulled back but the yoke would not move. The aircraft ran out of runway and hit the boundary fence and trees.',
    cause: 'The red control-lock pin was still in the yoke shaft. It locks the elevator and ailerons so wind cannot move them while parked.',
    fix: 'Manual §9: pre-flight checklist — REMOVE the control lock.',
  }),
  NOSE_HEAVY: F({
    id: 'NOSE_HEAVY', title: 'Nose too heavy — nose gear failure', phase: 'Rotation', mode: 'noseDown', trigger: { kind: 'rotate' },
    happened: 'The pilot pulled back but the nose would not lift. The nose gear buckled and the propeller dug into the runway.',
    cause: 'The AE-300 engine weighs 210 kg — 85 kg more than the design engine. The centre of gravity moved forward beyond the limit; the elevator could not raise the nose.',
    fix: 'Manual §3: 180 hp class engine with dry weight of 130 kg or less.',
  }),
  REVERSED_ELEVATOR: F({
    id: 'REVERSED_ELEVATOR', title: 'Elevator reversed — nose slammed down', phase: 'Rotation', mode: 'noseDown', trigger: { kind: 'rotate' },
    happened: 'At rotation the pilot pulled back and the nose pitched DOWN hard. The nose gear collapsed and the propeller struck the runway.',
    cause: 'The elevator cables were crossed. Pulling the yoke lowered the elevator instead of raising it — every input did the opposite.',
    fix: 'Manual §6: NORMAL routing — yoke back must raise the elevator trailing edge. Always check direction.',
  }),
  SPAR_CRACK: F({
    id: 'SPAR_CRACK', title: 'Wing spar fractured at lift-off', phase: 'Rotation', mode: 'wingFail', trigger: { kind: 'alt', v: 2.5 }, mods: { detach: 'wingL', rollRate: 2.2 },
    happened: 'The moment the wings took the weight of the aircraft, the left wing folded upward at the root. The aircraft rolled over just above the runway.',
    cause: 'The spar bolts were over-torqued. Overtightening crushed the spar fitting and started a crack, which failed at the first real flight load.',
    fix: 'Manual §2: spar bolt torque 45 Nm (±5). Not less — and not more.',
  }),
  AFT_CG: F({
    id: 'AFT_CG', title: 'Tail-heavy — over-rotation and stall', phase: 'Rotation', mode: 'overRotate', trigger: { kind: 'rotate' },
    happened: 'The nose leapt up on its own and the tail scraped the runway. The aircraft climbed steeply, ran out of speed, stalled and fell back to the ground.',
    cause: 'The battery was mounted in the aft baggage bay. 13 kg far behind the wing moved the centre of gravity behind the aft limit — the aircraft became unstable in pitch.',
    fix: 'Manual §8: mount the battery at the FIREWALL position. It is part of the balance calculation.',
  }),
  INSUFFICIENT_LIFT: F({
    id: 'INSUFFICIENT_LIFT', title: 'Not enough wing — could not stay airborne', phase: 'Rotation', mode: 'hop', trigger: { kind: 'rotate' },
    happened: 'The aircraft lifted off briefly, wallowed, and settled back onto the runway. It bounced several times and overran into the grass.',
    cause: 'The W-7 wing (7 m span) is designed for a 700 kg aircraft. It has 30% less area than needed and cannot make enough lift at a safe speed.',
    fix: 'Manual §2: wing part W-10, 10.0 m span, +3° dihedral.',
  }),
  REVERSED_AILERON: F({
    id: 'REVERSED_AILERON', title: 'Ailerons reversed — rolled into the ground', phase: 'Initial climb', mode: 'rollOver', trigger: { kind: 'alt', v: 4 }, mods: { rollRate: 1.4 },
    happened: 'Just after lift-off a gust lifted the right wing. The pilot corrected — and the roll got worse. The left wingtip hit the ground and the aircraft cartwheeled.',
    cause: 'The aileron cables were crossed. Turning the yoke left raised the RIGHT aileron, so every correction made the roll steeper.',
    fix: 'Manual §7: NORMAL routing — yoke left must raise the LEFT aileron. Always check direction.',
  }),
  ROLL_DIVERGENCE: F({
    id: 'ROLL_DIVERGENCE', title: 'Unstable wing — spiral dive', phase: 'Initial climb', mode: 'rollOver', trigger: { kind: 'alt', v: 12 }, mods: { rollRate: 0.6 },
    happened: 'After take-off the aircraft kept slowly rolling into a bank on its own. Each correction faded and it wound into a tightening spiral into the ground.',
    cause: 'The W-10A wing has −3° ANHEDRAL (tips lower than root). Without dihedral the aircraft has no natural tendency to level its wings.',
    fix: 'Manual §2: +3° dihedral — wing tips higher than the root.',
  }),
  UNDERPOWERED: F({
    id: 'UNDERPOWERED', title: 'Underpowered — hit trees after take-off', phase: 'Initial climb', mode: 'sink', trigger: { kind: 'alt', v: 9999 }, mods: { accel: 0.45, climb: 0.7 },
    happened: 'The take-off roll used almost the whole runway. The aircraft lifted off but climbed so slowly that it clipped the treeline beyond the runway.',
    cause: 'The AE-95 engine makes 95 hp — barely half the 180 hp the airframe was designed for. There was not enough excess power to climb.',
    fix: 'Manual §3: 180 hp class engine.',
  }),
  FLAP_DRAG: F({
    id: 'FLAP_DRAG', title: 'Full flaps — too much drag to climb', phase: 'Initial climb', mode: 'sink', trigger: { kind: 'alt', v: 9999 }, mods: { accel: 0.82, climb: 0.85, liftoff: 24 },
    happened: 'The aircraft lifted off early and slowly, then refused to climb above treetop height. It mushed into the trees with the stall horn blaring.',
    cause: 'Flaps were at 40° (landing setting). Full flap adds a lot of drag. Above 10° the flaps make drag faster than they help with lift.',
    fix: 'Manual §9: take-off flaps 10°.',
  }),
  PITCH_OSCILLATION: F({
    id: 'PITCH_OSCILLATION', title: 'Tail too small — pitch oscillation', phase: 'Initial climb', mode: 'stallSpin', trigger: { kind: 'alt', v: 10 },
    happened: 'After lift-off the nose bobbed up and down in growing swings. On one large pitch-up the aircraft stalled and dropped a wing.',
    cause: 'The T-120 tailplane is undersized. A small horizontal tail cannot damp pitch motion, so every bump grows instead of fading.',
    fix: 'Manual §6: install tailplane T-200 only.',
  }),
  BLOCKED_PITOT: F({
    id: 'BLOCKED_PITOT', title: 'False airspeed — stalled in the climb', phase: 'Climb', mode: 'stallSpin', trigger: { kind: 'alt', v: 30 },
    happened: 'The airspeed indicator stayed near zero on the roll, then rose as the aircraft climbed. Believing the aircraft was too fast, the pilot raised the nose until it stalled and spun.',
    cause: 'The pitot tube cover was left on. With the pitot blocked, the airspeed indicator behaves like an altimeter — it shows climbing as more speed.',
    fix: 'Manual §9: pre-flight checklist — REMOVE the pitot tube cover (red “Remove before flight” streamer).',
  }),
  DETONATION: F({
    id: 'DETONATION', title: 'Wrong fuel — engine detonation', phase: 'Climb', mode: 'engineOut', trigger: { kind: 'alt', v: 25 }, mods: { smoke: '#1a1a1a' },
    happened: 'The engine started fine on the fuel left in the lines. In the climb it began knocking, black smoke streamed out, and power dropped to nothing.',
    cause: 'Jet-A (kerosene) was loaded into a piston engine designed for 100LL avgas. Kerosene burns uncontrollably (detonation) in a spark-ignition engine.',
    fix: 'Manual §5: aviation gasoline 100LL (blue) ONLY.',
  }),
  ENGINE_VIBRATION: F({
    id: 'ENGINE_VIBRATION', title: 'Engine shook itself off its mount', phase: 'Climb', mode: 'engineOut', trigger: { kind: 'alt', v: 50 }, mods: { shake: 1, detach: 'engine' },
    happened: 'Vibration grew from the moment of full power. In the climb the engine mount cracked and the engine tore away. The aircraft pitched up and fell.',
    cause: 'The rubber vibration isolators were skipped. Without them the engine shakes the steel mount until metal fatigue cracks it.',
    fix: 'Manual §3: always fit the rubber vibration isolators between engine and mount.',
  }),
  HINGE_JAM: F({
    id: 'HINGE_JAM', title: 'Aileron hinge jammed in a bank', phase: 'Climb', mode: 'rollOver', trigger: { kind: 'alt', v: 45 }, mods: { rollRate: 0.45 },
    happened: 'During the first turn the ailerons froze. The aircraft stayed in its bank, the bank slowly steepened, and it spiralled down.',
    cause: 'Aluminium hinge pins are too soft for this job. One sheared and bent, locking the aileron at an angle.',
    fix: 'Manual §7: AN steel hinge pins secured with cotter pins.',
  }),
  WING_FLUTTER: F({
    id: 'WING_FLUTTER', title: 'Wing flutter — wing separated', phase: 'Climb', mode: 'wingFail', trigger: { kind: 'alt', v: 70 }, mods: { shake: 0.6, detach: 'wingL', rollRate: 1.6 },
    happened: 'As speed built in the climb the left wing began to buzz and twist. Within seconds the oscillation grew violent and the wing tore off.',
    cause: 'The spar bolts were under-torqued. The loose joint let the wing twist and bend, which fed flutter — a self-exciting oscillation.',
    fix: 'Manual §2: spar bolt torque 45 Nm (±5).',
  }),
  ELECTRICAL_FIRE: F({
    id: 'ELECTRICAL_FIRE', title: 'Electrical fire in the cockpit', phase: 'Climb', mode: 'fire', trigger: { kind: 'alt', v: 90 }, mods: { smoke: '#9a9a9a' },
    happened: 'Smoke came from behind the instrument panel during the climb. The radios died and the pilot made an emergency descent, crash-landing in a field.',
    cause: 'A 24 V battery was wired into a 12 V system. The double voltage overheated the wiring and burned out the avionics.',
    fix: 'Manual §8: 12 V / 35 Ah battery only.',
  }),
  TAIL_SEPARATION: F({
    id: 'TAIL_SEPARATION', title: 'Cracked tailplane separated', phase: 'Cruise', mode: 'tailFail', trigger: { kind: 'cruise', v: 2 }, mods: { detach: 'tail' },
    happened: 'In level cruise there was a loud bang and the tailplane broke away. With no tail the aircraft nosed straight down.',
    cause: 'The installed tailplane carried a RED inspection tag. It had been rejected for a fatigue crack, which grew under flight loads until it failed.',
    fix: 'Manual §6: RED tag = rejected part, never install. Only GREEN-tagged parts are serviceable.',
  }),
  PIN_WALKOUT: F({
    id: 'PIN_WALKOUT', title: 'Hinge pin walked out — aileron lost', phase: 'Cruise', mode: 'wingFail', trigger: { kind: 'cruise', v: 4 }, mods: { detach: 'aileronL', rollRate: 0.9 },
    happened: 'In cruise the left aileron started fluttering. Moments later it ripped away and the aircraft rolled into a spiral dive.',
    cause: 'Steel pins were used but without cotter pins. Vibration slowly worked the hinge pins out of their holes.',
    fix: 'Manual §7: hinge pins must be secured with cotter pins.',
  }),
  FUEL_STARVATION: F({
    id: 'FUEL_STARVATION', title: 'Ran out of fuel', phase: 'Cruise', mode: 'engineOut', trigger: { kind: 'cruise', v: 7 },
    happened: 'In cruise the engine went quiet and the propeller windmilled to a stop. The aircraft glided down and crash-landed short of any field.',
    cause: 'Less than 110 L of fuel was loaded. The flight plan needs 80 L for the trip plus a 30 L reserve.',
    fix: 'Manual §5: minimum 110 L (trip 80 L + reserve 30 L).',
  }),
};

/** rough time the fault would bite on a normal timeline — used to pick the primary crash cause */
export function faultOrder(f: Fault): number {
  const t = f.trigger;
  if (f.mode === 'sink') return 13;
  switch (t.kind) {
    case 'start': return f.id === 'NO_START' ? 0 : 1;
    case 'speed': return 3 + t.v / 6;
    case 'rotate': return 8;
    case 'alt': return 9.5 + t.v / 6;
    case 'cruise': return 30 + t.v;
  }
}

// ─────────────────────────── stations ───────────────────────────

export interface PartOption {
  id: string;
  name: string;
  specs: string[];
  tag?: 'green' | 'red';
  fault?: FaultId;
}

export interface ChoiceOpt { value: string; label: string; fault?: FaultId }

export interface ConfigDef {
  id: string;
  label: string;
  kind: 'choice' | 'slider';
  options?: ChoiceOpt[];
  min?: number; max?: number; step?: number; unit?: string;
  initial: string | number | null; // null = must be chosen
  evaluate?: (v: number) => FaultId | null;
  /** where in the 3D scene this is operated */
  where: 'outside' | 'inside';
}

export interface StationDef {
  id: StationId;
  n: number;
  title: string;
  short: string;
  task: string;
  part?: { label: string; options: PartOption[] };
  configs: ConfigDef[];
  cam: { pos: Vec3; target: Vec3 };
  inside?: boolean;
  xray?: boolean;
}

export type StationId = 'gear' | 'wings' | 'engine' | 'prop' | 'fuel' | 'tail' | 'ailerons' | 'electrical' | 'preflight';

export const STATIONS: StationDef[] = [
  {
    id: 'gear', n: 1, title: 'Landing Gear', short: 'Gear',
    task: 'Fit the main and nose landing gear to the airframe, then set up the nose-wheel steering.',
    part: {
      label: 'Landing gear set',
      options: [
        { id: 'LG-450', name: 'LG-450 Light Gear', specs: ['Load rating: 450 kg', 'Set weight: 18 kg', 'Spring-steel legs'], tag: 'green', fault: 'GEAR_COLLAPSE' },
        { id: 'LG-1200', name: 'LG-1200 Trainer Gear', specs: ['Load rating: 1,200 kg', 'Set weight: 34 kg', 'Spring-steel legs'], tag: 'green' },
        { id: 'LG-2500', name: 'LG-2500 Heavy Gear', specs: ['Load rating: 2,500 kg', 'Set weight: 129 kg', 'Oleo struts'], tag: 'green', fault: 'OVERWEIGHT' },
      ],
    },
    configs: [
      { id: 'steer', label: 'Nose-wheel steering link', kind: 'choice', initial: null, where: 'outside',
        options: [{ value: 'connected', label: 'Connect & pin' }, { value: 'loose', label: 'Leave free-castering', fault: 'RUNWAY_EXCURSION' }] },
    ],
    cam: { pos: [3.6, 0.7, 5.2], target: [0, 0.6, 1.4] },
  },
  {
    id: 'wings', n: 2, title: 'Wings', short: 'Wings',
    task: 'Mount the left and right wings to the centre-section and torque the main spar bolts.',
    part: {
      label: 'Wing pair',
      options: [
        { id: 'W-10A', name: 'W-10A Wing Pair', specs: ['Span: 10.0 m', 'Dihedral: −3°', 'For: aerobatic variant'], tag: 'green', fault: 'ROLL_DIVERGENCE' },
        { id: 'W-7', name: 'W-7 Wing Pair', specs: ['Span: 7.0 m', 'Dihedral: +3°', 'For: 700 kg airframe'], tag: 'green', fault: 'INSUFFICIENT_LIFT' },
        { id: 'W-10', name: 'W-10 Wing Pair', specs: ['Span: 10.0 m', 'Dihedral: +3°', 'For: 1,100 kg airframe'], tag: 'green' },
      ],
    },
    configs: [
      { id: 'torque', label: 'Main spar bolt torque', kind: 'slider', min: 0, max: 100, step: 1, unit: 'Nm', initial: 0, where: 'outside',
        evaluate: (v) => (v < 40 ? 'WING_FLUTTER' : v > 50 ? 'SPAR_CRACK' : null) },
    ],
    cam: { pos: [6.5, 4.2, 4.2], target: [2.4, 1.0, 0.9] },
  },
  {
    id: 'engine', n: 3, title: 'Engine', short: 'Engine',
    task: 'Hang the engine on the engine mount at the firewall.',
    part: {
      label: 'Engine',
      options: [
        { id: 'AE-180', name: 'AeroLyte AE-180', specs: ['Power: 180 hp', 'Dry weight: 125 kg', '4-cyl. avgas'], tag: 'green' },
        { id: 'AE-300', name: 'AeroLyte AE-300', specs: ['Power: 300 hp', 'Dry weight: 210 kg', '6-cyl. avgas'], tag: 'green', fault: 'NOSE_HEAVY' },
        { id: 'AE-95', name: 'AeroLyte AE-95', specs: ['Power: 95 hp', 'Dry weight: 82 kg', '4-cyl. avgas'], tag: 'green', fault: 'UNDERPOWERED' },
      ],
    },
    configs: [
      { id: 'isolators', label: 'Rubber vibration isolators', kind: 'choice', initial: null, where: 'outside',
        options: [{ value: 'fitted', label: 'Fit isolators' }, { value: 'skipped', label: 'Bolt engine direct to mount', fault: 'ENGINE_VIBRATION' }] },
    ],
    cam: { pos: [2.8, 2.3, 5.4], target: [0, 1.35, 2.6] },
  },
  {
    id: 'prop', n: 4, title: 'Propeller', short: 'Prop',
    task: 'Bolt the propeller and spinner to the engine crankshaft flange.',
    part: {
      label: 'Propeller',
      options: [
        { id: 'P-86', name: 'P-86 Two-blade', specs: ['Diameter: 86 in', 'Fixed pitch', 'Ground clearance: 8 cm'], tag: 'green', fault: 'PROP_STRIKE' },
        { id: 'P-74', name: 'P-74 Two-blade', specs: ['Diameter: 74 in', 'Fixed pitch', 'Ground clearance: 23 cm'], tag: 'green' },
        { id: 'P-58', name: 'P-58 Two-blade', specs: ['Diameter: 58 in', 'Fixed pitch', 'Ground clearance: 38 cm'], tag: 'green', fault: 'PROP_OVERSPEED' },
      ],
    },
    configs: [
      { id: 'orient', label: 'Blade orientation', kind: 'choice', initial: null, where: 'outside',
        options: [{ value: 'camber-fwd', label: 'Curved face forward' }, { value: 'flat-fwd', label: 'Flat face forward', fault: 'REVERSED_THRUST' }] },
    ],
    cam: { pos: [2.0, 1.7, 6.6], target: [0, 1.35, 3.3] },
  },
  {
    id: 'fuel', n: 5, title: 'Fuel System', short: 'Fuel',
    task: 'Fill the wing tanks for the test flight. The view switches to X-ray so you can see the tanks.',
    xray: true,
    part: {
      label: 'Fuel drum',
      options: [
        { id: 'JETA', name: 'Drum B — Jet-A1', specs: ['Colour: clear / straw', 'Sump check: PASSED', 'Kerosene'], tag: 'green', fault: 'DETONATION' },
        { id: '100LL-W', name: 'Drum C — Avgas 100LL', specs: ['Colour: blue', 'Sump check: NOT DONE', 'Stored outdoors'], tag: 'green', fault: 'WATER_IN_FUEL' },
        { id: '100LL', name: 'Drum A — Avgas 100LL', specs: ['Colour: blue', 'Sump check: PASSED', 'Stored indoors'], tag: 'green' },
      ],
    },
    configs: [
      { id: 'qty', label: 'Fuel quantity', kind: 'slider', min: 0, max: 160, step: 5, unit: 'L', initial: 0, where: 'outside',
        evaluate: (v) => (v < 110 ? 'FUEL_STARVATION' : v > 140 ? 'OVERWEIGHT_FUEL' : null) },
    ],
    cam: { pos: [4.6, 4.6, 2.6], target: [1.6, 0.9, 0.9] },
  },
  {
    id: 'tail', n: 6, title: 'Tail & Elevator', short: 'Tail',
    task: 'Install the tailplane and fin, then route the elevator control cables from the cockpit.',
    part: {
      label: 'Tailplane assembly',
      options: [
        { id: 'T-200-R', name: 'T-200 Tailplane (S/N 0419)', specs: ['Span: 3.4 m', 'Tag: RED — crack found', 'Weight: 14 kg'], tag: 'red', fault: 'TAIL_SEPARATION' },
        { id: 'T-120', name: 'T-120 Tailplane', specs: ['Span: 2.2 m', 'Tag: GREEN', 'Weight: 9 kg'], tag: 'green', fault: 'PITCH_OSCILLATION' },
        { id: 'T-200', name: 'T-200 Tailplane (S/N 0533)', specs: ['Span: 3.4 m', 'Tag: GREEN', 'Weight: 14 kg'], tag: 'green' },
      ],
    },
    configs: [
      { id: 'elev', label: 'Elevator cable routing', kind: 'choice', initial: null, where: 'outside',
        options: [{ value: 'normal', label: 'Normal — yoke back = elevator UP' }, { value: 'crossed', label: 'Crossed — yoke back = elevator DOWN', fault: 'REVERSED_ELEVATOR' }] },
    ],
    cam: { pos: [4.6, 3.2, -8.4], target: [0, 1.7, -3.8] },
  },
  {
    id: 'ailerons', n: 7, title: 'Ailerons', short: 'Ailerons',
    task: 'Hang the ailerons on their hinges and connect the aileron cables.',
    part: {
      label: 'Hinge pin kit',
      options: [
        { id: 'AL', name: 'Aluminium hinge pins', specs: ['Material: 6061 aluminium', 'Retention: cotter pin', 'Light weight'], tag: 'green', fault: 'HINGE_JAM' },
        { id: 'AN-C', name: 'AN steel hinge pins', specs: ['Material: AN steel', 'Retention: cotter pin', 'Standard hardware'], tag: 'green' },
        { id: 'AN', name: 'AN steel hinge pins (quick-fit)', specs: ['Material: AN steel', 'Retention: none (press-fit)', 'Faster to install'], tag: 'green', fault: 'PIN_WALKOUT' },
      ],
    },
    configs: [
      { id: 'ail', label: 'Aileron cable routing', kind: 'choice', initial: null, where: 'outside',
        options: [{ value: 'normal', label: 'Normal — yoke left = LEFT aileron up' }, { value: 'crossed', label: 'Crossed — yoke left = RIGHT aileron up', fault: 'REVERSED_AILERON' }] },
    ],
    cam: { pos: [7.2, 3.6, -1.6], target: [3.6, 1.1, 0.1] },
  },
  {
    id: 'electrical', n: 8, title: 'Electrical & Battery', short: 'Battery',
    task: 'Install the aircraft battery and choose its mounting position. The view switches to X-ray.',
    xray: true,
    part: {
      label: 'Battery',
      options: [
        { id: 'B24', name: 'PowerCell 24 V', specs: ['24 V / 18 Ah', 'Weight: 13 kg', 'Sealed lead-acid'], tag: 'green', fault: 'ELECTRICAL_FIRE' },
        { id: 'B12', name: 'PowerCell 12 V', specs: ['12 V / 35 Ah', 'Weight: 13 kg', 'Sealed lead-acid'], tag: 'green' },
        { id: 'B6', name: 'PowerCell 6 V', specs: ['6 V / 60 Ah', 'Weight: 13 kg', 'Sealed lead-acid'], tag: 'green', fault: 'NO_START' },
      ],
    },
    configs: [
      { id: 'loc', label: 'Battery mounting position', kind: 'choice', initial: null, where: 'outside',
        options: [{ value: 'aft', label: 'Aft baggage bay', fault: 'AFT_CG' }, { value: 'firewall', label: 'Firewall (front)' }] },
    ],
    cam: { pos: [3.4, 2.8, 2.2], target: [0, 1.25, 0.4] },
  },
  {
    id: 'preflight', n: 9, title: 'Pre-flight Checklist', short: 'Pre-flight',
    task: 'Climb into the cockpit and set the aircraft up for take-off. Some items are outside the aircraft. Click the items in 3D or use the switches here.',
    inside: true,
    configs: [
      { id: 'fuelsel', label: 'Fuel selector valve', kind: 'choice', initial: 'off', where: 'inside',
        options: [{ value: 'off', label: 'OFF', fault: 'FUEL_OFF' }, { value: 'both', label: 'BOTH' }] },
      { id: 'flaps', label: 'Flap lever', kind: 'choice', initial: 'f40', where: 'inside',
        options: [{ value: 'f10', label: '10°' }, { value: 'f40', label: '40°', fault: 'FLAP_DRAG' }] },
      { id: 'lock', label: 'Control lock (yoke)', kind: 'choice', initial: 'in', where: 'inside',
        options: [{ value: 'in', label: 'Installed', fault: 'CONTROL_LOCK' }, { value: 'out', label: 'Removed' }] },
      { id: 'pitot', label: 'Pitot tube cover (left wing)', kind: 'choice', initial: 'on', where: 'outside',
        options: [{ value: 'on', label: 'On', fault: 'BLOCKED_PITOT' }, { value: 'off', label: 'Removed' }] },
    ],
    cam: { pos: [-0.3, 1.88, 0.75], target: [-0.3, 1.55, 3.2] },
  },
];

export const STATION_BY_ID = Object.fromEntries(STATIONS.map((s) => [s.id, s])) as Record<StationId, StationDef>;

// ─────────────────────────── manual ───────────────────────────

export const MOTTO = 'Read it right. Build it right. Fly it high.';

export const HOW_IT_WORKS: string[] = [
  'You are the lead engineer in the SKYFORGE hangar. A bare AERO-180 trainer fuselage sits on the jig. Your job is to assemble it at 9 stations, in order, and send it on a test flight.',
  'At each station, pick one part from the parts table. Click a part on the 3D table or a card in the right-hand panel. Then press INSTALL, or click the glowing ghost part on the aircraft, to fit it.',
  'Most stations also have a setting to make: a bolt torque, a fuel quantity, a cable routing or a switch. Choose it, then press CONFIRM STATION. A confirmed station is locked, so you cannot go back.',
  'The parts table always has three choices. They look similar, and only one matches the Flight Manual. The station screen does not tell you the specs, so read the manual carefully.',
  'Use the camera bar at the bottom to look at the work: Orbit (drag to rotate, scroll to zoom), Front, Side, Top, Rear, Under, Close-up, Parts table and Cockpit (inside view). X-RAY shows the inside of the aircraft: tanks, cables, battery and engine.',
  'After station 9 the aircraft is rolled out for its test flight. If every step was correct it takes off, climbs and cruises. Every mistake causes its own kind of failure, from a collapsed gear or a reversed control to a fuel problem or a structural break, at a different stage of the flight.',
  'After a crash the accident investigation lists every mistake you made, what it caused, and what the manual says. You have 3 tries. Each new try starts from a bare fuselage.',
  'You can open the manual again from the hangar at any time, but each look costs 50 points. Engineers who know the manual score higher.',
];

export interface ManualSection { n: string; title: string; lines: string[] }

export const MANUAL: ManualSection[] = [
  { n: '0', title: 'Aircraft data — AERO-180 Trainer', lines: [
    'Maximum take-off weight (MTOW): 1,100 kg. Typical loaded weight for the test flight: 1,050 kg.',
    'Engine class: 180 hp, piston, spark ignition. Electrical system: 12 V.',
    'All structural parts carry an inspection tag. GREEN = serviceable. RED = rejected — never install a red-tagged part.',
    'Stations must be completed in order 1 → 9. A confirmed station cannot be reopened.',
  ]},
  { n: '§1', title: 'Landing gear', lines: [
    'The gear load rating must be at least the MTOW (1,100 kg).',
    'The gear set must weigh no more than 40 kg. Extra weight comes straight off the aircraft’s weight margin.',
    'Always connect and pin the nose-wheel steering link. At taxi speeds the rudder does nothing; you steer with the nose wheel.',
  ]},
  { n: '§2', title: 'Wings', lines: [
    'Approved wing: part W-10, span 10.0 m, for the 1,100 kg airframe.',
    'Dihedral must be +3°: the tips sit higher than the root. Dihedral makes the aircraft level its wings by itself.',
    'Main spar bolts: torque to 45 Nm, tolerance ±5 Nm (40–50 Nm). Too loose lets the wing flex and flutter. Too tight crushes and cracks the spar fitting.',
  ]},
  { n: '§3', title: 'Engine', lines: [
    'Install a 180 hp class engine with a dry weight of 130 kg or less. A heavier engine moves the centre of gravity too far forward.',
    'Always fit the rubber vibration isolators between the engine and the steel mount.',
  ]},
  { n: '§4', title: 'Propeller', lines: [
    'Propeller diameter: 74 in. This gives the minimum ground clearance of 23 cm and matches the engine’s power. A bigger prop hits the ground; a smaller one lets the engine over-speed.',
    'Each blade is a small wing. Mount the propeller with the CURVED (cambered) face FORWARD and the flat face toward the pilot.',
  ]},
  { n: '§5', title: 'Fuel', lines: [
    'Use aviation gasoline 100LL (dyed BLUE) only. Never use Jet-A / kerosene (clear or straw colour) in this engine.',
    'Only use fuel that has PASSED a sump check (draining a sample to look for water).',
    'Quantity for the test flight: trip 80 L + reserve 30 L = minimum 110 L. Maximum 140 L, which is the weight limit.',
  ]},
  { n: '§6', title: 'Tail & elevator', lines: [
    'Install tailplane T-200 with a GREEN tag. The T-120 is too small for this airframe.',
    'Elevator cables: NORMAL routing. Pulling the yoke back must RAISE the elevator trailing edge, which brings the nose up.',
  ]},
  { n: '§7', title: 'Ailerons', lines: [
    'Hinge pins: AN steel, secured with cotter pins. Do not use aluminium pins or pins without cotter pins.',
    'Aileron cables: NORMAL routing. Turning the yoke LEFT must raise the LEFT aileron, which rolls the aircraft left.',
  ]},
  { n: '§8', title: 'Electrical', lines: [
    'Battery: 12 V / 35 Ah. A different voltage either cannot crank the engine or overloads the wiring.',
    'Mount the battery at the FIREWALL position. It is part of the balance calculation. Mounted aft, it puts the centre of gravity behind the limit.',
  ]},
  { n: '§9', title: 'Pre-flight checklist', lines: [
    'FUEL SELECTOR — BOTH.',
    'FLAPS — 10° for take-off. 40° is the landing setting.',
    'CONTROL LOCK — REMOVE from the yoke.',
    'PITOT TUBE COVER — REMOVE. It is under the left wing, with a red streamer.',
  ]},
];
