'use client';
import { Canvas } from '@react-three/fiber';
import { Suspense } from 'react';
import { useGame } from '@/lib/store';
import HangarScene from './Hangar';
import FlightScene from './FlightScene';
import { Debrief, FlightHUD, HangarUI, Intro, LeaderboardModal, ManualModal, Navbar } from './UI';

// exposed for automated testing / debugging in the browser console
if (typeof window !== 'undefined') (window as unknown as { __skyforge: typeof useGame }).__skyforge = useGame;

export default function Game() {
  const screen = useGame((s) => s.screen);
  const manualOpen = useGame((s) => s.manualOpen);
  const boardOpen = useGame((s) => s.boardOpen);
  const inFlightWorld = screen === 'flight' || screen === 'debrief' || screen === 'gameover' || screen === 'victory';
  return (
    <div className="root">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        camera={{ fov: 50, position: [8.5, 5, 9.5], near: 0.03, far: 7000 }}
        gl={{ antialias: true, logarithmicDepthBuffer: true }}
      >
        <Suspense fallback={null}>{inFlightWorld ? <FlightScene /> : <HangarScene />}</Suspense>
      </Canvas>
      <Navbar />
      {screen === 'intro' && <Intro />}
      {screen === 'hangar' && <HangarUI />}
      {screen === 'flight' && <FlightHUD />}
      {(screen === 'debrief' || screen === 'gameover' || screen === 'victory') && <Debrief />}
      {manualOpen && <ManualModal />}
      {boardOpen && <LeaderboardModal />}
    </div>
  );
}
