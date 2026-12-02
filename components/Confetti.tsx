'use client';
import { useEffect, useRef } from 'react';
import { popSound } from '@/lib/audio';

const COLORS = ['#ffd43b', '#ff6b6b', '#4dabf7', '#51cf66', '#cc5de8', '#ff922b', '#ffffff', '#22b8cf'];

interface Bit { x: number; y: number; vx: number; vy: number; w: number; h: number; r: number; vr: number; c: string; wob: number; shape: 0 | 1 | 2 }

/** Party-popper confetti: two poppers fire from the bottom corners, plus a burst from the top. */
export default function Confetti({ bursts = 3 }: { bursts?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const ctx = cv.getContext('2d')!;
    let W = (cv.width = window.innerWidth);
    let H = (cv.height = window.innerHeight);
    const onResize = () => { W = cv.width = window.innerWidth; H = cv.height = window.innerHeight; };
    window.addEventListener('resize', onResize);
    const bits: Bit[] = [];
    const pop = (x: number, y: number, angle: number, spread: number, n: number, speed: number) => {
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = speed * (0.55 + Math.random() * 0.6);
        bits.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          w: 6 + Math.random() * 7, h: 4 + Math.random() * 6, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.35,
          c: COLORS[(Math.random() * COLORS.length) | 0], wob: Math.random() * 10, shape: (Math.random() * 3) as 0 | 1 | 2,
        });
      }
    };
    const timers: number[] = [];
    const fireCorners = () => {
      const s = Math.max(16, Math.min(W, H) / 28);
      pop(0, H, -Math.PI / 3, 0.7, 110, s);
      pop(W, H, -Math.PI + Math.PI / 3, 0.7, 110, s);
      popSound();
    };
    fireCorners();
    for (let i = 1; i < bursts; i++) {
      timers.push(window.setTimeout(i % 2 ? () => { pop(W / 2, H * 0.25, -Math.PI / 2, Math.PI * 2, 140, 11); popSound(); } : fireCorners, i * 900));
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const k = Math.min(2.5, (now - last) / 16.67);
      last = now;
      ctx.clearRect(0, 0, W, H);
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.vy += 0.32 * k;
        b.vx *= Math.pow(0.985, k);
        b.vy *= Math.pow(0.985, k);
        b.wob += 0.12 * k;
        b.x += (b.vx + Math.sin(b.wob) * 0.8) * k;
        b.y += b.vy * k;
        b.r += b.vr * k;
        if (b.y > H + 40) { bits.splice(i, 1); continue; }
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.r);
        ctx.scale(1, Math.cos(b.wob));
        ctx.fillStyle = b.c;
        if (b.shape === 0) ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        else if (b.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, b.h / 1.6, 0, Math.PI * 2); ctx.fill(); }
        else { ctx.fillRect(-b.w, -1.2, b.w * 2, 2.4); }
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); window.removeEventListener('resize', onResize); };
  }, [bursts]);
  return (
    <>
      <canvas ref={ref} className="confetti" />
      <Popper side="left" />
      <Popper side="right" />
    </>
  );
}

function Popper({ side }: { side: 'left' | 'right' }) {
  return (
    <svg className={`popper ${side}`} viewBox="0 0 100 100" aria-hidden>
      <defs>
        <linearGradient id={`pg-${side}`} x1="0" x2="1">
          <stop offset="0" stopColor="#ff6b6b" />
          <stop offset="1" stopColor="#ffd43b" />
        </linearGradient>
      </defs>
      <polygon points="8,92 38,30 70,62" fill={`url(#pg-${side})`} />
      <line x1="20" y1="66" x2="46" y2="74" stroke="#fff" strokeWidth="4" opacity="0.8" />
      <line x1="28" y1="50" x2="56" y2="62" stroke="#fff" strokeWidth="4" opacity="0.8" />
      <ellipse cx="54" cy="46" rx="22" ry="7" transform="rotate(45 54 46)" fill="#ffe8a3" />
    </svg>
  );
}
