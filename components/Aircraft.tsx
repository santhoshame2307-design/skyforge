'use client';
import * as THREE from 'three';
import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import type { Build } from '@/lib/store';
import type { StationId, Vec3 } from '@/lib/gameData';
import type { Vis } from '@/lib/vis';
import logoImg from '@/assets/sonovision-logo.png';

/** fuselage centre-line height above the ground (wheel bottoms at y = 0) */
export const FC = 1.35;
const deg = (d: number) => (d * Math.PI) / 180;

export const XrayCtx = createContext(false);
export const GhostCtx = createContext(false);

// ───────────────────────── materials & helpers ─────────────────────────

type MatProps = { color: string; skin?: boolean; metal?: number; rough?: number; emissive?: string; ei?: number; map?: THREE.Texture | null };
export function Mat({ color, skin, metal = 0.15, rough = 0.55, emissive, ei = 0, map }: MatProps) {
  const xray = useContext(XrayCtx);
  const ghost = useContext(GhostCtx);
  if (ghost) return <meshStandardMaterial key="g" color="#6fe6ff" emissive="#22b8e8" emissiveIntensity={0.9} transparent opacity={0.4} depthWrite={false} />;
  if (xray && skin) return <meshStandardMaterial key="x" color="#9fd8ff" emissive="#12364d" transparent opacity={0.09} depthWrite={false} roughness={1} side={THREE.DoubleSide} />;
  return (
    <meshStandardMaterial key={map ? 'm' : 'n'} color={color} metalness={metal} roughness={rough} emissive={emissive ?? '#000000'}
      emissiveIntensity={ei} side={skin ? THREE.DoubleSide : THREE.FrontSide} map={map ?? null} />
  );
}

function Strut({ a, b, r, color, metal = 0.6 }: { a: Vec3; b: Vec3; r: number; color: string; metal?: number }) {
  const { pos, quat, len } = useMemo(() => {
    const A = new THREE.Vector3(...a);
    const B = new THREE.Vector3(...b);
    const d = B.clone().sub(A);
    const len = d.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return { pos: A.add(B).multiplyScalar(0.5), quat, len };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.join(','), b.join(',')]);
  return (
    <mesh position={pos} quaternion={quat}>
      <cylinderGeometry args={[r, r, len, 10]} />
      <Mat color={color} metal={metal} rough={0.35} />
    </mesh>
  );
}

const geoCache = new Map<string, THREE.BufferGeometry>();
/** Extruded NACA-00xx airfoil: leading edge at z=0, trailing edge at z=-chord, span along +x */
export function wingGeo(chord: number, span: number, t: number) {
  const key = `${chord}|${span}|${t}`;
  const hit = geoCache.get(key);
  if (hit) return hit;
  const N = 22;
  const up: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const xc = (1 - Math.cos((Math.PI * i) / N)) / 2;
    const yt = 5 * t * (0.2969 * Math.sqrt(xc) - 0.126 * xc - 0.3516 * xc ** 2 + 0.2843 * xc ** 3 - 0.1036 * xc ** 4);
    up.push([xc * chord, yt * chord]);
  }
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  up.forEach(([x, y]) => s.lineTo(x, y + 0.012 * chord * Math.sin(Math.PI * (x / chord))));
  for (let i = up.length - 1; i >= 0; i--) s.lineTo(up[i][0], -up[i][1] * 0.75);
  const g = new THREE.ExtrudeGeometry(s, { depth: span, bevelEnabled: false, steps: 1, curveSegments: 4 });
  g.rotateY(Math.PI / 2);
  g.computeVertexNormals();
  geoCache.set(key, g);
  return g;
}

const texCache = new Map<string, THREE.CanvasTexture>();
function canvasTex(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const hit = texCache.get(key);
  if (hit) return hit;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

function gaugeTex(label: string) {
  return canvasTex('g-' + label, 128, 128, (c) => {
    c.fillStyle = '#0d0f12'; c.fillRect(0, 0, 128, 128);
    c.strokeStyle = '#cfd6de'; c.lineWidth = 4; c.beginPath(); c.arc(64, 64, 58, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath(); c.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); c.lineTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55); c.stroke();
    }
    if (label === 'ASI') { c.strokeStyle = '#2ecc71'; c.lineWidth = 6; c.beginPath(); c.arc(64, 64, 51, -2.2, 0.6); c.stroke(); c.strokeStyle = '#e74c3c'; c.beginPath(); c.arc(64, 64, 51, 1.6, 1.75); c.stroke(); }
    if (label === 'RPM') { c.strokeStyle = '#2ecc71'; c.lineWidth = 6; c.beginPath(); c.arc(64, 64, 51, -0.6, 1.2); c.stroke(); }
    c.fillStyle = '#e8edf2'; c.font = 'bold 20px sans-serif'; c.textAlign = 'center'; c.fillText(label, 64, 96);
  });
}

export function placardTex(text = 'REMOVE BEFORE FLIGHT') {
  return canvasTex('p-' + text, 512, 96, (c) => {
    c.fillStyle = '#c0161b'; c.fillRect(0, 0, 512, 96);
    c.fillStyle = '#fff'; c.font = 'bold 44px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 256, 50);
  });
}

function hover(e: ThreeEvent<PointerEvent>, on: boolean) {
  e.stopPropagation();
  document.body.style.cursor = on ? 'pointer' : 'auto';
}

// ───────────────────────── company livery (Sonovision logo) ─────────────────────────

const LOGO_ASPECT = 1725 / 383;
let logoTexCache: THREE.Texture | null = null;
export function useLogoTexture() {
  return useMemo(() => {
    if (!logoTexCache) {
      logoTexCache = new THREE.TextureLoader().load(logoImg.src);
      logoTexCache.colorSpace = THREE.SRGBColorSpace;
      logoTexCache.anisotropy = 8;
    }
    return logoTexCache;
  }, []);
}

/** a flat logo decal; width in metres, height follows the logo's aspect ratio */
export function LogoDecal({ width, position, rotation, scale }: { width: number; position: Vec3; rotation?: [number, number, number]; scale?: Vec3 }) {
  const tex = useLogoTexture();
  return (
    <mesh position={position} rotation={rotation} scale={scale} renderOrder={2}>
      <planeGeometry args={[width, width / LOGO_ASPECT]} />
      <meshStandardMaterial map={tex} transparent alphaTest={0.05} roughness={0.4} polygonOffset polygonOffsetFactor={-2} side={THREE.FrontSide} />
    </mesh>
  );
}

/** logos painted on both fuselage sides */
function FuselageLivery() {
  return (
    <group>
      <LogoDecal width={1.45} position={[0.618, FC + 0.04, -0.8]} rotation={[0, Math.PI / 2, 0]} />
      <LogoDecal width={1.45} position={[-0.618, FC + 0.04, -0.8]} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

/** logos on both faces of the fin (falls away with the tail) */
function FinLivery() {
  return (
    <group>
      <LogoDecal width={0.62} position={[0.042, FC + 0.78, -4.12]} rotation={[0, Math.PI / 2, 0]} />
      <LogoDecal width={0.62} position={[-0.042, FC + 0.78, -4.12]} rotation={[0, -Math.PI / 2, 0]} />
    </group>
  );
}

// ───────────────────────── detachable (falls off in flight) ─────────────────────────

function Detachable({ flag, children }: { flag: () => boolean; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const { scene } = useThree();
  const st = useRef<{ clone: THREE.Object3D | null; vel: THREE.Vector3; spin: THREE.Vector3; prev: THREE.Vector3 | null; done: boolean }>({
    clone: null, vel: new THREE.Vector3(), spin: new THREE.Vector3(), prev: null, done: false,
  });
  useEffect(() => () => { if (st.current.clone) scene.remove(st.current.clone); }, [scene]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const s = st.current;
    const wp = new THREE.Vector3();
    g.getWorldPosition(wp);
    if (!s.done && flag()) {
      s.done = true;
      const c = g.clone(true);
      g.updateWorldMatrix(true, false);
      g.matrixWorld.decompose(c.position, c.quaternion, c.scale);
      scene.add(c);
      s.clone = c;
      g.visible = false;
      s.vel = s.prev ? wp.clone().sub(s.prev).divideScalar(Math.max(dt, 1e-3)) : new THREE.Vector3();
      s.vel.multiplyScalar(0.8).add(new THREE.Vector3((Math.random() - 0.5) * 4, 3, (Math.random() - 0.5) * 4));
      s.spin.set(Math.random() * 3 - 1.5, Math.random() * 3 - 1.5, Math.random() * 3 - 1.5);
    }
    if (s.done && !flag() && s.clone) { scene.remove(s.clone); s.clone = null; s.done = false; g.visible = true; }
    if (s.clone) {
      const c = s.clone;
      if (c.position.y > 0.15) {
        s.vel.y -= 9.81 * dt;
        s.vel.multiplyScalar(1 - 0.15 * dt);
        c.position.addScaledVector(s.vel, dt);
        c.rotation.x += s.spin.x * dt; c.rotation.y += s.spin.y * dt; c.rotation.z += s.spin.z * dt;
      } else c.position.y = 0.15;
    }
    s.prev = wp;
  });
  return <group ref={ref}>{children}</group>;
}

// ───────────────────────── fuselage & cockpit ─────────────────────────

function Fuselage() {
  const rear = useMemo(() => {
    const pts = [[0.62, 0.0], [0.61, -0.7], [0.52, -1.9], [0.36, -3.2], [0.2, -4.35], [0.05, -4.55]].map(([r, z]) => new THREE.Vector2(r, z));
    const g = new THREE.LatheGeometry(pts, 36);
    g.rotateX(Math.PI / 2);
    return g;
  }, []);
  const cabin = useMemo(() => {
    const gap = 1.6;
    const g = new THREE.CylinderGeometry(0.62, 0.62, 2.2, 40, 1, true, Math.PI + gap / 2, Math.PI * 2 - gap);
    g.rotateX(Math.PI / 2);
    g.translate(0, 0, 1.1);
    return g;
  }, []);
  return (
    <group position={[0, FC, 0]}>
      <mesh geometry={rear}><Mat color="#eef1f5" skin rough={0.35} /></mesh>
      <mesh geometry={cabin}><Mat color="#eef1f5" skin rough={0.35} /></mesh>
      {/* canopy */}
      <mesh position={[0, 0.4, 1.15]} scale={[0.47, 0.5, 1.02]}>
        <sphereGeometry args={[1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#bfe3ff" transparent opacity={0.16} roughness={0.05} metalness={0} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {/* firewall */}
      <mesh position={[0, 0, 2.2]}>
        <circleGeometry args={[0.6, 32]} />
        <meshStandardMaterial color="#9aa1a9" metalness={0.7} roughness={0.35} side={THREE.DoubleSide} />
      </mesh>
      {/* rear bulkhead */}
      <mesh position={[0, 0, -0.05]}>
        <circleGeometry args={[0.61, 32]} />
        <meshStandardMaterial color="#3a3f47" side={THREE.DoubleSide} />
      </mesh>
      {/* belly (closes the cabin floor visually from outside) */}
      <mesh position={[0, -0.4, 1.1]}>
        <boxGeometry args={[1.08, 0.04, 2.2]} />
        <Mat color="#2b2f36" />
      </mesh>
    </group>
  );
}

function Cockpit({ build, vis, interactive, onToggle }: { build: Build; vis: Vis; interactive?: boolean; onToggle?: (k: string) => void }) {
  const cfg = build.preflight.config;
  const yokeL = useRef<THREE.Group>(null);
  const yokeR = useRef<THREE.Group>(null);
  const needles = useRef<(THREE.Mesh | null)[]>([]);
  const throttle = useRef<THREE.Mesh>(null);
  const gauges = ['ASI', 'ATT', 'ALT', 'RPM', 'HDG', 'VSI'];
  useFrame(() => {
    for (const y of [yokeL.current, yokeR.current]) {
      if (!y) continue;
      y.position.z = -vis.yokePitch * 0.07;
      y.rotation.z = -vis.yokeRoll * 0.6;
    }
    const vals = [vis.asi / 160, 0, (vis.alt % 1000) / 1000, vis.rpm / 3000, 0, vis.vsi / 2000];
    needles.current.forEach((n, i) => {
      if (!n) return;
      const v = vals[i];
      n.rotation.z = i === 5 ? -v * 1.5 : -(-2.3 + Math.min(1, Math.max(0, v)) * 4.6) + Math.PI / 2;
    });
    if (throttle.current) throttle.current.position.z = 1.66 + vis.throttle * 0.07;
  });
  const click = (k: string) => (e: ThreeEvent<MouseEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    onToggle?.(k);
  };
  const hov = interactive ? { onPointerOver: (e: ThreeEvent<PointerEvent>) => hover(e, true), onPointerOut: (e: ThreeEvent<PointerEvent>) => hover(e, false) } : {};
  const flapAng = cfg.flaps === 'f10' ? -0.25 : 0.55;
  const fuelAng = cfg.fuelsel === 'both' ? 0 : Math.PI / 2;
  return (
    <group position={[0, FC, 0]}>
      {/* floor */}
      <mesh position={[0, -0.36, 1.1]}><boxGeometry args={[1.05, 0.03, 2.1]} /><Mat color="#3b4049" rough={0.9} /></mesh>
      {/* seats */}
      {[0.27, -0.27].map((x) => (
        <group key={x} position={[x, 0, 0.55]}>
          <mesh position={[0, -0.24, 0.05]}><boxGeometry args={[0.38, 0.1, 0.44]} /><Mat color="#5a2a22" rough={0.8} /></mesh>
          <mesh position={[0, 0.06, -0.2]} rotation={[-0.18, 0, 0]}><boxGeometry args={[0.38, 0.56, 0.08]} /><Mat color="#5a2a22" rough={0.8} /></mesh>
        </group>
      ))}
      {/* panel */}
      <group position={[0, 0.17, 1.8]} rotation={[0.12, 0, 0]}>
        <mesh><boxGeometry args={[1.08, 0.34, 0.05]} /><Mat color="#23272e" rough={0.7} /></mesh>
        <mesh position={[0, 0.19, -0.08]}><boxGeometry args={[1.1, 0.04, 0.22]} /><Mat color="#111418" rough={0.9} /></mesh>
        {gauges.map((g, i) => {
          const x = 0.43 - (i % 3) * 0.13;
          const y = i < 3 ? 0.07 : -0.07;
          return (
            <group key={g} position={[x, y, -0.027]} rotation={[0, Math.PI, 0]}>
              <mesh><circleGeometry args={[0.055, 28]} /><meshBasicMaterial map={gaugeTex(g)} toneMapped={false} /></mesh>
              <mesh ref={(m) => { needles.current[i] = m; }} position={[0, 0, 0.003]}>
                <boxGeometry args={[0.006, 0.09, 0.002]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
            </group>
          );
        })}
        {/* radio stack on right side */}
        <mesh position={[-0.12, 0.02, -0.03]}><boxGeometry args={[0.2, 0.22, 0.02]} /><Mat color="#0b0d10" /></mesh>
        <mesh position={[-0.12, 0.08, -0.042]}><planeGeometry args={[0.16, 0.035]} /><meshBasicMaterial color="#2bd16b" /></mesh>
        <mesh position={[-0.12, 0.0, -0.042]}><planeGeometry args={[0.16, 0.035]} /><meshBasicMaterial color="#2bd16b" /></mesh>
      </group>
      {/* yokes */}
      {[0.27, -0.27].map((x, i) => (
        <group key={x} position={[x, 0.02, 1.48]}>
          <group ref={i === 0 ? yokeL : yokeR}>
            <mesh position={[0, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.018, 0.018, 0.34, 10]} /><Mat color="#9aa1a9" metal={0.8} rough={0.3} /></mesh>
            <mesh><boxGeometry args={[0.3, 0.035, 0.035]} /><Mat color="#1b1d21" /></mesh>
            <mesh position={[0.15, 0.05, 0]}><boxGeometry args={[0.035, 0.12, 0.04]} /><Mat color="#1b1d21" /></mesh>
            <mesh position={[-0.15, 0.05, 0]}><boxGeometry args={[0.035, 0.12, 0.04]} /><Mat color="#1b1d21" /></mesh>
          </group>
        </group>
      ))}
      {/* control lock: red pin through the left yoke collar + streamer */}
      {cfg.lock === 'in' && (
        <group position={[0.27, 0.02, 1.62]} onClick={click('lock')} {...hov}>
          <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.02, 0.02, 0.16, 10]} /><Mat color="#d0161b" emissive="#5a0000" ei={0.6} /></mesh>
          <mesh position={[0.09, -0.11, 0]} rotation={[0, Math.PI, 0.05]}><planeGeometry args={[0.07, 0.22]} /><meshStandardMaterial color="#d0161b" side={THREE.DoubleSide} /></mesh>
          <mesh position={[0, 0, 0]} visible={false}><boxGeometry args={[0.3, 0.3, 0.2]} /></mesh>
        </group>
      )}
      {/* throttle knob */}
      <mesh ref={throttle} position={[0.02, 0.0, 1.66]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.12, 8]} /><Mat color="#111" />
      </mesh>
      <mesh position={[0.02, 0.0, 1.6]}><sphereGeometry args={[0.025, 12, 12]} /><Mat color="#101010" rough={0.4} /></mesh>
      {/* flap lever */}
      <group position={[-0.06, -0.12, 1.7]} onClick={click('flaps')} {...hov}>
        <mesh position={[0, 0, 0.04]}><boxGeometry args={[0.06, 0.14, 0.01]} /><Mat color="#1b1d21" /></mesh>
        <group rotation={[0, 0, 0]}>
          <mesh position={[0, flapAng * 0.08, -0.02]}><boxGeometry args={[0.05, 0.02, 0.07]} /><Mat color="#e8e8e8" /></mesh>
        </group>
        <mesh visible={false}><boxGeometry args={[0.14, 0.2, 0.14]} /></mesh>
      </group>
      {/* fuel selector on the floor between seats */}
      <group position={[0, -0.33, 1.15]} onClick={click('fuelsel')} {...hov}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.08, 24]} /><meshStandardMaterial color="#c9b98a" /></mesh>
        <mesh position={[0, 0.02, 0]} rotation={[0, fuelAng, 0]}>
          <boxGeometry args={[0.03, 0.03, 0.13]} />
          <Mat color={cfg.fuelsel === 'both' ? '#1e8e3e' : '#c0161b'} emissive={cfg.fuelsel === 'both' ? '#0a3f1b' : '#4b0000'} ei={0.5} />
        </mesh>
        <mesh visible={false}><boxGeometry args={[0.22, 0.12, 0.22]} /></mesh>
      </group>
    </group>
  );
}

// ───────────────────────── landing gear ─────────────────────────

const GEAR = {
  'LG-450': { leg: 0.032, wheel: 0.2, w: 0.09, color: '#aab2bb', twin: false },
  'LG-1200': { leg: 0.055, wheel: 0.27, w: 0.13, color: '#e5e8ec', twin: false },
  'LG-2500': { leg: 0.1, wheel: 0.33, w: 0.17, color: '#4f5864', twin: true },
} as const;

function Wheel({ r, w }: { r: number; w: number }) {
  return (
    <group rotation={[0, 0, Math.PI / 2]}>
      <mesh><cylinderGeometry args={[r, r, w, 22]} /><Mat color="#15171a" rough={0.95} /></mesh>
      <mesh><cylinderGeometry args={[r * 0.5, r * 0.5, w + 0.01, 16]} /><Mat color="#c7ccd2" metal={0.7} rough={0.3} /></mesh>
    </group>
  );
}

export function GearPart({ variant, steer, vis }: { variant: string; steer: string | number | null; vis?: Vis }) {
  const g = GEAR[(variant in GEAR ? variant : 'LG-1200') as keyof typeof GEAR];
  const L = useRef<THREE.Group>(null);
  const R = useRef<THREE.Group>(null);
  const N = useRef<THREE.Group>(null);
  useFrame(() => {
    const c = vis?.gearCollapse ?? 0;
    if (L.current) L.current.rotation.z = c * 1.25;
    if (R.current) R.current.rotation.z = -c * 1.25;
    if (N.current) N.current.rotation.x = -c * 1.1;
  });
  const pivotY = 0.86;
  const drop = pivotY - g.wheel;
  return (
    <group>
      {[1, -1].map((s) => (
        <group key={s} ref={s === 1 ? L : R} position={[s * 0.85, pivotY, 1.0]}>
          <Strut a={[0, 0, 0]} b={[s * 0.62, -drop, 0]} r={g.leg} color={g.color} />
          <group position={[s * 0.62 + s * (g.w / 2 + 0.02), -drop, 0]}>
            <Wheel r={g.wheel} w={g.w} />
            {g.twin && <group position={[s * (g.w + 0.03), 0, 0]}><Wheel r={g.wheel} w={g.w} /></group>}
          </group>
          {g.twin && <Strut a={[s * 0.15, 0.02, 0.12]} b={[s * 0.55, -drop + 0.1, 0.1]} r={g.leg * 0.6} color="#9aa1a9" />}
        </group>
      ))}
      <group ref={N} position={[0, 0.8, 2.62]}>
        <Strut a={[0, 0, 0]} b={[0, -(0.8 - g.wheel), 0.12]} r={g.leg * 0.9} color={g.color} />
        <mesh position={[0, -0.12, 0.02]}><cylinderGeometry args={[g.leg * 1.7, g.leg * 1.7, 0.08, 12]} /><Mat color="#6f7782" metal={0.7} /></mesh>
        <group position={[0, -(0.8 - g.wheel), 0.12]}>
          <Wheel r={g.wheel * 0.9} w={g.w * 0.9} />
          <Strut a={[g.w * 0.6, 0.04, 0]} b={[g.w * 0.6, g.wheel + 0.05, -0.05]} r={0.015} color="#8b939c" />
          <Strut a={[-g.w * 0.6, 0.04, 0]} b={[-g.w * 0.6, g.wheel + 0.05, -0.05]} r={0.015} color="#8b939c" />
        </group>
      </group>
      {/* steering link */}
      {steer === 'connected' ? (
        <group>
          <Strut a={[0.1, 0.84, 2.22]} b={[0.06, 0.7, 2.6]} r={0.014} color="#f0b429" metal={0.4} />
          <mesh position={[0.06, 0.7, 2.6]}><sphereGeometry args={[0.025, 10, 10]} /><Mat color="#c0161b" /></mesh>
        </group>
      ) : (
        <Strut a={[0.1, 0.84, 2.22]} b={[0.14, 0.5, 2.3]} r={0.014} color="#f0b429" metal={0.4} />
      )}
    </group>
  );
}

// ───────────────────────── wings ─────────────────────────

const WINGS = {
  'W-10': { half: 4.4, dih: 4 },
  'W-10A': { half: 4.4, dih: -4 },
  'W-7': { half: 2.9, dih: 4 },
} as const;
const CHORD = 1.2;
const WING_Y = 0.9;
const WING_LE = 1.6;

const FUEL_COL: Record<string, string> = { '100LL': '#2f6cff', JETA: '#e6cf7a', '100LL-W': '#2f6cff' };

interface WingSideProps {
  side: 1 | -1;
  variant: string;
  flaps: string | number | null;
  showAileron: boolean;
  onlyAileron?: boolean;
  pins?: string | null;
  fuel?: { part: string | null; qty: number } | null;
  pitot?: string | number | null;
  vis?: Vis;
  interactive?: boolean;
  onToggle?: (k: string) => void;
  livery?: boolean;
}

function WingSide({ side, variant, flaps, showAileron, onlyAileron, pins, fuel, pitot, vis, interactive, onToggle, livery }: WingSideProps) {
  const w = WINGS[(variant in WINGS ? variant : 'W-10') as keyof typeof WINGS];
  const grp = useRef<THREE.Group>(null);
  const ail = useRef<THREE.Group>(null);
  const xray = useContext(XrayCtx);
  const geo = wingGeo(CHORD, w.half, 0.13);
  const dih = deg(w.dih) * side;
  const flapRad = flaps === 'f10' ? deg(10) : flaps === 'f40' ? deg(40) : 0;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (grp.current) {
      const f = side === 1 ? vis?.flutter ?? 0 : 0;
      grp.current.rotation.z = dih + Math.sin(t * 31) * f * 0.09;
      grp.current.rotation.x = Math.sin(t * 23) * f * 0.06;
    }
    if (ail.current) {
      const af = side === 1 ? vis?.ailFlutter ?? 0 : 0;
      ail.current.rotation.x = (vis?.aileron ?? 0) * side + Math.sin(t * 40) * af * 0.6;
    }
  });
  const a0 = w.half * 0.55;
  const a1 = w.half * 0.95;
  const pinCol = pins === 'AL' ? '#d7dbe0' : '#59616b';
  const aileron = (
    <group ref={ail} position={[(a0 + a1) / 2, -0.005, -CHORD]}>
      <mesh position={[0, 0, -0.15]}><boxGeometry args={[a1 - a0, 0.045, 0.3]} /><Mat color="#eef1f5" skin rough={0.35} /></mesh>
      {[-0.3, 0.3].map((p) => (
        <group key={p} position={[p * (a1 - a0), 0, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.012, 0.012, 0.09, 8]} /><Mat color={pinCol} metal={pins === 'AL' ? 0.3 : 0.85} rough={0.3} /></mesh>
          {pins === 'AN-C' && <mesh position={[0.05, 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.014, 0.004, 6, 12]} /><Mat color="#b08d57" metal={0.7} /></mesh>}
        </group>
      ))}
    </group>
  );
  const pitotClick = (e: ThreeEvent<MouseEvent>) => { if (!interactive) return; e.stopPropagation(); onToggle?.('pitot'); };
  return (
    <group position={[side * 0.42, WING_Y, WING_LE]} scale={[side, 1, 1]}>
      <group ref={grp} rotation={[0, 0, dih]}>
        {!onlyAileron && (
          <>
            <mesh geometry={geo}><Mat color="#eef1f5" skin rough={0.35} /></mesh>
            {/* red wingtip */}
            <mesh position={[w.half + 0.02, 0.0, -CHORD * 0.45]}><boxGeometry args={[0.05, 0.1, CHORD * 0.9]} /><Mat color={side === 1 ? '#c0392b' : '#27ae60'} emissive={side === 1 ? '#c0392b' : '#27ae60'} ei={0.4} /></mesh>
            {/* flap */}
            <group position={[w.half * 0.28, -0.01, -CHORD]} rotation={[-flapRad, 0, 0]}>
              <mesh position={[0, 0, -0.14]}><boxGeometry args={[w.half * 0.44, 0.04, 0.28]} /><Mat color="#e3e7ec" skin rough={0.35} /></mesh>
            </group>
            {/* company logo on the upper wing surface, readable from behind */}
            {livery && (
              <LogoDecal width={Math.min(2.0, w.half * 0.6)} position={[w.half * 0.56, 0.1, -0.5]} rotation={[-Math.PI / 2, 0, Math.PI]} scale={[side, 1, 1]} />
            )}
            {/* spar bolts at root */}
            {[0.25, 0.55].map((z) => (
              <mesh key={z} position={[0.08, 0.085, -z]}><cylinderGeometry args={[0.025, 0.025, 0.02, 6]} /><Mat color="#c9ced4" metal={0.9} rough={0.25} /></mesh>
            ))}
            {/* fuel tank (visible in X-ray) */}
            {xray && (
              <group position={[0.95, -0.01, -0.5]}>
                <mesh><boxGeometry args={[1.2, 0.11, 0.55]} /><meshBasicMaterial color="#ffb347" wireframe transparent opacity={0.6} /></mesh>
                {fuel?.part && fuel.qty > 0 && (
                  <mesh position={[0, -0.055 + (0.11 * Math.min(1, fuel.qty / 160)) / 2, 0]}>
                    <boxGeometry args={[1.18, 0.11 * Math.min(1, fuel.qty / 160), 0.53]} />
                    <meshStandardMaterial color={FUEL_COL[fuel.part] ?? '#2f6cff'} emissive={FUEL_COL[fuel.part] ?? '#2f6cff'} emissiveIntensity={0.35} transparent opacity={0.85} />
                  </mesh>
                )}
                {fuel?.part === '100LL-W' && fuel.qty > 0 && (
                  <mesh position={[0, -0.05, 0]}><boxGeometry args={[1.18, 0.015, 0.53]} /><meshStandardMaterial color="#c8e9f0" emissive="#9fd" emissiveIntensity={0.3} /></mesh>
                )}
              </group>
            )}
            {/* pitot tube under left wing */}
            {side === 1 && (
              <group position={[Math.min(2.3, w.half - 0.4), -0.1, -0.35]}>
                <mesh position={[0, 0.04, 0]}><boxGeometry args={[0.02, 0.1, 0.08]} /><Mat color="#9aa1a9" metal={0.8} /></mesh>
                <mesh position={[0, -0.01, 0.2]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.012, 0.012, 0.42, 8]} /><Mat color="#c9ced4" metal={0.9} rough={0.2} /></mesh>
                {pitot !== 'off' && (
                  <group position={[0, -0.01, 0.38]} onClick={pitotClick}
                    onPointerOver={interactive ? (e) => hover(e, true) : undefined} onPointerOut={interactive ? (e) => hover(e, false) : undefined}>
                    <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.03, 0.03, 0.12, 10]} /><Mat color="#d0161b" emissive="#5a0000" ei={0.7} /></mesh>
                    <mesh position={[0, -0.19, 0.02]} rotation={[0, Math.PI / 2, 0]}><planeGeometry args={[0.06, 0.36]} /><meshStandardMaterial color="#d0161b" side={THREE.DoubleSide} emissive="#5a0000" emissiveIntensity={0.5} /></mesh>
                    <mesh visible={false}><boxGeometry args={[0.25, 0.5, 0.3]} /></mesh>
                  </group>
                )}
              </group>
            )}
          </>
        )}
        {showAileron && (side === 1 ? <Detachable flag={() => !!vis?.detach.aileronL}>{aileron}</Detachable> : aileron)}
      </group>
    </group>
  );
}

export function WingsPart(p: Omit<WingSideProps, 'side'>) {
  return (
    <group>
      <Detachable flag={() => !!p.vis?.detach.wingL && !p.onlyAileron}>
        <WingSide side={1} {...p} />
      </Detachable>
      <WingSide side={-1} {...p} />
    </group>
  );
}

// ───────────────────────── engine, cowl, propeller ─────────────────────────

const ENGINES = {
  'AE-180': { w: 0.6, h: 0.44, l: 0.72, cyl: 2 },
  'AE-300': { w: 0.84, h: 0.5, l: 0.98, cyl: 3 },
  'AE-95': { w: 0.48, h: 0.38, l: 0.55, cyl: 2 },
} as const;

export function EnginePart({ variant, isolators }: { variant: string; isolators: string | number | null }) {
  const e = ENGINES[(variant in ENGINES ? variant : 'AE-180') as keyof typeof ENGINES];
  const z0 = 2.32;
  const zc = z0 + e.l / 2;
  const cylZ = Array.from({ length: e.cyl }, (_, i) => z0 + 0.15 + (i * (e.l - 0.3)) / Math.max(1, e.cyl - 1));
  return (
    <group position={[0, FC, 0]}>
      {/* mount truss */}
      {[[0.3, 0.28], [-0.3, 0.28], [0.3, -0.28], [-0.3, -0.28]].map(([x, y], i) => (
        <Strut key={i} a={[x, y, 2.2]} b={[x * 0.55, y * 0.55, z0]} r={0.014} color="#3e4650" />
      ))}
      {/* isolators */}
      {[[0.17, 0.15], [-0.17, 0.15], [0.17, -0.15], [-0.17, -0.15]].map(([x, y], i) =>
        isolators === 'fitted' ? (
          <mesh key={i} position={[x, y, z0 + 0.01]}><torusGeometry args={[0.035, 0.018, 8, 16]} /><Mat color="#0e0e0e" rough={1} /></mesh>
        ) : (
          <mesh key={i} position={[x, y, z0 + 0.01]}><cylinderGeometry args={[0.02, 0.02, 0.04, 6]} /><Mat color="#d5d9de" metal={0.9} rough={0.2} /></mesh>
        ),
      )}
      {/* crankcase */}
      <mesh position={[0, 0, zc]}><boxGeometry args={[e.w * 0.45, e.h, e.l]} /><Mat color="#3a3f46" metal={0.5} rough={0.5} /></mesh>
      {/* cylinders */}
      {cylZ.map((z, i) =>
        [1, -1].map((s) => (
          <group key={`${i}${s}`} position={[s * e.w * 0.36, 0.02, z + (s === 1 ? 0 : 0.06)]} rotation={[0, 0, Math.PI / 2]}>
            <mesh><cylinderGeometry args={[0.085, 0.085, e.w * 0.3, 14]} /><Mat color="#8b939c" metal={0.7} rough={0.35} /></mesh>
            {[-0.06, -0.02, 0.02, 0.06].map((f) => (
              <mesh key={f} position={[0, f, 0]}><cylinderGeometry args={[0.105, 0.105, 0.012, 14]} /><Mat color="#6f7782" metal={0.7} /></mesh>
            ))}
            <mesh position={[0, s * -0.01 + e.w * 0.17 * 1, 0]}><boxGeometry args={[0.16, 0.06, 0.16]} /><Mat color="#b0b6bd" metal={0.6} /></mesh>
          </group>
        )),
      )}
      {/* exhausts */}
      {[0.12, -0.12].map((x) => (
        <Strut key={x} a={[x, -0.2, zc]} b={[x * 1.3, -0.5, 2.4]} r={0.022} color="#7a4b2a" metal={0.5} />
      ))}
      {/* prop flange */}
      <mesh position={[0, 0, Math.max(zc + e.l / 2, 3.08) + 0.05]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.1, 16]} /><Mat color="#c9ced4" metal={0.9} rough={0.2} />
      </mesh>
      <mesh position={[0, 0, (zc + 3.1) / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.04, 0.04, Math.max(0.05, 3.1 - zc), 10]} /><Mat color="#9aa1a9" metal={0.9} />
      </mesh>
    </group>
  );
}

function Cowl() {
  const g = useMemo(() => {
    const pts = [[0.62, 2.2], [0.61, 2.55], [0.56, 2.9], [0.46, 3.12], [0.24, 3.2]].map(([r, z]) => new THREE.Vector2(r, z));
    const geo = new THREE.LatheGeometry(pts, 36);
    geo.rotateX(Math.PI / 2);
    return geo;
  }, []);
  return (
    <group position={[0, FC, 0]}>
      <mesh geometry={g}><Mat color="#c0392b" skin rough={0.3} metal={0.2} /></mesh>
      {/* air intakes */}
      {[0.22, -0.22].map((x) => (
        <mesh key={x} position={[x, -0.16, 3.1]}><circleGeometry args={[0.07, 16]} /><meshStandardMaterial color="#111" /></mesh>
      ))}
    </group>
  );
}

const PROPS = { 'P-86': 1.31, 'P-74': 1.13, 'P-58': 0.88 } as const;

export function PropPart({ variant, orient, vis }: { variant: string; orient: string | number | null; vis?: Vis }) {
  const R = PROPS[(variant in PROPS ? variant : 'P-74') as keyof typeof PROPS];
  const spin = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.z += (vis?.prop ?? 0) * Math.min(dt, 0.05);
  });
  const L = R - 0.1;
  const flip = orient === 'flat-fwd' ? Math.PI : 0;
  return (
    <group position={[0, FC, 3.24]}>
      <group ref={spin}>
        <mesh position={[0, 0, 0.17]} rotation={[Math.PI / 2, 0, 0]}><coneGeometry args={[0.19, 0.36, 28]} /><Mat color="#e9edf2" metal={0.4} rough={0.25} /></mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.19, 0.19, 0.05, 28]} /><Mat color="#c9ced4" metal={0.8} rough={0.25} /></mesh>
        {[0, Math.PI].map((r) => (
          <group key={r} rotation={[0, 0, r]}>
            <group position={[0, 0.1 + L / 2, 0.03]} rotation={[0, 0.32 + flip, 0]}>
              <mesh><boxGeometry args={[0.12, L, 0.02]} /><Mat color="#2a2d31" rough={0.6} /></mesh>
              <mesh scale={[1, 1, 0.45]}><cylinderGeometry args={[0.06, 0.06, L, 14, 1, false, -Math.PI / 2, Math.PI]} /><Mat color="#33373c" rough={0.5} /></mesh>
              <mesh position={[0, L / 2 - 0.05, 0]}><boxGeometry args={[0.125, 0.1, 0.05]} /><Mat color="#f4c20d" /></mesh>
            </group>
          </group>
        ))}
      </group>
    </group>
  );
}

// ───────────────────────── tail ─────────────────────────

export function TailPart({ variant, vis }: { variant: string; vis?: Vis }) {
  const half = variant === 'T-120' ? 1.05 : 1.65;
  const geo = wingGeo(0.62, half, 0.1);
  const elev = useRef<(THREE.Group | null)[]>([]);
  const rud = useRef<THREE.Group>(null);
  const tagRed = variant === 'T-200-R';
  useFrame(() => {
    elev.current.forEach((e) => { if (e) e.rotation.x = vis?.elevator ?? 0; });
    if (rud.current) rud.current.rotation.y = vis?.rudder ?? 0;
  });
  const fin = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0); s.lineTo(1.0, 0); s.lineTo(1.0, 1.15); s.lineTo(0.62, 1.15); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false });
    g.rotateY(Math.PI / 2);
    g.translate(-0.035, 0, 0);
    return g;
  }, []);
  return (
    <group>
      {[1, -1].map((s) => (
        <group key={s} position={[s * 0.08, FC + 0.12, -3.6]} scale={[s, 1, 1]}>
          <mesh geometry={geo}><Mat color="#eef1f5" skin rough={0.35} /></mesh>
          <group ref={(g) => { elev.current[s === 1 ? 0 : 1] = g; }} position={[half / 2, 0, -0.62]}>
            <mesh position={[0, 0, -0.13]}><boxGeometry args={[half * 0.95, 0.035, 0.26]} /><Mat color="#1d4f91" skin rough={0.35} /></mesh>
          </group>
        </group>
      ))}
      <group position={[0, FC + 0.2, -3.45]}>
        <mesh geometry={fin}><Mat color="#eef1f5" skin rough={0.35} /></mesh>
        <mesh position={[0, 1.08, -0.82]}><boxGeometry args={[0.075, 0.08, 0.4]} /><Mat color="#c0392b" /></mesh>
        <group ref={rud} position={[0, 0, -1.0]}>
          <mesh position={[0, 0.55, -0.15]}><boxGeometry args={[0.06, 1.1, 0.3]} /><Mat color="#c0392b" skin rough={0.35} /></mesh>
        </group>
      </group>
      {/* inspection tag */}
      <group position={[0.75, FC + 0.07, -3.75]}>
        <Strut a={[0, 0.04, 0]} b={[0, -0.12, 0]} r={0.003} color="#ddd" metal={0} />
        <mesh position={[0, -0.2, 0]}><boxGeometry args={[0.01, 0.16, 0.1]} /><Mat color={tagRed ? '#e01b24' : '#1fa34a'} emissive={tagRed ? '#7a0000' : '#0b4f22'} ei={0.7} /></mesh>
      </group>
    </group>
  );
}

// ───────────────────────── battery & cables ─────────────────────────

const BAT_COL: Record<string, string> = { B24: '#c0392b', B12: '#2e86de', B6: '#f1c40f' };
export function batteryPos(loc: string | number | null): Vec3 {
  if (loc === 'firewall') return [0.28, FC - 0.22, 2.06];
  if (loc === 'aft') return [0, FC - 0.28, -1.3];
  return [0, FC - 0.26, 0.95];
}
export function BatteryBox({ variant }: { variant: string }) {
  return (
    <group>
      <mesh><boxGeometry args={[0.26, 0.2, 0.17]} /><Mat color="#1c1f23" rough={0.7} /></mesh>
      <mesh position={[0, 0.06, 0.087]}><planeGeometry args={[0.24, 0.05]} /><meshStandardMaterial color={BAT_COL[variant] ?? '#888'} /></mesh>
      <mesh position={[0.07, 0.115, 0]}><cylinderGeometry args={[0.018, 0.018, 0.03, 10]} /><Mat color="#c0161b" /></mesh>
      <mesh position={[-0.07, 0.115, 0]}><cylinderGeometry args={[0.018, 0.018, 0.03, 10]} /><Mat color="#222" /></mesh>
    </group>
  );
}

function Cables({ elev, ail, showElev, showAil }: { elev: string | number | null; ail: string | number | null; showElev: boolean; showAil: boolean }) {
  const y0 = FC - 0.3;
  const eCross = elev === 'crossed';
  const aCross = ail === 'crossed';
  const common = { lineWidth: 2.5, depthTest: false, transparent: true } as const;
  return (
    <group renderOrder={10}>
      {showElev && (
        <>
          <Line points={[[0.27, FC, 1.45], [0.27, y0, 1.3], [0.06, y0, 0.2], [eCross ? -0.06 : 0.06, FC - 0.1, -2.0], [eCross ? -0.05 : 0.05, FC + 0.1, -4.15]]} color="#ffd43b" {...common} />
          <Line points={[[0.2, FC, 1.45], [0.2, y0, 1.3], [-0.06, y0, 0.2], [eCross ? 0.06 : -0.06, FC - 0.1, -2.0], [eCross ? 0.05 : -0.05, FC + 0.1, -4.15]]} color="#ff922b" {...common} />
        </>
      )}
      {showAil && (
        <>
          <Line points={[[0.27, FC, 1.45], [0.25, y0, 1.1], [0.4, WING_Y + 0.02, 0.9], [aCross ? -2.9 : 2.9, WING_Y + 0.2, 0.45]]} color="#4dd4ff" {...common} />
          <Line points={[[-0.27, FC, 1.45], [-0.25, y0, 1.1], [-0.4, WING_Y + 0.02, 0.9], [aCross ? 2.9 : -2.9, WING_Y + 0.2, 0.45]]} color="#b197fc" {...common} />
        </>
      )}
    </group>
  );
}

// ───────────────────────── whole aircraft ─────────────────────────

export interface AircraftProps {
  build: Build;
  vis: Vis;
  hide?: StationId | null;
  interactive?: boolean;
  onToggle?: (k: string) => void;
  cableFocus?: 'elev' | 'ail' | null;
  cowl?: boolean;
  /** paint the company logo on the aircraft (used for the test flight) */
  livery?: boolean;
}

export function Aircraft({ build, vis, hide, interactive, onToggle, cableFocus, cowl, livery }: AircraftProps) {
  const xray = useContext(XrayCtx);
  const on = (id: StationId) => build[id].installed && hide !== id && !!build[id].part;
  const c = (id: StationId, k: string) => build[id].config[k];
  return (
    <group>
      <Fuselage />
      {livery && <FuselageLivery />}
      <Cockpit build={build} vis={vis} interactive={interactive} onToggle={onToggle} />
      {on('gear') && <GearPart variant={build.gear.part!} steer={c('gear', 'steer')} vis={vis} />}
      {(on('wings') || on('ailerons')) && (
        <WingsPart
          variant={build.wings.part ?? 'W-10'}
          onlyAileron={!on('wings')}
          flaps={c('preflight', 'flaps')}
          showAileron={on('ailerons')}
          pins={build.ailerons.part}
          fuel={build.fuel.installed ? { part: build.fuel.part, qty: Number(c('fuel', 'qty')) } : null}
          pitot={c('preflight', 'pitot')}
          vis={vis}
          interactive={interactive}
          onToggle={onToggle}
          livery={livery}
        />
      )}
      <Detachable flag={() => vis.detach.engine}>
        {on('engine') && <EnginePart variant={build.engine.part!} isolators={c('engine', 'isolators')} />}
        {(cowl ?? build.engine.done) && <Cowl />}
        <Detachable flag={() => vis.detach.prop && !vis.detach.engine}>
          {on('prop') && <PropPart variant={build.prop.part!} orient={c('prop', 'orient')} vis={vis} />}
        </Detachable>
      </Detachable>
      <Detachable flag={() => vis.detach.tail}>
        {on('tail') && <TailPart variant={build.tail.part!} vis={vis} />}
        {on('tail') && livery && <FinLivery />}
      </Detachable>
      {on('electrical') && (
        <group position={batteryPos(c('electrical', 'loc'))}>
          <BatteryBox variant={build.electrical.part!} />
        </group>
      )}
      <Cables
        elev={c('tail', 'elev')}
        ail={c('ailerons', 'ail')}
        showElev={on('tail') && c('tail', 'elev') !== null && (xray || cableFocus === 'elev')}
        showAil={on('ailerons') && c('ailerons', 'ail') !== null && (xray || cableFocus === 'ail')}
      />
    </group>
  );
}

// ───────────────────────── table / ghost models per station ─────────────────────────

export function FuelDrum({ option }: { option: string }) {
  const col = option === 'JETA' ? '#7d8590' : option === '100LL-W' ? '#41618c' : '#1f5fbf';
  const band = option === 'JETA' ? '#e2c044' : '#ffffff';
  return (
    <group>
      <mesh><cylinderGeometry args={[0.28, 0.28, 0.86, 24]} /><Mat color={col} metal={0.5} rough={option === '100LL-W' ? 0.9 : 0.4} /></mesh>
      {[-0.25, 0.25].map((y) => (
        <mesh key={y} position={[0, y, 0]}><torusGeometry args={[0.285, 0.015, 6, 28]} /><Mat color={band} /></mesh>
      ))}
      <mesh position={[0.1, 0.44, 0]}><cylinderGeometry args={[0.04, 0.04, 0.03, 10]} /><Mat color="#c9ced4" metal={0.8} /></mesh>
      {option === '100LL-W' && [0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.cos(i * 1.7) * 0.282, -0.1 + i * 0.12, Math.sin(i * 1.7) * 0.282]}><sphereGeometry args={[0.04, 8, 8]} /><Mat color="#7a4b2a" rough={1} /></mesh>
      ))}
    </group>
  );
}

export function PinKit({ option }: { option: string }) {
  const col = option === 'AL' ? '#d7dbe0' : '#59616b';
  return (
    <group>
      <mesh position={[0, -0.03, 0]}><boxGeometry args={[0.5, 0.04, 0.34]} /><Mat color="#30363d" /></mesh>
      {[-0.12, 0, 0.12].map((z) => (
        <group key={z} position={[0, 0.03, z]}>
          <mesh rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.025, 0.025, 0.36, 12]} /><Mat color={col} metal={option === 'AL' ? 0.3 : 0.9} rough={0.3} /></mesh>
          <mesh position={[-0.19, 0, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.04, 0.04, 0.03, 12]} /><Mat color={col} metal={0.8} /></mesh>
          {option === 'AN-C' && <mesh position={[0.21, 0, 0]} rotation={[0, Math.PI / 2, 0]}><torusGeometry args={[0.03, 0.008, 6, 14]} /><Mat color="#b08d57" metal={0.7} /></mesh>}
        </group>
      ))}
    </group>
  );
}

/** the part as it would sit on the aircraft (aircraft coordinates) */
export function StationPartModel({ station, option, build, vis }: { station: StationId; option: string; build: Build; vis: Vis }) {
  const c = build[station].config;
  switch (station) {
    case 'gear': return <GearPart variant={option} steer={c.steer} vis={vis} />;
    case 'wings': return <WingsPart variant={option} flaps={null} showAileron={false} vis={vis} />;
    case 'engine': return <EnginePart variant={option} isolators={c.isolators} />;
    case 'prop': return <PropPart variant={option} orient={c.orient} vis={vis} />;
    case 'tail': return <TailPart variant={option} vis={vis} />;
    case 'ailerons': return <WingsPart variant={build.wings.part ?? 'W-10'} flaps={null} showAileron onlyAileron pins={option} vis={vis} />;
    case 'electrical': return <group position={batteryPos(c.loc)}><BatteryBox variant={option} /></group>;
    case 'fuel': return <group position={[2.2, 2.0, 0.9]}><FuelDrum option={option} /></group>;
    default: return null;
  }
}
