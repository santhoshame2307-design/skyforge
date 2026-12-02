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
