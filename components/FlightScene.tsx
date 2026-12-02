'use client';
import * as THREE from 'three';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, OrbitControls, Sky } from '@react-three/drei';
import { useGame } from '@/lib/store';
import { createSim, stepSim, simHolder, RUNWAY_END, RUNWAY_W, TREE_Z, Sim } from '@/lib/sim';
import { Aircraft, FC, XrayCtx } from './Aircraft';
import logoImg from '@/assets/sonovision-logo.png';
import { crashSound, engineOff, engineOn, engineSet, sfx } from '@/lib/audio';

// ───────────────────────── world ─────────────────────────

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function Trees({ positions }: { positions: [number, number, number, number][] }) {
  const crown = useRef<THREE.InstancedMesh>(null);
  const trunk = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    positions.forEach(([x, z, h, k], i) => {
      m.compose(new THREE.Vector3(x, h * 0.62, z), new THREE.Quaternion(), new THREE.Vector3(h * 0.3, h * 0.78, h * 0.3));
      crown.current!.setMatrixAt(i, m);
      crown.current!.setColorAt(i, c.setHSL(0.27 + k * 0.06, 0.45, 0.22 + k * 0.08));
      m.compose(new THREE.Vector3(x, h * 0.12, z), new THREE.Quaternion(), new THREE.Vector3(h * 0.05, h * 0.25, h * 0.05));
      trunk.current!.setMatrixAt(i, m);
    });
    crown.current!.instanceMatrix.needsUpdate = true;
    if (crown.current!.instanceColor) crown.current!.instanceColor.needsUpdate = true;
    trunk.current!.instanceMatrix.needsUpdate = true;
  }, [positions]);
  return (
    <group>
      <instancedMesh ref={crown} args={[undefined, undefined, positions.length]} castShadow>
        <coneGeometry args={[1, 1, 8]} />
        <meshStandardMaterial roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={trunk} args={[undefined, undefined, positions.length]}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshStandardMaterial color="#5a4030" roughness={1} />
      </instancedMesh>
    </group>
  );
}

function World() {
  const trees = useMemo(() => {
    const r = rng(7);
    const out: [number, number, number, number][] = [];
    for (let x = -230; x <= 230; x += 5.5) {
      for (let row = 0; row < 3; row++) out.push([x + r() * 3, TREE_Z + 2 + row * 6 + r() * 3, 14 + r() * 5, r()]);
    }
    for (let i = 0; i < 380; i++) {
      const x = (r() - 0.5) * 2400;
      const z = (r() - 0.3) * 2400;
      if (Math.abs(x) < 80 && z > -150 && z < 700) continue;
      out.push([x, z, 10 + r() * 10, r()]);
    }
    return out;
  }, []);
  const hills = useMemo(() => {
    const r = rng(3);
    return Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2 + r() * 0.3;
      const d = 2300 + r() * 600;
      return { p: [Math.cos(a) * d, 0, Math.sin(a) * d] as [number, number, number], h: 220 + r() * 380, w: 500 + r() * 400 };
    });
  }, []);
  const dashes = useMemo(() => Array.from({ length: 17 }, (_, i) => 30 + i * 28), []);
  return (
    <group>
      <Sky distance={4500} sunPosition={[300, 160, -400]} turbidity={5} rayleigh={1.1} mieCoefficient={0.004} />
      <fog attach="fog" args={['#cfe0ef', 450, 3200]} />
      <ambientLight intensity={0.55} />
      <hemisphereLight args={['#dbeaff', '#4f6b35', 0.7]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[7000, 7000]} />
        <meshStandardMaterial color="#5f8b3d" roughness={1} />
      </mesh>
      {/* runway */}
      <mesh position={[0, 0.03, (RUNWAY_END - 10) / 2]} receiveShadow>
        <boxGeometry args={[RUNWAY_W, 0.06, RUNWAY_END + 10]} />
        <meshStandardMaterial color="#3a3d42" roughness={0.95} />
      </mesh>
      {dashes.map((z) => (
        <mesh key={z} position={[0, 0.065, z]}><boxGeometry args={[0.6, 0.01, 12]} /><meshStandardMaterial color="#f2f2f2" /></mesh>
      ))}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (RUNWAY_W / 2 - 0.6), 0.065, (RUNWAY_END - 10) / 2]}><boxGeometry args={[0.4, 0.01, RUNWAY_END + 8]} /><meshStandardMaterial color="#f2f2f2" /></mesh>
      ))}
      {[-4, 512].map((z) =>
        Array.from({ length: 8 }, (_, i) => (
          <mesh key={`${z}${i}`} position={[-11 + i * 3.15 + (i > 3 ? 1.5 : 0), 0.065, z + 4]}><boxGeometry args={[1.4, 0.01, 9]} /><meshStandardMaterial color="#f2f2f2" /></mesh>
        )),
      )}
      {/* overrun & fence */}
      <mesh position={[0, 0.02, 560]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[60, 80]} /><meshStandardMaterial color="#6b8a42" /></mesh>
      {Array.from({ length: 27 }, (_, i) => (
        <mesh key={i} position={[-39 + i * 3, 0.9, 548]}><boxGeometry args={[0.12, 1.8, 0.12]} /><meshStandardMaterial color="#8a7a60" /></mesh>
      ))}
      {[0.6, 1.4].map((y) => (<mesh key={y} position={[0, y, 548]}><boxGeometry args={[80, 0.05, 0.05]} /><meshStandardMaterial color="#aaa" /></mesh>))}
      {/* approach lights */}
      {Array.from({ length: 6 }, (_, i) => (
        <mesh key={i} position={[0, 0.4, -20 - i * 12]}><boxGeometry args={[6, 0.15, 0.3]} /><meshStandardMaterial color="#ff5" emissive="#ff3" emissiveIntensity={0.6} /></mesh>
      ))}
      <Trees positions={trees} />
      {/* airfield buildings */}
      <group position={[-75, 0, 40]}>
        <mesh position={[0, 7, 0]} castShadow><boxGeometry args={[40, 14, 30]} /><meshStandardMaterial color="#9aa3ad" /></mesh>
        <mesh position={[0, 14, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[15, 15, 40, 24, 1, false, 0, Math.PI]} /><meshStandardMaterial color="#7d8792" side={THREE.DoubleSide} /></mesh>
        <mesh position={[20.1, 6, 0]}><planeGeometry args={[0.1, 0.1]} /><meshBasicMaterial /></mesh>
      </group>
      <group position={[60, 0, 190]}>
        <mesh position={[0, 9, 0]} castShadow><boxGeometry args={[5, 18, 5]} /><meshStandardMaterial color="#d9d9d9" /></mesh>
        <mesh position={[0, 19.5, 0]}><boxGeometry args={[8, 3, 8]} /><meshStandardMaterial color="#244a6b" metalness={0.6} roughness={0.2} /></mesh>
        <mesh position={[0, 21.3, 0]}><boxGeometry args={[8.6, 0.6, 8.6]} /><meshStandardMaterial color="#e8e8e8" /></mesh>
      </group>
      <group position={[24, 0, 110]}>
        <mesh position={[0, 3, 0]}><cylinderGeometry args={[0.08, 0.1, 6, 8]} /><meshStandardMaterial color="#ccc" /></mesh>
        <mesh position={[0, 5.6, 1]} rotation={[Math.PI / 2 + 0.1, 0, 0]}><coneGeometry args={[0.45, 2.4, 12, 1, true]} /><meshStandardMaterial color="#ff7b00" side={THREE.DoubleSide} /></mesh>
      </group>
      {hills.map((h, i) => (
        <mesh key={i} position={h.p}><coneGeometry args={[h.w, h.h * 2, 7]} /><meshStandardMaterial color="#5b7552" roughness={1} flatShading /></mesh>
      ))}
    </group>
  );
}

// ───────────────────────── particles ─────────────────────────

interface P { alive: boolean; p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; s0: number; s1: number; color: THREE.Color; o: number; kind: 'smoke' | 'fire' | 'spark' }

function Effects({ sim, plane }: { sim: Sim; plane: React.RefObject<THREE.Group | null> }) {
  const N = 160;
  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const parts = useMemo<P[]>(() => Array.from({ length: N }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), age: 0, life: 1, s0: 1, s1: 1, color: new THREE.Color(), o: 1, kind: 'smoke' as const })), []);
  const acc = useRef({ smoke: 0, fire: 0, spark: 0, dust: 0 });
  const boom = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  const emit = (kind: P['kind'], at: THREE.Vector3, color: string, life: number, s0: number, s1: number, vel: THREE.Vector3) => {
    const q = parts.find((x) => !x.alive);
    if (!q) return;
    q.alive = true; q.kind = kind; q.p.copy(at); q.v.copy(vel); q.age = 0; q.life = life; q.s0 = s0; q.s1 = s1; q.color.set(color);
    q.o = kind === 'smoke' ? 0.42 : 1;
  };

  useFrame((_, rdt) => {
    const dt = Math.min(rdt, 0.05);
    const g = plane.current;
    if (!g) return;
    const fx = sim.fx;
    const local = (x: number, y: number, z: number) => g.localToWorld(tmp.set(x, y, z)).clone();
    if (fx.smoke) {
      acc.current.smoke += dt * (fx.smokeAt === 'wreck' ? 14 : 34);
      while (acc.current.smoke > 1) {
        acc.current.smoke--;
        const at = fx.smokeAt === 'engine' ? local(0, FC - 0.2, 2.9) : fx.smokeAt === 'cockpit' ? local(0, FC + 0.5, 1.1) : fx.smokeAt === 'tail' ? local(0, FC, -4.7) : local((Math.random() - 0.5) * 2, FC, (Math.random() - 0.3) * 3);
        emit('smoke', at, fx.smoke, fx.smokeAt === 'wreck' ? 4 : fx.smokeAt === 'tail' ? 5 : 2.5, 0.4, fx.smokeAt === 'wreck' ? 3.2 : fx.smokeAt === 'tail' ? 2.6 : 2.2, new THREE.Vector3((Math.random() - 0.5) * 0.8, fx.smokeAt === 'wreck' ? 2.4 : 0.6, (Math.random() - 0.5) * 0.8));
      }
    }
    if (fx.fire) {
      acc.current.fire += dt * 40;
      while (acc.current.fire > 1) {
        acc.current.fire--;
        const at = local((Math.random() - 0.5) * 2.4, FC - 0.2, (Math.random() - 0.3) * 3.5);
        emit('fire', at, Math.random() > 0.5 ? '#ff7a1a' : '#ffd23f', 0.7 + Math.random() * 0.5, 0.6, 0.1, new THREE.Vector3((Math.random() - 0.5), 2.5 + Math.random() * 2, (Math.random() - 0.5)));
      }
    }
    if (fx.dust) {
      acc.current.dust += dt * 22;
      while (acc.current.dust > 1) {
        acc.current.dust--;
        emit('smoke', local((Math.random() - 0.5) * 3, 0.2, (Math.random() - 0.5) * 3), '#a08a64', 1.8, 0.5, 2.5, new THREE.Vector3((Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2));
      }
    }
    if (fx.sparks > 0) {
      acc.current.spark += dt * 70;
      while (acc.current.spark > 1) {
        acc.current.spark--;
        const at = local((Math.random() - 0.5) * 1.5, 0.1, Math.random() * 3 - 0.5);
        at.y = Math.max(0.1, at.y);
        emit('spark', at, '#ffdf6b', 0.4 + Math.random() * 0.3, 0.06, 0.02, new THREE.Vector3((Math.random() - 0.5) * 8, 2 + Math.random() * 4, (Math.random() - 0.5) * 8 - 4));
      }
    }
    parts.forEach((q, i) => {
      const m = meshes.current[i];
      if (!m) return;
      if (!q.alive) { m.visible = false; return; }
      q.age += dt;
      if (q.age > q.life) { q.alive = false; m.visible = false; return; }
      if (q.kind === 'spark') q.v.y -= 9.81 * dt;
      q.p.addScaledVector(q.v, dt);
      const u = q.age / q.life;
      m.visible = true;
      m.position.copy(q.p);
      m.scale.setScalar(THREE.MathUtils.lerp(q.s0, q.s1, u));
      const mat = m.material as THREE.MeshBasicMaterial;
      mat.color.copy(q.color);
      mat.opacity = q.o * (1 - u);
    });
    if (boom.current) {
      const e = fx.explode;
      boom.current.visible = e > 0;
      if (e > 0) {
        boom.current.position.copy(local(0, FC, 1));
        boom.current.scale.setScalar((1 - e) * 9 + 1);
        (boom.current.material as THREE.MeshBasicMaterial).opacity = e;
      }
    }
    if (light.current) {
      light.current.position.copy(local(0, FC + 2, 1));
      light.current.intensity = fx.explode * 400 + (fx.fire ? 40 + Math.random() * 30 : 0);
    }
  });

  return (
    <group>
      {parts.map((_, i) => (
        <mesh key={i} ref={(m) => { meshes.current[i] = m; }} visible={false}>
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial transparent depthWrite={false} />
        </mesh>
      ))}
      <mesh ref={boom} visible={false}>
        <sphereGeometry args={[1, 24, 16]} />
        <meshBasicMaterial color="#ff9a2e" transparent depthWrite={false} />
      </mesh>
      <pointLight ref={light} color="#ff8a33" intensity={0} distance={60} decay={1.5} />
    </group>
  );
}

// ───────────────────────── victory banner ─────────────────────────

/** white advertising banner with the company logo, towed during the victory lap */
function useBannerTexture() {
  const tex = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = 2048;
    cv.height = 420;
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    const draw = (img?: HTMLImageElement) => {
      const c = cv.getContext('2d')!;
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, cv.width, cv.height);
      c.strokeStyle = '#009fe3';
      c.lineWidth = 18;
      c.strokeRect(9, 9, cv.width - 18, cv.height - 18);
      if (img) {
        const h = 300;
        const w = (img.width / img.height) * h;
        c.drawImage(img, (cv.width - w) / 2, (cv.height - h) / 2, w, h);
      }
      t.needsUpdate = true;
    };
    draw();
    const img = new Image();
    img.onload = () => draw(img);
    img.src = logoImg.src;
    return t;
  }, []);
  return tex;
}

function TowBanner({ sim }: { sim: Sim }) {
  const tex = useBannerTexture();
  const grp = useRef<THREE.Group>(null);
  const cloth = useRef<THREE.Mesh>(null);
  const geo = useMemo(() => new THREE.PlaneGeometry(9, 2, 30, 4), []);
  // back face: same (shared) vertices, mirrored UVs so the logo is not reversed from the other side
  const backGeo = useMemo(() => {
    const b = new THREE.BufferGeometry();
    b.setIndex(geo.index);
    b.setAttribute('position', geo.attributes.position);
    b.setAttribute('normal', geo.attributes.normal);
    const uv = (geo.attributes.uv as THREE.BufferAttribute).clone();
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    b.setAttribute('uv', uv);
    return b;
  }, [geo]);
  const base = useMemo(() => Float32Array.from(geo.attributes.position.array as Float32Array), [geo]);
  useFrame(({ clock }) => {
    const show = sim.phase === 'ended' && sim.outcome === 'success';
    const g = grp.current;
    if (!g) return;
    g.visible = show;
    if (!show) return;
    const u = Math.min(1, (sim.t - sim.endT) / 1.6);
    g.scale.set(1, 1, u);
    // flutter: travelling wave along the banner
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const t = clock.elapsedTime;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3];
      const k = (x + 4.5) / 9; // 0 at the leading (rope) edge, 1 at the tail
      pos.setZ(i, Math.sin(t * 9 - x * 1.6) * 0.22 * k);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    backGeo.setAttribute('normal', geo.attributes.normal);
  });
  return (
    <group ref={grp} visible={false}>
      {/* tow rope from the tail */}
      <mesh position={[0, FC - 0.25, -8.6]} rotation={[Math.PI / 2 - 0.06, 0, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 8.2, 6]} />
        <meshStandardMaterial color="#e8e8e8" />
      </mesh>
      {/* the banner faces sideways; two faces so the logo reads correctly from both sides */}
      <group position={[0, FC - 1.4, -17.2]}>
        <mesh ref={cloth} geometry={geo} rotation={[0, Math.PI / 2, 0]}>
          <meshStandardMaterial map={tex} side={THREE.FrontSide} roughness={0.8} />
        </mesh>
        <mesh geometry={backGeo} rotation={[0, Math.PI / 2, 0]}>
          <meshStandardMaterial map={tex} side={THREE.BackSide} roughness={0.8} />
        </mesh>
        {/* weighted leading pole */}
        <mesh position={[0, 0, 4.55]}><cylinderGeometry args={[0.05, 0.05, 2.3, 8]} /><meshStandardMaterial color="#444" /></mesh>
      </group>
    </group>
  );
}

// ───────────────────────── scene ─────────────────────────

export default function FlightScene() {
  const build = useGame((s) => s.build);
  const lastResult = useGame((s) => s.lastResult);
  const flightCam = useGame((s) => s.flightCam);
  const screen = useGame((s) => s.screen);
  const sim = useMemo(() => createSim(lastResult?.primary ?? null), [lastResult]);
  const plane = useRef<THREE.Group>(null);
  const sun = useRef<THREE.DirectionalLight>(null);
  const seen = useRef(0);
  const reported = useRef(false);
  const { camera } = useThree();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const orbit = useRef<any>(null);
  const prevPos = useRef(new THREE.Vector3());

  // force every part on for the flight (they are all installed by now)
  const flightBuild = useMemo(() => {
    const b = { ...build };
    for (const k of Object.keys(b) as (keyof typeof b)[]) b[k] = { ...b[k], installed: true };
    return b;
  }, [build]);

  useEffect(() => {
    simHolder.s = sim;
    engineOn();
    const cam = camera as THREE.PerspectiveCamera;
    cam.position.set(-8, 4, -6);
    return () => {
      engineOff();
      cam.up.set(0, 1, 0);
      cam.zoom = 1;
      cam.updateProjectionMatrix();
    };
  }, [sim, camera]);

  useFrame((state, dt) => {
    if (screen === 'flight') {
      const ts = (window as unknown as { __timeScale?: number }).__timeScale ?? 1;
      for (let i = 0; i < ts; i++) stepSim(sim, dt);
    }
    const g = plane.current;
    if (!g) return;
    const sh = sim.fx.shake;
    g.position.set(sim.pos.x + (Math.random() - 0.5) * sh * 0.2, sim.pos.y + (Math.random() - 0.5) * sh * 0.2, sim.pos.z);
    g.rotation.set(-sim.pitch + (Math.random() - 0.5) * sh * 0.03, sim.yaw, sim.roll + (Math.random() - 0.5) * sh * 0.03, 'YXZ');
    g.updateMatrixWorld();

    // events → log + sounds
    const useG = useGame.getState();
    while (seen.current < sim.events.length) {
      const e = sim.events[seen.current++];
      useG.pushLog(e.text);
      if (e.level === 'warn' || e.level === 'bad') sfx('warn');
      if (e.level === 'good') sfx('good');
    }
    if (sim.fx.explode > 0.95) crashSound();
    engineSet(sim.vis.prop / 140);

    if (sim.phase === 'ended' && !reported.current && sim.t - sim.endT > 0.3) {
      reported.current = true;
      useG.flightEnded();
    }

    // sun follows the aircraft so its shadow stays sharp
    if (sun.current) {
      sun.current.position.set(sim.pos.x + 40, sim.pos.y + 80, sim.pos.z - 30);
      sun.current.target.position.copy(sim.pos);
      sun.current.target.updateMatrixWorld();
    }

    // cameras
    const cam = state.camera as THREE.PerspectiveCamera;
    const fwd = new THREE.Vector3(Math.sin(sim.yaw), 0, Math.cos(sim.yaw));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const target = sim.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
    const k = 1 - Math.exp(-3.2 * dt);
    if (flightCam !== 'cockpit') cam.up.set(0, 1, 0);
    if (flightCam !== 'tower' && cam.zoom !== 1) { cam.zoom = 1; cam.updateProjectionMatrix(); }
    if (flightCam === 'chase' && sim.phase === 'ended' && sim.outcome !== 'success') {
      // slow orbit around the wreck / parked aircraft
      const a = sim.t * 0.25 + sim.yaw + Math.PI;
      const want = sim.pos.clone().add(new THREE.Vector3(Math.sin(a) * 20, 8, Math.cos(a) * 20));
      cam.position.lerp(want, 1 - Math.exp(-1.5 * dt));
      cam.lookAt(target);
    } else if (flightCam === 'chase' && sim.outcome === 'success') {
      const want = sim.pos.clone().addScaledVector(fwd, -14).addScaledVector(side, -16).add(new THREE.Vector3(0, 5, 0));
      cam.position.lerp(want, 1 - Math.exp(-2 * dt));
      cam.lookAt(target.clone().addScaledVector(fwd, -7));
    } else if (flightCam === 'chase') {
      const want = sim.pos.clone().addScaledVector(fwd, -15).add(new THREE.Vector3(0, 4.5, 0));
      want.y = Math.max(want.y, 1.2);
      cam.position.lerp(want, k);
      cam.lookAt(target.clone().addScaledVector(fwd, 4));
    } else if (flightCam === 'side') {
      const want = sim.pos.clone().addScaledVector(side, 17).addScaledVector(fwd, 3).add(new THREE.Vector3(0, 2.2, 0));
      want.y = Math.max(want.y, 1.2);
      cam.position.lerp(want, k);
      cam.lookAt(target);
    } else if (flightCam === 'cockpit') {
      const eye = g.localToWorld(new THREE.Vector3(0.27, FC + 0.52, 0.7));
      const look = g.localToWorld(new THREE.Vector3(0.27, FC + 0.25, 8));
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion);
      cam.position.copy(eye);
      cam.up.copy(up);
      cam.lookAt(look);
    } else if (flightCam === 'tower') {
      cam.position.set(50, 22, 184);
      cam.lookAt(target);
      const d = cam.position.distanceTo(target);
      cam.zoom = THREE.MathUtils.clamp(d / 45, 1, 9);
      cam.updateProjectionMatrix();
    } else if (flightCam === 'orbit' && orbit.current) {
      const delta = sim.pos.clone().sub(prevPos.current);
      cam.position.add(delta);
      orbit.current.target.copy(target);
      orbit.current.update();
    }
    prevPos.current.copy(sim.pos);
  });

  return (
    <>
      <World />
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={2.2} position={[0, 10, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[20, 20, 1]} color="#eaf3ff" />
        <Lightformer intensity={0.6} position={[0, -5, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[20, 20, 1]} color="#7a9a55" />
      </Environment>
      <directionalLight
        ref={sun}
        intensity={1.8}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-25}
        shadow-camera-right={25}
        shadow-camera-top={25}
        shadow-camera-bottom={-25}
        shadow-camera-far={250}
        shadow-bias={-0.0005}
      />
      {flightCam === 'orbit' && <OrbitControls ref={orbit} makeDefault enableDamping minDistance={4} maxDistance={80} />}
      <group ref={plane}>
        <XrayCtx.Provider value={false}>
          <Aircraft build={flightBuild} vis={sim.vis} cowl livery />
          <TowBanner sim={sim} />
        </XrayCtx.Provider>
      </group>
      <Effects sim={sim} plane={plane} />
      <ShadowFlight />
    </>
  );
}

function ShadowFlight() {
  const { scene } = useThree();
  const n = useRef(0);
  useFrame(() => {
    if (n.current++ % 45) return;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.castShadow && !(m.material as THREE.Material).transparent && m.geometry?.type !== 'PlaneGeometry') m.castShadow = true;
    });
  });
  return null;
}
