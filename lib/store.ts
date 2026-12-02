'use client';
import { create } from 'zustand';
import { FAULTS, FaultId, STATIONS, StationId, faultOrder } from './gameData';
import { logAttempt, playerStatus, saveLocalProgress, submitRun } from './leaderboard';

export const MANUAL_PENALTY = 50;
export const TRY_PENALTY = 300;
/** score shown while playing: 1000 − 300 per extra try − 50 per manual look */
export const liveScore = (attempt: number, peeks: number) => Math.max(0, 1000 - (attempt - 1) * TRY_PENALTY - peeks * MANUAL_PENALTY);

/** every part choice + every setting = one decision */
export const TOTAL_DECISIONS = STATIONS.reduce((n, s) => n + (s.part ? 1 : 0) + s.configs.length, 0);

function loadPlayer() {
  try { const p = JSON.parse(localStorage.getItem('skyforge-player') || 'null'); if (p?.name !== undefined) return p as { name: string; division: string }; } catch { /* ignore */ }
  return { name: '', division: '' };
}

export type Screen = 'intro' | 'hangar' | 'flight' | 'debrief' | 'victory' | 'gameover';
export type CamPreset = 'orbit' | 'front' | 'side' | 'top' | 'rear' | 'under' | 'closeup' | 'table' | 'cockpit';
export type FlightCam = 'chase' | 'side' | 'cockpit' | 'tower' | 'orbit';

export interface StationState {
  part: string | null;
  installed: boolean;
  config: Record<string, string | number | null>;
  done: boolean;
}

export type Build = Record<StationId, StationState>;

function freshBuild(): Build {
  const b = {} as Build;
  for (const s of STATIONS) {
    const config: Record<string, string | number | null> = {};
    s.configs.forEach((c) => (config[c.id] = c.initial));
    b[s.id] = { part: null, installed: !s.part, config, done: false };
  }
  return b;
}

export interface Mistake { station: StationId; faultId: FaultId; chose: string }

export function evaluateBuild(build: Build): Mistake[] {
  const out: Mistake[] = [];
  for (const s of STATIONS) {
    const st = build[s.id];
    if (s.part) {
      const opt = s.part.options.find((o) => o.id === st.part);
      if (opt?.fault) out.push({ station: s.id, faultId: opt.fault, chose: opt.name });
    }
    for (const c of s.configs) {
      const v = st.config[c.id];
      if (c.kind === 'slider' && c.evaluate) {
        const f = c.evaluate(Number(v));
        if (f) out.push({ station: s.id, faultId: f, chose: `${c.label}: ${v} ${c.unit}` });
      } else {
        const o = c.options?.find((x) => x.value === v);
        if (o?.fault) out.push({ station: s.id, faultId: o.fault, chose: `${c.label}: ${o.label}` });
      }
    }
  }
  return out.sort((a, b) => faultOrder(FAULTS[a.faultId]) - faultOrder(FAULTS[b.faultId]));
}

export interface AttemptRecord { attempt: number; mistakes: Mistake[]; primary: FaultId | null; success: boolean; completion: number }

interface GameState {
  screen: Screen;
  attempt: number; // 1..3
  maxAttempts: number;
  build: Build;
  stationIdx: number;
  selected: string | null;
  installAnim: { station: StationId; option: string; t0: number } | null;
  cam: CamPreset;
  camNonce: number;
  xray: boolean;
  flightCam: FlightCam;
  manualOpen: boolean;
  manualPeeks: number;
  muted: boolean;
  history: AttemptRecord[];
  lastResult: AttemptRecord | null;
  score: number;
  log: string[];
  player: { name: string; division: string };
  startedAt: number | null;
  finishedAt: number | null;
  submit: { state: 'idle' | 'saving' | 'saved' | 'error'; id: string | null; mode: 'online' | 'local' | null; error?: string };
  boardOpen: boolean;
  toast: { text: string; t: number } | null;
  bestCompletion: number;

  beginCampaign: () => Promise<string | null>;
  setPlayer: (p: { name: string; division: string }) => void;
  openBoard: () => void;
  closeBoard: () => void;
  setCam: (c: CamPreset) => void;
  setXray: (x: boolean) => void;
  setFlightCam: (c: FlightCam) => void;
  select: (id: string | null) => void;
  install: () => void;
  finishInstall: () => void;
  setConfig: (key: string, v: string | number) => void;
  confirmStation: () => void;
  openManual: () => void;
  closeManual: () => void;
  toggleMute: () => void;
  launch: () => void;
  flightEnded: () => void;
  toDebrief: () => void;
  nextAttempt: () => void;
  restart: () => void;
  pushLog: (s: string) => void;
}

export const useGame = create<GameState>((set, get) => ({
  screen: 'intro',
  attempt: 1,
  maxAttempts: 3,
  build: freshBuild(),
  stationIdx: 0,
  selected: null,
  installAnim: null,
  cam: 'closeup',
  camNonce: 0,
  xray: false,
  flightCam: 'chase',
  manualOpen: false,
  manualPeeks: 0,
  muted: false,
  history: [],
  lastResult: null,
  score: 0,
  log: [],
  player: typeof window !== 'undefined' ? loadPlayer() : { name: '', division: '' },
  startedAt: null,
  finishedAt: null,
  submit: { state: 'idle', id: null, mode: null },
  boardOpen: false,
  toast: null,
  bestCompletion: 0,

  beginCampaign: async () => {
    const { name, division } = get().player;
    const st = await playerStatus(name, division);
    if (st.finished || st.attemptsUsed >= get().maxAttempts) {
      return `${name.trim()} (${division.trim()}) has already used ${Math.min(st.attemptsUsed, 3) || 'all'} ${st.attemptsUsed === 1 ? 'try' : 'tries'} and finished the challenge. Each player gets one campaign of max 3 tries — check the leaderboard!`;
    }
    const startedAt = st.startedAt ?? Date.now();
    saveLocalProgress(name, division, { startedAt, attemptsUsed: st.attemptsUsed });
    set({
      screen: 'hangar', cam: 'closeup', camNonce: get().camNonce + 1, xray: false,
      attempt: st.attemptsUsed + 1, build: freshBuild(), stationIdx: 0, history: [], lastResult: null,
      manualPeeks: st.manualPeeks, bestCompletion: st.bestCompletion,
      startedAt, finishedAt: null, submit: { state: 'idle', id: null, mode: null },
    });
    return null;
  },
  setPlayer: (p) => {
    set({ player: p });
    try { localStorage.setItem('skyforge-player', JSON.stringify(p)); } catch { /* ignore */ }
  },
  openBoard: () => set({ boardOpen: true }),
  closeBoard: () => set({ boardOpen: false }),
  setCam: (c) => set({ cam: c, camNonce: get().camNonce + 1 }),
  setXray: (x) => set({ xray: x }),
  setFlightCam: (c) => set({ flightCam: c }),
  select: (id) => {
    const s = STATIONS[get().stationIdx];
    if (!s.part || get().build[s.id].installed || get().installAnim) return;
    set({ selected: id });
  },
  install: () => {
    const { selected, stationIdx, installAnim } = get();
    const s = STATIONS[stationIdx];
    if (!selected || !s.part || installAnim) return;
    set({ installAnim: { station: s.id, option: selected, t0: performance.now() } });
  },
  finishInstall: () => {
    const a = get().installAnim;
    if (!a) return;
    const build = { ...get().build };
    build[a.station] = { ...build[a.station], part: a.option, installed: true };
    set({ build, installAnim: null, selected: null });
  },
  setConfig: (key, v) => {
    const s = STATIONS[get().stationIdx];
    const build = { ...get().build };
    build[s.id] = { ...build[s.id], config: { ...build[s.id].config, [key]: v } };
    set({ build });
  },
  confirmStation: () => {
    const { stationIdx, build } = get();
    const s = STATIONS[stationIdx];
    const nb = { ...build, [s.id]: { ...build[s.id], done: true } };
    const next = stationIdx + 1;
    if (next < STATIONS.length) {
      const ns = STATIONS[next];
      set({ build: nb, stationIdx: next, selected: null, cam: ns.inside ? 'cockpit' : 'closeup', camNonce: get().camNonce + 1, xray: !!ns.xray });
    } else {
      set({ build: nb, stationIdx: next });
    }
  },
  openManual: () => {
    // reading the manual is free at the briefing; every look after that costs 50 points
    if (get().screen === 'intro') return set({ manualOpen: true });
    const manualPeeks = get().manualPeeks + 1;
    const { name, division } = get().player;
    saveLocalProgress(name, division, { manualPeeks });
    set({ manualOpen: true, manualPeeks, toast: { text: `−${MANUAL_PENALTY} points for opening the manual`, t: Date.now() } });
  },
  closeManual: () => set({ manualOpen: false }),
  toggleMute: () => set({ muted: !get().muted }),
  launch: () => {
    const mistakes = evaluateBuild(get().build);
    const completion = Math.round(((TOTAL_DECISIONS - mistakes.length) / TOTAL_DECISIONS) * 100);
    const rec: AttemptRecord = { attempt: get().attempt, mistakes, primary: mistakes[0]?.faultId ?? null, success: mistakes.length === 0, completion };
    const bestCompletion = Math.max(get().bestCompletion, completion);
    const { name, division } = get().player;
    // the try counts the moment the aircraft rolls out — refreshing cannot undo it
    saveLocalProgress(name, division, { attemptsUsed: rec.attempt, bestCompletion, finished: rec.success || rec.attempt >= get().maxAttempts });
    logAttempt({ player_name: name, division, attempt_no: rec.attempt, success: rec.success, completion_pct: completion, primary_fault: rec.primary });
    set({ screen: 'flight', lastResult: rec, flightCam: 'chase', xray: false, log: [], bestCompletion });
  },
  flightEnded: () => {
    const r = get().lastResult!;
    const history = [...get().history, r];
    const final = r.success || r.attempt >= get().maxAttempts;
    const best = Math.max(get().bestCompletion, ...history.map((h) => h.completion));
    const score = r.success ? liveScore(r.attempt, get().manualPeeks) : Math.max(0, best * 5 - get().manualPeeks * MANUAL_PENALTY);
    set({ history, score });
    if (!final) return;
    const finishedAt = Date.now();
    set({ finishedAt, submit: { state: 'saving', id: null, mode: null } });
    const { player, startedAt, manualPeeks } = get();
    submitRun({
      player_name: player.name || 'Pilot',
      division: player.division || '—',
      success: r.success,
      completion_pct: best,
      attempts: r.attempt,
      duration_seconds: (finishedAt - (startedAt ?? finishedAt)) / 1000,
      score,
      manual_peeks: manualPeeks,
    })
      .then((res) => set({ submit: { state: 'saved', id: res.id, mode: res.mode, error: res.error } }))
      .catch((e) => set({ submit: { state: 'error', id: null, mode: null, error: String(e) } }));
  },
  toDebrief: () => {
    const r = get().lastResult!;
    if (r.success) set({ screen: 'victory' });
    else if (get().attempt >= get().maxAttempts) set({ screen: 'gameover' });
    else set({ screen: 'debrief' });
  },
  nextAttempt: () =>
    set({ attempt: get().attempt + 1, build: freshBuild(), stationIdx: 0, selected: null, screen: 'hangar', cam: 'closeup', camNonce: get().camNonce + 1, xray: false, installAnim: null }),
  restart: () =>
    set({ attempt: 1, build: freshBuild(), stationIdx: 0, selected: null, screen: 'intro', history: [], lastResult: null, manualPeeks: 0, bestCompletion: 0, score: 0, xray: false, installAnim: null, startedAt: null, finishedAt: null, submit: { state: 'idle', id: null, mode: null }, player: { name: '', division: '' } }),
  pushLog: (s) => set({ log: [...get().log.slice(-5), s] }),
}));
