'use client';
import dynamic from 'next/dynamic';

const Game = dynamic(() => import('@/components/Game'), {
  ssr: false,
  loading: () => <div className="loading">Opening the SKYFORGE hangar…</div>,
});

export default function Page() {
  return <Game />;
}
