'use client';
import * as THREE from 'three';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { Environment, Html, Lightformer, OrbitControls } from '@react-three/drei';
import { useGame, CamPreset } from '@/lib/store';
import { STATIONS, StationDef, StationId, Vec3 } from '@/lib/gameData';
import { newVis } from '@/lib/vis';
import { Aircraft, BatteryBox, FC, FuelDrum, GhostCtx, PinKit, StationPartModel, XrayCtx, batteryPos } from './Aircraft';
import { sfx } from '@/lib/audio';

// ───────────────────────── camera ─────────────────────────

export function presetView(p: CamPreset, station?: StationDef): { pos: Vec3; target: Vec3 } {
  switch (p) {
    case 'front': return { pos: [0.01, 2.3, 11.5], target: [0, 1.3, 0] };
    case 'side': return { pos: [12, 2.4, -0.2], target: [0, 1.3, -0.4] };
    case 'top': return { pos: [0.01, 15, -0.4], target: [0, 1, -0.4] };
    case 'rear': return { pos: [0.01, 3.3, -13], target: [0, 1.4, 0] };
    case 'under': return { pos: [3.4, 0.2, 5.6], target: [0, 0.95, 0.6] };
    case 'table': return { pos: [0.9, 4.4, 0.75], target: [-5.4, 0.8, 0.75] };
    case 'cockpit': return { pos: [0.27, FC + 0.52, 0.68], target: [0.27, FC + 0.46, 0.82] };
    case 'closeup': return station ? { pos: station.cam.pos, target: station.cam.target } : { pos: [8.5, 5, 9.5], target: [0, 1.2, 0] };
    default: return { pos: [8.5, 5, 9.5], target: [0, 1.2, 0] };
  }
}

function CameraRig({ preset, nonce, station, auto }: { preset: CamPreset; nonce: number; station?: StationDef; auto: boolean }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ctl = useRef<any>(null);
  const { camera } = useThree();
  const anim = useRef<{ fp: THREE.Vector3; tp: THREE.Vector3; ft: THREE.Vector3; tt: THREE.Vector3; t0: number } | null>(null);
  const inside = preset === 'cockpit' || (preset === 'closeup' && !!station?.inside);
  useEffect(() => {
    const c = ctl.current;
    if (!c) return;
    const { pos, target } = presetView(preset === 'closeup' && station?.inside ? 'cockpit' : preset, station);
    anim.current = { fp: camera.position.clone(), tp: new THREE.Vector3(...pos), ft: c.target.clone(), tt: new THREE.Vector3(...target), t0: performance.now() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nonce]);
  useFrame(() => {
    const a = anim.current;
    const c = ctl.current;
    if (!a || !c) return;
    const u = Math.min(1, (performance.now() - a.t0) / 1150);
    const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    camera.position.lerpVectors(a.fp, a.tp, e);
    c.target.lerpVectors(a.ft, a.tt, e);
    c.update();
    if (u >= 1) anim.current = null;
  });
  return (
    <OrbitControls
      ref={ctl}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      minDistance={inside ? 0.05 : 1.2}
      maxDistance={30}
      enableZoom={!inside}
      enablePan={!inside}
      maxPolarAngle={Math.PI * 0.57}
      rotateSpeed={inside ? 0.45 : 0.7}
      autoRotate={auto}
      autoRotateSpeed={0.5}
    />
  );
}

// ───────────────────────── environment ─────────────────────────

function signTex() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 160;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#12161c'; c.fillRect(0, 0, 1024, 160);
  c.fillStyle = '#f4b400'; c.fillRect(0, 140, 1024, 20);
  c.fillStyle = '#ffffff'; c.font = 'bold 92px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('SKYFORGE  AIRCRAFT  WORKS', 512, 72);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function HangarEnv() {
  const sign = useMemo(signTex, []);
  const lamps: Vec3[] = [[-6, 9, -6], [6, 9, -6], [-6, 9, 6], [6, 9, 6], [0, 9, 0]];
  return (
    <group>
      <ambientLight intensity={0.45} />
      <hemisphereLight args={['#dfe8f5', '#3a3329', 0.55]} />
      <directionalLight
        position={[7, 14, 8]}
        intensity={1.5}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
        shadow-bias={-0.0004}
      />
      {lamps.map((p, i) => (
        <group key={i} position={p}>
          <mesh><boxGeometry args={[3, 0.12, 0.5]} /><meshStandardMaterial color="#fff" emissive="#fff6e0" emissiveIntensity={1.6} /></mesh>
          <pointLight intensity={18} distance={16} decay={1.6} color="#fff2d6" position={[0, -0.4, 0]} />
        </group>
      ))}
      {/* floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#454b54" roughness={0.75} metalness={0.1} />
      </mesh>
      <gridHelper args={[60, 60, '#59616c', '#4c535d']} position={[0, 0.005, 0]} />
      {/* yellow safety box around the assembly bay */}
      {[[0, -7.5, 16, 0.12], [0, 7.5, 16, 0.12], [-8, 0, 0.12, 15], [8, 0, 0.12, 15]].map(([x, z, w, d], i) => (
        <mesh key={i} position={[x, 0.01, z]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[w, d]} />
          <meshBasicMaterial color="#e8b400" />
        </mesh>
      ))}
      {/* walls */}
      <mesh position={[0, 6, -16]}><boxGeometry args={[44, 12, 0.4]} /><meshStandardMaterial color="#5a6470" roughness={0.9} /></mesh>
      <mesh position={[-18, 6, 0]}><boxGeometry args={[0.4, 12, 34]} /><meshStandardMaterial color="#56606b" roughness={0.9} /></mesh>
      <mesh position={[18, 6, 0]}><boxGeometry args={[0.4, 12, 34]} /><meshStandardMaterial color="#56606b" roughness={0.9} /></mesh>
      {/* corrugation ribs */}
      {Array.from({ length: 22 }, (_, i) => (
        <mesh key={i} position={[-21 + i * 2, 6, -15.75]}><boxGeometry args={[0.12, 12, 0.12]} /><meshStandardMaterial color="#4a535d" /></mesh>
      ))}
      <mesh position={[0, 9.6, -15.7]}><planeGeometry args={[14, 2.2]} /><meshBasicMaterial map={sign} toneMapped={false} /></mesh>
      {/* open hangar doors at the front → sky */}
      <mesh position={[0, 6, 17]}><planeGeometry args={[36, 12]} /><meshBasicMaterial color="#9cc7ee" /></mesh>
      {/* roof trusses */}
      {[-9, -3, 3, 9].map((z) => (
        <mesh key={z} position={[0, 10.5, z]}><boxGeometry args={[36, 0.3, 0.3]} /><meshStandardMaterial color="#3a4048" /></mesh>
      ))}
      {/* tool cabinets */}
      {[-14, -11.8].map((x) => (
        <group key={x} position={[x, 0, -13.8]}>
          <mesh position={[0, 0.8, 0]}><boxGeometry args={[2, 1.6, 0.8]} /><meshStandardMaterial color="#b3261e" roughness={0.4} metalness={0.3} /></mesh>
          {[0.3, 0.7, 1.1, 1.4].map((y) => (<mesh key={y} position={[0, y, 0.41]}><boxGeometry args={[1.8, 0.02, 0.02]} /><meshStandardMaterial color="#ddd" metalness={0.8} /></mesh>))}
        </group>
      ))}
      {/* spare-part shelves */}
      <group position={[13, 0, -12]}>
        {[0.4, 1.4, 2.4].map((y) => (<mesh key={y} position={[0, y, 0]}><boxGeometry args={[4, 0.06, 1.2]} /><meshStandardMaterial color="#6b7580" /></mesh>))}
        {[[-1.9, -0.5], [1.9, -0.5], [-1.9, 0.5], [1.9, 0.5]].map(([x, z], i) => (<mesh key={i} position={[x, 1.3, z]}><boxGeometry args={[0.06, 2.6, 0.06]} /><meshStandardMaterial color="#6b7580" /></mesh>))}
        {[[-1, 0.7], [0.4, 0.7], [1.2, 1.7], [-0.8, 1.7], [0, 2.7]].map(([x, y], i) => (<mesh key={i} position={[x, y, 0]}><boxGeometry args={[0.6, 0.5, 0.6]} /><meshStandardMaterial color="#a67c52" /></mesh>))}
      </group>
      {/* ladder by the aircraft */}
      <group position={[-10, 0, -9]} rotation={[0, 0.4, 0]}>
        {[-0.25, 0.25].map((x) => (<mesh key={x} position={[x, 0.75, 0]} rotation={[0.18, 0, 0]}><boxGeometry args={[0.05, 1.6, 0.05]} /><meshStandardMaterial color="#e8b400" /></mesh>))}
        {[0.3, 0.6, 0.9, 1.2].map((y) => (<mesh key={y} position={[0, y, (y - 0.75) * 0.18]}><boxGeometry args={[0.5, 0.04, 0.1]} /><meshStandardMaterial color="#c9ced4" metalness={0.7} /></mesh>))}
      </group>
    </group>
  );
}

function JigStands() {
  const stands: [number, number][] = [[1.4, FC - 0.62], [-2.6, FC - 0.47], [2.55, FC - 0.6]];
  return (
    <group>
      {stands.map(([z, h], i) => (
        <group key={i} position={[0, 0, z]}>
          <mesh position={[0, 0.04, 0]} receiveShadow><boxGeometry args={[1.1, 0.08, 0.6]} /><meshStandardMaterial color="#e8b400" roughness={0.5} /></mesh>
          <mesh position={[0, h / 2, 0]}><cylinderGeometry args={[0.07, 0.09, h, 12]} /><meshStandardMaterial color="#5c6670" metalness={0.6} roughness={0.4} /></mesh>
          <mesh position={[0, h - 0.04, 0]}><boxGeometry args={[0.5, 0.08, 0.3]} /><meshStandardMaterial color="#222" /></mesh>
        </group>
      ))}
    </group>
  );
}

// ───────────────────────── parts table ─────────────────────────

interface TableSpec { center: Vec3; scale: number; rotY: number; lift: number; custom?: boolean }
const TABLE: Record<StationId, TableSpec> = {
  gear: { center: [0, 0.48, 1.65], scale: 0.42, rotY: Math.PI / 2, lift: 0.22 },
  wings: { center: [0, 0.95, 0.95], scale: 0.19, rotY: Math.PI / 2, lift: 0.12 },
  engine: { center: [0, FC, 2.72], scale: 0.95, rotY: Math.PI / 2, lift: 0.34 },
  prop: { center: [0, FC, 3.32], scale: 0.52, rotY: Math.PI / 2, lift: 0.75 },
  fuel: { center: [2.2, 2.0, 0.9], scale: 1, rotY: 0, lift: 0.44, custom: true },
  tail: { center: [0, FC + 0.55, -4.0], scale: 0.42, rotY: Math.PI / 2, lift: 0.32 },
  ailerons: { center: [3.0, 1.05, 0.35], scale: 2.2, rotY: Math.PI / 2, lift: 0.12, custom: true },
  electrical: { center: [0, FC - 0.26, 0.95], scale: 2.3, rotY: Math.PI / 2, lift: 0.24, custom: true },
  preflight: { center: [0, 0, 0], scale: 1, rotY: 0, lift: 0 },
};
const TABLE_X = -5.4;
const TABLE_TOP = 0.95;
const SLOTS_Z = [-0.9, 1.3, 3.5];

function slotPos(i: number, spec: TableSpec): Vec3 {
  return [TABLE_X, TABLE_TOP + spec.lift, SLOTS_Z[i]];
}

function TableModel({ station, option }: { station: StationId; option: string }) {
  const build = useGame((s) => s.build);
  const vis = useMemo(newVis, []);
  const spec = TABLE[station];
  if (station === 'fuel') return <FuelDrum option={option} />;
  if (station === 'ailerons') return <PinKit option={option} />;
  if (station === 'electrical') return <BatteryBox variant={option} />;
  return (
    <group position={[-spec.center[0], -spec.center[1], -spec.center[2]]}>
      <StationPartModel station={station} option={option} build={build} vis={vis} />
    </group>
  );
}

function Table() {
  return (
    <group position={[TABLE_X, 0, 1.3]}>
      <mesh position={[0, TABLE_TOP - 0.04, 0]} receiveShadow castShadow><boxGeometry args={[1.9, 0.08, 8.2]} /><meshStandardMaterial color="#6d5a45" roughness={0.8} /></mesh>
      {[[-0.85, -3.9], [0.85, -3.9], [-0.85, 3.9], [0.85, 3.9]].map(([x, z], i) => (
        <mesh key={i} position={[x, (TABLE_TOP - 0.08) / 2, z]}><boxGeometry args={[0.08, TABLE_TOP - 0.08, 0.08]} /><meshStandardMaterial color="#3a3f46" metalness={0.6} /></mesh>
      ))}
      <mesh position={[0.96, TABLE_TOP - 0.04, 0]}><boxGeometry args={[0.02, 0.1, 8.2]} /><meshStandardMaterial color="#e8b400" /></mesh>
    </group>
  );
}

function PartsOnTable({ station }: { station: StationDef }) {
  const { selected, select, build, installAnim } = useGame();
  const [hov, setHov] = useState<string | null>(null);
  const spec = TABLE[station.id];
  if (!station.part || build[station.id].installed) return null;
  return (
    <group>
      {station.part.options.map((o, i) => {
        if (installAnim?.option === o.id) return null;
        const p = slotPos(i, spec);
        const isSel = selected === o.id;
        return (
          <group key={o.id}>
            <group
              position={p}
              rotation={[0, spec.rotY, 0]}
              scale={spec.scale}
              onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); select(o.id); sfx('select'); }}
              onPointerOver={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); setHov(o.id); document.body.style.cursor = 'pointer'; }}
              onPointerOut={() => { setHov(null); document.body.style.cursor = 'auto'; }}
            >
              <TableModel station={station.id} option={o.id} />
            </group>
            <mesh position={[TABLE_X, TABLE_TOP + 0.005, SLOTS_Z[i]]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.7, 0.8, 40]} />
              <meshBasicMaterial color={isSel ? '#ffd43b' : hov === o.id ? '#ffffff' : '#7b8794'} transparent opacity={isSel || hov === o.id ? 0.95 : 0.4} />
            </mesh>
            <Html position={[TABLE_X, TABLE_TOP + 1.75, SLOTS_Z[i]]} center distanceFactor={4.2} zIndexRange={[10, 0]}>
              <div className={`tbl-label ${isSel ? 'sel' : ''}`} onClick={() => { select(o.id); sfx('select'); }}>
                <span className={`tagdot ${o.tag}`} />
                {o.name}
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

// ───────────────────────── ghost, beacon, install animation ─────────────────────────

function Ghost({ station, option }: { station: StationDef; option: string }) {
  const build = useGame((s) => s.build);
  const install = useGame((s) => s.install);
  const vis = useMemo(newVis, []);
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = Math.sin(clock.elapsedTime * 3) * 0.03;
  });
  return (
    <GhostCtx.Provider value={true}>
      <group
        ref={ref}
        onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); install(); }}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = 'auto'; }}
      >
        <StationPartModel station={station.id} option={option} build={build} vis={vis} />
      </group>
    </GhostCtx.Provider>
  );
}

function Beacon({ at }: { at: Vec3 }) {
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const t = (clock.elapsedTime * 0.8) % 1;
    if (ring.current) {
      ring.current.scale.setScalar(0.3 + t * 1.2);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = 1 - t;
    }
  });
  return (
    <group position={at}>
      <mesh ref={ring}><sphereGeometry args={[0.5, 20, 14]} /><meshBasicMaterial color="#5fe0ff" transparent wireframe depthWrite={false} /></mesh>
      <mesh><sphereGeometry args={[0.07, 12, 12]} /><meshBasicMaterial color="#5fe0ff" /></mesh>
    </group>
  );
}

function InstallAnim({ station }: { station: StationDef }) {
  const a = useGame((s) => s.installAnim)!;
  const finish = useGame((s) => s.finishInstall);
  const build = useGame((s) => s.build);
  const ref = useRef<THREE.Group>(null);
  const spec = TABLE[station.id];
  const idx = station.part!.options.findIndex((o) => o.id === a.option);
  const from = new THREE.Vector3(...slotPos(idx, spec));
  const to = new THREE.Vector3(...(station.id === 'electrical' ? batteryPos(build.electrical.config.loc) : spec.center));
  const doneRef = useRef(false);
  useFrame(() => {
    const g = ref.current;
    if (!g) return;
    const u = Math.min(1, (performance.now() - a.t0) / 1400);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    g.position.lerpVectors(from, to, e);
    g.position.y += Math.sin(Math.PI * e) * 1.6;
    const sc = THREE.MathUtils.lerp(spec.scale, 1, e);
    g.scale.setScalar(sc);
    g.rotation.y = THREE.MathUtils.lerp(spec.rotY, 0, e);
    if (u >= 1 && !doneRef.current) {
      doneRef.current = true;
      sfx('clunk');
      finish();
    }
  });
  return (
    <group ref={ref}>
      <TableModel station={station.id} option={a.option} />
    </group>
  );
}

function Wrench({ torque }: { torque: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    if (ref.current) ref.current.rotation.y = THREE.MathUtils.lerp(ref.current.rotation.y, -(torque / 100) * 2.2, 0.15);
  });
  return (
    <group position={[0.5, 1.02, 1.35]}>
      <group ref={ref}>
        <mesh position={[0.22, 0, 0]}><boxGeometry args={[0.44, 0.025, 0.05]} /><meshStandardMaterial color="#c9ced4" metalness={0.9} roughness={0.25} /></mesh>
        <mesh position={[0.48, 0, 0]}><boxGeometry args={[0.12, 0.04, 0.07]} /><meshStandardMaterial color="#b3261e" /></mesh>
        <mesh><cylinderGeometry args={[0.04, 0.04, 0.06, 12]} /><meshStandardMaterial color="#8b939c" metalness={0.9} /></mesh>
      </group>
    </group>
  );
}

function ShadowAll() {
  const { scene } = useThree();
  const n = useRef(0);
  useFrame(() => {
    if (n.current++ % 30) return;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.castShadow) {
        const mat = m.material as THREE.Material;
        if (!mat.transparent) m.castShadow = true;
      }
    });
  });
  return null;
}

// ───────────────────────── scene ─────────────────────────

export default function HangarScene() {
  const { screen, build, stationIdx, selected, installAnim, cam, camNonce, xray, setConfig } = useGame();
  const station = STATIONS[stationIdx] as StationDef | undefined;
  const vis = useMemo(newVis, []);
  const st = station ? build[station.id] : null;

  const toggle = (k: string) => {
    if (station?.id !== 'preflight') return;
    const v = build.preflight.config[k];
    const map: Record<string, [string, string]> = { fuelsel: ['off', 'both'], flaps: ['f40', 'f10'], lock: ['in', 'out'], pitot: ['on', 'off'] };
    const [a, b] = map[k];
    setConfig(k, v === a ? b : a);
    sfx('click');
  };

  const showGhost = station?.part && st && !st.installed && selected && !installAnim;
  const beaconAt: Vec3 | null =
    station?.part && st && !st.installed && !selected && !installAnim
      ? station.id === 'electrical' ? batteryPos(null) : TABLE[station.id].center
      : null;

  return (
    <>
      <color attach="background" args={['#1b1f25']} />
      <fog attach="fog" args={['#1b1f25', 28, 70]} />
      <HangarEnv />
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={2} position={[0, 6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 6, 1]} />
        <Lightformer intensity={1} position={[8, 3, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[10, 3, 1]} color="#ffe9c4" />
        <Lightformer intensity={0.8} position={[-8, 3, 0]} rotation={[0, Math.PI / 2, 0]} scale={[10, 3, 1]} color="#cfe3ff" />
      </Environment>
      <ShadowAll />
      <CameraRig preset={cam} nonce={camNonce} station={station} auto={screen === 'intro'} />
      <XrayCtx.Provider value={xray}>
        <Aircraft
          build={build}
          vis={vis}
          interactive={station?.id === 'preflight'}
          onToggle={toggle}
          cableFocus={station?.id === 'tail' ? 'elev' : station?.id === 'ailerons' ? 'ail' : null}
        />
      </XrayCtx.Provider>
      {!build.gear.installed && <JigStands />}
      <Table />
      {station && screen === 'hangar' && <PartsOnTable station={station} />}
      {showGhost && <Ghost station={station!} option={selected!} />}
      {beaconAt && screen === 'hangar' && <Beacon at={beaconAt} />}
      {installAnim && station && <InstallAnim key={installAnim.t0} station={station} />}
      {station?.id === 'wings' && st?.installed && !st.done && <Wrench torque={Number(st.config.torque)} />}
    </>
  );
}
