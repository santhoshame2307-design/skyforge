'use client';
// Leaderboard storage: Supabase when NEXT_PUBLIC_SUPABASE_URL / ANON_KEY are set,
// otherwise a local (this-browser-only) board in localStorage.
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface RunInput {
  player_name: string;
  division: string;
  success: boolean;
  completion_pct: number;
  attempts: number;
  duration_seconds: number;
  score: number;
  manual_peeks: number;
}
export interface Entry extends RunInput { id: string; created_at: string }

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const TABLE = 'leaderboard';
const LOCAL_KEY = 'skyforge-leaderboard-v1';

let client: SupabaseClient | null = null;
function sb() {
  if (!URL || !KEY) return null;
  if (!client) client = createClient(URL, KEY, { auth: { persistSession: false } });
  return client;
}
export const onlineMode = () => !!(URL && KEY);

export function rankSort(a: RunInput, b: RunInput) {
  return (
    Number(b.success) - Number(a.success) ||
    b.completion_pct - a.completion_pct ||
    a.attempts - b.attempts ||
    a.duration_seconds - b.duration_seconds
  );
}

function readLocal(): Entry[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as Entry[]) : [];
  } catch {
    return [];
  }
}
function writeLocal(list: Entry[]) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(-500))); } catch { /* storage unavailable */ }
}

export async function submitRun(run: RunInput): Promise<{ id: string | null; mode: 'online' | 'local'; error?: string }> {
  const clean: RunInput = {
    ...run,
    player_name: run.player_name.trim().slice(0, 40),
    division: run.division.trim().slice(0, 40),
    completion_pct: Math.max(0, Math.min(100, Math.round(run.completion_pct))),
    duration_seconds: Math.max(0, Math.round(run.duration_seconds)),
  };
  const c = sb();
  if (c) {
    const { data, error } = await c.from(TABLE).insert(clean).select('id').single();
    if (!error) return { id: (data as { id: string }).id, mode: 'online' };
    if (error.code === '23505') return { id: null, mode: 'online', error: 'This player is already on the leaderboard' };
    // fall through to local so the run is never lost
    const id = saveLocal(clean);
    return { id, mode: 'local', error: error.message };
  }
  return { id: saveLocal(clean), mode: 'local' };
}

function saveLocal(run: RunInput) {
  const id = (globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + Math.random()).toString();
  writeLocal([...readLocal(), { ...run, id, created_at: new Date().toISOString() }]);
  return id;
}

export async function fetchBoard(division: string | null, limit = 50): Promise<{ rows: Entry[]; mode: 'online' | 'local'; error?: string }> {
  const c = sb();
  if (c) {
    let q = c
      .from(TABLE)
      .select('*')
      .order('success', { ascending: false })
      .order('completion_pct', { ascending: false })
      .order('attempts', { ascending: true })
      .order('duration_seconds', { ascending: true })
      .limit(limit);
    if (division) q = q.eq('division', division);
    const { data, error } = await q;
    if (!error) return { rows: (data ?? []) as Entry[], mode: 'online' };
    return { rows: localBoard(division, limit), mode: 'local', error: error.message };
  }
  return { rows: localBoard(division, limit), mode: 'local' };
}

function localBoard(division: string | null, limit: number) {
  return readLocal().filter((e) => !division || e.division === division).sort(rankSort).slice(0, limit);
}

export async function fetchDivisions(): Promise<string[]> {
  const c = sb();
  if (c) {
    const { data, error } = await c.from(TABLE).select('division').limit(1000);
    if (!error && data) return [...new Set((data as { division: string }[]).map((d) => d.division))].sort();
  }
  return [...new Set(readLocal().map((e) => e.division))].sort();
}

export function fmtTime(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

// ───────────────────────── 3-try limit ─────────────────────────

export interface AttemptLog {
  player_name: string;
  division: string;
  attempt_no: number;
  success: boolean;
  completion_pct: number;
  primary_fault: string | null;
}

export interface Progress { attemptsUsed: number; finished: boolean; startedAt: number | null; manualPeeks: number; bestCompletion: number }
const PROGRESS_KEY = 'skyforge-progress-v1';
export const playerKey = (name: string, division: string) => `${name.trim().toLowerCase()}|${division.trim().toLowerCase()}`;

function readProgress(): Record<string, Progress> {
  try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}'); } catch { return {}; }
}
export function getLocalProgress(name: string, division: string): Progress {
  return readProgress()[playerKey(name, division)] ?? { attemptsUsed: 0, finished: false, startedAt: null, manualPeeks: 0, bestCompletion: 0 };
}
export function saveLocalProgress(name: string, division: string, patch: Partial<Progress>) {
  const all = readProgress();
  const k = playerKey(name, division);
  all[k] = { ...getLocalProgress(name, division), ...patch };
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(all)); } catch { /* ignore */ }
}

/** combines the shared (Supabase) record with this browser's record — the stricter one wins */
export async function playerStatus(name: string, division: string): Promise<Progress> {
  const local = getLocalProgress(name, division);
  const c = sb();
  if (!c) return local;
  try {
    const { data, error } = await c.rpc('player_status', { p_name: name.trim(), p_division: division.trim() });
    if (error || !data) return local;
    const row = (Array.isArray(data) ? data[0] : data) as { attempts_used: number; finished: boolean } | undefined;
    if (!row) return local;
    return { ...local, attemptsUsed: Math.max(local.attemptsUsed, row.attempts_used), finished: local.finished || row.finished };
  } catch {
    return local;
  }
}

export async function logAttempt(a: AttemptLog) {
  const c = sb();
  if (!c) return;
  try {
    await c.from('flight_attempts').insert({ ...a, player_name: a.player_name.trim(), division: a.division.trim(), primary_fault: a.primary_fault?.slice(0, 40) ?? null });
  } catch { /* offline: the local record still enforces the limit on this device */ }
}
